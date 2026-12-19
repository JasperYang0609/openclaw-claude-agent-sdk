import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertHost, packageForHost } from "./build.mjs";

const read = (name) => JSON.parse(readFileSync(new URL("../../" + name, import.meta.url), "utf8"));
const pkg = read("package.json");
const manifest = read("openclaw.plugin.json");

test("rejects stock and wrong-version hosts even when package metadata looks usable", () => {
  assert.throws(
    () => assertHost({ version: "2026.12.3", commit: "35632c9775f39912bcbccb3cdc353367c4c2fa44" }),
    /matched host/,
  );
  assert.throws(
    () => assertHost({ version: "2026.12.15", commit: "5a832c27afe8ceb5d5b6b5c215d6f2199bf7d7a8" }),
    /matched host/,
  );
  assert.throws(() => assertHost({ version: "2026.12.15" }), /matched host/);
});

test("separate candidate retains the exact SDK and manifest policy without mutating 0.1.5", () => {
  const before = structuredClone([pkg, manifest]);
  const candidate = packageForHost(pkg, manifest);
  assert.deepEqual([pkg, manifest], before);
  assert.equal(candidate.pkg.version, "0.1.6-rc.1");
  assert.equal(candidate.pkg.private, true);
  assert.deepEqual(candidate.manifest, { ...manifest, version: candidate.pkg.version });
  assert.deepEqual(candidate.pkg.dependencies, {
    "@anthropic-ai/claude-agent-sdk": "0.3.328",
    "@modelcontextprotocol/sdk": "1.29.0",
  });
  assert.equal(candidate.pkg.peerDependencies.openclaw, "2026.12.15");
  assert.equal(candidate.pkg.openclaw.install.minHostVersion, ">=2026.12.15");
  assert.equal(candidate.pkg.openclaw.compat.pluginApi, "2026.12.15");
  assert.equal(candidate.pkg.openclaw.build.openclawVersion, "2026.12.15");
  assert.deepEqual(candidate.pkg.openclaw.extensions, pkg.openclaw.extensions);
});

test("wrong adapter identity or changed execution dependencies cannot become the candidate", () => {
  assert.throws(() => packageForHost(pkg, { ...manifest, id: "different" }));
  assert.throws(() => packageForHost({ ...pkg, version: "0.1.4" }, manifest));
  assert.throws(() =>
    packageForHost({ ...pkg, dependencies: { ...pkg.dependencies, extra: "1.0.0" } }, manifest),
  );
});

test("requires the exact reviewed tree and build identity", () => {
  const lock = JSON.parse(readFileSync(new URL("./host.json", import.meta.url), "utf8"));
  const build = { version: "2026.12.15", commit: lock.testedCommit };
  assertHost(build, lock.tree, lock.testedCommit);
  assert.throws(() => assertHost(build, lock.upstream, lock.testedCommit), /reviewed source tree/);
  assert.throws(() => assertHost(build, lock.tree, lock.upstream), /matched host/);
  assert.throws(
    () => assertHost({ ...build, commit: lock.upstream }, lock.tree, lock.upstream),
    /matched host/,
  );
});
