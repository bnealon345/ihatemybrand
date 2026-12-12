// Back office pages for orders and for the guide chatbot's conversations.
//
//   GET  /teardown/admin/orders            every order: who, what, how much, where it stands
//   GET  /teardown/admin/order/<id>        one order: the client's full brief, files, trail
//   GET  /teardown/admin/order-file/<id>   download a file a client attached
//   GET  /teardown/admin/chats             every conversation with the guide, live ones first
//   GET  /teardown/admin/chat/<id>         one conversation, message by message
//   POST /teardown/admin/api/order         { id, status?, owner?, notes?, isTest? }
//   POST /teardown/admin/api/order-note    { id, detail }
//
// Sign-in and the same-origin check happen in admin.js before anything here runs.

import { PACKAGES, findPackage, money } from "./packages.js";
import {
  ORDER_STATUSES, ORDER_STATUS_LABELS, ORDER_STATUS_SHORT, LIVE_MINUTES, isId, orderNumber,
  listOrders, orderStats, getOrder, updateOrder, listOrderFiles, getOrderFile,
  listChats, chatStats, getChat, listChatMessages, navCounts,
} from "./orders.js";
import { listEvents, logEvent, getLead } from "./leads.js";
import { PRIVATE_HEADERS, text, json, page, esc, cap, clip, safeLink, when, ago, shell } from "./admin-ui.js";
import { checkoutOn, payLink } from "./pay.js";

const BASE = "/teardown/admin";

/** The numbers for the "What needs you" boxes on the first page. Never throws. */
export async function needsYou(db) {
  try {
    const [orders, chats] = await Promise.all([orderStats(db), chatStats(db)]);
    return { newOrders: orders.statuses.new, working: orders.working, liveChats: chats.live, chatsToday: chats.day };
  } catch (err) {
    console.error("Could not load what needs you", err?.message || err);
    return { newOrders: 0, working: 0, liveChats: 0, chatsToday: 0 };
  }
}

const SCRIPT = `
(function () {
  var toast = document.getElementById("toast"), timer;
  function say(msg, bad) {
    toast.textContent = msg; toast.className = bad ? "bad" : ""; toast.hidden = false;
    clearTimeout(timer); timer = setTimeout(function () { toast.hidden = true; }, bad ? 5000 : 1600);
  }
  function send(path, body) {
    return fetch("/teardown/admin/api/" + path, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok || !data.ok) throw new Error(data.error || "That didn't work.");
        return data;
      });
    });
  }
  var onOrderPage = document.body.getAttribute("data-page") === "order";
  document.addEventListener("change", function (e) {
    var field = e.target.getAttribute("data-order-field"), row = e.target.closest("[data-order]");
    if (!field || !row) return;
    var body = { id: row.getAttribute("data-order") };
    body[field] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    send("order", body).then(function () {
      say("Saved");
      if (onOrderPage || field === "isTest") setTimeout(function () { location.reload(); }, 500);
    }).catch(function (err) { say(err.message, true); });
  });
  document.addEventListener("click", function (e) {
    if (e.target.id !== "addnote") return;
    var input = document.getElementById("notetext"), holder = e.target.closest("[data-order]");
    if (!input.value.trim()) { say("Type something first.", true); return; }
    send("order-note", { id: holder.getAttribute("data-order"), detail: input.value })
      .then(function () { location.reload(); }).catch(function (err) { say(err.message, true); });
  });
  // Pages with a "live" block refresh it on their own, so a chat can be watched as it happens.
  var live = document.getElementById("live");
  if (live) setInterval(function () {
    if (document.hidden) return;
    fetch(location.href, { headers: { accept: "text/html" } }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
      if (!html) return;
      var fresh = new DOMParser().parseFromString(html, "text/html").getElementById("live");
      if (!fresh || fresh.innerHTML === live.innerHTML) return;
      var atBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 120;
      live.innerHTML = fresh.innerHTML;
      if (atBottom && live.hasAttribute("data-follow")) window.scrollTo(0, document.body.scrollHeight);
    }).catch(function () {});
  }, 8000);
})();
`;

const pill = (status) => `<span class="pill ${esc(status)}">${esc(ORDER_STATUS_SHORT[status] || status)}</span>`;

function statusSelect(row) {
  return `<select data-order-field="status" aria-label="Status of order ${esc(orderNumber(row))}">${ORDER_STATUSES.map(
    (s) => `<option value="${s}"${s === row.status ? " selected" : ""}>${esc(ORDER_STATUS_LABELS[s])}</option>`,
  ).join("")}</select>`;
}

function ownerSelect(row, owners) {
  const list = [...new Set([...owners, ...(row.owner ? [row.owner] : [])])];
  return `<select data-order-field="owner" aria-label="Who is doing order ${esc(orderNumber(row))}"><option value="">Nobody yet</option>${list
    .map((o) => `<option value="${esc(o)}"${o === row.owner ? " selected" : ""}>${esc(cap(o))}</option>`).join("")}</select>`;
}

function parseAnswers(row) {
  try {
    const parsed = JSON.parse(row.answers_json || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const wantsMeeting = (row) => Boolean(row.kickoff) && !/^just start/i.test(row.kickoff);

// ---------- orders ----------

function ordersQuery(filters, changes = {}) {
  const merged = { ...filters, ...changes };
  const params = new URLSearchParams();
  if (merged.status) params.set("status", merged.status);
  if (merged.q) params.set("q", merged.q);
  if (merged.tests) params.set("tests", "1");
  const s = params.toString();
  return s ? "?" + s : "";
}

function renderOrders({ rows, stats, filters, me, owners, counts }) {
  const tab = (status, label, count) =>
    `<a class="tab${!filters.tests && (filters.status || "") === status ? " on" : ""}" href="${BASE}/orders${ordersQuery({ q: filters.q }, { status })}">${esc(label)} <span>${count}</span></a>`;
  const body = `
<h2 class="sectionhead">Orders</h2>
<p class="muted sectionsub">Every order placed through the site. A client fills in the brief and pays at checkout, the order turns to Paid on its own, and the status here tracks it to delivered.</p>

<div class="stats">
  <div class="stat"><b>${stats.statuses.new}</b>not paid yet</div>
  <div class="stat"><b>${stats.statuses.invoiced}</b>invoiced by hand</div>
  <div class="stat"><b>${stats.working}</b>paid and in progress</div>
  <div class="stat"><b>${stats.statuses.delivered}</b>delivered</div>
  <div class="stat"><b>${money(stats.paidMonth)}</b>paid this month</div>
  <div class="stat"><b>${money(stats.waiting)}</b>ordered, not yet paid</div>
</div>

<nav class="tabs" aria-label="Filter by status">
  ${tab("", "All", stats.total)}
  ${tab("open", "Open", stats.open)}
  ${ORDER_STATUSES.map((s) => tab(s, ORDER_STATUS_SHORT[s], stats.statuses[s])).join("")}
  <a class="tab${filters.tests ? " on" : ""}" href="${BASE}/orders?tests=1">Tests <span>${stats.tests}</span></a>
</nav>

<form class="tools" method="get" action="${BASE}/orders">
  ${filters.status ? `<input type="hidden" name="status" value="${esc(filters.status)}">` : ""}
  ${filters.tests ? '<input type="hidden" name="tests" value="1">' : ""}
  <input type="search" name="q" value="${esc(filters.q)}" placeholder="Search name, business, email, package" aria-label="Search orders">
  <button class="btn small" type="submit">Search</button>
  ${filters.q ? `<a href="${BASE}/orders${ordersQuery({ status: filters.status, tests: filters.tests })}">Clear</a>` : ""}
  <span class="muted">${rows.length} shown</span>
</form>

<div class="wrap orders"><table>
<thead><tr><th>Order</th><th>Client</th><th>Package</th><th>Price</th><th>Status</th><th>Who's on it</th></tr></thead>
<tbody>${rows.map((r) => `<tr data-order="${esc(r.id)}">
    <td class="nowrap"><a class="rowlink" href="${BASE}/order/${esc(r.id)}">${esc(orderNumber(r))}</a><div class="muted">${esc(when(r.created_at))}</div></td>
    <td><a class="rowlink" href="${BASE}/order/${esc(r.id)}">${esc(r.business)}</a><div class="muted">${esc(r.name)} · ${esc(r.email)}</div>${wantsMeeting(r) ? '<div><span class="tag">Wants a kickoff</span></div>' : ""}</td>
    <td>${esc(r.package_name)}<div><a href="${BASE}/order/${esc(r.id)}">Read the brief</a></div></td>
    <td class="money nowrap">${money(r.price)}${r.paid_at ? '<div><span class="pill delivered">Paid</span></div>' : ""}</td>
    <td style="min-width:210px">${statusSelect(r)}</td>
    <td style="min-width:150px">${ownerSelect(r, owners)}</td>
  </tr>`).join("") || `<tr><td colspan="6" class="muted">${filters.q || filters.status || filters.tests ? "Nothing matches." : "No orders yet. When someone orders on the site, it lands here and you get an alert email, and another when they pay."}</td></tr>`}</tbody>
</table></div>`;
  return shell({ title: "Orders | Back office", active: "orders", me, counts, body, script: SCRIPT });
}

function nextStep(row, pkg, checkout) {
  const first = String(row.name || "").split(/\s+/)[0] || "the client";
  switch (row.status) {
    case "new":
      if (checkout) return `${esc(first)} filled in the brief but hasn't paid yet. If they got stuck at checkout, send them the payment link from the “Payment” box. The status turns to Paid on its own when they pay.${wantsMeeting(row) ? " They also asked for a kickoff." : ""}`;
      return `Send ${esc(first)} an invoice for <b style="display:inline;font-size:inherit;letter-spacing:0;text-transform:none;color:inherit">${money(row.price)}</b> at ${esc(row.email)}. Then change the status to “Invoice sent”.${wantsMeeting(row) ? " They also asked for a kickoff, so send times with it." : ""}`;
    case "invoiced":
      return "Waiting on payment. When it lands, change the status to “Paid: start work”.";
    case "paid":
      return `Paid. Start the work and change the status to “In progress”. ${pkg ? `It's due ${pkg.days} days from payment.` : ""}`;
    case "in_progress":
      return "Being made. When the first draft goes to the client, change the status to “Draft sent”.";
    case "draft_sent":
      return "Draft is with the client. One round of changes is included. When the final files go out, change the status to “Delivered”.";
    case "delivered":
      return "Done and delivered. Nothing to do.";
    case "cancelled":
      return "Cancelled. Nothing to do.";
    default:
      return "";
  }
}

function renderOrder({ row, files, events, lead, chat, me, owners, counts, checkout, origin }) {
  const pkg = findPackage(row.package);
  const answers = parseAnswers(row);
  const asked = new Set();
  const brief = (pkg?.fields || []).filter((f) => answers[f.key]).map((f) => {
    asked.add(f.key);
    return `<dt>${esc(f.label)}</dt><dd>${esc(answers[f.key])}</dd>`;
  });
  for (const [key, value] of Object.entries(answers)) {
    if (!asked.has(key)) brief.push(`<dt>${esc(key)}</dt><dd>${esc(value)}</dd>`);
  }
  const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  const mailto = `mailto:${encodeURIComponent(row.email)}?subject=${encodeURIComponent(`Your ${row.package_name} order ${orderNumber(row)}`)}`;

  const body = `
<p><a href="${BASE}/orders${row.is_test ? "?tests=1" : ""}">← All ${row.is_test ? "test orders" : "orders"}</a></p>
<div class="top" style="margin-bottom:14px">
  <div><h1 style="font-size:30px">${esc(orderNumber(row))} · ${esc(row.business)}</h1>
    <div class="muted">${esc(row.package_name)} · ${money(row.price)} · ordered ${esc(when(row.created_at))} · ${pill(row.status)}${row.is_test ? ' <span class="tag">Test</span>' : ""}</div></div>
</div>
<div class="next"><b>Next step</b>${nextStep(row, pkg, checkout)}</div>

<div class="cols">
  <div>
    <div class="card"><h2>The brief: what they told us</h2>
      <dl class="qa">${brief.join("") || '<dt>Nothing</dt><dd class="muted">No answers were saved with this order.</dd>'}</dl>
    </div>
    <div class="card"><h2>Files they sent</h2>
      ${files.length ? `<ul class="filelist">${files.map((f) => `<li><a href="${BASE}/order-file/${esc(f.id)}">${esc(f.name)}</a><span class="muted">${kb(f.size)}</span></li>`).join("")}</ul>` : '<p class="muted" style="margin:0">No files were uploaded.</p>'}
      ${row.files_link ? `<p style="margin:12px 0 0"><b>Their folder:</b> ${safeLink(row.files_link, clip(row.files_link, 70))}</p>` : ""}
      <p class="help">Files come from the client. Open them the way you would any attachment from someone new.</p>
    </div>
  </div>
  <div data-order="${esc(row.id)}">
    <div class="card"><h2>Working it</h2>
      <label class="muted" style="display:block;margin-bottom:4px">Status</label>${statusSelect(row)}
      <label class="muted" style="display:block;margin:12px 0 4px">Who's on it</label>${ownerSelect(row, owners)}
      <label class="muted" style="display:block;margin:12px 0 4px" for="ordernotes">Private notes</label>
      <textarea id="ordernotes" data-order-field="notes" rows="3" maxlength="4000" placeholder="Only you two see this">${esc(row.admin_notes)}</textarea>
      ${row.updated_at ? `<p class="help">Last changed by ${esc(cap(row.updated_by))}, ${esc(when(row.updated_at))}</p>` : ""}
    </div>
    <div class="card"><h2>Payment</h2>
      ${row.paid_at
        ? `<p style="margin:0"><span class="pill delivered">Paid</span> <b>${money(row.paid_amount ?? row.price)}</b> by card, ${esc(when(row.paid_at))}</p>${row.pay_ref ? `<p class="help">Stripe reference: ${esc(row.pay_ref)}. Refunds are done in the Stripe dashboard.</p>` : ""}`
        : checkout && row.pay_key && row.status !== "cancelled"
          ? `<p style="margin:0 0 8px"><span class="pill new">Not paid</span> ${money(row.price)} due</p>
             <label class="muted" style="display:block;margin-bottom:4px" for="paylink">Payment link to send the client</label>
             <input type="text" id="paylink" readonly value="${esc(payLink(row, origin))}" onfocus="this.select()">
             <p class="help">Opens secure checkout for this order. Only works for this order, and only until it's paid.</p>`
          : `<p class="muted" style="margin:0">${checkout ? "No payment recorded." : "Online checkout isn’t connected yet, so this order is paid by invoice. Mark it Paid by hand when the money lands."}</p>`}
    </div>
    <div class="card"><h2>Client</h2>
      <div><b>${esc(row.name)}</b></div>
      <div><a href="${esc(mailto)}">${esc(row.email)}</a></div>
      ${row.phone ? `<div><a href="tel:${esc(row.phone)}">${esc(row.phone)}</a></div>` : ""}
      ${row.website ? `<div>${safeLink(/^https?:\/\//i.test(row.website) ? row.website : "https://" + row.website, clip(row.website, 50))}</div>` : ""}
      ${row.country ? `<div class="muted">Ordered from ${esc(row.country)}</div>` : ""}
      ${wantsMeeting(row) ? `<p style="margin:12px 0 0"><span class="tag">Wants a kickoff</span> ${esc(row.kickoff)}${answers.kickoffTimes ? `<br><span class="muted">Times: ${esc(answers.kickoffTimes)}</span>` : ""}</p>` : ""}
      <div class="row"><a class="btn small" href="${esc(mailto)}">Email ${esc(String(row.name).split(/\s+/)[0])}</a></div>
    </div>
    <div class="card"><h2>Where they came from</h2>
      ${chat ? `<p><a href="${BASE}/chat/${esc(chat.id)}">Read their chat with the guide</a><br><span class="muted">${chat.user_messages} ${chat.user_messages === 1 ? "message" : "messages"} before ordering</span></p>` : '<p class="muted">They didn’t use the guide chatbot.</p>'}
      ${lead ? `<p style="margin:0"><a href="${BASE}/lead/${esc(lead.id)}">See their free teardown</a><br><span class="muted">${esc(lead.domain)}, ${esc(when(lead.created_at))}</span></p>` : '<p class="muted" style="margin:0">No teardown on file for their website.</p>'}
    </div>
    <div class="card"><h2>Activity</h2>
      <div class="addnote"><input type="text" id="notetext" maxlength="400" placeholder="Add to the trail: invoice sent, called, draft emailed..." aria-label="Add a note to the trail">
        <button class="btn small" type="button" id="addnote">Add</button></div>
      <ul class="trail">${events.map((e) => `<li><div>${esc(e.detail || e.type)}</div><time class="muted">${esc(when(e.at))} · ${esc(cap(e.by || "system"))}</time></li>`).join("") || '<li class="muted">Nothing yet.</li>'}</ul>
    </div>
    <div class="card"><h2>Housekeeping</h2>
      <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-order-field="isTest"${row.is_test ? " checked" : ""}> This was a test or spam</label>
      <p class="help">Takes it out of your numbers and files it under Tests. Nothing is deleted.</p>
    </div>
  </div>
</div>`;
  return shell({ title: `${orderNumber(row)} ${row.business} | Back office`, active: "orders", me, counts, body, script: SCRIPT, bodyAttrs: ' data-page="order"' });
}

// ---------- conversations ----------

const isLive = (row, now = new Date()) => now.getTime() - Date.parse(row.updated_at) < LIVE_MINUTES * 60000;

function chatWho(row) {
  if (row.order_business) return `${esc(row.order_business)} <span class="muted">(${esc(row.order_name)})</span>`;
  if (row.email) return esc(row.email);
  return `Visitor${row.country ? ` in ${esc(row.country)}` : ""}`;
}

function chatPills(row) {
  const suggested = findPackage(row.suggested);
  return [
    isLive(row) ? '<span class="pill live">Live now</span>' : "",
    row.order_id ? `<span class="pill delivered">Ordered${row.order_package ? " " + esc(row.order_package) : ""}</span>` : "",
    !row.order_id && suggested ? `<span class="pill">Guide suggested ${esc(suggested.name)}</span>` : "",
  ].join("");
}

function renderChats({ rows, stats, q, me, counts }) {
  const body = `
<h2 class="sectionhead">Conversations</h2>
<p class="muted sectionsub">Every chat a visitor has with the guide chatbot on the site, newest activity first. This page updates on its own, so you can leave it open.</p>

<div class="stats">
  <div class="stat"><b>${stats.live}</b>live right now</div>
  <div class="stat"><b>${stats.day}</b>last 24 hours</div>
  <div class="stat"><b>${stats.week}</b>last 7 days</div>
  <div class="stat"><b>${stats.total}</b>all time</div>
  <div class="stat"><b>${stats.ordered}</b>went on to order</div>
  <div class="stat"><b>${stats.withEmail}</b>left an email</div>
</div>

<form class="tools" method="get" action="${BASE}/chats">
  <input type="search" name="q" value="${esc(q)}" placeholder="Search what was said, or an email" aria-label="Search conversations">
  <button class="btn small" type="submit">Search</button>
  ${q ? `<a href="${BASE}/chats">Clear</a>` : ""}
</form>

<div id="live"><div class="convos">
${rows.map((r) => `<a class="convo${isLive(r) ? " live" : ""}" href="${BASE}/chat/${esc(r.id)}">
    <div class="convo-top"><div class="convo-who">${chatWho(r)}${chatPills(r)}</div><div class="muted">${esc(ago(r.updated_at))} · ${r.user_messages} ${r.user_messages === 1 ? "message" : "messages"} from them</div></div>
    <div class="convo-q">“${esc(clip(r.first_message, 180))}”</div>
    ${r.user_messages > 1 || r.last_message !== r.first_message ? `<div class="convo-last">Latest: ${esc(clip(r.last_message, 160))}</div>` : ""}
  </a>`).join("") || `<p class="muted">${q ? "Nothing matches." : "No conversations yet. They show up here the moment a visitor sends the guide a message."}</p>`}
</div></div>`;
  return shell({ title: "Conversations | Back office", active: "chats", me, counts, body, script: SCRIPT });
}

function renderChat({ row, messages, order, me, counts }) {
  const suggested = findPackage(row.suggested);
  const bubble = (m) => {
    const role = m.role === "assistant" ? "assistant" : m.role === "user" ? "user" : "error";
    const label = role === "user" ? "Visitor" : role === "assistant" ? "Guide (AI)" : "System";
    return `<div class="msg ${role}"><span>${label} · ${esc(when(m.at))}</span><p>${esc(m.content)}</p></div>`;
  };
  const body = `
<p><a href="${BASE}/chats">← All conversations</a></p>
<div class="cols">
  <div class="card">
    <h2>The conversation</h2>
    <div id="live" data-follow><div class="thread">
      ${messages.map(bubble).join("") || '<p class="muted">No messages.</p>'}
    </div></div>
  </div>
  <div>
    <div class="card"><h2>Who</h2>
      <div style="font-size:18px;font-weight:700">${order ? esc(order.business) : row.email ? esc(row.email) : "Visitor"}</div>
      ${order ? `<div>${esc(order.name)} · ${esc(order.email)}</div>` : ""}
      ${!order && !row.email ? '<div class="muted">They haven’t given a name or email.</div>' : ""}
      ${row.country ? `<div class="muted">Visiting from ${esc(row.country)}</div>` : ""}
      <div class="muted">Started ${esc(when(row.created_at))}</div>
      <div class="muted">Last message ${esc(ago(row.updated_at))}</div>
      ${row.page ? `<div class="muted">On page ${esc(row.page)}</div>` : ""}
      <p style="margin:12px 0 0">${isLive(row) ? '<span class="pill live">Live now</span>' : '<span class="pill">Ended</span>'}</p>
    </div>
    <div class="card"><h2>Outcome</h2>
      ${order ? `<p><span class="pill delivered">Ordered</span></p><p style="margin:0"><a href="${BASE}/order/${esc(order.id)}">${esc(orderNumber(order))}: ${esc(order.package_name)}, ${money(order.price)}</a></p>`
        : suggested ? `<p style="margin:0">The guide suggested <b>${esc(suggested.name)}</b> (${suggested.priceLabel}). No order yet.</p>`
        : '<p class="muted" style="margin:0">No package suggested yet, and no order.</p>'}
    </div>
    <div class="card"><h2>About this page</h2>
      <p class="help" style="margin:0">Read-only. The guide is an AI and answers on its own; you can't type into a chat from here. New messages appear by themselves while this page is open. To switch the guide off, go to Settings.</p>
    </div>
  </div>
</div>`;
  return shell({ title: "Conversation | Back office", active: "chats", me, counts, body, script: SCRIPT });
}

// ---------- routes ----------

/** GET pages. Returns a Response, or null if the path belongs to another part of the back office. */
export async function handleOrderAdmin(request, env, pathname, me, { counts, owners }) {
  const params = new URL(request.url).searchParams;
  const q = (params.get("q") || "").trim().slice(0, 100);

  if (pathname === `${BASE}/orders`) {
    const status = params.get("status") === "open" || ORDER_STATUSES.includes(params.get("status")) ? params.get("status") : "";
    const filters = { status, q, tests: params.get("tests") === "1" };
    if (filters.tests) filters.status = "";
    const [rows, stats] = await Promise.all([listOrders(env.DB, filters), orderStats(env.DB)]);
    return page(renderOrders({ rows, stats, filters, me, owners, counts }));
  }
  if (pathname.startsWith(`${BASE}/order/`)) {
    const id = pathname.slice(`${BASE}/order/`.length);
    const row = isId(id) ? await getOrder(env.DB, id) : null;
    if (!row) return text("That order doesn't exist.", 404);
    const [files, events, lead, chat] = await Promise.all([
      listOrderFiles(env.DB, id), listEvents(env.DB, id),
      row.lead_id ? getLead(env.DB, row.lead_id) : null, row.chat_id ? getChat(env.DB, row.chat_id) : null,
    ]);
    return page(renderOrder({ row, files, events, lead, chat, me, owners, counts, checkout: checkoutOn(env), origin: new URL(request.url).origin }));
  }
  if (pathname.startsWith(`${BASE}/order-file/`)) {
    const id = pathname.slice(`${BASE}/order-file/`.length);
    const file = isId(id) ? await getOrderFile(env.DB, id) : null;
    const bytes = file && env.TEARDOWN_KV ? await env.TEARDOWN_KV.get(file.kv_key, "arrayBuffer") : null;
    if (!bytes) return text("That file isn't here any more.", 404);
    // Always a download, never shown in the page: these files come from strangers.
    const safeName = String(file.name).replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
    return new Response(bytes, {
      headers: {
        "content-type": "application/octet-stream",
        "content-disposition": `attachment; filename="${safeName}"`,
        "x-content-type-options": "nosniff",
        ...PRIVATE_HEADERS,
      },
    });
  }
  if (pathname === `${BASE}/chats`) {
    const [rows, stats] = await Promise.all([listChats(env.DB, { q }), chatStats(env.DB)]);
    return page(renderChats({ rows, stats, q, me, counts }));
  }
  if (pathname.startsWith(`${BASE}/chat/`)) {
    const id = pathname.slice(`${BASE}/chat/`.length);
    const row = isId(id) ? await getChat(env.DB, id) : null;
    if (!row) return text("That conversation doesn't exist.", 404);
    const [messages, order] = await Promise.all([listChatMessages(env.DB, id), row.order_id ? getOrder(env.DB, row.order_id) : null]);
    return page(renderChat({ row, messages, order, me, counts }));
  }
  return null;
}

/** POST actions. Returns a Response, or null if the path isn't an order action. */
export async function handleOrderAction(env, pathname, body, me) {
  if (pathname !== `${BASE}/api/order` && pathname !== `${BASE}/api/order-note`) return null;
  const id = String(body?.id ?? "");
  if (!isId(id)) return json({ ok: false, error: "Unknown order." }, 400);

  if (pathname === `${BASE}/api/order-note`) {
    const detail = String(body?.detail || "").trim().slice(0, 400);
    if (!detail) return json({ ok: false, error: "Type something first." }, 400);
    if (!(await getOrder(env.DB, id))) return json({ ok: false, error: "That order no longer exists." }, 404);
    await logEvent(env.DB, id, "note", detail, me);
    return json({ ok: true });
  }

  const changes = {};
  if (body.status !== undefined) changes.status = String(body.status);
  if (body.owner !== undefined) changes.owner = body.owner;
  if (body.notes !== undefined) changes.notes = body.notes;
  if (typeof body.isTest === "boolean") changes.isTest = body.isTest;
  const trail = await updateOrder(env.DB, id, changes, me); // a bad value throws RangeError, which admin.js turns into a 400
  if (!trail) return json({ ok: false, error: "That order no longer exists." }, 404);
  for (const line of trail) await logEvent(env.DB, id, "change", line, me);
  return json({ ok: true });
}

export { navCounts, PACKAGES };
