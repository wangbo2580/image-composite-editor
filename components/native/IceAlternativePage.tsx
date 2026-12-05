// The Microsoft Image Composite Editor alternative page: the approved copy
// rendered as a document — hero, sections, FAQ and closing links — with the
// site's own chrome.
import type { PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import ProseDoc from "../site/ProseDoc";

export default function IceAlternativePage({
  route,
  content,
  config,
}: {
  route: Route;
  content: PageContent;
  config: SiteConfig;
}) {
  void route;
  return <ProseDoc content={content} config={config} proseClassName="prose-narrow" />;
}
