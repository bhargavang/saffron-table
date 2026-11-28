import { OpeningHours } from "@/components/OpeningHours";
import { demoPasswordInUse } from "@/lib/admin-session";
import { hostEnabled } from "@/lib/host/config";
import { pageMetadata } from "@/lib/seo";
import { site, whatsappLink } from "@/lib/site";

import { BookingPanel } from "./BookingPanel";

export const metadata = pageMetadata({
  title: "Book a table",
  description:
    "Reserve a table at Saffron Table, Indiranagar. Pick a date and time, tell us how many, and we'll confirm by email.",
  path: "/book",
});

export default function BookPage() {
  return (
    <BookingPanel
      hostOn={hostEnabled()}
      demoMode={demoPasswordInUse() !== null}
      aside={
        <aside className="space-y-8 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-3xl bg-sand/70 p-6">
            <h2 className="font-display text-xl font-semibold">Good to know</h2>
            <ul className="mt-4 space-y-3 text-[15px] leading-relaxed text-muted">
              <li>We hold tables for 15 minutes after the booking time.</li>
              <li>
                Groups of more than {site.booking.maxGuestsOnline}, please call so we can set up
                the long table.
              </li>
              <li>Tell us about allergies in the notes and the kitchen will plan around them.</li>
              <li>Walk-ins are welcome when there&apos;s space.</li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-chili">Opening hours</h2>
            <div className="mt-3">
              <OpeningHours />
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-chili">Rather talk to us?</h2>
            <p className="mt-3 text-[15px]">
              <a href={site.phone.href} className="font-semibold hover:underline">
                {site.phone.display}
              </a>
              <span className="text-muted"> or </span>
              <a
                href={whatsappLink("Hi! I'd like to book a table at Saffron Table.")}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold hover:underline"
              >
                WhatsApp
              </a>
            </p>
          </div>
        </aside>
      }
    />
  );
}
