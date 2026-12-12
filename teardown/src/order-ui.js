// The server-rendered parts of ordering: the "Break it down" section and the tags that load the
// order pop-up and the guide chatbot. The pop-up and chatbot themselves are plain files in
// public/teardown/ (order.css and order.js), so they can be edited without touching this.

import { PACKAGES, publicCatalog, stepsFor, BUNDLE_SAVING, money } from "./packages.js";

// Bump when order.css or order.js changes so browsers fetch the new copy.
const ASSET_VERSION = "3";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The three things a client is asked for that matter most, in plain words, for the breakdown card. */
function needsList(pkg) {
  const top = pkg.fields.filter((f) => f.required && f.type !== "choice" && f.type !== "multi").slice(0, 4).map((f) => f.label.replace(/\?$/, ""));
  return [...top, pkg.filesHint].filter(Boolean);
}

// An example is a caption until a real image is added. To add one, put the image in
// public/teardown/examples/ and change the entry in packages.js from "Caption" to
// { caption: "Caption", src: "/teardown/examples/logo-1.jpg" }.
function exampleTile(example) {
  const item = typeof example === "string" ? { caption: example } : example || {};
  const inner = item.src
    ? `<img src="${esc(item.src)}" alt="${esc(item.caption)}" loading="lazy">`
    : `<div class="ihx-ph" aria-hidden="true"><span>Example coming soon</span></div>`;
  return `<figure class="ihx-ex">${inner}<figcaption>${esc(item.caption)}</figcaption></figure>`;
}

// Plain divs on purpose: the main site styles every <header> as its sticky dark nav bar.
function panel(pkg, isOpen, checkout) {
  const saving = pkg.slug === "everything" && BUNDLE_SAVING > 0 ? `<span class="ihx-save">Save ${money(BUNDLE_SAVING)}</span>` : "";
  return `<article class="ihx-panel${isOpen ? " on" : ""}" id="breakdown-${pkg.slug}" data-ihx-panel="${pkg.slug}">
    <div class="ihx-panel-h">
      <div><h3>${esc(pkg.name)}</h3><p class="ihx-for">${esc(pkg.for)}</p></div>
      <div class="ihx-price"><b>${pkg.priceLabel}</b><span>${pkg.days} days</span>${saving}</div>
    </div>
    <div class="ihx-cols">
      <div><h4>What you get</h4><ul class="ihx-ticks">${pkg.gets.map((g) => `<li>${esc(g)}</li>`).join("")}</ul>${pkg.note ? `<p class="ihx-small">${esc(pkg.note)}</p>` : ""}</div>
      <div><h4>How it goes</h4><ol class="ihx-steps">${stepsFor(pkg, checkout).map((s) => `<li><b>${esc(s.title)}</b><span>${esc(s.text)}</span></li>`).join("")}</ol></div>
      <div><h4>What we need from you</h4><ul class="ihx-needs">${needsList(pkg).map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
        <p class="ihx-small">That's it. One form, about ${pkg.slug === "everything" ? "ten" : "five"} minutes. No meeting.</p></div>
    </div>
    <h4>What it looks like</h4>
    <div class="ihx-exs">${pkg.examples.map(exampleTile).join("")}</div>
    <div class="ihx-go">
      <a class="ihx-btn" href="/teardown/order?package=${pkg.slug}" data-ihmb-order="${pkg.slug}">${esc(pkg.cta)} <span aria-hidden="true">→</span></a>
      <button class="ihx-btn ihx-ghost" type="button" data-ihmb-guide hidden>Not sure? Ask the guide</button>
    </div>
  </article>`;
}

/** The "Break it down" section: one panel per package, switched by tabs once the script loads. */
export function breakdownSection({ heading = "See exactly what you get.", open, checkout = false } = {}) {
  const first = PACKAGES.find((p) => p.slug === open) || PACKAGES[0];
  return `
<section class="ihx-bd" id="breakdown" aria-labelledby="ihx-bd-h">
  <div class="ihx-wrap">
    <span class="ihx-eyebrow">Break it down</span>
    <h2 id="ihx-bd-h">${esc(heading)}</h2>
    <p class="ihx-lede">Every package, piece by piece: what lands in your inbox, how the days go, and what we need from you to start.</p>
    <div class="ihx-tabs" role="tablist" aria-label="Packages">
      ${PACKAGES.map((p) => `<a class="ihx-tab${p === first ? " on" : ""}" href="#breakdown-${p.slug}" data-ihx-tab="${p.slug}">${esc(p.name)} <i>${p.priceLabel}</i></a>`).join("\n      ")}
    </div>
    ${PACKAGES.map((p) => panel(p, p === first, checkout)).join("\n")}
  </div>
</section>
`;
}

/** Tags that load the pop-up and the chatbot. `head` goes in <head>, `body` just before </body>. */
export function widgetTags({ autoOpen, checkout = false } = {}) {
  // "<" is escaped so nothing in the catalog can close the script tag early.
  const catalog = JSON.stringify({ packages: publicCatalog({ checkout }), autoOpen: autoOpen || null, checkout: Boolean(checkout) }).replace(/</g, "\\u003c");
  return {
    head: `<link rel="stylesheet" href="/teardown/order.css?v=${ASSET_VERSION}">`,
    body: `<script type="application/json" id="ihx-data">${catalog}</script>\n<script src="/teardown/order.js?v=${ASSET_VERSION}" defer></script>`,
  };
}

// The order page stands on its own, so it carries the few basics the homepage would otherwise supply.
export const PAGE_CSS = `
*{box-sizing:border-box}
body.ihx-page{margin:0;background:#0b1a33;color:#f4f5f7;font:17px/1.5 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.ihx-top{display:flex;justify-content:space-between;align-items:center;gap:16px;max-width:1240px;margin:0 auto;padding:22px 20px}
.ihx-top a{color:#f4f5f7;text-decoration:none;font-weight:800}
.ihx-top a:first-child{font-size:20px;letter-spacing:-.01em}
.ihx-top a:first-child s{opacity:.55}
.ihx-top a:last-child{font-weight:600;font-size:15px;border-bottom:2px solid #e4ec66}
.ihx-foot{max-width:1240px;margin:0 auto;padding:10px 20px 110px;color:#b4c3de;font-size:15px}
.ihx-foot a{color:#e4ec66}
`;
