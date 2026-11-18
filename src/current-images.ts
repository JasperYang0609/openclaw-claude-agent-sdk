import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentHarnessAttemptParams } from "./host-types.js";
import { ClaudeNativeError } from "./errors.js";

// Transport bounds, not media admission. The host owns hydration, decoding and
// filesystem/network policy; this adapter never retrieves or persists media.
export const MAX_CURRENT_IMAGES = 20;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_CURRENT_IMAGE_BYTES = 20 * 1024 * 1024;
type NativeContent = Exclude<SDKUserMessage["message"]["content"], string>;
type NativeImage = Extract<NativeContent[number], { type: "image" }>;
const mimeTypes = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
function invalid(): never {
  throw new ClaudeNativeError({ code: "approval_denied", message: "Unsupported or malformed host-admitted current images", preDispatch: true, sideEffectsStarted: false });
}

/** Accept only fully hydrated current images, in the host's resolved order. */
export function projectCurrentImages(params: Pick<AgentHarnessAttemptParams, "images" | "imageOrder">): NativeImage[] {
  const images = params.images === undefined ? [] : params.images;
  if (!Array.isArray(images) || images.length > MAX_CURRENT_IMAGES) invalid();
  // The public host maps resolved offloaded images to inline. Unresolved slots
  // must return to that owner, never trigger plugin-side path/URL retrieval.
  if (params.imageOrder !== undefined && (!Array.isArray(params.imageOrder) ||
      params.imageOrder.length !== images.length || [...params.imageOrder].some(mode => mode !== "inline"))) invalid();
  let total = 0;
  return Array.from(images).map(image => {
    if (!image || image.type !== "image" || !mimeTypes.has(image.mimeType) ||
        typeof image.data !== "string" || !image.data.length ||
        image.data.length > 4 * Math.ceil(MAX_IMAGE_BYTES / 3) ||
        image.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)) invalid();
    const bytes = Buffer.from(image.data, "base64");
    if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || bytes.toString("base64") !== image.data) invalid();
    total += bytes.length;
    if (total > MAX_CURRENT_IMAGE_BYTES) invalid();
    return { type: "image", source: { type: "base64", media_type: image.mimeType as "image/png" | "image/jpeg" | "image/gif" | "image/webp", data: image.data } };
  });
}

export function currentTurnContent(text: string, images: NativeImage[]): SDKUserMessage["message"]["content"] {
  // Host input has one prompt string followed by its ordered image array; the
  // imageOrder contract is not a set of offsets into that text.
  return images.length ? [{ type: "text", text }, ...images] : text;
}

/** Text-file facts are metadata: the public host already projected their text
 * into prompt. Do not fetch, stringify, or treat a source path as admission. */
export function assertProjectedTextMedia(media: AgentHarnessAttemptParams["media"]): void {
  if (media === undefined) return;
  if (!Array.isArray(media) || media.length > 100) invalid();
  const strings = new Set(["path", "url", "contentType", "kind", "fileName", "origin", "messageId", "workspaceDir"]);
  const numbers = new Set(["sizeBytes", "durationMs", "width", "height"]);
  const flags = new Set(["transcribed", "staged", "hydrationSuppressed"]);
  let chars = 0;
  for (const fact of media) {
    if (!fact || typeof fact !== "object" || Array.isArray(fact)) invalid();
    for (const [key, value] of Object.entries(fact)) {
      if (value === undefined) continue;
      if (strings.has(key)) {
        if (typeof value !== "string" || value.length > 4096) invalid();
        chars += value.length;
      } else if (numbers.has(key)) {
        if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) invalid();
      } else if (!flags.has(key) || typeof value !== "boolean") invalid();
    }
    if (chars > 64_000 || (!fact.path?.trim() && !fact.url?.trim()) ||
        (fact.kind !== undefined && fact.kind !== "document") ||
        typeof fact.contentType !== "string" ||
        !/^(?:text\/[a-z0-9.+-]+|application\/(?:json|xml|yaml|javascript))(?:;[^\r\n]*)?$/.test(fact.contentType)) invalid();
  }
}
