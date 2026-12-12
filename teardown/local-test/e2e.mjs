// End-to-end check on a local copy of the Worker. Claude's API and the main site are both faked
// (test/local-entry.js), so nothing here touches the live site, the live database or the real API.
import assert from "node:assert/strict";

// Run against `cd local-test && npx wrangler dev --port 8788 --local` (see local-entry.js).
const base = process.env.BASE || "http://localhost:8788";
const J = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", origin: base, ...headers }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, ...(await r.json()) }));
const auth = { authorization: "Basic " + Buffer.from("ned:testpass").toString("base64") };
const admin = (path) => fetch(base + "/teardown/admin" + path, { headers: auth }).then((r) => r.text());

// homepage: prices, buttons, breakdown section, widget
const home = await (await fetch(base + "/")).text();
for (const s of ['<div class="price">$349</div>', '<div class="price">$749</div>', '<div class="price">$1,499</div>', "(5 pages: $1,199)", "You pay", 'data-ihmb-order="everything"', 'id="breakdown"', 'id="ihx-data"', "/teardown/order.css", 'id="teardown"']) assert.ok(home.includes(s), "home missing " + s);
assert.ok(home.indexOf('id="breakdown"') > home.indexOf('id="services"') && home.indexOf('id="breakdown"') < home.indexOf("Drag the hate away"), "breakdown sits right after pricing");
assert.ok(!home.includes("subject=Order"), "order buttons no longer open an email");
assert.ok(!home.includes("A brand studio"), "the small line above the headline is gone");
// links with tracking on the end get the same homepage; other addresses go to the main site untouched
const tracked = await (await fetch(base + "/?fbclid=abc&utm_source=ig")).text();
assert.ok(tracked.includes('id="breakdown"') && tracked.includes('<div class="price">$349</div>'));
assert.equal(await (await fetch(base + "/robots.txt")).text(), "main site page /robots.txt");
assert.equal((await fetch(base + "/missing")).status, 404);

// guide: two turns, suggestion, history rebuilt server-side
const g1 = await J("/teardown/api/guide", { message: "honestly I don't know, reach me at dana@joesplumbing.com", page: "/" });
assert.equal(g1.ok, true); assert.equal(g1.suggest, null);
const g2 = await J("/teardown/api/guide", { sessionId: g1.sessionId, message: "my logo looks cheap and nothing matches" });
assert.equal(g2.suggest, "brand-kit"); assert.ok(!g2.reply.includes("[["));
const big = await J("/teardown/api/guide", { sessionId: g1.sessionId, message: "x".repeat(900) });
assert.equal(big.status, 413);

// order tied to that chat, with a file
const o = await J("/teardown/api/order", {
  package: "brand-kit", name: "Dana Lopez", email: "dana@joesplumbing.com", business: "Joe's Plumbing", website: "https://www.joesplumbing.com/",
  chatId: g1.sessionId, filesLink: "https://drive.google.com/drive/folders/abc",
  answers: { does: "Residential plumbing in Middlesex County.", customers: "Homeowners with older houses.", feel: "reliable, fast, friendly", hates: "<b>Everything</b> looks like 2009.", exactName: "Joe's Plumbing", logoStyle: "You pick", socials: ["Instagram", "Facebook", "Myspace"] },
});
assert.equal(o.ok, true, JSON.stringify(o)); assert.equal(o.price, 349);

// checkout: pay link -> Stripe (faked) -> thanks page marks it paid
assert.ok(o.checkoutUrl.startsWith("/teardown/order/pay?order=" + o.orderId));
assert.equal((await fetch(base + `/teardown/order/pay?order=${o.orderId}&k=${o.orderId}`)).status, 404, "a wrong key opens nothing");
assert.ok((await (await fetch(base + `/teardown/order/thanks?order=${o.orderId}&cancelled=1`)).text()).includes("saved, but not paid yet"));
const toStripe = await fetch(base + o.checkoutUrl, { redirect: "manual" });
assert.equal(toStripe.status, 303);
const paidPage = await (await fetch(toStripe.headers.get("location"))).text();
assert.ok(paidPage.includes("Paid. You&#39;re in.") || paidPage.includes("Paid. You're in."), paidPage.slice(0, 300));
assert.ok((await (await fetch(base + o.checkoutUrl)).text()).includes("Paid."), "the pay link stops charging once paid");

// the five-page website costs its own price
const five = await J("/teardown/api/order", { package: "website", name: "Lee Park", email: "lee@parkdental.co", business: "Park Dental",
  answers: { does: "Family dentist.", customers: "Families nearby.", feel: "calm, clean, kind", hates: "It is slow.", size: "Five pages ($1,199)", domain: "Yes", goal: "Book", sections: "Services, team, contact", copy: "You write it from my answers", contact: "555-0100" } });
assert.equal(five.price, 1199);

// webhook: signed event marks an order paid once; a bad signature is refused
const { createHmac } = await import("node:crypto");
const cs = new URL((await fetch(base + five.checkoutUrl, { redirect: "manual" })).headers.get("location")).searchParams.get("cs");
const event = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: cs, client_reference_id: five.orderId, payment_status: "paid", amount_total: 119900, payment_intent: "pi_test_hook" } } });
const sign = (body, secret) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`; };
const hook = (body, sig) => fetch(base + "/teardown/api/stripe-webhook", { method: "POST", headers: { "stripe-signature": sig }, body });
assert.equal((await hook(event, sign(event, "whsec_wrong"))).status, 400);
assert.equal((await hook(event, sign(event, "whsec_local"))).status, 200);
assert.equal((await hook(event, sign(event, "whsec_local"))).status, 200, "a repeat is accepted quietly");
const fiveAdmin = await admin("/order/" + five.orderId);
assert.equal((fiveAdmin.match(/Paid \$1,199 by card at checkout/g) || []).length, 1, "payment is recorded once");
assert.ok(fiveAdmin.includes("pi_test_hook"));

// before Stripe is connected the form promises an invoice and returns no checkout link
const plain = await J("/teardown/api/order", { package: "ad-pack", name: "No Checkout", email: "nc@example.com", business: "Invoice Co",
  answers: { does: "x", customers: "y", feel: "z", hates: "w", platforms: ["Google"], offer: "o", landing: "none yet" } }, { "x-no-checkout": "1" });
assert.equal(plain.checkoutUrl, null);
assert.ok((await (await fetch(base + "/teardown/order", { headers: { "x-no-checkout": "1" } })).text()).includes("We invoice"));
await J("/teardown/admin/api/order", { id: plain.orderId, isTest: true }, auth);
const up = await fetch(`${base}/teardown/api/order-file?order=${o.orderId}&token=${o.uploadToken}&name=old-logo.png`, { method: "POST", headers: { "content-type": "image/png", origin: base }, body: new Uint8Array(2048) });
assert.equal(up.status, 200);
const missing = await J("/teardown/api/order", { package: "logo", name: "A", email: "a@b.co", business: "B", answers: {} });
assert.equal(missing.status, 400); assert.equal(missing.field, "does");
const bot = await J("/teardown/api/order", { package: "logo", company_url: "http://spam" });
assert.equal(bot.number, "#0000");

// a second, bigger order that asks for a kickoff
const o2 = await J("/teardown/api/order", {
  package: "everything", name: "Marcus Reed", email: "marcus@reedfitness.co", business: "Reed Fitness", phone: "908-555-0142",
  answers: { kickoff: "Meet in person (New Jersey and NYC area)", kickoffTimes: "Tue or Thu after 2, Metuchen", does: "Small-group strength gym.", customers: "Adults 35 to 60 near Metuchen.", feel: "strong, welcoming, no-nonsense", hates: "Every flyer looks different.", exactName: "Reed Fitness", logoStyle: "Symbol plus name", socials: ["Instagram", "Facebook"], offer: "Two free classes in January.", voice: "Short, direct, a little funny.", topics: "Member wins, class times, form tips.", domain: "Yes", goal: "Book a free class", sections: "Classes, coaches, prices, reviews, contact", copy: "You write it from my answers", contact: "908-555-0142, 12 Main St, Metuchen" },
});
assert.equal(o2.price, 1499);
await J("/teardown/admin/api/order", { id: o2.orderId, status: "paid", owner: "ned" }, auth);
await J("/teardown/admin/api/order-note", { id: o2.orderId, detail: "Invoice paid by card. Kickoff set for Thursday 3pm." }, auth);

// a second chat with no order
const g3 = await J("/teardown/api/guide", { message: "do you guys do video?" });
assert.equal(g3.ok, true);

// back office
const orders = await admin("/orders");
assert.ok(orders.includes("Joe&#39;s Plumbing") && orders.includes("#1001") && orders.includes("Wants a kickoff"));
const detail = await admin("/order/" + o.orderId);
assert.ok(detail.includes("&lt;b&gt;Everything&lt;/b&gt; looks like 2009."), "answers are escaped");
assert.ok(detail.includes("Instagram, Facebook") && !detail.includes("Myspace"), "only real options are kept");
assert.ok(detail.includes("old-logo.png") && detail.includes("Read their chat with the guide"));
assert.ok(detail.includes("Paid $349 by card at checkout") && detail.includes("Paid: start work"), "the brand kit order is marked paid");
const chats = await admin("/chats");
assert.ok(chats.includes("Joe&#39;s Plumbing") && chats.includes("Live now") && chats.includes("do you guys do video?"));
const chat = await admin("/chat/" + g1.sessionId);
assert.ok(chat.includes("my logo looks cheap") && chat.includes("Guide (AI)") && chat.includes("#1001"));
const leads = await admin("");
assert.ok(leads.includes("What needs you") && leads.includes("not paid yet"));
assert.ok((await admin("/settings")).includes("Turn the chatbot off"));
const off = await J("/teardown/admin/api/settings", { guidePaused: true }, auth);
assert.equal(off.settings.guidePaused, true);
assert.equal((await J("/teardown/api/guide", { message: "hi" })).status, 503);
await J("/teardown/admin/api/settings", { guidePaused: false }, auth);
assert.equal((await fetch(base + "/teardown/admin/chats")).status, 401);
assert.equal((await fetch(base + "/teardown/admin/api/order", { method: "POST", headers: { ...auth, "content-type": "application/json", origin: "https://evil.example" }, body: "{}" })).status, 403);

console.log("e2e: all checks passed");
console.log(JSON.stringify({ order: o.orderId, order2: o2.orderId, chat: g1.sessionId }));
