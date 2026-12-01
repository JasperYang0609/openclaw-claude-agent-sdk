import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { homedir, userInfo } from 'node:os';
import { PINNED_RUNTIME, assertNoLegacyGlobalEnvironment, assertNativeSdkIdentity, assertNoPolicySources, closedSdkEnvironment, parseNativeStatus, validateNativeStatus, consumeSdkPreflight, boundedRun, type VerifiedSdkPreflight } from './sdk-preflight.js';
import { CLAUDE_AGENT_SDK_VERSION } from './constants.js';
const status = { loggedIn:true, authMethod:'claude.ai', apiProvider:'firstParty', email:'fixture@example.invalid', orgName:'fixture', subscriptionType:'pro' };
const account = { email:status.email, organization:status.orgName, apiProvider:'firstParty' as const, subscriptionType:'Claude Pro' };
const env = { HOME:homedir(), USER:userInfo().username, LOGNAME:userInfo().username, PATH:process.env.PATH };
describe('matching native SDK preflight', () => {
 it('pins the independently measured SDK 0.3.328 and native 2.1.328 release',()=>{
   expect(PINNED_RUNTIME).toEqual({ sdkVersion:'0.3.328', nativeVersion:'2.1.328',
     sdkSha256:'0bd891da0735054d2b85252803830d3f650e92e62c13b321ea104905b1c15e21',
     nativeSha256:'e85547190ef8cd983033ba61b17194045a6fea00035da349efeabed86badacc9' });
   expect(CLAUDE_AGENT_SDK_VERSION).toBe('0.3.328');
   expect(closedSdkEnvironment(env).CLAUDE_AGENT_SDK_VERSION).toBe('0.3.328');
 });
 it('requires native status plus same SDK identity, not missing-field inference',()=>expect(()=>assertNativeSdkIdentity(status,account)).not.toThrow());
 it.each(['team','enterprise','unknown','professional',null])('rejects unsupported plan %s',subscriptionType=>expect(()=>validateNativeStatus({...status,subscriptionType})).toThrow());
 it.each(['none','ANTHROPIC_API_KEY','/login managed key',undefined,null])('rejects native source presence %s',apiKeySource=>expect(()=>validateNativeStatus({...status,apiKeySource})).toThrow());
 it.each([{loggedIn:false},{authMethod:'api_key'},{apiProvider:'gateway'},{email:null},{orgName:null}])('rejects invalid native status %j',delta=>expect(()=>validateNativeStatus({...status,...delta})).toThrow());
 it.each([{email:'other'},{organization:'other'},{subscriptionType:'Max'},{apiKeySource:'key'},{tokenSource:'env'},{apiProvider:'bedrock'},{}])('rejects SDK contradiction %j',delta=>{ const a=Object.keys(delta).length?{...account,...delta}:{}; expect(()=>assertNativeSdkIdentity(status,a)).toThrow(); });
 it('preserves native env and normal SDK policy entrypoint without arbitrary secrets',()=>{ const e=closedSdkEnvironment({...env,SECRET:'hidden'}); expect(e.USER).toBe(env.USER);expect(e.CLAUDE_CODE_ENTRYPOINT).toBe('sdk-ts');expect(e.SECRET).toBeUndefined(); });
 it.each(['CLAUDE_CODE_ENTRYPOINT','CLAUDE_CONFIG_DIR','CLAUDE_CODE_OAUTH_TOKEN','CLAUDE_CODE_REMOTE_SETTINGS_PATH','ANTHROPIC_API_KEY','CLAUDE_CODE_SAFE_MODE'])('rejects caller override %s',key=>expect(()=>closedSdkEnvironment({...env,[key]:'x'})).toThrow());
 it('owns the fixed SDK session-state environment value',()=>{
   expect(closedSdkEnvironment(env).CLAUDE_CODE_SDK_READS_SESSION_STATE).toBe('1');
 });
 it.each(['0','1','arbitrary'])('rejects caller session-state override %s',value=>{
   expect(()=>closedSdkEnvironment({...env,CLAUDE_CODE_SDK_READS_SESSION_STATE:value})).toThrow('override');
 });
 it('owns the fixed native advisor suppression',()=>{
   expect(closedSdkEnvironment(env).CLAUDE_CODE_DISABLE_ADVISOR_TOOL).toBe('1');
 });
 it('owns the fixed native tool-search suppression',()=>{
   expect(closedSdkEnvironment(env).ENABLE_TOOL_SEARCH).toBe('false');
 });
 it('keeps native tool-search suppressed despite caller enablement',()=>{
   expect(closedSdkEnvironment({...env,ENABLE_TOOL_SEARCH:'true'}).ENABLE_TOOL_SEARCH).toBe('false');
 });
 it.each(['0','1'])('rejects caller advisor suppression override %s',value=>{
   expect(()=>closedSdkEnvironment({...env,CLAUDE_CODE_DISABLE_ADVISOR_TOOL:value})).toThrow('override');
 });
 it.each(['Claude Pro Plus','Claude Max 20x','Professional','Team','Enterprise'])('does not infer canonical admission from display plan %s',subscriptionType=>{
   expect(()=>assertNativeSdkIdentity(status,{...account,subscriptionType})).toThrow('identity mismatch');
 });
 it('rejects credential identity env drift',()=>expect(()=>closedSdkEnvironment({...env,USER:'other'})).toThrow());
 it('enumerates managed/MDM/remote paths without reading credentials',()=>{const p:string[]=[];assertNoPolicySources('/fixture','fixture',s=>p.push(s));expect(p).toHaveLength(5);expect(p.some(x=>x.endsWith('remote-settings.json'))).toBe(true);expect(p.some(x=>x.includes('credentials'))).toBe(false);});
 it('does not swallow policy denial',()=>expect(()=>assertNoPolicySources('/fixture','fixture',()=>{throw Error('present')})).toThrow('present'));
 it.each(['bad','null','[]','true'])('classifies JSON shape failures %s',s=>expect(()=>parseNativeStatus(s)).toThrow(/JSON/));
 it('rejects forged proof before filesystem or SDK spawn',()=>expect(()=>consumeSdkPreflight({} as VerifiedSdkPreflight,{executable:'/none',cwd:'/none',env})).toThrow('scope'));
 it('reports exit separately without stderr/identity leakage',async()=>{await expect(boundedRun(process.execPath,['-e','process.stderr.write("private");process.exit(9)'],process.cwd(),env)).rejects.toThrow('exit=9');});
 it('cancels nonprompt preflight subprocess',async()=>{const c=new AbortController();c.abort();await expect(boundedRun(process.execPath,['-e','setTimeout(()=>{},30000)'],process.cwd(),env,c.signal)).rejects.toThrow('execution failed');});
});

describe('native legacy global environment boundary', () => {
 const roots: string[] = [];
 const home = () => { const p = mkdtempSync(join(tmpdir(), 'sdk-legacy-fixture-')); roots.push(p); return p; };
 afterEach(() => { for (const p of roots.splice(0)) rmSync(p, { recursive:true, force:true }); });
 it('accepts missing legacy configs', () => expect(() => assertNoLegacyGlobalEnvironment(home())).not.toThrow());
 it.each(['{}','{"env":{}}','{"unrelated":true}'])('accepts no environment override %s', raw => {
   const p=home(); writeFileSync(join(p,'.claude.json'),raw); expect(()=>assertNoLegacyGlobalEnvironment(p)).not.toThrow();
 });
 it.each(['{"env":{"ANTHROPIC_BASE_URL":"https://fixture.invalid"}}','{"env":{"OTHER":"x"}}','{"env":null}','{"env":[]}','{"env":"invalid"}','null','[]','not-json'])('rejects unsafe shape without leaking values %s',raw=>{
   const p=home(); writeFileSync(join(p,'.claude.json'),raw);
   expect(()=>assertNoLegacyGlobalEnvironment(p)).toThrow();
   try { assertNoLegacyGlobalEnvironment(p); } catch (e) { expect(String(e)).not.toContain('fixture.invalid'); }
 });
 it('prefers .claude/.config.json and ignores unselected fallback env',()=>{
   const p=home();mkdirSync(join(p,'.claude'));writeFileSync(join(p,'.claude','.config.json'),'{}');writeFileSync(join(p,'.claude.json'),'{"env":{"ANTHROPIC_BASE_URL":"blocked"}}');
   expect(()=>assertNoLegacyGlobalEnvironment(p)).not.toThrow();
 });
 it('does not fall back when preferred config is malformed',()=>{
   const p=home();mkdirSync(join(p,'.claude'));writeFileSync(join(p,'.claude','.config.json'),'bad');writeFileSync(join(p,'.claude.json'),'{}');
   expect(()=>assertNoLegacyGlobalEnvironment(p)).toThrow();
 });
 it('rechecks selected env and precedence changes between boundaries',()=>{
   const p=home();writeFileSync(join(p,'.claude.json'),'{}');expect(()=>assertNoLegacyGlobalEnvironment(p)).not.toThrow();
   mkdirSync(join(p,'.claude'));writeFileSync(join(p,'.claude','.config.json'),'{"env":{"ANTHROPIC_BASE_URL":"blocked"}}');
   expect(()=>assertNoLegacyGlobalEnvironment(p)).toThrow();
 });
 it('rejects a symlink config even if it targets an empty fixture',()=>{
   const p=home();writeFileSync(join(p,'empty'),'{}');symlinkSync(join(p,'empty'),join(p,'.claude.json'));
   expect(()=>assertNoLegacyGlobalEnvironment(p)).toThrow();
 });
 it('rejects a symlink config directory',()=>{
   const p=home();mkdirSync(join(p,'other'));symlinkSync(join(p,'other'),join(p,'.claude'));
   expect(()=>assertNoLegacyGlobalEnvironment(p)).toThrow();
 });
});
