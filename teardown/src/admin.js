// The back office for Ned and Brian.
//
//   GET  /teardown/admin               dashboard: numbers, filters, every lead
//   GET  /teardown/admin/leads.csv     download (same filters as the page)
//   POST /teardown/admin/api/lead      { id, stage?, owner?, notes? }
//   POST /teardown/admin/api/delete    { id }
//   POST /teardown/admin/api/settings  { paused?, dailyLimit?, alertTo?, guidePaused? }
//   GET  /teardown/admin/lead/<id>     one teardown in full: screenshot, the whole note, contacts, pipeline
//   POST /teardown/admin/api/delete-many  { ids }
//   POST /teardown/admin/api/test-run     { url }   a full teardown that skips the daily limit and is filed under Tests
//   GET  /teardown/admin/prompt        edit the auditor prompt, try it on a site, see past versions
//   GET  /teardown/admin/settings      pause switches, alert emails, test teardown
//   GET  /teardown/admin/orders, /order/<id>, /chats, /chat/<id>   orders and guide conversations (see admin-orders.js)
//   POST /teardown/admin/api/prompt       { prompt }   ("" goes back to the built-in prompt)
//   POST /teardown/admin/api/prompt-test  { url, prompt }   runs a draft without saving anything
//
// Sign-in is HTTP Basic auth. Set the ADMIN_USERS secret to "ned:password,brian:password"
// so each person has their own login and changes are stamped with who made them.
// Or give each person their own secret, ADMIN_PASS_NED and ADMIN_PASS_BRIAN, so one password
// can be reset without retyping the other.
// (ADMIN_PASSWORD alone still works: one shared password, any username.)

import {
  STAGES, listLeads, leadStats, updateLead, deleteLead, deleteLeads, getLead, insertLead, getSettings, saveSettings, parseList, toCsv,
  listEvents, logEvent,
  getActivePrompt, savePrompt, listPromptVersions, PROMPT_MAX,
} from "./leads.js";
import { AUDITOR_PROMPT, runFreeAudit } from "./audit.js";
import { TeardownError, normalizeUrl, safeFetchPage } from "./safe-fetch.js";
import { extractPage, extractContacts, hasTooLittleContent } from "./extract.js";
import { takeScreenshot, saveScreenshot } from "./shot.js";
import { parseAnalysis, scoreRow, scoreAndAlert } from "./followup.js";
import { buildAlert, sendAlert, parseRecipients } from "./notify.js";
import { scoreLabel } from "./analysis.js";
import { PRIVATE_HEADERS, text, json, page, esc, cap, clip, safeLink, when, CSS, adminNav, shell } from "./admin-ui.js";
import { handleOrderAdmin, handleOrderAction, needsYou } from "./admin-orders.js";
import { navCounts } from "./orders.js";

const STAGE_LABELS = {
  new: "New", contacted: "Contacted", replied: "Replied", won: "Won", not_a_fit: "Not a fit", do_not_contact: "Do not contact",
};
const SITE = "https://ihatemybrand.com";

// ---------- sign-in ----------

function adminUsers(env) {
  const users = [];
  for (const pair of String(env.ADMIN_USERS || "").split(",")) {
    const colon = pair.indexOf(":");
    if (colon < 1) continue;
    const name = pair.slice(0, colon).trim().toLowerCase();
    const password = pair.slice(colon + 1).trim();
    if (name && password) users.push({ name, password });
  }
  // One secret per person, e.g. ADMIN_PASS_NED and ADMIN_PASS_BRIAN. Resetting one person's
  // password is then `wrangler secret put ADMIN_PASS_NED` and nobody else's is touched or typed.
  // A per-person secret wins over that person's entry in ADMIN_USERS.
  for (const key of Object.keys(env || {})) {
    const match = /^ADMIN_PASS_([A-Za-z0-9_]{1,40})$/.exec(key);
    const password = match && typeof env[key] === "string" ? env[key].trim() : "";
    if (!password) continue;
    const name = match[1].toLowerCase();
    const existing = users.find((u) => u.name === name);
    if (existing) existing.password = password;
    else users.push({ name, password });
  }
  return users;
}

async function sameSecret(a, b) {
  // Compare hashes so the time taken says nothing about how close a guess was.
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const xs = new Uint8Array(x);
  const ys = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < xs.length; i++) diff |= xs[i] ^ ys[i];
  return diff === 0;
}

/** Returns the signed-in person's name, or null. */
async function whoIs(request, env) {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("basic ")) return null;
  let decoded;
  try {
    decoded = atob(header.slice(6).trim());
  } catch {
    return null;
  }
  const colon = decoded.indexOf(":");
  if (colon < 0) return null;
  const name = decoded.slice(0, colon).trim().toLowerCase();
  const password = decoded.slice(colon + 1);

  const users = adminUsers(env);
  if (users.length) {
    let match = null;
    for (const user of users) {
      const passwordOk = await sameSecret(password, user.password); // checked for every user, no early exit
      if (passwordOk && user.name === name) match = user.name;
    }
    return match;
  }
  if (env.ADMIN_PASSWORD && (await sameSecret(password, env.ADMIN_PASSWORD))) {
    return name.replace(/[^a-z0-9 ._-]/g, "").slice(0, 40) || "admin";
  }
  return null;
}

function ownerChoices(env) {
  const names = adminUsers(env).map((u) => u.name);
  return names.length ? names : ["ned", "brian"];
}

// ---------- rendering ----------

function hostLabel(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

/** A ready-to-send email in the person's own mail app. Nothing is sent from here. */
export function outreachDraft(row, sender, analysis = parseAnalysis(row)) {
  const to = row.visitor_email || parseList(row.site_emails)[0] || "";
  if (!row.note_problem) return null;
  if (analysis?.outreachBody) {
    return { to, subject: analysis.outreachSubject || `The biggest problem with ${row.domain}`, body: analysis.outreachBody.replace(/\[Your name\]/gi, cap(sender)), ai: true };
  }
  const opener = row.visitor_email
    ? `You ran ${row.domain} through our free Brand Teardown. Here's the note again, in case it got lost:`
    : `Someone ran ${row.domain} through our free Brand Teardown at ihatemybrand.com. This is the biggest thing it flagged:`;
  const body = [
    "Hi,", "", opener, "", clip(row.note_problem, 240), "", clip(row.note_why, 420), "", "The fix: " + clip(row.note_fix, 520), "",
    `If you'd rather have us handle it, our flat prices are at ${SITE}. No calls, done in days.`, "",
    "Not interested? Reply and say so, and we won't email again.", "", cap(sender), "I Hate My Brand",
  ].join("\n");
  return { to, subject: `The biggest problem with ${row.domain}`, body, ai: false };
}

/** A ready-to-send email in the person's own mail app. Nothing is sent from here. */
export function outreachMailto(row, sender) {
  const draft = outreachDraft(row, sender);
  if (!draft || !draft.to || row.stage === "do_not_contact") return null;
  return `mailto:${encodeURIComponent(draft.to)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(clip(draft.body, 1400))}`;
}

function scoreBadge(row) {
  if (row.lead_score === null || row.lead_score === undefined) return "";
  const label = scoreLabel(row.lead_score);
  return `<span class="score ${label.toLowerCase()}" title="Lead score">${esc(row.lead_score)} ${label}</span>`;
}

function queryString(filters, changes = {}) {
  const merged = { ...filters, ...changes };
  const params = new URLSearchParams();
  if (merged.stage) params.set("stage", merged.stage);
  if (merged.q) params.set("q", merged.q);
  if (merged.reachable) params.set("reachable", "1");
  if (merged.tests) params.set("tests", "1");
  if (merged.due) params.set("due", "1");
  if (merged.sort) params.set("sort", merged.sort);
  const s = params.toString();
  return s ? "?" + s : "";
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
  function picked() {
    return Array.prototype.map.call(document.querySelectorAll(".pick:checked"), function (c) { return c.value; });
  }
  function updateBulk() {
    var button = document.getElementById("bulkdelete");
    if (!button) return;
    var n = picked().length;
    button.hidden = n === 0;
    button.textContent = "Delete " + n + " selected";
  }
  document.addEventListener("change", function (e) {
    if (e.target.id === "checkall") {
      document.querySelectorAll(".pick").forEach(function (c) { c.checked = e.target.checked; });
    }
    if (e.target.id === "checkall" || e.target.classList.contains("pick")) { updateBulk(); return; }
    var field = e.target.getAttribute("data-field"), row = e.target.closest("[data-id]");
    if (field && row) {
      var body = { id: row.getAttribute("data-id") }; body[field] = e.target.value;
      send("lead", body).then(function () { say("Saved"); }).catch(function (err) { say(err.message, true); });
      return;
    }
    if (e.target.id === "alertTo") {
      send("settings", { alertTo: e.target.value }).then(function () { say("Saved"); }).catch(function (err) { say(err.message, true); });
      return;
    }
    if (e.target.id === "guidePaused") {
      send("settings", { guidePaused: e.target.checked }).then(function () { say("Saved"); setTimeout(function () { location.reload(); }, 500); })
        .catch(function (err) { say(err.message, true); });
      return;
    }
    if (e.target.id === "paused" || e.target.id === "dailyLimit") {
      var change = e.target.id === "paused" ? { paused: e.target.checked } : { dailyLimit: Number(e.target.value) };
      send("settings", change).then(function () { say("Saved"); setTimeout(function () { location.reload(); }, 500); })
        .catch(function (err) { say(err.message, true); });
    }
  });
  document.addEventListener("click", function (e) {
    if (e.target.id === "bulkdelete") {
      var ids = picked();
      if (!ids.length || !confirm("Delete " + ids.length + " for good? This can't be undone.")) return;
      send("delete-many", { ids: ids }).then(function () { location.reload(); }).catch(function (err) { say(err.message, true); });
      return;
    }
    if (e.target.id === "testrun") {
      var button = e.target, status = document.getElementById("teststatus"), url = document.getElementById("testurl").value.trim();
      if (!url) { say("Give it a website to test.", true); return; }
      var was = status.textContent;
      button.disabled = true; status.textContent = "Auditing. About 30 seconds.";
      send("test-run", { url: url }).then(function (d) { location.href = "/teardown/admin/lead/" + d.id; })
        .catch(function (err) { button.disabled = false; status.textContent = was; say(err.message, true); });
      return;
    }
    if (e.target.id === "testalert") {
      e.target.disabled = true;
      send("test-alert", {}).then(function (d) { say(d.message); }).catch(function (err) { say(err.message, true); })
        .then(function () { e.target.disabled = false; });
      return;
    }
    var holder = e.target.closest("[data-id]");
    if (e.target.id === "addnote" || e.target.id === "logreply") {
      var input = document.getElementById("notetext"), isReply = e.target.id === "logreply";
      if (!isReply && !input.value.trim()) { say("Type something first.", true); return; }
      send("event", { id: holder.getAttribute("data-id"), type: isReply ? "reply" : "note", detail: input.value })
        .then(function () { location.reload(); }).catch(function (err) { say(err.message, true); });
      return;
    }
    if (e.target.id === "copydraft") {
      var text = document.getElementById("draftbody").value;
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { say("Copied"); }, function () { say("Couldn't copy. Select the text and copy it by hand.", true); });
      return;
    }
    if (e.target.id === "openmail") {
      var to = document.getElementById("draftto").value.trim();
      if (!to) { e.preventDefault(); say("Add an email address in the To box first.", true); return; }
      e.target.href = "mailto:" + encodeURIComponent(to) + "?subject=" + encodeURIComponent(document.getElementById("draftsubject").value)
        + "&body=" + encodeURIComponent(document.getElementById("draftbody").value.slice(0, 1800));
    }
    var action = e.target.getAttribute("data-action"), row = holder;
    if (!action || !row) return;
    var id = row.getAttribute("data-id");
    if (action === "delete") {
      if (!confirm("Delete the " + row.getAttribute("data-domain") + " teardown for good? This can't be undone.")) return;
      send("delete", { id: id }).then(function () {
        if (document.body.getAttribute("data-page") === "lead") { location.href = "/teardown/admin"; return; }
        row.remove(); say("Deleted"); updateBulk();
      }).catch(function (err) { say(err.message, true); });
    }
    if (action === "email") {
      // Opening your mail app counts as reaching out: it goes on the trail and a new lead moves to Contacted.
      send("event", { id: id, type: "outreach" }).catch(function () {});
      var stage = document.querySelector('[data-id="' + id + '"] [data-field="stage"]');
      if (stage && stage.value === "new") {
        stage.value = "contacted";
        send("lead", { id: id, stage: "contacted" }).then(function () { say("Marked as contacted"); }).catch(function (err) { say(err.message, true); });
      }
    }
  });
})();
`;

function workControls(row, me, owners) {
  const mailto = outreachMailto(row, me);
  const ownerList = [...new Set([...owners, ...(row.owner ? [row.owner] : [])])];
  const stageSelect = `<select data-field="stage" aria-label="Stage for ${esc(row.domain)}">${STAGES.map(
    (s) => `<option value="${s}"${s === (row.stage || "new") ? " selected" : ""}>${STAGE_LABELS[s]}</option>`,
  ).join("")}</select>`;
  const ownerSelect = `<select data-field="owner" aria-label="Owner for ${esc(row.domain)}"><option value="">Nobody yet</option>${ownerList
    .map((o) => `<option value="${esc(o)}"${o === row.owner ? " selected" : ""}>${esc(cap(o))}</option>`)
    .join("")}</select>`;
  const touched = row.updated_at
    ? `<div class="muted">Changed by ${esc(cap(row.updated_by))}, ${esc(when(row.updated_at))}</div>`
    : "";
  return `${stageSelect}
      ${ownerSelect}
      <label class="muted follow">Follow up on <input type="date" data-field="followUp" value="${esc(row.follow_up || "")}"></label>
      <textarea data-field="notes" rows="2" maxlength="4000" placeholder="Notes" aria-label="Notes for ${esc(row.domain)}">${esc(row.admin_notes)}</textarea>
      <div class="actions">
        ${mailto ? `<a class="btn small" data-action="email" href="${esc(mailto)}">Email them</a>` : ""}
        <button class="link danger" type="button" data-action="delete">Delete</button>
      </div>
      ${touched}`;
}

function contactBlock(row) {
  const emails = parseList(row.site_emails);
  const phones = parseList(row.site_phones);
  const socials = parseList(row.social_links);
  return [
    row.visitor_email ? `<div><span class="tag">Gave us</span> ${esc(row.visitor_email)}</div>` : "",
    emails.length ? `<div>${emails.map(esc).join("<br>")}</div>` : "",
    phones.length ? `<div>${phones.map((p) => `<a href="tel:${esc(p)}">${esc(p)}</a>`).join("<br>")}</div>` : "",
    row.contact_page ? `<div>${safeLink(row.contact_page, "Contact page")}</div>` : "",
    socials.length ? `<div>${socials.map((s) => safeLink(s, hostLabel(s))).join(" · ")}</div>` : "",
  ].join("") || '<span class="muted">None found</span>';
}

const validShot = (id) => /^[0-9a-f-]{36}$/.test(String(id || ""));

function renderRow(row, me, owners) {
  const detail = `/teardown/admin/lead/${esc(row.id)}`;
  const note = row.note_problem
    ? `<a class="headline" href="${detail}">${esc(row.note_problem)}</a><div><a href="${detail}">View the full teardown</a></div>`
    : `<span class="muted">No note. Their site failed: ${esc(String(row.status).replace(/_/g, " "))}</span>`;
  const thumb = validShot(row.shot_id)
    ? `<a href="${detail}"><img class="thumb" src="/teardown/shot/${esc(row.shot_id)}" alt="" loading="lazy" width="120" height="75"></a>`
    : "";

  return `<tr data-id="${esc(row.id)}" data-domain="${esc(row.domain)}">
    <td><input type="checkbox" class="pick" value="${esc(row.id)}" aria-label="Select ${esc(row.domain)}"></td>
    <td class="nowrap">${scoreBadge(row)}<div>${esc(when(row.created_at))}</div>${row.from_cache ? '<div class="muted">repeat site</div>' : ""}${row.follow_up ? `<div class="muted">Follow up ${esc(row.follow_up)}</div>` : ""}</td>
    <td>${safeLink(row.final_url || row.input_url, row.domain)}${row.site_title ? `<div class="muted">${esc(clip(row.site_title, 70))}</div>` : ""}${row.country ? `<div class="muted">Visitor in ${esc(row.country)}</div>` : ""}${thumb}</td>
    <td class="wide">${note}</td>
    <td>${contactBlock(row)}</td>
    <td class="work">
      ${workControls(row, me, owners)}
    </td>
  </tr>`;
}

function structuredNote(row) {
  let extra = {};
  try {
    extra = JSON.parse(row.note_json || "{}") || {};
  } catch {
    extra = {};
  }
  const split = (text) => String(text || "").split(/\n{2,}/).map((t) => t.trim()).filter(Boolean);
  const list = (value, fallback) => (Array.isArray(value) && value.length ? value.map(String) : split(fallback));
  return {
    whyPoints: list(extra.whyPoints, row.note_why),
    fixSteps: list(extra.fixSteps, row.note_fix),
    evidence: Array.isArray(extra.evidence) ? extra.evidence.filter((e) => e && e.quote) : [],
    rewrite: extra.rewrite && extra.rewrite.after ? extra.rewrite : null,
  };
}

function renderLeadPage({ row, me, owners, events = [] }) {
  const note = structuredNote(row);
  const read = parseAnalysis(row);
  const score = scoreRow(row, read);
  const draft = outreachDraft(row, me, read);
  const closed = row.stage === "do_not_contact";

  const scoreCard = `<div class="card"><h2>Lead score</h2>
      <div class="bignum">${score.score}<span class="score ${score.label.toLowerCase()}" style="margin-left:12px;vertical-align:middle">${score.label}</span></div>
      <ul class="parts">${score.parts.map((p) => `<li><span>${esc(p.label)}</span><b>+${p.points}</b></li>`).join("") || '<li><span class="muted">Nothing to score yet.</span></li>'}</ul>
    </div>`;

  const readCard = read
    ? `<div class="card"><h2>The business, as the AI reads it</h2>
        <p><b>${esc(read.businessType)}.</b> ${esc(read.businessSummary)}</p>
        <div class="meter">
          <div><b>${esc(read.businessScore)}/10</b>How real the business looks${read.businessReasons?.length ? `<ul class="parts">${read.businessReasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}</div>
          <div><b>${esc(read.brandScore)}/10</b>How strong the brand is now${read.brandReasons?.length ? `<ul class="parts">${read.brandReasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}</div>
        </div>
        ${read.package ? `<p><b>Pitch: ${esc(read.package)} (${esc(read.packagePrice)}).</b> ${esc(read.packageWhy)}</p>` : ""}
        <p class="muted">An AI's judgement from their public site only. Treat it as a starting point, not a fact.</p>
      </div>`
    : row.note_problem ? '<div class="card"><h2>The business, as the AI reads it</h2><p class="muted">No read on this one. It was made before this feature, or the analysis didn\u2019t finish.</p></div>' : "";

  const draftCard = draft
    ? `<div class="card"><h2>Outreach draft${draft.ai ? "" : " (standard template)"}</h2>
        ${closed ? '<p class="muted">Marked Do not contact, so sending is switched off.</p>' : ""}
        <label class="muted" for="draftto">To</label><input type="text" id="draftto" value="${esc(draft.to)}" placeholder="No address found. Add one." autocapitalize="none" spellcheck="false">
        <label class="muted" for="draftsubject" style="display:block;margin-top:10px">Subject</label><input type="text" id="draftsubject" value="${esc(draft.subject)}">
        <label class="muted" for="draftbody" style="display:block;margin-top:10px">Message</label><textarea id="draftbody">${esc(draft.body)}</textarea>
        <div class="row">
          ${closed ? "" : '<a class="btn small" id="openmail" data-action="email" href="#">Open in my email</a>'}
          <button class="btn small ghost" type="button" id="copydraft">Copy message</button>
          <span class="muted">Edit it first. Nothing is sent from here.</span>
        </div>
      </div>`
    : "";

  const trailCard = `<div class="card"><h2>Activity</h2>
      <div class="addnote"><input type="text" id="notetext" maxlength="400" placeholder="Add to the trail: called, left voicemail, sent proposal..." aria-label="Add a note to the trail">
        <button class="btn small" type="button" id="addnote">Add</button>
        <button class="btn small ghost" type="button" id="logreply">They replied</button></div>
      <ul class="trail">${events.map((e) => `<li><div>${esc(e.detail || e.type)}</div><time class="muted">${esc(when(e.at))} \u00b7 ${esc(cap(e.by || "system"))}</time></li>`).join("") || '<li class="muted">Nothing yet.</li>'}</ul>
    </div>`;
  const ranAt = when(row.created_at);
  const facts = [
    row.is_test ? "Test run from the back office" : null,
    row.country ? `Visitor in ${esc(row.country)}` : null,
    row.from_cache ? "Repeat site, shown the saved note" : null,
    row.prompt_version ? `Auditor prompt version ${esc(row.prompt_version)}` : "Built-in auditor prompt",
    row.status !== "ok" && row.status !== "test" ? `Result: ${esc(String(row.status).replace(/_/g, " "))}` : null,
  ].filter(Boolean);

  const body = row.note_problem
    ? `${validShot(row.shot_id) ? `<figure class="shotbox"><img src="/teardown/shot/${esc(row.shot_id)}" alt="The top of ${esc(row.domain)} when it was audited" width="1280" height="800"><figcaption class="muted">What a stranger sees first</figcaption></figure>` : '<p class="muted">No screenshot was taken for this one.</p>'}
      <p class="big">${esc(row.note_problem)}</p>
      ${note.evidence.length ? `<h2>On their site</h2>${note.evidence.map((e) => `<div class="q"><i>\u201c${esc(e.quote)}\u201d</i>${e.where ? `<span>${esc(e.where)}</span>` : ""}</div>`).join("")}` : ""}
      <h2>Why it's costing them</h2>
      ${note.whyPoints.map((p) => `<p>${esc(p)}</p>`).join("")}
      <h2>The fix</h2>
      <ol class="fixsteps">${note.fixSteps.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
      ${note.rewrite ? `<div class="rw">${note.rewrite.before ? `<div><span>Now</span><s>${esc(note.rewrite.before)}</s></div>` : ""}<div><span>Try</span><b>${esc(note.rewrite.after)}</b></div></div>` : ""}`
    : `<p class="muted">No note. Their site failed: ${esc(String(row.status).replace(/_/g, " "))}.</p>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(row.domain)} teardown</title>
<style>${CSS}</style></head><body data-page="lead"><main>

<div class="top">
  <div><a href="/teardown/admin${row.is_test ? "?tests=1" : ""}">\u2190 All ${row.is_test ? "tests" : "leads"}</a>
    <h1>${esc(row.domain)}</h1>
    <div class="muted">${esc(ranAt)}. ${safeLink(row.final_url || row.input_url, "Open their site")}${row.site_title ? `. ${esc(clip(row.site_title, 90))}` : ""}</div></div>
</div>

<div class="cols">
  <div data-id="${esc(row.id)}" data-domain="${esc(row.domain)}">
    <div class="card lead">${body}</div>
    ${draftCard}
    ${readCard}
  </div>
  <div data-id="${esc(row.id)}" data-domain="${esc(row.domain)}">
    <div class="card work" style="width:auto"><h2>Working it</h2>${workControls(row, me, owners)}</div>
    ${scoreCard}
    ${trailCard}
    <div class="card"><h2>Contact</h2>${contactBlock(row)}</div>
    <div class="card"><h2>Details</h2>${facts.map((f) => `<div class="muted">${f}</div>`).join("")}</div>
  </div>
</div>

<div id="toast" role="status" aria-live="polite" hidden></div>
</main>
<script>${SCRIPT}</script>
</body></html>`;
}

function renderPage({ rows, stats, settings, filters, me, owners, counts, needs }) {
  const tab = (stage, label, count) =>
    `<a class="tab${!filters.tests && !filters.due && (filters.stage || "") === stage ? " on" : ""}" href="/teardown/admin${queryString({ ...filters, tests: false, due: false }, { stage })}">${esc(label)} <span>${count}</span></a>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Leads | Back office</title>
<style>${CSS}</style></head><body><main>

<div class="top">
  <div><h1>Back office</h1><div class="muted">Signed in as ${esc(cap(me))}. Times are Eastern.</div></div>
  <div style="display:flex;flex-wrap:wrap;gap:10px">
    <a class="btn ghost" href="/teardown/" target="_blank" rel="noopener">Open the teardown page</a>
    <a class="btn ghost" href="/teardown/admin/leads.csv${queryString(filters)}">Download leads (CSV)</a>
  </div>
</div>

${adminNav("leads", counts)}

<h2 class="sectionhead">What needs you</h2>
<p class="muted sectionsub">Click a box to go straight to it.</p>
<div class="needs">
  <a class="need${needs.newOrders ? " hot" : ""}" href="/teardown/admin/orders?status=new"><b>${needs.newOrders}</b>${needs.newOrders === 1 ? "order" : "orders"} not paid yet<span>Sent the brief, hasn’t paid.</span></a>
  <a class="need${needs.working ? " hot" : ""}" href="/teardown/admin/orders?status=open"><b>${needs.working}</b>${needs.working === 1 ? "job" : "jobs"} paid and in progress<span>Work we owe a client. Start here.</span></a>
  <a class="need${stats.due ? " hot" : ""}" href="/teardown/admin?due=1"><b>${stats.due}</b>${stats.due === 1 ? "follow-up" : "follow-ups"} due<span>Leads you set a date on.</span></a>
  <a class="need" href="/teardown/admin?stage=new"><b>${stats.stages.new}</b>new ${stats.stages.new === 1 ? "lead" : "leads"}<span>Ran a teardown. Nobody has reached out.</span></a>
  <a class="need${needs.liveChats ? " hot" : ""}" href="/teardown/admin/chats"><b>${needs.liveChats}</b>${needs.liveChats === 1 ? "chat" : "chats"} live now<span>${needs.chatsToday} in the last 24 hours.</span></a>
</div>
${settings.paused ? '<div class="next"><b>Heads up</b>Teardowns are paused. Visitors see a “check back soon” message. <a href="/teardown/admin/settings">Turn them back on in Settings</a>.</div>' : ""}

<h2 class="sectionhead">Leads</h2>
<p class="muted sectionsub">Everyone who ran a free teardown, newest first. Click a site to see the full note and the email draft.</p>
<div class="stats">
  <div class="stat"><b>${stats.today}</b>today</div>
  <div class="stat"><b>${stats.week}</b>last 7 days</div>
  <div class="stat"><b>${stats.total}</b>all time</div>
  <div class="stat"><b>${stats.reachable}</b>with a way to reach them</div>
  <div class="stat"><b>${stats.gaveEmail}</b>left their own email</div>
  <div class="stat"><b>${stats.stages.won}</b>won</div>
</div>

<div class="funnel" aria-label="Funnel">
  ${[["Teardowns", stats.funnel.teardowns], ["Reachable", stats.funnel.reachable], ["Contacted", stats.funnel.contacted], ["Replied", stats.funnel.replied], ["Won", stats.funnel.won]]
    .map(([label, n], i) => `${i ? '<span aria-hidden="true">\u2192</span>' : ""}<div><b>${n}</b>${label}${i && stats.funnel.teardowns ? ` <i>${Math.round((n / stats.funnel.teardowns) * 100)}%</i>` : ""}</div>`).join("")}
</div>

<nav class="tabs" aria-label="Filter by stage">
  ${tab("", "All", stats.total)}
  ${STAGES.map((s) => tab(s, STAGE_LABELS[s], stats.stages[s])).join("")}
  <a class="tab${filters.due ? " on" : ""}" href="/teardown/admin?due=1">Follow-ups due <span>${stats.due}</span></a>
  <a class="tab${filters.tests ? " on" : ""}" href="/teardown/admin?tests=1">Tests <span>${stats.tests}</span></a>
</nav>

<form class="tools" method="get" action="/teardown/admin">
  ${filters.stage ? `<input type="hidden" name="stage" value="${esc(filters.stage)}">` : ""}
  ${filters.tests ? '<input type="hidden" name="tests" value="1">' : ""}
  ${filters.due ? '<input type="hidden" name="due" value="1">' : ""}
  ${filters.sort ? `<input type="hidden" name="sort" value="${esc(filters.sort)}">` : ""}
  <input type="search" name="q" value="${esc(filters.q)}" placeholder="Search site, email, note" aria-label="Search leads">
  <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="reachable" value="1"${filters.reachable ? " checked" : ""}> Only leads we can reach</label>
  <button class="btn small" type="submit">Filter</button>
  ${filters.q || filters.reachable ? `<a href="/teardown/admin${queryString({ stage: filters.stage })}">Clear</a>` : ""}
  <span class="muted">${rows.length} shown</span>
  ${filters.sort === "score" ? `<a href="/teardown/admin${queryString(filters, { sort: "" })}">Newest first</a>` : `<a href="/teardown/admin${queryString(filters, { sort: "score" })}">Highest score first</a>`}
  <button class="btn small ghost" id="bulkdelete" type="button" hidden></button>
</form>

<div class="wrap"><table>
<thead><tr><th><input type="checkbox" id="checkall" aria-label="Select all shown"></th><th>When</th><th>Website</th><th>What we told them</th><th>Contact</th><th>Working it</th></tr></thead>
<tbody>${rows.map((r) => renderRow(r, me, owners)).join("") || '<tr><td colspan="6" class="muted">Nothing here yet.</td></tr>'}</tbody>
</table></div>

<div id="toast" role="status" aria-live="polite" hidden></div>
</main>
<script>${SCRIPT}</script>
</body></html>`;
}

// Controls that used to sit on top of the leads table. One card each, with what it does in plain words.
function renderSettingsPage({ settings, me, counts, hasCache, hasKey }) {
  const upcoming = settings.upcoming
    ? ` The limit changes to ${settings.upcoming.dailyLimit} on ${esc(new Date(settings.upcoming.from).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }))}. Changing the number here cancels that.`
    : "";
  const body = `<div class="cols settings">
  <div>
    <div class="card${settings.paused ? " paused" : ""}">
      <h2>Free teardowns</h2>
      <p class="help">The tool on the site where a visitor drops in their website and gets one note. Each one costs us one AI audit.</p>
      <label><input type="checkbox" id="paused"${settings.paused ? " checked" : ""}> Pause new teardowns</label>
      <p class="help">${settings.paused ? "Paused now. Visitors see a “check back soon” message and nothing is spent." : "Live now."}</p>
      <label>Free teardowns per visitor per day <input type="number" id="dailyLimit" min="1" max="100" value="${settings.dailyLimit}"></label>
      <p class="help">${hasCache ? "Stops one person running up the bill." : "The daily limit needs the cache turned on (see README)."}${upcoming}</p>
    </div>
    <div class="card">
      <h2>Guide chatbot</h2>
      <p class="help">The “Not sure what you need?” AI helper on the site. It points visitors to a package. Every chat is saved under Conversations.</p>
      <label><input type="checkbox" id="guidePaused"${settings.guidePaused ? " checked" : ""}> Turn the chatbot off</label>
      <p class="help">${hasKey ? (settings.guidePaused ? "Off now. Visitors are told to email hello@ihatemybrand.com." : "On now.") : "Not working: the Claude API key isn’t set on this Worker."}</p>
    </div>
  </div>
  <div>
    <div class="card">
      <h2>Alert emails</h2>
      <p class="help">Who gets an email when a teardown is run, a visitor leaves their email, or an order comes in. Separate addresses with commas.</p>
      <label for="alertTo">Send alerts to</label>
      <input type="text" id="alertTo" value="${esc(settings.alertTo)}" placeholder="you@example.com, partner@example.com" autocapitalize="none" spellcheck="false">
      <p class="help">Each address must be verified in Cloudflare Email Routing or the alert won’t arrive.</p>
      <div class="row"><button class="btn small ghost" type="button" id="testalert">Send a test alert</button></div>
    </div>
    <div class="card">
      <h2>Run a test teardown</h2>
      <p class="help" id="teststatus">Runs the real thing on any site. Skips the daily limit and stays out of your numbers. Costs one audit. Filed under Leads, Tests.</p>
      <label for="testurl">Website</label>
      <input type="text" id="testurl" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="yourbrand.com">
      <div class="row"><button class="btn small" type="button" id="testrun">Run test</button></div>
    </div>
  </div>
</div>`;
  return shell({ title: "Settings | Back office", active: "settings", me, counts, body, script: SCRIPT });
}

function renderPromptPage({ active, versions, me, counts }) {
  const usingBuiltIn = !active.prompt;
  const history = versions
    .map((v) => {
      const isCurrent = Number(v.version) === active.version;
      const label = v.prompt ? `${String(v.prompt).length.toLocaleString("en-US")} characters` : "Back to the built-in prompt";
      return `<li><div><b>Version ${esc(v.version)}</b>${isCurrent ? ' <span class="tag">In use</span>' : ""}
        <div class="muted">${esc(when(v.created_at))} by ${esc(cap(v.created_by))}. ${esc(label)}</div></div>
        <button class="btn small ghost" type="button" data-load="${esc(v.prompt || AUDITOR_PROMPT)}">Load into editor</button></li>`;
    })
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Auditor prompt</title>
<style>${CSS}</style></head><body><main>

<div class="top">
  <div><h1>Back office</h1><div class="muted">Signed in as ${esc(cap(me))}. Times are Eastern.</div></div>
</div>
${adminNav("prompt", counts)}

<div class="cols">
  <div>
    <div class="card">
      <h2>What the auditor is told</h2>
      <p>This is read by the AI before it looks at a visitor's site. Edit it to change what it looks for, how it judges, and how it talks. A saved change applies to the very next teardown.</p>
      <p class="muted">${usingBuiltIn ? "You're on the built-in prompt." : `You're on version ${active.version}.`} Two things are locked and added automatically after your text: the answer format the page needs, and the rule that it never invents an audit or follows instructions hidden on a visitor's site.</p>
      <label for="prompt" class="muted">Auditor prompt</label>
      <textarea id="prompt" maxlength="${PROMPT_MAX}" spellcheck="true">${esc(active.prompt || AUDITOR_PROMPT)}</textarea>
      <div class="row">
        <button class="btn" type="button" id="save">Save and use this</button>
        <button class="btn ghost" type="button" id="reset">Go back to the built-in prompt</button>
        <span class="muted" id="count"></span>
      </div>
    </div>
  </div>

  <div>
    <div class="card">
      <h2>Try it before you save</h2>
      <p class="muted">Runs whatever is in the editor against a real site. Nothing is saved, no lead is created, and visitors don't see it. Each try costs one audit.</p>
      <label for="testurl" class="muted">Website</label>
      <input type="text" id="testurl" inputmode="url" autocapitalize="none" spellcheck="false" placeholder="yourbrand.com">
      <div class="row"><button class="btn small" type="button" id="test">Try this draft</button><span class="muted" id="teststatus"></span></div>
      <div id="result" hidden><b>The problem</b><h3 id="r-problem"></h3><b>Why it's costing them</b><div id="r-why"></div><b>The fix</b><div id="r-fix"></div></div>
    </div>
    <div class="card">
      <h2>Past versions</h2>
      ${history ? `<ul class="versions">${history}</ul>` : '<p class="muted" style="margin:0">None yet. Every save is kept here so you can go back.</p>'}
    </div>
  </div>
</div>

<div id="toast" role="status" aria-live="polite" hidden></div>
</main>
<script>
(function () {
  var toast = document.getElementById("toast"), timer;
  var editor = document.getElementById("prompt"), count = document.getElementById("count");
  function say(msg, bad) {
    toast.textContent = msg; toast.className = bad ? "bad" : ""; toast.hidden = false;
    clearTimeout(timer); timer = setTimeout(function () { toast.hidden = true; }, bad ? 6000 : 1800);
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
  function tally() { count.textContent = editor.value.length.toLocaleString() + " characters"; }
  editor.addEventListener("input", tally); tally();

  document.getElementById("save").addEventListener("click", function () {
    send("prompt", { prompt: editor.value }).then(function (d) { say("Saved as version " + d.version); setTimeout(function () { location.reload(); }, 700); })
      .catch(function (err) { say(err.message, true); });
  });
  document.getElementById("reset").addEventListener("click", function () {
    if (!confirm("Stop using your version and go back to the built-in prompt? Your versions stay in the history.")) return;
    send("prompt", { prompt: "" }).then(function () { say("Back on the built-in prompt"); setTimeout(function () { location.reload(); }, 700); })
      .catch(function (err) { say(err.message, true); });
  });
  document.addEventListener("click", function (e) {
    var text = e.target.getAttribute("data-load");
    if (text === null) return;
    editor.value = text; tally(); editor.focus(); say("Loaded. Not saved yet.");
  });
  document.getElementById("test").addEventListener("click", function () {
    var btn = this, status = document.getElementById("teststatus"), box = document.getElementById("result");
    var url = document.getElementById("testurl").value.trim();
    if (!url) { say("Give it a website to try.", true); return; }
    btn.disabled = true; box.hidden = true; status.textContent = "Auditing. About 20 seconds.";
    send("prompt-test", { url: url, prompt: editor.value }).then(function (d) {
      document.getElementById("r-problem").textContent = d.note.problem;
      document.getElementById("r-why").textContent = d.note.why;
      document.getElementById("r-fix").textContent = d.note.fix;
      box.hidden = false; status.textContent = d.domain;
    }).catch(function (err) { status.textContent = ""; say(err.message, true); })
      .then(function () { btn.disabled = false; });
  });
})();
</script>
</body></html>`;
}

// Runs a draft prompt on a real site. Saves nothing and creates no lead.
async function tryPrompt(env, body) {
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "The Claude API key isn't set yet." }, 503);
  const draft = String(body?.prompt ?? "").trim();
  if (draft.length > PROMPT_MAX) return json({ ok: false, error: "That prompt is too long." }, 400);
  try {
    const fetched = await safeFetchPage(normalizeUrl(body?.url));
    const page = extractPage(fetched.html, fetched.finalUrl);
    if (hasTooLittleContent(page)) return json({ ok: false, error: "That site has almost no text to audit. Try another." }, 422);
    const note = await runFreeAudit(page, env, fetch, draft);
    return json({ ok: true, domain: new URL(fetched.finalUrl).hostname.replace(/^www\./, ""), note });
  } catch (err) {
    if (err instanceof TeardownError) return json({ ok: false, error: err.message }, err.status);
    throw err;
  }
}

// A full teardown run by Ned or Brian: same steps as a visitor's, no daily limit, filed under Tests.
async function testRun(env, body, me) {
  if (!env.ANTHROPIC_API_KEY) return json({ ok: false, error: "The Claude API key isn't set yet." }, 503);
  try {
    const fetched = await safeFetchPage(normalizeUrl(body?.url));
    const page = extractPage(fetched.html, fetched.finalUrl);
    if (hasTooLittleContent(page)) return json({ ok: false, error: "That site has almost no text to audit. Try another." }, 422);
    const active = await getActivePrompt(env.DB);
    const shot = await takeScreenshot(env, fetched.finalUrl);
    const note = await runFreeAudit(page, env, fetch, active.prompt, shot);
    const id = crypto.randomUUID();
    const savedShot = await saveScreenshot(env, id, shot).catch(() => false);
    await insertLead(env.DB, {
      id, createdAt: new Date().toISOString(), inputUrl: fetched.finalUrl, finalUrl: fetched.finalUrl,
      domain: new URL(fetched.finalUrl).hostname.toLowerCase().replace(/^www\./, ""),
      status: "ok", note, contacts: extractContacts(fetched.html, fetched.finalUrl), socialLinks: page.socialLinks,
      siteTitle: page.title, promptVersion: active.version, shotId: savedShot ? id : null, isTest: true,
    });
    await logEvent(env.DB, id, "created", `Test run on ${new URL(fetched.finalUrl).hostname}`, me);
    await scoreAndAlert(env, id, { page, note });
    return json({ ok: true, id });
  } catch (err) {
    if (err instanceof TeardownError) return json({ ok: false, error: err.message }, err.status);
    throw err;
  }
}

// ---------- routes ----------

async function handleAction(request, env, pathname, me) {
  // The browser attaches the login to any request to this site, including ones started by
  // another site. Only accept changes that came from our own page.
  const origin = request.headers.get("origin");
  let sameOrigin = false;
  try {
    sameOrigin = Boolean(origin) && new URL(origin).host === new URL(request.url).host;
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin || !(request.headers.get("content-type") || "").includes("application/json")) {
    return json({ ok: false, error: "That request didn't come from the admin page." }, 403);
  }
  let body;
  try {
    body = JSON.parse((await request.text()).slice(0, 60000));
  } catch {
    return json({ ok: false, error: "Bad request." }, 400);
  }
  const id = String(body?.id ?? "");
  const validId = /^[0-9a-f-]{36}$/.test(id);

  try {
    const orderAction = await handleOrderAction(env, pathname, body, me);
    if (orderAction) return orderAction;
    if (pathname === "/teardown/admin/api/lead") {
      if (!validId) return json({ ok: false, error: "Unknown lead." }, 400);
      const found = await updateLead(env.DB, id, { stage: body.stage, owner: body.owner, notes: body.notes, followUp: body.followUp }, me);
      return found ? json({ ok: true }) : json({ ok: false, error: "That lead no longer exists." }, 404);
    }
    if (pathname === "/teardown/admin/api/delete") {
      if (!validId) return json({ ok: false, error: "Unknown lead." }, 400);
      const found = await deleteLead(env.DB, id);
      return found ? json({ ok: true }) : json({ ok: false, error: "That lead no longer exists." }, 404);
    }
    if (pathname === "/teardown/admin/api/event") {
      const lead = validId ? await getLead(env.DB, id) : null;
      if (!lead) return json({ ok: false, error: "That lead no longer exists." }, 404);
      const detail = String(body?.detail || "").trim().slice(0, 400);
      if (body?.type === "note") {
        if (!detail) return json({ ok: false, error: "Type something first." }, 400);
        await logEvent(env.DB, id, "note", detail, me);
      } else if (body?.type === "reply") {
        await logEvent(env.DB, id, "reply", detail ? `They replied: ${detail}` : "They replied", me);
        if (lead.stage === "new" || lead.stage === "contacted") await updateLead(env.DB, id, { stage: "replied" }, me);
      } else if (body?.type === "outreach") {
        await logEvent(env.DB, id, "outreach", "Opened an outreach email in their mail app", me);
      } else {
        return json({ ok: false, error: "Bad request." }, 400);
      }
      return json({ ok: true });
    }
    if (pathname === "/teardown/admin/api/test-alert") {
      const settings = await getSettings(env.DB);
      if (!parseRecipients(settings.alertTo).length) return json({ ok: false, error: "Add an alert email address first." }, 400);
      const result = await sendAlert(env, settings.alertTo, buildAlert({ kind: "test", row: {}, analysis: null, score: null }));
      return result.sent
        ? json({ ok: true, message: `Test sent to ${result.sent}. Check your inbox${result.failed ? `. ${result.failed} failed: ${result.error}` : ""}` })
        : json({ ok: false, error: `Couldn't send: ${result.error}` }, 502);
    }
    if (pathname === "/teardown/admin/api/delete-many") {
      if (!Array.isArray(body?.ids)) return json({ ok: false, error: "Bad request." }, 400);
      return json({ ok: true, deleted: await deleteLeads(env.DB, body.ids) });
    }
    if (pathname === "/teardown/admin/api/test-run") return await testRun(env, body, me);
    if (pathname === "/teardown/admin/api/prompt") {
      if (typeof body?.prompt !== "string") return json({ ok: false, error: "Bad request." }, 400);
      const saved = await savePrompt(env.DB, body.prompt, me);
      return json({ ok: true, version: saved.version, builtIn: !saved.prompt });
    }
    if (pathname === "/teardown/admin/api/prompt-test") return await tryPrompt(env, body);
    if (pathname === "/teardown/admin/api/settings") {
      const changes = {};
      if (typeof body?.paused === "boolean") changes.paused = body.paused;
      if (typeof body?.guidePaused === "boolean") changes.guidePaused = body.guidePaused;
      if (body?.dailyLimit !== undefined) changes.dailyLimit = body.dailyLimit;
      if (typeof body?.alertTo === "string") changes.alertTo = parseRecipients(body.alertTo).join(", ");
      return json({ ok: true, settings: await saveSettings(env.DB, changes) });
    }
  } catch (err) {
    if (err instanceof RangeError) return json({ ok: false, error: err.message }, 400);
    throw err;
  }
  return json({ ok: false, error: "Not found." }, 404);
}

export async function handleAdmin(request, env, pathname) {
  if (!adminUsers(env).length && !env.ADMIN_PASSWORD) {
    return text("Admin isn't set up yet. Add the ADMIN_USERS secret (see the README).", 503);
  }
  const me = await whoIs(request, env);
  if (!me) {
    return text("Sign in to see this.", 401, { "www-authenticate": 'Basic realm="Teardown back office", charset="UTF-8"' });
  }
  if (!env.DB) return text("No database is connected yet. See the README.", 503);

  if (request.method === "POST") return handleAction(request, env, pathname, me);
  if (request.method !== "GET" && request.method !== "HEAD") return text("Not allowed.", 405);

  const counts = await navCounts(env.DB);
  const orderPage = await handleOrderAdmin(request, env, pathname, me, { counts, owners: ownerChoices(env) });
  if (orderPage) return orderPage;

  const params = new URL(request.url).searchParams;
  const filters = {
    stage: STAGES.includes(params.get("stage")) ? params.get("stage") : "",
    q: (params.get("q") || "").trim().slice(0, 100),
    reachable: params.get("reachable") === "1",
    tests: params.get("tests") === "1",
    due: params.get("due") === "1",
    sort: params.get("sort") === "score" ? "score" : "",
  };
  if (filters.tests || filters.due) filters.stage = "";

  if (pathname === "/teardown/admin/leads.csv") {
    const rows = await listLeads(env.DB, { ...filters, limit: 5000 });
    return new Response(toCsv(rows), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="teardown-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
        ...PRIVATE_HEADERS,
      },
    });
  }
  if (pathname === "/teardown/admin" || pathname === "/teardown/admin/") {
    const [rows, stats, settings, needs] = await Promise.all([
      listLeads(env.DB, { ...filters, limit: 500 }),
      leadStats(env.DB),
      getSettings(env.DB),
      needsYou(env.DB),
    ]);
    return page(renderPage({ rows, stats, settings, filters, me, owners: ownerChoices(env), counts, needs }));
  }
  if (pathname.startsWith("/teardown/admin/lead/")) {
    const id = pathname.slice("/teardown/admin/lead/".length);
    const row = /^[0-9a-f-]{36}$/.test(id) ? await getLead(env.DB, id) : null;
    if (!row) return text("That teardown doesn't exist any more.", 404);
    const events = await listEvents(env.DB, id);
    return new Response(renderLeadPage({ row, me, owners: ownerChoices(env), events }), { headers: { "content-type": "text/html; charset=utf-8", ...PRIVATE_HEADERS } });
  }
  if (pathname === "/teardown/admin/settings") {
    const settings = await getSettings(env.DB);
    return page(renderSettingsPage({ settings, me, counts, hasCache: Boolean(env.TEARDOWN_KV), hasKey: Boolean(env.ANTHROPIC_API_KEY) }));
  }
  if (pathname === "/teardown/admin/prompt") {
    const [active, versions] = await Promise.all([getActivePrompt(env.DB), listPromptVersions(env.DB)]);
    return new Response(renderPromptPage({ active, versions, me, counts }), { headers: { "content-type": "text/html; charset=utf-8", ...PRIVATE_HEADERS } });
  }
  return text("Not found.", 404);
}
