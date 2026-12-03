// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// ---------------------------------------------------------------------------
// Contact form (backend-contract.md, POST /api/_site/contact). Validated,
// rate-limited in Worker memory (5 per visitor IP per hour), stored in the
// site's D1 database under binding DB (stitchpano-preview / stitchpano-prod)
// in the platform contact contract's row shape (owner-accounts.md, "Contact
// form"): id "msg_" + 16 hex, path the page it was sent from, payload one
// JSON object with the form's fields — the shape the owner's Studio inbox
// reads. 0001's direct columns stay for the site's rate limiter.
// ---------------------------------------------------------------------------
const CONTACT_RATE_LIMIT = 5;
const CONTACT_RATE_WINDOW_MS = 3_600_000;
const textEncoder = new TextEncoder();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTACT_PATH_PATTERN = /^\/[\w./-]{0,200}$/;

function contactJson(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
      "x-content-type-options": "nosniff",
    },
  });
}


function sha256Hex(text) {
  return crypto.subtle.digest("SHA-256", textEncoder.encode(text)).then((digest) =>
    [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
}

// The contact table wherever this Worker runs against a D1 database the
// migrations have not reached yet (a fresh local stack): created on first
// write with the exact SQL of migrations/0001_contact_messages.sql,
// 0002_contact_ip_index.sql and 0004_contact_platform_shape.sql, which stay
// the canonical records applied to the remote databases.
let contactSchemaReady = null;
function ensureContactSchema(db) {
  if (!contactSchemaReady) {
    contactSchemaReady = db
      .batch([
        db.prepare(
          "CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, name TEXT, email TEXT NOT NULL, message TEXT NOT NULL, ip_hash TEXT NOT NULL, created_at TEXT NOT NULL)",
        ),
        db.prepare(
          "CREATE INDEX IF NOT EXISTS idx_contact_created_at ON shipsite_contact_messages (created_at)",
        ),
        db.prepare(
          "CREATE INDEX IF NOT EXISTS idx_contact_ip_time ON shipsite_contact_messages (ip_hash, created_at)",
        ),
      ])
      .then(async () => {
        // 0004_contact_platform_shape.sql on a table still in 0001's shape;
        // on one already migrated the ADD COLUMN answers a duplicate-column
        // error, which is the no-op we want.
        for (const column of ["path TEXT", "payload TEXT"]) {
          try {
            await db
              .prepare(`ALTER TABLE shipsite_contact_messages ADD COLUMN ${column}`)
              .run();
          } catch (error) {
            if (!/duplicate column/i.test(String(error?.message ?? error))) throw error;
          }
        }
      })
      .catch((error) => {
        contactSchemaReady = null;
        throw error;
      });
  }
  return contactSchemaReady;
}

function refererPath(request) {
  try {
    const pathname = new URL(request.headers.get("referer") ?? "").pathname;
    return pathname || null;
  } catch {
    return null;
  }
}

async function handleContact(request, env) {
  if (request.method !== "POST") return contactJson({ error: "method_not_allowed" }, 405);
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 150_000) return contactJson({ error: "payload_too_large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return contactJson({ error: "invalid_input" }, 400);
  }
  if (!body || typeof body !== "object") return contactJson({ error: "invalid_input" }, 400);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 200) : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!EMAIL_PATTERN.test(email) || email.length > 320 || !message || message.length > 100_000) {
    return contactJson({ error: "invalid_input" }, 400);
  }
  if (!env.DB) return contactJson({ error: "store_unavailable" }, 503);
  try {
    // A D1 the migration has not reached yet (a fresh local stack) gets the
    // table here; a migrated database answers with a no-op.
    await ensureContactSchema(env.DB);
  } catch (error) {
    console.error(`contact-schema-failed: ${error?.message ?? error}`);
    return contactJson({ error: "store_unavailable" }, 503);
  }
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const ipHash = await sha256Hex(ip);
  // Rate limit by durable count, not Worker memory: isolates come and go, so
  // the sixth rapid post can land on a fresh isolate and a memory counter
  // misses it. Five stored messages from one IP within the hour → 429.
  const since = new Date(Date.now() - CONTACT_RATE_WINDOW_MS).toISOString();
  const counted = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE ip_hash = ?1 AND created_at > ?2",
  )
    .bind(ipHash, since)
    .first();
  if ((counted?.n ?? 0) >= CONTACT_RATE_LIMIT) return contactJson({ error: "rate_limited" }, 429);
  // The owner's inbox reads this table in the platform contact contract's
  // shape (owner-accounts.md, "Contact form"): id "msg_" + 16 hex, path the
  // page the message was sent from, payload one JSON object with the form's
  // fields (name, email, message and any other field the form has).
  const id = `msg_${Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
  const sentFrom =
    typeof body.path === "string" && CONTACT_PATH_PATTERN.test(body.path)
      ? body.path
      : refererPath(request) ?? "/contact/";
  const payload = { name: name || null, email, message };
  for (const [key, value] of Object.entries(body)) {
    if (key === "name" || key === "email" || key === "message" || key === "path") continue;
    if (typeof value === "string") payload[key] = value.trim().slice(0, 2000);
  }
  try {
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, name, email, message, ip_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    )
      .bind(
        id,
        sentFrom,
        JSON.stringify(payload),
        name || null,
        email,
        message,
        ipHash,
        new Date().toISOString(),
      )
      .run();
  } catch (error) {
    console.error(`contact-store-failed: ${error?.message ?? error}`);
    return contactJson({ error: "store_unavailable" }, 503);
  }
  return contactJson({ ok: true });
}

// The site's measurement store (owner-accounts.md "Events"): one POST per
// reported event (page_view, task_start, task_complete, export) from the
// page's own helper (lib/events.ts). Nothing about the visitor is kept — no
// identifier, nothing they typed or uploaded (prd.md: anonymous aggregate
// counting): only the event name, the page it happened on and a few short
// props, for the owner's funnel and revenue view in Studio.
const EVENTS_RATE_LIMIT = 120;
const EVENTS_RATE_WINDOW_MS = 3_600_000;
const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
const EVENT_PATH_PATTERN = /^\/[\w./-]{0,200}$/;
const eventRateCounts = new Map();

function eventsJson(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "strict-transport-security": "max-age=31536000; includeSubDomains; preload",
      "x-content-type-options": "nosniff",
    },
  });
}

// The events table wherever this Worker runs against a D1 database the
// migrations have not reached yet (a fresh local stack): created on first
// write with the exact SQL of migrations/0003_shipsite_events.sql, which
// stays the canonical record applied to the remote databases.
let eventsSchemaReady = null;
function ensureEventsSchema(db) {
  if (!eventsSchemaReady) {
    eventsSchemaReady = db
      .batch([
        db.prepare(
          "CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, props TEXT NOT NULL, occurred_at TEXT NOT NULL)",
        ),
        db.prepare(
          "CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at)",
        ),
      ])
      .catch((error) => {
        eventsSchemaReady = null;
        throw error;
      });
  }
  return eventsSchemaReady;
}

async function handleEvents(request, env) {
  if (request.method !== "POST") return eventsJson({ error: "method_not_allowed" }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return eventsJson({ error: "invalid_input" }, 400);
  }
  if (!body || typeof body !== "object") return eventsJson({ error: "invalid_input" }, 400);
  const name = typeof body.name === "string" ? body.name : "";
  const path = typeof body.path === "string" ? body.path : "";
  const props = body.props;
  if (!EVENT_NAME_PATTERN.test(name)) return eventsJson({ error: "invalid_input" }, 400);
  if (!EVENT_PATH_PATTERN.test(path)) return eventsJson({ error: "invalid_input" }, 400);
  if (!props || typeof props !== "object" || Array.isArray(props)) return eventsJson({ error: "invalid_input" }, 400);
  const entries = Object.entries(props);
  if (entries.length > 8) return eventsJson({ error: "invalid_input" }, 400);
  const cleanProps = {};
  for (const [key, value] of entries) {
    if (key.length > 40) return eventsJson({ error: "invalid_input" }, 400);
    if (typeof value === "string") {
      if (value.length > 512) return eventsJson({ error: "invalid_input" }, 400);
      cleanProps[key] = value;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      cleanProps[key] = value;
    } else if (typeof value === "boolean") {
      cleanProps[key] = value;
    } else {
      return eventsJson({ error: "invalid_input" }, 400);
    }
  }
  if (!env.DB) return eventsJson({ error: "store_unavailable" }, 503);
  // Rate limit per visitor: QA's visit header when present, else the
  // connecting IP. Counted in Worker memory — an isolate reset only lets an
  // extra event row through, it never blocks a visitor or loses a stored one.
  const visitor =
    request.headers.get("x-shipsite-qa-visit") ?? request.headers.get("cf-connecting-ip") ?? "unknown";
  const now = Date.now();
  let counter = eventRateCounts.get(visitor);
  if (!counter || now - counter.start >= EVENTS_RATE_WINDOW_MS) {
    counter = { start: now, count: 0 };
    eventRateCounts.set(visitor, counter);
    for (const [key, value] of eventRateCounts) {
      if (now - value.start >= EVENTS_RATE_WINDOW_MS) eventRateCounts.delete(key);
    }
  }
  counter.count += 1;
  if (counter.count > EVENTS_RATE_LIMIT) return eventsJson({ error: "rate_limited" }, 429);
  const id =
    "evt_" +
    [...crypto.getRandomValues(new Uint8Array(8))]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  try {
    // A D1 the migration has not reached yet (a fresh local stack) gets the
    // table here; a migrated database answers with a no-op.
    await ensureEventsSchema(env.DB);
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?1, ?2, ?3, ?4, ?5)",
    )
      .bind(id, name, path, JSON.stringify(cleanProps), new Date().toISOString())
      .run();
    // The table keeps 90 days; sweep older rows opportunistically so the
    // store never grows past that without a separate cron.
    const cutoff = new Date(now - 90 * 24 * 3_600_000).toISOString();
    await env.DB.prepare("DELETE FROM shipsite_events WHERE occurred_at < ?1")
      .bind(cutoff)
      .run();
  } catch (error) {
    console.error(`events-store-failed: ${error?.message ?? error}`);
    return eventsJson({ error: "store_unavailable" }, 503);
  }
  return eventsJson({ ok: true });
}

// A production Worker whose site URL is another host (the workers.dev address
// before a domain connects) moves visitors and crawlers to it once and for
// all, path and query kept. The preview never redirects.
function productionHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !env.NEXT_PUBLIC_SITE_URL) return null;
  let url;
  let target;
  try {
    url = new URL(request.url);
    target = new URL(env.NEXT_PUBLIC_SITE_URL);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const targetHost = target.hostname.toLowerCase();
  if (!host.endsWith(".workers.dev") || host === targetHost) return null;
  url.protocol = target.protocol;
  url.hostname = target.hostname;
  url.port = target.port;
  return new Response(null, { status: 301, headers: { Location: url.toString(), "Cache-Control": "public, max-age=3600" } });
}

export default {
  async fetch(request, env) {
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    const noindexHeaders = preview ? { "X-Robots-Tag": "noindex, nofollow" } : {};
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600", ...noindexHeaders } });
    const hostRedirect = productionHostRedirect(request, env);
    if (hostRedirect) return hostRedirect;
    if (new URL(request.url).pathname === "/api/_site/contact") {
      return handleContact(request, env);
    }
    if (new URL(request.url).pathname === "/api/_site/events") {
      return handleEvents(request, env);
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (preview) headers.set("X-Robots-Tag", "noindex, nofollow");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};
