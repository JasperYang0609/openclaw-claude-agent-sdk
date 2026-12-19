// Run from the reviewed host checkout via node --import ./scripts/tsx.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertHost, packageForHost } from "./build.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const host = process.cwd();
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const head = git("rev-parse", "HEAD");
assertHost(read("dist/build-info.json"), git("rev-parse", "HEAD^{tree}"), head);
assert.equal(git("status", "--porcelain"), "");
assert.equal(process.argv.length, 3, "Expected a local build directory");
const out = resolve(process.argv[2]);
const receipt = read(join(out, "build.json"));
assert.equal(receipt.host, head);
assert.equal(receipt.archive, "ansai-openclaw-claude-native-0.1.6-rc.1.tgz");
const archivePath = join(out, receipt.archive);
assert.equal(createHash("sha256").update(readFileSync(archivePath)).digest("hex"), receipt.sha256);
const state = mkdtempSync(join(tmpdir(), "matched-host-check-"));
try {
  Object.assign(process.env, {
    HOME: state,
    OPENCLAW_STATE_DIR: join(state, "state"),
    OPENCLAW_HOME: state,
    OPENCLAW_CONFIG_PATH: join(state, "config.json"),
    OPENCLAW_BUNDLED_PLUGINS_DIR: join(state, "bundled"),
  });
  mkdirSync(join(state, "bundled"));
  const load = (f) => import(pathToFileURL(resolve(host, f)).href);
  const runtime = await load("src/plugins/install.runtime.ts");
  const { validatePackagePluginInstallSource } = await load(
    "src/plugins/install-installed-package.ts",
  );
  const { validateOpenClawPackageInstallCompatibility } = await load(
    "src/plugins/package-compat.ts",
  );
  const { withExtractedArchiveRoot } = await load("src/infra/install-flow.ts");
  const { pkg, manifest } = packageForHost(
    read(join(repo, "package.json")),
    read(join(repo, "openclaw.plugin.json")),
  );
  assert.equal(runtime.resolveCompatibilityHostVersion(), "2026.12.15");
  const result = await withExtractedArchiveRoot({
    archivePath,
    tempDirPrefix: "matched-sdk-",
    timeoutMs: 60000,
    rootMarkers: ["package.json", "openclaw.plugin.json"],
    onExtracted: async (dir) => {
      assert.deepEqual(read(join(dir, "package.json")), pkg);
      assert.deepEqual(read(join(dir, "openclaw.plugin.json")), manifest);
      const check = (currentHostVersion) =>
        validateOpenClawPackageInstallCompatibility({
          currentHostVersion,
          pluginId: manifest.id,
          packageMetadata: pkg.openclaw,
        });
      assert.ok(check("2026.12.3"));
      assert.ok(check("2026.12.16"));
      assert.equal(check("2026.12.15"), null);
      const request = {
        runtime,
        packageDir: dir,
        requirePluginManifest: true,
        expectedPluginId: manifest.id,
        logger: {},
        mode: "install",
        installPolicyRequest: {
          kind: "plugin-archive",
          requestedSpecifier: archivePath,
          source: { kind: "archive", authority: "user", mutable: true, network: false },
        },
      };
      assert.equal(
        (
          await validatePackagePluginInstallSource({
            ...request,
            expectedPluginId: "not-this-provider",
          })
        ).ok,
        false,
      );
      const admission = await validatePackagePluginInstallSource(request);
      assert.equal(admission.ok, true, admission.error);
      assert.equal(admission.plugin.pluginId, manifest.id);
      assert.deepEqual(admission.plugin.peerDependencies, { openclaw: "2026.12.15" });
      console.log("PASS native offline archive validation and host / identity negatives");
      const modules = join(dir, "node_modules");
      mkdirSync(modules);
      symlinkSync(host, join(modules, "openclaw"), "dir");
      for (const name of ["@anthropic-ai", "@modelcontextprotocol"])
        symlinkSync(join(repo, "node_modules", name), join(modules, name), "dir");
      mkdirSync(join(dir, "scripts"));
      for (const file of ["test-registration.mjs", "test-prepared-selection.mjs"]) {
        const target = join(dir, "scripts", file);
        copyFileSync(join(repo, "scripts", file), target);
        // The old launchers force --conditions=import, which transforms AJV's
        // CommonJS JSON data into JS on this host. Run the same fixture bodies
        // with the host's own ESM preload and all original isolation boundaries.
        const registration = file === "test-registration.mjs";
        for (const ready of registration ? [false] : [false, true]) {
          const root = mkdtempSync(join(state, "scenario-"));
          const bundled = join(root, "bundled");
          mkdirSync(bundled);
          const runner = fileURLToPath(new URL("./run-fixture.mjs", import.meta.url));
          execFileSync(process.execPath, ["--import", "./scripts/tsx.mjs", runner, root, target], {
            cwd: host,
            stdio: "inherit",
            timeout: 120000,
            env: {
              PATH: process.env.PATH,
              HOME: root,
              OPENCLAW_HOME: root,
              OPENCLAW_CORE_SOURCE: host,
              OPENCLAW_COMPATIBILITY_HOST_VERSION: runtime.resolveCompatibilityHostVersion(),
              OPENCLAW_STATE_DIR: join(root, "state"),
              OPENCLAW_CONFIG_PATH: join(root, "config.json"),
              OPENCLAW_BUNDLED_PLUGINS_DIR: bundled,
              ...(registration
                ? { OPENCLAW_REGISTRATION_TEST_CHILD: "1" }
                : {
                    OPENCLAW_PREPARED_SELECTION_TEST_CHILD: "1",
                    OPENCLAW_TEST_NATIVE_CATALOG_READY: ready ? "1" : "0",
                  }),
            },
          });
        }
      }
      return { ok: true };
    },
  });
  assert.equal(result.ok, true, result.error);
} finally {
  rmSync(state, { recursive: true, force: true });
}
