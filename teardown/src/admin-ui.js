// Shared pieces of the back office: the look, the tabs, and small helpers.
// Used by admin.js (leads, auditor prompt, settings) and admin-orders.js (orders, conversations).

export const PRIVATE_HEADERS = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" };

export function text(body, status, extra = {}) {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", ...PRIVATE_HEADERS, ...extra } });
}
export function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...PRIVATE_HEADERS } });
}
export function page(html) {
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...PRIVATE_HEADERS } });
}

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const cap = (name) => String(name || "").replace(/^./, (c) => c.toUpperCase());
export const clip = (value, max) => {
  const s = String(value || "").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
};

export function safeLink(url, label) {
  if (!/^https?:\/\//i.test(String(url || ""))) return esc(label ?? url);
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer nofollow">${esc(label ?? url)}</a>`;
}

// Ned and Brian work on Eastern time, so that is what the back office shows.
const ZONE = "America/New_York";

/** "Dec 10, 12:03 PM" in Eastern time. The year is added when it isn't this year. */
export function when(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return String(iso || "");
  const year = (date) => new Intl.DateTimeFormat("en-US", { timeZone: ZONE, year: "numeric" }).format(date);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
    ...(year(d) === year(now) ? {} : { year: "numeric" }),
  }).format(d);
}

/** "just now", "4 min ago", "3 hr ago", then the date. */
export function ago(iso, now = new Date()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const mins = Math.round((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} hr ago`;
  return when(iso, now);
}

export const CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b1a33; color: #f4f5f7; font: 15px/1.45 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; }
  main { max-width: 1320px; margin: 0 auto; padding: 24px 16px 80px; }
  h1 { font-size: 26px; margin: 0; }
  h2 { font-size: 13px; letter-spacing: .1em; text-transform: uppercase; color: #b4c3de; margin: 0 0 10px; }
  a { color: #e4ec66; }
  .muted { color: #b4c3de; font-size: 13px; }
  .top { display: flex; flex-wrap: wrap; gap: 12px 24px; align-items: center; justify-content: space-between; margin-bottom: 22px; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 18px; }
  .stat { border: 1px solid #27385b; border-radius: 14px; padding: 14px 16px; }
  .stat b { display: block; font-size: 30px; line-height: 1.1; }
  .panel { border: 1px solid #27385b; border-radius: 14px; padding: 16px; margin-bottom: 18px; display: flex; flex-wrap: wrap; gap: 14px 32px; align-items: center; }
  .panel.paused { border-color: #e4ec66; }
  .panel label { display: flex; align-items: center; gap: 8px; }
  .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  .tab { text-decoration: none; color: #f4f5f7; border: 1px solid #27385b; border-radius: 999px; padding: 7px 14px; }
  .tab span { color: #b4c3de; margin-left: 4px; }
  .tab.on { background: #e4ec66; color: #0b1a33; border-color: #e4ec66; font-weight: 600; }
  .tab.on span { color: #0b1a33; }
  .tools { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; margin-bottom: 14px; }
  input[type="search"], input[type="number"], select, textarea {
    font: inherit; color: #f4f5f7; background: #0f2140; border: 1px solid #3a4c72; border-radius: 8px; padding: 8px 10px;
  }
  input[type="search"] { width: min(320px, 100%); }
  input[type="number"] { width: 76px; }
  input[type="checkbox"] { width: 18px; height: 18px; accent-color: #e4ec66; }
  select, textarea { width: 100%; }
  textarea { resize: vertical; min-height: 44px; }
  :focus-visible { outline: 3px solid #e4ec66; outline-offset: 2px; }
  .btn { display: inline-block; background: #e4ec66; color: #0b1a33; text-decoration: none; font: inherit; font-weight: 600; padding: 10px 18px; border: 0; border-radius: 999px; cursor: pointer; }
  .btn.small { padding: 7px 14px; font-size: 14px; }
  .btn.ghost { background: transparent; color: #f4f5f7; border: 1px solid #5b6c8f; }
  .link { background: none; border: 0; padding: 6px 0; font: inherit; color: #b4c3de; text-decoration: underline; cursor: pointer; }
  .link.danger:hover { color: #ff9d8a; }
  .wrap { overflow-x: auto; border: 1px solid #27385b; border-radius: 14px; }
  table { border-collapse: collapse; width: 100%; min-width: 1100px; }
  th, td { text-align: left; vertical-align: top; padding: 12px; border-bottom: 1px solid #27385b; }
  tr:last-child td { border-bottom: 0; }
  th { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #b4c3de; }
  .nowrap { white-space: nowrap; }
  .wide { min-width: 260px; }
  .work { width: 230px; }
  .work > * + * { margin-top: 8px; }
  .actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .tag { font-size: 11px; letter-spacing: .06em; text-transform: uppercase; background: #e4ec66; color: #0b1a33; border-radius: 999px; padding: 2px 8px; font-weight: 600; }
  summary { cursor: pointer; font-weight: 600; }
  details p { margin: 8px 0 0; }
  td div + div { margin-top: 4px; }
  #toast { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); background: #f4f5f7; color: #0b1a33; font-weight: 600; padding: 10px 18px; border-radius: 999px; }
  #toast.bad { background: #ffb4a6; }
  #toast[hidden] { display: none; }
  .nav { display: flex; gap: 8px; margin-bottom: 20px; border-bottom: 1px solid #27385b; }
  .nav a { text-decoration: none; color: #b4c3de; padding: 10px 14px; border-bottom: 3px solid transparent; margin-bottom: -1px; font-weight: 600; }
  .nav a.on { color: #f4f5f7; border-bottom-color: #e4ec66; }
  .cols { display: grid; grid-template-columns: minmax(0, 3fr) minmax(280px, 2fr); gap: 20px; align-items: start; }
  @media (max-width: 900px) { .cols { grid-template-columns: minmax(0, 1fr); } }
  .card { border: 1px solid #27385b; border-radius: 14px; padding: 16px; margin-bottom: 18px; }
  .card p { margin: 0 0 12px; }
  #prompt { min-height: 520px; font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
  input[type="text"] { font: inherit; color: #f4f5f7; background: #0f2140; border: 1px solid #3a4c72; border-radius: 8px; padding: 8px 10px; width: 100%; }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 12px; }
  .versions { list-style: none; margin: 0; padding: 0; }
  .versions li { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; justify-content: space-between; padding: 10px 0; border-top: 1px solid #27385b; }
  .versions li:first-child { border-top: 0; }
  .score { display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: .04em; border-radius: 999px; padding: 3px 10px; margin-bottom: 6px; border: 1px solid #5b6c8f; color: #f4f5f7; }
  .score.hot { background: #e4ec66; color: #0b1a33; border-color: #e4ec66; }
  .score.warm { border-color: #e4ec66; color: #e4ec66; }
  .follow { display: block; }
  input[type="date"] { font: inherit; color: #f4f5f7; background: #0f2140; border: 1px solid #3a4c72; border-radius: 8px; padding: 6px 8px; margin-top: 4px; width: 100%; color-scheme: dark; }
  .funnel { display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; margin-bottom: 18px; }
  .funnel div { border: 1px solid #27385b; border-radius: 10px; padding: 8px 12px; }
  .funnel b { font-size: 18px; margin-right: 6px; }
  .funnel i { font-style: normal; color: #b4c3de; font-size: 13px; }
  .funnel span { color: #5b6c8f; }
  .bignum { font-size: 44px; font-weight: 800; line-height: 1; }
  .meter { display: flex; gap: 14px; flex-wrap: wrap; margin: 10px 0 14px; }
  .meter div { flex: 1 1 120px; border: 1px solid #27385b; border-radius: 10px; padding: 10px 12px; }
  .meter b { display: block; font-size: 26px; line-height: 1.1; }
  .parts { list-style: none; margin: 10px 0 0; padding: 0; }
  .parts li { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; border-top: 1px solid #27385b; font-size: 14px; }
  #draftbody { min-height: 260px; }
  .trail { list-style: none; margin: 0; padding: 0; }
  .trail li { padding: 9px 0; border-top: 1px solid #27385b; }
  .trail li:first-child { border-top: 0; }
  .trail time { display: block; }
  .addnote { display: flex; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
  .addnote input { flex: 1 1 200px; width: auto; }
  .thumb { display: block; width: 120px; height: auto; margin-top: 8px; border-radius: 6px; border: 1px solid #27385b; }
  .headline { display: block; color: #f4f5f7; font-weight: 600; text-decoration: none; margin-bottom: 4px; }
  .headline:hover { text-decoration: underline; }
  .lead h2 { margin-top: 26px; }
  .lead p { margin: 0 0 12px; font-size: 16px; line-height: 1.55; }
  .big { font-size: 26px !important; line-height: 1.2 !important; font-weight: 700; margin: 18px 0 0 !important; }
  .shotbox { margin: 0; }
  .shotbox img { display: block; width: 100%; height: auto; border-radius: 10px; border: 1px solid #27385b; }
  .shotbox figcaption { margin-top: 6px; }
  .q { background: #132849; border-radius: 10px; padding: 12px 14px; margin-bottom: 10px; }
  .q i { display: block; font-size: 17px; }
  .q span { display: block; margin-top: 4px; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #b4c3de; }
  .fixsteps { margin: 0; padding-left: 22px; }
  .fixsteps li { margin-bottom: 10px; font-size: 16px; line-height: 1.5; }
  .rw { margin-top: 14px; padding-top: 14px; border-top: 1px solid #27385b; }
  .rw div { display: grid; grid-template-columns: 48px 1fr; gap: 10px; margin-bottom: 8px; align-items: baseline; }
  .rw span { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #b4c3de; }
  .rw s { color: #b4c3de; }
  .rw b { color: #e4ec66; font-size: 18px; }
  #result { white-space: pre-wrap; }
  #result b { display: block; margin-top: 10px; color: #b4c3de; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; }
  #result h3 { margin: 0; font-size: 19px; }

  /* --- added with orders and conversations --- */
  [hidden] { display: none !important; }
  .nav { flex-wrap: wrap; }
  .nav a b { display: inline-block; min-width: 22px; text-align: center; margin-left: 6px; padding: 1px 7px; border-radius: 999px; background: #e4ec66; color: #0b1a33; font-size: 12px; }
  .needs { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin-bottom: 26px; }
  .need { display: block; text-decoration: none; color: #f4f5f7; border: 1px solid #27385b; border-radius: 14px; padding: 14px 16px; }
  .need b { display: block; font-size: 30px; line-height: 1.1; }
  .need span { display: block; color: #b4c3de; font-size: 14px; margin-top: 2px; }
  .need.hot { border-color: #e4ec66; background: #132849; }
  .need.hot b { color: #e4ec66; }
  .need:hover { border-color: #e4ec66; }
  .sectionhead { font-size: 20px; margin: 0 0 4px; color: #f4f5f7; letter-spacing: 0; text-transform: none; }
  .sectionsub { margin: 0 0 14px; }
  .help { color: #b4c3de; font-size: 14px; margin: 6px 0 0; }
  .settings .card h2 { font-size: 18px; letter-spacing: 0; text-transform: none; color: #f4f5f7; margin-bottom: 4px; }
  .settings .card label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 14px 0 4px; font-weight: 600; }
  .pill { display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: .04em; border-radius: 999px; padding: 3px 10px; border: 1px solid #5b6c8f; color: #f4f5f7; white-space: nowrap; }
  .pill.new, .pill.live { background: #e4ec66; color: #0b1a33; border-color: #e4ec66; }
  .pill.invoiced { border-color: #e4ec66; color: #e4ec66; }
  .pill.paid, .pill.in_progress, .pill.draft_sent { background: #2b6cf0; border-color: #2b6cf0; color: #fff; }
  .pill.delivered { background: #1f8a4c; border-color: #1f8a4c; color: #fff; }
  .pill.cancelled { color: #b4c3de; }
  .rowlink { color: #f4f5f7; font-weight: 600; text-decoration: none; }
  .rowlink:hover { text-decoration: underline; }
  .money { font-size: 18px; font-weight: 700; }
  .orders table { min-width: 900px; }
  .qa { margin: 0; }
  .qa dt { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #b4c3de; margin-top: 18px; }
  .qa dt:first-child { margin-top: 0; }
  .qa dd { margin: 4px 0 0; font-size: 16px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
  .next { border: 2px solid #e4ec66; border-radius: 14px; padding: 14px 16px; margin-bottom: 18px; background: #132849; font-size: 16px; }
  .next b { display: block; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #e4ec66; margin-bottom: 4px; }
  .filelist { list-style: none; margin: 0; padding: 0; }
  .filelist li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid #27385b; }
  .filelist li:first-child { border-top: 0; }
  .convos { display: grid; gap: 12px; }
  .convo { display: block; text-decoration: none; color: #f4f5f7; border: 1px solid #27385b; border-radius: 14px; padding: 14px 16px; }
  .convo:hover { border-color: #e4ec66; }
  .convo.live { border-color: #e4ec66; background: #132849; }
  .convo-top { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; justify-content: space-between; }
  .convo-who { font-weight: 700; font-size: 16px; }
  .convo-who .pill { margin-left: 8px; }
  .convo-q { font-size: 18px; margin: 8px 0 4px; }
  .convo-last { color: #b4c3de; font-size: 14px; }
  .thread { display: flex; flex-direction: column; gap: 14px; }
  .msg { max-width: 82%; }
  .msg span { display: block; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #b4c3de; margin-bottom: 4px; }
  .msg p { margin: 0; padding: 12px 16px; border-radius: 16px; font-size: 16px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
  .msg.user { align-self: flex-start; }
  .msg.user p { background: #f4f5f7; color: #0b1a33; border-bottom-left-radius: 4px; }
  .msg.assistant { align-self: flex-end; }
  .msg.assistant span { text-align: right; }
  .msg.assistant p { background: #1b3460; border: 1px solid #3a4c72; border-bottom-right-radius: 4px; }
  .msg.error { align-self: center; }
  .msg.error p { background: transparent; color: #ffb4a6; font-size: 14px; padding: 0; }
`;

/** The tabs across the top of every back-office page. counts = { newOrders, liveChats }. */
export function adminNav(active, counts = {}) {
  const link = (key, href, label, n) =>
    `<a${key === active ? ' class="on" aria-current="page"' : ""} href="${href}">${label}${n ? `<b>${n}</b>` : ""}</a>`;
  return `<nav class="nav" aria-label="Back office">${link("leads", "/teardown/admin", "Leads")}${link("orders", "/teardown/admin/orders", "Orders", counts.newOrders)}${link("chats", "/teardown/admin/chats", "Conversations", counts.liveChats)}${link("prompt", "/teardown/admin/prompt", "Auditor prompt")}${link("settings", "/teardown/admin/settings", "Settings")}</nav>`;
}

/** One back-office page: title bar, tabs, body. */
export function shell({ title, heading = "Back office", active, me, counts, actions = "", body, script = "", bodyAttrs = "", head = "" }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title>${head}
<style>${CSS}</style></head><body${bodyAttrs}><main>

<div class="top">
  <div><h1>${esc(heading)}</h1><div class="muted">Signed in as ${esc(cap(me))}. Times are Eastern.</div></div>
  <div style="display:flex;flex-wrap:wrap;gap:10px">${actions}</div>
</div>

${adminNav(active, counts)}

${body}

<div id="toast" role="status" aria-live="polite" hidden></div>
</main>
${script ? `<script>${script}</script>` : ""}
</body></html>`;
}
