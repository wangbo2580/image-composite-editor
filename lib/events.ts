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

// Attempt semantics (owner-accounts.md "Events"): one attempt per page-load
// job. task_start opens it (a later start inside it carries retry=true),
// task_complete/task_error close it. Every task event carries the attempt's
// in-memory id — no cookie, no storage, nothing across visits.
let attemptId = "";
let attemptOpen = false;

function newAttemptId(): string {
  return [...crypto.getRandomValues(new Uint8Array(8))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function withAttempt(name: string, props: EventProps): EventProps {
  if (!name.startsWith("task_")) return props;
  if (name === "task_start") {
    if (attemptOpen) {
      props = { ...props, retry: true };
    } else {
      attemptId = newAttemptId();
      attemptOpen = true;
    }
  } else {
    attemptOpen = false;
    if (!attemptId) attemptId = newAttemptId();
  }
  return { ...props, attempt_id: attemptId };
}

export function reportEvent(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined") return;
  props = withAttempt(name, props);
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
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      void (async () => {
        const r = await fetch("/api/_site/events", {
          method: "POST",
          body,
          keepalive: true,
          headers: { "Content-Type": "application/json" },
        });
        // A keepalive fetch whose response is never read stays open and keeps
        // the page from going network-idle; cancel it (owner-accounts.md).
        r.body?.cancel();
      })();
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
