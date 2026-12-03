"use client";

// The contact form: posts to the site's own Worker route, which stores the
// message in the site's D1 database, and reports the outcome in a status line.
import { useState } from "react";
import type { UiStrings } from "../../lib/ui-strings";

export default function ContactForm({ t, replyEmail }: { t: UiStrings["contact"]; replyEmail?: string }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const replyTo = replyEmail?.trim() || "us";
  const failText = () => t.failed.replace("{email}", replyTo);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus(t.sending);
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
          path: window.location.pathname,
        }),
      });
      if (res.ok) {
        setStatus(t.sent);
        form.reset();
      } else if (res.status === 429) {
        setStatus(t.rateLimited);
      } else {
        setStatus(failText());
      }
    } catch {
      setStatus(failText());
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={(e) => void onSubmit(e)}>
      <label>
        <span>{t.emailLabel}</span>
        <input type="email" name="email" required autoComplete="email" placeholder={t.emailPlaceholder} />
      </label>
      <label>
        <span>{t.messageLabel}</span>
        <textarea name="message" rows={6} required placeholder={t.messagePlaceholder} />
      </label>
      <button className="button button-primary" type="submit" disabled={busy}>
        {busy ? t.sending : t.send}
      </button>
      <p className="form-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
