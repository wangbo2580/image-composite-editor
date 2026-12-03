"use client";

// The site's shared chrome: header and footer every page renders. The look
// lives in app/globals.css; the words come from lib/ui-strings by key.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";

// The router may report "/privacy" while the nav's exported hrefs are
// "/privacy/", so the active check folds the trailing slash away on both
// sides before comparing.
const withoutTrailingSlash = (path: string) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

export function SiteHeader({
  config,
  currentPath,
}: {
  config: SiteConfig;
  /** Kept optional so callers that still pass it compile; the active page
   * comes from the router (usePathname), never from this prop. */
  currentPath?: string;
}) {
  void currentPath;
  const t = uiStringsFor(config.language).chrome;
  const pathname = usePathname();
  const current = pathname ? withoutTrailingSlash(pathname) : null;
  const [navOpen, setNavOpen] = useState(false);
  return (
    <>
      <a className="skip-link" href="#main">
        {t.skipToContent}
      </a>
      <header className="site-header">
        <div className="container bar">
          <Link className="brand" href="/" aria-label={t.homeAria}>
            {config.brandLogo ? <img src={config.brandLogo} alt="" width={30} height={30} /> : null}
            <span className="brand-name">{config.brandName}</span>
          </Link>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={navOpen}
            aria-controls="site-nav"
            onClick={() => setNavOpen((v) => !v)}
          >
            {t.menu}
          </button>
          <nav id="site-nav" className={navOpen ? "site-nav open" : "site-nav"} aria-label={t.navAria}>
            {config.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current !== null && withoutTrailingSlash(item.href) === current ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
    </>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language).chrome;
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="cols" role="contentinfo" aria-label={t.footerAria}>
          <div className="intro">
            <span className="brand-name">{config.brandName}</span>
            <p>{config.description}</p>
          </div>
          {(config.footerGroups ?? []).map((group) => (
            <nav key={group.title} className="group" aria-label={group.title}>
              <h3>{group.title}</h3>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p className="smallprint">
          {config.footerNote} © {year} {config.brandName}
        </p>
      </div>
    </footer>
  );
}
