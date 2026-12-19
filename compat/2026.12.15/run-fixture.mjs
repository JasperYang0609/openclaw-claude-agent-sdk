// Run only in the disposable child created by check-archive.mjs. The current
// host has asynchronous state workers that must drain before process exit.
import assert from "node:assert/strict";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [, , root, fixture] = process.argv;
assert.ok(root && fixture && process.argv.length === 4);
assert.equal(process.env.HOME, root);
assert.equal(process.env.OPENCLAW_HOME, root);
assert.equal(process.env.OPENCLAW_STATE_DIR, join(root, "state"));
assert.equal(process.env.OPENCLAW_CONFIG_PATH, join(root, "config.json"));
assert.equal(process.env.OPENCLAW_CORE_SOURCE, process.cwd());
assert.ok(["test-registration.mjs", "test-prepared-selection.mjs"].includes(basename(fixture)));
const load = (name) => import(pathToFileURL(resolve(name)).href);
try {
  await load(fixture);
} finally {
  const { closeOpenClawAgentDatabasesAsync } = await load("src/state/openclaw-agent-db.ts");
  const { closeStateDatabaseForTest } = await load("src/test-utils/database-cleanup.ts");
  await closeOpenClawAgentDatabasesAsync();
  await closeStateDatabaseForTest();
}
