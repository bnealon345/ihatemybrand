// Orders and guide-chat storage in the same D1 database as the teardown leads.
// Tables are created on first use, like the leads table, so there is no migration step to run.

import { ensureSchema as ensureLeadSchema } from "./leads.js";

const SCHEMA = [
  // One row per order placed through the pop-up. `num` is the short number people say out loud.
  `CREATE TABLE IF NOT EXISTS orders (
    num INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    package TEXT NOT NULL,
    package_name TEXT NOT NULL,
    price INTEGER NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    business TEXT NOT NULL,
    website TEXT,
    domain TEXT,
    answers_json TEXT NOT NULL,
    files_link TEXT,
    kickoff TEXT,
    country TEXT,
    lead_id TEXT,
    chat_id TEXT,
    upload_token TEXT,
    pay_key TEXT,
    pay_session TEXT,
    paid_at TEXT,
    paid_amount INTEGER,
    pay_ref TEXT,
    status TEXT NOT NULL DEFAULT 'new',
    owner TEXT,
    admin_notes TEXT,
    is_test INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT,
    updated_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS orders_created_at ON orders (created_at)`,
  // Files a client attached. The bytes live in KV under kv_key; this is the list.
  `CREATE TABLE IF NOT EXISTS order_files (
    id TEXT PRIMARY KEY, order_id TEXT NOT NULL, created_at TEXT NOT NULL, name TEXT NOT NULL, type TEXT, size INTEGER NOT NULL, kv_key TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS order_files_order ON order_files (order_id)`,
  // One row per visitor conversation with the guide chatbot.
  `CREATE TABLE IF NOT EXISTS chat_sessions (
    id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, country TEXT, page TEXT,
    user_messages INTEGER NOT NULL DEFAULT 0, first_message TEXT, last_message TEXT, email TEXT, suggested TEXT, order_id TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS chat_sessions_updated ON chat_sessions (updated_at)`,
  `CREATE TABLE IF NOT EXISTS chat_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, at TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS chat_messages_session ON chat_messages (session_id, id)`,
];

const LATER_ORDER_COLUMNS = { pay_key: "TEXT", pay_session: "TEXT", paid_at: "TEXT", paid_amount: "INTEGER", pay_ref: "TEXT" };

export const ORDER_STATUSES = ["new", "invoiced", "paid", "in_progress", "draft_sent", "delivered", "cancelled"];
export const ORDER_STATUS_LABELS = {
  new: "New: not paid yet", invoiced: "Invoice sent", paid: "Paid: start work", in_progress: "In progress",
  draft_sent: "Draft sent", delivered: "Delivered", cancelled: "Cancelled",
};
export const ORDER_STATUS_SHORT = {
  new: "New", invoiced: "Invoiced", paid: "Paid", in_progress: "In progress", draft_sent: "Draft sent", delivered: "Delivered", cancelled: "Cancelled",
};
// Counted as money in: the client has paid.
const PAID_STATUSES = ["paid", "in_progress", "draft_sent", "delivered"];

const ready = new WeakMap();

export function ensureSchema(db) {
  if (!ready.has(db)) {
    const setup = (async () => {
      await ensureLeadSchema(db);
      for (const sql of SCHEMA) await db.prepare(sql).run();
      // Columns added after the first version. A no-op on a fresh database.
      const have = new Set(((await db.prepare(`PRAGMA table_info(orders)`).all()).results || []).map((c) => c.name));
      for (const [name, type] of Object.entries(LATER_ORDER_COLUMNS)) {
        if (!have.has(name)) await db.prepare(`ALTER TABLE orders ADD COLUMN ${name} ${type}`).run();
      }
    })();
    setup.catch(() => ready.delete(db));
    ready.set(db, setup);
  }
  return ready.get(db);
}

const rows = async (stmt) => (await stmt.all()).results || [];
const num = (v) => Number(v || 0);
export const isId = (id) => /^[0-9a-f-]{36}$/.test(String(id || ""));
/** The number shown to people. Starts at 1001 so the first order doesn't look like the first order. */
export const orderNumber = (row) => "#" + (1000 + num(row?.num));

// ---------- orders ----------

export async function insertOrder(db, o) {
  await ensureSchema(db);
  await db.prepare(
    `INSERT INTO orders (id, created_at, package, package_name, price, name, email, phone, business, website, domain,
       answers_json, files_link, kickoff, country, lead_id, chat_id, upload_token, pay_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    o.id, o.createdAt, o.package, o.packageName, o.price, o.name, o.email, o.phone || null, o.business, o.website || null, o.domain || null,
    JSON.stringify(o.answers || {}), o.filesLink || null, o.kickoff || null, o.country || null, o.leadId || null, o.chatId || null, o.uploadToken || null, o.payKey || null,
  ).run();
  return getOrder(db, o.id);
}

export async function getOrder(db, id) {
  await ensureSchema(db);
  return (await rows(db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(id)))[0] || null;
}

export async function listOrders(db, { status, q, tests = false, limit = 500 } = {}) {
  await ensureSchema(db);
  const where = [tests ? `is_test = 1` : `is_test = 0`];
  const args = [];
  if (status === "open") where.push(`status NOT IN ('delivered', 'cancelled')`);
  else if (ORDER_STATUSES.includes(status)) {
    where.push(`status = ?`);
    args.push(status);
  }
  const needle = String(q || "").trim().toLowerCase().slice(0, 100);
  if (needle) {
    where.push(`(instr(lower(name), ?) OR instr(lower(email), ?) OR instr(lower(business), ?) OR instr(lower(coalesce(website, '')), ?) OR instr(lower(package_name), ?))`);
    args.push(needle, needle, needle, needle, needle);
  }
  return rows(db.prepare(`SELECT * FROM orders WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`).bind(...args, limit));
}

export async function orderStats(db, now = new Date()) {
  await ensureSchema(db);
  const statuses = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
  let paidTotal = 0;
  let paidMonth = 0;
  let waiting = 0;
  // The business runs on Eastern time, so "this month" is the Eastern month.
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(now);
  for (const row of await rows(db.prepare(`SELECT status, price, paid_at, updated_at, created_at FROM orders WHERE is_test = 0`))) {
    if (row.status in statuses) statuses[row.status]++;
    if (PAID_STATUSES.includes(row.status)) {
      paidTotal += num(row.price);
      const when = new Date(row.paid_at || row.updated_at || row.created_at);
      const rowMonth = Number.isNaN(when.getTime()) ? "" : new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit" }).format(when);
      if (rowMonth === month) paidMonth += num(row.price);
    }
    if (row.status === "new" || row.status === "invoiced") waiting += num(row.price);
  }
  const total = Object.values(statuses).reduce((a, b) => a + b, 0);
  const tests = num((await rows(db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE is_test = 1`)))[0]?.n);
  return {
    total, tests, statuses, paidTotal, paidMonth, waiting,
    open: total - statuses.delivered - statuses.cancelled,
    working: statuses.paid + statuses.in_progress + statuses.draft_sent,
  };
}

/** Change status, owner, notes or the test flag. Returns the list of changes made, or null if the order is gone. */
export async function updateOrder(db, id, changes, by, now = new Date()) {
  await ensureSchema(db);
  const before = await getOrder(db, id);
  if (!before) return null;
  const sets = [];
  const args = [];
  const trail = [];
  if (changes.status !== undefined) {
    if (!ORDER_STATUSES.includes(changes.status)) throw new RangeError("Unknown status.");
    sets.push(`status = ?`);
    args.push(changes.status);
    if (changes.status !== before.status) trail.push(`Status: ${ORDER_STATUS_SHORT[before.status] || before.status} to ${ORDER_STATUS_SHORT[changes.status]}`);
  }
  if (changes.owner !== undefined) {
    const owner = String(changes.owner || "").trim().toLowerCase().slice(0, 40);
    sets.push(`owner = ?`);
    args.push(owner || null);
    if ((owner || null) !== (before.owner || null)) trail.push(owner ? `Assigned to ${owner}` : "Unassigned");
  }
  if (changes.notes !== undefined) {
    const notes = String(changes.notes || "").slice(0, 4000) || null;
    sets.push(`admin_notes = ?`);
    args.push(notes);
    if (notes !== (before.admin_notes || null)) trail.push(notes ? "Notes updated" : "Notes cleared");
  }
  if (changes.isTest !== undefined) {
    sets.push(`is_test = ?`);
    args.push(changes.isTest ? 1 : 0);
    if (Boolean(changes.isTest) !== Boolean(before.is_test)) trail.push(changes.isTest ? "Marked as a test. It no longer counts in the numbers" : "No longer marked as a test");
  }
  if (!sets.length) throw new RangeError("Nothing to change.");
  sets.push(`updated_at = ?`, `updated_by = ?`);
  args.push(now.toISOString(), by);
  await db.prepare(`UPDATE orders SET ${sets.join(", ")} WHERE id = ?`).bind(...args, id).run();
  return trail;
}

/** Remembers the Stripe Checkout session opened for an order. */
export async function setPaySession(db, id, sessionId) {
  await ensureSchema(db);
  await db.prepare(`UPDATE orders SET pay_session = ? WHERE id = ?`).bind(String(sessionId || "").slice(0, 200), id).run();
}

/**
 * Records that an order was paid. Returns true the first time and false if it was already
 * recorded, so the caller only announces a payment once however many times Stripe reports it.
 * An order still waiting on payment moves to "paid"; one already further along keeps its status.
 */
export async function markOrderPaid(db, id, { amount, ref }, now = new Date()) {
  await ensureSchema(db);
  const at = now.toISOString();
  const result = await db.prepare(
    `UPDATE orders SET paid_at = ?, paid_amount = ?, pay_ref = ?, updated_at = ?, updated_by = 'stripe',
       status = CASE WHEN status IN ('new', 'invoiced') THEN 'paid' ELSE status END
     WHERE id = ? AND paid_at IS NULL`,
  ).bind(at, Math.round(Number(amount) || 0), ref || null, at, id).run();
  return Number(result?.meta?.changes || 0) > 0;
}

/** Uploads are only accepted for a short while after the order, with the token the browser was given. */
export async function closeUploads(db, id) {
  await ensureSchema(db);
  await db.prepare(`UPDATE orders SET upload_token = NULL WHERE id = ?`).bind(id).run();
}

export async function addOrderFile(db, file) {
  await ensureSchema(db);
  await db.prepare(`INSERT INTO order_files (id, order_id, created_at, name, type, size, kv_key) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(file.id, file.orderId, file.createdAt, file.name, file.type || null, file.size, file.kvKey).run();
}

export async function listOrderFiles(db, orderId) {
  await ensureSchema(db);
  return rows(db.prepare(`SELECT * FROM order_files WHERE order_id = ? ORDER BY created_at`).bind(orderId));
}

export async function getOrderFile(db, id) {
  await ensureSchema(db);
  return (await rows(db.prepare(`SELECT * FROM order_files WHERE id = ?`).bind(id)))[0] || null;
}

/** The newest real teardown for a domain, so an order can be tied back to the lead it came from. */
export async function findLeadForDomain(db, domain) {
  await ensureSchema(db);
  if (!domain) return null;
  return (await rows(db.prepare(`SELECT id, domain FROM teardowns WHERE is_test = 0 AND domain = ? ORDER BY created_at DESC LIMIT 1`).bind(domain)))[0] || null;
}

// ---------- guide chat ----------

export async function getChat(db, id) {
  await ensureSchema(db);
  return (await rows(db.prepare(`SELECT * FROM chat_sessions WHERE id = ?`).bind(id)))[0] || null;
}

export async function createChat(db, { id, country, page }, now = new Date()) {
  await ensureSchema(db);
  const at = now.toISOString();
  await db.prepare(`INSERT INTO chat_sessions (id, created_at, updated_at, country, page) VALUES (?, ?, ?, ?, ?)`)
    .bind(id, at, at, country || null, String(page || "").slice(0, 200) || null).run();
  return getChat(db, id);
}

export async function listChatMessages(db, sessionId, limit = 400) {
  await ensureSchema(db);
  return rows(db.prepare(`SELECT * FROM chat_messages WHERE session_id = ? ORDER BY id ASC LIMIT ?`).bind(sessionId, limit));
}

export async function addChatMessage(db, sessionId, role, content, extra = {}, now = new Date()) {
  await ensureSchema(db);
  const at = now.toISOString();
  const text = String(content || "").slice(0, 6000);
  await db.prepare(`INSERT INTO chat_messages (session_id, at, role, content) VALUES (?, ?, ?, ?)`).bind(sessionId, at, role, text).run();
  const sets = [`updated_at = ?`, `last_message = ?`];
  const args = [at, text.slice(0, 300)];
  if (role === "user") {
    sets.push(`user_messages = user_messages + 1`, `first_message = COALESCE(first_message, ?)`);
    args.push(text.slice(0, 300));
  }
  if (extra.email) {
    sets.push(`email = ?`);
    args.push(extra.email);
  }
  if (extra.suggested) {
    sets.push(`suggested = ?`);
    args.push(extra.suggested);
  }
  await db.prepare(`UPDATE chat_sessions SET ${sets.join(", ")} WHERE id = ?`).bind(...args, sessionId).run();
}

export async function linkChatToOrder(db, sessionId, orderId, email) {
  await ensureSchema(db);
  await db.prepare(`UPDATE chat_sessions SET order_id = ?, email = COALESCE(email, ?) WHERE id = ?`).bind(orderId, email || null, sessionId).run();
}

/** Conversations that have at least one visitor message, newest activity first. */
export async function listChats(db, { q, limit = 200 } = {}) {
  await ensureSchema(db);
  const where = [`s.user_messages > 0`];
  const args = [];
  const needle = String(q || "").trim().toLowerCase().slice(0, 100);
  if (needle) {
    where.push(`(instr(lower(coalesce(s.email, '')), ?) OR s.id IN (SELECT session_id FROM chat_messages WHERE instr(lower(content), ?)))`);
    args.push(needle, needle);
  }
  return rows(db.prepare(
    `SELECT s.*, o.name AS order_name, o.business AS order_business, o.num AS order_num, o.package_name AS order_package
     FROM chat_sessions s LEFT JOIN orders o ON o.id = s.order_id
     WHERE ${where.join(" AND ")} ORDER BY s.updated_at DESC LIMIT ?`,
  ).bind(...args, limit));
}

export const LIVE_MINUTES = 5;

export async function chatStats(db, now = new Date()) {
  await ensureSchema(db);
  const liveSince = new Date(now.getTime() - LIVE_MINUTES * 60000).toISOString();
  const daySince = new Date(now.getTime() - 86400000).toISOString();
  const weekSince = new Date(now.getTime() - 7 * 86400000).toISOString();
  const r = (await rows(db.prepare(
    `SELECT COUNT(*) AS total,
       SUM(CASE WHEN updated_at >= ? THEN 1 ELSE 0 END) AS live,
       SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS day,
       SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS week,
       SUM(CASE WHEN order_id IS NOT NULL THEN 1 ELSE 0 END) AS ordered,
       SUM(CASE WHEN email IS NOT NULL THEN 1 ELSE 0 END) AS with_email
     FROM chat_sessions WHERE user_messages > 0`,
  ).bind(liveSince, daySince, weekSince)))[0] || {};
  return { total: num(r.total), live: num(r.live), day: num(r.day), week: num(r.week), ordered: num(r.ordered), withEmail: num(r.with_email) };
}

/** The small numbers shown on the back-office tabs. Never throws: a tab count must not break a page. */
export async function navCounts(db, now = new Date()) {
  try {
    await ensureSchema(db);
    const liveSince = new Date(now.getTime() - LIVE_MINUTES * 60000).toISOString();
    const newOrders = num((await rows(db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE is_test = 0 AND status IN ('new', 'paid')`)))[0]?.n);
    const liveChats = num((await rows(db.prepare(`SELECT COUNT(*) AS n FROM chat_sessions WHERE user_messages > 0 AND updated_at >= ?`).bind(liveSince)))[0]?.n);
    return { newOrders, liveChats };
  } catch (err) {
    console.error("Could not count for the tabs", err?.message || err);
    return { newOrders: 0, liveChats: 0 };
  }
}
