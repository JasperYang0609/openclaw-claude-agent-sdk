import type { Options, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { AgentHarnessAttemptParams } from "./host-types.js";
import { getClaudeNativeThinkingProfile } from "./provider.js";
import { ClaudeNativeError } from "./errors.js";

export const MAX_REASONING_CHARS = 16_000;
export function resolveClaudeThinking(params: Pick<AgentHarnessAttemptParams, "thinkLevel" | "reasoningLevel">, model: string): {
  options: Pick<Options, "thinking" | "effort">; mode: "off" | "on" | "stream"; includeSummary: boolean;
} {
  const profile = getClaudeNativeThinkingProfile(model);
  const level = params.thinkLevel === undefined ? profile?.defaultLevel ?? "off" : params.thinkLevel;
  const mode = params.reasoningLevel === undefined ? "off" : params.reasoningLevel;
  if (!profile || !profile.levels.some(entry => entry.id === level) || !["off", "on", "stream"].includes(mode)) {
    throw new ClaudeNativeError({ code: "approval_denied", message: "Unsupported Claude model thinking or reasoning level", preDispatch: true, sideEffectsStarted: false });
  }
  const enabled = level !== "off";
  const options: Pick<Options, "thinking" | "effort"> = !enabled
    ? { thinking: { type: "disabled" } }
    : { thinking: { type: "adaptive", display: mode === "off" ? "omitted" : "summarized" },
      effort: level === "minimal" ? "low" : level === "adaptive" ? "high" : level as "low" | "medium" | "high" | "xhigh" | "max" };
  return { options, mode, includeSummary: enabled && mode === "on" };
}

/** Public host formatter contract (not provider raw thinking/tag extraction). */
export function formatSummary(text: string): string {
  const trimmed = text.trim();
  return trimmed ? "Thinking\n\n" + trimmed.split("\n").map(line => line ? `_${line}_` : line).join("\n") : "";
}

/** Only use thinking text when the request explicitly asked the provider for
 * summarized display. Signatures/redacted blocks never leave SDK custody. */
export class SdkReasoningPresentation {
  private summaries: string[] = [];
  private chars = 0;
  private messageSummary = "";
  private sawStream = false;
  private open = false;
  private blockIndex: number | undefined;
  constructor(private readonly includeSummary: boolean,
    private readonly stream?: AgentHarnessAttemptParams["onReasoningStream"],
    private readonly end?: AgentHarnessAttemptParams["onReasoningEnd"]) {}
  private invalid(): never {
    throw new ClaudeNativeError({ code: "approval_denied", message: "Invalid or oversized SDK public summary", preDispatch: false, sideEffectsStarted: true });
  }
  private account(text: string): void {
    this.chars += text.length;
    if (this.chars > MAX_REASONING_CHARS) this.invalid();
  }
  private async emit(): Promise<void> {
    const text = formatSummary(this.messageSummary);
    if (text && this.stream) {
      this.sawStream = true;
      this.open = true;
      await this.stream({ text, isReasoning: true, isReasoningSnapshot: true });
    }
  }
  private async close(): Promise<void> {
    this.blockIndex = undefined;
    if (!this.open) return;
    this.open = false;
    await this.end?.();
  }
  async observe(message: SDKMessage): Promise<void> {
    if (!this.includeSummary && !this.stream) return;
    if (message.type === "assistant" && message.parent_tool_use_id == null) {
      const parts: string[] = []; let length = 0;
      for (const block of message.message.content) {
        if (block.type !== "thinking") continue;
        if (typeof block.thinking !== "string") this.invalid();
        length += block.thinking.length + (parts.length ? 1 : 0);
        if (length > MAX_REASONING_CHARS) this.invalid();
        parts.push(block.thinking);
      }
      const summary = parts.join("\n");
      if (this.includeSummary) {
        this.account(summary);
        if (summary.trim()) this.summaries.push(summary);
      } else if (!this.sawStream && summary.trim()) {
        // Some SDK runs deliver only a completed assistant snapshot.
        this.account(summary); this.messageSummary = summary;
        await this.emit();
      }
      await this.close();
      this.messageSummary = ""; this.sawStream = false;
    } else if (message.type === "stream_event" && message.parent_tool_use_id == null && this.stream) {
      const event = message.event;
      if (event.type === "message_start") {
        await this.close(); this.messageSummary = ""; this.sawStream = false;
      } else if (event.type === "content_block_start" && event.content_block.type === "thinking") {
        await this.close();
        if (!Number.isSafeInteger(event.index) || event.index < 0 || event.index > 63) this.invalid();
        this.blockIndex = event.index;
        const text = event.content_block.thinking;
        if (typeof text !== "string") this.invalid();
        this.account(text); this.messageSummary = text;
        await this.emit();
      } else if (event.type === "content_block_delta" && event.delta.type === "thinking_delta") {
        if (this.blockIndex === undefined || event.index !== this.blockIndex || typeof event.delta.thinking !== "string") this.invalid();
        this.account(event.delta.thinking); this.messageSummary += event.delta.thinking;
        await this.emit();
      } else if ((event.type === "content_block_stop" && event.index === this.blockIndex) ||
          event.type === "message_stop" || (event.type === "content_block_delta" && event.delta.type === "text_delta")) {
        await this.close();
      }
      // signature_delta and redacted_thinking are deliberately never read.
    } else if (message.type === "result") {
      await this.close();
    }
  }
  finalText(answer: string): string {
    const summary = formatSummary(this.summaries.join("\n\n"));
    return summary ? summary + "\n\n" + answer : answer;
  }
}
