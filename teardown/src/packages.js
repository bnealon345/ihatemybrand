// The offers on ihatemybrand.com: prices, what each one includes, and what we need from a client
// to do the job without a meeting. This is the one place to change a price, a deliverable or an
// intake question. The order pop-up, the "Break it down" section, the guide chatbot, the homepage
// price edits, the lead-scoring prompt and the back office all read from here.

const money = (n) => "$" + Number(n).toLocaleString("en-US");

// The Website comes in two sizes. Both prices live here.
const WEBSITE_PRICE = 749;
export const FIVE_PAGE_PRICE = 1199;
const ONE_PAGE = `One page (${money(WEBSITE_PRICE)})`;
const FIVE_PAGES = `Five pages (${money(FIVE_PAGE_PRICE)})`;

// Questions every order answers. `hint` tells the client what a useful answer looks like,
// because nobody is going to be on a call to ask a follow-up.
const BASICS = [
  { key: "does", label: "What does your business do?", type: "textarea", required: true, max: 600,
    hint: "Two sentences, the way you'd say it to a stranger. What you sell and who buys it." },
  { key: "customers", label: "Who are your customers?", type: "textarea", required: true, max: 600,
    hint: "Be specific. \"Homeowners in Central Jersey with older houses\" beats \"everyone\"." },
  { key: "feel", label: "Three words for how it should feel", type: "text", required: true, max: 120,
    hint: "For example: bold, friendly, expensive. These steer every design choice we make." },
  { key: "likes", label: "Brands or sites you like (links)", type: "textarea", max: 800,
    hint: "Two or three is plenty. Tell us what you like about each. They don't have to be in your industry." },
  { key: "hates", label: "What do you hate about what you have now?", type: "textarea", required: true, max: 800,
    hint: "Be blunt. This is the single most useful answer on the form." },
];

const LOGO_FIELDS = [
  { key: "exactName", label: "The name exactly as it should appear", type: "text", required: true, max: 120,
    hint: "Spelling, capitals and spacing matter. Include \"LLC\" or \"& Co.\" only if you want it in the logo." },
  { key: "tagline", label: "Tagline, if you have one", type: "text", max: 160, hint: "Leave blank if you don't. We won't invent one." },
  { key: "logoStyle", label: "What kind of logo?", type: "choice", options: ["Just the name (wordmark)", "Symbol plus name", "Badge or emblem", "Initials", "You pick"], required: true,
    hint: "Not sure? Choose \"You pick\" and we'll show you three different directions." },
  { key: "colors", label: "Colors to keep or avoid", type: "text", max: 200,
    hint: "For example: keep our navy, no red. Leave blank to give us free rein." },
  { key: "whereUsed", label: "Where will people see it most?", type: "text", max: 200,
    hint: "Truck, storefront sign, Instagram, packaging, shirts. It changes how we draw it." },
];

const BRAND_FIELDS = [
  { key: "existing", label: "Anything we must keep?", type: "textarea", max: 500,
    hint: "A color, a font, the logo itself. If nothing is sacred, say so." },
  { key: "socials", label: "Where do you post?", type: "multi", options: ["Instagram", "Facebook", "TikTok", "LinkedIn", "YouTube", "X", "Nowhere yet"],
    hint: "Your 10 social templates are sized for the places you pick." },
];

const AD_FIELDS = [
  { key: "platforms", label: "Where will the ads run?", type: "multi", options: ["Meta (Facebook and Instagram)", "Google", "LinkedIn"], required: true,
    hint: "We size every ad for the platforms you pick." },
  { key: "offer", label: "What are the ads selling?", type: "textarea", required: true, max: 600,
    hint: "One offer works best. Include the price or deal and any deadline. \"$99 AC tune-up through June\" is perfect." },
  { key: "landing", label: "Where does a click go?", type: "text", required: true, max: 300,
    hint: "The page link. If you don't have one yet, say so." },
  { key: "mustSay", label: "Anything the ads must say or can't say?", type: "textarea", max: 500,
    hint: "License numbers, legal lines, words your industry bans, claims you can't make." },
];

const CONTENT_FIELDS = [
  { key: "platforms", label: "Where do you post?", type: "multi", options: ["Instagram", "Facebook", "TikTok", "LinkedIn", "X"], required: true,
    hint: "Templates and captions are written for these." },
  { key: "handles", label: "Links to your accounts", type: "textarea", max: 500, hint: "So we can see what you've posted and how it did." },
  { key: "voice", label: "How do you talk to customers?", type: "textarea", required: true, max: 700,
    hint: "Paste a caption or email you wrote that sounds like you. We match it so the 10 captions don't sound like a robot." },
  { key: "topics", label: "What should the posts be about?", type: "textarea", required: true, max: 700,
    hint: "Services to push, questions customers always ask, promotions coming up, things you're proud of." },
];

const WEBSITE_FIELDS = [
  { key: "size", label: "Which size?", type: "choice", options: [ONE_PAGE, FIVE_PAGES], required: true,
    hint: "One page covers most small businesses: what you do, proof, and how to reach you." },
  { key: "domain", label: "Do you own a domain name?", type: "choice", options: ["Yes", "No, I need one", "Not sure"], required: true,
    hint: "The address people type, like yourbrand.com. If yes, tell us where you bought it in the next box." },
  { key: "domainWhere", label: "Domain name and where it's registered", type: "text", max: 200, hint: "For example: joesplumbing.com at GoDaddy. Never send us a password here." },
  { key: "goal", label: "The one thing a visitor should do", type: "text", required: true, max: 200,
    hint: "Call, book, buy, request a quote. One. The whole page is built to get that." },
  { key: "sections", label: "What needs to be on it?", type: "textarea", required: true, max: 800,
    hint: "Services, prices, about, reviews, gallery, FAQ, contact. List them in rough order of importance." },
  { key: "copy", label: "Who writes the words?", type: "choice", options: ["You write it from my answers", "I'll send my own text"], required: true,
    hint: "Most people let us write it. If you're sending text, upload it below." },
  { key: "contact", label: "Phone, email, address and hours to show", type: "textarea", required: true, max: 500, hint: "Exactly as they should appear on the site." },
];

const KICKOFF = {
  key: "kickoff", label: "How do you want to start?", type: "choice", required: true,
  options: ["Just start. No call needed", "A 20-minute video call first", "Meet in person (New Jersey and NYC area)"],
  hint: "This is our biggest job, so a kickoff is on us if you want one. If you pick a call or a visit, we'll email you times.",
};
const KICKOFF_TIMES = { key: "kickoffTimes", label: "Good days and times for a call or visit", type: "text", max: 200, hint: "Only if you picked a call or a visit. Include your town for a visit." };

const FILES_HINTS = {
  logo: "Your current logo (any format), and anything you've sketched or saved as inspiration.",
  "brand-kit": "Your current logo, past designs, anything with your colors or fonts on it.",
  "ad-pack": "Your logo, product or job photos, and any ads you've run before.",
  "content-kit": "Your logo and 10 to 20 photos of your work, team, products or place.",
  website: "Your logo, photos, and any text you want on the site.",
  everything: "Your logo, photos of your work, team and place, old ads, and any text you want used.",
};

// `doneIn` is the wording of the promise. Most packages are a flat number of days; a few are a range.
const RANGE_3_5 = "3 to 5 business days";
const STEPS = (days, draftDay, doneIn = `${days} days`) => [
  { title: "You order", text: "Fill in the form. It takes about five minutes. No call." },
  // Shown when checkout is on. The "invoice" wording is used until Stripe is connected.
  { title: "You pay", text: "One flat price at secure checkout. Work starts right away.",
    invoice: { title: "We invoice", text: "You get one flat-price invoice by email. Work starts the day it's paid." } },
  // A package with a range instead of a fixed day count promises no draft day (pass null).
  { title: draftDay ? `First draft by day ${draftDay}` : "First draft, then your changes", text: "You see real work, not a mood board." },
  { title: `Done in ${doneIn}`, text: "One round of changes is included. Then the final files are yours." },
];

export const PACKAGES = [
  {
    slug: "logo", name: "Logo Fix", price: 249, days: 5, daysLabel: RANGE_3_5, cta: "Fix my logo",
    for: "For a logo you don't like.",
    gets: ["3 different logo directions to choose from", "1 round of changes on the one you pick", "Final files in SVG, PNG and PDF", "Light and dark versions"],
    steps: STEPS(5, null, RANGE_3_5),
    examples: ["3 logo directions", "Light and dark versions", "The logo in use"],
    fields: [...BASICS, ...LOGO_FIELDS],
  },
  {
    slug: "brand-kit", name: "Brand Kit", price: 349, days: 5, cta: "Fix my brand",
    for: "For a brand that looks different everywhere.",
    gets: ["Everything in Logo Fix", "Your colors, with the exact codes", "Your fonts, and when to use each", "A 1-page brand guide anyone can follow", "10 social templates you can edit"],
    steps: STEPS(5, 3),
    examples: ["1-page brand guide", "Color and font sheet", "Social templates"],
    fields: [...BASICS, ...LOGO_FIELDS, ...BRAND_FIELDS],
  },
  {
    slug: "ad-pack", name: "Ad Pack", price: 299, days: 5, daysLabel: RANGE_3_5, cta: "Fix my ads",
    for: "For ads that get ignored.",
    gets: ["10 static ads", "Sized for Meta, Google and LinkedIn", "2 headline versions of each, so you can test", "Files ready to upload"],
    steps: STEPS(5, null, RANGE_3_5),
    examples: ["A set of 10 ads", "The same ad in 3 sizes", "Two headline versions"],
    fields: [...BASICS, ...AD_FIELDS],
  },
  {
    slug: "content-kit", name: "Content Kit", price: 399, days: 5, daysLabel: RANGE_3_5, cta: "Fix my content",
    for: "For when you never know what to post.",
    gets: ["10 branded post templates", "10 captions written in your voice", "Ready to schedule: 10 posts, done"],
    steps: STEPS(5, null, RANGE_3_5),
    examples: ["10 posts, laid out", "Post templates", "Captions in your voice"],
    fields: [...BASICS, ...CONTENT_FIELDS],
  },
  {
    slug: "website", name: "Website", price: WEBSITE_PRICE, days: 7, cta: "Fix my website",
    for: "For a site that looks ten years old.",
    gets: ["A new one-page site", "Built for phones first, and fast", "Yours to keep. No monthly fee to us"],
    // Shown under the list as a side note, not as something included.
    note: `Need more than one page? A five-page site is ${money(FIVE_PAGE_PRICE)}. You pick the size in the form.`,
    steps: STEPS(7, 4),
    examples: ["A one-page site, top to bottom", "The same site on a phone", "Before and after"],
    fields: [...BASICS, ...WEBSITE_FIELDS],
    // Price shown and saved when the client picks the bigger size.
    optionPrices: { field: "size", prices: { [FIVE_PAGES]: FIVE_PAGE_PRICE } },
  },
  {
    slug: "everything", name: "I Hate Everything", price: 1499, days: 10, cta: "Fix all of it",
    for: "The full overhaul. One team, one timeline.",
    gets: ["Brand Kit: logo, colors, fonts, guide, 10 templates", "Ad Pack: 10 ads in every size", "Content Kit: 10 posts and 10 captions", "A new one-page website", "A kickoff call or visit if you want one"],
    steps: [
      { title: "You order", text: "One form covers all four pieces, about ten minutes. Then you pay one flat price at secure checkout.",
        invoice: { title: "You order", text: "One form covers all four pieces. About ten minutes. Then we email one flat-price invoice." } },
      { title: "Kickoff, your call", text: "Start right away, or take a 20-minute call or an in-person visit first. On us." },
      { title: "Brand first, by day 4", text: "Logo, colors and fonts get approved before anything else is built on them." },
      { title: "Done in 10 days", text: "Ads, content and the website follow. One round of changes on each. All files are yours." },
    ],
    examples: ["The full brand, start to finish", "Ads and posts in the new look", "The new website"],
    fields: [
      KICKOFF, KICKOFF_TIMES, ...BASICS, ...LOGO_FIELDS,
      { key: "socials", label: "Where do you post and advertise?", type: "multi", options: ["Instagram", "Facebook", "TikTok", "LinkedIn", "Google", "X"], required: true, hint: "Templates, posts and ads are sized for these." },
      AD_FIELDS[1],
      CONTENT_FIELDS[2],
      CONTENT_FIELDS[3],
      ...WEBSITE_FIELDS.filter((f) => f.key !== "size"),
    ],
  },
];

for (const p of PACKAGES) {
  p.priceLabel = money(p.price);
  // How long it takes, as the client reads it. `days` stays a number: the longest it can take.
  p.daysLabel = p.daysLabel || `${p.days} days`;
  p.filesHint = FILES_HINTS[p.slug];
}

// What the Everything bundle saves over buying its four pieces one by one.
const piece = (slug) => PACKAGES.find((p) => p.slug === slug).price;
export const BUNDLE_SAVING = piece("brand-kit") + piece("ad-pack") + piece("content-kit") + piece("website") - piece("everything");

export const EXTRA_ROUND = 99;

export function findPackage(value) {
  const needle = String(value || "").trim().toLowerCase();
  if (!needle) return null;
  return PACKAGES.find((p) => p.slug === needle || p.name.toLowerCase() === needle) || null;
}

/** The price for this order, allowing for a size option (the five-page website). */
export function priceFor(pkg, answers = {}) {
  const extra = pkg.optionPrices;
  const picked = extra ? extra.prices[String(answers[extra.field] || "")] : null;
  return picked || pkg.price;
}

export { money };

/** A package's "how it goes" steps, worded for checkout or, until Stripe is connected, for an emailed invoice. */
export function stepsFor(pkg, checkout) {
  return pkg.steps.map((s) => {
    const use = !checkout && s.invoice ? s.invoice : s;
    return { title: use.title, text: use.text };
  });
}

/** The catalog as the browser needs it. Nothing private is in here. */
export function publicCatalog({ checkout = false } = {}) {
  return PACKAGES.map((p) => ({
    slug: p.slug, name: p.name, price: p.price, priceLabel: p.priceLabel, days: p.days, daysLabel: p.daysLabel, cta: p.cta, for: p.for,
    gets: p.gets, note: p.note || null, steps: stepsFor(p, checkout), examples: p.examples, fields: p.fields, filesHint: p.filesHint,
    optionPrices: p.optionPrices || null,
  }));
}
