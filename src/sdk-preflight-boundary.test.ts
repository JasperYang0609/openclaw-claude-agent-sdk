import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedSettings } from '@anthropic-ai/claude-agent-sdk';
// Portable observation seam: independently measured digests, no real native,
// account, policy, or credential access. The generated resolver program and
// production preflight/spawn guards themselves are not replaced.
const observed = vi.hoisted(() => ({
  sdk: '0bd891da0735054d2b85252803830d3f650e92e62c13b321ea104905b1c15e21',
  native: 'e85547190ef8cd983033ba61b17194045a6fea00035da349efeabed86badacc9',
  settings: { effective: {}, sources: [], provenance: {}, machinePolicy: { didNotLoad: false } } as ResolvedSettings,
  statusCalls: 0, policyPresent: false, nativeStatusSettings: undefined as unknown,
}));
vi.mock('node:module', () => ({ createRequire: () => ({ resolve: (name: string) =>
  name.endsWith('/package.json') ? '/fixture/native/package.json' : '/fixture/sdk/sdk.mjs' }) }));
vi.mock('node:fs', async importOriginal => ({ ...await importOriginal<typeof import('node:fs')>(),
  realpathSync: (p: string) => p,
  readFileSync: (p: string) => p,
  lstatSync: (p: string) => {
    if (observed.policyPresent && p === '/Library/Application Support/ClaudeCode/managed-settings.json') return {};
    throw Object.assign(Error('missing fixture'), { code: 'ENOENT' });
  },
}));
vi.mock('node:crypto', () => ({ createHash: () => ({ update: (path: string) => ({
  digest: () => path === '/fixture/native/claude' ? observed.native : observed.sdk,
}) }) }));
vi.mock('node:child_process', () => ({
  spawn: vi.fn(() => { throw Error('REAL_SPAWN_FORBIDDEN'); }),
  execFile: (file: string, args: string[], options: { cwd: string }, callback: (error: Error | null, stdout: string) => void) => {
    if (file === '/fixture/native/claude') {
      observed.statusCalls++;
      observed.nativeStatusSettings = JSON.parse(args[args.indexOf('--settings') + 1]!);
      callback(null, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty',
        subscriptionType: 'pro', email: 'fixture@example.invalid', orgName: 'fixture' }));
      return;
    }
    const code = args[2]!;
    const body = code.replace(/^import \{resolveSettings\} from [^;]+;/, '');
    if (body === code) throw Error('Unexpected settings program');
    // Execute the exact emitted program after replacing only its SDK import.
    const execute = new Function('resolveSettings', 'process', 'console', `return (async()=>{${body}})()`);
    const result: Promise<void> = execute(async () => observed.settings,
      { cwd: () => options.cwd, exit: () => { throw Object.assign(Error('policy denied'), { code: 2 }); } },
      { log: (value: string) => { if (value !== 'EMPTY') throw Error('Unexpected output'); } });
    void result.then(() => callback(null, 'EMPTY'), error => callback(error, ''));
  },
}));
import { homedir, userInfo } from 'node:os';
import { prepareSdkPreflight, consumeSdkPreflight, verifiedSdkSpawn } from './sdk-preflight.js';
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;
const originalArch = Object.getOwnPropertyDescriptor(process, 'arch')!;
const scope = { executable: '/fixture/native/claude', cwd: '/fixture',
  env: { HOME: homedir(), USER: userInfo().username, LOGNAME: userInfo().username } };
beforeEach(() => {
  Object.defineProperty(process, 'platform', { value: 'darwin' });
  Object.defineProperty(process, 'arch', { value: 'arm64' });
  observed.settings = { effective: {}, sources: [], provenance: {}, machinePolicy: { didNotLoad: false } };
  observed.statusCalls = 0; observed.policyPresent = false; observed.nativeStatusSettings = undefined;
});
afterAll(() => {
  Object.defineProperty(process, 'platform', originalPlatform);
  Object.defineProperty(process, 'arch', originalArch);
});
describe('generated preflight settings program', () => {
  it('pins native plugin isolation settings for synthetic auth status with privacy enabled', async () => {
    await prepareSdkPreflight(scope);
    expect(observed.nativeStatusSettings).toEqual({ disableAllHooks: true, autoMemoryEnabled: false,
      enabledPlugins: {
        'cc-plugin-agents-md@builtin': false,
        'cc-plugin-telemetry@builtin': false,
        'cc-plugin-plugin-authoring@builtin': false,
        'cc-plugin-privacy@builtin': true,
      } });
  });
  it('accepts explicitly loaded empty policy before synthetic account verification', async () => {
    const proof = await prepareSdkPreflight(scope);
    expect(consumeSdkPreflight(proof, scope).CLAUDE_CODE_SDK_READS_SESSION_STATE).toBe('1');
    const beforeSpawn = vi.fn(() => { throw Error('STOP_BEFORE_NATIVE'); });
    const spawn = verifiedSdkSpawn(proof, scope, beforeSpawn);
    const request = { command: scope.executable, args: ['--safe-mode'], cwd: scope.cwd,
      env: consumeSdkPreflight(proof, scope), signal: new AbortController().signal };
    expect(() => spawn(request)).toThrow('STOP_BEFORE_NATIVE');
    expect(() => spawn({ ...request, env: { ...request.env, CLAUDE_CODE_SDK_READS_SESSION_STATE: '0' } })).toThrow('scope');
    expect(beforeSpawn).toHaveBeenCalledOnce();
    expect(observed.statusCalls).toBe(1);
  });
  it('seals native advisor and tool-search suppressions into the verified scope', async () => {
    const proof = await prepareSdkPreflight(scope);
    const env = consumeSdkPreflight(proof, scope);
    expect(env.CLAUDE_CODE_DISABLE_ADVISOR_TOOL).toBe('1');
    expect(env.ENABLE_TOOL_SEARCH).toBe('false');
    const beforeSpawn = vi.fn(() => { throw Error('STOP_BEFORE_NATIVE'); });
    const spawn = verifiedSdkSpawn(proof, scope, beforeSpawn);
    expect(() => spawn({ command: scope.executable, args: ['--safe-mode'], cwd: scope.cwd,
      env, signal: new AbortController().signal })).toThrow('STOP_BEFORE_NATIVE');
    expect(beforeSpawn).toHaveBeenCalledOnce();
  });
  it.each([
    ['advisor changed', 'CLAUDE_CODE_DISABLE_ADVISOR_TOOL', '0'],
    ['advisor empty', 'CLAUDE_CODE_DISABLE_ADVISOR_TOOL', ''],
    ['advisor omitted', 'CLAUDE_CODE_DISABLE_ADVISOR_TOOL', null],
    ['tool-search changed', 'ENABLE_TOOL_SEARCH', 'true'],
    ['tool-search empty', 'ENABLE_TOOL_SEARCH', ''],
    ['tool-search omitted', 'ENABLE_TOOL_SEARCH', null],
  ] as const)('rejects native suppression spawn drift: %s', async (_label, key, value) => {
    const proof = await prepareSdkPreflight(scope);
    const env = consumeSdkPreflight(proof, scope);
    if (value === null) delete env[key]; else env[key] = value;
    const beforeSpawn = vi.fn(() => { throw Error('STOP_BEFORE_NATIVE'); });
    const spawn = verifiedSdkSpawn(proof, scope, beforeSpawn);
    expect(() => spawn({ command: scope.executable, args: ['--safe-mode'], cwd: scope.cwd,
      env, signal: new AbortController().signal })).toThrow('scope');
    expect(beforeSpawn).not.toHaveBeenCalled();
  });
  it('rejects extra spawn environment without widening the sealed scope', async () => {
    const proof = await prepareSdkPreflight(scope);
    const beforeSpawn = vi.fn(() => { throw Error('STOP_BEFORE_NATIVE'); });
    const spawn = verifiedSdkSpawn(proof, scope, beforeSpawn);
    expect(() => spawn({ command: scope.executable, args: ['--safe-mode'], cwd: scope.cwd,
      env: { ...consumeSdkPreflight(proof, scope), UNADMITTED_OVERRIDE: 'fixture' },
      signal: new AbortController().signal })).toThrow('scope');
    expect(beforeSpawn).not.toHaveBeenCalled();
  });
  it.each(['profile', 'registry', 'file'] as const)('fails closed when %s policy did not load', async kind => {
    observed.settings.machinePolicy = { didNotLoad: [kind] };
    await expect(prepareSdkPreflight(scope)).rejects.toThrow('Preflight execution failed');
    expect(observed.statusCalls).toBe(0);
  });
  it('does not interpret an absent machine-policy attestation as a successful read', async () => {
    delete observed.settings.machinePolicy;
    await expect(prepareSdkPreflight(scope)).rejects.toThrow('Preflight execution failed');
    expect(observed.statusCalls).toBe(0);
  });
  it('retains the independent explicit managed-source guard', async () => {
    observed.policyPresent = true;
    await expect(prepareSdkPreflight(scope)).rejects.toThrow('Managed/remote policy source present');
    expect(observed.statusCalls).toBe(0);
  });
  it('retains strict platform admission', async () => {
    Object.defineProperty(process, 'platform', { value: 'linux' });
    await expect(prepareSdkPreflight(scope)).rejects.toThrow('macOS arm64 only');
    expect(observed.statusCalls).toBe(0);
  });
  it('retains strict architecture admission', async () => {
    Object.defineProperty(process, 'arch', { value: 'x64' });
    await expect(prepareSdkPreflight(scope)).rejects.toThrow('macOS arm64 only');
    expect(observed.statusCalls).toBe(0);
  });
});
