// Maintainer source build only. This neither updates a host nor installs a plugin.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isAllowedPackageFile } from "../../scripts/package-files.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const version = "2026.12.15";
const base = "5a832c27afe8ceb5d5b6b5c215d6f2199bf7d7a8";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const write = (file, value) =>
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

export function assertHost(build, tree, head) {
  assert.ok(
    build.version === version &&
      /^[a-f0-9]{40}$/.test(build.commit) &&
      build.commit !== base &&
      build.commit === head,
    "Requires the matched host build, not a stock or stale distribution",
  );
  const lock = read(join(here, "host.json"));
  assert.equal(lock.upstream, base);
  assert.match(lock.tree, /^[a-f0-9]{40}$/);
  assert.equal(tree, lock.tree, "Not the reviewed source tree");
  assert.equal(sha256(join(here, "host.patch")), lock.sha256, "Host patch digest mismatch");
}

export function packageForHost(pkg, manifest) {
  assert.equal(pkg.name, "@ansai/openclaw-claude-native");
  assert.equal(pkg.private, true);
  assert.equal(pkg.version, "0.1.5");
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.id, "ansai-claude-native");
  assert.deepEqual(pkg.dependencies, {
    "@anthropic-ai/claude-agent-sdk": "0.3.328",
    "@modelcontextprotocol/sdk": "1.29.0",
  });
  const candidate = structuredClone(pkg);
  candidate.version = "0.1.6-rc.1";
  candidate.description = "Claude Agent SDK adapter for matched OpenClaw 2026.12.15 only";
  candidate.peerDependencies.openclaw = version;
  candidate.openclaw.install.minHostVersion = ">=" + version;
  candidate.openclaw.compat.pluginApi = version;
  candidate.openclaw.build.openclawVersion = version;
  delete candidate.devDependencies;
  delete candidate.scripts;
  return { pkg: candidate, manifest: { ...manifest, version: candidate.version } };
}

function build(host, out) {
  const git = (...args) => execFileSync("git", ["-C", host, ...args], { encoding: "utf8" }).trim();
  assert.equal(git("status", "--porcelain"), "", "Use an isolated clean host checkout");
  assert.equal(read(join(host, "package.json")).version, version);
  const info = read(join(host, "dist/build-info.json"));
  const tree = git("rev-parse", "HEAD^{tree}");
  assertHost(info, tree, git("rev-parse", "HEAD"));
  const { pkg, manifest } = packageForHost(
    read(join(root, "package.json")),
    read(join(root, "openclaw.plugin.json")),
  );
  const tmp = mkdtempSync(join(root, "node_modules/.claude-matched-"));
  try {
    const staging = join(tmp, "package");
    mkdirSync(staging);
    for (const scope of ["tsconfig.json", "tsconfig.build.json"]) {
      const config = join(tmp, scope);
      write(config, {
        extends: join(root, scope),
        compilerOptions: {
          baseUrl: root,
          paths: { "openclaw/plugin-sdk/*": [join(host, "dist/plugin-sdk/*.d.ts")] },
          outDir: join(staging, "dist"),
          sourceMap: false,
          declarationMap: false,
        },
      });
      execFileSync(
        process.execPath,
        [
          join(root, "node_modules/typescript/bin/tsc"),
          "-p",
          config,
          ...(scope === "tsconfig.json" ? ["--noEmit"] : []),
        ],
        { cwd: root, stdio: "inherit" },
      );
    }
    write(join(staging, "package.json"), pkg);
    write(join(staging, "openclaw.plugin.json"), manifest);
    for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md"])
      copyFileSync(join(root, name), join(staging, name));
    copyFileSync(join(here, "README.md"), join(staging, "README.md"));
    const [pack] = JSON.parse(
      execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--offline"], {
        cwd: staging,
        encoding: "utf8",
      }),
    );
    for (const file of pack.files) assert.ok(isAllowedPackageFile(file.path), file.path);
    for (const path of [
      "dist/index.js",
      "dist/provider-policy-api.js",
      "dist/provider-discovery.js",
      "dist/src/host-turn.js",
      "dist/src/sdk-transport.js",
    ])
      assert.ok(
        pack.files.some((file) => file.path === path),
        path,
      );
    const sha = sha256(join(staging, pack.filename));
    mkdirSync(out, { mode: 0o700 });
    copyFileSync(join(staging, pack.filename), join(out, pack.filename));
    write(join(out, "build.json"), {
      version: pkg.version,
      host: info.commit,
      tree,
      archive: pack.filename,
      sha256: sha,
    });
    console.log("Built", pack.filename, sha);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(
    process.argv.length,
    4,
    "Usage: node compat/2026.12.15/build.mjs HOST_SOURCE NEW_OUTPUT_DIRECTORY",
  );
  build(resolve(process.argv[2]), resolve(process.argv[3]));
}
