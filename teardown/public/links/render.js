// Free link-in-bio pages: the one renderer and the one set of rules.
// Imported by the Worker (src/links.js) to check and serve pages, and by the builder in the
// browser (public/links/index.html) for its live preview, so what people see while editing is
// exactly what goes live.

export const ICONS = {
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/>',
  tiktok: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.6 2.6 2.4 4.4 5 4.6"/>',
  x: '<path d="M4 4l16 16M20 4L4 20"/>',
  youtube: '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="M10 9l5 3-5 3z" fill="currentColor" stroke="none"/>',
  linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10.5V16M8 7.5v.01M12 16v-5.5M12 13a2.5 2.5 0 0 1 5 0v3"/>',
  facebook: '<path d="M15 3h-2a4 4 0 0 0-4 4v3H7v4h2v7h4v-7h3l1-4h-4V7.5a1 1 0 0 1 1-1h2z"/>',
  threads: '<path d="M16.5 11.5c-.6-3-3-4-5-3.6-2 .4-3 2-2.6 3.6.5 2 3.4 2.4 5 1 1.5-1.4 1-5-1.4-6.2C9.2 4.6 5 6.7 5 12c0 4.6 3 7.5 7 7.5 3.5 0 6-2.2 6.3-5.3"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

export const SOCIALS = [
  ["instagram", "Instagram", "handle or link"], ["tiktok", "TikTok", "handle or link"], ["x", "X", "handle or link"],
  ["youtube", "YouTube", "@handle or link"], ["linkedin", "LinkedIn", "profile name or link"], ["facebook", "Facebook", "page name or link"],
  ["threads", "Threads", "handle or link"], ["email", "Email", "you@yourbrand.com"], ["website", "Website", "yourbrand.com"],
];
const SOCIAL_BASE = {
  instagram: "https://instagram.com/", tiktok: "https://tiktok.com/@", x: "https://x.com/", youtube: "https://youtube.com/@",
  linkedin: "https://linkedin.com/in/", facebook: "https://facebook.com/", threads: "https://threads.net/@", website: "https://",
};

export const FONTS = {
  "Archivo": "Archivo:wght@400;600;800", "Inter": "Inter:wght@400;600;700", "Space Grotesk": "Space+Grotesk:wght@400;600;700",
  "Outfit": "Outfit:wght@400;600;700", "DM Serif Display": "DM+Serif+Display", "Playfair Display": "Playfair+Display:wght@500;700",
  "Fraunces": "Fraunces:wght@400;700", "Courier Prime": "Courier+Prime:wght@400;700",
};
export const STYLES = { fill: "Solid", outline: "Outline", soft: "Soft glass", shadow: "Hard shadow" };

export const PRESETS = [
  { k: "ihmb", n: "Hate it", bg: "#0b1a33", bg2: "#0b1a33", grad: false, text: "#f4f6f8", btn: "#dff04a", btnText: "#0b1a33", style: "fill", radius: 999, font: "Archivo" },
  { k: "paper", n: "Paper", bg: "#ffffff", bg2: "#ffffff", grad: false, text: "#111111", btn: "#111111", btnText: "#ffffff", style: "shadow", radius: 12, font: "Archivo" },
  { k: "ink", n: "Ink", bg: "#0e0e0e", bg2: "#0e0e0e", grad: false, text: "#ffffff", btn: "#ffffff", btnText: "#0e0e0e", style: "fill", radius: 14, font: "Space Grotesk" },
  { k: "sunset", n: "Sunset", bg: "#ff5f6d", bg2: "#ffc371", grad: true, text: "#2b0f12", btn: "#ffffff", btnText: "#2b0f12", style: "soft", radius: 18, font: "Outfit" },
  { k: "ocean", n: "Ocean", bg: "#0b2a3a", bg2: "#1d6b80", grad: true, text: "#eaf6fb", btn: "#eaf6fb", btnText: "#0b2a3a", style: "outline", radius: 10, font: "Inter" },
  { k: "blush", n: "Blush", bg: "#fde4e7", bg2: "#fde4e7", grad: false, text: "#3a1f24", btn: "#3a1f24", btnText: "#fde4e7", style: "fill", radius: 999, font: "DM Serif Display" },
  { k: "forest", n: "Forest", bg: "#16301f", bg2: "#2c5a3a", grad: true, text: "#f2efe3", btn: "#f2efe3", btnText: "#16301f", style: "fill", radius: 6, font: "Fraunces" },
  { k: "type", n: "Typewriter", bg: "#f1efe7", bg2: "#f1efe7", grad: false, text: "#1c1c1c", btn: "#1c1c1c", btnText: "#f1efe7", style: "outline", radius: 0, font: "Courier Prime" },
];

// Addresses people can't claim: pieces of the site, and names that invite impersonation of us.
export const RESERVED = new Set(("api admin edit new go render index links link teardown blog about help support login logout signup "
  + "settings account www mail email static assets ihatemybrand ihmb ihatesocial ihatemycontent official team staff root null undefined").split(" "));

export const LIMITS = { links: 25, name: 60, bio: 220, title: 80, url: 2000, emoji: 8, social: 200, avatar: 200000, utm: 50 };

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function checkHandle(raw) {
  const h = String(raw || "").trim().toLowerCase().replace(/^@/, "");
  if (h.length < 3) return { ok: false, handle: h, reason: "At least 3 characters." };
  if (h.length > 30) return { ok: false, handle: h, reason: "30 characters max." };
  if (!/^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$/.test(h)) return { ok: false, handle: h, reason: "Letters, numbers, - and _ only. Start and end with a letter or number." };
  if (RESERVED.has(h)) return { ok: false, handle: h, reason: "That one's reserved." };
  return { ok: true, handle: h };
}

/** Turns whatever someone typed into a link they can safely be sent to, or "" if it isn't one. */
export function cleanUrl(raw) {
  let u = String(raw || "").trim().slice(0, LIMITS.url);
  if (!u) return "";
  if (/^mailto:/i.test(u)) return /^mailto:[^\s<>"]+@[^\s<>"]+$/i.test(u) ? u : "";
  if (/^tel:/i.test(u)) return /^tel:\+?[0-9 ()\-.]{3,24}$/i.test(u) ? u : "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = "https://" + u.replace(/^\/+/, "");
  try {
    const x = new URL(u);
    if (x.protocol !== "https:" && x.protocol !== "http:") return "";
    if (!x.hostname.includes(".")) return "";
    return x.toString();
  } catch { return ""; }
}

export function socialUrl(k, v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (k === "email") { const m = v.replace(/^mailto:/i, ""); return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(m) ? "mailto:" + m : ""; }
  if (/^https?:\/\//i.test(v) || k === "website") return cleanUrl(v);
  return cleanUrl(SOCIAL_BASE[k] + encodeURIComponent(v.replace(/^@/, "")).replace(/%2F/g, "/"));
}

export function withUtm(u, utm) {
  if (!utm?.on || !/^https?:/i.test(u)) return u;
  try {
    const x = new URL(u);
    if (!x.searchParams.has("utm_source")) {
      x.searchParams.set("utm_source", utm.source || "linkinbio");
      x.searchParams.set("utm_medium", utm.medium || "social");
      if (utm.campaign) x.searchParams.set("utm_campaign", utm.campaign);
    }
    return x.toString();
  } catch { return u; }
}

const str = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
const hex = (v, fb) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : fb);
const tag = (v, fb) => (str(v, LIMITS.utm).toLowerCase().replace(/[^a-z0-9_.-]/g, "") || fb);
const rid = () => Math.random().toString(36).slice(2, 10);

/** The only shape a page is ever stored or shown in. Anything unexpected is dropped or reset. */
export function cleanPage(raw = {}) {
  const t = raw.theme || {};
  const base = PRESETS[0];
  const avatar = typeof raw.avatar === "string" && raw.avatar.length <= LIMITS.avatar
    && /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(raw.avatar) ? raw.avatar : "";
  const seen = new Set();
  const links = (Array.isArray(raw.links) ? raw.links : []).slice(0, LIMITS.links).map((l) => {
    let id = /^[a-z0-9]{4,12}$/.test(String(l?.id)) ? String(l.id) : rid();
    while (seen.has(id)) id = rid();
    seen.add(id);
    return { id, title: str(l?.title, LIMITS.title), url: str(l?.url, LIMITS.url), emoji: str(l?.emoji, LIMITS.emoji), featured: !!l?.featured, on: l?.on !== false };
  });
  const socials = {};
  for (const [k] of SOCIALS) socials[k] = str(raw.socials?.[k], LIMITS.social);
  const radius = Math.max(0, Math.min(999, parseInt(t.radius, 10) || 0));
  return {
    name: str(raw.name, LIMITS.name), bio: str(raw.bio, LIMITS.bio), avatar, links, socials,
    theme: {
      k: str(t.k, 20), bg: hex(t.bg, base.bg), bg2: hex(t.bg2, hex(t.bg, base.bg)), grad: !!t.grad, text: hex(t.text, base.text),
      btn: hex(t.btn, base.btn), btnText: hex(t.btnText, base.btnText), style: STYLES[t.style] ? t.style : "fill",
      radius, font: FONTS[t.font] ? t.font : base.font,
    },
    utm: { on: !!raw.utm?.on, source: tag(raw.utm?.source, "linkinbio"), medium: tag(raw.utm?.medium, "social"), campaign: tag(raw.utm?.campaign, "") },
  };
}

export const fontHref = (f) => "https://fonts.googleapis.com/css2?family=" + (FONTS[f] || FONTS.Archivo) + "&display=swap";

export function pageCss(t) {
  const bg = t.grad ? `linear-gradient(165deg,${t.bg},${t.bg2})` : t.bg;
  const btn = {
    fill: `background:${t.btn};color:${t.btnText};border:2px solid ${t.btn}`,
    outline: `background:transparent;color:${t.btn};border:2px solid ${t.btn}`,
    soft: `background:color-mix(in srgb,${t.btn} 22%,transparent);color:${t.text};border:2px solid transparent`,
    shadow: `background:${t.btn};color:${t.btnText};border:2px solid ${t.text};box-shadow:4px 4px 0 ${t.text}`,
  }[t.style];
  return `.lp{min-height:100%;background:${bg};color:${t.text};font-family:'${t.font}',system-ui,sans-serif;padding:56px 20px 32px;display:flex;justify-content:center}
.lp *{box-sizing:border-box}.lp .w{width:100%;max-width:560px;display:flex;flex-direction:column;align-items:center;text-align:center}
.lp .av{width:96px;height:96px;border-radius:50%;object-fit:cover;border:3px solid ${t.text};display:grid;place-items:center;font-size:36px;font-weight:700;background:color-mix(in srgb,${t.text} 12%,transparent)}
.lp h1{font-size:24px;line-height:1.15;margin:16px 0 0;font-weight:700}
.lp .bio{font-size:16px;line-height:1.45;margin:10px 0 0;max-width:420px;white-space:pre-line}
.lp .so{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:16px 0 4px}
.lp .so a{width:44px;height:44px;display:grid;place-items:center;color:${t.text};border-radius:50%;transition:transform .15s}
.lp .so a:hover{transform:translateY(-2px)}
.lp .so svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.lp .ls{width:100%;display:grid;gap:12px;margin-top:16px}
.lp .ls a{${btn};border-radius:${t.radius}px;min-height:56px;padding:14px 20px;display:flex;align-items:center;justify-content:center;gap:10px;text-decoration:none;font-size:16px;font-weight:600;line-height:1.25;transition:transform .15s;overflow-wrap:anywhere}
.lp .ls a:hover{transform:scale(1.02)}
.lp .ls a.ft{min-height:64px;font-size:17px;animation:lpw 3.5s ease-in-out infinite}
@keyframes lpw{0%,88%,100%{transform:rotate(0)}91%{transform:rotate(-1.5deg)}94%{transform:rotate(1.5deg)}97%{transform:rotate(-.8deg)}}
.lp .badge{margin-top:36px;display:inline-flex;align-items:center;gap:8px;padding:8px 14px;border-radius:999px;background:#0b1a33;color:#f4f6f8;font:600 12px/1 Archivo,system-ui,sans-serif;text-decoration:none;letter-spacing:.02em}
.lp .badge b{background:#dff04a;color:#0b1a33;border-radius:999px;padding:3px 7px;font-weight:800}
@media (prefers-reduced-motion:reduce){.lp *{animation:none!important;transition:none!important}}`;
}

/**
 * The page's markup. href(link) decides where each button points: the live page sends clicks
 * through the counter, the preview points nowhere.
 */
export function pageBody(p, { handle = "", href = (l) => withUtm(cleanUrl(l.url), p.utm), badgeHref = "/links/" } = {}) {
  const initials = (p.name || handle || "?").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const av = p.avatar ? `<img class="av" src="${esc(p.avatar)}" alt="">` : `<div class="av" aria-hidden="true">${esc(initials)}</div>`;
  const so = SOCIALS.map(([k, n]) => [k, n, socialUrl(k, p.socials[k])]).filter((s) => s[2])
    .map(([k, n, u]) => `<a href="${esc(u)}" aria-label="${n}" rel="noopener nofollow"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg></a>`).join("");
  const ls = p.links.filter((l) => l.on && l.title && cleanUrl(l.url))
    .map((l) => `<a href="${esc(href(l))}" class="${l.featured ? "ft" : ""}" rel="noopener nofollow">${l.emoji ? `<span aria-hidden="true">${esc(l.emoji)}</span>` : ""}<span>${esc(l.title)}</span></a>`).join("");
  return `<div class="lp"><main class="w">${av}<h1>${esc(p.name || handle)}</h1>${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ""}`
    + `${so ? `<nav class="so" aria-label="Social profiles">${so}</nav>` : ""}<div class="ls">${ls}</div>`
    + `<a class="badge" href="${esc(badgeHref)}">Free link page by <b>I Hate My Brand</b></a></main></div>`;
}
