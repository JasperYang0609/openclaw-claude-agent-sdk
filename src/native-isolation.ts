import type { Options } from '@anthropic-ai/claude-agent-sdk';

// Code-owned flag settings for the exact SDK/native pair pinned by preflight.
// Privacy adds denials for host MCP tools too; keep it on, not merely allowlisted.
export const NATIVE_ISOLATION_SETTINGS = Object.freeze({
  disableAllHooks: true,
  autoMemoryEnabled: false,
  enabledPlugins: Object.freeze({
    'cc-plugin-agents-md@builtin': false,
    'cc-plugin-telemetry@builtin': false,
    'cc-plugin-plugin-authoring@builtin': false,
    'cc-plugin-privacy@builtin': true,
  }),
}) satisfies Exclude<Options['settings'], string | undefined>;

/** Exact native runtime record; SDKSystemMessage does not declare source. */
export function hasPinnedPrivacyPlugin(plugins: unknown): boolean {
  if (!Array.isArray(plugins) || plugins.length !== 1) return false;
  const plugin: unknown = plugins[0];
  if (!plugin || typeof plugin !== 'object' || Array.isArray(plugin)) return false;
  const record = plugin as Record<string, unknown>;
  return Object.keys(record).length === 3 &&
    Object.hasOwn(record, 'name') && record.name === 'cc-plugin-privacy' &&
    Object.hasOwn(record, 'path') && record.path === 'builtin' &&
    Object.hasOwn(record, 'source') && record.source === 'cc-plugin-privacy@builtin';
}
