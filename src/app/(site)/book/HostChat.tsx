"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { formatDate } from "@/lib/bookings/dates";
import {
  bookingFields,
  checkField,
  emptyForm,
  formatPhone,
  normalisePhone,
  validateBooking,
  type BookingForm as FormValues,
} from "@/lib/bookings/rules";
import {
  historyToSend,
  hostChat,
  hostFields,
  requiredDraftFields,
  type HostErrorCode,
  type HostResponse,
  type TimeOffer,
} from "@/lib/host/shared";
import { formatTime, site } from "@/lib/site";

import { requestBooking, type BookingState } from "./actions";
import { Confirmation } from "./BookingForm";

type ChatItem = {
  id: number;
  role: "guest" | "host";
  text: string;
  offer?: TimeOffer | null;
  /** Shown only, never sent to the server (the greeting). */
  local?: boolean;
};

type Notice = { message: string; code: HostErrorCode | "network"; canRetry: boolean };

const GREETING: ChatItem = {
  id: 0,
  role: "host",
  local: true,
  text: `Hi! I'm the host at ${site.name}. Tell me when you'd like to come and how many of you there are, or ask me anything about the menu.`,
};

const SUGGESTIONS = ["Table for 2 tonight", "Table for 4 this Saturday", "What's good for vegetarians?"];

/**
 * Chat with the AI host. The host fills in the date, time and party size on
 * the booking card as the guest talks; the guest types their name, mobile and
 * email into the card (those stay in the browser until the request is sent,
 * and never go to the AI), then sends the request themselves, through the
 * same server action as the form.
 */
export function HostChat({ demoMode, onUseForm }: { demoMode: boolean; onUseForm: (draft: FormValues) => void }) {
  const [items, setItems] = useState<ChatItem[]>([GREETING]);
  const [draft, setDraft] = useState<FormValues>({ ...emptyForm, guests: "" });
  const [input, setInput] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sent, setSent] = useState<BookingState>({ status: "idle" });
  const [sending, startSending] = useTransition();
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep the newest message in view.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [items, waiting, notice]);

  const ask = async (history: ChatItem[]) => {
    setWaiting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/host", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: historyToSend(history.filter((m) => !m.local).map(({ role, text }) => ({ role, text }))),
          // Only what the host handles: personal details never leave the card.
          draft: Object.fromEntries(hostFields.map((f) => [f, draft[f]])),
        }),
      });
      const data = (await res.json()) as HostResponse;
      if (data.ok) {
        setDraft((d) => ({ ...d, ...data.draft }));
        setItems((list) => [
          ...list,
          { id: nextId.current++, role: "host", text: data.reply.slice(0, hostChat.maxHostChars), offer: data.offer },
        ]);
      } else {
        setNotice({ message: data.message, code: data.error, canRetry: data.error === "busy" });
      }
    } catch {
      setNotice({ message: "Couldn't reach the host. Check your connection and try again.", code: "network", canRetry: true });
    } finally {
      setWaiting(false);
    }
  };

  const send = (text: string) => {
    const clean = text.trim().slice(0, hostChat.maxGuestChars);
    if (!clean || waiting) return;
    const history = [...items, { id: nextId.current++, role: "guest" as const, text: clean }];
    setItems(history);
    setInput("");
    void ask(history);
  };

  const sendRequest = () => {
    const result = validateBooking(draft);
    if (!result.ok || sending) return;
    const data = new FormData();
    for (const field of bookingFields) data.set(field, draft[field]);
    startSending(async () => {
      const outcome = await requestBooking({ status: "idle" }, data);
      setSent(outcome);
      if (outcome.status === "error" && outcome.reason === "full") {
        setDraft((d) => ({ ...d, time: "" }));
        setItems((list) => [
          ...list,
          {
            id: nextId.current++,
            role: "host",
            local: true,
            text: "Sorry, that time has just filled up. Tell me another time and I'll check it for you.",
          },
        ]);
      }
    });
  };

  if (sent.status === "success") {
    return <Confirmation booking={sent.booking} guestEmailed={sent.guestEmailed} />;
  }

  const last = items[items.length - 1];
  const showSuggestions = items.length === 1 && !waiting;
  const cardProps = {
    draft,
    demoMode,
    sending,
    error: sent.status === "error" ? sent.message : null,
    busy: waiting,
    onSend: sendRequest,
    onEdit: () => onUseForm(draft),
    onContact: (field: ContactField, value: string) => setDraft((d) => ({ ...d, [field]: value })),
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:gap-14">
      <div className="min-w-0">
        <CardSummary {...cardProps} />

        <div className="flex h-[34rem] max-h-[calc(100dvh-10rem)] flex-col rounded-3xl border border-sand bg-white/60">
          <div
            ref={listRef}
            role="log"
            aria-live="polite"
            aria-label="Chat with the host"
            className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6"
          >
            {items.map((item) => (
              <Bubble key={item.id} item={item}>
                {item === last && item.offer && !waiting && (
                  <TimeButtons offer={item.offer} onPick={(label) => send(label)} />
                )}
                {item.id === 0 && showSuggestions && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => send(s)}
                        className="rounded-full border border-ink/15 bg-white px-3.5 py-2 text-sm font-medium transition-colors hover:border-ink/40"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                )}
              </Bubble>
            ))}

            {waiting && (
              <div className="flex items-end gap-2.5">
                <HostAvatar />
                <div className="rounded-2xl rounded-bl-md border border-sand bg-white px-4 py-3.5">
                  <span className="sr-only">The host is typing</span>
                  <span aria-hidden="true" className="flex gap-1">
                    {[0, 150, 300].map((delay) => (
                      <span
                        key={delay}
                        className="h-1.5 w-1.5 animate-pulse rounded-full bg-muted motion-reduce:animate-none"
                        style={{ animationDelay: `${delay}ms` }}
                      />
                    ))}
                  </span>
                </div>
              </div>
            )}

            {notice && (
              <div role="alert" className="rounded-2xl border border-chili/30 bg-chili/5 p-4 text-[15px] text-chili">
                <p>{notice.message}</p>
                <p className="mt-3 flex flex-wrap gap-2">
                  {notice.canRetry && (
                    <button
                      type="button"
                      onClick={() => void ask(items)}
                      className="rounded-full bg-chili px-4 py-2 text-sm font-semibold text-cream"
                    >
                      Try again
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onUseForm(draft)}
                    className="rounded-full border border-chili/40 px-4 py-2 text-sm font-semibold"
                  >
                    Use the form
                  </button>
                </p>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
              inputRef.current?.focus();
            }}
            className="border-t border-sand p-3 sm:p-4"
          >
            <label htmlFor="host-message" className="sr-only">
              Message the host
            </label>
            <div className="flex items-center gap-2 rounded-full border border-sand bg-white py-1.5 pl-4 pr-1.5 focus-within:border-ink/40 focus-within:ring-2 focus-within:ring-saffron/40">
              <input
                ref={inputRef}
                id="host-message"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={hostChat.maxGuestChars}
                autoComplete="off"
                enterKeyHint="send"
                placeholder="Ask about a table or the menu"
                className="min-w-0 flex-1 bg-transparent py-1.5 text-[15px] outline-none placeholder:text-muted/70"
              />
              <button
                type="submit"
                disabled={waiting || !input.trim()}
                aria-label="Send message"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-saffron text-ink transition-colors hover:bg-saffron-dark disabled:opacity-40"
              >
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 19V5M6 11l6-6 6 6" />
                </svg>
              </button>
            </div>
            <p className="mt-2.5 px-2 text-xs leading-relaxed text-muted">
              AI host, powered by Google Gemini, which may review chats. It can make mistakes, so check your card.
              Put your name, mobile and email in the card, not here: they never reach the AI.
            </p>
          </form>
        </div>
      </div>

      <aside aria-label="Your booking" className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
        <BookingCard idPrefix="card" {...cardProps} />
      </aside>
    </div>
  );
}

function Bubble({ item, children }: { item: ChatItem; children?: React.ReactNode }) {
  if (item.role === "guest") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-cocoa-light px-4 py-2.5 text-[15px] leading-relaxed text-cream sm:max-w-[75%]">
          <span className="sr-only">You: </span>
          {item.text}
        </p>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-end gap-2.5">
        <HostAvatar />
        <p className="min-w-0 max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-md border border-sand bg-white px-4 py-2.5 text-[15px] leading-relaxed sm:max-w-[75%]">
          <span className="sr-only">Host: </span>
          {item.text}
        </p>
      </div>
      {children && <div className="pl-[2.625rem]">{children}</div>}
    </div>
  );
}

function HostAvatar() {
  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cocoa" aria-hidden="true">
      <svg viewBox="0 0 32 32" className="h-[18px] w-[18px] text-saffron">
        <g fill="currentColor">
          <ellipse cx="16" cy="8" rx="4" ry="7" />
          <ellipse cx="16" cy="24" rx="4" ry="7" />
          <ellipse cx="8" cy="16" rx="7" ry="4" />
          <ellipse cx="24" cy="16" rx="7" ry="4" />
        </g>
        <circle cx="16" cy="16" r="4" className="fill-chili" />
      </svg>
    </span>
  );
}

function TimeButtons({ offer, onPick }: { offer: TimeOffer; onPick: (label: string) => void }) {
  return (
    <div role="group" aria-label={`Times on ${formatDate(offer.date)}`} className="mt-2.5 flex flex-wrap gap-2">
      {offer.times.map(({ time, fewLeft }) => (
        <button
          key={time}
          type="button"
          onClick={() => onPick(`${formatTime(time)} on ${formatDate(offer.date)}`)}
          className="flex min-w-[5.5rem] flex-col items-center rounded-xl border border-sand bg-white px-3 py-2 text-sm font-semibold transition-colors hover:border-ink/40"
        >
          {formatTime(time)}
          {fewLeft && <span className="text-[10px] font-medium uppercase text-chili">Few left</span>}
        </button>
      ))}
    </div>
  );
}

type ContactField = "name" | "phone" | "email";

type CardProps = {
  draft: FormValues;
  demoMode: boolean;
  sending: boolean;
  busy: boolean;
  error: string | null;
  onSend: () => void;
  onEdit: () => void;
  onContact: (field: ContactField, value: string) => void;
};

const contactInputs = [
  { field: "name", label: "Full name", type: "text", autoComplete: "name" },
  { field: "phone", label: "Mobile number", type: "tel", autoComplete: "tel", inputMode: "tel", placeholder: "98765 43210" },
  { field: "email", label: "Email", type: "email", autoComplete: "email" },
] as const;

const labels: Record<(typeof bookingFields)[number], string> = {
  date: "Date",
  time: "Time",
  guests: "Guests",
  name: "Name",
  phone: "Mobile",
  email: "Email",
  occasion: "Occasion",
  notes: "Note",
};

function shown(field: (typeof bookingFields)[number], value: string): string {
  switch (field) {
    case "date":
      return formatDate(value);
    case "time":
      return formatTime(value);
    case "phone":
      return formatPhone(normalisePhone(value) ?? value);
    default:
      return value;
  }
}

function missingCount(draft: FormValues): number {
  return requiredDraftFields.filter((f) => !draft[f]).length;
}

/**
 * The full booking card: what the host has filled in, the guest's own
 * details, and the Send button. `idPrefix` keeps ids unique, since the card
 * is on the page twice (sidebar on desktop, pinned bar on phones).
 */
function BookingCard({ idPrefix, draft, demoMode, sending, busy, error, onSend, onEdit, onContact }: CardProps & { idPrefix: string }) {
  const missing = missingCount(draft);
  const ready = missing === 0 && validateBooking(draft).ok;
  const optional = (["occasion", "notes"] as const).filter((f) => draft[f]);

  return (
    <div className="rounded-3xl border border-sand bg-white p-6">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-chili">Your booking</p>
      <h2 className="mt-2 font-display text-2xl font-semibold tracking-tight">
        {ready ? "Ready to send" : "Fills in as you chat"}
      </h2>

      <dl className="mt-4 divide-y divide-sand border-t border-sand text-[15px]">
        {(["date", "time", "guests", ...optional] as const).map((field) => {
          const value = draft[field];
          return (
            <div key={field} className="flex items-start gap-3 py-2.5">
              <dt className="w-[4.5rem] shrink-0 text-muted">{labels[field]}</dt>
              <dd className={`min-w-0 flex-1 break-words ${value ? "font-semibold" : "italic text-muted"}`}>
                {value ? shown(field, value) : "Not yet"}
              </dd>
              {(field === "date" || field === "time" || field === "guests") && (
                <span
                  aria-hidden="true"
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                    value ? "bg-leaf text-white" : "border-[1.5px] border-dashed border-muted/50"
                  }`}
                >
                  {value && (
                    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
              )}
            </div>
          );
        })}
      </dl>

      <fieldset className="mt-5">
        <legend className="text-sm font-semibold">Your details</legend>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">Only the restaurant sees these. They never go to the AI host.</p>
        <div className="mt-3 space-y-3">
          {contactInputs.map(({ field, label, ...input }) => (
            <ContactInput key={field} id={`${idPrefix}-${field}`} field={field} label={label} draft={draft} onChange={onContact} {...input} />
          ))}
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="mt-4 rounded-xl border border-chili/30 bg-chili/5 px-4 py-3 text-sm text-chili">
          {error}
        </p>
      )}
      {demoMode && (
        <p className="mt-4 rounded-xl bg-saffron/15 px-4 py-3 text-sm text-ink/80">
          This is a demo site, so please don&apos;t enter real personal details.
        </p>
      )}

      <button
        type="button"
        onClick={onSend}
        disabled={!ready || sending || busy}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-cocoa px-6 py-3.5 font-semibold text-cream transition-colors hover:bg-cocoa-light disabled:cursor-not-allowed disabled:bg-sand disabled:text-muted"
      >
        {sending ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-cream/30 border-t-cream motion-reduce:animate-none" aria-hidden="true" />
            Sending request…
          </>
        ) : (
          "Send request"
        )}
      </button>
      <p className="mt-2.5 text-center text-sm text-muted">
        {ready
          ? "We'll confirm by email, usually within the hour."
          : `${missing} detail${missing === 1 ? "" : "s"} left`}
      </p>
      <button
        type="button"
        onClick={onEdit}
        className="mt-3 w-full text-center text-sm font-semibold text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
      >
        Edit these details in the form
      </button>
    </div>
  );
}

function ContactInput({
  id,
  field,
  label,
  draft,
  onChange,
  ...input
}: {
  id: string;
  field: ContactField;
  label: string;
  draft: FormValues;
  onChange: (field: ContactField, value: string) => void;
} & Pick<React.InputHTMLAttributes<HTMLInputElement>, "type" | "autoComplete" | "inputMode" | "placeholder">) {
  // Checked once the guest leaves the box, with the same rules as the form.
  const [touched, setTouched] = useState(false);
  const problem = touched ? checkField(field, draft) : null;
  return (
    <div>
      <label htmlFor={id} className="text-sm text-muted">
        {label}
      </label>
      <input
        id={id}
        value={draft[field]}
        onChange={(e) => onChange(field, e.target.value)}
        onBlur={() => setTouched(true)}
        aria-invalid={Boolean(problem)}
        aria-describedby={problem ? `${id}-error` : undefined}
        className={`mt-1 block w-full rounded-xl border bg-white px-3.5 py-2.5 text-[15px] outline-none placeholder:text-muted/50 focus:ring-2 focus:ring-saffron/40 ${
          problem ? "border-chili/60" : "border-sand focus:border-ink/40"
        }`}
        {...input}
      />
      {problem && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-chili">
          {problem}
        </p>
      )}
    </div>
  );
}

/** On phones: a slim summary pinned under the header, opening the full card. */
function CardSummary(props: CardProps) {
  const [open, setOpen] = useState(false);
  const { draft } = props;
  const missing = missingCount(draft);
  const parts = [
    draft.date && formatDate(draft.date),
    draft.time && formatTime(draft.time),
    draft.guests && `${draft.guests} guest${draft.guests === "1" ? "" : "s"}`,
  ].filter(Boolean);
  const progress = ((requiredDraftFields.length - missing) / requiredDraftFields.length) * 100;
  // The host's part is done; the guest still has to add their own details.
  const needsDetails = missing > 0 && Boolean(draft.date && draft.time && draft.guests);

  return (
    <div className="sticky top-16 z-10 -mx-4 mb-4 border-b border-sand bg-cream px-4 pb-3 pt-2 sm:-mx-6 sm:px-6 lg:hidden">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{parts.length > 0 ? parts.join(" · ") : "Your booking"}</p>
          <p className="text-[13px] text-muted">
            {missing === 0
              ? "Ready to send"
              : needsDetails
                ? "Add your name, mobile and email"
                : `${missing} detail${missing === 1 ? "" : "s"} left`}
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sand" aria-hidden="true">
            <div className="h-full rounded-full bg-leaf transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="booking-card-phone"
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${
            (missing === 0 || needsDetails) && !open ? "bg-cocoa text-cream" : "border border-ink/15 bg-white"
          }`}
        >
          {open ? "Hide" : missing === 0 ? "Review" : needsDetails ? "Add details" : "View"}
        </button>
      </div>
      <div id="booking-card-phone" hidden={!open} className="mt-3 max-h-[60dvh] overflow-y-auto">
        <BookingCard idPrefix="phone-card" {...props} />
      </div>
    </div>
  );
}
