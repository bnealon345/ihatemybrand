// Free link-in-bio pages at ihatemybrand.com/links.
//
// Anyone can build one at /links and claim an address like /links/yourname. No accounts: the
// first publish hands back a private edit key (shown once, kept in their browser and in their
// private edit link). Only a hash of the key is stored.
//
// Routes
//   GET  /links, /links/               the builder (public/links/index.html)
//   GET  /links/render.js              the shared renderer (static)
//   GET  /links/<handle>               a live page
//   GET  /links/<handle>/go/<linkId>   counts the click, then sends them to the link
//   POST /links/api/check    { handle }                         -> { ok, available, reason }
//   POST /links/api/publish  { handle, key?, page, email? }     -> { ok, handle, url, key? , stats }
//   POST /links/api/load     { handle, key }                    -> { ok, page, stats }
//   POST /links/api/delete   { handle, key }                    -> { ok }
//
// Taking a page down (abuse reports): in the Cloudflare dashboard, D1 > ihmb-teardown > Console:
//   UPDATE link_pages SET disabled = 1 WHERE handle = 'the-handle';
// It then shows "This page isn't available" and its owner can't republish it.

import { checkHandle, cleanPage, cleanUrl, withUtm, pageCss, pageBody, fontHref, esc } from "../public/links/render.js";

const CREATES_PER_IP_PER_DAY = 5;
const SAVES_PER_IP_PER_DAY = 300;
const MAX_BODY = 400_000;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS link_pages (
    handle TEXT PRIMARY KEY,
    key_hash TEXT NOT NULL,
    data TEXT NOT NULL,
    email TEXT,
    country TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    disabled INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS link_clicks (handle TEXT NOT NULL, link_id TEXT NOT NULL, clicks INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (handle, link_id))`,
];
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map((s) => db.prepare(s)));
  schemaReady = true;
}

class LinksError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readJson(request) {
  if (!(request.headers.get("content-type") || "").includes("application/json")) throw new LinksError("bad_request", "Send JSON.", 415);
  const raw = await request.text();
  if (raw.length > MAX_BODY) throw new LinksError("too_big", "That page is too big. Try a smaller photo.", 413);
  try { return JSON.parse(raw); } catch { throw new LinksError("bad_request", "Send JSON.", 400); }
}

async function rateLimit(env, bucket, ip, limit, message) {
  if (!env.TEARDOWN_KV || !ip) return;
  const key = `rl:links:${bucket}:${ip}:${new Date().toISOString().slice(0, 10)}`;
  const used = parseInt((await env.TEARDOWN_KV.get(key)) || "0", 10);
  if (used >= limit) throw new LinksError("rate_limited", message, 429);
  await env.TEARDOWN_KV.put(key, String(used + 1), { expirationTtl: 86400 });
}

function needDb(env) {
  if (!env.DB) throw new LinksError("not_configured", "Link pages aren't switched on yet. Check back soon.", 503);
  return env.DB;
}

async function getRow(db, handle) {
  await ensureSchema(db);
  return db.prepare(`SELECT * FROM link_pages WHERE handle = ?`).bind(handle).first();
}

async function stats(db, handle, row) {
  const { results } = await db.prepare(`SELECT link_id, clicks FROM link_clicks WHERE handle = ?`).bind(handle).all();
  return { views: row?.views || 0, clicks: Object.fromEntries((results || []).map((r) => [r.link_id, r.clicks])) };
}

async function authorize(db, handle, key) {
  const row = await getRow(db, handle);
  if (!row) throw new LinksError("not_found", "There's no page at that address.", 404);
  if (!sameText(await sha256(String(key || "")), row.key_hash)) throw new LinksError("bad_key", "That edit link doesn't match this page.", 403);
  if (row.disabled) throw new LinksError("disabled", "This page was taken down. Email hello@ihatemybrand.com if you think that's a mistake.", 403);
  return row;
}

function cleanEmail(raw) {
  const e = String(raw || "").trim().slice(0, 200);
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(e) ? e.toLowerCase() : null;
}

// ---------- API ----------

async function apiCheck(request, env) {
  const body = await readJson(request);
  const h = checkHandle(body?.handle);
  if (!h.ok) return json({ ok: true, available: false, handle: h.handle, reason: h.reason });
  const row = await getRow(needDb(env), h.handle);
  return json({ ok: true, available: !row, handle: h.handle, reason: row ? "Taken. Try another." : "" });
}

async function apiPublish(request, env) {
  const db = needDb(env);
  const body = await readJson(request);
  const h = checkHandle(body?.handle);
  if (!h.ok) throw new LinksError("bad_handle", h.reason);
  const page = cleanPage(body?.page);
  if (!page.name && !page.links.some((l) => l.title)) throw new LinksError("empty", "Add a name or at least one link first.");
  const ip = request.headers.get("cf-connecting-ip");
  const now = new Date().toISOString();
  const email = cleanEmail(body?.email);

  if (body?.key) {
    await authorize(db, h.handle, body.key);
    await rateLimit(env, "save", ip, SAVES_PER_IP_PER_DAY, "That's a lot of saves for one day. Try again tomorrow.");
    await db.prepare(`UPDATE link_pages SET data = ?, updated_at = ?, email = COALESCE(?, email) WHERE handle = ?`)
      .bind(JSON.stringify(page), now, email, h.handle).run();
    const row = await getRow(db, h.handle);
    return json({ ok: true, handle: h.handle, url: `/links/${h.handle}`, page, stats: await stats(db, h.handle, row) });
  }

  await ensureSchema(db);
  if (await getRow(db, h.handle)) throw new LinksError("taken", "Someone already has that address. Try another.", 409);
  await rateLimit(env, "create", ip, CREATES_PER_IP_PER_DAY, "That's enough new pages for one day. Come back tomorrow.");
  const key = newKey();
  const country = request.cf?.country || request.headers.get("cf-ipcountry") || null;
  try {
    await db.prepare(`INSERT INTO link_pages (handle, key_hash, data, email, country, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(h.handle, await sha256(key), JSON.stringify(page), email, country, now, now).run();
  } catch {
    throw new LinksError("taken", "Someone just grabbed that address. Try another.", 409);
  }
  return json({ ok: true, handle: h.handle, url: `/links/${h.handle}`, key, page, stats: { views: 0, clicks: {} } });
}

async function apiLoad(request, env) {
  const db = needDb(env);
  const body = await readJson(request);
  const h = checkHandle(body?.handle);
  if (!h.ok) throw new LinksError("bad_handle", h.reason);
  const row = await authorize(db, h.handle, body?.key);
  return json({ ok: true, handle: h.handle, page: JSON.parse(row.data), email: row.email || "", stats: await stats(db, h.handle, row) });
}

async function apiDelete(request, env) {
  const db = needDb(env);
  const body = await readJson(request);
  const h = checkHandle(body?.handle);
  if (!h.ok) throw new LinksError("bad_handle", h.reason);
  await authorize(db, h.handle, body?.key);
  await db.batch([
    db.prepare(`DELETE FROM link_pages WHERE handle = ?`).bind(h.handle),
    db.prepare(`DELETE FROM link_clicks WHERE handle = ?`).bind(h.handle),
  ]);
  return json({ ok: true });
}

// ---------- public pages ----------

const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "public, max-age=60",
  // User content: no scripts at all, ever.
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};

function notFound(message) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not here | I Hate My Brand</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1a33;color:#f4f6f8;font:17px/1.5 Archivo,system-ui,sans-serif;text-align:center;padding:24px}a{color:#0b1a33;background:#dff04a;padding:14px 22px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;margin-top:18px}h1{font-size:34px;margin:0 0 8px}</style></head>
<body><div><h1>${esc(message)}</h1><p>Want one of your own? It's free.</p><a href="/links/">Make a free link page</a></div></body></html>`,
  { status: 404, headers: { ...PAGE_HEADERS, "cache-control": "no-store" } });
}

async function servePage(env, ctx, handle) {
  if (!env.DB) return notFound("Link pages aren't switched on yet.");
  const row = await getRow(env.DB, handle);
  if (!row) return notFound("There's no page here yet.");
  if (row.disabled) return notFound("This page isn't available.");
  const p = cleanPage(JSON.parse(row.data));
  const title = p.name || handle;
  const body = pageBody(p, {
    handle,
    href: (l) => `/links/${handle}/go/${l.id}`,
    badgeHref: `/links/?ref=${encodeURIComponent(handle)}`,
  });
  const desc = p.bio || `${title}'s links`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="profile">
<meta name="theme-color" content="${p.theme.bg}"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="${fontHref(p.theme.font)}">
<style>html,body{margin:0;height:100%}body{background:${p.theme.bg}}a:focus-visible{outline:3px solid currentColor;outline-offset:3px}
${pageCss(p.theme)}</style></head><body>${body}</body></html>`;
  const count = env.DB.prepare(`UPDATE link_pages SET views = views + 1 WHERE handle = ?`).bind(handle).run().catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(count); else await count;
  return new Response(html, { headers: PAGE_HEADERS });
}

async function serveGo(env, ctx, handle, linkId) {
  if (!env.DB) return notFound("Link pages aren't switched on yet.");
  const row = await getRow(env.DB, handle);
  if (!row || row.disabled) return notFound("There's no page here.");
  const p = cleanPage(JSON.parse(row.data));
  const link = p.links.find((l) => l.id === linkId && l.on);
  const target = link && cleanUrl(link.url);
  if (!target) return Response.redirect(new URL(`/links/${handle}`, "https://ihatemybrand.com").toString(), 302);
  const count = env.DB.prepare(`INSERT INTO link_clicks (handle, link_id, clicks) VALUES (?, ?, 1) ON CONFLICT (handle, link_id) DO UPDATE SET clicks = clicks + 1`)
    .bind(handle, linkId).run().catch(() => {});
  if (ctx?.waitUntil) ctx.waitUntil(count); else await count;
  return new Response(null, { status: 302, headers: { location: withUtm(target, p.utm), "cache-control": "no-store", "referrer-policy": "no-referrer-when-downgrade" } });
}

// ---------- router ----------

const API = { "/links/api/check": apiCheck, "/links/api/publish": apiPublish, "/links/api/load": apiLoad, "/links/api/delete": apiDelete };

export async function handleLinks(request, env, ctx, pathname) {
  const api = API[pathname];
  if (api) {
    if (request.method !== "POST") return json({ ok: false, error: { code: "method_not_allowed", message: "POST only." } }, 405);
    try {
      return await api(request, env, ctx);
    } catch (err) {
      if (err instanceof LinksError) return json({ ok: false, error: { code: err.code, message: err.message } }, err.status);
      console.error("Links error", err?.stack || err);
      return json({ ok: false, error: { code: "server_error", message: "Something broke on our end. Try again in a minute." } }, 500);
    }
  }
  if (pathname === "/links") return Response.redirect(new URL("/links/", request.url).toString(), 301);
  if (pathname === "/links/" || pathname === "/links/index.html" || pathname === "/links/render.js") return env.ASSETS.fetch(request);

  const m = pathname.match(/^\/links\/([^/]+)(?:\/go\/([a-z0-9]{4,12}))?\/?$/);
  if (!m || request.method !== "GET") return notFound("There's no page here.");
  const h = checkHandle(decodeURIComponent(m[1]));
  if (!h.ok) return notFound("There's no page here.");
  if (h.handle !== m[1]) return Response.redirect(new URL(`/links/${h.handle}${m[2] ? `/go/${m[2]}` : ""}`, request.url).toString(), 301);
  try {
    return m[2] ? await serveGo(env, ctx, h.handle, m[2]) : await servePage(env, ctx, h.handle);
  } catch (err) {
    console.error("Link page error", err?.stack || err);
    return new Response("Something broke loading this page.", { status: 500 });
  }
}
