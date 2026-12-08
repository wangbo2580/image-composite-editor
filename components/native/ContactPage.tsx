// The contact page: the ways to reach us where the eye lands, with the form
// beside them, then what the site cannot help with.
import { formatDocDate, type PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import ContactForm from "../site/ContactForm";
import { Paragraphs, renderInline } from "../site/inline";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";

type Item = { title?: string; body?: string };
type Section = { id?: string; title?: string; body?: string; items?: Item[] };

export default function ContactPage({
  route,
  content,
  config,
}: {
  route: Route;
  content: PageContent;
  config: SiteConfig;
}) {
  void route;
  const t = uiStringsFor(config.language);
  const sections = (content.sections ?? []) as unknown as Section[];
  const write = sections.find((s) => s.items?.length);
  const cantHelp = sections.find((s) => s !== write);
  const h1 = content.h1 ?? content.title;
  const ctas = content.ctas ?? [];
  // Same last-updated marker the document pages carry.
  const updatedDate = formatDocDate(content.updated ?? "");

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <section className="container page-hero">
          <h1>{h1}</h1>
          {content.heroText ? (
            <p className="lede">{renderInline(content.heroText, "hero")}</p>
          ) : null}
          {updatedDate ? (
            <p className="doc-meta">
              {t.chrome.lastUpdated}{" "}
              <time dateTime={content.updated}>{updatedDate}</time>
            </p>
          ) : null}
        </section>

        <div className="container contact-grid">
          <div className="contact-card">
            <h2>{t.contact.formTitle}</h2>
            <ContactForm t={t.contact} replyEmail={config.contactEmail ?? undefined} />
          </div>

          <div className="contact-info">
            <section id={write?.id}>
              <h2>{write?.title}</h2>
              {write?.body ? <Paragraphs text={write.body} /> : null}
              {write?.items?.length ? (
                <ul className="habit-cards">
                  {write.items.map((item, i) => (
                    <li key={i}>
                      <strong>{item.title}</strong>
                      {item.body ? <p>{renderInline(item.body, `wi${i}`)}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          </div>
        </div>

        {cantHelp ? (
          <section className="container prose" id={cantHelp.id}>
            <h2>{cantHelp.title}</h2>
            {cantHelp.body ? <Paragraphs text={cantHelp.body} /> : null}
          </section>
        ) : null}

        {ctas.length ? (
          <div className="container cta-strip">
            {ctas.map((cta) =>
              cta.primary ? (
                <a key={cta.href} className="button button-primary" href={cta.href}>
                  {cta.label}
                </a>
              ) : (
                <a key={cta.href} className="quiet-link" href={cta.href}>
                  {cta.label}
                </a>
              ),
            )}
          </div>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
