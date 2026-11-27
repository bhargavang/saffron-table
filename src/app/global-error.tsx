"use client";

import "./globals.css";

import { site } from "@/lib/site";

/** Last-resort page if the root layout itself fails. It replaces the whole document. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en-IN">
      <body className="flex min-h-screen items-center justify-center bg-cream px-4 text-ink">
        <main className="max-w-md text-center">
          <h1 className="text-3xl font-semibold">Saffron Table is having a moment</h1>
          <p className="mt-4 text-lg text-muted">
            Please try again. To book a table right away, call {site.phone.display}.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="mt-8 rounded-full bg-cocoa px-6 py-3 font-semibold text-cream"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
