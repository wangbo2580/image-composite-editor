/**
 * The site's measurement events (owner-accounts.md "Events"): one helper every
 * report goes through. It keeps the in-page record, forwards to the analytics
 * platforms the page loaded (production build only), and POSTs to the site's
 * own Worker store (/api/_site/events) on preview and production alike.
 * Props are a few short values (a count, a format, a size bucket); never what
 * the visitor typed or uploaded, never an identifier (prd.md: cookie-free,
 * identifier-free aggregate counting).
 */

export type EventProps = Record<string, string | number | boolean>;

declare global {
  interface Window {
    /** The in-page record QA and the site's own scripts read. */
    __shipsiteEvents?: { name: string; path: string; at: string }[];
    /** Set by components/AnalyticsTags.tsx when analyticsTags.ga4 exists. */
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    /** Set by the Plausible script when analyticsTags.plausible is loaded. */
    plausible?: (...args: unknown[]) => void;
    /** Set by components/AnalyticsTags.tsx when analyticsTags.clarity exists. */
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

export function reportEvent(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;

  // 1. The in-page record (preview and production).
  const bus = (window.__shipsiteEvents = window.__shipsiteEvents ?? []);
  bus.push({ name, path, at: new Date().toISOString() });

  // 2. The analytics platforms the page loaded (production build only).
  if (process.env.NEXT_PUBLIC_BUILD_ENV === "production") {
    if (typeof window.gtag === "function") window.gtag("event", name, props);
    if (typeof window.plausible === "function") window.plausible(name, { props });
    if (typeof window.clarity === "function") {
      window.clarity("event", name);
      window.clarity("set", "funnel_step", name);
    }
  }

  // 3. The site's own store, preview and production alike.
  try {
    const body = JSON.stringify({ name, path, props });
    if (typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/_site/events", body);
    } else {
      void fetch("/api/_site/events", {
        method: "POST",
        body,
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
      });
    }
  } catch {
    // A lost measurement never blocks the visitor's task.
  }
}

/** A measurement-friendly size or duration bucket ("<2s", "1-5MB", "60s+"). */
export function bucketOf(
  value: number,
  stops: [limit: number, label: string][],
  lastLabel: string,
): string {
  for (const [limit, label] of stops) {
    if (value < limit) return label;
  }
  return lastLabel;
}
