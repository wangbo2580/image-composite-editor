// The "How to Merge Two Photos into One" guide: the approved copy rendered as
// a document — hero, sections (the aligned-vs-stacked comparison carries the
// site's own output figure), FAQ and closing links — with the site's own
// chrome, in the same family as the stitch-photos-together guide.
import type { PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import ProseDoc from "../site/ProseDoc";

export default function MergeTwoPhotosPage({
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
