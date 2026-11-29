// The site's shared chrome: header and footer every page renders. The look
// lives in app/globals.css; the words come from lib/ui-strings by key.
import Link from "next/link";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor } from "../../lib/ui-strings";

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath: string }) {
  const t = uiStringsFor(config.language).chrome;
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
          <nav className="site-nav" aria-label={t.navAria}>
            {config.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.href === currentPath ? "page" : undefined}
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
