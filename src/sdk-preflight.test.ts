import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { homedir, userInfo } from 'node:os';
import { assertNoLegacyGlobalEnvironment, assertNativeSdkIdentity, assertNoPolicySources, closedSdkEnvironment, parseNativeStatus, validateNativeStatus, consumeSdkPreflight, boundedRun, type VerifiedSdkPreflight } from './sdk-preflight.js';
const status = { loggedIn:true, authMethod:'claude.ai', apiProvider:'firstParty', email:'fixture@example.invalid', orgName:'fixture', subscriptionType:'pro' };
const account = { email:status.email, organization:status.orgName, apiProvider:'firstParty' as const, subscriptionType:'Claude Pro' };
const env = { HOME:homedir(), USER:userInfo().username, LOGNAME:userInfo().username, PATH:process.env.PATH };
describe('matching native SDK preflight', () => {
 it('requires native status plus same SDK identity, not missing-field inference',()=>expect(()=>assertNativeSdkIdentity(status,account)).not.toThrow());
 it.each(['team','enterprise','unknown','professional',null])('rejects unsupported plan %s',subscriptionType=>expect(()=>validateNativeStatus({...status,subscriptionType})).toThrow());
 it.each(['none','ANTHROPIC_API_KEY','/login managed key',undefined,null])('rejects native source presence %s',apiKeySource=>expect(()=>validateNativeStatus({...status,apiKeySource})).toThrow());
 it.each([{loggedIn:false},{authMethod:'api_key'},{apiProvider:'gateway'},{email:null},{orgName:null}])('rejects invalid native status %j',delta=>expect(()=>validateNativeStatus({...status,...delta})).toThrow());
 it.each([{email:'other'},{organization:'other'},{subscriptionType:'Max'},{apiKeySource:'key'},{tokenSource:'env'},{apiProvider:'bedrock'},{}])('rejects SDK contradiction %j',delta=>{ const a=Object.keys(delta).length?{...account,...delta}:{}; expect(()=>assertNativeSdkIdentity(status,a)).toThrow(); });
 it('preserves native env and normal SDK policy entrypoint without arbitrary secrets',()=>{ const e=closedSdkEnvironment({...env,SECRET:'hidden'}); expect(e.USER).toBe(env.USER);expect(e.CLAUDE_CODE_ENTRYPOINT).toBe('sdk-ts');expect(e.SECRET).toBeUndefined(); });
 it.each(['CLAUDE_CODE_ENTRYPOINT','CLAUDE_CONFIG_DIR','CLAUDE_CODE_OAUTH_TOKEN','CLAUDE_CODE_REMOTE_SETTINGS_PATH','ANTHROPIC_API_KEY','CLAUDE_CODE_SAFE_MODE'])('rejects caller override %s',key=>expect(()=>closedSdkEnvironment({...env,[key]:'x'})).toThrow());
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
