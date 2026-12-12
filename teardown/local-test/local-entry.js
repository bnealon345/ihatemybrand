// Local testing only. Wraps the real Worker so it can run offline:
//   - the main site (the SITE service) is a stand-in homepage from home-fixture.html
//   - calls to Claude's API get a canned answer
// Nothing in src/ knows about this file.
import worker from "../src/index.js";
import fixture from "./fixture.js";

// A pretend Stripe: remembers the checkout sessions the Worker opens, and "pays" one when the
// test visits /__fake_stripe/pay?cs=<id>.
const sessions = new Map();
function fakeStripe(url, init) {
  const path = new URL(url).pathname;
  if (init?.method === "POST" && path === "/v1/checkout/sessions") {
    const p = new URLSearchParams(init.body);
    const id = "cs_test_" + (sessions.size + 1) + "abc";
    sessions.set(id, {
      id, client_reference_id: p.get("client_reference_id"), metadata: { order_id: p.get("metadata[order_id]") },
      amount_total: Number(p.get("line_items[0][price_data][unit_amount]")), payment_status: "unpaid", payment_intent: "pi_test_" + id,
      success_url: p.get("success_url").replace("{CHECKOUT_SESSION_ID}", id), customer_email: p.get("customer_email"),
      url: "http://localhost:8788/__fake_stripe/pay?cs=" + id,
    });
    return Response.json(sessions.get(id));
  }
  const found = sessions.get(path.split("/").pop());
  return found ? Response.json(found) : Response.json({ error: { message: "No such session" } }, { status: 404 });
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.startsWith("https://api.stripe.com/")) return fakeStripe(url, init);
  if (!url.startsWith("https://api.anthropic.com/")) return realFetch(input, init);
  const body = JSON.parse(init?.body || "{}");
  const last = body.messages[body.messages.length - 1].content;
  const text = /logo/i.test(last)
    ? "Sounds like the logo is only half of it. If it looks different everywhere you use it, you want the Brand Kit: $349, done in 5 days. Have your current logo file and three brands you like ready.\n\n[[package:brand-kit]]"
    : /video/i.test(last)
      ? "Not us, but our sister studio does. I Hate Social films and runs social for businesses around New Jersey and NYC: ihatesocial.com. Anything about your logo, site or posts I can help with?"
      : "Got it. What bugs you most right now: the logo, the website, or never knowing what to post?";
  return Response.json({ content: [{ type: "text", text }], echo: { turns: body.messages.length, systemHasPrices: body.system.includes("Brand Kit [brand-kit]: $349") } });
};

export default {
  fetch(request, env, ctx) {
    // The pretend main site: the homepage at "/", a plain page anywhere else.
    const site = { fetch: async (req) => new URL(req.url).pathname === "/"
      ? new Response(fixture, { headers: { "content-type": "text/html; charset=utf-8" } })
      : new Response("main site page " + new URL(req.url).pathname, { status: new URL(req.url).pathname === "/missing" ? 404 : 200, headers: { "content-type": "text/plain" } }) };
    const url = new URL(request.url);
    if (url.pathname === "/__fake_stripe/pay") {
      const session = sessions.get(url.searchParams.get("cs"));
      if (!session) return new Response("no such session", { status: 404 });
      session.payment_status = "paid";
      return Response.redirect(session.success_url, 303);
    }
    // Send the header x-no-checkout to see the site as it is before Stripe is connected.
    const stripeKeys = request.headers.get("x-no-checkout") ? {} : { STRIPE_SECRET_KEY: "sk_test_local", STRIPE_WEBHOOK_SECRET: "whsec_local" };
    return worker.fetch(request, { ...env, SITE: site, ANTHROPIC_API_KEY: "local-test", ...stripeKeys }, ctx);
  },
};
