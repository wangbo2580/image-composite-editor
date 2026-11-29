"use client";

import { useEffect } from "react";
import { siteConfig } from "@/lib/site-config";
import { reportEvent } from "@/lib/events";

/**
 * The site's analytics tags, loaded from the owner's settings
 * (lib/site-config.json analyticsTags — Shipsite keeps that object current,
 * so an id change needs no code). Each vendor loads only when its key is
 * present, and only on the production build: a preview never loads a tag.
 * The same effect reports page_view once per page view, on preview and
 * production alike. It renders nothing.
 */
export default function AnalyticsTags() {
  useEffect(() => {
    reportPageView();

    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;

    // Google Analytics 4 (analyticsTags.ga4).
    const ga4 = typeof tags.ga4 === "string" ? tags.ga4.trim() : "";
    if (ga4) {
      window.dataLayer = window.dataLayer || [];
      // The vendor's documented bootstrap form: the Arguments object itself
      // goes on the queue, so gtag.js reads commands the way it expects.
      window.gtag = function () {
        (window.dataLayer as unknown[]).push(arguments);
      } as unknown as typeof window.gtag;
      const gtag = window.gtag as (...args: unknown[]) => void;
      gtag("js", new Date());
      gtag("config", ga4);
      const script = document.createElement("script");
      script.src = `https://www.googletagmanager.com/gtag/js?id=${ga4}`;
      script.async = true;
      document.head.appendChild(script);
    }

    // Microsoft Clarity (analyticsTags.clarity).
    const clarityId = typeof tags.clarity === "string" ? tags.clarity.trim() : "";
    if (clarityId) {
      // The vendor's documented bootstrap form: the Arguments object itself
      // goes on the queue.
      if (!window.clarity) {
        window.clarity = function () {
          const queue = window.clarity;
          if (queue) {
            queue.q = queue.q || [];
            queue.q.push(arguments);
          }
        } as unknown as typeof window.clarity;
      }
      const script = document.createElement("script");
      script.src = `https://www.clarity.ms/tag/${clarityId}`;
      script.async = true;
      document.head.appendChild(script);
    }

    // Cloudflare Web Analytics (analyticsTags.cloudflare).
    const cloudflareToken = typeof tags.cloudflare === "string" ? tags.cloudflare.trim() : "";
    if (cloudflareToken) {
      const script = document.createElement("script");
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      script.defer = true;
      script.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflareToken }));
      document.head.appendChild(script);
    }

    // Plausible (analyticsTags.plausible — the script src and the site's own
    // domain both come from the config, never written here).
    const plausible = tags.plausible;
    if (
      plausible &&
      typeof plausible.src === "string" &&
      plausible.src.trim() !== "" &&
      typeof plausible.domain === "string" &&
      plausible.domain.trim() !== ""
    ) {
      const script = document.createElement("script");
      script.src = plausible.src;
      script.defer = true;
      script.setAttribute("data-domain", plausible.domain);
      document.head.appendChild(script);
    }
  }, []);

  return null;
}

/**
 * page_view on every page view: {entrance: true} on the first view of a
 * browser tab (a sessionStorage flag) or when the referrer is another host.
 * No identifier, nothing written beyond the tab (prd.md: aggregate counting).
 */
function reportPageView() {
  const SESSION_KEY = "shipsite-page-viewed";
  let entrance: boolean;
  try {
    let referrerHost = "";
    if (document.referrer) {
      try {
        referrerHost = new URL(document.referrer).host;
      } catch {
        referrerHost = "";
      }
    }
    const crossHost = referrerHost !== "" && referrerHost !== window.location.host;
    entrance = crossHost || sessionStorage.getItem(SESSION_KEY) !== "1";
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    entrance = true; // storage refused: count the view as an entrance
  }
  reportEvent("page_view", entrance ? { entrance: true } : {});
}
