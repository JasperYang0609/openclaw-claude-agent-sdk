#!/usr/bin/env node
// Release-only entry: the builder embeds exact artifact and host file digests here.
// Never updates a host or grants native consent. Explicit --setup can enable the
// plugin and append exact model choices using conditional native config writes.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, lstat, mkdtemp, open, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EMBEDDED_RELEASE = null; // @release-manifest@
export const TAG = 'v0.1.5-openclaw-2026.12.3';
export const HOST_VERSION = '2026.12.3';
export const HOST_COMMIT = '35632c9775f39912bcbccb3cdc353367c4c2fa44';
export const PATCH_SHA256 = 'd11164a6aeabab87aa4c3fba930c09d80bcaa8fcdae09d960e4bec9fc1c30bb7';
export const BASE_URL = 'https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/download/' + TAG;
export const PLUGIN_ASSET = 'ansai-openclaw-claude-native-0.1.5.tgz';
export const HOST_ASSET = 'openclaw-2026.12.3-ansai-claude-35632c9.tgz';
export const HOST_SHA256 = 'e50cdb08dfa45baa18a0cf9632822d283efbe346465f9b68a415e9174ad11fa4';
export const CAPABILITIES = ['prepareTranscript', 'appendAssistantMessage', 'invokeTool', 'readTurnSnapshot', 'readSettledTurnSnapshot', 'supportsConfiguredMcpTools', 'includeConfiguredMcp'];
const REQUIRED_FILES = ['package.json', 'openclaw.mjs', 'dist/build-info.json', 'dist/plugin-sdk/agent-harness-runtime.js', 'dist/plugin-sdk/agent-harness-runtime.d.ts', 'dist/plugin-sdk/agent-harness.d.ts'];
const MAX_PLUGIN_BYTES = 20 * 1024 * 1024;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };
const cleanPath = value => typeof value === 'string' && value.length > 0 && !/[\x00-\x1f\x7f]/.test(value);

export function validateRelease(release) {
  if (!release || release.schema !== 1 || release.tag !== TAG || release.plugin?.name !== PLUGIN_ASSET ||
      release.plugin.version !== '0.1.5' || !/^[a-f0-9]{64}$/.test(release.plugin.sha256) ||
      !Number.isSafeInteger(release.plugin.bytes) || release.plugin.bytes < 1 || release.plugin.bytes > MAX_PLUGIN_BYTES ||
      release.host?.name !== HOST_ASSET || release.host.sha256 !== HOST_SHA256 ||
      release.host.version !== HOST_VERSION || release.host.commit !== HOST_COMMIT || release.host.patchSha256 !== PATCH_SHA256 ||
      JSON.stringify(release.host.capabilities) !== JSON.stringify(CAPABILITIES)) {
    fail('Invalid or unbuilt release metadata. Use the reviewed, checksum-pinned release installer.');
  }
  const files = release.host.files;
  if (!Array.isArray(files) || files.length < REQUIRED_FILES.length || files.length > 30000) fail('Invalid host file inventory.');
  const seen = new Set();
  let total = 0;
  for (const row of files) {
    if (!Array.isArray(row) || row.length !== 3) fail('Invalid host file record.');
    const [path, hash, size] = row;
    if (!cleanPath(path) || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..') ||
        !(path.startsWith('dist/') || (!path.includes('/') && /\.(mjs|cjs|js|json)$/.test(path))) || seen.has(path) || !/^[a-f0-9]{64}$/.test(hash) ||
        !Number.isSafeInteger(size) || size < 0 || size > 64 * 1024 * 1024) fail('Invalid host file record.');
    seen.add(path); total += size;
  }
  if (total > 1024 * 1024 * 1024 || REQUIRED_FILES.some(path => !seen.has(path))) fail('Incomplete or oversized host file inventory.');
  // This optional representation is embedded by the reviewed revision builder,
  // never accepted from CLI/env/live files. Every byte (including the generated
  // lockfile) remains pinned; absence of evidence preserves the original gate.
  const prepared = release.host.nativePrepared;
  if (prepared !== undefined) {
    if (!prepared || prepared.format !== 'openclaw-native-npm-v1' ||
        prepared.hostArchiveSha256 !== HOST_SHA256 ||
        prepared.reproduction !== 'offline-no-seeded-lockfile' ||
        !/^[0-9]+[.][0-9]+[.][0-9]+$/.test(prepared.nodeVersion) || !/^[0-9]+[.][0-9]+[.][0-9]+$/.test(prepared.npmVersion) ||
        !Array.isArray(prepared.files) || prepared.files.length !== 2 || seen.has('package-lock.json')) {
      fail('Invalid native prepared inventory/provenance.');
    }
    for (const [index, name] of ['package.json', 'package-lock.json'].entries()) {
      const row = prepared.files[index];
      if (!Array.isArray(row) || row.length !== 3 || row[0] !== name || !/^[a-f0-9]{64}$/.test(row[1]) ||
          !Number.isSafeInteger(row[2]) || row[2] < 1 || row[2] > 2 * 1024 * 1024) {
        fail('Invalid native prepared file record.');
      }
    }
    if (total + prepared.files[1][2] > 1024 * 1024 * 1024) fail('Oversized native prepared inventory.');
  }
  return release;
}

export function checkEnvironment(platform = process.platform, arch = process.arch, version = process.versions.node) {
  if (platform !== 'darwin' || arch !== 'arm64') fail('Live installation supports macOS Apple Silicon only. Linux/Windows/x64 are offline-test platforms, not supported live targets.');
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) fail('Unsupported Node version.');
  const [major, minor] = match.slice(1).map(Number);
  if (!((major === 24 && minor >= 16) || (major === 26 && minor >= 1) || major > 26)) fail('Use Node >=24.16.0 <25 or >=26.1.0 (validated: 24.22.3).');
}

const trustedOwner = stat => stat.uid === 0 || stat.uid === process.geteuid?.();

// Protect against other local users, not a compromised current user or root.
async function verifyDirectoryCustody(path, allowStickyLeaf = false) {
  const leaf = await realpath(path);
  for (let current = leaf; ; current = dirname(current)) {
    const stat = await lstat(current);
    const protectedStickyAncestor = stat.uid === 0 && (stat.mode & 0o1000) && (current !== leaf || allowStickyLeaf);
    if (!stat.isDirectory() || stat.isSymbolicLink() || !trustedOwner(stat) ||
        ((stat.mode & 0o022) && !protectedStickyAncestor)) {
      fail('Unsafe directory custody/ancestor: linked, untrusted owner or group/world writable path.');
    }
    if (dirname(current) === current) break;
  }
  return leaf;
}

async function rejectForwarding(root) {
  for (const marker of [join(root, '.openclaw-launcher'), join(root, '.git')]) {
    let present = false;
    try { await lstat(marker); present = true; }
    catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error; }
    if (present) fail('Forwarding launcher marker or Git metadata found. Select the actual release package root; this installer never bypasses native forwarding.');
  }
}

async function regularFile(path, maxBytes) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || !trustedOwner(stat) || (stat.mode & 0o022) || stat.size > maxBytes) fail('Expected a bounded regular file.');
    const bytes = await handle.readFile();
    if (bytes.length !== stat.size || bytes.length > maxBytes) fail('File changed during verification.');
    return bytes;
  } finally { await handle.close(); }
}

export async function verifyHost(hostRoot, release) {
  validateRelease(release);
  if (!cleanPath(hostRoot) || !isAbsolute(hostRoot)) fail('Provide --host-root as an explicit absolute installed OpenClaw package path.');
  const root = await verifyDirectoryCustody(hostRoot);
  await rejectForwarding(root);
  const checkedDirs = new Set();
  async function directory(path) {
    if (checkedDirs.has(path)) return;
    const stat = await lstat(path);
    if (!stat.isDirectory() || stat.isSymbolicLink() || !trustedOwner(stat) || (stat.mode & 0o022)) fail('Host directory is linked or group/world writable; ask its installation owner.');
    checkedDirs.add(path);
  }
  await directory(root);
  const pkg = JSON.parse(await regularFile(join(root, 'package.json'), 2 * 1024 * 1024));
  if (pkg.name !== 'openclaw' || pkg.version !== HOST_VERSION) fail('Wrong host: exact patched OpenClaw 2026.12.3 is required. No host was changed.');
  const observed = [];
  let directoryCount = 0;
  async function inventory(path, prefix = '') {
    if (++directoryCount > 30000) fail('Oversized host directory inventory.');
    await directory(path);
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const relative = prefix + entry.name;
      const selected = prefix || /\.(mjs|cjs|js|json)$/.test(entry.name);
      if (entry.isDirectory()) {
        if (prefix || entry.name === 'dist') await inventory(join(path, entry.name), relative + '/');
      } else if (selected) {
        if (!entry.isFile()) fail('Linked or special host core file.');
        observed.push(relative);
        if (observed.length > 30000) fail('Oversized host file inventory.');
      } else if (entry.name === 'dist') fail('Linked or invalid host dist directory.');
    }
  }
  await inventory(root);
  // Select a whole representation, never a mix-and-match exception list.
  const files = observed.includes('package-lock.json') && release.host.nativePrepared
    ? [...release.host.files.filter(([path]) => path !== 'package.json'), ...release.host.nativePrepared.files]
    : release.host.files;
  const expected = files.map(([path]) => path).sort();
  if (JSON.stringify(observed.sort()) !== JSON.stringify(expected)) fail('Host core inventory mismatch: missing or additional unverified files. No host was changed.');
  for (const [relative, hash, size] of files) {
    const parts = relative.split('/');
    let current = root;
    for (const part of parts.slice(0, -1)) { current = join(current, part); await directory(current); }
    const path = join(root, relative);
    const bytes = await regularFile(path, size);
    if (bytes.length !== size || sha256(bytes) !== hash) fail('Host capability/build fingerprint mismatch: ' + relative + '. Stock or separately rebuilt hosts are not accepted by this release entry. No host was changed.');
  }
  const build = JSON.parse(await regularFile(join(root, 'dist/build-info.json'), 65536));
  if (build.version !== HOST_VERSION || build.commit !== HOST_COMMIT) fail('Wrong patched-host build identity. No host was changed.');
  return root;
}

export function checkDownloadUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(url.hostname)) fail('Refusing an untrusted or non-HTTPS download redirect.');
  if (url.hostname === 'github.com' && !url.href.startsWith(BASE_URL + '/')) fail('Refusing an unpinned GitHub release URL.');
  return url;
}

export async function downloadPlugin(url, fetcher = fetch) {
  for (let redirects = 0; redirects <= 5; redirects++) {
    checkDownloadUrl(url);
    const response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'ansai-claude-release-installer/0.1.5' } });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) fail('Download redirect has no location.');
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok) { await response.body?.cancel(); fail('Release download failed: HTTP ' + response.status + '. No retry or installation was attempted.'); }
    const declared = Number(response.headers.get('content-length'));
    if (declared > MAX_PLUGIN_BYTES) { await response.body?.cancel(); fail('Release download exceeds size limit.'); }
    const chunks = []; let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_PLUGIN_BYTES) fail('Release download exceeds size limit.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  fail('Too many release redirects.');
}

export function verifyPlugin(bytes, release) {
  if (bytes.length !== release.plugin.bytes || sha256(bytes) !== release.plugin.sha256) fail('Plugin SHA256/size mismatch. Nothing was installed.');
}

export function parseArgs(args) {
  const options = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const key = { '--host-root': 'hostRoot', '--assets-dir': 'assetsDir', '--check-only': 'checkOnly', '--setup': 'setup', '--agent': 'agent', '--help': 'help' }[arg];
    if (!key || Object.hasOwn(options, key)) fail('Unknown or duplicate option: ' + arg + '. No host-update, force, yes or consent-bypass option is supported.');
    if (key === 'checkOnly' || key === 'help' || key === 'setup') options[key] = true;
    else { const value = args[++i]; if (!cleanPath(value) || value.startsWith('--')) fail('Missing option value.'); options[key] = value; }
  }
  if (options.agent && (!options.setup || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(options.agent))) fail('--agent requires --setup and a canonical agent id.');
  return options;
}

async function confirmInstall() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await rl.question('I verified this package is the intended serving installation and reviewed THIRD_PARTY_NOTICES. Type INSTALL ansai-claude-native to continue: ')) === 'INSTALL ansai-claude-native'; }
  finally { rl.close(); }
}

async function nativeInstall(root, archive) {
  // No shell, force, automatic consent, enable, model, login, update or restart.
  const child = spawn(process.execPath, [join(root, 'openclaw.mjs'), 'plugins', 'install', 'npm-pack:' + archive, '--no-enable'], { stdio: 'inherit', shell: false });
  return await new Promise((resolveResult, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => resolveResult({ code, signal }));
  });
}

export async function installRelease(options, release, dependencies = {}) {
  // Dependencies are ordinary module-test seams, never CLI/environment bypasses.
  validateRelease(release);
  checkEnvironment(...(dependencies.environment ?? [process.platform, process.arch, process.versions.node]));
  const log = dependencies.log ?? console.log;
  if (options.setup) return await setupRelease(options, release, dependencies);
  const root = await verifyHost(options.hostRoot, release);
  log('Verified complete pinned host core inventory for ' + HOST_VERSION + ' / ' + HOST_COMMIT.slice(0, 12) + '.');
  log('Selected CLI: ' + join(root, 'openclaw.mjs'));
  log('File verification is not proof that a running Gateway uses this package. The operator and native ownership admission must confirm the target.');
  if (!options.checkOnly && !(dependencies.isTTY ?? (process.stdin.isTTY && process.stdout.isTTY))) fail('Interactive terminal required. No installation without operator and native confirmations.');
  const tempParent = await verifyDirectoryCustody(tmpdir(), true);
  const stage = await mkdtemp(join(tempParent, 'claude-native-release-'));
  await chmod(stage, 0o700);
  let invoked = false;
  try {
    await verifyDirectoryCustody(stage);
    const bytes = options.assetsDir
      ? await regularFile(join(resolve(options.assetsDir), PLUGIN_ASSET), MAX_PLUGIN_BYTES)
      : await (dependencies.download ?? downloadPlugin)(BASE_URL + '/' + PLUGIN_ASSET);
    verifyPlugin(bytes, release);
    const archive = join(stage, PLUGIN_ASSET);
    await writeFile(archive, bytes, { flag: 'wx', mode: 0o600 });
    log('Plugin ' + release.plugin.version + ' SHA256 verified: ' + release.plugin.sha256);
    if (options.checkOnly) { log('CHECK ONLY: no CLI executed; no host/config/login/model/service change. Live capability and account acceptance remain separate.'); return { checked: true }; }
    log('Next: native plugin installer with --no-enable. It may record installation metadata and refresh an already-enabled plugin; this flag does not disable it.');
    log('Native source trust, capabilities and install-policy prompts remain required. No host replacement, model change, login or service restart is performed by this entry.');
    if (!await (dependencies.confirm ?? confirmInstall)()) fail('Declined. Nothing was installed.');
    // Recheck after the human wait; do not run a substituted package/archive.
    await verifyHost(root, release);
    await verifyDirectoryCustody(stage);
    verifyPlugin(await regularFile(archive, MAX_PLUGIN_BYTES), release);
    invoked = true;
    const result = await (dependencies.runNative ?? nativeInstall)(root, archive);
    if (result.code !== 0 || result.signal) fail('Native installer did not confirm success. Inspect plugin state before any retry; an accepted mutation may still finish. Verified archive retained: ' + archive);
    log('Native install command completed. Verify plugins inspect ansai-claude-native --runtime before separately approving activation/account/model tests.');
    log('Verified archive retained for readback/recovery: ' + archive);
    return { checked: true, installed: true, archive };
  } catch (error) {
    if (invoked) log('No automatic retry or rollback. Native outcome may require inspection; retained artifacts: ' + stage);
    throw error;
  } finally {
    // Never remove an archive that an accepted asynchronous install may still use.
    if (!invoked) await rm(stage, { recursive: true, force: true });
  }
}


// Native contracts: docs/cli/{gateway/query,config,plugins/install}.md,
// src/cli/{daemon-cli/status.gather,plugins-inspect-command}.ts (pinned host).
export const SETUP_MODELS = Object.freeze(['haiku', 'sonnet', 'opus'].map(name => 'ansai-claude-native/claude-' + name + '-5-5'));
const PLUGIN_ID = 'ansai-claude-native';
const STATUS_ARGS = ['gateway', 'status', '--deep', '--require-rpc', '--json'];

export async function setupCommand(root, args, interactive = false) {
  const child = spawn(root ? process.execPath : 'openclaw', root ? [join(root, 'openclaw.mjs'), ...args] : args,
    { shell: false, stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
  let stdout = ''; let size = 0; let oversized = false; let timedOut = false;
  // Only read commands have a short deadline. Mutations retain native budgets;
  // interrupting an accepted mutation never licenses a retry.
  const timer = interactive ? null : setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 30_000);
  if (!interactive) {
    child.stdout.on('data', chunk => { size += chunk.length; if (size > 4 * 1024 * 1024) { oversized = true; child.kill(); } else stdout += chunk; });
    // Native error bodies can contain private configuration; do not echo or log them.
    child.stderr.on('data', chunk => { size += chunk.length; if (size > 4 * 1024 * 1024) { oversized = true; child.kill(); } });
  }
  return await new Promise((resolveResult, reject) => {
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', (code, signal) => { clearTimeout(timer); resolveResult({ code, signal, stdout, oversized, timedOut }); });
  });
}

async function confirmSetup({ message, token }) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return await rl.question(message + '\nType ' + token + ' to continue: ') === token; }
  finally { rl.close(); }
}

function commandJson(result, label) {
  if (result.code !== 0 || result.signal || result.oversized || result.timedOut) fail(label + ' failed or returned an unknown outcome. No automatic retry.');
  try { return JSON.parse(result.stdout); }
  catch { fail(label + ' returned invalid JSON. No automatic retry.'); }
}

export function servingPackage(status, discovery = false) {
  let url;
  try { url = new URL(status?.rpc?.url); } catch { fail('Serving target unknown: local RPC URL required.'); }
  if (!['ws:', 'wss:'].includes(url.protocol) || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) || url.username || url.password ||
      status.rpc.ok !== true || status.rpc.kind !== 'read' || status.service?.targetRole !== 'target' ||
      status.service.loaded !== true || status.service.runtime?.status !== 'running' ||
      (!discovery && status.service.installationDrift != null) || status.config?.mismatch === true ||
      !cleanPath(status.config?.cli?.path) || !isAbsolute(status.config.cli.path) ||
      status.config.cli.path !== status.config?.daemon?.path || status.config.cli.valid === false || status.config.daemon.valid === false ||
      !Array.isArray(status.extraServices) || status.extraServices.length) {
    fail('Serving target unsafe or ambiguous: require local read RPC, running target service, matching config and no installation drift/extra services.');
  }
  const layout = status.service.layout;
  const root = layout?.packageRootReal ?? layout?.packageRoot;
  if (!cleanPath(root) || !isAbsolute(root) || layout.entrypointSourceCheckout === true || layout.packageVersion !== HOST_VERSION ||
      status.rpc.server?.version !== HOST_VERSION || typeof status.rpc.server?.buildId !== 'string') {
    fail('Serving package/build identity unknown or unsupported. No mutation.');
  }
  return root;
}

export function chooseSetupAgent(rows, requested) {
  if (!Array.isArray(rows) || !rows.length || rows.some(row => !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(row?.id)) || new Set(rows.map(row => row.id)).size !== rows.length) fail('Invalid configured agent inventory.');
  if (requested) {
    if (!rows.some(row => row.id === requested)) fail('--agent is not a configured agent.');
    if (rows.find(row => row.id === requested).admissionRefusal) fail('Selected agent admission refused; resolve it before setup.');
    return requested;
  }
  if (rows.length !== 1) fail('Multiple configured agents: rerun with --agent ID. Nothing was installed.');
  if (rows[0].admissionRefusal) fail('Selected agent admission refused; resolve it before setup.');
  return rows[0].id;
}

// Mirrors src/provider.ts for these three exact release models only; no credentials.
export function setupProviderCatalog() {
  return { baseUrl: 'https://claude-native.invalid', api: 'anthropic-messages', models: SETUP_MODELS.map(ref => ({
    id: ref.split('/')[1], name: 'Claude ' + ref.split('-')[3][0].toUpperCase() + ref.split('-')[3].slice(1) + ' 5.5 (subscription)',
    api: 'anthropic-messages', reasoning: true, input: ['text', 'image'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 1_000_000, maxTokens: 128_000,
  })) };
}

export function planSetupConfig(agents = {}, models = {}, plugins = {}, agent, meta = {}) {
  if ([agents, models, plugins].some(value => !value || typeof value !== 'object' || Array.isArray(value))) fail('Invalid native configuration shape. No mutation.');
  if (plugins.enabled === false) fail('Plugin globally disabled; setup does not change this guard. No mutation.');
  const edits = [];
  const own = agents.entries?.[agent]?.modelPolicy;
  const defaults = agents.defaults ?? {};
  // Per-agent only overrides when it owns allow; default {} opts out of legacy maps.
  const policy = own && Object.hasOwn(own, 'allow') ? own : defaults.modelPolicy;
  const ownsAllow = !!own && Object.hasOwn(own, 'allow');
  const path = 'agents.entries.' + agent + '.modelPolicy.allow';
  if (!policy && meta.migrations?.modelPolicyAllowlist !== true && Object.keys(defaults.models ?? {}).length) fail('Legacy model-map restriction requires native migration/review before setup. No mutation.');
  const allow = policy?.allow ?? [];
  if (!Array.isArray(allow) || allow.some(ref => typeof ref !== 'string')) fail('Unsupported model policy. No mutation.');
  if (allow.length) {
    const next = [...allow, ...SETUP_MODELS.filter(ref => !allow.includes(ref))];
    if (next.length !== allow.length) edits.push(ownsAllow ? { path, before: allow, value: next } : { path, value: next, absent: true });
  }
  if (models.mode && !['merge', 'replace'].includes(models.mode)) fail('Unsupported catalog mode. No mutation.');
  const canonicalRuntime = value => value === undefined || (value && !Array.isArray(value) && Object.keys(value).length === 1 && value.id === PLUGIN_ID);
  const provider = models.providers?.[PLUGIN_ID];
  if (provider !== undefined) {
    // Never overwrite custom endpoint/auth/model settings, even in merge mode.
    const canonical = setupProviderCatalog();
    if (provider.baseUrl !== canonical.baseUrl || provider.api !== canonical.api ||
        Object.keys(provider).some(key => !['baseUrl', 'api', 'models', 'agentRuntime'].includes(key)) || !canonicalRuntime(provider.agentRuntime) ||
        !Array.isArray(provider.models)) {
      fail('Existing same-provider custom catalog requires manual review. No mutation.');
    }
    for (const row of provider.models) {
      if (Object.keys(row).some(key => !['id', 'name', 'api', 'reasoning', 'input', 'cost', 'contextWindow', 'maxTokens', 'agentRuntime'].includes(key)) || !canonicalRuntime(row.agentRuntime) ||
          (row.api !== undefined && row.api !== canonical.api)) fail('Custom same-provider model settings require manual review. No mutation.');
    }
    const missing = canonical.models.filter(model => !provider.models.some(row => row.id === model.id));
    if (missing.length) edits.push({ path: 'models.providers.' + PLUGIN_ID + '.models', before: provider.models, value: [...provider.models, ...missing] });
  } else if (models.mode === 'replace') {
    edits.push({ path: 'models.providers.' + PLUGIN_ID, value: setupProviderCatalog(), absent: true });
  }
  return edits;
}

export function setupExitCode(result) { return result?.ready === false ? 2 : 0; }

export async function setupRelease(options, release, dependencies = {}) {
  validateRelease(release);
  checkEnvironment(...(dependencies.environment ?? [process.platform, process.arch, process.versions.node]));
  const run = dependencies.runCommand ?? setupCommand;
  const log = dependencies.log ?? console.log;
  const confirm = dependencies.confirmSetup ?? confirmSetup;
  const targetEnv = dependencies.env ?? process.env;
  const checkTargetEnv = () => {
    if (['OPENCLAW_GATEWAY_URL', 'OPENCLAW_GATEWAY_PORT'].some(key => targetEnv[key]?.trim())) fail('Gateway URL/PORT overrides are unsupported in setup. Use the intended local profile without changing or bypassing its policy.');
  };
  checkTargetEnv();
  // PATH CLI is used only for native discovery. The selected CLI is not executed
  // until verifyHost has completed ALL custody, inventory and native-prepared checks.
  const first = commandJson(await run(null, STATUS_ARGS), 'Host discovery');
  const root = await verifyHost(servingPackage(first, true), release);
  if (options.hostRoot && (!isAbsolute(options.hostRoot) || await realpath(options.hostRoot) !== root)) fail('Explicit --host-root does not match the actual serving package.');
  const build = JSON.parse(await regularFile(join(root, 'dist/build-info.json'), 65536));
  const identity = status => JSON.stringify([status.rpc?.url, status.config?.cli?.path, status.config?.daemon?.path, status.service?.runtime?.pid ?? null]);
  const firstIdentity = identity(first);
  const checkServing = (status, discovery = false) => {
    if (servingPackage(status, discovery) !== root || status.rpc.server.buildId !== build.buildId || !build.buildId || identity(status) !== firstIdentity) fail('Stale or mismatched actual server build/root/target. No further mutation.');
  };
  checkServing(first, true);
  const bytes = options.assetsDir ? await regularFile(join(resolve(options.assetsDir), PLUGIN_ASSET), MAX_PLUGIN_BYTES)
    : await (dependencies.download ?? downloadPlugin)(BASE_URL + '/' + PLUGIN_ASSET);
  verifyPlugin(bytes, release);
  // Initial PATH/package drift is advisory only: use the fully verified serving
  // package for a second read, requiring identical target identity and no drift.
  checkServing(commandJson(await run(root, STATUS_ARGS), 'Verified host discovery'));
  if (options.checkOnly) {
    log('CHECK ONLY: host/serving build/archive verified with native read-only discovery; no prompts, installation, config, account or model calls.');
    return { checked: true };
  }
  if (!(dependencies.isTTY ?? (process.stdin.isTTY && process.stdout.isTTY))) fail('Interactive terminal required.');
  const json = async args => commandJson(await run(root, args), args.slice(0, 2).join(' '));
  const get = async path => {
    const result = await run(root, ['config', 'get', path, '--json']);
    if (result.code === 1 && !result.signal) {
      let data; try { data = JSON.parse(result.stdout); } catch { /* fail closed below */ }
      if (data?.ok === false && data.error?.message?.startsWith('Config path is valid but unset: ' + path + '.')) return {};
    }
    return commandJson(result, 'Config read');
  };
  const checkLocalMode = async () => {
    checkTargetEnv();
    const gateway = await get('gateway');
    if (gateway?.mode !== 'local') fail('Setup requires explicit gateway.mode=local; remote/unknown targets are not changed or admitted.');
    // Pinned native connection-details/paths contract. Named profiles without
    // an explicit port need native operator review, not a guessed profile port.
    const port = gateway.port ?? (targetEnv.OPENCLAW_PROFILE?.trim() ? null : 18789);
    const configuredUrl = (gateway.tls?.enabled === true ? 'wss' : 'ws') + '://127.0.0.1:' + port;
    if (!Number.isInteger(port) || port < 1 || port > 65535 || configuredUrl !== first.rpc.url) fail('Configured local Gateway port/TLS does not match the verified serving target. No mutation.');
    // Native assertion sees the CLI's global dotenv too; never clear or replace
    // URL selection/auth. A different resolved endpoint is refused pre-connect.
    await json(['gateway', 'call', 'status', '--expect-url', first.rpc.url, '--json']);
  };
  await checkLocalMode();
  const agent = chooseSetupAgent(await json(['agents', 'list', '--json']), options.agent);
  const agents = await get('agents'); const models = await get('models'); const plugins = await get('plugins'); const meta = await get('meta');
  const edits = planSetupConfig(agents, models, plugins, agent, meta);
  const reports = await json(['plugins', 'inspect', '--all', '--json']);
  if (!Array.isArray(reports)) fail('Unknown plugin inventory. No mutation.');
  const matches = reports.filter(row => row.plugin?.id === PLUGIN_ID);
  if (matches.length > 1) fail('Ambiguous installed plugin identity. No mutation.');
  const previous = matches[0];
  if (previous && (!previous.install || !/^0\.1\.[0-5]$/.test(previous.plugin.version))) fail('Unmanaged or unsupported existing plugin version; manual review required. No mutation.');
  const integrity = 'sha512-' + createHash('sha512').update(bytes).digest('base64');
  const sameArtifact = previous && (previous.install.integrity ?? previous.install.npmIntegrity) === integrity;
  const replace = previous && (previous.plugin.version !== release.plugin.version || !sameArtifact);
  const install = !previous || replace;
  if (!install && ((plugins.deny ?? []).includes(PLUGIN_ID) || ((plugins.allow ?? []).length && !plugins.allow.includes(PLUGIN_ID)))) fail('Existing plugin blocked by policy; enable cannot alter it. Review policy before setup. No mutation.');
  const token = 'INSTALL AND ENABLE ' + PLUGIN_ID + ' ' + release.plugin.version;
  const message = 'Install/enable exact ' + PLUGIN_ASSET + ' SHA256 ' + release.plugin.sha256 + ' from ' + BASE_URL +
    '. Native install may add the plugin to an existing allowlist and remove it from deny; native trust, capability and install-policy prompts remain. ' +
    'Agent: ' + agent + '. Append only the three exact 5.5 model refs to the selected agent policy (copying an inherited restriction, never broadening other agents); add missing canonical catalog rows only when needed. Default model/fallbacks stay unchanged. Review THIRD_PARTY_NOTICES. No login, inference, host update, reload or restart.';
  if (!await confirm({ message, token })) fail('Declined. Nothing was installed or configured.');
  if (replace && !await confirm({ message: 'Replace installed ' + PLUGIN_ID + ' ' + previous.plugin.version + ' with exact ' + release.plugin.version +
      ' (stored artifact identity ' + (sameArtifact ? 'matched' : 'different or unknown') + ') using one native --force install from ' + BASE_URL + '/' + PLUGIN_ASSET + '? This is replacement, not a retry.',
      token: 'REPLACE ' + previous.plugin.version + ' WITH ' + release.plugin.version })) fail('Replacement declined. No mutation.');
  await checkLocalMode();
  await verifyHost(root, release);
  checkServing(await json(STATUS_ARGS));
  // Consent can take time: reject a stale plan before installing anything.
  for (const [path, before] of [['agents', agents], ['models', models], ['plugins', plugins], ['meta', meta]]) {
    if (JSON.stringify(await get(path)) !== JSON.stringify(before)) fail('Configuration changed during consent. No mutation; review a fresh plan.');
  }
  if (JSON.stringify(await json(['plugins', 'inspect', '--all', '--json'])) !== JSON.stringify(reports)) fail('Plugin inventory changed during consent. No mutation.');
  let archive; let invoked = false; let stage;
  const mutate = async args => {
    await checkLocalMode();
    await verifyHost(root, release);
    checkServing(await json(STATUS_ARGS));
    invoked = true;
    const result = await run(root, args, true);
    if (result.code !== 0 || result.signal || result.oversized) fail('Native mutation failed or outcome unknown; inspect saved state before any retry. No automatic retry/reinstall/reload.');
  };
  try {
    if (install) {
      const parent = await verifyDirectoryCustody(tmpdir(), true);
      stage = await mkdtemp(join(parent, 'claude-native-release-')); await chmod(stage, 0o700);
      await verifyDirectoryCustody(stage); archive = join(stage, PLUGIN_ASSET);
      await writeFile(archive, bytes, { flag: 'wx', mode: 0o600 });
      verifyPlugin(await regularFile(archive, MAX_PLUGIN_BYTES), release);
      await mutate(['plugins', 'install', 'npm-pack:' + archive, ...(replace ? ['--force'] : [])]);
    }
    let inspection = await json(['plugins', 'inspect', PLUGIN_ID, '--runtime', '--json']);
    if (inspection.plugin?.version !== release.plugin.version) fail('Installed plugin version readback mismatch. No retry.');
    if (inspection.plugin.enabled === false) {
      await mutate(['plugins', 'enable', PLUGIN_ID]);
      inspection = await json(['plugins', 'inspect', PLUGIN_ID, '--runtime', '--json']);
    }
    if (inspection.gatewayRuntime?.state !== 'active') {
      log('PENDING ACTIVATION: install saved, Gateway runtime not confirmed active (CLI loaded is not proof). Use native inspection/recovery; no automatic reload or reinstall.');
      return { checked: true, installed: install, ready: false, state: 'pending-activation', agent, archive };
    }
    for (const edit of edits) {
      const currentPlan = planSetupConfig(await get('agents'), await get('models'), await get('plugins'), agent, await get('meta'));
      if (!currentPlan.some(current => JSON.stringify(current) === JSON.stringify(edit))) fail('Setup plan changed after installation; no further config writes. Inspect current policy/catalog.');
      await mutate(['config', 'set', edit.path, JSON.stringify(edit.value), '--strict-json',
        ...(edit.absent ? ['--expect-current-absent'] : ['--expect-current-json', JSON.stringify(edit.before)])]);
      if (JSON.stringify(await get(edit.path)) !== JSON.stringify(edit.value)) fail('Conditional config readback mismatch. Stop; no retry.');
    }
    checkServing(await json(STATUS_ARGS));
    inspection = await json(['plugins', 'inspect', PLUGIN_ID, '--runtime', '--json']);
    if (inspection.plugin?.version !== release.plugin.version || inspection.gatewayRuntime?.state !== 'active') fail('Plugin runtime changed during setup. No retry.');
    // Default view on the bound live Gateway; no provider filter or offline cache.
    await checkLocalMode();
    const catalog = await json(['gateway', 'call', 'models.list', '--expect-url', first.rpc.url, '--params', JSON.stringify({ agentId: agent, view: 'default', includeDetails: true }), '--json']);
    if (!Array.isArray(catalog.models)) fail('Model catalog readback unknown. No inference or login attempted.');
    const ready = SETUP_MODELS.every(ref => { const matches = catalog.models.filter(row => row.provider + '/' + row.id === ref); return matches.length === 1 && matches[0].available === true; });
    log('Session-only selection: /model ansai-claude-native/claude-sonnet-5-5 -s');
    log(ready ? 'READY (catalog only): all three exact 5.5 models available; entitlement/inference not tested.' :
      'PENDING ACCOUNT/CATALOG: plugin installed and active, but three choices are not all available. This is not an install failure or proof of missing login. If not signed in, the user must complete native Claude login (claude auth login); otherwise inspect catalog/account readiness. No auto-login, probe or retry.');
    return { checked: true, installed: install, ready, state: ready ? 'catalog-ready' : 'pending-account-catalog', agent, archive };
  } finally {
    if (archive && invoked) log('Verified archive retained for inspection/recovery: ' + archive);
    if (stage && !invoked) await rm(stage, { recursive: true, force: true });
  }
}

export async function runInstallerCli(args, release, dependencies = {}) {
  const options = parseArgs(args);
  if (options.help) {
    (dependencies.log ?? console.log)('Usage: node install.mjs [--setup [--agent ID]] [--host-root /absolute/installed/openclaw] [--check-only] [--assets-dir /downloaded/release]\nWithout --setup, --host-root is required and installation remains --no-enable.\nRequires macOS arm64, supported Node and the exact released patched host. Host installation is a separate operator/native-updater step.');
    return 0;
  }
  return setupExitCode(await installRelease(options, release, dependencies));
}

// Node canonicalizes import.meta.url; argv may retain a symlinked macOS tmp path.
if (process.argv[1] && await realpath(process.argv[1]).catch(() => null) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runInstallerCli(process.argv.slice(2), EMBEDDED_RELEASE);
  } catch (error) {
    console.error('BLOCKED: ' + error.message);
    console.error('For a stock/mismatched host, stop here. Review INSTALL.md and the checksum-pinned ' + HOST_ASSET + '; only its installation owner/native updater may replace it. This entry never switches a working Gateway.');
    process.exitCode = 1;
  }
}
