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
/* Each line of the heading stays on one line: "The social guy." / "The film guy." */
#team .sec-head h2{white-space:nowrap}
@media (min-width:1000px){#team .sec-head{grid-template-columns:max-content minmax(0,1fr)}}
#team .sec-head p{font-size:clamp(19px,1.6vw,23px)}
#team .person .body p{font-size:clamp(18px,1.45vw,21px);line-height:1.55}
#team .role,#team .laurels span{font-size:14px}

/* ---- Work: the projects are cards that pin as you scroll, each sliding over the one before.
   The script only switches this on (class ihw-stack) when every card fits on screen. ---- */
#work.ihw-stack .case{position:sticky;top:calc(98px + var(--i,0)*16px);background:#132849;border:1px solid var(--line);border-radius:28px;padding:clamp(22px,2.6vw,40px);margin-top:30px;box-shadow:0 -22px 44px rgba(5,12,26,.6)}
/* No fade-in on the cards: a half-faded card shows the one underneath through it. */
.js #work.ihw-stack .case[data-r]{opacity:1;transform:none;transition:none}
#work.ihw-stack .case:nth-child(3){--i:1}
#work.ihw-stack .case:nth-child(4){--i:2}
#work.ihw-stack .wrap{padding-bottom:40px}
#work .shot{overflow:hidden}
#work .shot img{transition:transform .7s cubic-bezier(.2,.7,.2,1)}
#work .shot:hover img{transform:scale(1.05)}
/* More work: rows of pieces that drift sideways as the page scrolls. On phones each row swipes. */
.ihw{padding:clamp(40px,5vw,72px) 0 0}
.ihw-head{margin-bottom:8px}
.ihw-head h3{font-size:clamp(28px,3.4vw,48px);line-height:1.02;margin:10px 0 0}
.ihw-row{margin-top:clamp(26px,3vw,44px)}
.ihw-label{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:baseline;margin:0 auto 12px}
.ihw-label b{font-size:clamp(20px,1.8vw,26px)}
.ihw-label span{font-family:var(--mono);font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#b4c9e8}
.ihw-view{overflow-x:auto;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:6px var(--pad)}
.ihw-view::-webkit-scrollbar{display:none}
.ihw-track{display:flex;gap:18px;list-style:none;margin:0;padding:0;width:max-content;will-change:transform}
.ihw-track li{scroll-snap-align:center;flex:none}
.ihw-tile{display:block;padding:0;border:0;background:none;cursor:zoom-in;border-radius:20px;transition:transform .35s cubic-bezier(.2,.7,.2,1)}
.ihw-tile:hover{transform:translateY(-6px) rotate(-1deg)}
.ihw-track li:nth-child(even) .ihw-tile:hover{transform:translateY(-6px) rotate(1deg)}
.ihw-tile img{display:block;height:clamp(230px,28vw,380px);width:auto;border-radius:20px;border:1px solid var(--line);background:#0e2040}
.ihw-row.moving .ihw-view{overflow:hidden}
.ihw-box{border:0;padding:0;background:transparent;max-width:100vw;max-height:100dvh;width:100vw;height:100dvh;display:none;align-items:center;justify-content:center;gap:14px;color:#fff}
.ihw-box[open]{display:flex}
.ihw-box::backdrop{background:rgba(5,12,26,.9)}
.ihw-box figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:10px;max-width:min(1100px,calc(100vw - 150px))}
.ihw-box figure img{max-width:100%;max-height:calc(100dvh - 110px);width:auto;height:auto;border-radius:16px}
.ihw-box figcaption{font-family:var(--mono);font-size:13px;letter-spacing:.14em;text-transform:uppercase}
.ihw-box button{font:inherit;font-size:24px;line-height:1;width:52px;height:52px;flex:none;border-radius:50%;border:2px solid #fff;background:transparent;color:#fff;cursor:pointer}
.ihw-box button:hover{background:var(--lime);border-color:var(--lime);color:var(--navy)}
.ihw-box .ihw-x{position:absolute;top:18px;right:18px}
@media (max-width:700px){.ihw-box figure{max-width:calc(100vw - 24px)}.ihw-box .ihw-prev,.ihw-box .ihw-next{position:absolute;bottom:18px}.ihw-box .ihw-prev{left:calc(50% - 62px)}.ihw-box .ihw-next{left:calc(50% + 10px)}.ihw-box figure img{max-height:calc(100dvh - 190px)}}
html,body{overflow-x:clip}
/* A highlight that covers the whole word, top to bottom. */
.ihmb-hl{display:inline-block;background:var(--lime);color:var(--navy);padding:.08em .16em .04em;line-height:1;border-radius:.06em;transform:rotate(-1.5deg)}
/* Before/after slider: the mocked-up bad logo against the real one. */
.ba .ihmb-real{background:#f4f5f7;padding:clamp(14px,3vw,36px)}
.ba .ihmb-real img{position:absolute;inset:clamp(14px,3vw,36px);width:calc(100% - 2*clamp(14px,3vw,36px));height:calc(100% - 2*clamp(14px,3vw,36px));object-fit:contain}
.ba .ihmb-oldbg{background:linear-gradient(#fff,#d5dae4)}
.ihmb-old{display:flex;align-items:center;gap:clamp(10px,1.6vw,22px);font-family:"Times New Roman",Times,serif;text-align:left}
.ihmb-old .ball{flex:none;width:clamp(52px,8vw,112px);aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 32% 28%,#ffe0ad,#e8751a 55%,#8a3a05);box-shadow:3px 4px 7px rgba(0,0,0,.45);position:relative;overflow:hidden}
.ihmb-old .ball::before{content:"";position:absolute;inset:0;border-radius:50%;background:linear-gradient(90deg,transparent 48%,#3a1a02 48% 52%,transparent 52%),linear-gradient(transparent 48%,#3a1a02 48% 52%,transparent 52%)}
.ihmb-old .ball::after{content:"";position:absolute;inset:-20% 18%;border-radius:50%;border:clamp(2px,.35vw,4px) solid #3a1a02}
.ihmb-old .t{font-size:clamp(26px,4.6vw,68px);font-weight:700;font-style:italic;line-height:1;white-space:nowrap;color:#1a2f7a;text-shadow:1px 1px 0 #fff,3px 3px 4px rgba(0,0,0,.4)}
.ihmb-old .s{margin-top:8px;padding-top:6px;border-top:3px double #b22222;font:italic 700 clamp(10px,1.3vw,18px)/1 Arial,Helvetica,sans-serif;letter-spacing:.32em;text-transform:uppercase;color:#b22222}
/* The band of things we fix. */
.iht{overflow:hidden;background:var(--lime);color:var(--navy);border-block:3px solid var(--navy);padding:14px 0;transform:rotate(-1.2deg) scale(1.03);margin:clamp(18px,3vw,40px) 0}
.iht-track{display:flex;align-items:center;gap:26px;width:max-content;white-space:nowrap;will-change:transform}
.iht-track span{font-weight:900;font-stretch:75%;text-transform:uppercase;font-size:clamp(26px,3.4vw,52px);line-height:1}
.iht-track i{font-style:normal;font-size:clamp(14px,1.6vw,22px)}
/* Cards and steps arrive one after another when their section scrolls in. */
.js .rants[data-r] .rant,.js .steps[data-r] .step{opacity:0;transform:translateY(26px) rotate(-1.2deg);transition:opacity .6s,transform .7s cubic-bezier(.2,.7,.2,1)}
.js .rants[data-r].in .rant,.js .steps[data-r].in .step{opacity:1;transform:none}
.js .rants[data-r] .rant:nth-child(2),.js .steps[data-r] .step:nth-child(2){transition-delay:.12s}
.js .rants[data-r] .rant:nth-child(3),.js .steps[data-r] .step:nth-child(3){transition-delay:.24s}
.js .rants[data-r] .rant:nth-child(4),.js .steps[data-r] .step:nth-child(4){transition-delay:.36s}
.rant{transition:transform .3s}
.rant:hover{transform:translateY(-6px) rotate(-1deg)}
@media (prefers-reduced-motion:reduce){.js .rants[data-r] .rant,.js .steps[data-r] .step{opacity:1;transform:none;transition:none}.ihw-tile:hover,.rant:hover{transform:none}.iht{transform:none}}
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
  // FAQ, "Who actually makes my stuff?": the founders direct, check and approve every order.
  { find: /The two of us create every order/g, replace: "Every order is directed, checked and approved by the two of us" },
  // That FAQ answer ends after "big brands."
  { find: /\s*Your project never gets passed off to someone you(?:'|&#39;|&rsquo;|\u2019)ve never met\./g, replace: "" },
  // Client websites are handed over, not hosted by us.
  { find: /Hosted free[,.] no monthly fee/gi, replace: "Yours to keep. No monthly fee to us" },
  // Content Kit is 10 templates and 10 captions (it was 30). These catch the main site's own wording.
  { find: /30 branded post templates/g, replace: "10 branded post templates" },
  { find: /30 captions written in your voice/g, replace: "10 captions written in your voice" },
  { find: /Ready to schedule: a month of posts/g, replace: "Ready to schedule: 10 posts, done" },
  { find: /30 posts and 30 captions/g, replace: "10 posts and 10 captions" },
  { find: /30 (posts|captions|templates|post templates)/g, replace: "10 $1" },
  { find: /[Aa] (full )?month of (posts|content)/g, replace: "10 posts" },
  {
    // Work section heading and intro: the big names are the credentials, not the whole pitch.
    find: /<h2>Proof,<br>not promises\.<\/h2>/,
    replace: "<h2>Big-name work.<br><span class=\"lime\">Small-business prices.</span></h2>",
  },
  {
    find: /<p>Logos, event brands and content our team has built for foundations, pro athletes and Fortune 50 brands\.<\/p>/,
    replace: "<p>The team that built brands for pro athletes and Fortune 50 companies now fixes small-business brands, from $249.</p>",
  },
  {
    // The before/after slider: a bad version we mocked up, against a real logo Brian designed.
    find: /<span class="eyebrow">Before \/ after<\/span><h2>Drag the<br>/,
    replace: "<span class=\"eyebrow\">Before: our mock-up \u00b7 After: real work</span><h2>Drag the<br>",
  },
  {
    find: /<p>Same business\. Same name\.[^<]*<\/p>/,
    replace: "<p>Same name. Same city. One looks like a flyer taped to a pole. The other is the logo we designed for The Program NYC. Drag the slider.</p>",
  },
  {
    find: /<div class="side before">[\s\S]*?<div class="handle"/,
    replace: "<div class=\"side before ihmb-oldbg\"><div class=\"ihmb-old\"><div class=\"ball\" aria-hidden=\"true\"></div><div><div class=\"t\">The Program</div><div class=\"s\">New York City</div></div></div></div>\n      <div class=\"side after ihmb-real\"><img src=\"/teardown/work/program-circle.webp\" width=\"1000\" height=\"997\" alt=\"The Program New York City logo\" loading=\"lazy\"></div>\n      <div class=\"handle\"",
  },
  {
    find: /<span>Bob's is made up\. Your before\/after could be next\.<\/span>/,
    replace: "",
  },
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

// More pieces of work, shown as rows under the three case studies. Each row drifts sideways as
// the page scrolls, and any piece opens full size when clicked. The images live in
// public/teardown/work/. To add one: drop the image there and add a line to its row.
const MORE_WORK = [
  {
    client: "First American", what: "Social content",
    items: [
      { src: "fa-red-flags.webp", w: 900, h: 1125, alt: "First American: 12 red flags to watch for this December, carousel cover" },
      { src: "fa-value-of-title.webp", w: 900, h: 1125, alt: "First American: the value of title, a one trillion dollar exposure graphic" },
      { src: "fa-cloned-voice.webp", w: 900, h: 1125, alt: "First American: red flag 11, that voice may not be who you think" },
      { src: "fa-claims-story.webp", w: 900, h: 1125, alt: "First American claims story: 27 acres, the seller never owned them" },
      { src: "fa-veterans-day.webp", w: 900, h: 1125, alt: "First American Veterans Day post" },
    ],
  },
  {
    client: "ISO Unlimited × OPWP", what: "Holiday toy drive brand",
    items: [
      { src: "opwp-badge.webp", w: 1000, h: 1000, alt: "OPWP Community Foundation holiday badge" },
      { src: "opwp-nice-list.webp", w: 1200, h: 800, alt: "OPWP Nice List toy drive shirt design" },
      { src: "opwp-emblem.webp", w: 900, h: 1138, alt: "OPWP Santa hat emblem" },
      { src: "opwp-holiday-party.webp", w: 1200, h: 800, alt: "OPWP holiday party and toy drive shirt design" },
      { src: "opwp-black-friday.webp", w: 900, h: 1125, alt: "OPWP Black Friday toy drive post" },
    ],
  },
  {
    client: "Logos", what: "The Program NYC \u00b7 SAINT",
    items: [
      { src: "program-circle.webp", w: 1000, h: 997, alt: "The Program New York City circular logo" },
      { src: "saint-lockup.webp", w: 1000, h: 817, alt: "SAINT wordmark with griffin mark" },
      { src: "program-wordmark.webp", w: 1200, h: 519, alt: "The Program horizontal logo on black" },
      { src: "saint-griffin.webp", w: 1000, h: 714, alt: "SAINT griffin mark" },
      { src: "program-icon.webp", w: 1000, h: 997, alt: "The Program icon on black" },
    ],
  },
  {
    client: "Covers and graphics", what: "SearchPath \u00b7 Zenith \u00b7 Spectrum Enterprise",
    items: [
      { src: "searchpath-home-staffing.webp", w: 1200, h: 675, alt: "SearchPath graphic: how to start a home staffing and recruiting business" },
      { src: "zenith-podcast.webp", w: 1184, h: 672, alt: "Zenith Search Partners Podcast cover art" },
      { src: "spectrum-thanksgiving.webp", w: 1200, h: 670, alt: "Spectrum Enterprise Happy Thanksgiving title card" },
      { src: "searchpath-work-from-home.webp", w: 1200, h: 675, alt: "SearchPath graphic: do you want to work from home?" },
    ],
  },
];

const MORE_WORK_HTML = `
<div class="ihw" id="more-work">
  <div class="wrap ihw-head"><div><span class="eyebrow">More work</span><h3>Recent pieces. Tap any one to see it full size.</h3></div></div>
${MORE_WORK.map((row) => `  <div class="ihw-row">
    <p class="wrap ihw-label"><b>${row.client}</b><span>${row.what}</span></p>
    <div class="ihw-view" tabindex="0" aria-label="${row.client}: work samples, scroll sideways"><ul class="ihw-track">
${row.items.map((m) => `      <li><button type="button" class="ihw-tile" data-full="/teardown/work/${m.src}" data-cap="${row.client}"><img src="/teardown/work/${m.src}" width="${m.w}" height="${m.h}" alt="${m.alt}" loading="lazy"></button></li>`).join("\n")}
    </ul></div>
  </div>`).join("\n")}
</div>
<dialog class="ihw-box" aria-label="Work sample"><button type="button" class="ihw-x" aria-label="Close">×</button><button type="button" class="ihw-prev" aria-label="Previous">←</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="ihw-next" aria-label="Next">→</button></dialog>`;

// A band of the things we fix, sliding sideways as the page scrolls.
const TICKER_WORDS = ["Logos", "Brand kits", "Ads", "Content", "Websites"];
const TICKER_HTML = `<div class="iht" aria-hidden="true"><div class="iht-track">${Array.from({ length: 6 }, () => TICKER_WORDS.map((w) => `<span>${w}</span><i>✕</i>`).join("")).join("")}</div></div>`;

const TEAM_LINK = `<div class="ihmb-team"><a href="/teardown/admin" rel="nofollow">Team</a></div>`;

// Movement. Everything here is optional: if it fails, or the visitor has asked their device for
// reduced motion, the page is simply still and every piece of work is still reachable.
const MOTION_SCRIPT = `<script>
(function(){
  try{
    var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var wide = window.matchMedia ? matchMedia("(min-width: 900px)") : { matches: false };
    var h1 = document.querySelector("section.hero h1");
    var work = document.getElementById("work");
    var rows = Array.prototype.slice.call(document.querySelectorAll(".ihw-row"));
    var ticker = document.querySelector(".iht-track");
    var ticking = false;

    // The case-study cards only pin and stack when every card fits on screen, so nothing is cut off.
    function fitStack(){
      if (!work) return;
      var tallest = 0;
      work.querySelectorAll(".case").forEach(function(c){ tallest = Math.max(tallest, c.offsetHeight); });
      work.classList.toggle("ihw-stack", !calm && wide.matches && tallest > 0 && tallest + 98 + 32 + 40 <= window.innerHeight);
    }
    function frame(){
      ticking = false;
      var vh = window.innerHeight;
      if (h1 && !calm) h1.classList.toggle("ihmb-loved", window.scrollY > 60);
      if (ticker && !calm) ticker.style.transform = "translate3d(" + (-(window.scrollY * 0.35) % (ticker.scrollWidth / 6)).toFixed(1) + "px,0,0)";
      // Each row travels its whole length while it is on screen, so the first and last pieces both get seen.
      rows.forEach(function(row, i){
        var view = row.querySelector(".ihw-view"), track = row.querySelector(".ihw-track");
        var extra = track.scrollWidth - view.clientWidth + 2 * parseFloat(getComputedStyle(view).paddingLeft || 0);
        var on = !calm && wide.matches && extra > 0;
        row.classList.toggle("moving", on);
        if (!on) { track.style.transform = ""; return; }
        var r = view.getBoundingClientRect();
        var start = vh * 0.92, end = Math.max(110, (vh - r.height) / 2 - 40);
        var p = (start - r.top) / (start - end); p = p < 0 ? 0 : p > 1 ? 1 : p;
        if (i % 2) p = 1 - p;
        track.style.transform = "translate3d(" + (-extra * p).toFixed(1) + "px,0,0)";
      });
    }
    function onScroll(){ if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", function(){ fitStack(); onScroll(); });
    window.addEventListener("load", function(){ fitStack(); frame(); });
    fitStack(); frame();

    // Click a piece to see it full size; arrows step through every piece.
    var box = document.querySelector(".ihw-box"), tiles = Array.prototype.slice.call(document.querySelectorAll(".ihw-tile")), at = 0;
    if (box && box.showModal && tiles.length) {
      var big = box.querySelector("img"), cap = box.querySelector("figcaption");
      var show = function(n){
        at = (n + tiles.length) % tiles.length;
        var t = tiles[at], small = t.querySelector("img");
        big.src = t.getAttribute("data-full"); big.alt = small.alt;
        cap.textContent = t.getAttribute("data-cap");
      };
      tiles.forEach(function(t, n){ t.addEventListener("click", function(){ show(n); if (!box.open) box.showModal(); }); });
      box.querySelector(".ihw-x").addEventListener("click", function(){ box.close(); });
      box.querySelector(".ihw-prev").addEventListener("click", function(){ show(at - 1); });
      box.querySelector(".ihw-next").addEventListener("click", function(){ show(at + 1); });
      box.addEventListener("click", function(e){ if (e.target === box) box.close(); });
      box.addEventListener("keydown", function(e){ if (e.key === "ArrowLeft") show(at - 1); if (e.key === "ArrowRight") show(at + 1); });
    }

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
// The turnaround each card on the main site shows. A package whose promise in src/packages.js reads
// differently ("3 to 5 business days") has its card and captions brought in line.
const OLD_DAYS = { logo: 3, "brand-kit": 5, "ad-pack": 3, "content-kit": 5, website: 7, everything: 10 };
const oldDaysLabel = (pkg) => `${OLD_DAYS[pkg.slug]} days`;
function swapDays(text, pkg) {
  if (!OLD_DAYS[pkg.slug] || pkg.daysLabel === oldDaysLabel(pkg)) return text;
  return text.replace(new RegExp(`(^|[^0-9])${OLD_DAYS[pkg.slug]} days\\b`, "g"), `$1${pkg.daysLabel}`);
}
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
    card = swapDays(card, button.pkg);
    out += html.slice(cursor, from) + card
      + `href="/teardown/order?package=${button.pkg.slug}" data-ihmb-order="${button.pkg.slug}"`;
    cursor = button.end;
  });
  out += html.slice(cursor);

  // Mentions outside the cards, such as the "Logo Fix · $249 · 3 days" caption under the before/after slider.
  for (const pkg of PACKAGES) {
    const name = pkg.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (OLD_DAYS[pkg.slug] && pkg.daysLabel !== oldDaysLabel(pkg)) {
      out = out.replace(new RegExp(`(${name}\\s*(?:·|&middot;|&#183;)\\s*\\$[0-9,]+\\s*(?:·|&middot;|&#183;)\\s*)${OLD_DAYS[pkg.slug]} days\\b`, "g"), `$1${pkg.daysLabel}`);
    }
    const old = OLD_PRICES[pkg.slug];
    if (old === pkg.price) continue;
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
  const closing = { p: 0, a: 0 };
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
    .on("section#how", { element(el) { el.before(TICKER_HTML, { html: true }); } })
    // The closing section: the order form is on this page, so it sends people to the packages
    // instead of promising to email a link.
    .on("section#order h2", { element(el) { el.setInnerContent(`Done hating?<br><span class="ihmb-hl">Start fixing.</span>`, { html: true }); } })
    .on("section#order p", { element(el) { if (closing.p++ === 0) el.setInnerContent("Pick a fix and answer a few questions right here. No meetings needed. We get to work.", { html: true }); else el.remove(); } })
    .on("section#order a", { element(el) { if (closing.a++ === 0) { el.setAttribute("href", "#services"); el.setInnerContent(`Pick your fix <span aria-hidden="true">\u2192</span>`, { html: true }); } else el.remove(); } })
    .on("footer", { element(el) { el.append(TEAM_LINK, { html: true }); } })
    .on("body", { element(el) { el.append(widgets.body + MOTION_SCRIPT, { html: true }); } })
    .transform(res);

  if (!preview) return out;
  const previewHeaders = new Headers(out.headers);
  previewHeaders.set("x-robots-tag", "noindex, nofollow");
  previewHeaders.set("cache-control", "no-store");
  return new Response(out.body, { status: out.status, headers: previewHeaders });
}
