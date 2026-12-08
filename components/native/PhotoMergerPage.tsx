// The "Photo Merger: Merge Photos Online, Free and Without Uploading" guide:
// the approved copy rendered as a document — hero, sections, FAQ and closing
// links — with the site's own chrome, in the same family as the
// stitch-photos-together and merge-two-photos guides.
import type { PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import ProseDoc from "../site/ProseDoc";

export default function PhotoMergerPage({
  route,
  content,
  config,
}: {
  route: Route;
  content: PageContent;
  config: SiteConfig;
}) {
  void route;
  return <ProseDoc content={content} config={config} />;
}
