"use client";

import Link from "next/link";

import { site } from "@/lib/site";

/**
 * Shown if a public page fails while rendering. In production, Next.js hides
 * the real error message; `digest` matches the entry in the server logs.
 */
export default function SiteError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <section className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-chili">Something went wrong</p>
      <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">
        This page didn&apos;t load properly
      </h1>
      <p className="mt-5 text-lg text-muted">
        Try again in a moment. If you were booking a table, you can also call us on{" "}
        <a href={site.phone.href} className="font-semibold text-ink underline underline-offset-4">
          {site.phone.display}
        </a>
        .
      </p>
      <div className="mt-9 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-full bg-cocoa px-6 py-3 font-semibold text-cream hover:bg-cocoa-light"
        >
          Try again
        </button>
        <Link href="/" className="rounded-full border border-ink/15 px-6 py-3 font-semibold hover:border-ink">
          Back to home
        </Link>
      </div>
      {digest && <p className="mt-8 text-xs text-muted">Reference: {digest}</p>}
    </section>
  );
}
