import "server-only";

import { FinishReason, type Content, type GoogleGenAI, type Part } from "@google/genai";

import { checkField, emptyForm, type BookingField } from "@/lib/bookings/rules";
import { site } from "@/lib/site";

import { hostModel } from "./config";
import { systemPrompt, todayNote } from "./prompt";
import {
  emptyHostDraft,
  hidePersonalDetails,
  hostChat,
  hostFields,
  type HostDraft,
  type HostMessage,
  type TimeOffer,
} from "./shared";
import { hostTools, runTool, type ToolState } from "./tools";

/** Model calls allowed for one guest message (each tool round trip is one). */
const MAX_STEPS = 4;

export type HostRequest = { messages: HostMessage[]; draft: HostDraft };
export type HostTurn = { reply: string; draft: HostDraft; offer: TimeOffer | null };

const NOT_UNDERSTOOD = "Sorry, I lost my thread there. Could you say that again?";
const DECLINED = `Sorry, I can't help with that. I can help you book a table or answer questions about ${site.name}.`;

/** Reasons Gemini stops that mean it declined, not that it finished. */
const declinedReasons = new Set<string>([FinishReason.SAFETY, FinishReason.BLOCKLIST, FinishReason.PROHIBITED_CONTENT, FinishReason.SPII]);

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
 * The booking card as the browser sent it, keeping only the details the host
 * handles and only those that pass the form's own checks. Anything else,
 * personal details included, is dropped.
 */
export function cleanDraft(input: unknown, now: Date = new Date()): HostDraft {
  const draft = { ...emptyHostDraft };
  if (!isRecord(input)) return draft;
  for (const field of hostFields) {
    const value = input[field];
    if (typeof value === "string" && value.length <= 400) draft[field] = value.trim();
  }
  for (const field of hostFields) {
    if (draft[field] && checkField(field as BookingField, { ...emptyForm, ...draft }, now)) draft[field] = "";
  }
  if (!draft.date) draft.time = "";
  return draft;
}

/**
 * Runs one host reply: sends the chat to Gemini, carries out the tools it
 * asks for, and repeats until it answers in words (at most MAX_STEPS calls).
 */
export async function runHostTurn(
  client: GoogleGenAI,
  request: HostRequest,
  options: { now?: Date; signal?: AbortSignal } = {},
): Promise<HostTurn> {
  const now = options.now ?? new Date();
  const state: ToolState = { draft: request.draft, offer: null, now };
  const contents = toContents(request);
  let lastText = "";

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.models.generateContent({
      model: hostModel(),
      contents,
      config: {
        // The long, unchanging part first, so Gemini can reuse it between requests.
        systemInstruction: `${systemPrompt}\n\n${todayNote(now)}`,
        tools: [{ functionDeclarations: hostTools }],
        // Replies are one to three sentences.
        maxOutputTokens: 1024,
        abortSignal: options.signal,
      },
    });

    if (response.promptFeedback?.blockReason) return { reply: DECLINED, draft: state.draft, offer: state.offer };

    const candidate = response.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    const text = parts
      .filter((p) => p.text && !p.thought)
      .map((p) => p.text)
      .join("\n")
      .trim();
    if (text) lastText = text;

    const calls = parts.flatMap((p) => (p.functionCall ? [p.functionCall] : []));
    if (calls.length === 0 || !candidate?.content) {
      if (!lastText && candidate?.finishReason && declinedReasons.has(candidate.finishReason)) {
        return { reply: DECLINED, draft: state.draft, offer: state.offer };
      }
      return { reply: replyText(lastText), draft: state.draft, offer: state.offer };
    }

    // Send the model's turn back unchanged: its parts carry the thought
    // signatures Gemini needs to continue.
    contents.push(candidate.content);
    const results: Part[] = [];
    // One at a time: both tools read the card.
    for (const call of calls) {
      const outcome = await runTool(call.name, call.args, state);
      results.push({ functionResponse: { id: call.id, name: call.name, response: outcome.result } });
    }
    contents.push({ role: "user", parts: results });
  }

  return { reply: replyText(lastText), draft: state.draft, offer: state.offer };
}

/**
 * The chat as Gemini contents, with personal details hidden and the current
 * booking card added to the guest's latest message.
 */
function toContents({ messages, draft }: HostRequest): Content[] {
  const filled = hostFields.filter((f) => draft[f]).map((f) => `${f}: ${draft[f]}`);
  const card = `[Booking card on screen: ${filled.length > 0 ? filled.join("; ") : "empty"}]`;

  return messages.map((m, i) => {
    const text = hidePersonalDetails(m.text);
    if (m.role === "host") return { role: "model", parts: [{ text }] };
    if (i < messages.length - 1) return { role: "user", parts: [{ text }] };
    return { role: "user", parts: [{ text: card }, { text }] };
  });
}

/** The reply as the browser will keep it: never empty, never longer than history allows. */
function replyText(text: string): string {
  return (text || NOT_UNDERSTOOD).slice(0, hostChat.maxHostChars);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
