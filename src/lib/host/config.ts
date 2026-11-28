import "server-only";

/**
 * The AI host is on only when a Claude API key is set. Without one, the
 * booking page shows the form alone and /api/host answers 503.
 */
export function hostEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export const hostLimits = {
  /** Messages one visitor can send per window. */
  perVisitor: 20,
  perVisitorWindowSeconds: 10 * 60,
  /** Messages the whole site can send in 24 hours. Caps the Claude bill (see docs/security.md). */
  perDay: positiveInt(process.env.HOST_DAILY_LIMIT) ?? 200,
};

function positiveInt(value: string | undefined): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
