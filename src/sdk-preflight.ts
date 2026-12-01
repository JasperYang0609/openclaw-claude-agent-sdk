import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync, realpathSync, openSync, closeSync, fstatSync, constants } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import type { AccountInfo, Options } from '@anthropic-ai/claude-agent-sdk';
import { buildClaudeRuntimeEnvironment } from './auth-guard.js';
import { ClaudeNativeError } from './errors.js';
import { NATIVE_ISOLATION_SETTINGS } from './native-isolation.js';

// The root sdk.mjs is self-contained: AST and real pre-spawn module-load checks
// find no local imports. The separate /core export has split chunks; this adapter
// does not import it. Re-audit the executable graph on every SDK repin.
export const PINNED_RUNTIME = Object.freeze({ sdkVersion: '0.3.328', nativeVersion: '2.1.328',
  nativeSha256: 'e85547190ef8cd983033ba61b17194045a6fea00035da349efeabed86badacc9',
  sdkSha256: '0bd891da0735054d2b85252803830d3f650e92e62c13b321ea104905b1c15e21' });
function deny(message: string): never { throw new ClaudeNativeError({ code: 'approval_denied', message, preDispatch: true }); }
const fingerprint = (v: NodeJS.ProcessEnv) => JSON.stringify(v, Object.keys(v).sort());
export function bundledExecutable(): string {
  const r = createRequire(createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk'));
  return join(dirname(r.resolve('@anthropic-ai/claude-agent-sdk-darwin-arm64/package.json')), 'claude');
}
function hashes(executable: string): string {
  const sdk = createRequire(import.meta.url).resolve('@anthropic-ai/claude-agent-sdk');
  if (realpathSync(executable) !== realpathSync(bundledExecutable()) ||
      createHash('sha256').update(readFileSync(executable)).digest('hex') !== PINNED_RUNTIME.nativeSha256 ||
      createHash('sha256').update(readFileSync(sdk)).digest('hex') !== PINNED_RUNTIME.sdkSha256) deny('Pinned matching SDK/runtime mismatch');
  return sdk;
}
export function closedSdkEnvironment(input: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  buildClaudeRuntimeEnvironment(input);
  for (const key of Object.keys(input)) if (/^(ANTHROPIC_|CLAUDE_|USE_)/.test(key) && input[key] && key !== 'CLAUDE_PHASE1_LIVE') deny('Unsupported credential/provider/policy override');
  if (input.HOME !== homedir() || input.USER !== userInfo().username || input.LOGNAME !== userInfo().username) deny('Native credential-store identity environment mismatch');
  const env = Object.fromEntries(Object.entries(buildClaudeRuntimeEnvironment(input)).filter(([k]) => ['HOME','USER','LOGNAME','PATH','TMPDIR','TMP','TEMP','LANG','LC_ALL','SHELL'].includes(k)));
  // Match the SDK's normal entrypoint; NEVER local-agent or remote_cowork.
  // Suppress native tools outside the host-admitted inventory at this sealed owner.
  return { ...env, CLAUDE_CODE_ENTRYPOINT: 'sdk-ts', CLAUDE_AGENT_SDK_VERSION: PINNED_RUNTIME.sdkVersion,
    CLAUDE_CODE_DISABLE_ADVISOR_TOOL: '1', ENABLE_TOOL_SEARCH: 'false',
    CLAUDE_CODE_SDK_READS_SESSION_STATE: '1', NoDefaultCurrentDirectoryInExePath: '1' };
}
function absent(path: string): void {
  try { lstatSync(path); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return; deny('Policy source cannot be inspected'); }
  deny('Managed/remote policy source present; unsupported in isolated Phase1');
}
export function assertNoPolicySources(home: string, username: string, check = absent): void {
  for (const path of ['/Library/Application Support/ClaudeCode/managed-settings.json', '/Library/Application Support/ClaudeCode/managed-settings.d',
    '/Library/Managed Preferences/' + username + '/com.anthropic.claudecode.plist', '/Library/Managed Preferences/com.anthropic.claudecode.plist',
    join(home, '.claude', 'remote-settings.json')]) check(path);
}
/** Pinned native _I(): prefer .claude/.config.json, otherwise .claude.json.
 * Legacy env bypasses resolveSettings(); inspect shape only, never log values. */
export function assertNoLegacyGlobalEnvironment(home: string): void {
  const inspect = (path: string) => {
    try { return lstatSync(path); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; return deny('Legacy config cannot be inspected'); }
  };
  const dir = inspect(join(home, '.claude'));
  if (dir && (!dir.isDirectory() || dir.isSymbolicLink())) deny('Legacy config directory is unsafe');
  const preferred = join(home, '.claude', '.config.json');
  const preferredStat = inspect(preferred);
  const path = preferredStat ? preferred : join(home, '.claude.json');
  const stat = preferredStat ?? inspect(path);
  if (!stat) return;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4 * 1024 * 1024) deny('Legacy config file is unsafe');
  let fd: number | undefined;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const current = fstatSync(fd);
    if (!current.isFile() || current.ino !== stat.ino || current.dev !== stat.dev || current.size > 4 * 1024 * 1024) deny('Legacy config changed during inspection');
    const parsed: unknown = JSON.parse(readFileSync(fd, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) deny('Legacy config must be a JSON object');
    const env = (parsed as Record<string, unknown>).env;
    if (Object.hasOwn(parsed, 'env') && (!env || typeof env !== 'object' || Array.isArray(env) || Object.keys(env).length !== 0)) deny('Legacy global config environment overrides are unsupported');
  } catch (error) {
    if (error instanceof ClaudeNativeError) throw error;
    deny('Legacy config cannot be safely parsed');
  } finally { if (fd !== undefined) closeSync(fd); }
}
export function validateNativeStatus(status: Record<string, unknown>): void {
  // Native canonical auth status: apiKeySource omitted iff selected source is none AND explicit API env absent.
  // Pro/Max are naturally ineligible for remote enterprise policy in DQ(); no policy suppression.
  if (!status || status.loggedIn !== true || status.authMethod !== 'claude.ai' || status.apiProvider !== 'firstParty' ||
      Object.hasOwn(status, 'apiKeySource') || !['pro','max'].includes(String(status.subscriptionType).toLowerCase()) ||
      typeof status.email !== 'string' || !status.email || typeof status.orgName !== 'string' || !status.orgName) deny('Native status does not prove Pro/Max subscription OAuth route');
}
export function assertNativeSdkIdentity(status: Record<string, unknown>, account: AccountInfo): void {
  validateNativeStatus(status);
  if (account.apiProvider !== 'firstParty' || (account.apiKeySource !== undefined && account.apiKeySource !== 'none') || account.tokenSource !== undefined ||
      account.email !== status.email || account.organization !== status.orgName ||
      String(account.subscriptionType).toLowerCase().replace(/^claude /,'') !== status.subscriptionType) deny('SDK/native route or identity mismatch');
}
export async function boundedRun(file: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => execFile(file, args, { cwd, env, signal, timeout: 10_000, maxBuffer: 64_000, encoding: 'utf8' }, (error, stdout) => {
    if (error) reject(new ClaudeNativeError({ code: 'approval_denied', message: 'Preflight execution failed; exit=' + (Number.isInteger(error.code) ? error.code : 'unavailable') + '; signal=' + (error.signal || 'none'), preDispatch: true }));
    else resolve(stdout);
  }));
}
export function parseNativeStatus(raw: string): Record<string, unknown> {
  try { const s: unknown = JSON.parse(raw); if (!s || typeof s !== 'object' || Array.isArray(s)) return deny('Native status JSON is not an object'); return s as Record<string, unknown>; }
  catch (e) { if (e instanceof ClaudeNativeError) throw e; return deny('Native status JSON parse failed'); }
}
declare const verified: unique symbol;
export type VerifiedSdkPreflight = { readonly [verified]: true };
type Evidence = { executable: string; cwd: string; env: NodeJS.ProcessEnv; baseEnv: string; status: Record<string, unknown>; sdkAccountVerified?: true };
const proofs = new WeakMap<VerifiedSdkPreflight, Evidence>();
export async function prepareSdkPreflight(input: { executable: string; cwd: string; env: NodeJS.ProcessEnv; signal?: AbortSignal }): Promise<VerifiedSdkPreflight> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') deny('Pinned preflight supports macOS arm64 only');
  const executable = realpathSync(input.executable), cwd = realpathSync(input.cwd), env = closedSdkEnvironment(input.env), sdk = hashes(executable);
  assertNoPolicySources(homedir(), userInfo().username); assertNoLegacyGlobalEnvironment(homedir());
  // Missing/failed machine-policy reads are not evidence of empty settings.
  // Keep explicit managed-source guards too: didNotLoad=false is not policy absence.
  const code = 'import {resolveSettings} from ' + JSON.stringify(pathToFileURL(sdk).href) + '; const s=await resolveSettings({cwd:process.cwd(),settingSources:[]}); if(s.machinePolicy?.didNotLoad !== false || Object.keys(s.effective).length || s.sources.some(x=>Object.keys(x.settings).length)) process.exit(2); console.log("EMPTY");';
  if ((await boundedRun(process.execPath, ['--input-type=module','-e',code], cwd, env, input.signal)).trim() !== 'EMPTY') deny('Settings resolver did not attest empty tiers');
  assertNoLegacyGlobalEnvironment(homedir());
  const raw = await boundedRun(executable, ['--setting-sources=', '--safe-mode', '--settings', JSON.stringify(NATIVE_ISOLATION_SETTINGS), 'auth','status'], cwd, env, input.signal);
  const status = parseNativeStatus(raw); validateNativeStatus(status);
  assertNoPolicySources(homedir(), userInfo().username); assertNoLegacyGlobalEnvironment(homedir());
  const proof = Object.freeze({}) as VerifiedSdkPreflight;
  proofs.set(proof, { executable, cwd, env, baseEnv: fingerprint(input.env), status }); return proof;
}
export function consumeSdkPreflight(proof: VerifiedSdkPreflight, input: { executable: string; cwd: string; env: NodeJS.ProcessEnv }): NodeJS.ProcessEnv {
  const e = proofs.get(proof);
  if (!e || e.executable !== realpathSync(input.executable) || e.cwd !== realpathSync(input.cwd) || e.baseEnv !== fingerprint(input.env)) deny('Preflight scope mismatch');
  closedSdkEnvironment(input.env); hashes(e.executable); assertNoPolicySources(homedir(), userInfo().username); assertNoLegacyGlobalEnvironment(homedir()); return { ...e.env };
}
export function verifySdkPreflightAccount(proof: VerifiedSdkPreflight, account: AccountInfo): void {
  const e = proofs.get(proof); if (!e) deny('Unrecognized preflight proof');
  assertNoPolicySources(homedir(), userInfo().username); assertNoLegacyGlobalEnvironment(homedir()); assertNativeSdkIdentity(e.status, account); e.sdkAccountVerified = true;
}
export function verifiedSdkSpawn(proof: VerifiedSdkPreflight, scope: { executable: string; cwd: string; env: NodeJS.ProcessEnv }, beforeSpawn: () => void): NonNullable<Options['spawnClaudeCodeProcess']> {
  return request => {
    const expected = consumeSdkPreflight(proof, scope);
    // SDK adds empty tracing fields, not arbitrary inherited secrets.
    for (const k of ['TRACEPARENT','TRACESTATE']) if (request.env[k] === '') expected[k] = '';
    if (realpathSync(request.command) !== realpathSync(scope.executable) || realpathSync(request.cwd ?? scope.cwd) !== realpathSync(scope.cwd) || fingerprint(request.env) !== fingerprint(expected) || !request.args.includes('--safe-mode')) deny('SDK spawn does not match verified scope');
    beforeSpawn();
    return spawn(request.command, request.args, { cwd: request.cwd, env: request.env, signal: request.signal, stdio: ['pipe','pipe','ignore'] });
  };
}

/** Opaque verified account equality only, NEVER a token lifetime/epoch or authority. */
export function verifiedSdkAccountIdentityFingerprint(proof: VerifiedSdkPreflight): string {
  const evidence = proofs.get(proof);
  if (!evidence?.sdkAccountVerified) deny('Verified SDK account identity is required');
  return createHash('sha256').update(JSON.stringify({
    email: evidence.status.email, organization: evidence.status.orgName,
    subscription: evidence.status.subscriptionType, provider: evidence.status.apiProvider,
  })).digest('hex');
}

/** Validated native account equality before opening a native resume. Not credential material. */
export function verifiedNativeAccountIdentityFingerprint(proof: VerifiedSdkPreflight): string {
 const evidence = proofs.get(proof); if (!evidence) deny('Verified native preflight required');
 return createHash('sha256').update(JSON.stringify({ email: evidence.status.email, organization: evidence.status.orgName,
 subscription: evidence.status.subscriptionType, provider: evidence.status.apiProvider })).digest('hex');
}
