#!/usr/bin/env node
// Release-only entry: the builder embeds exact artifact and host file digests here.
// This script never installs/updates a host, edits configuration, or grants consent.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { chmod, lstat, mkdtemp, open, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EMBEDDED_RELEASE = null; // @release-manifest@
export const TAG = 'v0.1.4-openclaw-2026.12.3';
export const HOST_VERSION = '2026.12.3';
export const HOST_COMMIT = '0a0458c34d79b1c3e3edebf0b08811d4e4c6c6f2';
export const PATCH_SHA256 = '918c70671fe09bb4f35aa50b948e043a0a74efa311d77db0848fc885edcff02a';
export const BASE_URL = 'https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/download/' + TAG;
export const PLUGIN_ASSET = 'ansai-openclaw-claude-native-0.1.4.tgz';
export const HOST_ASSET = 'openclaw-2026.12.3-ansai-claude-0a0458c.tgz';
export const HOST_SHA256 = '387a91dc3162cb74cf121399f61592111721ea23cc4666235df2794730cee409';
export const CAPABILITIES = ['prepareTranscript', 'appendAssistantMessage', 'invokeTool', 'readTurnSnapshot', 'readSettledTurnSnapshot', 'supportsConfiguredMcpTools', 'includeConfiguredMcp'];
const REQUIRED_FILES = ['package.json', 'openclaw.mjs', 'dist/build-info.json', 'dist/plugin-sdk/agent-harness-runtime.js', 'dist/plugin-sdk/agent-harness-runtime.d.ts', 'dist/plugin-sdk/agent-harness.d.ts'];
const MAX_PLUGIN_BYTES = 20 * 1024 * 1024;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = message => { throw new Error(message); };
const cleanPath = value => typeof value === 'string' && value.length > 0 && !/[\x00-\x1f\x7f]/.test(value);

export function validateRelease(release) {
  if (!release || release.schema !== 1 || release.tag !== TAG || release.plugin?.name !== PLUGIN_ASSET ||
      release.plugin.version !== '0.1.4' || !/^[a-f0-9]{64}$/.test(release.plugin.sha256) ||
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
    const response = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(60000), headers: { 'User-Agent': 'ansai-claude-release-installer/0.1.4' } });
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
    const key = { '--host-root': 'hostRoot', '--assets-dir': 'assetsDir', '--check-only': 'checkOnly', '--help': 'help' }[arg];
    if (!key || Object.hasOwn(options, key)) fail('Unknown or duplicate option: ' + arg + '. No host-update, force, yes or consent-bypass option is supported.');
    if (key === 'checkOnly' || key === 'help') options[key] = true;
    else { const value = args[++i]; if (!cleanPath(value) || value.startsWith('--')) fail('Missing option value.'); options[key] = value; }
  }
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

// Node canonicalizes import.meta.url; argv may retain a symlinked macOS tmp path.
if (process.argv[1] && await realpath(process.argv[1]).catch(() => null) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) console.log('Usage: node install.mjs --host-root /absolute/installed/openclaw [--check-only] [--assets-dir /downloaded/release]\nRequires macOS arm64, supported Node and the exact released patched host. Host installation is a separate operator/native-updater step.');
    else await installRelease(options, EMBEDDED_RELEASE);
  } catch (error) {
    console.error('BLOCKED: ' + error.message);
    console.error('For a stock/mismatched host, stop here. Review INSTALL.md and the checksum-pinned ' + HOST_ASSET + '; only its installation owner/native updater may replace it. This entry never switches a working Gateway.');
    process.exitCode = 1;
  }
}
