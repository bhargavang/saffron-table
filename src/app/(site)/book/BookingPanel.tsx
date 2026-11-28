"use client";

import { useRef, useState } from "react";

import type { BookingForm as FormValues } from "@/lib/bookings/rules";

import { BookingForm } from "./BookingForm";
import { HostChat } from "./HostChat";

type Mode = "chat" | "form";

/**
 * The booking page's heading and the two ways to book: chatting with the AI
 * host or filling in the form. Both stay mounted, so switching back and forth
 * keeps the chat. Without a Claude key (`hostOn` false) only the form shows.
 */
export function BookingPanel({ hostOn, demoMode, aside }: { hostOn: boolean; demoMode: boolean; aside: React.ReactNode }) {
  const [mode, setMode] = useState<Mode>(hostOn ? "chat" : "form");
  // Details carried over from the chat; a new key remounts the form with them.
  const [carried, setCarried] = useState<{ key: number; values: FormValues } | null>(null);
  const tabs = useRef<Record<Mode, HTMLButtonElement | null>>({ chat: null, form: null });

  const switchToForm = (draft: FormValues) => {
    setCarried((c) => ({ key: (c?.key ?? 0) + 1, values: { ...draft, guests: draft.guests || "2" } }));
    setMode("form");
    window.scrollTo({ top: 0 });
  };

  const onTabKey = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const next: Mode = mode === "chat" ? "form" : "chat";
    setMode(next);
    tabs.current[next]?.focus();
  };

  return (
    <>
      <section className="bg-cocoa text-cream">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-10 pt-10 sm:px-6 md:flex-row md:items-end md:justify-between md:pb-12 md:pt-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-saffron">Reservations</p>
            <h1 className="mt-3 max-w-2xl font-display text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              Book a table
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-cream/70">
              {hostOn
                ? "Chat with our host or use the form. We'll confirm by email, usually within the hour."
                : "Pick a time that suits you. We'll check the table plan and confirm by email, usually within the hour."}
            </p>
          </div>

          {hostOn && (
            <div role="tablist" aria-label="How to book" className="flex shrink-0 self-start rounded-full bg-cocoa-light p-1 md:self-auto">
              {(["chat", "form"] as const).map((m) => (
                <button
                  key={m}
                  ref={(el) => {
                    tabs.current[m] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${m}`}
                  aria-selected={mode === m}
                  aria-controls={`panel-${m}`}
                  tabIndex={mode === m ? 0 : -1}
                  onClick={() => setMode(m)}
                  onKeyDown={onTabKey}
                  className={`rounded-full px-4 py-2.5 text-sm font-semibold transition-colors sm:px-5 ${
                    mode === m ? "bg-cream text-ink" : "text-cream/75 hover:text-cream"
                  }`}
                >
                  {m === "chat" ? "Chat with our host" : "Use the form"}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-10">
        {hostOn && (
          <div id="panel-chat" role="tabpanel" aria-labelledby="tab-chat" hidden={mode !== "chat"}>
            <HostChat demoMode={demoMode} onUseForm={switchToForm} />
          </div>
        )}
        <div
          id="panel-form"
          role={hostOn ? "tabpanel" : undefined}
          aria-labelledby={hostOn ? "tab-form" : undefined}
          hidden={mode !== "form"}
          className="grid gap-12 lg:grid-cols-[1fr_20rem] lg:gap-16"
        >
          <div className="min-w-0">
            <BookingForm key={carried?.key ?? 0} demoMode={demoMode} initialValues={carried?.values} />
          </div>
          {aside}
        </div>
      </section>
    </>
  );
}
