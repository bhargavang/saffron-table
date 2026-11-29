import "server-only";

/**
 * The AI host is on only when a Gemini API key is set. Without one, the
 * booking page shows the form alone and /api/host answers 503.
 */
export function hostEnabled(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Gemini 3.5 Flash-Lite: free on the Gemini API's free tier, and reported to
 * have the highest free daily limit of the Flash models. Google doesn't
 * publish free limits; check yours at aistudio.google.com/rate-limit and set
 * GEMINI_MODEL to switch without a code change.
 */
export const DEFAULT_HOST_MODEL = "gemini-3.5-flash-lite";

export function hostModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_HOST_MODEL;
}

export const hostLimits = {
  /** Messages one visitor can send per window. */
  perVisitor: 20,
  perVisitorWindowSeconds: 10 * 60,
  /** Messages the whole site can send in 24 hours, so one visitor can't use up the free quota. */
  perDay: positiveInt(process.env.HOST_DAILY_LIMIT) ?? 200,
};

function positiveInt(value: string | undefined): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
