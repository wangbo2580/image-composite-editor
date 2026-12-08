// The "Combine Two Photos in One Frame Online, Free" guide: the approved copy
// rendered as a document — hero, sections, FAQ and closing links — with the
// site's own chrome, in the same family as the merge-two-photos and
// photo-merger guides.
import type { PageContent } from "../../lib/content";
import type { Route, SiteConfig } from "../../lib/site-config";
import ProseDoc from "../site/ProseDoc";

export default function CombineTwoPhotosInOneFramePage({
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
