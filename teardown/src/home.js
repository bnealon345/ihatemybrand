// Adds the teardown entry points to the main site's homepage without touching the main site's code.
//
// The main site is a separate Worker ("ihatemybrand"), reached here through the SITE service binding.
// This Worker sits in front of the homepage only (route: ihatemybrand.com/), asks the main site for
// its page, and adds three things on the way through:
//   1. "Free teardown" and "Link in bio" links in the nav
//   2. the thumbs logo beside the hero headline, flipping to thumbs-up when "hate" turns to "love"
//   3. the "Drop your website" band under the hero
//   4. current prices on the pricing cards, whose buttons open the order pop-up instead of an email
//   5. the "Break it down" section after pricing, and the guide chatbot
// If the main site's markup changes and a target isn't found, that piece is skipped and the page is
// served as the main site sent it. To switch all of this off, remove the two "/" routes in wrangler.jsonc.

import { PACKAGES, BUNDLE_SAVING, FIVE_PAGE_PRICE, findPackage } from "./packages.js";
import { checkoutOn } from "./pay.js";
import { breakdownSection, widgetTags } from "./order-ui.js";

const CSS = `
nav a.tdn{display:inline-flex;align-items:center;gap:8px;color:var(--paper);font-weight:700}
nav a.tdn i{font-family:var(--mono);font-style:normal;font-weight:500;font-size:10px;letter-spacing:.14em;text-transform:uppercase;background:var(--lime);color:var(--navy);padding:3px 7px;border-radius:999px}

/* Top-left logo: just the speech bubble in lime with a navy thumb. No lime square behind it. */
header .lockup .mark{background:transparent;padding:0}
header .lockup .mark svg{width:100%;height:100%}
header .lockup .mark svg>path{fill:var(--lime)}
header .lockup .mark .thumb *{fill:var(--navy)}

/* "How it works": bigger numbers, headings and text. */
#how .step .n{font-size:clamp(34px,3.4vw,52px);font-weight:900;line-height:1;color:var(--lime);font-family:inherit;letter-spacing:0}
#how .step h3{font-size:clamp(30px,3vw,44px);margin-top:14px}
#how .step p{font-size:clamp(18px,1.5vw,21px);line-height:1.5}
/* "Who's behind this": the bios and their labels were small. */
#team .sec-head p{font-size:clamp(19px,1.6vw,23px)}
#team .person .body p{font-size:clamp(18px,1.45vw,21px);line-height:1.55}
#team .role,#team .laurels span{font-size:14px}

/* ---- Work: the projects are cards that pin as you scroll, each sliding over the one before. ---- */
@media (min-width:900px) and (min-height:720px) and (prefers-reduced-motion:no-preference){
  #work .case{position:sticky;top:calc(98px + var(--i,0)*16px);background:#132849;border:1px solid var(--line);border-radius:28px;padding:clamp(22px,2.6vw,40px);margin-top:30px;box-shadow:0 -22px 44px rgba(5,12,26,.6)}
  /* No fade-in on the cards: a half-faded card shows the one underneath through it. */
  .js #work .case[data-r]{opacity:1;transform:none;transition:none}
  #work .case:nth-child(3){--i:1}
  #work .case:nth-child(4){--i:2}
  #work .wrap{padding-bottom:40px}
}
#work .shot{overflow:hidden}
#work .shot img{transition:transform .7s cubic-bezier(.2,.7,.2,1)}
#work .shot:hover img{transform:scale(1.05)}
/* More work: a strip of pieces that drifts sideways as the page scrolls. On phones it is a swipeable row. */
.ihw{padding:clamp(40px,5vw,72px) 0 0}
.ihw-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 24px;margin-bottom:22px}
.ihw-head h3{font-size:clamp(28px,3.4vw,48px);line-height:1;margin:10px 0 0}
.ihw-head p{margin:0;color:var(--sky,#b4c9e8);font-size:17px}
.ihw-view{overflow-x:auto;scroll-snap-type:x mandatory;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:0 var(--pad)}
.ihw-view::-webkit-scrollbar{display:none}
.ihw-track{display:flex;gap:18px;list-style:none;margin:0;padding:0;width:max-content;will-change:transform}
.ihw-track li{scroll-snap-align:center;flex:none}
.ihw-track figure{margin:0}
.ihw-track img{display:block;height:clamp(210px,27vw,360px);width:auto;border-radius:20px;border:1px solid var(--line);background:#0e2040}
.ihw-track figcaption{margin-top:10px;display:flex;gap:10px;align-items:baseline}
.ihw-track figcaption b{font-size:17px}
.ihw-track figcaption span{font-family:var(--mono);font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--sky,#b4c9e8)}
.ihw.moving .ihw-view{overflow:hidden}
/* Scrolling off the hero flips the thumb up and turns "hate" into "love". */
.hero h1.ihmb-loved .ihmb-thumb .thumb{transform:rotate(180deg)}
.hero h1.ihmb-loved .swap.hov .a{opacity:0;transform:translateY(.25em)}
.hero h1.ihmb-loved .swap.hov .b{opacity:1;transform:none}
/* A quiet way in for the two founders. */
.ihmb-team{display:block;text-align:center;padding:0 0 22px;font-family:var(--mono);font-size:11px;letter-spacing:.16em;text-transform:uppercase}
.ihmb-team a{color:inherit;opacity:.38;text-decoration:none}
.ihmb-team a:hover,.ihmb-team a:focus-visible{opacity:1}

/* Less air between the top bar and the headline. The main site's spacing allowed for the small line above the headline, which is removed below. */
section.hero{padding-top:clamp(20px,3.2vw,48px)}
/* The headline is capped a little lower than the main site's 200px so both lines fit beside the thumb. */
.hero h1{font-size:clamp(72px,13.5vw,176px)}
.hero h1 .ihmb-thumb{float:left;width:1.61em;height:1.61em;margin:.062em .15em 0 0;background:var(--lime);display:flex;align-items:center;justify-content:center}
.ihmb-thumb svg{width:78%;height:78%;display:block}
.ihmb-thumb .thumb{transform-box:view-box;transform-origin:51px 46px;transition:transform .35s cubic-bezier(.3,1.4,.5,1)}
.hero h1:has(.swap.hov:hover) .ihmb-thumb .thumb{transform:rotate(180deg)}
/* Hovering the thumb does the same thing: the thumb flips up and "hate" turns to "love". */
.hero h1 .ihmb-thumb{cursor:default}
.hero h1 .ihmb-thumb:hover .thumb{transform:rotate(180deg)}
.hero h1:has(.ihmb-thumb:hover) .swap.hov .a{opacity:0;transform:translateY(.25em)}
.hero h1:has(.ihmb-thumb:hover) .swap.hov .b{opacity:1;transform:none}

.tdb{position:relative;background:var(--lime);color:var(--navy);margin-bottom:clamp(56px,7vw,96px)}
.tdb .wrap{position:relative;padding-top:clamp(56px,7vw,92px);padding-bottom:clamp(60px,7vw,96px)}
.tdb :focus-visible{outline-color:var(--navy)}
.tdb .tdb-label{display:inline-block;background:var(--navy);color:var(--lime);font-weight:800;font-size:clamp(16px,1.5vw,20px);letter-spacing:.08em;text-transform:uppercase;line-height:1;padding:10px 18px;border-radius:999px}
.tdb h2{font-size:clamp(44px,8.6vw,124px);line-height:.98;letter-spacing:-.025em;margin-top:20px}
.tdb h2 em{font-style:normal;display:inline-block;background:var(--navy);color:#fff;padding:0 .14em .04em;transform:rotate(-1.5deg)}
.tdb-tag{font-size:clamp(28px,3.4vw,44px);line-height:1.15;margin-top:22px}
.tdb-badge{position:absolute;z-index:2;right:var(--pad);top:-66px;width:164px;height:164px;border-radius:50%;background:#fff;color:var(--navy);border:6px solid var(--navy);box-shadow:8px 8px 0 var(--navy);display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(12deg)}
.tdb-badge b{font-weight:900;font-stretch:75%;font-size:50px;line-height:.9;text-transform:uppercase}
.tdb-badge span{margin-top:8px;font-family:var(--mono);font-size:11px;letter-spacing:.18em;text-transform:uppercase}
.tdb form{margin-top:40px;max-width:980px;background:#fff;border:4px solid var(--navy);border-radius:32px;padding:22px 22px 22px 30px;box-shadow:12px 12px 0 var(--navy)}
.tdb label{display:block;margin:4px 0 12px;font-family:var(--mono);font-size:12px;letter-spacing:.22em;text-transform:uppercase}
.tdb-row{display:flex;flex-wrap:wrap;align-items:center;gap:14px}
.tdb input{flex:1 1 260px;min-width:0;font:inherit;font-size:clamp(22px,2.6vw,34px);font-weight:700;color:var(--navy);background:transparent;border:0;border-bottom:3px solid var(--navy);border-radius:0;padding:8px 2px 10px}
.tdb input::placeholder{color:#5d6a85;opacity:1}
.tdb input:focus-visible{outline:3px solid var(--navy);outline-offset:6px}
.tdb button{font:inherit;font-weight:700;font-size:20px;white-space:nowrap;color:#fff;background:var(--navy);border:0;border-radius:999px;padding:22px 34px;cursor:pointer;transition:background .2s}
.tdb button:hover{background:#1b3460}
.tdb-points{display:flex;flex-wrap:wrap;gap:8px 28px;margin-top:34px;font-family:var(--mono);font-size:13px;letter-spacing:.16em;text-transform:uppercase}

@media (max-width:980px){nav a.tdn{display:none}}
@media (max-width:640px){
  .hero h1 .ihmb-thumb{float:none;width:1.15em;height:1.15em;margin:0 0 .2em}
  .tdb-badge{width:112px;height:112px;top:-44px;border-width:4px;box-shadow:5px 5px 0 var(--navy)}
  .tdb-badge b{font-size:32px}
  .tdb-badge span{font-size:9px;margin-top:5px}
  .tdb form{padding:18px;border-radius:24px;box-shadow:8px 8px 0 var(--navy)}
  .tdb button{width:100%}
  .tdb-points{flex-direction:column;gap:6px}
  .tdb-points span[aria-hidden]{display:none}
}
`;

const NAV_LINK = `<a class="tdn" href="/teardown/">Free teardown <i>New</i></a>\n      <a class="tdn" href="/links/">Link in bio <i>Free</i></a>\n      `;

// Same mark as the header logo, so the two flip the same way.
const THUMB = `<span class="ihmb-thumb" aria-hidden="true"><svg viewBox="0 0 100 100"><path d="M8 8H92V80H58L50 93L42 80H8Z" fill="#0b1a33"/><g class="thumb"><rect x="69" y="18" width="11" height="36" fill="#eaf3fb"/><path d="M64 18H37C31 18 28.5 21.5 27.5 25.5L22.5 45C21 51 24.5 54.5 30 54.5H41L37 66C35.5 71 38.5 75 43 75H46.5L61 55H64Z" fill="#eaf3fb"/></g></svg></span>`;

const BAND = `
<section class="tdb" id="teardown" aria-labelledby="tdb-h">
  <div class="wrap">
    <div class="tdb-badge" aria-hidden="true"><b>Free</b><span>20 seconds</span></div>
    <span class="tdb-label">Free teardown</span>
    <h2 id="tdb-h">Drop your website. We'll tell you <em>what's broken.</em></h2>
    <p class="serif tdb-tag">It's free. It might sting.</p>
    <form action="/teardown/" method="get">
      <label for="tdb-url">Your website</label>
      <div class="tdb-row">
        <input id="tdb-url" name="url" type="text" inputmode="url" autocomplete="url" autocapitalize="none" spellcheck="false" placeholder="yourbrand.com" required>
        <button type="submit">Tear it down <span aria-hidden="true">→</span></button>
      </div>
    </form>
  </div>
</section>
`;

// Copy changes to the main site's homepage, made here because the main site's files can't be edited
// from the Cloudflare editor (it is a static upload). Each one only applies while the original
// wording is still there, so once the main site itself is updated these quietly stop doing anything.
// When the main site's source is next edited, make the same changes there and delete these.
const COPY_EDITS = [
  {
    // Ned Rossi's bio in the team section.
    find: /<p>Award-winning filmmaker who shoots every brand[\s\S]*?<\/p>/,
    replace: "<p>Award-winning filmmaker with a feature-film eye and zero patience for boring brands. His short film <i>The Visit</i> earned him Best Young Director in Milan. As a working social media manager, he knows what makes people stop, look and care.</p>",
  },
  {
    // The two GLCFF tags under his bio. The Best Young Director tag before them is left alone.
    find: /<span>[^<]*GLCFF[^<]*<\/span>\s*<span>[^<]*GLCFF[^<]*<\/span>/,
    replace: "<span>Official Selection \u00b7 Phoenix Film Festival</span><span>Official Selection \u00b7 Roma Film Festival</span>",
  },
  {
    // "The problem" section read as harsh and didn't follow from the hero. Same section, kinder and
    // clearer: you grew, the brand didn't. The four quote cards under it are left as they are.
    find: /<span class="eyebrow">The problem<\/span><h2>You know it's bad\.<br><span class="lime">So do your customers\.<\/span><\/h2>/,
    replace: '<span class="eyebrow">Sound familiar?</span><h2>You\'ve grown.<br><span class="lime">Your brand hasn\'t.</span></h2>',
  },
  {
    // The two buttons in the hero. "Pick what you hate" was confusing; people want to see the work first.
    find: /<a class="btn" href="#services">Pick what you hate <span class="ar">[^<]*<\/span><\/a>\s*<a class="btn line" href="#work">See our work<\/a>/,
    replace: '<a class="btn" href="#work">See our work <span class="ar">\u2192</span></a> <a class="btn line" href="#services">See prices</a>',
  },
  {
    find: /<p>People decide if you're legit in about two seconds\.[^<]*<\/p>/,
    replace: "<p>Most businesses start with whatever was quick: a logo from a friend, a website from years ago. It did the job then. Now it's the first thing a new customer sees, and it makes you look smaller than you are.</p>",
  },
];

// More pieces of work, shown as a strip under the three case studies. The images live in
// public/teardown/work/. To add one: drop the image there and add a line here.
const MORE_WORK = [
  { src: "program-circle.webp", w: 1000, h: 997, name: "The Program NYC", what: "Logo", alt: "The Program New York City circular logo" },
  { src: "program-wordmark.webp", w: 1200, h: 519, name: "The Program NYC", what: "Wordmark", alt: "The Program horizontal logo on black" },
  { src: "saint-lockup.webp", w: 1000, h: 817, name: "SAINT", what: "Logo", alt: "SAINT wordmark with griffin mark" },
  { src: "searchpath-home-staffing.webp", w: 1200, h: 675, name: "SearchPath", what: "Social graphics", alt: "SearchPath graphic: how to start a home staffing and recruiting business" },
  { src: "program-icon.webp", w: 1000, h: 997, name: "The Program NYC", what: "Icon", alt: "The Program icon on black" },
  { src: "zenith-podcast.webp", w: 1184, h: 672, name: "Zenith Search Partners", what: "Podcast cover", alt: "Zenith Search Partners Podcast cover art" },
  { src: "saint-griffin.webp", w: 1000, h: 714, name: "SAINT", what: "Mark", alt: "SAINT griffin mark" },
  { src: "searchpath-work-from-home.webp", w: 1200, h: 675, name: "SearchPath", what: "Social graphics", alt: "SearchPath graphic: do you want to work from home?" },
];

const MORE_WORK_HTML = `
<div class="ihw" id="more-work">
  <div class="wrap ihw-head"><div><span class="eyebrow">More work</span><h3>Logos, social and cover art.</h3></div></div>
  <div class="ihw-view" tabindex="0" aria-label="More work samples, scroll sideways"><ul class="ihw-track">
${MORE_WORK.map((m) => `    <li><figure><img src="/teardown/work/${m.src}" width="${m.w}" height="${m.h}" alt="${m.alt}" loading="lazy"><figcaption><b>${m.name}</b><span>${m.what}</span></figcaption></figure></li>`).join("\n")}
  </ul></div>
</div>`;

const TEAM_LINK = `<div class="ihmb-team"><a href="/teardown/admin" rel="nofollow">Team</a></div>`;

// Small touches of movement. Everything here is optional: if it fails or the visitor has asked for
// reduced motion, the page is simply still.
const MOTION_SCRIPT = `<script>
(function(){
  try{
    var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Hero: scrolling down flips the thumb up and turns "hate" into "love".
    var h1 = document.querySelector("section.hero h1");
    // More work: the strip drifts sideways with the scroll (wide screens only; phones swipe it).
    var box = document.querySelector(".ihw"), view = box && box.querySelector(".ihw-view"), track = box && box.querySelector(".ihw-track");
    var wide = window.matchMedia && matchMedia("(min-width: 900px)");
    var ticking = false;
    function frame(){
      ticking = false;
      if (h1 && !calm) h1.classList.toggle("ihmb-loved", window.scrollY > 60);
      if (!track || calm) return;
      var on = wide.matches, extra = track.scrollWidth - view.clientWidth;
      box.classList.toggle("moving", on && extra > 0);
      if (!on || extra <= 0) { track.style.transform = ""; return; }
      var r = view.getBoundingClientRect(), vh = window.innerHeight;
      var p = (vh - r.top) / (vh + r.height); p = p < 0 ? 0 : p > 1 ? 1 : p;
      track.style.transform = "translate3d(" + (-extra * p).toFixed(1) + "px,0,0)";
    }
    function onScroll(){ if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    frame();
    // Stats count up the first time they come into view.
    if (!calm && "IntersectionObserver" in window) {
      var io = new IntersectionObserver(function(entries){
        entries.forEach(function(en){
          if (!en.isIntersecting) return;
          io.unobserve(en.target);
          var el = en.target, m = /^(\\D*)([\\d,.]+)(.*)$/.exec(el.textContent.trim());
          if (!m) return;
          var end = parseFloat(m[2].replace(/,/g, "")), t0 = null, final = el.textContent;
          if (!isFinite(end) || end <= 0) return;
          function step(t){
            if (!t0) t0 = t;
            var k = Math.min(1, (t - t0) / 1100), e = 1 - Math.pow(1 - k, 3);
            el.textContent = k < 1 ? m[1] + Math.round(end * e).toLocaleString("en-US") + m[3] : final;
            if (k < 1) requestAnimationFrame(step);
          }
          requestAnimationFrame(step);
        });
      }, { threshold: 0.6 });
      document.querySelectorAll("#work .stats b").forEach(function(b){ io.observe(b); });
    }
  }catch(e){}
})();
</script>`;

/**
 * Moves one top-level section of the homepage so it sits just before another, by their ids.
 * The main site's sections are not nested, so a section runs from its opening tag to the next
 * closing tag. If either section isn't found the page is returned unchanged.
 */
export function moveSectionBefore(html, id, beforeId) {
  const open = (name) => html.search(new RegExp(`<section\\b[^>]*\\bid="${name}"[^>]*>`));
  const from = open(id);
  if (from < 0) return html;
  const close = html.indexOf("</section>", from);
  if (close < 0) return html;
  const section = html.slice(from, close + "</section>".length);
  if (section.indexOf("<section", 1) >= 0) return html; // nested after all: leave it alone
  const without = html.slice(0, from) + html.slice(close + "</section>".length);
  const target = without.search(new RegExp(`<section\\b[^>]*\\bid="${beforeId}"[^>]*>`));
  if (target < 0) return html;
  return without.slice(0, target) + section + "\n" + without.slice(target);
}

export function applyCopyEdits(html) {
  let out = html;
  for (const edit of COPY_EDITS) out = out.replace(edit.find, edit.replace);
  return out;
}

// ---------- prices and order buttons ----------
//
// The pricing cards on the main site each end in a button that opens an email:
//   mailto:hello@ihatemybrand.com?subject=Order: Brand Kit ($599)
// Two things happen to them here:
//   1. Prices are brought in line with src/packages.js. Each card's price sits between the previous
//      card's button and its own, so the old number is only replaced inside that stretch of the page.
//      That keeps "$999" on the Website card from touching the "$1,999" five-page price, and so on.
//   2. The button stops opening an email and opens the order pop-up instead (or /teardown/order
//      when JavaScript is off).
// Like the copy edits above, each change only applies while the old wording is there. When the
// main site's own file is updated with the new prices, set OLD_PRICES to match and these do nothing.

/** What the main site's file says today. Only used to find the numbers to replace. */
const OLD_PRICES = { logo: 249, "brand-kit": 599, "ad-pack": 299, "content-kit": 399, website: 999, everything: 1999 };
const OLD_BUNDLE_SAVING = 297;
const OLD_FIVE_PAGE_PRICE = 1999; // "(5 pages: $1,999)" on the Website card

const ORDER_LINK = /href=(["'])mailto:hello@ihatemybrand\.com\?subject=([^"']*)\1/gi;
const withCommas = (n) => Number(n).toLocaleString("en-US");

function subjectPackage(encoded) {
  let subject = encoded.replace(/&amp;/g, "&").replace(/\+/g, " ");
  try {
    subject = decodeURIComponent(subject);
  } catch {
    // not encoded, use as written
  }
  const name = (subject.match(/^\s*Order:\s*([^($]+?)\s*(?:\(|$)/i) || [])[1];
  return name ? findPackage(name) : null;
}

/** Swaps one number for another, but never inside a longer number ("999" inside "1,999" is left alone). */
function swapNumber(text, from, to) {
  if (from === to) return text;
  const escaped = withCommas(from).replace(/,/g, ",?");
  return text.replace(new RegExp(`(^|[^0-9,.])${escaped}(?![0-9]|,[0-9])`, "g"), `$1${withCommas(to)}`);
}

export function applyPriceEdits(html) {
  // Where each pricing card's order button is, in page order.
  const buttons = [];
  for (const m of html.matchAll(ORDER_LINK)) {
    const pkg = subjectPackage(m[2]);
    if (pkg) buttons.push({ pkg, start: m.index, end: m.index + m[0].length });
  }
  if (!buttons.length) return html;

  let out = "";
  let cursor = 0;
  // The stretch before the first button reaches back to the start of the pricing section at most.
  const firstFloor = Math.max(0, html.lastIndexOf("<section", buttons[0].start));
  buttons.forEach((button, i) => {
    const from = i === 0 ? firstFloor : buttons[i - 1].end;
    let card = html.slice(from, button.start);
    card = swapNumber(card, OLD_PRICES[button.pkg.slug], button.pkg.price);
    if (button.pkg.slug === "everything") card = swapNumber(card, OLD_BUNDLE_SAVING, BUNDLE_SAVING);
    if (button.pkg.slug === "website") card = swapNumber(card, OLD_FIVE_PAGE_PRICE, FIVE_PAGE_PRICE);
    out += html.slice(cursor, from) + card
      + `href="/teardown/order?package=${button.pkg.slug}" data-ihmb-order="${button.pkg.slug}"`;
    cursor = button.end;
  });
  out += html.slice(cursor);

  // Mentions outside the cards, such as the "Logo Fix · $249 · 3 days" caption under the before/after slider.
  for (const pkg of PACKAGES) {
    const old = OLD_PRICES[pkg.slug];
    if (old === pkg.price) continue;
    const name = pkg.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(${name}\\s*(?:·|&middot;|&#183;|-|:)\\s*\\$)${withCommas(old).replace(/,/g, ",?")}(?![0-9])`, "g"), `$1${withCommas(pkg.price)}`);
  }
  return out;
}

function isLocal(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

/** preview = true serves the changed homepage at a private address, for checking before it goes live. */
export async function serveHome(request, env, { preview = false } = {}) {
  const url = new URL(request.url);
  const upstream = preview ? new Request(new URL("/", url).toString(), { headers: { accept: "text/html" } }) : request;

  let res;
  if (env.SITE) res = await env.SITE.fetch(upstream);
  else if (isLocal(url.hostname)) return Response.redirect(new URL("/teardown/", url).toString(), 302);
  else res = await fetch(upstream);

  const isPage = request.method === "GET" && res.ok && (res.headers.get("content-type") || "").includes("text/html");
  if (!isPage) return res;

  // The page is small (tens of kilobytes), so it is read whole for the copy edits.
  const original = await res.text();
  // "How it works" (four steps, zero meetings) is the selling point, so it comes before the work samples.
  const edited = moveSectionBefore(applyPriceEdits(applyCopyEdits(original)), "how", "work");
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  res = new Response(edited, { status: res.status, headers });
  if (typeof HTMLRewriter === "undefined") return res;

  const checkout = checkoutOn(env);
  const widgets = widgetTags({ checkout });
  const out = new HTMLRewriter()
    .on("head", { element(el) { el.append(`<style>${CSS}</style>`, { html: true }); } })
    .on("header nav a.btn", { element(el) { el.before(NAV_LINK, { html: true }); } })
    .on("section.hero h1", { element(el) { el.prepend(THUMB, { html: true }); } })
    .on("section.hero", { element(el) { el.after(BAND, { html: true }); } })
    // The small "A brand studio · From the team behind I Hate Social" line above the headline is not wanted.
    .on("section.hero span.eyebrow", { element(el) { el.remove(); } })
    // Ordering: the "Break it down" section after pricing, plus the pop-up and the guide chatbot.
    .on("head", { element(el) { el.append(widgets.head, { html: true }); } })
    .on("#services", { element(el) { el.after(breakdownSection({ checkout }), { html: true }); } })
    // More real work under the case studies, a quiet team link in the footer, and the motion script.
    .on("section#work", { element(el) { el.append(MORE_WORK_HTML, { html: true }); } })
    .on("footer", { element(el) { el.append(TEAM_LINK, { html: true }); } })
    .on("body", { element(el) { el.append(widgets.body + MOTION_SCRIPT, { html: true }); } })
    .transform(res);

  if (!preview) return out;
  const previewHeaders = new Headers(out.headers);
  previewHeaders.set("x-robots-tag", "noindex, nofollow");
  previewHeaders.set("cache-control", "no-store");
  return new Response(out.body, { status: out.status, headers: previewHeaders });
}
