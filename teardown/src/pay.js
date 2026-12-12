// Checkout: the client pays the flat price on Stripe's hosted page right after sending the brief.
//
//   GET  /teardown/order/pay?order=<id>&k=<key>     start (or restart) checkout for an order; also the link to send a client
//   GET  /teardown/order/thanks?order=<id>&session_id=...   where Stripe sends them back after paying
//   POST /teardown/api/stripe-webhook               Stripe tells us a payment went through
//
// Needs two secrets on the Worker: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET. Until the first one
// is set, checkout is off and the order form ends with "we'll email your invoice" instead.
// Card details never touch this Worker: Stripe's page collects them.
//
// An order is marked paid from whichever arrives first, the webhook or the client landing on the
// thanks page. Both check with Stripe, and marking paid twice does nothing the second time.

import { findPackage, money } from "./packages.js";
import { getOrder, isId, orderNumber, markOrderPaid, setPaySession } from "./orders.js";
import { getSettings, logEvent, DEFAULT_SETTINGS } from "./leads.js";
import { sendAlert } from "./notify.js";
import { PAGE_CSS } from "./order-ui.js";

const STRIPE = "https://api.stripe.com/v1";
const ADMIN = "https://ihatemybrand.com/teardown/admin";
const SIGNATURE_TOLERANCE_SECONDS = 300;

export const checkoutOn = (env) => Boolean(env.STRIPE_SECRET_KEY);

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function stripe(env, method, path, params) {
  const res = await fetch(STRIPE + path, {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      ...(params ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: params ? new URLSearchParams(params).toString() : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Stripe said ${res.status}: ${String(data?.error?.message || "no message").slice(0, 200)}`);
  return data;
}

/** The link that starts checkout for an order. Safe to email to the client: it only lets them pay. */
export function payLink(order, origin = "https://ihatemybrand.com") {
  return `${origin}/teardown/order/pay?order=${order.id}&k=${order.pay_key}`;
}

/** Opens a Stripe Checkout page for the order and returns its address. Throws if Stripe refuses. */
export async function createCheckout(env, order, origin) {
  const pkg = findPackage(order.package);
  const session = await stripe(env, "POST", "/checkout/sessions", {
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(order.price * 100),
    "line_items[0][price_data][product_data][name]": `${order.package_name} for ${order.business}`.slice(0, 250),
    "line_items[0][price_data][product_data][description]": `I Hate My Brand order ${orderNumber(order)}${pkg ? `. Done in ${pkg.daysLabel} from payment.` : ""}`,
    customer_email: order.email,
    client_reference_id: order.id,
    "metadata[order_id]": order.id,
    "metadata[order_number]": orderNumber(order),
    "payment_intent_data[description]": `${orderNumber(order)} ${order.package_name}: ${order.business}`.slice(0, 250),
    "payment_intent_data[metadata][order_id]": order.id,
    success_url: `${origin}/teardown/order/thanks?order=${order.id}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/teardown/order/thanks?order=${order.id}&cancelled=1`,
  });
  if (!session?.url) throw new Error("Stripe returned no checkout address.");
  await setPaySession(env.DB, order.id, session.id);
  return session.url;
}

/**
 * Records a payment Stripe has confirmed. `session` is a Checkout Session object fetched from, or
 * signed by, Stripe. Returns "paid", "already" or "ignored".
 */
async function settle(env, session, source) {
  const orderId = session?.client_reference_id || session?.metadata?.order_id;
  if (!isId(orderId) || session?.payment_status !== "paid") return "ignored";
  const order = await getOrder(env.DB, orderId);
  if (!order) return "ignored";
  const amount = Math.round(Number(session.amount_total || 0)) / 100;
  const ref = String(session.payment_intent || session.id || "").slice(0, 100);
  const first = await markOrderPaid(env.DB, order.id, { amount, ref });
  if (!first) return "already";

  await logEvent(env.DB, order.id, "paid", `Paid ${money(amount)} by card at checkout`, "stripe");
  if (amount !== order.price) {
    await logEvent(env.DB, order.id, "note", `Check this: the order is ${money(order.price)} but ${money(amount)} was paid.`, "system");
  }
  const settings = await getSettings(env.DB).catch(() => DEFAULT_SETTINGS);
  if (settings.alertTo) {
    const text = [
      `${order.name} at ${order.business} paid ${money(amount)} for ${order.package_name}.`,
      "",
      "The brief and their files are in the back office. Work can start.",
      order.kickoff && !/^just start/i.test(order.kickoff) ? `They asked for a kickoff: ${order.kickoff}` : "",
      "",
      `Open the order: ${ADMIN}/order/${order.id}`,
    ].filter((line, i, all) => line !== "" || all[i - 1] !== "").join("\n");
    const result = await sendAlert(env, settings.alertTo, {
      subject: `PAID ${orderNumber(order)}: ${order.package_name} (${money(amount)}) from ${order.business}`,
      text,
      html: `<div style="font:15px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0b1a33;white-space:pre-wrap">${esc(text)}</div>`,
    });
    if (!result.sent) await logEvent(env.DB, order.id, "alert", `Payment alert not sent: ${result.error}`);
  }
  console.log(`Order ${orderNumber(order)} paid via ${source}`);
  return "paid";
}

// ---------- webhook ----------

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");

function sameString(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Checks Stripe's signature header: "t=<unix seconds>,v1=<hmac-sha256 of 't.body'>". */
export async function validSignature(body, header, secret, now = Date.now()) {
  const parts = String(header || "").split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const given = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !given.length || !/^\d+$/.test(t)) return false;
  if (Math.abs(now / 1000 - Number(t)) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return given.some((sig) => sameString(sig, expected));
}

async function handleWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.DB) return new Response("Webhook is not set up.", { status: 503 });
  const body = await request.text();
  if (!(await validSignature(body, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET))) {
    return new Response("Bad signature.", { status: 400 });
  }
  let event;
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Bad body.", { status: 400 });
  }
  if (event?.type === "checkout.session.completed" || event?.type === "checkout.session.async_payment_succeeded") {
    await settle(env, event.data?.object, "webhook");
  }
  return new Response("ok");
}

// ---------- pages ----------

function page(title, inner, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} | I Hate My Brand</title>
<style>${PAGE_CSS}
.pay{max-width:640px;margin:6vh auto;padding:0 20px}
.pay-card{background:#fff;color:#0b1a33;border:4px solid #0b1a33;border-radius:26px;box-shadow:10px 10px 0 #e4ec66;padding:34px 30px;text-align:center}
.pay-card h1{font-size:34px;line-height:1.05;margin:10px 0 10px;font-weight:900}
.pay-card p{margin:0 0 14px;font-size:18px;color:#34425e}
.pay-card ol{text-align:left;margin:18px auto 0;max-width:440px;padding-left:22px;font-size:17px}
.pay-card li{margin-bottom:8px}
.pay-big{font-size:60px;line-height:1}
.pay-btn{display:inline-block;margin-top:10px;background:#0b1a33;color:#fff;text-decoration:none;font-weight:700;font-size:18px;border-radius:999px;padding:15px 28px}
.pay-card a.plain{color:#0b1a33}
</style></head><body class="ihx-page">
<header class="ihx-top"><a href="/">I <s>hate</s> love my brand</a><a href="/">Back to the site</a></header>
<main class="pay"><div class="pay-card">${inner}</div></main>
</body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}

const HELP = `<p>Stuck? Email <a class="plain" href="mailto:hello@ihatemybrand.com">hello@ihatemybrand.com</a> and a human will sort it out.</p>`;

async function handlePay(request, env) {
  const url = new URL(request.url);
  const id = url.searchParams.get("order");
  const order = env.DB && isId(id) ? await getOrder(env.DB, id) : null;
  // The key is what makes the link private to the client it was given to.
  if (!order || !order.pay_key || url.searchParams.get("k") !== order.pay_key) {
    return page("Order not found", `<h1>We can't find that order.</h1><p>The link may be incomplete.</p>${HELP}`, 404);
  }
  if (order.paid_at) return thanksPaid(order);
  if (order.status === "cancelled") return page("Order cancelled", `<h1>This order was cancelled.</h1>${HELP}`, 410);
  if (!checkoutOn(env)) return page("Checkout", `<h1>Online payment isn't switched on yet.</h1><p>We'll email your invoice for ${money(order.price)} instead.</p>${HELP}`, 503);
  try {
    return Response.redirect(await createCheckout(env, order, url.origin), 303);
  } catch (err) {
    console.error("Could not start checkout", err?.message || err);
    return page("Checkout", `<h1>Checkout didn't open.</h1><p>Your order ${esc(orderNumber(order))} is saved. Try again in a minute.</p><p><a class="pay-btn" href="${esc(url.pathname + url.search)}">Try again</a></p>${HELP}`, 502);
  }
}

function thanksPaid(order) {
  const pkg = findPackage(order.package);
  const kickoff = order.kickoff && !/^just start/i.test(order.kickoff);
  return page("You're in", `<div class="pay-big" aria-hidden="true">👍</div>
<h1>Paid. You're in.</h1>
<p>Order ${esc(orderNumber(order))}: ${esc(order.package_name)} for ${esc(order.business)}.</p>
<ol>
  <li>Your receipt is on its way to ${esc(order.email)}.</li>
  ${kickoff ? "<li>We'll email you times for your kickoff.</li>" : ""}
  <li>Work starts now. ${pkg ? `It's done in ${pkg.daysLabel}, and you'll see a first draft before that.` : ""}</li>
  <li>Thought of something else? Email <a class="plain" href="mailto:hello@ihatemybrand.com">hello@ihatemybrand.com</a> with your order number.</li>
</ol>`);
}

async function handleThanks(request, env) {
  const url = new URL(request.url);
  const id = url.searchParams.get("order");
  let order = env.DB && isId(id) ? await getOrder(env.DB, id) : null;
  if (!order) return page("Order not found", `<h1>We can't find that order.</h1>${HELP}`, 404);

  // Coming back from Stripe: ask Stripe directly whether this session was paid, and for which order.
  const sessionId = url.searchParams.get("session_id");
  if (!order.paid_at && checkoutOn(env) && /^cs_[A-Za-z0-9_]+$/.test(sessionId || "")) {
    try {
      const session = await stripe(env, "GET", `/checkout/sessions/${sessionId}`);
      if (session?.client_reference_id === order.id) {
        await settle(env, session, "return page");
        order = await getOrder(env.DB, order.id);
      }
    } catch (err) {
      console.error("Could not confirm payment on return", err?.message || err);
    }
  }
  if (order.paid_at) return thanksPaid(order);

  // Not paid: they backed out, or the bank is still deciding. The order is saved either way.
  // This page shows nothing private and has no pay button of its own: the pay link carries a key
  // that only the client's browser and the back office know.
  const cancelled = url.searchParams.get("cancelled") === "1";
  return page("Order saved", `<h1>${cancelled ? "Your order is saved, but not paid yet." : "We haven't seen the payment yet."}</h1>
<p>${cancelled ? "Nothing was charged. Use your browser's back button to return to checkout, or reply to us and we'll send a fresh payment link." : "If you just paid, give it a minute and refresh this page. Nothing is lost."}</p>${HELP}`);
}

/** Returns a Response for the payment routes, or null if the path isn't one of them. */
export async function handlePayRoutes(request, env, pathname) {
  if (pathname === "/teardown/api/stripe-webhook") {
    if (request.method !== "POST") return new Response("POST only.", { status: 405 });
    try {
      return await handleWebhook(request, env);
    } catch (err) {
      // A 500 makes Stripe try again later, which is what we want if the database blinked.
      console.error("Webhook failed", err?.stack || err);
      return new Response("Try again.", { status: 500 });
    }
  }
  if (pathname === "/teardown/order/pay" || pathname === "/teardown/order/thanks") {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed.", { status: 405 });
    try {
      return pathname.endsWith("/pay") ? await handlePay(request, env) : await handleThanks(request, env);
    } catch (err) {
      console.error("Payment page failed", err?.stack || err);
      return page("Something broke", `<h1>Something broke on our end.</h1><p>Your order is saved.</p>${HELP}`, 500);
    }
  }
  return null;
}
