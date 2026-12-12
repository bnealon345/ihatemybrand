// Ordering on ihatemybrand.com: package tabs, the order pop-up, and the guide chatbot.
// Loaded on the homepage and on /teardown/order. Reads the package list the server put in #ihx-data,
// so prices and questions are changed in one place (src/packages.js), never here.
(function () {
  "use strict";
  var dataEl = document.getElementById("ihx-data");
  if (!dataEl) return;
  var DATA;
  try { DATA = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var PK = {};
  DATA.packages.forEach(function (p) { PK[p.slug] = p; });
  document.documentElement.classList.add("ihx-js");

  // ---------- small helpers ----------
  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k.slice(0, 2) === "on") node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (kid) { if (kid) node.appendChild(typeof kid === "string" ? document.createTextNode(kid) : kid); });
    return node;
  }
  function store(key, value) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem(key) || "null");
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* private mode or storage off: carry on without saving */ }
    return null;
  }
  function money(n) { return "$" + Number(n).toLocaleString("en-US"); }
  function post(path, body) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok || !data.ok) { var err = new Error(data.error || "Something went wrong. Try again."); err.field = data.field; throw err; }
          return data;
        });
      });
  }

  // ---------- Break it down: tabs ----------
  function showPanel(slug, scroll) {
    var found = false;
    document.querySelectorAll("[data-ihx-panel]").forEach(function (p) {
      var on = p.getAttribute("data-ihx-panel") === slug;
      p.classList.toggle("on", on);
      if (on) found = true;
    });
    if (!found) return;
    document.querySelectorAll("[data-ihx-tab]").forEach(function (t) {
      var on = t.getAttribute("data-ihx-tab") === slug;
      t.classList.toggle("on", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (scroll) { var sec = document.getElementById("breakdown"); if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" }); }
  }
  document.querySelectorAll("[data-ihx-tab]").forEach(function (t) { t.setAttribute("role", "tab"); });
  var hashSlug = (location.hash.match(/^#breakdown-([a-z-]+)$/) || [])[1];
  if (hashSlug && PK[hashSlug]) showPanel(hashSlug, false);

  // ---------- order pop-up ----------
  var STEPS = ["What you get", "About you", "The brief", DATA.checkout ? "Files and pay" : "Files and send"];
  var SEND_LABEL = DATA.checkout ? "Continue to payment →" : "Send my order →";
  var CONTACT = [
    { key: "name", label: "Your name", type: "text", required: true, max: 100, auto: "name" },
    { key: "email", label: "Email", type: "email", required: true, max: 254, auto: "email", hint: "Your invoice, drafts and final files go here." },
    { key: "business", label: "Business name", type: "text", required: true, max: 120, auto: "organization" },
    { key: "phone", label: "Phone", type: "tel", max: 40, auto: "tel", hint: "Only used if email bounces." },
    { key: "website", label: "Current website", type: "text", max: 300, auto: "url", hint: "If you have one. Social page is fine too." }
  ];
  var modal = null, state = null;

  function fieldNode(f, prefix, value) {
    var id = "ihx-" + prefix + f.key;
    var optional = f.required ? null : el("span", { class: "ihx-opt", text: "optional" });
    var hint = f.hint ? el("span", { class: "ihx-hint", id: id + "-h", text: f.hint }) : null;
    var err = el("span", { class: "ihx-err", role: "alert" });
    var wrap;
    if (f.type === "choice" || f.type === "multi") {
      var picked = String(value || "").split(/\s*\|\s*/);
      wrap = el("fieldset", { class: "ihx-f", "data-key": f.key, "data-prefix": prefix }, [
        el("legend", null, [f.label, optional]), hint,
        el("div", { class: "ihx-picks" }, f.options.map(function (opt) {
          return el("label", { class: "ihx-pick" }, [
            el("input", { type: f.type === "multi" ? "checkbox" : "radio", name: id, value: opt, checked: picked.indexOf(opt) >= 0 }),
            el("span", { text: opt })
          ]);
        })), err
      ]);
    } else {
      var input = f.type === "textarea"
        ? el("textarea", { id: id, maxlength: f.max || 300, "aria-describedby": hint ? id + "-h" : null })
        : el("input", { id: id, type: f.type === "email" || f.type === "tel" ? f.type : "text", maxlength: f.max || 300, autocomplete: f.auto || "off", "aria-describedby": hint ? id + "-h" : null, inputmode: f.key === "website" ? "url" : null, autocapitalize: f.type === "email" || f.key === "website" ? "none" : null });
      input.value = value || "";
      wrap = el("div", { class: "ihx-f", "data-key": f.key, "data-prefix": prefix }, [el("label", { for: id }, [f.label, optional]), hint, input, err]);
    }
    wrap._field = f;
    return wrap;
  }
  function readField(wrap) {
    var f = wrap._field;
    if (f.type === "choice" || f.type === "multi") {
      var vals = Array.prototype.map.call(wrap.querySelectorAll("input:checked"), function (i) { return i.value; });
      return f.type === "multi" ? vals : (vals[0] || "");
    }
    return wrap.querySelector("input, textarea").value.trim();
  }
  function flag(wrap, message) {
    wrap.classList.toggle("bad", Boolean(message));
    wrap.querySelector(".ihx-err").textContent = message || "";
  }
  function checkStep(container) {
    var first = null;
    container.querySelectorAll(".ihx-f").forEach(function (wrap) {
      var f = wrap._field; if (!f) return;
      var v = readField(wrap), empty = Array.isArray(v) ? !v.length : !v, message = "";
      if (f.required && empty) message = f.type === "choice" || f.type === "multi" ? "Pick one to continue." : "We need this one to do the job.";
      else if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) message = "That email doesn't look right.";
      flag(wrap, message);
      if (message && !first) first = wrap;
    });
    if (first) { var target = first.querySelector("input, textarea"); if (target) target.focus(); first.scrollIntoView({ block: "center" }); }
    return !first;
  }
  function collect() {
    var out = { contact: {}, answers: {} };
    modal.querySelectorAll(".ihx-f").forEach(function (wrap) {
      if (!wrap._field) return;
      var v = readField(wrap);
      (wrap.getAttribute("data-prefix") === "c-" ? out.contact : out.answers)[wrap._field.key] = v;
    });
    return out;
  }
  function saveDraft() {
    if (!state || state.sent) return;
    var c = collect(), flat = {};
    Object.keys(c.contact).forEach(function (k) { flat["c-" + k] = c.contact[k]; });
    Object.keys(c.answers).forEach(function (k) { var v = c.answers[k]; flat["a-" + k] = Array.isArray(v) ? v.join(" | ") : v; });
    flat.filesLink = modal.querySelector("#ihx-fileslink").value;
    store("ihx-draft", flat);
  }
  function currentPrice() {
    var p = PK[state.slug], extra = p.optionPrices;
    if (!extra) return p.price;
    var wrap = modal.querySelector('.ihx-f[data-key="' + extra.field + '"]');
    var picked = wrap ? readField(wrap) : "";
    return extra.prices[picked] || p.price;
  }

  function buildModal() {
    modal = el("dialog", { class: "ihx-modal", "aria-labelledby": "ihx-title" });
    modal.addEventListener("close", function () { saveDraft(); if (launcher) launcher.hidden = false; });
    modal.addEventListener("click", function (e) { if (e.target === modal) modal.close(); });
    document.body.appendChild(modal);
  }

  function openOrder(slug) {
    var p = PK[slug];
    if (!p) return;
    if (!modal) buildModal();
    if (typeof modal.showModal !== "function") { location.href = "mailto:hello@ihatemybrand.com?subject=" + encodeURIComponent("Order: " + p.name + " (" + p.priceLabel + ")"); return; }
    var draft = store("ihx-draft") || {};
    state = { slug: slug, step: 0, sent: false, files: [] };
    modal.textContent = "";

    var stepEls = [
      // 1. What you get
      el("div", null, [
        el("h3", { text: p.for }),
        // What they get: a short checklist. Anything that is an option, not an inclusion, sits under it as a note.
        el("div", { class: "ihx-lab", text: "What you get" }),
        el("ul", { class: "ihx-gets" }, p.gets.map(function (g) { return el("li", { text: g }); })),
        p.note ? el("p", { class: "ihx-more", text: p.note }) : null,
        // How it goes: numbered steps left to right, so the order of events reads at a glance.
        el("div", { class: "ihx-lab", text: "How it goes" }),
        el("ol", { class: "ihx-flow" }, p.steps.map(function (s, i) {
          return el("li", null, [el("span", { class: "ihx-n", "aria-hidden": "true", text: String(i + 1) }), el("b", { text: s.title }), el("span", { class: "ihx-t", text: s.text })]);
        })),
        el("p", { class: "ihx-note", text: "No meeting. The next three screens ask for everything we need." })
      ]),
      // 2. About you
      el("div", null, [
        el("h3", { text: "Who are we doing this for?" }),
        el("div", { class: "ihx-row2" }, CONTACT.slice(0, 2).map(function (f) { return fieldNode(f, "c-", draft["c-" + f.key]); })),
        fieldNode(CONTACT[2], "c-", draft["c-business"]),
        el("div", { class: "ihx-row2" }, CONTACT.slice(3).map(function (f) { return fieldNode(f, "c-", draft["c-" + f.key]); })),
        el("div", { class: "ihx-hp", "aria-hidden": "true" }, [el("label", null, ["Leave this empty", el("input", { type: "text", id: "ihx-hp", tabindex: "-1", autocomplete: "off" })])])
      ]),
      // 3. The brief
      el("div", null, [
        el("h3", { text: "The brief" }),
        el("p", { text: "This replaces the meeting. Short, honest answers are perfect." })
      ].concat(p.fields.map(function (f) { return fieldNode(f, "a-", draft["a-" + f.key]); }))),
      // 4. Files and send
      el("div", null, [
        el("h3", { text: "Send us what you've got" }),
        el("p", { text: p.filesHint }),
        el("div", { class: "ihx-drop" }, [
          el("input", { type: "file", id: "ihx-filepick", multiple: true, "aria-label": "Attach files", accept: ".png,.jpg,.jpeg,.gif,.webp,.heic,.svg,.pdf,.ai,.eps,.psd,.zip,.doc,.docx,.txt,.rtf,.pages,.key,.ppt,.pptx,.xls,.xlsx,.csv" }),
          el("div", { class: "ihx-hint", text: "Up to 8 files, 8 MB each. Images, PDFs, design files, documents, zips." })
        ]),
        el("ul", { class: "ihx-files", id: "ihx-filelist" }),
        (function () {
          var w = el("div", { class: "ihx-f" }, [
            el("label", { for: "ihx-fileslink" }, ["Or a link to a folder", el("span", { class: "ihx-opt", text: "optional" })]),
            el("span", { class: "ihx-hint", text: "Google Drive, Dropbox or similar. Best for lots of photos or big files. Make sure anyone with the link can view it." }),
            el("input", { type: "text", id: "ihx-fileslink", maxlength: "400", inputmode: "url", autocapitalize: "none", placeholder: "https://" }),
            el("span", { class: "ihx-err", role: "alert" })
          ]);
          w.querySelector("input").value = draft.filesLink || "";
          return w;
        })(),
        el("div", { class: "ihx-sum" }, [el("div", null, [p.name + " ", el("span", { id: "ihx-sumdays", text: "· done in " + (p.daysLabel || p.days + " days") })]), el("div", { id: "ihx-sumprice", text: p.priceLabel })]),
        el("p", { class: "ihx-hint", text: DATA.checkout
          ? "Next you'll pay on our secure checkout, run by Stripe. We never see your card. Work starts as soon as it's paid. Full refund any time before your first draft."
          : "Nothing is charged now. We email you one flat-price invoice, and work starts when it's paid. Full refund any time before your first draft." })
      ])
    ];

    var prog = el("ol", { class: "ihx-prog" }, STEPS.map(function (s) { return el("li", { text: s }); }));
    var body = el("div", { class: "ihx-body" }, stepEls);
    var msg = el("span", { class: "ihx-msg", role: "alert" });
    var back = el("button", { class: "ihx-btn ihx-ghost", type: "button", text: "Back" });
    var next = el("button", { class: "ihx-btn", type: "button" });
    var subtitle = el("p", { text: p.priceLabel + " · " + (p.daysLabel || p.days + " days") });
    modal.appendChild(el("div", { class: "ihx-box" }, [
      el("div", { class: "ihx-head" }, [
        el("div", null, [el("h2", { id: "ihx-title", text: p.name }), subtitle]),
        el("button", { class: "ihx-x", type: "button", "aria-label": "Close", text: "×", onclick: function () { modal.close(); } })
      ]),
      prog, body, el("div", { class: "ihx-foot2" }, [back, msg, next])
    ]));

    function show(step) {
      state.step = step;
      stepEls.forEach(function (s, i) { s.hidden = i !== step; });
      Array.prototype.forEach.call(prog.children, function (li, i) { li.className = i < step ? "done" : i === step ? "now" : ""; if (i === step) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
      back.hidden = step === 0;
      next.textContent = step === 0 ? "Start. About " + (state.slug === "everything" ? "10" : "5") + " minutes →" : step === STEPS.length - 1 ? SEND_LABEL : "Next →";
      msg.textContent = "";
      body.scrollTop = 0;
      if (step === STEPS.length - 1) {
        var price = currentPrice();
        modal.querySelector("#ihx-sumprice").textContent = money(price);
      }
    }
    back.addEventListener("click", function () { saveDraft(); show(state.step - 1); });
    next.addEventListener("click", function () {
      if (state.step > 0 && !checkStep(stepEls[state.step])) { msg.textContent = "A couple of things need filling in."; return; }
      saveDraft();
      if (state.step < STEPS.length - 1) { show(state.step + 1); return; }
      send();
    });
    modal.querySelector("#ihx-filepick").addEventListener("change", function (e) {
      var list = modal.querySelector("#ihx-filelist");
      list.textContent = "";
      state.files = [];
      Array.prototype.slice.call(e.target.files, 0).forEach(function (file, i) {
        var tooBig = file.size > 8 * 1024 * 1024, tooMany = i >= 8;
        var note = tooBig ? "Over 8 MB. Use a folder link" : tooMany ? "Over the 8-file limit" : Math.max(1, Math.round(file.size / 1024)) + " KB";
        var li = el("li", null, [el("span", { text: file.name }), el("span", { class: tooBig || tooMany ? "bad" : "", text: note })]);
        list.appendChild(li);
        if (!tooBig && !tooMany) state.files.push({ file: file, li: li });
      });
    });

    function send() {
      var linkWrap = modal.querySelector("#ihx-fileslink").parentNode, link = modal.querySelector("#ihx-fileslink").value.trim();
      linkWrap.classList.remove("bad");
      if (link && !/^https?:\/\/\S+$/i.test(link)) { linkWrap.classList.add("bad"); linkWrap.querySelector(".ihx-err").textContent = "The link should start with https://"; return; }
      var c = collect(), chat = store("ihx-chat");
      next.disabled = true; back.disabled = true; next.textContent = "Sending…"; msg.textContent = "";
      post("/teardown/api/order", {
        package: state.slug, name: c.contact.name, email: c.contact.email, business: c.contact.business, phone: c.contact.phone, website: c.contact.website,
        answers: c.answers, filesLink: link, chatId: chat && chat.id, company_url: modal.querySelector("#ihx-hp").value
      }).then(function (order) {
        state.sent = true;
        store("ihx-draft", null);
        return upload(order).then(function (failed) { done(order, c.contact.email, failed, c.answers.kickoff); });
      }).catch(function (err) {
        next.disabled = false; back.disabled = false; next.textContent = SEND_LABEL;
        var wrap = err.field ? modal.querySelector('.ihx-f[data-key="' + err.field + '"]') : null;
        if (wrap) { var idx = stepEls.findIndex(function (s) { return s.contains(wrap); }); if (idx >= 0) show(idx); flag(wrap, err.message); wrap.scrollIntoView({ block: "center" }); }
        msg.textContent = err.message;
      });
    }
    // Files go up one at a time after the order is saved, so a failed upload never loses the order.
    function upload(order) {
      var failed = [];
      if (!state.files.length) return Promise.resolve(failed);
      if (!order.uploadToken) return Promise.resolve(state.files.map(function (f) { return f.file.name; }));
      return state.files.reduce(function (chain, item, i) {
        return chain.then(function () {
          next.textContent = "Uploading file " + (i + 1) + " of " + state.files.length + "…";
          var url = "/teardown/api/order-file?order=" + encodeURIComponent(order.orderId) + "&token=" + encodeURIComponent(order.uploadToken) + "&name=" + encodeURIComponent(item.file.name);
          return fetch(url, { method: "POST", headers: { "content-type": item.file.type || "application/octet-stream" }, body: item.file })
            .then(function (res) { if (!res.ok) throw new Error(); })
            .catch(function () { failed.push(item.file.name); });
        });
      }, Promise.resolve()).then(function () { return failed; });
    }
    function done(order, email, failed, kickoffAnswer) {
      prog.hidden = true;
      modal.querySelector(".ihx-foot2").hidden = true;
      body.textContent = "";
      if (order.checkoutUrl) { toCheckout(order, failed); return; }
      var kickoff = /video call|in person/i.test(String(kickoffAnswer || ""));
      body.appendChild(el("div", { class: "ihx-done" }, [
        el("div", { class: "ihx-big", "aria-hidden": "true", text: "👍" }),
        el("h3", { text: "Order " + order.number + " is in." }),
        el("p", { text: "We've got everything we need to start on your " + p.name + "." }),
        el("ol", null, [
          el("li", { text: "We email one flat-price invoice for " + money(order.price) + " to " + email + "." }),
          kickoff ? el("li", { text: "We also email you times for your kickoff." }) : null,
          el("li", { text: "Work starts the day it's paid. First draft follows, done in " + (order.daysLabel || order.days + " days") + "." }),
          el("li", { text: "Thought of something else? Reply to the invoice email or write to hello@ihatemybrand.com." })
        ]),
        failed.length ? el("p", { class: "ihx-msg", text: "These files didn't upload: " + failed.join(", ") + ". Please email them to hello@ihatemybrand.com with your order number." }) : null,
        el("p", null, [el("button", { class: "ihx-btn", type: "button", text: "Done", onclick: function () { modal.close(); } })])
      ]));
    }

    // With checkout on, the brief is saved first and payment comes straight after, on Stripe's page.
    function toCheckout(order, failed) {
      var go = function () { location.href = order.checkoutUrl; };
      body.appendChild(el("div", { class: "ihx-done" }, [
        el("div", { class: "ihx-big", "aria-hidden": "true", text: "🔒" }),
        el("h3", { text: "Order " + order.number + " is saved." }),
        el("p", { text: failed.length ? "One last step: pay " + money(order.price) + " at secure checkout." : "Taking you to secure checkout to pay " + money(order.price) + "…" }),
        failed.length ? el("p", { class: "ihx-msg", text: "These files didn't upload: " + failed.join(", ") + ". After you pay, please email them to hello@ihatemybrand.com with your order number." }) : null,
        el("p", null, [el("button", { class: "ihx-btn", type: "button", text: "Continue to payment →", onclick: go })])
      ]));
      if (!failed.length) setTimeout(go, 1500);
    }

    show(0);
    if (launcher) launcher.hidden = true;
    if (chatBox) chatBox.hidden = true;
    if (!modal.open) modal.showModal();
  }

  // Any order link opens the pop-up. Without this script the link goes to /teardown/order instead.
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-ihmb-order]");
    if (link) { e.preventDefault(); openOrder(link.getAttribute("data-ihmb-order")); return; }
    var tab = e.target.closest && e.target.closest("[data-ihx-tab]");
    if (tab) { e.preventDefault(); showPanel(tab.getAttribute("data-ihx-tab"), false); return; }
    if (e.target.closest && e.target.closest("[data-ihmb-guide]")) { e.preventDefault(); openChat(); }
  });

  // ---------- guide chatbot ----------
  var launcher = null, chatBox = null, logEl = null, chat = store("ihx-chat") || { id: null, log: [] };
  var STARTERS = ["My logo looks cheap", "I never know what to post", "My website is old", "Honestly, all of it"];

  function bubble(kind, text) {
    var b = el("div", { class: "ihx-b " + kind, text: text });
    logEl.appendChild(b);
    logEl.scrollTop = logEl.scrollHeight;
    return b;
  }
  function pickButton(slug) {
    var p = PK[slug];
    if (!p) return;
    logEl.appendChild(el("button", { class: "ihx-pickbtn", type: "button", text: "Start " + p.name + " · " + p.priceLabel + " →", onclick: function () { openOrder(slug); } }));
    logEl.scrollTop = logEl.scrollHeight;
  }
  function buildChat() {
    launcher = el("button", { class: "ihx-launch", type: "button", "aria-haspopup": "dialog", onclick: openChat });
    launcher.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/></svg>';
    launcher.appendChild(el("span", { text: "Not sure what you need?" }));
    launcher.setAttribute("aria-label", "Not sure what you need? Ask the guide");
    document.body.appendChild(launcher);
    document.querySelectorAll("[data-ihmb-guide]").forEach(function (b) { b.hidden = false; });
  }
  function openChat() {
    if (!chatBox) {
      logEl = el("div", { class: "ihx-log", role: "log", "aria-live": "polite" });
      var input = el("textarea", { "aria-label": "Your message", maxlength: "800", placeholder: "Type here" });
      var sendBtn = el("button", { type: "submit", text: "Send" });
      var form = el("form", { class: "ihx-send" }, [input, sendBtn]);
      chatBox = el("section", { class: "ihx-chat", role: "dialog", "aria-label": "Ask the guide" }, [
        el("div", { class: "ihx-chat-h" }, [
          el("div", null, [el("b", { text: "The guide" }), el("span", { text: "AI helper. Finds the right fix for you." })]),
          el("button", { type: "button", "aria-label": "Close chat", text: "×", onclick: function () { chatBox.hidden = true; launcher.hidden = false; launcher.focus(); } })
        ]),
        logEl, form,
        el("p", { class: "ihx-fine", text: "This is an AI. Chats are saved and our team may read them. Don't share passwords or card numbers." })
      ]);
      document.body.appendChild(chatBox);

      bubble("bot", "Tell me what's bugging you about your brand and I'll point you at the right fix. No sales call, promise.");
      if (chat.log.length) {
        chat.log.forEach(function (m) { bubble(m.r === "me" ? "me" : "bot", m.t); if (m.s) pickButton(m.s); });
      } else {
        var chips = el("div", { class: "ihx-chips" }, STARTERS.map(function (s) {
          return el("button", { type: "button", text: s, onclick: function () { chips.remove(); say(s); } });
        }));
        logEl.appendChild(chips);
      }
      var busy = false;
      var say = function (text) {
        text = String(text || "").trim();
        if (!text || busy) return;
        busy = true; sendBtn.disabled = true;
        bubble("me", text);
        var waiting = bubble("bot wait", "Thinking…");
        post("/teardown/api/guide", { sessionId: chat.id, message: text, page: location.pathname })
          .then(function (d) {
            waiting.remove();
            chat.id = d.sessionId;
            chat.log.push({ r: "me", t: text }, { r: "bot", t: d.reply, s: d.suggest || null });
            chat.log = chat.log.slice(-60);
            store("ihx-chat", chat);
            bubble("bot", d.reply);
            if (d.suggest) pickButton(d.suggest);
          })
          .catch(function (err) { waiting.remove(); bubble("sys", err.message); })
          .then(function () { busy = false; sendBtn.disabled = false; input.focus(); });
      };
      form.addEventListener("submit", function (e) { e.preventDefault(); var t = input.value; input.value = ""; say(t); });
      input.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : sendBtn.click(); } });
      chatBox.addEventListener("keydown", function (e) { if (e.key === "Escape") { chatBox.hidden = true; launcher.hidden = false; launcher.focus(); } });
    }
    chatBox.hidden = false;
    launcher.hidden = true;
    var box = chatBox.querySelector("textarea");
    if (box) box.focus();
    logEl.scrollTop = logEl.scrollHeight;
  }

  buildChat();
  if (DATA.autoOpen && PK[DATA.autoOpen]) openOrder(DATA.autoOpen);
})();
