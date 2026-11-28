import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import { bookingFields, checkField, type BookingForm } from "@/lib/bookings/rules";
import { site } from "@/lib/site";

import { systemPrompt, todayNote } from "./prompt";
import { emptyDraft, hostChat, type HostMessage, type TimeOffer } from "./shared";
import { hostTools, runTool, type ToolState } from "./tools";

/** The model. Thinking stays on at low effort: plenty for short chat replies. */
export const HOST_MODEL = "claude-opus-5-5";

/** Model calls allowed for one guest message (each tool round trip is one). */
const MAX_STEPS = 4;

export type HostRequest = { messages: HostMessage[]; draft: BookingForm };
export type HostTurn = { reply: string; draft: BookingForm; offer: TimeOffer | null };

const NOT_UNDERSTOOD = "Sorry, I lost my thread there. Could you say that again?";
const DECLINED = `Sorry, I can't help with that. I can help you book a table or answer questions about ${site.name}.`;

/**
 * Checks the shape of a request from the browser. Returns null for anything
 * unexpected. The browser sends the whole chat each time, so nothing is kept
 * on the server between messages.
 */
export function parseHostRequest(body: unknown, now: Date = new Date()): HostRequest | null {
  if (!isRecord(body) || !Array.isArray(body.messages)) return null;
  if (body.messages.length === 0 || body.messages.length > hostChat.maxMessages) return null;

  const messages: HostMessage[] = [];
  for (const m of body.messages) {
    if (!isRecord(m) || (m.role !== "guest" && m.role !== "host") || typeof m.text !== "string") return null;
    const text = m.text.trim();
    const max = m.role === "guest" ? hostChat.maxGuestChars : hostChat.maxHostChars;
    if (!text || text.length > max) return null;
    messages.push({ role: m.role, text });
  }
  if (messages[0].role !== "guest" || messages[messages.length - 1].role !== "guest") return null;

  return { messages, draft: cleanDraft(body.draft, now) };
}

/**
 * The booking card as the browser sent it, keeping only details that pass the
 * same checks as the form. A forged card can't carry anything the form wouldn't take.
 */
export function cleanDraft(input: unknown, now: Date = new Date()): BookingForm {
  const draft = { ...emptyDraft };
  if (!isRecord(input)) return draft;
  for (const field of bookingFields) {
    const value = input[field];
    if (typeof value === "string" && value.length <= 400) draft[field] = value.trim();
  }
  for (const field of bookingFields) {
    if (draft[field] && checkField(field, draft, now)) draft[field] = "";
  }
  if (!draft.date) draft.time = "";
  return draft;
}

/**
 * Runs one host reply: sends the chat to Claude, carries out the tools it
 * asks for, and repeats until it answers in words (at most MAX_STEPS calls).
 */
export async function runHostTurn(
  client: Anthropic,
  request: HostRequest,
  options: { now?: Date; signal?: AbortSignal } = {},
): Promise<HostTurn> {
  const now = options.now ?? new Date();
  const state: ToolState = { draft: request.draft, offer: null, now };
  const messages = toApiMessages(request);
  let lastText = "";

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.beta.messages.create(
      {
        model: HOST_MODEL,
        // Replies are one to three sentences; this bounds the cost of each call.
        max_tokens: 1024,
        // If a safety check declines, the API retries on a fallback model in the same call.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low" },
        // The long, unchanging part first with a cache marker; today's date after it.
        system: [
          { type: "text", text: systemPrompt, cache_control: { type: "ephemeral" } },
          { type: "text", text: todayNote(now) },
        ],
        tools: hostTools,
        messages,
      },
      { signal: options.signal },
    );

    if (response.stop_reason === "refusal") {
      return { reply: DECLINED, draft: state.draft, offer: state.offer };
    }

    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (text) lastText = text;

    const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || toolUses.length === 0) {
      return { reply: replyText(lastText), draft: state.draft, offer: state.offer };
    }

    // Keep the whole reply, thinking included, so the next call continues it unchanged.
    messages.push({ role: "assistant", content: response.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    // One at a time: update_booking and offer_times both read the card.
    for (const use of toolUses) {
      const outcome = await runTool(use.name, use.input, state);
      results.push({ type: "tool_result", tool_use_id: use.id, content: outcome.content, is_error: outcome.isError });
    }
    messages.push({ role: "user", content: results });
  }

  return { reply: replyText(lastText), draft: state.draft, offer: state.offer };
}

/** The chat as Claude messages, with the current booking card added to the guest's latest message. */
function toApiMessages({ messages, draft }: HostRequest): Anthropic.Beta.BetaMessageParam[] {
  const filled = bookingFields.filter((f) => draft[f]).map((f) => `${f}: ${draft[f]}`);
  const card = `[Booking card on screen: ${filled.length > 0 ? filled.join("; ") : "empty"}]`;

  return messages.map((m, i) => {
    if (m.role === "host") return { role: "assistant", content: m.text };
    if (i < messages.length - 1) return { role: "user", content: m.text };
    return {
      role: "user",
      content: [
        { type: "text", text: card },
        { type: "text", text: m.text },
      ],
    };
  });
}

/** The reply as the browser will keep it: never empty, never longer than history allows. */
function replyText(text: string): string {
  return (text || NOT_UNDERSTOOD).slice(0, hostChat.maxHostChars);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
