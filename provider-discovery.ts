import { buildClaudeNativeProvider } from "./src/provider.js";

// Cold discovery must not activate the harness, SDK transport, or native auth.
export default buildClaudeNativeProvider();
