import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";
import IceAlternativePage from "./IceAlternativePage";
import StitchPhotosTogetherPage from "./StitchPhotosTogetherPage";
import MergeTwoPhotosPage from "./MergeTwoPhotosPage";
import PhotoMergerPage from "./PhotoMergerPage";
import CombineTwoPhotosInOneFramePage from "./CombineTwoPhotosInOneFramePage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/microsoft-image-composite-editor-alternative/": IceAlternativePage,
  "/stitch-photos-together/": StitchPhotosTogetherPage,
  "/merge-two-photos/": MergeTwoPhotosPage,
  "/photo-merger/": PhotoMergerPage,
  "/combine-two-photos-in-one-frame/": CombineTwoPhotosInOneFramePage,
};

