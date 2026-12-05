// The home page: the stitcher first (one bounded card, one path), the site's
// own panorama as the full-width evidence band, then the approved sections in
// order — numbered steps beside the overlapping-prints photo, tone-step cards
// beside the sample-strip pair, the drawn vertical diagram beside a long
// scroll capture, the comparison table, why-free prose beside the phone
// gallery, the FAQ.
import type { PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import CompareTableBox, { type CompareTableData } from "../site/CompareTable";
import { Paragraphs, renderInline } from "../site/inline";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import StitchTool from "./StitchTool";

type Section = {
  id?: string;
  title?: string;
  body?: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
  table?: CompareTableData;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The long-screenshot use, drawn in code: three captures joined by seams. */
function StitchDiagram() {
  return (
    <svg
      className="stitch-diagram"
      viewBox="0 0 340 260"
      role="img"
      aria-label="Diagram of three overlapping screen captures joined top to bottom, with the blended seams drawn in amber"
    >
      <rect x="60" y="10" width="220" height="84" rx="8" fill="#2a3846" stroke="#46566a" />
      <rect x="60" y="74" width="220" height="84" rx="8" fill="#223140" stroke="#46566a" />
      <rect x="60" y="138" width="220" height="84" rx="8" fill="#1c2630" stroke="#46566a" />
      <rect x="61" y="73" width="218" height="2" fill="#e4a93c" opacity="0.9" />
      <rect x="61" y="137" width="218" height="2" fill="#e4a93c" opacity="0.9" />
    </svg>
  );
}

export default function HomePage({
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
  // A photograph's licence credit, linked to its source page.
  const credit = (label: string, href: string) => (
    <>
      {" "}
      <a href={href} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
      .
    </>
  );
  const photoCredit = credit(t.home.bandCredit, t.home.bandCreditHref);
  const printsCredit = credit(t.home.printsCredit, t.home.printsCreditHref);
  const captureCredit = credit(t.home.captureCredit, t.home.captureCreditHref);
  const galleryCredit = credit(t.home.galleryCredit, t.home.galleryCreditHref);
  const sections = (content.sections ?? []) as unknown as Section[];
  const h1 = content.h1 ?? content.title;
  const split = h1.lastIndexOf(" ");
  const ctas = content.ctas ?? [];
  const compares = sections.find((s) => s.table);
  const checked = compares?.table?.lastCheckedAt
    ? new Date(`${compares.table.lastCheckedAt}T00:00:00Z`)
    : null;

  return (
    <>
      <SiteHeader config={config} />
      <main id="main">
        <section className="container lead">
          <h1>
            {h1.slice(0, split)} <em>{h1.slice(split + 1)}</em>
          </h1>
          {content.heroText ? (
            <p className="lede">{renderInline(content.heroText, "hero")}</p>
          ) : null}
        </section>

        <div className="container">
          <StitchTool
            t={t}
            sampleUrls={[
              "/samples/panorama-strip-1.jpg",
              "/samples/panorama-strip-2.jpg",
              "/samples/panorama-strip-3.jpg",
            ]}
          />
        </div>

        <div className="container">
          <figure className="band">
            <div className="seamed">
              <picture>
                <source
                  type="image/avif"
                  srcSet="/images/derived/hero-panorama.w480.avif 480w, /images/derived/hero-panorama.w960.avif 960w, /images/derived/hero-panorama.w1440.avif 1440w"
                  sizes="(min-width: 901px) 1136px, 92vw"
                />
                <source
                  type="image/webp"
                  srcSet="/images/derived/hero-panorama.w480.webp 480w, /images/derived/hero-panorama.w960.webp 960w, /images/derived/hero-panorama.w1440.webp 1440w"
                  sizes="(min-width: 901px) 1136px, 92vw"
                />
                <img
                  src="/images/hero-panorama.png"
                  alt={t.home.bandAlt}
                  loading="lazy"
                  width={1880}
                  height={1253}
                />
              </picture>
            </div>
            <figcaption>{t.home.seamedCaption}{photoCredit}</figcaption>
          </figure>
        </div>

        {sections.map((section, i) => {
          const key = section.id ?? i;
          if (section.steps?.length) {
            // The steps and the overlapping-prints photo share one split row:
            // the prints' shared edges are the overlap the stitcher reads.
            return (
              <section className="container section" key={key} id={section.id}>
                <div className="split">
                  <div>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <div className="section-body">
                        <Paragraphs text={section.body} />
                      </div>
                    ) : null}
                    <ol className="steps">
                      {section.steps.map((step, j) => (
                        <li key={j}>
                          <strong>{step.title}</strong>
                          <p>{renderInline(step.body, `step${j}`)}</p>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <figure className="side-media">
                    <picture>
                      <source
                        type="image/avif"
                        srcSet="/images/derived/overlap-prints.w480.avif 480w, /images/derived/overlap-prints.w960.avif 960w"
                        sizes="(min-width: 901px) 453px, 92vw"
                      />
                      <source
                        type="image/webp"
                        srcSet="/images/derived/overlap-prints.w480.webp 480w, /images/derived/overlap-prints.w960.webp 960w"
                        sizes="(min-width: 901px) 453px, 92vw"
                      />
                      <img
                        src="/images/overlap-prints.png"
                        alt={t.home.printsAlt}
                        loading="lazy"
                        width={1880}
                        height={1253}
                      />
                    </picture>
                    <figcaption>{t.home.printsCaption}{printsCredit}</figcaption>
                  </figure>
                </div>
              </section>
            );
          }
          if (section.items?.length && !section.table) {
            // The shooting-habits section: intro at reading measure, then the
            // habit cards and the sample-strip pair share one split row.
            return (
              <section className="container section" key={key} id={section.id}>
                <h2>{section.title}</h2>
                {section.body ? (
                  <div className="section-body">
                    <Paragraphs text={section.body} />
                  </div>
                ) : null}
                <div className="split">
                  <ul className="habit-cards">
                      {section.items.map((item, j) => (
                        <li key={j}>
                          <strong>{item.title}</strong>
                          <p>{renderInline(item.body, `item${j}`)}</p>
                        </li>
                      ))}
                  </ul>
                  <figure className="side-media">
                    <div className="overlap-pair">
                      <img
                        src="/samples/panorama-strip-1.jpg"
                        alt={t.home.stripOneAlt}
                        loading="lazy"
                        width={940}
                        height={1253}
                      />
                      <span className="pair-seam" aria-hidden="true" />
                      <img
                        src="/samples/panorama-strip-2.jpg"
                        alt={t.home.stripTwoAlt}
                        loading="lazy"
                        width={940}
                        height={1253}
                      />
                    </div>
                    <figcaption>{t.home.pairCaption}</figcaption>
                  </figure>
                </div>
              </section>
            );
          }
          if (section.table) {
            const table = section.table;
            return (
              <section className="container section" key={key} id={section.id}>
                <div className="split split-compare">
                  <div>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <div className="section-body">
                        <Paragraphs text={section.body} />
                      </div>
                    ) : null}
                  </div>
                  {section.items?.length ? (
                    <aside className="key-facts">
                      <ul className="habit-cards">
                        {section.items.map((item, j) => (
                          <li key={j}>
                            <strong>{item.title}</strong>
                            <p>{renderInline(item.body, `cmp${j}`)}</p>
                          </li>
                        ))}
                      </ul>
                    </aside>
                  ) : null}
                </div>
                <div className="table-wrap">
                  <CompareTableBox table={table} />
                </div>
                {checked ? (
                  <p className="doc-meta">
                    Checked{" "}
                    <time dateTime={compares?.table?.lastCheckedAt}>
                      {checked.getUTCDate()} {MONTHS[checked.getUTCMonth()]} {checked.getUTCFullYear()}
                    </time>
                  </p>
                ) : null}
              </section>
            );
          }
          // Body-only sections: long screenshots and free-and-private, each
          // beside its own evidence.
          if (section.id === "screenshots") {
            return (
              <section className="container section" key={key} id={section.id}>
                <div className="split">
                  <div>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <div className="section-body">
                        <Paragraphs text={section.body} />
                      </div>
                    ) : null}
                    <figure className="side-media media-inline">
                      <StitchDiagram />
                      <figcaption>{t.home.diagramCaption}</figcaption>
                    </figure>
                  </div>
                  <figure className="side-media side-narrow">
                    <picture>
                      <source
                        type="image/avif"
                        srcSet="/images/derived/screens-long-capture.w480.avif 480w"
                        sizes="(min-width: 901px) 360px, 92vw"
                      />
                      <source
                        type="image/webp"
                        srcSet="/images/derived/screens-long-capture.w480.webp 480w"
                        sizes="(min-width: 901px) 360px, 92vw"
                      />
                      <img
                        src="/images/screens-long-capture.png"
                        alt={t.home.captureAlt}
                        loading="lazy"
                        width={867}
                        height={1300}
                      />
                    </picture>
                    <figcaption>{t.home.captureCaption}{captureCredit}</figcaption>
                  </figure>
                </div>
              </section>
            );
          }
          if (section.id === "free-and-private") {
            return (
              <section className="container section" key={key} id={section.id}>
                <div className="split">
                  <div>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <div className="section-body">
                        <Paragraphs text={section.body} />
                      </div>
                    ) : null}
                  </div>
                  <figure className="side-media side-narrow">
                    <picture>
                      <source
                        type="image/avif"
                        srcSet="/images/derived/phone-gallery.w480.avif 480w"
                        sizes="(min-width: 901px) 360px, 92vw"
                      />
                      <source
                        type="image/webp"
                        srcSet="/images/derived/phone-gallery.w480.webp 480w"
                        sizes="(min-width: 901px) 360px, 92vw"
                      />
                      <img
                        src="/images/phone-gallery.png"
                        alt={t.home.galleryAlt}
                        loading="lazy"
                        width={867}
                        height={1300}
                      />
                    </picture>
                    <figcaption>{t.home.galleryCaption}{galleryCredit}</figcaption>
                  </figure>
                </div>
              </section>
            );
          }
          return (
            <section className="container section" key={key} id={section.id}>
              <h2>{section.title}</h2>
              {section.body ? (
                <div className="section-body">
                  <Paragraphs text={section.body} />
                </div>
              ) : null}
            </section>
          );
        })}

        {content.faq?.length ? (
          <section className="container section" id="faq">
            <h2>{t.chrome.faqHeading}</h2>
            <div className="faq">
              {content.faq.map((item, i) => (
                <details key={i} className="faq-item">
                  <summary>{item.question}</summary>
                  <p className="answer">{renderInline(item.answer, `faq${i}`)}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {ctas.length ? (
          <div className="container cta-strip">
            {content.closingLine ? (
              <p className="closing-line">{renderInline(content.closingLine, "closing")}</p>
            ) : null}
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
