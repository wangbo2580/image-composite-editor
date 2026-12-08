// Shell for the site's document pages (privacy policy, terms of use): a quiet
// hero, the approved sections in order, and the page's own closing links.
// Contact is drawn differently and has its own page.
import Link from "next/link";
import { formatDocDate, type PageContent, type PageImage } from "../../lib/content";
import { imageDerivatives } from "../../lib/images";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { Paragraphs, renderInline } from "./inline";
import { SiteFooter, SiteHeader } from "./SiteChrome";

type DocSection = { id?: string; title?: string; body?: string; items?: { title?: string; body?: string }[]; splitBody?: boolean; image?: PageImage };

// A section's own figure, rendered whole ("contain" semantics: never cropped
// into a decorative frame) — the pixels are the evidence the body copy points
// at. When the content names a source, the credit itself is the outbound link.
function DocFigure({ image }: { image: PageImage }) {
  const credit = image.credit
    ? image.sourceUrl
      ? (
        <>
          {" — "}
          <a href={image.sourceUrl}>{image.credit}</a>
        </>
      )
      : ` — ${image.credit}`
    : null;
  const derived = imageDerivatives(image.src);
  return (
    <figure className="doc-figure">
      {derived ? (
        <picture>
          {derived.sources.map((source) => (
            <source key={source.type} type={source.type} srcSet={source.srcSet} />
          ))}
          <img src={image.src} alt={image.alt} width={derived.width} height={derived.height} loading="lazy" />
        </picture>
      ) : (
        <img src={image.src} alt={image.alt} />
      )}
      {image.caption || credit ? (
        <figcaption>
          {image.caption}
          {credit}
        </figcaption>
      ) : null}
    </figure>
  );
}

export default function ProseDoc({
  content,
  config,
  proseClassName,
}: {
  content: PageContent;
  config: SiteConfig;
  proseClassName?: string;
}) {
  const t = uiStringsFor(config.language).chrome;
  const sections = (content.sections ?? []) as unknown as DocSection[];
  const faq = (content.faq ?? []) as unknown as { question?: string; answer?: string }[];
  // Bare route paths the copy wrote flat ("/privacy/") render as links to the
  // page they name; only this site's published routes qualify.
  const knownPaths = new Set(config.routes.map((route) => route.path));
  const h1 = content.h1 ?? content.title;
  const ctas = content.ctas ?? [];
  // The page's last-updated marker: the date the document was last revised,
  // shown as a real <time> element and carried into its JSON-LD dateModified.
  const updatedDate = formatDocDate(content.updated ?? "");
  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <section className="container page-hero">
          <h1>{h1}</h1>
          {content.heroText
            ? content.heroText
                .split(/\n\n+/)
                .map((part, hi) => (
                  <p key={`hero-${hi}`} className="lede">
                    {renderInline(part, `hero${hi}`, knownPaths)}
                  </p>
                ))
            : null}
          {updatedDate ? (
            <p className="doc-meta">
              {t.lastUpdated}{" "}
              <time dateTime={content.updated}>{updatedDate}</time>
            </p>
          ) : null}
        </section>
        <div className={`container prose${proseClassName ? ` ${proseClassName}` : ""}`}>
          {sections.map((section, i) => (
            <section key={section.id ?? i} id={section.id}>
              {section.title ? <h2>{section.title}</h2> : null}
              {section.body ? (
                section.splitBody ? (
                  <div className="doc-split">
                    <Paragraphs text={section.body} knownPaths={knownPaths} />
                  </div>
                ) : (
                  <Paragraphs text={section.body} knownPaths={knownPaths} />
                )
              ) : null}
              {section.image ? <DocFigure image={section.image} /> : null}
              {null}
              {section.items?.length ? (
                <ul>
                  {section.items.map((item, j) => (
                    <li key={j}>
                    {item.title ? <strong>{item.title}</strong> : null}
                    {item.body ? (
                      <Paragraphs text={item.body} knownPaths={knownPaths} />
                    ) : null}
                  </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>
        {faq.length ? (
          <section className="container section" id="faq">
            <h2>{t.faqHeading}</h2>
            <div className="faq">
              {faq.map((item, i) => (
                <details key={i} className="faq-item">
                  <summary>{item.question}</summary>
                  <p className="answer">{renderInline(item.answer ?? "", `faq${i}`, knownPaths)}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
        {ctas.length ? (
          <div className="container cta-strip">
            {ctas.map((cta) =>
              cta.primary ? (
                <Link key={cta.href} className="button button-primary" href={cta.href}>
                  {cta.label}
                </Link>
              ) : (
                <Link key={cta.href} className="quiet-link" href={cta.href}>
                  {cta.label}
                </Link>
              ),
            )}
          </div>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
