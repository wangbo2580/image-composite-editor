// The home page: the stitcher first (one bounded card, one path), the site's
// own panorama as the evidence band, then the approved sections in order —
// numbered steps, tone-step cards beside the sample-strip pair, the drawn
// vertical diagram, the comparison table, the marked panorama, the FAQ.
import type { PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";
import { Paragraphs, renderInline } from "../site/inline";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import StitchTool from "./StitchTool";

type CompareTable = {
  caption?: string;
  columns: string[];
  rows: { cells: string[]; sourceUrl?: string }[];
  lastCheckedAt?: string;
};
type Section = {
  id?: string;
  title?: string;
  body?: string;
  steps?: { title: string; body: string }[];
  items?: { title: string; body: string }[];
  table?: CompareTable;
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
  // The sample photograph's licence credit, linked to its source page.
  const photoCredit = (
    <>
      {" "}
      <a href={t.home.bandCreditHref} target="_blank" rel="noopener noreferrer">
        {t.home.bandCredit}
      </a>
      .
    </>
  );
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

        <figure className="band container">
          <picture>
            <source
              type="image/avif"
              srcSet="/images/derived/hero-panorama.w480.avif 480w, /images/derived/hero-panorama.w960.avif 960w, /images/derived/hero-panorama.w1440.avif 1440w"
              sizes="(min-width: 1264px) 1136px, 92vw"
            />
            <source
              type="image/webp"
              srcSet="/images/derived/hero-panorama.w480.webp 480w, /images/derived/hero-panorama.w960.webp 960w, /images/derived/hero-panorama.w1440.webp 1440w"
              sizes="(min-width: 1264px) 1136px, 92vw"
            />
            <img
              src="/images/hero-panorama.png"
              alt={t.home.bandAlt}
              loading="eager"
              fetchPriority="high"
              width={1880}
              height={1253}
            />
          </picture>
          <figcaption>{t.home.bandCaption}{photoCredit}</figcaption>
        </figure>

        {sections.map((section, i) => {
          const key = section.id ?? i;
          if (section.steps?.length) {
            return (
              <section className="container section" key={key} id={section.id}>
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
                    <figcaption>{t.home.pairCaption}{photoCredit}</figcaption>
                  </figure>
                </div>
              </section>
            );
          }
          if (section.table) {
            const table = section.table;
            return (
              <section className="container section" key={key} id={section.id}>
                <h2>{section.title}</h2>
                {section.body ? (
                  <div className="section-body">
                    <Paragraphs text={section.body} />
                  </div>
                ) : null}
                {section.items?.length ? (
                  <div className="section-body">
                    {section.items.map((item, j) => (
                      <p key={j}>
                        <strong>{item.title} — </strong>
                        {renderInline(item.body, `cmp${j}`)}
                      </p>
                    ))}
                  </div>
                ) : null}
                <div className="table-wrap">
                  <table className="compare">
                    {table.caption ? <caption>{table.caption}</caption> : null}
                    <thead>
                      <tr>
                        {table.columns.map((col) => (
                          <th key={col} scope="col">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row, r) => (
                        <tr key={r}>
                          {row.cells.map((cell, c) =>
                            c === 0 ? (
                              <th key={c} scope="row">
                                {row.sourceUrl && cell !== "StitchPano" ? (
                                  <a href={row.sourceUrl}>{cell}</a>
                                ) : (
                                  cell
                                )}
                              </th>
                            ) : (
                              <td key={c} data-label={table.columns[c]}>
                                {cell}
                              </td>
                            ),
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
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
          const media =
            section.id === "screenshots" ? (
              <figure className="side-media media-inline">
                <StitchDiagram />
                <figcaption>{t.home.diagramCaption}</figcaption>
              </figure>
            ) : section.id === "free-and-private" ? (
              <figure className="side-media">
                <div className="seamed media-frame">
                  <picture>
                    <source
                      type="image/avif"
                      srcSet="/images/derived/hero-panorama.w480.avif 480w, /images/derived/hero-panorama.w960.avif 960w, /images/derived/hero-panorama.w1440.avif 1440w"
                      sizes="(min-width: 901px) 453px, 92vw"
                    />
                    <source
                      type="image/webp"
                      srcSet="/images/derived/hero-panorama.w480.webp 480w, /images/derived/hero-panorama.w960.webp 960w, /images/derived/hero-panorama.w1440.webp 1440w"
                      sizes="(min-width: 901px) 453px, 92vw"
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
            ) : null;
          if (media) {
            // Long screenshots read as one column with its diagram below;
            // free-and-private keeps text and the marked panorama side by side.
            const inline = section.id === "screenshots";
            return (
              <section className="container section" key={key} id={section.id}>
                {inline ? (
                  <>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <div className="section-body">
                        <Paragraphs text={section.body} />
                      </div>
                    ) : null}
                    {media}
                  </>
                ) : (
                  <div className="split">
                    <div>
                      <h2>{section.title}</h2>
                      {section.body ? (
                        <div className="section-body">
                          <Paragraphs text={section.body} />
                        </div>
                      ) : null}
                    </div>
                    {media}
                  </div>
                )}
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
