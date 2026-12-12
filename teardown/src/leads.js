// Lead storage in Cloudflare D1. One row per teardown someone ran.
// The table is created on first use, so there is no migration step to run.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS teardowns (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    input_url TEXT NOT NULL,
    final_url TEXT,
    domain TEXT NOT NULL,
    tier TEXT NOT NULL DEFAULT 'free',
    status TEXT NOT NULL,
    from_cache INTEGER NOT NULL DEFAULT 0,
    site_title TEXT,
    note_problem TEXT,
    note_why TEXT,
    note_fix TEXT,
    visitor_email TEXT,
    site_emails TEXT,
    site_phones TEXT,
    contact_page TEXT,
    social_links TEXT,
    country TEXT,
    prompt_version INTEGER,
    note_json TEXT,
    shot_id TEXT,
    is_test INTEGER NOT NULL DEFAULT 0,
    analysis_json TEXT,
    lead_score INTEGER,
    follow_up TEXT,
    stage TEXT NOT NULL DEFAULT 'new',
    owner TEXT,
    admin_notes TEXT,
    updated_at TEXT,
    updated_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS teardowns_created_at ON teardowns (created_at)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  // The trail on each lead: what happened, when, and who or what did it.
  `CREATE TABLE IF NOT EXISTS lead_events (id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id TEXT NOT NULL, at TEXT NOT NULL, by TEXT, type TEXT NOT NULL, detail TEXT)`,
  `CREATE INDEX IF NOT EXISTS lead_events_lead ON lead_events (lead_id, id)`,
  // Every saved auditor prompt. The newest row is the one in use. An empty prompt means "the built-in one".
  `CREATE TABLE IF NOT EXISTS prompt_versions (version INTEGER PRIMARY KEY, created_at TEXT NOT NULL, created_by TEXT, prompt TEXT NOT NULL)`,
];

// Columns added after the first version. Added to an existing table if they are missing.
const LATER_COLUMNS = {
  stage: "TEXT NOT NULL DEFAULT 'new'",
  owner: "TEXT",
  admin_notes: "TEXT",
  updated_at: "TEXT",
  updated_by: "TEXT",
  prompt_version: "INTEGER",
  note_json: "TEXT",
  shot_id: "TEXT",
  is_test: "INTEGER NOT NULL DEFAULT 0",
  analysis_json: "TEXT",
  lead_score: "INTEGER",
  follow_up: "TEXT",
};

export const STAGES = ["new", "contacted", "replied", "won", "not_a_fit", "do_not_contact"];
export const DEFAULT_SETTINGS = { paused: false, dailyLimit: 5, alertTo: "", guidePaused: false };
const CLOSED_STAGES = ["won", "not_a_fit", "do_not_contact"];
const todayDate = (now = new Date()) => now.toISOString().slice(0, 10);

// ---------- the trail ----------

/** Adds a line to a lead's trail. Never throws: the trail must not break the thing it records. */
export async function logEvent(db, leadId, type, detail = "", by = "system", now = new Date()) {
  try {
    await ensureSchema(db);
    await db.prepare(`INSERT INTO lead_events (lead_id, at, by, type, detail) VALUES (?, ?, ?, ?, ?)`)
      .bind(leadId, now.toISOString(), String(by || "system").slice(0, 80), type, String(detail || "").slice(0, 500)).run();
  } catch (err) {
    console.error("Could not log event", err?.message || err);
  }
}

export async function listEvents(db, leadId, limit = 200) {
  await ensureSchema(db);
  return (await db.prepare(`SELECT * FROM lead_events WHERE lead_id = ? ORDER BY id DESC LIMIT ?`).bind(leadId, limit).all()).results || [];
}

export async function saveAnalysis(db, id, analysis, score) {
  await ensureSchema(db);
  await db.prepare(`UPDATE teardowns SET analysis_json = COALESCE(?, analysis_json), lead_score = ? WHERE id = ?`)
    .bind(analysis ? JSON.stringify(analysis) : null, score ?? null, id).run();
}

/** The most recent real leads that this email address belongs to. */
export async function findLeadsByEmail(db, email, limit = 3) {
  await ensureSchema(db);
  const needle = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(needle)) return [];
  return (await db.prepare(
    `SELECT * FROM teardowns WHERE is_test = 0 AND (lower(coalesce(visitor_email, '')) = ? OR instr(lower(coalesce(site_emails, '')), ?))
     ORDER BY created_at DESC LIMIT ?`,
  ).bind(needle, '"' + needle + '"', limit).all()).results || [];
}

const ready = new WeakMap();

export function ensureSchema(db) {
  if (!ready.has(db)) {
    const setup = (async () => {
      for (const sql of SCHEMA) await db.prepare(sql).run();
      const have = new Set(((await db.prepare(`PRAGMA table_info(teardowns)`).all()).results || []).map((c) => c.name));
      for (const [name, type] of Object.entries(LATER_COLUMNS)) {
        if (!have.has(name)) await db.prepare(`ALTER TABLE teardowns ADD COLUMN ${name} ${type}`).run();
      }
    })();
    setup.catch(() => ready.delete(db)); // try again on the next request
    ready.set(db, setup);
  }
  return ready.get(db);
}

const list = (value) => JSON.stringify(Array.isArray(value) ? value : []);

export async function insertLead(db, lead) {
  await ensureSchema(db);
  await db
    .prepare(
      `INSERT INTO teardowns (id, created_at, input_url, final_url, domain, tier, status, from_cache, site_title,
         note_problem, note_why, note_fix, site_emails, site_phones, contact_page, social_links, country, prompt_version,
         note_json, shot_id, is_test)
       VALUES (?, ?, ?, ?, ?, 'free', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      lead.id,
      lead.createdAt,
      lead.inputUrl,
      lead.finalUrl ?? null,
      lead.domain,
      lead.status,
      lead.fromCache ? 1 : 0,
      lead.siteTitle ?? null,
      lead.note?.problem ?? null,
      lead.note?.why ?? null,
      lead.note?.fix ?? null,
      list(lead.contacts?.emails),
      list(lead.contacts?.phones),
      lead.contacts?.contactPage ?? null,
      list(lead.socialLinks),
      lead.country ?? null,
      lead.promptVersion ?? null,
      lead.note ? JSON.stringify({
        whyPoints: lead.note.whyPoints || [], fixSteps: lead.note.fixSteps || [],
        evidence: lead.note.evidence || [], rewrite: lead.note.rewrite || null,
      }) : null,
      lead.shotId ?? null,
      lead.isTest ? 1 : 0,
    )
    .run();
}

export async function updateContacts(db, id, contacts) {
  await ensureSchema(db);
  await db
    .prepare(`UPDATE teardowns SET site_emails = ?, site_phones = ?, contact_page = ? WHERE id = ?`)
    .bind(list(contacts?.emails), list(contacts?.phones), contacts?.contactPage ?? null, id)
    .run();
}

/** Returns true if a teardown with that id exists and now has the email on it. */
export async function saveVisitorEmail(db, id, email) {
  await ensureSchema(db);
  const res = await db.prepare(`UPDATE teardowns SET visitor_email = ? WHERE id = ?`).bind(email, id).run();
  return (res?.meta?.changes ?? 0) > 0;
}

const REACHABLE = `(visitor_email IS NOT NULL OR site_emails NOT IN ('[]', '') OR site_phones NOT IN ('[]', ''))`;

/** Newest first. Filters: stage, q (search text), reachable (only leads with a way to contact them). */
export async function listLeads(db, { stage, q, reachable, tests = false, due = false, sort = "", limit = 500 } = {}) {
  await ensureSchema(db);
  // Test runs from the back office are kept apart from real leads.
  const where = [tests ? `is_test = 1` : `is_test = 0`];
  const args = [];
  if (STAGES.includes(stage)) {
    where.push(`stage = ?`);
    args.push(stage);
  }
  if (reachable) where.push(REACHABLE);
  if (due) {
    where.push(`follow_up IS NOT NULL AND follow_up <= ? AND stage NOT IN ('won', 'not_a_fit', 'do_not_contact')`);
    args.push(todayDate());
  }
  const needle = String(q || "").trim().toLowerCase().slice(0, 100);
  if (needle) {
    // instr, not LIKE, so % and _ in a search are just characters.
    where.push(
      `(instr(lower(domain), ?) OR instr(lower(coalesce(visitor_email, '')), ?) OR instr(lower(coalesce(site_emails, '')), ?)
        OR instr(lower(coalesce(site_title, '')), ?) OR instr(lower(coalesce(note_problem, '')), ?) OR instr(lower(coalesce(admin_notes, '')), ?))`,
    );
    args.push(needle, needle, needle, needle, needle, needle);
  }
  const sql = `SELECT * FROM teardowns ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY ${due ? "follow_up ASC," : sort === "score" ? "lead_score DESC," : ""} created_at DESC LIMIT ?`;
  const res = await db.prepare(sql).bind(...args, limit).all();
  return res.results || [];
}

export async function leadStats(db, now = new Date()) {
  await ensureSchema(db);
  const today = now.toISOString().slice(0, 10);
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
  const totals = (
    await db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today,
                SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS week,
                SUM(CASE WHEN visitor_email IS NOT NULL THEN 1 ELSE 0 END) AS gave_email,
                SUM(CASE WHEN ${REACHABLE} THEN 1 ELSE 0 END) AS reachable
         FROM teardowns WHERE is_test = 0`,
      )
      .bind(today, weekAgo)
      .all()
  ).results?.[0] || {};
  const stages = Object.fromEntries(STAGES.map((s) => [s, 0]));
  for (const row of (await db.prepare(`SELECT stage, COUNT(*) AS n FROM teardowns WHERE is_test = 0 GROUP BY stage`).all()).results || []) {
    if (row.stage in stages) stages[row.stage] = Number(row.n);
  }
  const num = (v) => Number(v || 0);
  const tests = num((await db.prepare(`SELECT COUNT(*) AS n FROM teardowns WHERE is_test = 1`).all()).results?.[0]?.n);
  const due = num((await db.prepare(
    `SELECT COUNT(*) AS n FROM teardowns WHERE is_test = 0 AND follow_up IS NOT NULL AND follow_up <= ? AND stage NOT IN ('won', 'not_a_fit', 'do_not_contact')`,
  ).bind(today).all()).results?.[0]?.n);
  return {
    tests,
    due,
    funnel: {
      teardowns: num(totals.total),
      reachable: num(totals.reachable),
      contacted: stages.contacted + stages.replied + stages.won,
      replied: stages.replied + stages.won,
      won: stages.won,
    },
    total: num(totals.total), today: num(totals.today), week: num(totals.week),
    gaveEmail: num(totals.gave_email), reachable: num(totals.reachable), stages,
  };
}

/** Change stage, owner or notes. Returns true if the lead exists. Throws on a bad value. */
export async function updateLead(db, id, changes, by, now = new Date()) {
  await ensureSchema(db);
  const before = await getLead(db, id);
  if (!before) return false;
  const sets = [];
  const args = [];
  const trail = [];
  const nice = (value) => String(value || "").replace(/_/g, " ");
  if (changes.stage !== undefined) {
    if (!STAGES.includes(changes.stage)) throw new RangeError("Unknown stage.");
    sets.push(`stage = ?`);
    args.push(changes.stage);
    if (changes.stage !== before.stage) trail.push(["stage", `Stage: ${nice(before.stage)} to ${nice(changes.stage)}`]);
  }
  if (changes.owner !== undefined) {
    const owner = String(changes.owner || "").trim().toLowerCase().slice(0, 40);
    sets.push(`owner = ?`);
    args.push(owner || null);
    if ((owner || null) !== (before.owner || null)) trail.push(["owner", owner ? `Assigned to ${owner}` : "Unassigned"]);
  }
  if (changes.followUp !== undefined) {
    const date = String(changes.followUp || "").trim();
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError("That date doesn't look right.");
    sets.push(`follow_up = ?`);
    args.push(date || null);
    if ((date || null) !== (before.follow_up || null)) trail.push(["follow_up", date ? `Follow-up set for ${date}` : "Follow-up cleared"]);
  }
  if (changes.notes !== undefined) {
    const notes = String(changes.notes || "").slice(0, 4000) || null;
    sets.push(`admin_notes = ?`);
    args.push(notes);
    if (notes !== (before.admin_notes || null)) trail.push(["notes", notes ? "Notes updated" : "Notes cleared"]);
  }
  if (!sets.length) throw new RangeError("Nothing to change.");
  sets.push(`updated_at = ?`, `updated_by = ?`);
  args.push(now.toISOString(), by);
  const res = await db.prepare(`UPDATE teardowns SET ${sets.join(", ")} WHERE id = ?`).bind(...args, id).run();
  for (const [type, detail] of trail) await logEvent(db, id, type, detail, by, now);
  return (res?.meta?.changes ?? 0) > 0;
}

export async function getLead(db, id) {
  await ensureSchema(db);
  return (await db.prepare(`SELECT * FROM teardowns WHERE id = ?`).bind(id).all()).results?.[0] || null;
}

/** Deletes up to 200 leads at once. Returns how many went. */
export async function deleteLeads(db, ids) {
  await ensureSchema(db);
  const list = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(String(id))).slice(0, 200);
  if (!list.length) return 0;
  await db.prepare(`DELETE FROM lead_events WHERE lead_id IN (${list.map(() => "?").join(", ")})`).bind(...list).run();
  const res = await db.prepare(`DELETE FROM teardowns WHERE id IN (${list.map(() => "?").join(", ")})`).bind(...list).run();
  return res?.meta?.changes ?? 0;
}

export async function deleteLead(db, id) {
  await ensureSchema(db);
  await db.prepare(`DELETE FROM lead_events WHERE lead_id = ?`).bind(id).run();
  const res = await db.prepare(`DELETE FROM teardowns WHERE id = ?`).bind(id).run();
  return (res?.meta?.changes ?? 0) > 0;
}

export async function getSettings(db, now = new Date()) {
  await ensureSchema(db);
  const out = { ...DEFAULT_SETTINGS };
  const validLimit = (value) => {
    const n = parseInt(value, 10);
    return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
  };
  let nextLimit = null;
  let nextFrom = null;
  for (const row of (await db.prepare(`SELECT key, value FROM settings`).all()).results || []) {
    if (row.key === "paused") out.paused = row.value === "1";
    if (row.key === "dailyLimit") out.dailyLimit = validLimit(row.value) ?? out.dailyLimit;
    if (row.key === "alertTo") out.alertTo = String(row.value || "");
    if (row.key === "guidePaused") out.guidePaused = row.value === "1";
    if (row.key === "scheduledLimit") nextLimit = validLimit(row.value);
    if (row.key === "scheduledLimitFrom") nextFrom = row.value;
  }
  // A limit change set for a future date. Takes over from that moment; until then it is shown as upcoming.
  if (nextLimit && nextFrom && !Number.isNaN(Date.parse(nextFrom))) {
    if (now.getTime() >= Date.parse(nextFrom)) out.dailyLimit = nextLimit;
    else out.upcoming = { dailyLimit: nextLimit, from: nextFrom };
  }
  return out;
}

export async function saveSettings(db, changes) {
  await ensureSchema(db);
  const put = (key, value) =>
    db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value).run();
  if (changes.paused !== undefined) await put("paused", changes.paused ? "1" : "0");
  if (changes.alertTo !== undefined) await put("alertTo", String(changes.alertTo || "").slice(0, 400));
  if (changes.guidePaused !== undefined) await put("guidePaused", changes.guidePaused ? "1" : "0");
  if (changes.dailyLimit !== undefined) {
    const n = Number(changes.dailyLimit);
    if (!Number.isInteger(n) || n < 1 || n > 100) throw new RangeError("The daily limit must be a whole number from 1 to 100.");
    await put("dailyLimit", String(n));
    // Setting the limit by hand replaces any change that was scheduled.
    await db.prepare(`DELETE FROM settings WHERE key IN ('scheduledLimit', 'scheduledLimitFrom')`).run();
  }
  return getSettings(db);
}

// ---------- auditor prompt versions ----------

export const PROMPT_MIN = 200;
export const PROMPT_MAX = 20000;
const PROMPT_HISTORY = 40;

/** The prompt in use: { version, prompt }. version 0 and an empty prompt mean the built-in one. */
export async function getActivePrompt(db) {
  await ensureSchema(db);
  const row = (await db.prepare(`SELECT version, prompt FROM prompt_versions ORDER BY version DESC LIMIT 1`).all()).results?.[0];
  return row ? { version: Number(row.version), prompt: String(row.prompt || "") } : { version: 0, prompt: "" };
}

/** Saves a new version and makes it the one in use. Pass "" to go back to the built-in prompt. */
export async function savePrompt(db, prompt, by, now = new Date()) {
  await ensureSchema(db);
  const text = String(prompt ?? "").replace(/\r\n/g, "\n").trim();
  if (text && text.length < PROMPT_MIN) throw new RangeError(`That prompt is too short to audit with. Give it at least ${PROMPT_MIN} characters.`);
  if (text.length > PROMPT_MAX) throw new RangeError(`That prompt is too long. Keep it under ${PROMPT_MAX} characters.`);
  const current = await getActivePrompt(db);
  if (current.prompt === text) return current; // nothing changed, no new version
  const version = current.version + 1;
  await db.prepare(`INSERT INTO prompt_versions (version, created_at, created_by, prompt) VALUES (?, ?, ?, ?)`)
    .bind(version, now.toISOString(), by, text).run();
  await db.prepare(`DELETE FROM prompt_versions WHERE version <= ?`).bind(version - PROMPT_HISTORY).run();
  return { version, prompt: text };
}

export async function listPromptVersions(db, limit = 15) {
  await ensureSchema(db);
  return (await db.prepare(`SELECT * FROM prompt_versions ORDER BY version DESC LIMIT ?`).bind(limit).all()).results || [];
}

export function parseList(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

const CSV_COLUMNS = [
  "created_at", "domain", "status", "visitor_email", "site_emails", "site_phones", "contact_page",
  "social_links", "note_problem", "note_why", "note_fix", "site_title", "input_url", "final_url",
  "from_cache", "country", "stage", "owner", "admin_notes", "prompt_version", "lead_score", "follow_up", "id",
];
const LIST_COLUMNS = new Set(["site_emails", "site_phones", "social_links"]);

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // Stop spreadsheet apps from running a cell as a formula. Site content is written by strangers.
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function toCsv(rows) {
  const lines = [CSV_COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(
      CSV_COLUMNS.map((col) => csvCell(LIST_COLUMNS.has(col) ? parseList(row[col]).join("; ") : row[col])).join(","),
    );
  }
  return lines.join("\r\n") + "\r\n";
}
