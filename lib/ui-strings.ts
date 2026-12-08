// Every word the site's own code writes for a visitor — tool labels, states,
// errors, aria-labels, chrome words — comes from this file by key. Pages pass
// uiStringsFor(config.language) to client tools as props; a client component
// never imports lib/site-config.

export type UiStrings = {
  chrome: {
    skipToContent: string;
    homeAria: string;
    navAria: string;
    menu: string;
    footerAria: string;
    faqHeading: string;
    lastUpdated: string;
  };
  tool: {
    toolAria: string;
    inputLabel: string;
    zoneTitle: string;
    zoneHint: string;
    chooseFiles: string;
    primaryNotReady: string;
    primaryReady: string;
    countLabel: string;
    resultLabel: string;
    emptyHint: string;
    workingBayHint: string;
    workingHeading: string;
    stageRead: string;
    stageAlign: string;
    stageBlend: string;
    readProgress: string;
    alignProgress: string;
    blendLabel: string;
    progressAria: string;
    privacyNote: string;
    sampleLabel: string;
    needsPhotos: string;
    choosePrompt: string;
    sampleLoading: string;
    sampleError: string;
    stitchAgain: string;
    tooMany: string;
    fileRejected: string;
    moveEarlier: string;
    moveLater: string;
    orderHint: string;
  };
  result: {
    resultAlt: string;
    resultMeta: string;
    seamSingular: string;
    seamsPlural: string;
    download: string;
    exporting: string;
    noWatermark: string;
    formatLabel: string;
    formatJpeg: string;
    formatPng: string;
    qualityLabel: string;
    widthLabel: string;
    widthFull: string;
    widthPx: string;
    doneHeading: string;
  };
  warnings: {
    lowConfidence: string;
    tilt: string;
  };
  errors: {
    errorTitle: string;
    errorGeneric: string;
    errorHelp: string;
    errorRetryFewer: string;
    errorReshootTips: string;
    errorContact: string;
    errorContactHref: string;
  };
  home: {
    bandAlt: string;
    stripOneAlt: string;
    stripTwoAlt: string;
    bandCaption: string;
    pairCaption: string;
    diagramCaption: string;
    seamedCaption: string;
    bandCredit: string;
    bandCreditHref: string;
    printsAlt: string;
    printsCaption: string;
    printsCredit: string;
    printsCreditHref: string;
    captureAlt: string;
    captureCaption: string;
    captureCredit: string;
    captureCreditHref: string;
    galleryAlt: string;
    galleryCaption: string;
    galleryCredit: string;
    galleryCreditHref: string;
  };
  contact: {
    formTitle: string;
    emailLabel: string;
    emailPlaceholder: string;
    messageLabel: string;
    messagePlaceholder: string;
    send: string;
    sending: string;
    sent: string;
    failed: string;
    rateLimited: string;
  };
};

const en: UiStrings = {
  chrome: {
    skipToContent: "Skip to the stitcher",
    homeAria: "StitchPano — panorama stitcher, home",
    navAria: "Site",
    menu: "Menu",
    footerAria: "Footer",
    faqHeading: "Frequently asked questions",
    lastUpdated: "Last updated:",
  },
  tool: {
    toolAria: "Panorama stitching tool",
    inputLabel: "Your photos",
    zoneTitle: "Drop 2–10 photos here",
    zoneHint: "JPEG, PNG or WebP, with overlap between shots.",
    chooseFiles: "Choose files",
    primaryNotReady: "Add 2 or more photos",
    primaryReady: "Stitch my panorama",
    countLabel: "{count} added",
    resultLabel: "Your panorama",
    emptyHint: "Your panorama lands here, at full size.",
    workingBayHint: "Each photo appears as it is read; the preview follows the seams.",
    workingHeading: "Stitching…",
    stageRead: "Read photos",
    stageAlign: "Align overlaps",
    stageBlend: "Blend seams",
    readProgress: "Reading {done} of {total}",
    alignProgress: "{done} of {total} pairs aligned",
    blendLabel: "Blending the seams into one image",
    progressAria: "Stitching progress",
    privacyNote: "Nothing uploads — the photos stay in this tab, and nothing is sent anywhere.",
    sampleLabel: "Try it with three sample shots",
    needsPhotos: "Add two or more overlapping photos first.",
    choosePrompt: "Choose 2 or more overlapping photos to stitch.",
    sampleLoading: "Loading the sample shots…",
    sampleError: "The samples would not load — you can still add your own photos.",
    stitchAgain: "Stitch another set",
    tooMany: "{n} photos were dropped — only the first 10 were kept.",
    fileRejected: "{name} could not be read as an image and was skipped.",
    moveEarlier: "Move photo {n} earlier",
    moveLater: "Move photo {n} later",
    orderHint: "Drag the thumbnails — or use the arrows — to set the running order.",
  },
  result: {
    resultAlt: "Your stitched panorama, full width, blended from the photos you added",
    resultMeta: "{width} × {height} px, stitched from your photos",
    seamSingular: "1 seam blended",
    seamsPlural: "{pairs} seams blended",
    download: "Download panorama",
    exporting: "Preparing…",
    noWatermark: "No watermark, ever. The full-size file is yours, saved straight from your browser.",
    formatLabel: "Format",
    formatJpeg: "JPEG",
    formatPng: "PNG",
    qualityLabel: "JPEG quality",
    widthLabel: "Output width",
    widthFull: "Full size",
    widthPx: "{px} px wide",
    doneHeading: "Stitching complete",
  },
  warnings: {
    lowConfidence: "The overlap between some photos is small — check the seams before you rely on the result.",
    tilt: "Some photos were slightly tilted — the stitcher straightened them as well as it could.",
  },
  errors: {
    errorTitle: "Stitching stopped",
    errorGeneric: "These photos could not be stitched into one panorama.",
    errorHelp: "Three ways out:",
    errorRetryFewer: "Retry with fewer photos — 3 to 5 shots align most reliably.",
    errorReshootTips: "Reshoot with steadier overlap: about a third of each frame shared with the next, camera level, feet planted.",
    errorContact: "Tell us what happened — contact us",
    errorContactHref: "/contact/",
  },
  home: {
    bandAlt: "A wide coastal panorama stitched from three overlapping photos, shown as one continuous image",
    stripOneAlt: "First of the three sample strips: the left frame of the coastal scene",
    stripTwoAlt: "Second of the three sample strips, overlapping the first",
    bandCaption: "Stitched in the browser from three overlapping sample photos.",
    pairCaption: "Two of the sample strips and the blended seam where they overlap.",
    diagramCaption: "Three scroll captures joined top to bottom; the amber lines are the blended seams.",
    seamedCaption:
      "The finished strip with its two blended seams marked — each one feathered from a photo into the next.",
    bandCredit: "Photograph: Mikhail Nilov via Pexels",
    bandCreditHref:
      "https://www.pexels.com/photo/aerial-view-of-a-coastal-city-and-mountains-8323002/",
    printsAlt: "Photographic prints overlapping each other on a dark table",
    printsCaption: "Overlapping prints on a table: the shared edges are the overlap the stitcher reads.",
    printsCredit: "Photograph: Samer Daboul via Pexels",
    printsCreditHref: "https://www.pexels.com/photo/close-up-shot-of-printed-photos-1226721/",
    captureAlt: "A hand holding a phone displaying a long scrolling web page",
    captureCaption: "A long scroll capture: the tall kind of input this tool joins top to bottom.",
    captureCredit: "Photograph: Honye Sanges via Pexels",
    captureCreditHref:
      "https://www.pexels.com/photo/close-up-shot-of-a-person-taking-photo-using-a-smartphone-5273137/",
    galleryAlt: "A hand holding a phone showing a gallery of photos",
    galleryCaption: "The photos stay on your phone: the stitcher reads them in this tab and sends nothing anywhere.",
    galleryCredit: "Photograph: Plann via Pexels",
    galleryCreditHref: "https://www.pexels.com/photo/person-holding-smartphone-4549416/",
  },
  contact: {
    formTitle: "Send a message",
    emailLabel: "Your email",
    emailPlaceholder: "you@example.com",
    messageLabel: "Message",
    messagePlaceholder: "What happened, and which browser are you on?",
    send: "Send message",
    sending: "Sending…",
    sent: "Thanks — your message is with us. We reply to most mail within two working days.",
    failed: "That did not send. Please try again, or write to {email}.",
    rateLimited: "A few messages arrived just now — wait a minute and try again.",
  },
};

export function uiStringsFor(language: string): UiStrings {
  // The site publishes in English; the language tag selects the pack when a
  // second one is added.
  void language;
  return en;
}
