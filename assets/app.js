/* কৃষি সেবা — সেবা হিসাব অ্যাপ
   নিয়ম: কোনো information field mandatory নয়। সব ফর্ম ফাঁকা সেভ করা যায়।
   Supabase config থাকলে shared database, না থাকলে স্পষ্ট ডেমো/লোকাল মোড। */
(function () {
  "use strict";
  var C = window.KrishiCalc;
  var CFG = window.KRISHI_CONFIG || {};
  var ONLINE = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var app = $("#app");

  var state = {
    tab: "home",
    role: null,          // Owner | Admin | Employee | null (public)
    email: "", memberName: "", permissions: null, activity: [],
    customers: [], works: [], payments: [], expenses: [], members: [],
    settings: { rates: {}, phone: "", address: "", contact: {}, app_settings: {} },
    search: "", reportKind: "monthly", reportPeriod: "", workSeason: "", expenseSeason: "",
    expenseMachine: "", dueFilter: "",
    demoRole: "Owner",
    loaded: false, customerView: null, customerNotFound: false,
    bigFont: false, cacheAt: 0, pending: 0, syncing: false, fromCache: false,
  };

  var DEFAULT_CONTACT = {
    whatsapp: "01858-120207",
    facebook: "https://www.facebook.com/share/1ESe61F8mW/",
    address: "উত্তর ব্রাহ্মণ ডেঙ্গা, চরতী, সাতকানিয়া, চট্টগ্রাম",
    contacts: [
      { name: "ফজল করিম (পেচু মিয়া)", phone: "01829-330499", note: "bKash" },
      { name: "গোলাম কিবরিয়া (মিস্ত্রি)", phone: "01822-184681", note: "" },
      { name: "ওয়াহেদুল করিম ফরহাদ", phone: "01885-411199", note: "" },
      { name: "নেজাম উদ্দিন ফয়সাল", phone: "01858-120207", note: "WhatsApp + bKash" }
    ]
  };
  function clean(v) { return String(v == null ? "" : v).trim(); }
  // Saved contact (settings.contact) with per-field fallback to card defaults;
  // missing column/values (pre-migration) therefore still render correctly.
  function contactInfo() {
    var c = (state.settings && state.settings.contact) || {};
    var list = Array.isArray(c.contacts) ? c.contacts : [];
    return {
      whatsapp: clean(c.whatsapp) || DEFAULT_CONTACT.whatsapp,
      facebook: clean(c.facebook) || DEFAULT_CONTACT.facebook,
      address: clean(c.address) || clean(state.settings && state.settings.address) || DEFAULT_CONTACT.address,
      contacts: DEFAULT_CONTACT.contacts.map(function (d, i) {
        var x = list[i] || {};
        return { name: clean(x.name) || d.name, phone: clean(x.phone) || d.phone,
                 note: x.note == null ? d.note : clean(x.note) };
      })
    };
  }
  function telHref(phone) {
    var p = String(phone || "").replace(/[^0-9+]/g, "");
    if (!p) return "";
    if (p.indexOf("+") === 0) return "tel:" + p;
    if (p.indexOf("880") === 0) return "tel:+" + p;
    if (p.indexOf("0") === 0) return "tel:+880" + p.slice(1);
    return "tel:" + p;
  }
  function waHref(phone) {
    var p = String(phone || "").replace(/[^0-9]/g, "");
    if (!p) return "";
    if (p.indexOf("0") === 0) p = "880" + p.slice(1);
    return "https://wa.me/" + p;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function bn(n) {
    var v = C.round2(n);
    var sym = "৳";
    try { sym = appSettings().financial.currency || "৳"; } catch (e) {}
    return sym + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function uid() { return "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }
  function canEdit() { return !!state.role && C.permissionsFor(state.role, state.permissions).can_edit; }
  function genCode() {
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", out = "";
    for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return "KS-" + out;
  }
  function grahakParam() {
    try { return new URLSearchParams(location.search).get("grahak") || ""; } catch (e) { return ""; }
  }
  function isOwner() { return state.role === "Owner"; }
  function isAdmin() { return state.role === "Owner" || state.role === "Admin"; }
  function perms() { return C.permissionsFor(state.role, state.permissions); }
  function canViewAccounts() { return isAdmin() || perms().can_view_accounts; }
  function canDelete() { return isOwner() || perms().can_delete; }
  function canReports() { return isAdmin() || perms().can_reports; }
  function canSettings() { return isAdmin() || perms().can_settings; }
  function allowedService(key) { return C.canService(state.role, state.permissions, key); }
  var APP_VERSION = "2.0.0";
  var DEFAULT_APP_SETTINGS = {
    org: { name: "কৃষি সেবা", slogan: "আধুনিক কৃষির বিশ্বস্ত সঙ্গী", owner: "", address: "", mobile: "", email: "", logo: "" },
    services: {}, // key -> {name, unit, default_rate, enabled}
    financial: { currency: "৳", discount_percent: 0, discount_amount: 0, advance_note: "", due_note: "",
      payment_methods: ["নগদ", "bKash", "Nagad", "ব্যাংক"],
      income_categories: ["সেবা আয়", "অন্যান্য আয়"],
      expense_categories: ["ডিজেল", "মেরামত", "শ্রমিক", "ড্রাইভিং খরচ", "অন্যান্য"] },
    memo: { template: "classic", show_logo: true, prefix: "KS-", next_serial: 1, copy_label: "কাস্টমার কপি", show_signature: true, print_note: "" },
    notifications: { new_work: true, payment: true, due_reminder: true, daily_summary: true, backup: true },
    backup: { auto_reminder_days: 7, last_backup_at: "" },
    about: { developer: "", privacy: "", terms: "", support: "" },
  };
  function appSettings() {
    var saved = (state.settings && state.settings.app_settings) || {};
    function merge(d, v) {
      var out = Array.isArray(d) ? d.slice() : Object.assign({}, d);
      if (v && typeof v === "object") Object.keys(v).forEach(function (k) {
        out[k] = (d && d[k] && typeof d[k] === "object" && !Array.isArray(d[k]) && v[k] && typeof v[k] === "object")
          ? merge(d[k], v[k]) : v[k];
      });
      return out;
    }
    return merge(DEFAULT_APP_SETTINGS, saved);
  }
  function setAppSettings(next) { state.settings.app_settings = next; }
  function orgInfo() { var o = appSettings().org; return o; }
  function svcCfg(key) {
    var base = C.SERVICES.filter(function (x) { return x.key === key; })[0] || {};
    var c = (appSettings().services || {})[key] || {};
    return { key: key, icon: base.icon || "🧰", label: clean(c.name) || base.label || key,
      unit: clean(c.unit) || base.unit || "", default_rate: C.num(c.default_rate),
      enabled: c.enabled !== false };
  }
  function enabledServices() { return C.SERVICES.map(function (x) { return svcCfg(x.key); }).filter(function (x) { return x.enabled; }); }
  /* per-device prefs: ভাষা, dark, তারিখ, font, theme, PIN */
  var PREF_KEY = "krishi-seba-prefs-v1";
  function prefs() {
    var d = { lang: "bn", dark: false, dateFormat: "dmy", fontScale: "normal", theme: "#14532d", pinHash: "", webauthnId: "" };
    try { return Object.assign(d, JSON.parse(localStorage.getItem(PREF_KEY) || "{}")); } catch (e) { return d; }
  }
  function savePrefs(patch) {
    var p = Object.assign(prefs(), patch);
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {}
    applyPrefs(); return p;
  }
  function applyPrefs() {
    var p = prefs();
    document.body.classList.toggle("dark", !!p.dark);
    document.body.classList.toggle("font-large", p.fontScale === "large");
    document.body.classList.toggle("font-small", p.fontScale === "small");
    document.documentElement.style.setProperty("--green", p.theme || "#14532d");
    document.documentElement.lang = p.lang === "en" ? "en" : "bn";
  }
  function fmtDate(d) {
    var s = String(d || "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var a = s.split("-"), f = prefs().dateFormat;
    return f === "ymd" ? s : f === "mdy" ? a[1] + "/" + a[2] + "/" + a[0] : a[2] + "/" + a[1] + "/" + a[0];
  }
  var I18N = { home: ["হোম","Home"], customers: ["গ্রাহক","Customers"], works: ["কাজ","Works"],
    expenses: ["খরচ","Expenses"], reports: ["রিপোর্ট","Reports"], settings: ["সেটিংস","Settings"] };
  function t(key) { var v = I18N[key]; return v ? v[prefs().lang === "en" ? 1 : 0] : key; }
  function logActivity(action, detail) {
    if (!ONLINE || !session()) return;
    rpc("log_activity", { p_action: action, p_detail: String(detail || "") }).catch(function () {});
  }
  function notifyBrowser(title, body) {
    try {
      if ("Notification" in window && Notification.permission === "granted")
        new Notification(title, { body: body || "" });
    } catch (e) {}
  }
  function toast(msg) {
    var t = $("#toast"); t.textContent = msg; t.hidden = false;
    setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------- ডেমো/লোকাল data layer ---------- */
  var DEMO_KEY = "krishi-seba-demo-v1";
  function demoLoad() {
    try {
      var d = JSON.parse(localStorage.getItem(DEMO_KEY) || "null");
      if (d) return d;
    } catch (e) {}
    return { customers: [], works: [], payments: [], expenses: [], members: [],
             settings: { rates: {}, phone: "", address: "", contact: {} } };
  }
  function demoSave() {
    localStorage.setItem(DEMO_KEY, JSON.stringify({
      customers: state.customers, works: state.works, payments: state.payments,
      expenses: state.expenses,
      members: state.members, settings: state.settings,
    }));
  }

  /* ---------- Supabase REST layer ---------- */
  function session() {
    try { return JSON.parse(localStorage.getItem("krishi-seba-session") || "null"); }
    catch (e) { return null; }
  }
  function api(path, opts) {
    opts = opts || {};
    var s = session();
    var headers = {
      apikey: CFG.supabaseAnonKey,
      Authorization: "Bearer " + (s && s.access_token ? s.access_token : CFG.supabaseAnonKey),
      "Content-Type": "application/json",
    };
    if (opts.prefer) headers.Prefer = opts.prefer;
    return fetch(CFG.supabaseUrl.replace(/\/$/, "") + path, {
      method: opts.method || "GET", headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(function (r) {
      return r.text().then(function (txt) {
        var data = null;
        try { data = txt ? JSON.parse(txt) : null; } catch (e) {}
        if (!r.ok) throw new Error((data && (data.message || data.msg || data.hint)) || ("HTTP " + r.status));
        return data;
      });
    });
  }
  function rpc(name, args) {
    return api("/rest/v1/rpc/" + name, { method: "POST", body: args || {} });
  }


  /* ---------- offline: data cache + entry queue ----------
     শেষ সফল হিসাব localStorage-এ থাকে; offline-এ সেটাই দেখায়।
     offline এন্ট্রি queue-তে জমে, internet এলেই নিজে নিজে সেভ হয়।
     নতুন row-র id client-ই UUID বানায়, তাই offline গ্রাহকের কাজও
     একই id ধরে queue-তে থাকতে পারে — sync-এ id বদলাতে হয় না। */
  var CACHE_KEY = "krishi-seba-cache-v1", QUEUE_KEY = "krishi-seba-queue-v1";
  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function getQueue() { var q = lsGet(QUEUE_KEY); return Array.isArray(q) ? q : []; }
  function setQueue(q) { lsSet(QUEUE_KEY, q); state.pending = q.length; }
  function cacheSnapshot(keepAt) {
    if (!ONLINE) return;
    var prev = lsGet(CACHE_KEY) || {};
    var snap = {
      at: keepAt && prev.at ? prev.at : Date.now(),
      email: state.email || prev.email || "", role: state.role, permissions: state.permissions,
      customers: state.customers, works: state.works, payments: state.payments,
      expenses: state.expenses, members: state.members, settings: state.settings,
      customerView: state.customerView, customerCode: grahakParam(),
    };
    // ছবিসহ বড় হলে quota শেষ হতে পারে — ছবি ছাড়া আবার চেষ্টা
    if (!lsSet(CACHE_KEY, snap)) {
      snap.customers = (snap.customers || []).map(function (c) {
        var x = Object.assign({}, c); delete x.photo; return x;
      });
      lsSet(CACHE_KEY, snap);
    }
    state.cacheAt = snap.at;
  }
  function restoreCache() {
    var snap = lsGet(CACHE_KEY);
    if (!snap) return false;
    var code = grahakParam(), s = session();
    state.settings = snap.settings || state.settings;
    state.cacheAt = snap.at || 0; state.fromCache = true;
    if (code) {
      if (snap.customerCode === code && snap.customerView) {
        state.customerView = snap.customerView; state.role = null;
      } else state.customerNotFound = true;
      state.loaded = true; return true;
    }
    if (s && snap.role && (snap.email === ((s.user && s.user.email) || "") || !snap.email)) {
      state.role = C.normalizeRole(snap.role); state.permissions = snap.permissions || null; state.email = snap.email || state.email;
      state.customers = snap.customers || []; state.works = snap.works || [];
      state.payments = snap.payments || []; state.expenses = snap.expenses || [];
      state.members = snap.members || [];
    } else state.role = null;
    state.loaded = true; return true;
  }
  function applyLocalSave(table, row) {
    var list = state[table], i = list.findIndex(function (x) { return x.id === row.id; });
    if (i >= 0) list[i] = Object.assign({}, list[i], row); else list.push(row);
  }
  function applyLocalDelete(table, id) {
    state[table] = state[table].filter(function (x) { return x.id !== id; });
    if (table === "customers") {
      state.works = state.works.filter(function (w) { return w.customer_id !== id; });
      state.payments = state.payments.filter(function (x) { return x.customer_id !== id; });
    }
  }
  function queueItem(item) {
    item.qid = uuid(); item.ts = Date.now(); item.tries = 0;
    setQueue(C.enqueue(getQueue(), item));
    cacheSnapshot(true);
    toast("📴 offline — এন্ট্রি ফোনে জমা আছে, internet এলেই সেভ হবে (⏳ " + state.pending + "টি বাকি)");
    render();
  }
  function sendSave(table, row, op) {
    function send(body) {
      if (op === "create") {
        return api("/rest/v1/" + table, { method: "POST", body: body, prefer: "return=representation" })
          .then(function (r) { return r && r[0]; })
          .catch(function (e) {
            // আগেই সেভ হয়ে গেছে (duplicate id) — update হিসেবে পাঠাও
            if (/duplicate|already exists|409/i.test(String(e.message || e))) {
              return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(body.id),
                { method: "PATCH", body: body, prefer: "return=representation" })
                .then(function (r) { return r && r[0]; });
            }
            throw e;
          });
      }
      return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(body.id),
        { method: "PATCH", body: body, prefer: "return=representation" })
        .then(function (r) {
          if (r && r[0]) return r[0];
          // row server-এ নেই (offline তৈরি, create queue হারিয়েছে) — তৈরি করে দাও
          return api("/rest/v1/" + table, { method: "POST", body: body, prefer: "return=representation" })
            .then(function (r2) { return r2 && r2[0]; });
        });
    }
    return send(row).catch(function (e) {
      var msg = String(e && e.message || e);
      var retry = Object.assign({}, row), changed = false;
      ["service", "code", "photo", "land_info", "discount_percent", "discount_amount", "payment_method", "memo_no", "created_by"].forEach(function (k) {
        if (k in retry && new RegExp(k, "i").test(msg)) { delete retry[k]; changed = true; }
      });
      if (!changed) throw e;
      return send(retry);
    });
  }
  function sendSettingsBody(body) {
    return api("/rest/v1/settings?id=eq.1", { method: "PATCH", body: body, prefer: "return=representation" })
      .catch(function (e) {
        if (!/contact|season_months|app_settings/i.test(String(e && e.message || e))) throw e;
        var b = Object.assign({}, body); delete b.contact; delete b.season_months; delete b.app_settings;
        return api("/rest/v1/settings?id=eq.1", { method: "PATCH", body: b, prefer: "return=representation" });
      });
  }
  function syncQueue() {
    var q = getQueue();
    state.pending = q.length;
    if (!ONLINE || !q.length || state.syncing || !navigator.onLine || !session()) return Promise.resolve();
    state.syncing = true; render();
    var chain = Promise.resolve(), failed = null;
    q.slice().forEach(function (item) {
      chain = chain.then(function () {
        if (failed) return null;
        var job;
        if (item.kind === "save") job = sendSave(item.table, item.row, item.op);
        else if (item.kind === "delete") {
          job = api("/rest/v1/" + item.table + "?id=eq." + encodeURIComponent(item.id), { method: "DELETE" })
            .catch(function (e) { if (!/404|not found/i.test(String(e.message || e))) throw e; });
        } else job = sendSettingsBody(item.body);
        return job.then(function () {
          setQueue(getQueue().filter(function (x) { return x.qid !== item.qid; }));
        }).catch(function (e) {
          failed = e;
          var rest = getQueue().map(function (x) {
            if (x.qid === item.qid) { x.tries = (x.tries || 0) + 1; x.error = String(e.message || e); }
            return x;
          });
          setQueue(rest);
        });
      });
    });
    return chain.then(function () {
      state.syncing = false;
      if (!failed && !getQueue().length) toast("✅ offline এন্ট্রি সব সেভ হয়েছে");
      else if (failed && !C.isNetworkError(failed)) {
        toast("⏳ " + state.pending + "টি এন্ট্রি সেভ বাকি — আবার চেষ্টা বোতাম চাপুন");
      }
      return loadAll().then(render).catch(function () { render(); });
    });
  }

  function loadAllOnline() {
    var code = grahakParam();
    if (!ONLINE) {
      var d = demoLoad();
      state.settings = d.settings || state.settings;
      if (code) {
        var c = (d.customers || []).filter(function (x) {
          return String(x.code || "").toUpperCase() === code.trim().toUpperCase();
        })[0];
        state.role = null;
        if (c) state.customerView = { customer: c,
          works: (d.works || []).filter(function (w) { return w.customer_id === c.id; }),
          payments: (d.payments || []).filter(function (x) { return x.customer_id === c.id; }) };
        else state.customerNotFound = true;
        state.loaded = true; return Promise.resolve();
      }
      if (state.demoRole === "Reader") { state.role = null; state.loaded = true; return Promise.resolve(); }
      state.permissions = state.demoRole === "Employee"
        ? { services: ["tractor","threshing"], can_view_accounts: false, can_edit: true, can_delete: false }
        : null;
      state.customers = d.customers; state.works = d.works;
      state.payments = d.payments; state.expenses = d.expenses || [];
      state.members = d.members;
      state.role = state.demoRole; state.email = "demo@local";
      state.loaded = true;
      return Promise.resolve();
    }
    if (code) {
      state.role = null;
      return Promise.all([
        rpc("public_info").catch(function () { return null; }),
        rpc("customer_view", { p_code: code }).catch(function () { return null; }),
      ]).then(function (res) {
        if (res[0]) state.settings = { rates: {}, phone: "", address: "", contact: res[0].contact || {}, season_months: res[0].season_months || {}, app_settings: res[0].app_settings || {} };
        if (res[1] && res[1].found) state.customerView = res[1];
        else state.customerNotFound = true;
        state.loaded = true;
      });
    }
    var s = session();
    if (!s) {
      // সাধারণ পেজে হিসাব বন্ধ: শুধু যোগাযোগ তথ্য আসে, কোনো হিসাব নয়।
      state.role = null;
      return rpc("public_info").catch(function () { return null; }).then(function (info) {
        if (info) state.settings = { rates: {}, phone: "", address: "", contact: info.contact || {}, season_months: info.season_months || {}, app_settings: info.app_settings || {} };
        state.loaded = true;
      });
    }
    state.email = (s.user && s.user.email) || "";
    return rpc("my_role").then(function (me) {
      state.role = me ? C.normalizeRole(me.role) : null;
      state.memberName = (me && me.name) || "";
      state.permissions = (me && me.permissions) || null;
      if (!state.role) {
        return rpc("public_info").catch(function () { return null; }).then(function (info) {
          if (info) state.settings = { rates: {}, phone: "", address: "", contact: info.contact || {}, season_months: info.season_months || {}, app_settings: info.app_settings || {} };
          state.loaded = true;
        });
      }
      var seeAccounts = canViewAccounts();
      return Promise.all([
        api("/rest/v1/customers?select=*&order=created_at.asc").catch(function () { return []; }),
        api("/rest/v1/works?select=*&order=date.desc,created_at.desc").catch(function () { return []; }),
        seeAccounts ? api("/rest/v1/payments?select=*&order=date.desc,created_at.desc").catch(function () { return []; }) : Promise.resolve([]),
        api("/rest/v1/settings?select=*&id=eq.1").catch(function () { return []; }),
        seeAccounts ? api("/rest/v1/expenses?select=*&order=date.desc,created_at.desc").catch(function () { return []; }) : Promise.resolve([]),
        rpc("public_info").catch(function () { return null; }),
      ]).then(function (res) {
        state.customers = res[0] || []; state.works = res[1] || [];
        state.payments = res[2] || []; state.expenses = res[4] || [];
        if (res[3] && res[3][0]) state.settings = res[3][0];
        else if (res[5]) state.settings = { rates: {}, phone: "", address: "", contact: res[5].contact || {},
          season_months: res[5].season_months || {}, app_settings: res[5].app_settings || {} };
        // Employee: শুধু অনুমোদিত সেবার কাজ (RLS-ও একই নিয়ম)
        if (state.role === "Employee")
          state.works = state.works.filter(function (w) { return allowedService(w.service); });
        state.loaded = true;
        var jobs = [];
        if (isAdmin()) jobs.push(rpc("list_members").then(function (m) { state.members = m || []; })
          .catch(function () { state.members = []; }));
        if (isAdmin()) jobs.push(rpc("list_activity", { p_limit: 100 })
          .then(function (a) { state.activity = a || []; }).catch(function () { state.activity = []; }));
        return Promise.all(jobs);
      });
    });
  }

  function applyQueueOverlay() {
    getQueue().forEach(function (item) {
      if (item.kind === "save" && state[item.table]) applyLocalSave(item.table, item.row);
      else if (item.kind === "delete" && state[item.table]) applyLocalDelete(item.table, item.id);
      else if (item.kind === "settings") Object.assign(state.settings, item.body);
    });
  }
  function loadAll() {
    if (!ONLINE) return loadAllOnline();
    if (!navigator.onLine) {
      if (restoreCache()) return Promise.resolve();
      state.loaded = true; state.fromCache = true; return Promise.resolve();
    }
    return loadAllOnline().then(function () {
      state.fromCache = false; applyQueueOverlay(); cacheSnapshot(false);
    }).catch(function (e) {
      if (restoreCache()) return;
      throw e;
    });
  }

  /* CRUD — demo ও online একই interface; Reader-এর mutation এখানেও আটকানো,
     online-এ database RLS/RPC-তেও আটকানো। */
  function guardEdit(table, row) {
    if (!canEdit()) { toast("আপনার এডিটের অনুমতি নেই"); return false; }
    if (state.role === "Employee") {
      if (table === "works" && row && !allowedService(row.service)) {
        toast("এই সেবায় আপনার অনুমতি নেই"); return false;
      }
      if (table && table !== "works") { toast("কর্মচারী শুধু অনুমোদিত সেবার কাজ এন্ট্রি করতে পারবেন"); return false; }
    }
    return true;
  }
  function saveRow(table, row) {
    if (!guardEdit(table, row)) return Promise.reject(new Error("read_only"));
    if (!row.id && (table === "works" || table === "payments" || table === "expenses") && !row.created_by)
      row.created_by = state.email || "";
    if (!ONLINE) {
      var list = state[table];
      if (row.id) {
        var i = list.findIndex(function (x) { return x.id === row.id; });
        if (i >= 0) list[i] = Object.assign({}, list[i], row); else list.push(row);
      } else { row.id = uid(); list.push(row); }
      demoSave(); return Promise.resolve(row);
    }
    var isNew = !row.id;
    if (isNew) row.id = uuid();   // client UUID — offline-ও একই id থাকে
    var op = isNew ? "create" : "update";
    if (!navigator.onLine) {
      applyLocalSave(table, row);
      queueItem({ kind: "save", table: table, op: op, row: row });
      return Promise.resolve(row);
    }
    return sendSave(table, row, op).then(function (saved) {
      applyLocalSave(table, saved || row); cacheSnapshot(false);
      logActivity(op + "_" + table, row.id || "");
      var nt = appSettings().notifications;
      if (table === "works" && nt.new_work) notifyBrowser("নতুন কাজ", C.serviceLabel(row));
      if (table === "payments" && nt.payment) notifyBrowser("জমা এসেছে", bn(row.amount));
      return saved || row;
    }).catch(function (e) {
      if (!C.isNetworkError(e)) throw e;
      applyLocalSave(table, row);
      queueItem({ kind: "save", table: table, op: op, row: row });
      return row;
    });
  }
  function deleteRow(table, id) {
    if (!canDelete()) { toast("মুছে ফেলার অনুমতি নেই — Owner/Admin-কে বলুন"); return Promise.reject(new Error("no_delete")); }
    if (!guardEdit(table, null)) return Promise.reject(new Error("read_only"));
    if (!ONLINE) {
      applyLocalDelete(table, id); demoSave(); return Promise.resolve();
    }
    if (!navigator.onLine) {
      applyLocalDelete(table, id);
      queueItem({ kind: "delete", table: table, id: id });
      return Promise.resolve();
    }
    return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id), { method: "DELETE" })
      .then(function () { applyLocalDelete(table, id); cacheSnapshot(false); })
      .catch(function (e) {
        if (!C.isNetworkError(e)) throw e;
        applyLocalDelete(table, id);
        queueItem({ kind: "delete", table: table, id: id });
      });
  }
  function saveSettings() {
    if (!canSettings()) { toast("সেটিংস বদলানোর অনুমতি নেই"); return Promise.reject(new Error("no_settings")); }
    if (!ONLINE) { demoSave(); return Promise.resolve(); }
    var body = { rates: state.settings.rates, phone: state.settings.phone,
                 address: state.settings.address, contact: state.settings.contact || {},
                 season_months: state.settings.season_months || {},
                 app_settings: state.settings.app_settings || {} };
    if (!navigator.onLine) {
      queueItem({ kind: "settings", body: body });
      return Promise.resolve();
    }
    return sendSettingsBody(body).then(function () { cacheSnapshot(false); })
      .catch(function (e) {
        if (!C.isNetworkError(e)) throw e;
        queueItem({ kind: "settings", body: body });
      });
  }
  function refresh() { return loadAll().then(render); }

  /* ---------- সাধারণ UI ---------- */
  function modal(html) {
    $("#modalRoot").innerHTML =
      '<div class="modal-back"><div class="modal">' + html + "</div></div>";
    $(".modal-back").addEventListener("click", function (e) {
      if (e.target === e.currentTarget) closeModal();
    });
  }
  function closeModal() { $("#modalRoot").innerHTML = ""; }
  function field(label, inner, hint) {
    return '<label class="field"><span>' + esc(label) +
      (hint ? ' <span class="hint">' + esc(hint) + "</span>" : "") +
      "</span>" + inner + "</label>";
  }
  function input(name, value, type, ph) {
    return '<input name="' + name + '" type="' + (type || "text") + '"' +
      (type === "number" ? ' step="any" inputmode="decimal"' : "") + ' value="' +
      esc(value == null ? "" : value) + '" placeholder="' + esc(ph || "") + '">';
  }
  function formData(form) {
    var o = {};
    new FormData(form).forEach(function (v, k) { o[k] = v; });
    return o;
  }
  function phoneButtons(phone) {
    var p = String(phone || "").replace(/[^0-9+]/g, "");
    if (!p) return '<span class="sub">মোবাইল নম্বর দেওয়া নেই</span>';
    var wa = p.replace(/^\+/, "").replace(/^0/, "880");
    return '<a class="btn small" href="tel:' + esc(p) + '">📞 কল</a> ' +
      '<a class="btn small secondary" target="_blank" rel="noopener" href="https://wa.me/' +
      esc(wa) + '">WhatsApp</a>';
  }
  function photoHtml(c, cls) {
    if (c && c.photo) return '<img class="' + (cls || "cust-photo") + '" src="' + esc(c.photo) + '" alt="">';
    return '<div class="' + (cls || "cust-photo") + ' photo-placeholder" aria-hidden="true">👨‍🌾</div>';
  }
  function landInfoHtml(c) {
    var li = (c && c.land_info) || {};
    if (!C.num(li.total_gonda) && !li.location && !li.crop) return "";
    return '<div class="auto-box">🌾 <b>জমির তথ্য:</b> ' +
      [C.num(li.total_gonda) ? "মোট জমি " + C.num(li.total_gonda) + " গণ্ডা" : "",
       li.location ? "অবস্থান/মৌজা: " + esc(li.location) : "",
       li.crop ? "ফসল: " + esc(li.crop) : ""].filter(Boolean).join(" • ") + "</div>";
  }
  function customerName(id) {
    var c = state.customers.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : "নামহীন গ্রাহক";
  }

  /* ---------- Views ---------- */
  var SVC_LINE = { tractor: "জমি চাষ", threshing: "ধান মাড়াই", harvester: "ধান কাটা",
    irrigation: "জমিতে সেচ", ricemill: "ধান ভাঙানো", other: "যন্ত্রের অন্য কাজ" };
  function serviceCards() {
    var booking = telHref(contactInfo().contacts[0].phone);
    return '<div class="grid">' + enabledServices().map(function (s) {
      return '<div class="svc-card"><div class="icon">' + s.icon + '</div>' +
        '<div class="name">' + esc(s.label) + '</div>' +
        '<div class="unit">' + esc(SVC_LINE[s.key] || s.unit) + (s.unit ? " • " + esc(s.unit) : "") + "</div>" +
        (booking ? '<a class="rate booking-call" href="' + esc(booking) + '">📞 বুকিংয়ের জন্য কল করুন</a>' : "") +
        "</div>";
    }).join("") + "</div>";
  }

  function contactFooter() {
    var info = contactInfo();
    var waDigits = info.whatsapp.replace(/[^0-9]/g, "").replace(/^0/, "880");
    return '<footer class="contact-footer" aria-label="যোগাযোগ">' +
      '<div class="contact-bismillah">বিসমিল্লাহির রাহমানির রাহিম</div>' +
      "<h2>📞 যোগাযোগ</h2>" +
      '<div class="contact-brand">কৃষি সেবা — আধুনিক কৃষির বিশ্বস্ত সঙ্গী</div>' +
      '<p class="contact-services">উন্নত আধুনিক যন্ত্রের মাধ্যমে জমি চাষ, ধান কাটা, ধান মাড়াই, ধান ছেড়ানো, সেচ সহ যন্ত্র নির্ভর যাবতীয় কাজ করা হয়।</p>' +
      '<div class="contact-list">' +
      info.contacts.map(function (c) {
        var digits = c.phone.replace(/[^0-9]/g, "").replace(/^0/, "880");
        var showWa = digits && digits === waDigits;
        return '<div class="contact-item"><div class="grow">' +
          '<div class="title">' + esc(c.name) + "</div>" +
          '<div class="sub">' + (c.note ? esc(c.note) + " • " : "") + esc(c.phone) + "</div></div>" +
          '<div class="contact-actions">' +
          (telHref(c.phone) ? '<a class="btn small" href="' + esc(telHref(c.phone)) + '">📞 কল করুন</a>' : "") +
          (showWa ? '<a class="btn small secondary" target="_blank" rel="noopener" href="' + esc(waHref(info.whatsapp)) + '">WhatsApp</a>' : "") +
          "</div></div>";
      }).join("") +
      "</div>" +
      (info.address ? '<p class="contact-address">📍 ' + esc(info.address) + "।</p>" : "") +
      '<div class="row">' +
      (waHref(info.whatsapp) ? '<a class="btn secondary" target="_blank" rel="noopener" href="' + esc(waHref(info.whatsapp)) + '">💬 WhatsApp</a>' : "") +
      (info.facebook ? '<a class="btn secondary" href="' + esc(info.facebook) + '" target="_blank" rel="noopener">📘 Facebook পেজ</a>' : "") +
      "</div></footer>";
  }
  function guideHtml() {
    return '<div class="card guide"><h3>কীভাবে হিসাব দেখবেন</h3><div class="guide-steps">' +
      '<div class="guide-step"><div class="guide-ico">🔑</div><b>১. কোড নিন</b><span>আমাদের কাছ থেকে আপনার গ্রাহক কোড নিন</span></div>' +
      '<div class="guide-step"><div class="guide-ico">⌨️</div><b>২. কোড বসান</b><span>নিচের ঘরে কোড লিখুন</span></div>' +
      '<div class="guide-step"><div class="guide-ico">🧾</div><b>৩. হিসাব দেখুন</b><span>শুধু আপনার হিসাবই দেখাবে</span></div>' +
      "</div></div>";
  }
  function codeEntryHtml() {
    return '<form class="card code-entry" id="codeForm"><h3>🔑 আমার হিসাব দেখুন</h3>' +
      '<input id="codeInput" placeholder="গ্রাহক কোড লিখুন (যেমন KS-ABC123)" autocomplete="off">' +
      '<button class="btn big" type="submit">হিসাব দেখুন</button></form>';
  }
  function bindCodeEntry() {
    var f = $("#codeForm"); if (!f) return;
    f.onsubmit = function (e) {
      e.preventDefault();
      var code = clean($("#codeInput").value);
      if (!code) { toast("গ্রাহক কোড লিখুন"); return; }
      location.search = "?grahak=" + encodeURIComponent(code);
    };
  }
  function stickyBarHtml() {
    var ci = contactInfo();
    return '<nav class="sticky-bar">' +
      (telHref(ci.contacts[0].phone) ? '<a class="sticky-btn call" href="' + esc(telHref(ci.contacts[0].phone)) + '">📞 বুকিং কল</a>' : "") +
      (waHref(ci.whatsapp) ? '<a class="sticky-btn wa" target="_blank" rel="noopener" href="' + esc(waHref(ci.whatsapp)) + '">💬 WhatsApp</a>' : "") +
      '<a class="sticky-btn mine" href="#codeForm" id="stickyMine">🧾 আমার হিসাব</a></nav>';
  }
  function viewPublic() {
    app.innerHTML =
       '<section class="hero field-hero"><img class="hero-logo" src="' + esc(orgInfo().logo || "assets/logo.jpeg") + '" alt="লোগো">' +
      "<h1>" + esc(orgInfo().name) + "</h1><p>" + esc(orgInfo().slogan) + "</p>" +
      "<p>ট্রাক্টর • মাড়াই • হারভেস্টার • সেচ • রাইস মিল</p></section>" +
      codeEntryHtml() + guideHtml() + calendarHtml() +
      "<h2>আমাদের সেবা</h2>" + serviceCards() + contactFooter() + stickyBarHtml();
    bindCodeEntry();
    var sm = $("#stickyMine");
    if (sm) sm.onclick = function (e) { e.preventDefault(); var i = $("#codeInput"); if (i) { i.scrollIntoView({behavior:"smooth"}); i.focus(); } };
  }
  function viewCustomerScoped() {
    if (state.customerNotFound || !state.customerView) {
      app.innerHTML = '<section class="hero field-hero"><h1>' + esc(orgInfo().name) + '</h1>' +
        "<p>" + esc(orgInfo().slogan) + "</p></section>" +
        '<div class="card empty"><div style="font-size:44px">🔍</div>' +
        "<h3>এই গ্রাহক কোডে কোনো হিসাব পাওয়া যায়নি</h3>" +
        "<p>কোডটা ঠিক আছে কিনা দেখুন, নয়তো আমাদের কল করুন।</p>" +
        '<a class="btn big" href="' + esc(location.pathname) + '">আবার চেষ্টা করুন</a></div>' +
        contactFooter() + stickyBarHtml();
      return;
    }
    var cv = state.customerView, c = cv.customer;
    var works = cv.works || [], pays = cv.payments || [];
    var t = C.customerTotals(c, works, pays);
    var due = t.currentDue;
    var seasons = ["সব সিজন"].concat(C.SEASONS).concat(["সিজন দেওয়া নেই"]);
    app.innerHTML =
       '<section class="hero field-hero"><h1>' + esc(orgInfo().name) + '</h1><p>' + esc(orgInfo().slogan) + '</p></section>' +
      '<div class="card scoped"><div class="row">' + photoHtml(c, "cust-photo big") +
      '<div><div class="sub">গ্রাহক</div><h2>' + esc(c.name || "নামহীন গ্রাহক") + "</h2></div></div>" +
      landInfoHtml(c) +
      '<div class="huge-due ' + (due > 0 ? "due" : "surplus") + '">' +
      '<div class="huge-label">' + (due < 0 ? "আপনার উদ্বৃত্ত" : "আপনার বকেয়া") + "</div>" +
      '<div class="huge-value">' + bn(Math.abs(due)) + "</div></div>" +
      '<div class="kpis">' + kpi("মোট বিল", bn(t.totalBill)) + kpi("আদায় (জমা)", bn(t.totalPaid)) +
      kpi("আগের বকেয়া", bn(t.openingDue)) + "</div>" +
      '<div class="tabs" id="scopedSeasons">' + seasons.map(function (sn, i) {
        return '<button class="tab' + (i === 0 ? " active" : "") + '" data-season="' + esc(sn) + '">' + esc(sn) + "</button>";
      }).join("") + "</div>" +
      '<div id="scopedBody"></div>' +
      '<div class="row"><button class="btn big" id="scopedPdf">📄 বিল PDF</button>' +
      '<button class="btn big secondary" id="scopedShare">💬 WhatsApp-এ পাঠান</button></div></div>' +
      contactFooter() + stickyBarHtml();
    function drawScoped(sn) {
      var list = (!sn || sn === "সব সিজন") ? works
        : works.filter(function (w) { return sn === "সিজন দেওয়া নেই" ? !(w.season || "") : w.season === sn; });
      $("#scopedBody").innerHTML =
        seasonBreakdownHtml(c, works, pays) +
        "<h3>কাজের তালিকা</h3>" + (list.length ? list.map(function (w) {
          return '<div class="list-item"><div class="grow"><div class="title">' + esc(C.serviceLabel(w)) + "</div>" +
            '<div class="sub">' + esc(w.date || "") + " • " + esc(C.seasonLabel(w.season)) + " • " +
            esc(C.workQtyLabel(w)) + "</div></div>" +
            '<div class="amount">' + bn(C.workBill(w)) + '<div class="sub">জমা ' + bn(w.paid) + "</div></div></div>";
        }).join("") : '<div class="empty">এই সিজনে কোনো কাজ নেই</div>');
    }
    drawScoped("সব সিজন");
    app.querySelectorAll("#scopedSeasons .tab").forEach(function (b) {
      b.onclick = function () {
        app.querySelectorAll("#scopedSeasons .tab").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active"); drawScoped(b.getAttribute("data-season"));
      };
    });
    $("#scopedPdf").onclick = function () {
      $("#printArea").innerHTML = billHtml(c, works, t); window.print();
    };
    $("#scopedShare").onclick = function () {
      var text = "কৃষি সেবা — আমার হিসাব\nমোট বিল: " + bn(t.totalBill) + "\nআদায়: " + bn(t.totalPaid) +
        "\n" + (due < 0 ? "উদ্বৃত্ত: " : "বকেয়া: ") + bn(Math.abs(due));
      window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
    };
  }
  function viewHome() {
    var html = '<section class="hero field-hero"><h1>' + esc(orgInfo().name) + '</h1>' +
      "<p>" + esc(orgInfo().slogan) + "</p></section>";
    if (canEdit()) {
      html += '<div class="card"><h3>➕ আজকের কাজ যোগ করুন</h3><div class="quick-grid">' +
        enabledServices().filter(function (sv) { return state.role !== "Employee" || allowedService(sv.key); })
        .map(function (sv) {
          return '<button class="quick-btn" data-quick="' + sv.key + '"><span>' + sv.icon + "</span>" + esc(sv.label) + "</button>";
        }).join("") + "</div>" +
        (state.role !== "Employee" ? '<div class="row"><button class="btn secondary" id="quickCustomer">➕ নতুন গ্রাহক</button></div>' : "") + "</div>";
    }
    var totalDue = state.customers.reduce(function (a, c) {
      return a + C.customerTotals(c, state.works, state.payments).currentDue;
    }, 0);
    var todayRep = C.reportTotals(state.works, state.payments, function (x) { return x.date === today(); });
    if (canEdit()) {
      var cur = currentSeasons(), nxt = nextSeason();
      html += '<div class="card reminder"><h3>🗓️ মৌসুম</h3><p>' +
        (cur.length ? "এখন চলছে: <b>" + esc(cur.join(", ")) + "</b>। " : "") +
        (nxt ? "সামনে আসছে: <b>" + esc(nxt.season) + "</b> (" + BN_MONTHS[nxt.month-1] + " থেকে)।" : "") +
        "</p></div>";
    }
    html += '<div class="kpis">' +
      kpi("মোট গ্রাহক", state.customers.length) +
      kpi("মোট কাজ", state.works.length) +
      kpi("আজকের বিল", bn(todayRep.totalBill)) +
      kpi("আজকের জমা", bn(todayRep.totalPaid)) +
      '<div class="kpi due"><div class="k-label">সর্বমোট বর্তমান বকেয়া</div><div class="k-value">' + bn(totalDue) + "</div></div>" +
      "</div><h2>আমাদের সেবা</h2>" + serviceCards() + contactFooter();
    app.innerHTML = html;
    if (canEdit()) {
      app.querySelectorAll("[data-quick]").forEach(function (b) {
        b.onclick = function () { workModal(null, null, b.getAttribute("data-quick")); };
      });
      var qc = $("#quickCustomer"); if (qc) qc.onclick = function () { customerModal(null); };
    }
  }
  function kpi(label, value) {
    return '<div class="kpi"><div class="k-label">' + esc(label) +
      '</div><div class="k-value">' + esc(value) + "</div></div>";
  }

  function viewCustomers() {
    var q = state.search.trim();
    var list = state.customers.filter(function (c) {
      if (q && (c.name + " " + (c.phone || "") + " " + (c.address || "")).indexOf(q) < 0) return false;
      if (state.dueFilter) {
        var d = C.customerTotals(c, state.works, state.payments).currentDue;
        if (state.dueFilter === "due" && !(d > 0)) return false;
        if (state.dueFilter === "surplus" && !(d < 0)) return false;
      }
      return true;
    });
    var html = '<div class="row"><h2 style="flex:1">👨‍🌾 গ্রাহক</h2>' +
       '<button class="btn secondary" id="custPdf">📄 PDF</button>' + (canEdit() && state.role !== "Employee" ? '<button class="btn" id="addCustomer">➕ গ্রাহক যোগ করুন</button>' : "") + "</div>" +
      '<input class="search big-search" id="custSearch" placeholder="🔍 নাম / মোবাইল দিয়ে খুঁজুন" value="' + esc(state.search) + '">' +
      '<div class="tabs">' + [["", "সবাই"], ["due", "🔴 বকেয়া আছে"], ["surplus", "🟢 উদ্বৃত্ত"]].map(function (f) {
        return '<button class="tab' + (state.dueFilter === f[0] ? " active" : "") + '" data-duefilter="' + f[0] + '">' + f[1] + "</button>";
      }).join("") + "</div>" +
      '<div class="card">';
    if (!list.length) html += '<div class="empty">এখনো কোনো গ্রাহক নেই।</div>';
    html += list.map(function (c) {
      var t = C.customerTotals(c, state.works, state.payments);
      var due = t.currentDue;
      var mark = due > 0
        ? '<span class="badge red">বকেয়া ' + bn(due) + "</span>"
        : due < 0
          ? '<span class="badge">উদ্বৃত্ত ' + bn(-due) + "</span>"
          : '<span class="badge gold">বকেয়া নেই</span>';
      var call = c.phone
        ? '<a class="btn small" href="tel:' + esc(c.phone) + '">📞 কল করুন</a>'
        : '<span class="sub">নম্বর নেই</span>';
      return '<div class="list-item ' + (due > 0 ? "due-row" : due < 0 ? "surplus-row" : "") + '">' +
        photoHtml(c) + '<div class="grow">' +
        '<div class="title">' + esc(c.name) + " " + mark + "</div>" +
        '<div class="sub">' + esc(c.phone || "") + (c.address ? " • " + esc(c.address) : "") + "</div>" +
        '<div class="sub">মোট বিল ' + bn(t.totalBill) + " • আদায় (জমা) " + bn(t.totalPaid) +
        " • আগের বকেয়া " + bn(t.openingDue) + "</div></div>" +
        '<div class="amount ' + (due > 0 ? "due" : due < 0 ? "surplus" : "") + '">' +
        bn(Math.abs(due)) + '<div class="sub">' + (due < 0 ? "উদ্বৃত্ত" : "বর্তমান বকেয়া") + "</div></div>" +
        call +
        '<button class="btn small secondary" data-view="' + esc(c.id) + '">দেখুন</button></div>';
    }).join("") + "</div>";
    app.innerHTML = html;
    $("#custSearch").oninput = function (e) {
      state.search = e.target.value;
      var pos = e.target.selectionStart; viewCustomers();
      var el = $("#custSearch"); el.focus(); el.setSelectionRange(pos, pos);
    };
    $("#custPdf").onclick = function () { customersPdf(list); };
    app.querySelectorAll("[data-duefilter]").forEach(function (b) {
      b.onclick = function () { state.dueFilter = b.getAttribute("data-duefilter"); viewCustomers(); };
    });
    if (canEdit() && state.role !== "Employee" && $("#addCustomer")) $("#addCustomer").onclick = function () { customerModal(null); };
    app.querySelectorAll("[data-view]").forEach(function (b) {
      b.onclick = function () { customerDetail(b.getAttribute("data-view")); };
    });
  }

  function customerDetail(id) {
    var c = state.customers.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var t = C.customerTotals(c, state.works, state.payments);
    var svcRows = C.SERVICES.filter(function (s) { return t.byService[s.key]; }).map(function (s) {
      return "<tr><td>" + esc(s.label) + "</td><td>" + bn(t.byService[s.key]) + "</td></tr>";
    }).join("");
    modal('<div class="row">' + photoHtml(c, "cust-photo big") + "<h2>" + esc(c.name) + "</h2></div>" +
      landInfoHtml(c) +
      '<p class="sub">' + esc(c.address || "") + "</p><p>" + phoneButtons(c.phone) + "</p>" +
      '<div class="auto-box">🔑 গ্রাহক কোড: <b>' + esc(c.code || "এখনো তৈরি হয়নি") + "</b>" +
      (c.code ? '<div class="sub">গ্রাহক এই কোড/QR দিয়ে শুধু নিজের হিসাব দেখবেন</div>' : "") +
      (isAdmin() ? '<div class="row" style="margin-top:8px"><button class="btn small" id="genCodeBtn">' +
        (c.code ? "নতুন কোড তৈরি করুন" : "কোড তৈরি করুন") + "</button></div>" : "") + "</div>" +
      (c.note ? "<p>নোট: " + esc(c.note) + "</p>" : "") +
      '<div class="kpis">' + kpi("মোট মূল জমি (গণ্ডা)", t.mainLand) +
      kpi("মোট চাষ", t.totalChash) + kpi("মোট বিল", bn(t.totalBill)) +
      kpi("আগের বকেয়া", bn(t.openingDue)) + kpi("মোট জমা", bn(t.totalPaid)) +
      '<div class="kpi due"><div class="k-label">বর্তমান বকেয়া</div><div class="k-value">' + bn(t.currentDue) + "</div></div></div>" +
      (svcRows ? "<h3>সেবাভিত্তিক বিল</h3><table>" + svcRows + "</table>" : "") +
      "<h3>কাজের ইতিহাস</h3>" + (t.works.length ? t.works.map(workRow).join("") : '<div class="empty">কোনো কাজ নেই</div>') +
      "<h3>জমার ইতিহাস</h3>" + (t.payments.length ? t.payments.map(function (p) {
        return '<div class="list-item"><div class="grow"><div class="title">' + bn(p.amount) +
          '</div><div class="sub">' + esc(p.date) + (p.note ? " • " + esc(p.note) : "") + "</div></div>" +
          (canEdit() ? '<button class="btn small ghost" data-delpay="' + esc(p.id) + '">মুছুন</button>' : "") + "</div>";
      }).join("") : '<div class="empty">কোনো জমা নেই</div>') +
      '<div class="row" style="margin-top:14px">' +
      '<button class="btn" id="combinedBill">🧾 একসাথে বিল</button>' +
      '<button class="btn secondary" id="seasonCardBtn">🌾 সিজন কার্ড</button>' +
      (canEdit() ? '<button class="btn secondary" id="addWorkFor">➕ কাজ যোগ</button>' +
        (state.role !== "Employee" ? '<button class="btn secondary" id="addPayFor">💰 জমা নিন</button>' +
        '<button class="btn ghost" id="editCust">সম্পাদনা</button>' : "") +
        (canDelete() ? '<button class="btn red" id="delCust">মুছে ফেলুন</button>' : "") : "") +
      '<button class="btn ghost" id="closeM">বন্ধ করুন</button></div>');
    $("#closeM").onclick = closeModal;
    $("#combinedBill").onclick = function () { showBill(c, t.works, t); };
    var gcb = $("#genCodeBtn");
    if (gcb) gcb.onclick = function () {
      saveRow("customers", { id: c.id, code: genCode() }).then(function () {
        toast("গ্রাহক কোড তৈরি হয়েছে"); return refresh();
      }).then(function () { customerDetail(id); }).catch(errToast);
    };
    $("#seasonCardBtn").onclick = function () { showSeasonCard(c); };
    bindWorkRows();
    if (canEdit()) {
      $("#addWorkFor").onclick = function () { workModal(null, c.id); };
      if ($("#addPayFor")) $("#addPayFor").onclick = function () { paymentModal(c.id); };
      if ($("#editCust")) $("#editCust").onclick = function () { customerModal(c); };
      if ($("#delCust")) $("#delCust").onclick = function () {
        if (!confirm("এই গ্রাহক ও তাঁর সব কাজ/জমা মুছে যাবে। নিশ্চিত?")) return;
        deleteRow("customers", c.id).then(function () { closeModal(); toast("মুছে ফেলা হয়েছে"); refresh(); })
          .catch(errToast);
      };
      document.querySelectorAll("[data-delpay]").forEach(function (b) {
        b.onclick = function () {
          deleteRow("payments", b.getAttribute("data-delpay"))
            .then(function () { return refresh(); }).then(function () { customerDetail(id); })
            .catch(errToast);
        };
      });
    }
  }

  function workRow(w) {
    return '<div class="list-item"><div class="grow">' +
      '<div class="title">' + esc(C.serviceLabel(w)) + " — " + esc(customerName(w.customer_id)) + "</div>" +
      '<div class="sub">' + esc(w.date) + " • " + esc(C.seasonLabel(w.season)) + " • " +
      esc(C.workQtyLabel(w)) + " • হার " + bn(w.rate) +
      (w.note ? " • নোট: " + esc(w.note) : "") + "</div></div>" +
      '<div class="amount">' + bn(C.workBill(w)) +
      '<div class="sub">জমা ' + bn(w.paid) + "</div></div>" +
      '<button class="btn small secondary" data-bill="' + esc(w.id) + '">বিল</button>' +
      (canEdit() ? '<button class="btn small ghost" data-editwork="' + esc(w.id) + '">সম্পাদনা</button>' : "") +
      "</div>";
  }
  function bindWorkRows() {
    document.querySelectorAll("[data-bill]").forEach(function (b) {
      b.onclick = function () {
        var w = state.works.filter(function (x) { return x.id === b.getAttribute("data-bill"); })[0];
        var c = state.customers.filter(function (x) { return x.id === w.customer_id; })[0] ||
          { name: "নামহীন গ্রাহক", opening_due: 0 };
        showBill(c, [w], null);
      };
    });
    document.querySelectorAll("[data-editwork]").forEach(function (b) {
      b.onclick = function () {
        var w = state.works.filter(function (x) { return x.id === b.getAttribute("data-editwork"); })[0];
        workModal(w);
      };
    });
  }


  /* ---------- PDF সাধারণ অংশ: যোগাযোগ, সিজন হিসাব, স্বাক্ষর ---------- */
  function contactBlockHtml() {
    var ci = contactInfo();
    return '<div class="pdf-contact"><b>যোগাযোগ:</b> ' +
      ci.contacts.map(function (c) {
        return esc(c.name) + " " + esc(c.phone) + (c.note ? " (" + esc(c.note) + ")" : "");
      }).join(" • ") +
      (ci.whatsapp ? "<br>WhatsApp: " + esc(ci.whatsapp) : "") +
      (ci.address ? "<br>📍 " + esc(ci.address) : "") +
      (ci.facebook ? "<br>Facebook: " + esc(ci.facebook) : "") + "</div>";
  }
  function signatureHtml() {
    if (appSettings().memo.show_signature === false)
      return '<div class="signature-row"><div>তারিখ: ' + esc(fmtDate(today())) + "</div></div>";
    return '<div class="signature-row"><div>তারিখ: ' + esc(today()) + "</div>" +
      '<div class="signature-box"><div class="signature-line"></div>কর্তৃপক্ষের স্বাক্ষর</div></div>';
  }
  function seasonBreakdownHtml(customer, works, payments) {
    var rows = C.seasonBreakdown(customer, works, payments);
    if (!rows.length) return "";
    return "<h3>সিজনভিত্তিক আলাদা হিসাব</h3><table>" +
      "<tr><th>সিজন</th><th>কাজ</th><th>বিল</th><th>আদায়</th><th>বকেয়া/উদ্বৃত্ত</th></tr>" +
      rows.map(function (r) {
        return "<tr><td>" + esc(r.label) + "</td><td>" + r.workCount + "</td><td>" + bn(r.totalBill) +
          "</td><td>" + bn(r.totalPaid) + "</td><td>" +
          (r.currentDue < 0 ? "উদ্বৃত্ত " + bn(-r.currentDue) : "বকেয়া " + bn(r.currentDue)) + "</td></tr>";
      }).join("") + "</table>";
  }
  function allSeasonBreakdownHtml() {
    var keys = C.SEASONS.concat([""]);
    return "<h3>সিজনভিত্তিক আলাদা হিসাব</h3><table>" +
      "<tr><th>সিজন</th><th>কাজ</th><th>বিল</th><th>আদায়</th><th>খরচ</th></tr>" +
      keys.map(function (sn) {
        var wk = state.works.filter(function (w) { return (w.season || "") === sn; });
        var ex = state.expenses.filter(function (e) { return (e.season || "") === sn; });
        var bill = wk.reduce(function (a, w) { return a + C.workBill(w); }, 0);
        var paid = wk.reduce(function (a, w) { return a + C.num(w.paid); }, 0);
        var exp = ex.reduce(function (a, e) { return a + C.num(e.amount); }, 0);
        return "<tr><td>" + esc(C.seasonLabel(sn)) + "</td><td>" + wk.length + "</td><td>" + bn(bill) +
          "</td><td>" + bn(paid) + "</td><td>" + bn(exp) + "</td></tr>";
      }).join("") + "</table>";
  }
  function machineSummaryHtml() {
    return "<h3>যন্ত্রভিত্তিক খরচ ও লাভ-লোকসান</h3><table>" +
      "<tr><th>যন্ত্র</th><th>আদায়</th><th>খরচ</th><th>লাভ/লোকসান</th></tr>" +
      C.machineTotals(state.expenses, state.works).map(function (m) {
        return "<tr><td>" + esc(m.label) + "</td><td>" + bn(m.totalPaid) + "</td><td>" +
          bn(m.totalExpense) + "</td><td>" + (m.profit < 0 ? "লোকসান " + bn(-m.profit) : "লাভ " + bn(m.profit)) + "</td></tr>";
      }).join("") + "</table>";
  }

  /* ---------- পেজভিত্তিক PDF (Print → Save as PDF) ---------- */
  function printList(title, head, rows, foot) {
    var html = '<div class="bill"><div class="bill-head"><div><div class="bill-name">কৃষি সেবা</div>' +
      '<div>আধুনিক কৃষির বিশ্বস্ত সঙ্গী</div></div><div>' + esc(title) +
      "<br>তারিখ: " + esc(today()) + "</div></div>" +
      "<table><tr>" + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>" +
      (rows.length ? rows.map(function (r) {
        return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
      }).join("") : '<tr><td colspan="' + head.length + '">কোনো তথ্য নেই</td></tr>') +
      "</table>" + (foot ? "<p><b>" + esc(foot) + "</b></p>" : "") +
      allSeasonBreakdownHtml() + machineSummaryHtml() + contactBlockHtml() + signatureHtml() + "</div>";
    $("#printArea").innerHTML = html;
    window.print();
  }
  function customersPdf(list) {
    var rows = list.map(function (c) {
      var t = C.customerTotals(c, state.works, state.payments);
      return [c.name, c.phone || "", c.address || "", bn(t.openingDue), bn(t.totalBill),
        bn(t.totalPaid), t.currentDue < 0 ? "উদ্বৃত্ত " + bn(-t.currentDue) : "বকেয়া " + bn(t.currentDue)];
    });
    var totalDue = list.reduce(function (a, c) {
      return a + C.customerTotals(c, state.works, state.payments).currentDue; }, 0);
    printList("গ্রাহক তালিকা", ["নাম", "মোবাইল", "ঠিকানা", "আগের বকেয়া", "মোট বিল", "আদায়", "বর্তমান অবস্থা"],
      rows, "মোট গ্রাহক: " + list.length + " • সর্বমোট বকেয়া: " + bn(totalDue));
  }
  function worksPdf(list) {
    var rows = list.map(function (w) {
      return [w.date || "", customerName(w.customer_id), C.serviceLabel(w), C.seasonLabel(w.season),
        C.workQtyLabel(w), bn(w.rate), bn(C.workBill(w)), bn(w.paid), w.note || ""];
    });
    var total = list.reduce(function (a, w) { return a + C.workBill(w); }, 0);
    printList("কাজের তালিকা" + (state.workSeason ? " — " + state.workSeason : ""),
      ["তারিখ", "গ্রাহক", "সেবা", "সিজন", "পরিমাণ", "হার", "বিল", "জমা", "নোট"],
      rows, "মোট কাজ: " + list.length + " • মোট বিল: " + bn(total));
  }
  function expensesPdf(list) {
    var rows = list.map(function (e) {
      return [e.date || "", e.category || "অন্যান্য", C.machineLabel(e.service), C.seasonLabel(e.season), bn(e.amount), e.note || ""];
    });
    var total = list.reduce(function (a, e) { return a + C.num(e.amount); }, 0);
    printList("খরচের হিসাব" + (state.expenseSeason ? " — " + state.expenseSeason : ""),
      ["তারিখ", "ধরন", "যন্ত্র", "সিজন", "পরিমাণ", "নোট"], rows,
      "মোট খরচ: " + bn(total));
  }
  function seasonFilterHtml(id, current) {
    return '<select id="' + id + '" class="search"><option value="">🌾 সব সিজন</option>' +
      C.SEASONS.map(function (sn) {
        return '<option' + (sn === current ? " selected" : "") + ">" + esc(sn) + "</option>";
      }).join("") +
      '<option value="__none__"' + (current === "__none__" ? " selected" : "") + ">সিজন দেওয়া নেই</option></select>";
  }
  function viewWorks() {
    var list = state.workSeason
      ? state.works.filter(function (w) {
          return state.workSeason === "__none__" ? !(w.season || "") : w.season === state.workSeason;
        })
      : state.works;
    var html = '<div class="row"><h2 style="flex:1">🚜 কাজের তালিকা</h2>' +
       '<button class="btn secondary" id="workPdf">📄 PDF</button>' + (canEdit() ? '<button class="btn" id="addWork">➕ নতুন কাজ</button>' : "") + "</div>" +
      seasonFilterHtml("workSeasonFilter", state.workSeason) +
      '<div class="card">' +
      (list.length ? list.map(workRow).join("") : '<div class="empty">এই সিজনে কোনো কাজ নেই।</div>') +
      "</div>";
    app.innerHTML = html;
    $("#workSeasonFilter").onchange = function () { state.workSeason = this.value; viewWorks(); };
    $("#workPdf").onclick = function () { worksPdf(list); };
    if (canEdit()) $("#addWork").onclick = function () { workModal(null); };
    bindWorkRows();
  }

  /* ---------- খরচ ---------- */
  function profitHtml() {
    var p = C.expenseTotals(state.expenses, state.works, state.payments);
    var cls = p.profit < 0 ? "due" : "surplus";
    var label = p.profit < 0 ? "লোকসান" : "লাভ";
    return '<div class="card"><h3>লাভ-লোকসান</h3><div class="kpis">' +
      kpi("মোট আদায় (জমা)", bn(p.totalPaid)) +
      kpi("মোট খরচ", bn(p.totalExpense)) +
      '<div class="kpi"><div class="k-label">' + label + ' (আদায় − খরচ)</div>' +
      '<div class="k-value amount ' + cls + '">' + bn(Math.abs(p.profit)) + "</div></div>" +
      "</div></div>";
  }
  function viewExpenses() {
    var month = today().slice(0, 7);
    var monthTotal = state.expenses.filter(function (e) {
      return String(e.date || "").slice(0, 7) === month;
    }).reduce(function (a, e) { return a + C.num(e.amount); }, 0);
    var total = state.expenses.reduce(function (a, e) { return a + C.num(e.amount); }, 0);
    var list = state.expenses.filter(function (e) {
      if (state.expenseSeason) {
        if (state.expenseSeason === "__none__" ? !!(e.season || "") : e.season !== state.expenseSeason) return false;
      }
      if (state.expenseMachine) {
        if (state.expenseMachine === "__none__" ? !!(e.service || "") : e.service !== state.expenseMachine) return false;
      }
      return true;
    });
    var machineOptions = '<option value="">🚜 সব যন্ত্র</option>' + C.SERVICES.map(function (sv) {
      return '<option value="' + sv.key + '"' + (state.expenseMachine === sv.key ? " selected" : "") + ">" +
        sv.icon + " " + esc(sv.label) + "</option>";
    }).join("") + '<option value="__none__"' + (state.expenseMachine === "__none__" ? " selected" : "") +
      ">যন্ত্র নির্দিষ্ট নয়</option>";
    var html = '<div class="row"><h2 style="flex:1">💸 খরচের হিসাব</h2>' +
       '<button class="btn secondary" id="expPdf">📄 PDF</button>' + (canEdit() ? '<button class="btn" id="addExpense">➕ খরচ যোগ করুন</button>' : "") + "</div>" +
      '<div class="kpis">' + kpi("মোট খরচ", bn(total)) +
      kpi("এই মাসের খরচ", bn(monthTotal)) + "</div>" +
      profitHtml() +
      '<div class="card"><h3>যন্ত্রভিত্তিক খরচ ও লাভ-লোকসান</h3><table>' +
      "<tr><th>যন্ত্র</th><th>আদায়</th><th>খরচ</th><th>লাভ/লোকসান</th></tr>" +
      C.machineTotals(state.expenses, state.works).map(function (m) {
        return "<tr><td>" + esc(m.label) + "</td><td>" + bn(m.totalPaid) + "</td><td>" + bn(m.totalExpense) +
          '</td><td class="amount ' + (m.profit < 0 ? "due" : "surplus") + '">' +
          (m.profit < 0 ? "লোকসান " + bn(-m.profit) : "লাভ " + bn(m.profit)) + "</td></tr>";
      }).join("") + "</table></div>" +
      '<select id="expenseMachineFilter" class="search">' + machineOptions + "</select>" +
      seasonFilterHtml("expenseSeasonFilter", state.expenseSeason) +
      '<div class="card">' +
      (list.length ? list.map(function (e) {
        return '<div class="list-item"><div class="grow">' +
          '<div class="title">' + esc(e.category || "অন্যান্য") + ' <span class="badge">' + esc(C.machineLabel(e.service)) + "</span></div>" +
          '<div class="sub">' + esc(e.date || "") + " • " + esc(C.seasonLabel(e.season)) +
          (e.note ? " • " + esc(e.note) : "") + "</div></div>" +
          '<div class="amount due">' + bn(e.amount) + "</div>" +
          (canEdit() ? '<button class="btn small secondary" data-editexp="' + esc(e.id) + '">সম্পাদনা</button>' : "") +
          "</div>";
      }).join("") : '<div class="empty">এই ফিল্টারে কোনো খরচ নেই।</div>') +
      "</div>";
    app.innerHTML = html;
    $("#expenseMachineFilter").onchange = function () { state.expenseMachine = this.value; viewExpenses(); };
    $("#expenseSeasonFilter").onchange = function () { state.expenseSeason = this.value; viewExpenses(); };
    $("#expPdf").onclick = function () { expensesPdf(list); };
    if (canEdit()) {
      $("#addExpense").onclick = function () { expenseModal(null); };
      app.querySelectorAll("[data-editexp]").forEach(function (b) {
        b.onclick = function () {
          var e = state.expenses.filter(function (x) { return x.id === b.getAttribute("data-editexp"); })[0];
          expenseModal(e);
        };
      });
    }
  }
  function expenseModal(e) {
    var isNew = !e;
    e = e || { date: today() };
    var cats = appSettings().financial.expense_categories || ["ডিজেল", "মেরামত", "শ্রমিক", "ড্রাইভিং খরচ", "অন্যান্য"];
    var seasonOptions = '<option value="">— সিজন ছাড়া —</option>' + C.SEASONS.map(function (sn) {
      return '<option' + (sn === e.season ? " selected" : "") + ">" + esc(sn) + "</option>";
    }).join("");
    modal("<h2>" + (isNew ? "নতুন খরচ" : "খরচ সম্পাদনা") + "</h2>" +
      '<p class="sub">সব তথ্যই ঐচ্ছিক — ফাঁকা রেখেও সেভ করা যাবে।</p>' +
      '<form id="expForm"><div class="form-grid">' +
      field("খরচের ধরন", '<input name="category" list="expCats" value="' + esc(e.category || "") +
        '" placeholder="ডিজেল / মেরামত / শ্রমিক / ড্রাইভিং খরচ">' +
        '<datalist id="expCats">' + cats.map(function (c) {
          return '<option value="' + esc(c) + '">';
        }).join("") + "</datalist>") +
      field("পরিমাণ (৳)", input("amount", e.amount, "number", "0")) +
      field("তারিখ", input("date", e.date || today(), "date")) +
      field("যন্ত্র", '<select name="service"><option value="">— যন্ত্র নির্দিষ্ট নয় —</option>' +
        C.SERVICES.map(function (sv) {
          return '<option value="' + sv.key + '"' + (e.service === sv.key ? " selected" : "") + ">" +
            sv.icon + " " + esc(sv.label) + "</option>";
        }).join("") + "</select>") +
      field("সিজন", '<select name="season">' + seasonOptions + "</select>") +
      "</div>" + field("নোট", '<textarea name="note" rows="2">' + esc(e.note || "") + "</textarea>") +
      '<div class="row"><button class="btn" type="submit">সেভ করুন</button>' +
      (!isNew && canDelete() ? '<button class="btn red" type="button" id="delExp">মুছে ফেলুন</button>' : "") +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    if (!isNew && canDelete() && $("#delExp")) $("#delExp").onclick = function () {
      if (!confirm("এই খরচটি মুছে যাবে। নিশ্চিত?")) return;
      deleteRow("expenses", e.id).then(function () { closeModal(); toast("মুছে ফেলা হয়েছে"); refresh(); })
        .catch(errToast);
    };
    $("#expForm").onsubmit = function (ev) {
      ev.preventDefault();
      var row = C.normalizeExpense(formData(ev.target), today());
      if (!isNew) row.id = e.id;
      saveRow("expenses", row).then(function () {
        closeModal(); toast("খরচ সেভ হয়েছে"); refresh();
      }).catch(errToast);
    };
  }

  /* ---------- QR ---------- */
  function customerUrl(customer) {
    return location.origin + location.pathname + "?grahak=" +
      encodeURIComponent((customer && customer.code) || "");
  }
  function qrHtml(customer) {
    if (!customer || !customer.code) {
      return '<div class="qr-box"><div class="sub">গ্রাহক কোড তৈরি হলে এখানে QR আসবে — Admin গ্রাহকের পেজ থেকে কোড তৈরি করবেন</div></div>';
    }
    var svg = window.KrishiQR ? window.KrishiQR.svg(customerUrl(customer), 140) : "";
    return '<div class="qr-box">' + svg +
      '<div class="sub">QR scan করলে গ্রাহক শুধু নিজের হিসাব দেখবেন • কোড: ' + esc(customer.code) + "</div></div>";
  }

  /* ---------- সিজন কার্ড ---------- */
  function seasonCard(customer, season) {
    var t = C.seasonTotals(customer, state.works, state.payments, season || "");
    var svcRows = C.SERVICES.filter(function (s) { return t.byService[s.key]; }).map(function (s) {
      return "<tr><td>" + esc(s.icon + " " + s.label) + "</td><td>" + bn(t.byService[s.key]) + "</td></tr>";
    }).join("");
    var due = t.currentDue;
    var dueRow = due > 0
      ? '<tr><td class="bill-total">বকেয়া</td><td class="bill-total">' + bn(due) + "</td></tr>"
      : due < 0
        ? '<tr><td class="amount surplus">উদ্বৃত্ত</td><td class="amount surplus">' + bn(-due) + "</td></tr>"
        : '<tr><td>বকেয়া</td><td>' + bn(0) + "</td></tr>";
    return '<div class="bill season-card"><div class="bill-head">' +
      '<img src="assets/logo.jpeg" alt="কৃষি সেবা">' +
      '<div><div class="brand-name">কৃষি সেবা</div>' +
      '<div class="brand-tag">আধুনিক কৃষির বিশ্বস্ত সঙ্গী</div>' +
      "<div>🌾 সিজন সারসংক্ষেপ — " + esc(season || "সব সিজন") + "</div></div></div>" +
      "<p><b>গ্রাহক:</b> " + esc(customer.name || "নামহীন গ্রাহক") +
      (customer.phone ? " • " + esc(customer.phone) : "") +
      (customer.address ? " • " + esc(customer.address) : "") + "</p>" + landInfoHtml(customer) +
      (svcRows ? "<table><tr><th>সেবা</th><th>বিল</th></tr>" + svcRows + "</table>"
               : '<div class="empty">এই সিজনে কোনো কাজ নেই</div>') +
      "<table>" +
      "<tr><td>মোট বিল</td><td>" + bn(t.totalBill) + "</td></tr>" +
      (season ? "" : "<tr><td>আগের বকেয়া</td><td>" + bn(t.openingDue) + "</td></tr>") +
      "<tr><td>আদায় (জমা)</td><td>" + bn(t.totalPaid) + "</td></tr>" +
      dueRow + "</table>" + seasonBreakdownHtml(customer, state.works.length ? state.works : (state.customerView ? state.customerView.works : []), state.payments.length ? state.payments : (state.customerView ? state.customerView.payments : [])) +
      contactBlockHtml() + qrHtml(customer) + signatureHtml() + "</div>";
  }
  function showSeasonCard(customer) {
    var season = "";
    function draw() {
      var html = seasonCard(customer, season);
      modal("<h2>🌾 সিজন কার্ড</h2>" +
        field("সিজন", '<select id="seasonSel"><option value="">সব সিজন</option>' +
          C.SEASONS.map(function (sn) {
            return '<option' + (sn === season ? " selected" : "") + ">" + esc(sn) + "</option>";
          }).join("") + "</select>") +
        html +
        '<div class="row" style="margin-top:14px">' +
        '<button class="btn" id="cardPdf">📄 PDF / Print</button>' +
        '<button class="btn secondary" id="cardShare">Share</button>' +
        '<button class="btn ghost" id="closeM">বন্ধ করুন</button></div>');
      $("#seasonSel").onchange = function () { season = this.value; draw(); };
      $("#closeM").onclick = closeModal;
      $("#cardPdf").onclick = function () { $("#printArea").innerHTML = html; window.print(); };
      $("#cardShare").onclick = function () {
        var t = C.seasonTotals(customer, state.works, state.payments, season);
        var text = "কৃষি সেবা — সিজন সারসংক্ষেপ (" + (season || "সব সিজন") + ")\nগ্রাহক: " +
          (customer.name || "নামহীন গ্রাহক") + "\nমোট বিল: " + bn(t.totalBill) +
          "\nআদায়: " + bn(t.totalPaid) +
          "\n" + (t.currentDue < 0 ? "উদ্বৃত্ত: " + bn(-t.currentDue) : "বকেয়া: " + bn(t.currentDue)) +
          "\n" + customerUrl(customer);
        if (navigator.share) navigator.share({ title: "কৃষি সেবা সিজন কার্ড", text: text }).catch(function () {});
        else window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
      };
    }
    draw();
  }

  /* ---------- Excel (CSV) download ---------- */
  function csvCell(v) {
    var s = String(v == null ? "" : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csvRow(cells) { return cells.map(csvCell).join(","); }
  function downloadExcel() {
    var lines = [];
    lines.push(csvRow(["কৃষি সেবা — হিসাব", today()]));
    lines.push("");
    lines.push(csvRow(["গ্রাহক সারসংক্ষেপ"]));
    lines.push(csvRow(["নাম", "মোবাইল", "ঠিকানা", "আগের বকেয়া", "মোট বিল", "আদায়", "বর্তমান বকেয়া/উদ্বৃত্ত"]));
    state.customers.forEach(function (c) {
      var t = C.customerTotals(c, state.works, state.payments);
      lines.push(csvRow([c.name, c.phone || "", c.address || "", t.openingDue,
        t.totalBill, t.totalPaid, t.currentDue]));
    });
    lines.push("");
    lines.push(csvRow(["কাজের তালিকা"]));
    lines.push(csvRow(["তারিখ", "গ্রাহক", "সেবা", "সিজন", "পরিমাণ", "হার", "বিল", "জমা", "নোট"]));
    state.works.forEach(function (w) {
      lines.push(csvRow([w.date || "", customerName(w.customer_id), C.serviceLabel(w),
        C.seasonLabel(w.season), C.workQtyLabel(w), C.num(w.rate), C.workBill(w), C.num(w.paid), w.note || ""]));
    });
    lines.push("");
    lines.push(csvRow(["জমার তালিকা"]));
    lines.push(csvRow(["তারিখ", "গ্রাহক", "পরিমাণ", "নোট"]));
    state.payments.forEach(function (p) {
      lines.push(csvRow([p.date || "", customerName(p.customer_id), C.num(p.amount), p.note || ""]));
    });
    lines.push("");
    lines.push(csvRow(["খরচের তালিকা"]));
    lines.push(csvRow(["তারিখ", "ধরন", "যন্ত্র", "সিজন", "পরিমাণ", "নোট"]));
    state.expenses.forEach(function (e) {
      lines.push(csvRow([e.date || "", e.category || "অন্যান্য", C.machineLabel(e.service),
        C.seasonLabel(e.season), C.num(e.amount), e.note || ""]));
    });
    lines.push("");
    lines.push(csvRow(["যন্ত্রভিত্তিক খরচ ও লাভ-লোকসান"]));
    lines.push(csvRow(["যন্ত্র", "আদায়", "খরচ", "লাভ/লোকসান"]));
    C.machineTotals(state.expenses, state.works).forEach(function (m) {
      lines.push(csvRow([m.label, m.totalPaid, m.totalExpense, m.profit]));
    });
    var blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "krishi-seba-hisab-" + today() + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast("Excel ফাইল download হচ্ছে");
  }

  /* ---------- মৌসুমি ক্যালেন্ডার ---------- */
  var DEFAULT_SEASON_MONTHS = {
    "আমন": [7, 12], "বোরো": [12, 5], "আউশ": [4, 8], "রবি": [11, 3], "অন্যান্য": [1, 12]
  };
  var BN_MONTHS = ["জানুয়ারি","ফেব্রুয়ারি","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টেম্বর","অক্টোবর","নভেম্বর","ডিসেম্বর"];
  function seasonMonths() {
    var saved = (state.settings && state.settings.season_months) || {};
    var out = {};
    C.SEASONS.forEach(function (sn) {
      var v = saved[sn];
      out[sn] = (Array.isArray(v) && v.length === 2) ? v : DEFAULT_SEASON_MONTHS[sn];
    });
    return out;
  }
  function inSeasonRange(month, range) {
    return range[0] <= range[1] ? (month >= range[0] && month <= range[1])
                                : (month >= range[0] || month <= range[1]);
  }
  function currentSeasons() {
    var m = new Date().getMonth() + 1, sm = seasonMonths();
    return C.SEASONS.filter(function (sn) { return sn !== "অন্যান্য" && inSeasonRange(m, sm[sn]); });
  }
  function nextSeason() {
    var m = new Date().getMonth() + 1, sm = seasonMonths(), best = null;
    C.SEASONS.filter(function (sn) { return sn !== "অন্যান্য"; }).forEach(function (sn) {
      var diff = (sm[sn][0] - m + 12) % 12;
      if (diff > 0 && (!best || diff < best.diff)) best = { season: sn, diff: diff, month: sm[sn][0] };
    });
    return best;
  }
  function seasonSummary(sn) {
    var wk = state.works.filter(function (w) { return (w.season || "") === sn; });
    var ex = state.expenses.filter(function (e) { return (e.season || "") === sn; });
    var bill = wk.reduce(function (a, w) { return a + C.workBill(w); }, 0);
    var paid = wk.reduce(function (a, w) { return a + C.num(w.paid); }, 0);
    var exp = ex.reduce(function (a, e) { return a + C.num(e.amount); }, 0);
    return { works: wk.length, bill: bill, paid: paid, due: bill - paid, expense: exp };
  }
  function calendarHtml() {
    var sm = seasonMonths(), cur = currentSeasons();
    return '<div class="card"><h3>🗓️ মৌসুমি ক্যালেন্ডার</h3>' +
      '<p class="sub">মাসগুলো বাংলাদেশের সাধারণ ধারণা — এলাকা অনুযায়ী এদিক-ওদিক হতে পারে। Admin সেটিংস থেকে বদলাতে পারবেন।</p>' +
      '<div class="season-grid">' + C.SEASONS.map(function (sn) {
        var r = sm[sn], sum = seasonSummary(sn), isCur = cur.indexOf(sn) >= 0;
        return '<div class="season-card2' + (isCur ? " current" : "") + '">' +
          '<div class="season-name">🌾 ' + esc(sn) + (isCur ? ' <span class="badge">এখন চলছে</span>' : "") + "</div>" +
          '<div class="sub">' + BN_MONTHS[r[0]-1] + " — " + BN_MONTHS[r[1]-1] + "</div>" +
          (canEdit() ? '<div class="season-stats">কাজ ' + sum.works + " • বিল " + bn(sum.bill) +
            "<br>আদায় " + bn(sum.paid) + " • বাকি " + bn(sum.due) + "<br>খরচ " + bn(sum.expense) + "</div>" : "") +
          "</div>";
      }).join("") + "</div></div>";
  }
  function viewReports() {
    var kinds = [
      ["daily", "দৈনিক"], ["weekly", "সাপ্তাহিক"], ["monthly", "মাসিক"], ["yearly", "বার্ষিক"],
      ["season", "সিজনভিত্তিক"], ["service", "সেবাভিত্তিক"], ["due", "বকেয়া"], ["employee", "কর্মচারীভিত্তিক"],
    ];
    var html = '<div class="row"><h2 style="flex:1">📊 রিপোর্ট</h2>' +
      '<button class="btn secondary" id="reportPdf">📄 PDF</button>' +
      '<button class="btn secondary" id="excelBtn">📥 Excel download</button></div>' +
      profitHtml() + calendarHtml() + "<div class=\"tabs\">" + kinds.map(function (k) {
      return '<button class="tab' + (state.reportKind === k[0] ? " active" : "") +
        '" data-kind="' + k[0] + '">' + k[1] + "</button>";
    }).join("") + "</div>";
    var kind = state.reportKind;
    if (kind === "due") {
      var rows = state.customers.map(function (c) {
        return { c: c, t: C.customerTotals(c, state.works, state.payments) };
      }).sort(function (a, b) { return b.t.currentDue - a.t.currentDue; });
      var totalDue = rows.reduce(function (a, r) { return a + r.t.currentDue; }, 0);
      html += '<div class="card"><h3>বকেয়া রিপোর্ট — সর্বমোট ' + bn(totalDue) + "</h3>" +
        (rows.length ? "<table><tr><th>গ্রাহক</th><th>মোট বিল</th><th>জমা</th><th>বকেয়া</th></tr>" +
          rows.map(function (r) {
            return "<tr><td>" + esc(r.c.name) + "</td><td>" + bn(r.t.totalBill) +
              "</td><td>" + bn(r.t.totalPaid) + '</td><td class="amount due">' + bn(r.t.currentDue) + "</td></tr>";
          }).join("") + "</table>" : '<div class="empty">কোনো গ্রাহক নেই — বকেয়া ৳০</div>') + "</div>";
    } else if (kind === "service") {
      html += '<div class="card"><h3>সেবাভিত্তিক রিপোর্ট</h3><table>' +
        "<tr><th>সেবা</th><th>কাজ</th><th>মোট বিল</th><th>জমা</th></tr>" +
        C.SERVICES.map(function (s) {
          var r = C.reportTotals(state.works, [], function (w) { return w.service === s.key; });
          return "<tr><td>" + esc(s.label) + "</td><td>" + r.workCount + "</td><td>" +
            bn(r.totalBill) + "</td><td>" + bn(r.totalPaid) + "</td></tr>";
        }).join("") + "</table></div>";
    } else if (kind === "season") {
      var seasons = C.SEASONS.concat(state.works.map(function (w) { return w.season; })
        .filter(function (s, i, a) { return s && a.indexOf(s) === i && C.SEASONS.indexOf(s) < 0; }));
      html += '<div class="card"><h3>সিজনভিত্তিক রিপোর্ট</h3><table>' +
        "<tr><th>সিজন</th><th>কাজ</th><th>মোট বিল</th><th>জমা</th></tr>" +
        seasons.concat([""]).map(function (sn) {
          var r = C.reportTotals(state.works, [], function (x) { return (x.season || "") === sn; });
          return "<tr><td>" + esc(C.seasonLabel(sn)) + "</td><td>" + r.workCount + "</td><td>" +
            bn(r.totalBill) + "</td><td>" + bn(r.totalPaid) + "</td></tr>";
        }).join("") + "</table></div>";
    } else if (kind === "employee") {
      var erows = C.employeeReport(state.works, state.payments, state.expenses);
      html += '<div class="card"><h3>কর্মচারীভিত্তিক রিপোর্ট</h3>' +
        (erows.length ? "<table><tr><th>কর্মচারী</th><th>কাজ</th><th>বিল</th><th>জমা</th><th>খরচ</th></tr>" +
          erows.map(function (r) { return "<tr><td>" + esc(r.email) + "</td><td>" + r.workCount +
            "</td><td>" + bn(r.totalBill) + "</td><td>" + bn(r.totalPaid) + "</td><td>" + bn(r.totalExpense) + "</td></tr>"; }).join("") +
          "</table>" : '<div class="empty">কোনো এন্ট্রি নেই</div>') +
        '<p class="sub">created_by অনুযায়ী — পুরনো এন্ট্রিতে নাম না থাকলে (জানা নেই) দেখাবে।</p></div>';
    } else {
      var isDaily = kind === "daily", isMonthly = kind === "monthly", isWeekly = kind === "weekly";
      var period = state.reportPeriod ||
        (isDaily || isWeekly ? today() : isMonthly ? today().slice(0, 7) : today().slice(0, 4));
      var weekStart = "", weekEnd = "";
      if (isWeekly) {
        var base = new Date(period + "T00:00:00"); var dow = (base.getDay() + 6) % 7;
        var mon = new Date(base); mon.setDate(base.getDate() - dow);
        var sun = new Date(mon); sun.setDate(mon.getDate() + 6);
        weekStart = mon.toISOString().slice(0, 10); weekEnd = sun.toISOString().slice(0, 10);
      }
      var r = C.reportTotals(state.works, state.payments, function (x) {
        var d = String(x.date || "");
        return isDaily ? d === period : isWeekly ? (d >= weekStart && d <= weekEnd)
          : isMonthly ? d.slice(0, 7) === period : d.slice(0, 4) === period;
      });
      html += '<div class="card"><div class="row"><label class="field" style="flex:1"><span>' +
        (isDaily ? "তারিখ" : isWeekly ? "সপ্তাহের যেকোনো তারিখ" : isMonthly ? "মাস" : "বছর") + '</span><input id="repPeriod" type="' +
        (isDaily || isWeekly ? "date" : isMonthly ? "month" : "number") + '" value="' + esc(period) + '"></label></div>' +
        '<div class="kpis">' + kpi("কাজের সংখ্যা", r.workCount) + kpi("মোট বিল", bn(r.totalBill)) +
        kpi("মোট জমা", bn(r.totalPaid)) + kpi("বাকি", bn(r.dueFromWorks)) + "</div>" +
        (r.workCount === 0 ? '<div class="empty">এই সময়ে কোনো কাজ নেই — সব হিসাব ৳০</div>' : "") +
        "</div>";
    }
    app.innerHTML = html;
    $("#excelBtn").onclick = downloadExcel;
    $("#reportPdf").onclick = function () {
      $("#printArea").innerHTML = '<div class="bill"><h2>' + esc(orgInfo().name) + " — রিপোর্ট</h2>" +
        "<p>তারিখ: " + esc(fmtDate(today())) + "</p>" + profitHtml() + "</div>";
      window.print();
    };
    app.querySelectorAll("[data-kind]").forEach(function (b) {
      b.onclick = function () { state.reportKind = b.getAttribute("data-kind"); state.reportPeriod = ""; viewReports(); };
    });
    var rp = $("#repPeriod");
    if (rp) rp.onchange = function () { state.reportPeriod = rp.value; viewReports(); };
  }

  /* ---------- Settings: ১২ section ---------- */
  function sInput(name, value, type, ph, dis) {
    return '<input name="' + name + '" type="' + (type || "text") + '"' +
      (type === "number" ? ' step="any" inputmode="decimal"' : "") + ' value="' +
      esc(value == null ? "" : value) + '" placeholder="' + esc(ph || "") + '"' + (dis || "") + ">";
  }
  function sCheck(name, label, checked, dis) {
    return '<label class="check-row"><input type="checkbox" name="' + name + '"' +
      (checked ? " checked" : "") + (dis || "") + "> " + esc(label) + "</label>";
  }
  function sSection(id, title, body, open) {
    return '<details class="card settings-sec" id="sec-' + id + '"' + (open ? " open" : "") +
      "><summary>" + esc(title) + "</summary><div class=\"sec-body\">" + body + "</div></details>";
  }
  function saveAppSettings(next, msg) {
    setAppSettings(next);
    return saveSettings().then(function () {
      logActivity("settings", msg || ""); toast("সংরক্ষণ হয়েছে"); render();
    }).catch(errToast);
  }
  function splitList(v) {
    return String(v || "").split(/[,،\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function activityHtml(limit) {
    var list = (state.activity || []).slice(0, limit || 30);
    if (!list.length) return '<div class="empty">কোনো activity নেই (migration চালানোর পর থেকে জমবে)</div>';
    return list.map(function (a) {
      return '<div class="list-item"><div class="grow"><div class="title">' + esc(a.action || "") +
        '</div><div class="sub">' + esc(a.email || "") + " • " +
        esc(String(a.created_at || "").replace("T", " ").slice(0, 16)) +
        (a.detail ? " • " + esc(a.detail) : "") + "</div></div></div>";
    }).join("");
  }
  function membersHtml() {
    if (!isAdmin()) return '<p class="sub">সদস্য ব্যবস্থাপনা Owner/Admin-এর জন্য।</p>';
    return (state.members.length ? state.members.map(function (m) {
      var role = C.normalizeRole(m.role) || m.role;
      return '<div class="list-item"><div class="grow"><div class="title">' +
        esc(m.name || m.email) + ' <span class="badge">' + esc(role) + "</span>" +
        (m.is_active === false ? ' <span class="badge red">নিষ্ক্রিয়</span>' : ' <span class="badge">সক্রিয়</span>') +
        '</div><div class="sub">' + esc(m.email) + "</div></div>" +
        '<button class="btn small secondary" data-editmember="' + esc(m.email) + '">সম্পাদনা</button></div>';
    }).join("") : '<div class="empty">এখনো কোনো সদস্য যোগ করা হয়নি।</div>') +
      '<button class="btn addMemberBtn" style="margin-top:10px">➕ নতুন ইউজার তৈরি</button>';
  }
  function viewSettings() {
    var A = appSettings(), info = contactInfo();
    var dis = canSettings() ? "" : " disabled";
    var html = "<h2>⚙️ " + (prefs().lang === "en" ? "Settings (সেটিংস)" : "সেটিংস (Settings)") + "</h2>";
    if (!ONLINE) {
      html += '<div class="card"><h3>ডেমো মোডে ভূমিকা দেখুন</h3>' +
        '<div class="tabs">' + ["Owner", "Admin", "Employee", "Reader"].map(function (r) {
          return '<button class="tab' + (state.demoRole === r ? " active" : "") +
            '" data-demorole="' + r + '">' + r + "</button>";
        }).join("") + "</div></div>";
    }
    /* ১ Organization */
    html += sSection("org", "১. প্রতিষ্ঠান সেটিংস (Organization Settings)",
      '<form id="orgForm"><div class="form-grid">' +
      field("প্রতিষ্ঠানের নাম", sInput("org_name", A.org.name, "text", "কৃষি সেবা", dis)) +
      field("প্রতিষ্ঠানের স্লোগান", sInput("org_slogan", A.org.slogan, "text", "", dis)) +
      field("মালিকের নাম", sInput("org_owner", A.org.owner, "text", "", dis)) +
      field("প্রতিষ্ঠানের ঠিকানা", sInput("org_address", A.org.address || info.address, "text", "", dis)) +
      field("মোবাইল নম্বর", sInput("org_mobile", A.org.mobile || (info.contacts[0] || {}).phone, "tel", "01xxxxxxxxx", dis)) +
      field("ই-মেইল", sInput("org_email", A.org.email, "email", "", dis)) +
      field("WhatsApp নম্বর", sInput("contact_whatsapp", info.whatsapp, "tel", "01xxxxxxxxx", dis)) +
      field("Facebook লিংক", sInput("contact_facebook", info.facebook, "url", "", dis)) +
      "</div>" +
      field("প্রতিষ্ঠানের লোগো (ঐচ্ছিক)", '<input type="file" id="orgLogo" accept="image/*"' + dis +
        '><div id="orgLogoPreview">' + (A.org.logo ? '<img class="cust-photo big" src="' + esc(A.org.logo) + '">' : "") + "</div>") +
      info.contacts.map(function (c, i) {
        return "<h4>যোগাযোগ " + (i + 1) + (i === 0 ? " (বুকিং কল এই নম্বরে)" : "") + '</h4><div class="form-grid">' +
          field("নাম", sInput("contact_name_" + i, c.name, "text", "", dis)) +
          field("মোবাইল", sInput("contact_phone_" + i, c.phone, "tel", "", dis)) +
          field("চিহ্ন (bKash/WhatsApp)", sInput("contact_note_" + i, c.note, "text", "", dis)) + "</div>";
      }).join("") +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : '<p class="sub">শুধু Owner/Admin এডিট করতে পারবেন।</p>') +
      "</form>", true);
    /* ২ User & Account */
    html += sSection("users", "২. ইউজার ও অ্যাকাউন্ট (User & Account)",
      '<div class="card"><h3>অ্যাডমিন প্রোফাইল</h3><p>' + esc(state.memberName || "—") +
      " • " + esc(state.email || "—") + ' <span class="badge">' + esc(state.role || "") + "</span></p>" +
      '<form id="profileForm"><div class="form-grid">' +
      field("আমার নাম", sInput("my_name", state.memberName)) +
      field("নতুন পাসওয়ার্ড (নিজের)", sInput("my_password", "", "password", "ফাঁকা রাখলে বদলাবে না")) +
      '</div><button class="btn secondary" type="submit">প্রোফাইল সেভ</button></form>' +
      '<p class="sub">অন্য ইউজারের পাসওয়ার্ড Owner/Admin সদস্য সম্পাদনা থেকে বসাতে পারবেন।</p></div>' +
      "<h3>ইউজার তালিকা</h3>" + membersHtml() +
      "<h3>লগইন হিস্টোরি / Activity</h3>" + (isAdmin() ? activityHtml(30) : '<p class="sub">Owner/Admin দেখতে পারবেন।</p>'));
    /* ৩ Service */
    html += sSection("services", "৩. সেবার সেটিংস (Service Settings)",
      '<form id="svcForm"><p class="sub">ডিফল্ট হার শুধু তখনই বসবে যখন গ্রাহকের নিজের হার ফাঁকা — গ্রাহকের হারই আগে। বন্ধ সেবা সাধারণ পেজ ও এন্ট্রিতে দেখাবে না।</p>' +
      C.SERVICES.map(function (sv) {
        var c = svcCfg(sv.key);
        return "<h4>" + sv.icon + " " + esc(sv.label) + '</h4><div class="form-grid">' +
          field("সেবার নাম", sInput("svc_name_" + sv.key, c.label, "text", "", dis)) +
          field("পরিমাপের একক", sInput("svc_unit_" + sv.key, c.unit, "text", "", dis)) +
          field("প্রতি এককের ডিফল্ট মূল্য (৳)", sInput("svc_rate_" + sv.key, c.default_rate || "", "number", "ফাঁকা রাখা যাবে", dis)) +
          "</div>" + sCheck("svc_on_" + sv.key, "সেবা চালু", c.enabled, dis);
      }).join("") +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : "") + "</form>");
    /* ৪ Financial */
    html += sSection("financial", "৪. আর্থিক সেটিংস (Financial Settings)",
      '<form id="finForm"><div class="form-grid">' +
      field("মুদ্রা চিহ্ন", sInput("currency", A.financial.currency, "text", "৳", dis)) +
      field("ডিফল্ট ডিসকাউন্ট (%)", sInput("discount_percent", A.financial.discount_percent, "number", "0", dis)) +
      field("ডিফল্ট ডিসকাউন্ট (টাকা)", sInput("discount_amount", A.financial.discount_amount, "number", "0", dis)) +
      field("অগ্রিম পেমেন্ট নোট", sInput("advance_note", A.financial.advance_note, "text", "", dis)) +
      field("বকেয়া হিসাব নোট", sInput("due_note", A.financial.due_note, "text", "", dis)) +
      field("পেমেন্ট পদ্ধতি (কমা দিয়ে)", sInput("payment_methods", (A.financial.payment_methods || []).join(", "), "text", "নগদ, bKash, Nagad", dis)) +
      field("আয় ক্যাটাগরি (কমা দিয়ে)", sInput("income_categories", (A.financial.income_categories || []).join(", "), "text", "", dis)) +
      field("ব্যয় ক্যাটাগরি (কমা দিয়ে)", sInput("expense_categories", (A.financial.expense_categories || []).join(", "), "text", "", dis)) +
      "</div><p class=\"sub\">বকেয়া = আগের বকেয়া + মোট বিল (ডিসকাউন্ট বাদে) − মোট জমা। অগ্রিম জমা উদ্বৃত্ত (সবুজ) হিসেবে দেখায়।</p>" +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : "") + "</form>");
    /* ৫ Memo */
    html += sSection("memo", "৫. মেমো ও রসিদ (Memo & Receipt)",
      '<form id="memoForm"><div class="form-grid">' +
      field("মেমো ডিজাইন", '<select name="template"' + dis + ">" +
        [["classic", "Classic (সবুজ)"], ["simple", "Simple (সাদা)"], ["bold", "Bold (বড় হরফ)"]].map(function (o) {
          return '<option value="' + o[0] + '"' + (A.memo.template === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select>") +
      field("মেমো নম্বর prefix", sInput("prefix", A.memo.prefix, "text", "KS-", dis)) +
      field("পরের মেমো serial", sInput("next_serial", A.memo.next_serial, "number", "1", dis)) +
      field("কপি লেবেল", '<select name="copy_label"' + dis + ">" +
        ["কাস্টমার কপি", "অফিস কপি", ""].map(function (o) {
          return '<option value="' + esc(o) + '"' + (A.memo.copy_label === o ? " selected" : "") + ">" + (o || "কোনোটাই নয়") + "</option>";
        }).join("") + "</select>") +
      field("প্রিন্ট নোট", sInput("print_note", A.memo.print_note, "text", "", dis)) +
      "</div>" +
      sCheck("show_logo", "মেমোতে প্রতিষ্ঠানের লোগো", A.memo.show_logo !== false, dis) +
      sCheck("show_signature", "স্বাক্ষরের স্থান", A.memo.show_signature !== false, dis) +
      '<p class="sub">পরের মেমো নং হবে: <b>' + esc(C.memoNumber(A.memo.prefix, A.memo.next_serial)) +
      "</b> — প্রতিটি নতুন কাজে auto serial বাড়বে। প্রিন্ট: বিল → PDF/Print → Save as PDF।</p>" +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : "") + "</form>");
    /* ৬ Reports */
    html += sSection("reports", "৬. রিপোর্ট সেটিংস (Report Settings)",
      '<div class="tabs">' + [["daily","দৈনিক"],["weekly","সাপ্তাহিক"],["monthly","মাসিক"],["yearly","বার্ষিক"],
        ["service","সেবাভিত্তিক আয়"],["due","বকেয়া"],["employee","কর্মচারীভিত্তিক"]].map(function (k) {
          return '<button class="tab" data-reportkind="' + k[0] + '">' + k[1] + " রিপোর্ট</button>";
        }).join("") + "</div>" +
      '<div class="row"><button class="btn secondary" id="setExcel">📥 Excel Export</button>' +
      '<button class="btn secondary" id="setReportPdf">📄 PDF Export</button></div>' +
      "<h4>🗓️ মৌসুমের মাস</h4>" + C.SEASONS.map(function (sn) {
        var r = seasonMonths()[sn];
        function monthSel(name, val) {
          return '<select name="' + name + '"' + dis + ">" + BN_MONTHS.map(function (mn, i) {
            return '<option value="' + (i + 1) + '"' + (val === i + 1 ? " selected" : "") + ">" + mn + "</option>";
          }).join("") + "</select>";
        }
        return '<form class="season-month-form"><div class="form-grid">' +
          field(sn + " শুরু", monthSel("season_from_" + sn, r[0])) +
          field(sn + " শেষ", monthSel("season_to_" + sn, r[1])) + "</div></form>";
      }).join("") +
      (canSettings() ? '<button class="btn" id="saveSeasons">মৌসুম সংরক্ষণ করুন</button>' : ""));
    /* ৭ Notifications */
    var dueList = state.customers.map(function (c) {
      return { c: c, due: C.customerTotals(c, state.works, state.payments).currentDue };
    }).filter(function (x) { return x.due > 0; }).sort(function (a, b) { return b.due - a.due; });
    var todayRep = C.reportTotals(state.works, state.payments, function (x) { return x.date === today(); });
    html += sSection("notify", "৭. নোটিফিকেশন (Notifications)",
      '<form id="notifyForm">' +
      sCheck("new_work", "নতুন কাজের নোটিফিকেশন", A.notifications.new_work, dis) +
      sCheck("payment", "পেমেন্ট নোটিফিকেশন", A.notifications.payment, dis) +
      sCheck("due_reminder", "বকেয়া রিমাইন্ডার", A.notifications.due_reminder, dis) +
      sCheck("daily_summary", "দৈনিক আয়ের সারাংশ", A.notifications.daily_summary, dis) +
      sCheck("backup", "ব্যাকআপ নোটিফিকেশন", A.notifications.backup, dis) +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : "") + "</form>" +
      '<button class="btn secondary" id="browserNotify">🔔 Browser notification চালু করুন</button>' +
      '<p class="sub">সীমা: server push নেই — app খোলা থাকলে browser notification আসবে, বাকিটা in-app তালিকায়।</p>' +
      (A.notifications.daily_summary ? '<div class="card"><h3>আজকের সারাংশ</h3><p>কাজ ' + todayRep.workCount +
        "টি • বিল " + bn(todayRep.totalBill) + " • জমা " + bn(todayRep.totalPaid) + "</p></div>" : "") +
      (A.notifications.due_reminder ? "<h3>বকেয়া রিমাইন্ডার</h3>" + (dueList.length ? dueList.slice(0, 20).map(function (x) {
        return '<div class="list-item due-row"><div class="grow"><div class="title">' + esc(x.c.name) +
          '</div><div class="sub">' + esc(x.c.phone || "") + '</div></div><div class="amount due">' + bn(x.due) + "</div>" +
          (x.c.phone ? '<a class="btn small" href="' + esc(telHref(x.c.phone)) + '">📞 কল</a>' : "") + "</div>";
      }).join("") : '<div class="empty">কারো বকেয়া নেই 🎉</div>') : "") +
      "<h3>সাম্প্রতিক activity</h3>" + (isAdmin() ? activityHtml(15) : '<p class="sub">Owner/Admin দেখতে পারবেন।</p>'));
    /* ৮ Backup */
    html += sSection("backup", "৮. ডাটা ও ব্যাকআপ (Data & Backup)",
      "<p>Cloud Backup: হিসাব Supabase database-এ থাকে (Auto Sync " +
      (navigator.onLine ? "চালু, internet আছে" : "offline — এন্ট্রি ফোনে জমা") +
      ", ⏳ " + state.pending + "টি সেভ বাকি)।</p>" +
      '<div class="row"><button class="btn" id="exportJson">⬇️ Manual Backup (JSON)</button>' +
      '<button class="btn secondary" id="importJsonBtn">⬆️ Data Restore (JSON)</button>' +
      '<input type="file" id="importJson" accept="application/json" hidden>' +
      '<button class="btn secondary" id="backupExcel">📥 Data Export (Excel)</button></div>' +
      '<form id="backupForm"><div class="form-grid">' +
      field("Auto Backup reminder (দিন পরপর)", sInput("auto_days", A.backup.auto_reminder_days, "number", "7", dis)) +
      "</div><p class=\"sub\">শেষ backup: " + esc(A.backup.last_backup_at || "কখনো নয়") +
      "। Device: " + esc(navigator.userAgent.slice(0, 80)) + "</p>" +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : "") + "</form>");
    /* ৯ General */
    var P = prefs();
    html += sSection("general", "৯. সাধারণ সেটিংস (General Settings)",
      '<form id="generalForm"><div class="form-grid">' +
      field("ভাষা (Language)", '<select name="lang"><option value="bn"' + (P.lang === "bn" ? " selected" : "") +
        '>বাংলা</option><option value="en"' + (P.lang === "en" ? " selected" : "") + ">English</option></select>") +
      field("তারিখের ফরম্যাট", '<select name="dateFormat">' +
        [["dmy", "দিন/মাস/বছর"], ["ymd", "বছর-মাস-দিন"], ["mdy", "মাস/দিন/বছর"]].map(function (o) {
          return '<option value="' + o[0] + '"' + (P.dateFormat === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select>") +
      field("ফন্ট সাইজ", '<select name="fontScale">' +
        [["small", "ছোট"], ["normal", "সাধারণ"], ["large", "বড়"]].map(function (o) {
          return '<option value="' + o[0] + '"' + (P.fontScale === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select>") +
      field("অ্যাপের থিম রং", '<input type="color" name="theme" value="' + esc(P.theme || "#14532d") + '">') +
      "</div>" + sCheck("dark", "Dark Mode (Light বন্ধ)", P.dark) +
      '<p class="sub">অ্যাপের সংস্করণ: ' + APP_VERSION + " • এই সেটিংস এই ফোনেই থাকে।</p>" +
      '<button class="btn" type="submit">সংরক্ষণ করুন</button></form>');
    /* ১০ Security */
    html += sSection("security", "১০. নিরাপত্তা (Security)",
      '<form id="pinForm"><div class="form-grid">' +
      field("PIN Lock (৪-৬ সংখ্যা)", sInput("pin", "", "password", P.pinHash ? "PIN চালু আছে — বদলাতে নতুন লিখুন" : "ফাঁকা রাখলে PIN নেই")) +
      "</div><div class=\"row\"><button class=\"btn secondary\" type=\"submit\">PIN সেভ</button>" +
      (P.pinHash ? '<button class="btn ghost" type="button" id="pinOff">PIN বন্ধ করুন</button>' : "") + "</div></form>" +
      '<p class="sub">Password Protection: login পাসওয়ার্ড Supabase Auth-এ থাকে, এখানে কখনো দেখা যায় না।</p>' +
      '<div class="row"><button class="btn secondary" id="bioBtn">👆 Biometric Lock (ফিঙ্গারপ্রিন্ট/Face)</button>' +
      '<button class="btn ghost" id="logoutAll">সব device থেকে লগআউট</button></div>' +
      '<p class="sub" id="bioNote">' + (window.PublicKeyCredential
        ? "এই device-এ WebAuthn আছে — PIN-এর বদলে ফিঙ্গারপ্রিন্টে unlock করা যাবে (শুধু এই ফোনে)।"
        : "এই browser-এ biometric (WebAuthn) নেই — PIN ব্যবহার করুন।") + "</p>" +
      "<h3>Session</h3><p>" + esc(state.email || "—") + " • " + esc(state.role || "") +
      " • এই device</p><h3>Activity Log</h3>" +
      (isAdmin() ? activityHtml(30) : '<p class="sub">Owner/Admin দেখতে পারবেন।</p>') +
      '<p class="sub">Data Recovery: ৮ নম্বর section থেকে JSON Restore করুন।</p>');
    /* ১১ Permissions */
    html += sSection("perms", "১১. অনুমতি ব্যবস্থাপনা (Role & Permission)",
      "<table><tr><th>অনুমতি</th><th>Owner</th><th>Admin</th><th>Employee</th></tr>" +
      [["সব সেটিংস", "✓", "✓", "—"], ["সদস্য পরিচালনা", "✓", "✓", "—"],
       ["হিসাব দেখা", "✓", "✓", "অনুমতি অনুযায়ী"], ["হিসাব সম্পাদনা/এন্ট্রি", "✓", "✓", "শুধু নির্ধারিত সেবা"],
       ["তথ্য মুছে ফেলা", "✓", "অনুমতি অনুযায়ী", "অনুমতি অনুযায়ী"],
       ["রিপোর্ট", "✓", "✓", "অনুমতি অনুযায়ী"]].map(function (r) {
        return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</table>" +
      "<h3>ইউজারভিত্তিক অনুমতি</h3>" + membersHtml() +
      '<p class="sub">সেবাভিত্তিক অনুমতি, হিসাব দেখা/সম্পাদনা/মুছে ফেলা — সদস্য সম্পাদনায় বসানো যায়।</p>');
    /* ১২ About */
    html += sSection("about", "১২. অ্যাপ সম্পর্কিত (About App)",
      "<p><b>" + esc(A.org.name) + "</b> • সংস্করণ " + APP_VERSION + "</p>" +
      '<form id="aboutForm"><div class="form-grid">' +
      field("ডেভেলপারের তথ্য", sInput("developer", A.about.developer, "text", "", dis)) +
      field("Contact Support", sInput("support", A.about.support || (info.contacts[0] || {}).phone, "text", "", dis)) +
      "</div>" +
      field("Privacy Policy", '<textarea name="privacy" rows="3"' + dis + ">" + esc(A.about.privacy || "") + "</textarea>") +
      field("Terms & Conditions", '<textarea name="terms" rows="3"' + dis + ">" + esc(A.about.terms || "") + "</textarea>") +
      (canSettings() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>' : "") + "</form>" +
      '<div class="row"><button class="btn secondary" id="privacyBtn">Privacy Policy পড়ুন</button>' +
      '<button class="btn secondary" id="termsBtn">Terms পড়ুন</button></div>');
    app.innerHTML = html;
    bindSettings(A);
  }
  function bindSettings(A) {
    app.querySelectorAll("[data-demorole]").forEach(function (b) {
      b.onclick = function () { state.demoRole = b.getAttribute("data-demorole"); refresh(); };
    });
    var orgLogoData = A.org.logo || "";
    var logoInput = $("#orgLogo");
    if (logoInput) logoInput.onchange = function () {
      var file = logoInput.files && logoInput.files[0]; if (!file) return;
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 320, scale = Math.min(1, max / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        orgLogoData = canvas.toDataURL("image/jpeg", 0.8);
        $("#orgLogoPreview").innerHTML = '<img class="cust-photo big" src="' + orgLogoData + '">';
        URL.revokeObjectURL(url);
      };
      img.src = url;
    };
    $("#orgForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings();
      next.org = { name: clean(d.org_name) || "কৃষি সেবা", slogan: clean(d.org_slogan),
        owner: clean(d.org_owner), address: clean(d.org_address), mobile: clean(d.org_mobile),
        email: clean(d.org_email), logo: orgLogoData };
      var contacts = [0, 1, 2, 3].map(function (i) {
        return { name: clean(d["contact_name_" + i]), phone: clean(d["contact_phone_" + i]),
                 note: clean(d["contact_note_" + i]) };
      });
      state.settings.contact = { whatsapp: clean(d.contact_whatsapp),
        facebook: clean(d.contact_facebook), address: clean(d.org_address), contacts: contacts };
      state.settings.address = clean(d.org_address);
      state.settings.phone = contacts[0].phone;
      saveAppSettings(next, "organization");
    };
    $("#profileForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target);
      var jobs = [];
      if (ONLINE && clean(d.my_name) && isAdmin())
        jobs.push(rpc("upsert_member", { p_email: state.email, p_name: clean(d.my_name),
          p_role: state.role, p_permissions: state.permissions || {} }).catch(function () {
          return rpc("upsert_member", { p_email: state.email, p_name: clean(d.my_name),
            p_role: state.role === "Owner" ? "Admin" : state.role === "Admin" ? "Editor" : "Reader" });
        }));
      if (ONLINE && d.my_password)
        jobs.push(api("/auth/v1/user", { method: "PUT", body: { password: d.my_password } }));
      state.memberName = clean(d.my_name) || state.memberName;
      Promise.all(jobs).then(function () { toast("প্রোফাইল সেভ হয়েছে"); logActivity("profile", ""); refresh(); })
        .catch(errToast);
    };
    function bindMembers() {
      app.querySelectorAll(".addMemberBtn").forEach(function (add) {
        add.onclick = function () { memberModal(null); };
      });
      app.querySelectorAll("[data-editmember]").forEach(function (b) {
        b.onclick = function () {
          var m = state.members.filter(function (x) { return x.email === b.getAttribute("data-editmember"); })[0];
          memberModal(m);
        };
      });
    }
    bindMembers();
    $("#svcForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings(); next.services = {};
      C.SERVICES.forEach(function (sv) {
        next.services[sv.key] = { name: clean(d["svc_name_" + sv.key]), unit: clean(d["svc_unit_" + sv.key]),
          default_rate: C.num(d["svc_rate_" + sv.key]), enabled: !!d["svc_on_" + sv.key] };
      });
      saveAppSettings(next, "services");
    };
    $("#finForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings();
      next.financial = { currency: clean(d.currency) || "৳",
        discount_percent: C.num(d.discount_percent), discount_amount: C.num(d.discount_amount),
        advance_note: clean(d.advance_note), due_note: clean(d.due_note),
        payment_methods: splitList(d.payment_methods), income_categories: splitList(d.income_categories),
        expense_categories: splitList(d.expense_categories) };
      saveAppSettings(next, "financial");
    };
    $("#memoForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings();
      next.memo = { template: d.template, prefix: clean(d.prefix) || "KS-",
        next_serial: Math.max(1, Math.floor(C.num(d.next_serial)) || 1),
        copy_label: d.copy_label, print_note: clean(d.print_note),
        show_logo: !!d.show_logo, show_signature: !!d.show_signature };
      saveAppSettings(next, "memo");
    };
    app.querySelectorAll("[data-reportkind]").forEach(function (b) {
      b.onclick = function () {
        if (!canReports()) { toast("রিপোর্ট দেখার অনুমতি নেই"); return; }
        state.reportKind = b.getAttribute("data-reportkind"); state.tab = "reports"; render();
      };
    });
    $("#setExcel").onclick = downloadExcel;
    $("#setReportPdf").onclick = function () {
      $("#printArea").innerHTML = '<div class="bill"><h2>' + esc(orgInfo().name) +
        " — রিপোর্ট</h2>" + profitHtml() + contactBlockHtml() + signatureHtml() + "</div>";
      window.print();
    };
    var ss = $("#saveSeasons");
    if (ss) ss.onclick = function () {
      state.settings.season_months = {};
      C.SEASONS.forEach(function (sn) {
        var f = document.querySelector('[name="season_from_' + sn + '"]');
        var t2 = document.querySelector('[name="season_to_' + sn + '"]');
        state.settings.season_months[sn] = [parseInt(f && f.value, 10) || 1, parseInt(t2 && t2.value, 10) || 12];
      });
      saveSettings().then(function () { toast("সংরক্ষণ হয়েছে"); render(); }).catch(errToast);
    };
    $("#notifyForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings();
      next.notifications = { new_work: !!d.new_work, payment: !!d.payment,
        due_reminder: !!d.due_reminder, daily_summary: !!d.daily_summary, backup: !!d.backup };
      saveAppSettings(next, "notifications");
    };
    $("#browserNotify").onclick = function () {
      if (!("Notification" in window)) { toast("এই browser-এ notification নেই"); return; }
      Notification.requestPermission().then(function (p) {
        toast(p === "granted" ? "Browser notification চালু হয়েছে" : "অনুমতি পাওয়া যায়নি");
        if (p === "granted") notifyBrowser(orgInfo().name, "Notification চালু হয়েছে");
      });
    };
    $("#exportJson").onclick = function () {
      var data = { app: "krishi-seba", version: APP_VERSION, exported_at: new Date().toISOString(),
        customers: state.customers, works: state.works, payments: state.payments,
        expenses: state.expenses, settings: state.settings };
      var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "krishi-seba-backup-" + today() + ".json";
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      if (canSettings()) {
        var next = appSettings(); next.backup.last_backup_at = today();
        setAppSettings(next); saveSettings().catch(function () {});
      }
      logActivity("backup_export", "");
      toast("Backup download হচ্ছে");
    };
    $("#importJsonBtn").onclick = function () { $("#importJson").click(); };
    $("#importJson").onchange = function () {
      var file = this.files && this.files[0]; if (!file) return;
      if (!canSettings()) { toast("Restore করার অনুমতি নেই"); return; }
      file.text().then(function (txt) {
        var data = JSON.parse(txt);
        if (!confirm("Backup থেকে restore করলে একই id-র তথ্য বদলে যাবে। নিশ্চিত?")) return;
        var chain = Promise.resolve();
        [["customers", data.customers], ["works", data.works],
         ["payments", data.payments], ["expenses", data.expenses]].forEach(function (pair) {
          (pair[1] || []).forEach(function (row) {
            chain = chain.then(function () { return saveRow(pair[0], row).catch(function () {}); });
          });
        });
        return chain.then(function () {
          if (data.settings) { state.settings = data.settings; return saveSettings().catch(function () {}); }
        }).then(function () { logActivity("backup_restore", ""); toast("Restore শেষ"); refresh(); });
      }).catch(errToast);
    };
    $("#backupExcel").onclick = downloadExcel;
    $("#backupForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings();
      next.backup.auto_reminder_days = Math.max(0, Math.floor(C.num(d.auto_days)));
      saveAppSettings(next, "backup");
    };
    $("#generalForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target);
      savePrefs({ lang: d.lang, dateFormat: d.dateFormat, fontScale: d.fontScale,
        theme: d.theme, dark: !!d.dark });
      toast("সংরক্ষণ হয়েছে"); render();
    };
    $("#pinForm").onsubmit = function (e) {
      e.preventDefault();
      var pin = clean(formData(e.target).pin);
      if (!pin) { toast("PIN লিখুন অথবা বন্ধ করুন"); return; }
      hashPin(pin).then(function (h) {
        savePrefs({ pinHash: h });
        try { sessionStorage.setItem("krishi-pin-ok", "1"); } catch (err) {}
        toast("PIN চালু হয়েছে"); render();
      });
    };
    var pinOff = $("#pinOff");
    if (pinOff) pinOff.onclick = function () { savePrefs({ pinHash: "", webauthnId: "" }); toast("PIN বন্ধ হয়েছে"); render(); };
    $("#bioBtn").onclick = setupBiometric;
    $("#logoutAll").onclick = function () {
      if (!ONLINE) { logout(); return; }
      api("/auth/v1/logout?scope=global", { method: "POST" }).catch(function () {})
        .then(function () { logout(); });
    };
    $("#aboutForm").onsubmit = function (e) {
      e.preventDefault(); if (!canSettings()) return;
      var d = formData(e.target), next = appSettings();
      next.about = { developer: clean(d.developer), support: clean(d.support),
        privacy: clean(d.privacy), terms: clean(d.terms) };
      saveAppSettings(next, "about");
    };
    $("#privacyBtn").onclick = function () {
      modal("<h2>Privacy Policy</h2><p>" + esc(appSettings().about.privacy ||
        "গ্রাহকের হিসাব শুধু Owner/Admin/অনুমোদিত কর্মচারী ও গ্রাহক নিজের কোডে দেখতে পারেন। সাধারণ পেজে কোনো হিসাব দেখা যায় না।") +
        '</p><div class="row"><button class="btn" id="closeM">বন্ধ করুন</button></div>');
      $("#closeM").onclick = closeModal;
    };
    $("#termsBtn").onclick = function () {
      modal("<h2>Terms & Conditions</h2><p>" + esc(appSettings().about.terms ||
        "সেবার হার গ্রাহক অনুযায়ী আলাদা হতে পারে। বিল ও বকেয়া মেমো অনুযায়ী প্রযোজ্য।") +
        '</p><div class="row"><button class="btn" id="closeM">বন্ধ করুন</button></div>');
      $("#closeM").onclick = closeModal;
    };
  }
  function hashPin(pin) {
    if (window.crypto && crypto.subtle) {
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode("krishi:" + pin))
        .then(function (buf) {
          return Array.from(new Uint8Array(buf)).map(function (b) {
            return b.toString(16).padStart(2, "0"); }).join("");
        });
    }
    return Promise.resolve("plain:" + pin.split("").reverse().join(""));
  }
  function setupBiometric() {
    if (!window.PublicKeyCredential || !navigator.credentials) {
      toast("এই browser-এ biometric নেই — PIN ব্যবহার করুন"); return;
    }
    var challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
    navigator.credentials.create({ publicKey: {
      challenge: challenge,
      rp: { name: orgInfo().name },
      user: { id: new TextEncoder().encode(state.email || "krishi-user"),
        name: state.email || "krishi-user", displayName: state.memberName || "কৃষি সেবা" },
      pubKeyCredParams: [{ type: "publicKey", alg: -7 }, { type: "publicKey", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
      timeout: 60000,
    } }).then(function (cred) {
      var id = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(cred.rawId))));
      savePrefs({ webauthnId: id });
      toast("Biometric চালু হয়েছে — PIN lock-এ ফিঙ্গারপ্রিন্ট চলবে");
      render();
    }).catch(function () { toast("Biometric চালু করা যায়নি — PIN ব্যবহার করুন"); });
  }
  function pinGate() {
    var P = prefs();
    if (!P.pinHash || !state.role) return false;
    try { if (sessionStorage.getItem("krishi-pin-ok")) return false; } catch (e) {}
    app.innerHTML = '<div class="card" style="text-align:center"><div style="font-size:48px">🔒</div>' +
      "<h2>PIN দিয়ে খুলুন</h2>" +
      '<form id="pinUnlock"><input type="password" inputmode="numeric" id="pinInput" ' +
      'class="search big-search" placeholder="PIN" autocomplete="off">' +
      '<button class="btn big" type="submit">খুলুন</button></form>' +
      (P.webauthnId && window.PublicKeyCredential
        ? '<button class="btn big secondary" id="bioUnlock" style="margin-top:10px">👆 ফিঙ্গারপ্রিন্ট দিয়ে খুলুন</button>' : "") +
      "</div>";
    $("#pinUnlock").onsubmit = function (e) {
      e.preventDefault();
      hashPin(clean($("#pinInput").value)).then(function (h) {
        if (h === P.pinHash) {
          try { sessionStorage.setItem("krishi-pin-ok", "1"); } catch (err) {}
          render();
        } else toast("PIN ভুল হয়েছে");
      });
    };
    var bu = $("#bioUnlock");
    if (bu) bu.onclick = function () {
      var challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
      var raw = Uint8Array.from(atob(P.webauthnId), function (c) { return c.charCodeAt(0); });
      navigator.credentials.get({ publicKey: { challenge: challenge,
        allowCredentials: [{ type: "publicKey", id: raw }], userVerification: "required", timeout: 60000 } })
        .then(function () {
          try { sessionStorage.setItem("krishi-pin-ok", "1"); } catch (err) {}
          render();
        }).catch(function () { toast("Biometric মেলেনি — PIN দিন"); });
    };
    return true;
  }


  /* ---------- Forms (কোনোটাই mandatory নয়) ---------- */
  function customerModal(c) {
    c = c || {};
    modal("<h2>" + (c.id ? "গ্রাহক সম্পাদনা" : "নতুন গ্রাহক") + "</h2>" +
      '<p class="sub">সব তথ্যই ঐচ্ছিক — ফাঁকা রেখেও সেভ করা যাবে।</p>' +
      '<form id="custForm"><div class="form-grid">' +
      field("নাম", input("name", c.name, "text", "ফাঁকা রাখলে নামহীন গ্রাহক")) +
      field("মোবাইল", input("phone", c.phone, "tel", "01xxxxxxxxx")) +
      field("ঠিকানা / গ্রাম", input("address", c.address)) +
      field("আগের বকেয়া (৳)", input("opening_due", c.opening_due, "number", "0")) +
      "</div>" +
      field("গ্রাহকের ছবি (ঐচ্ছিক)", '<input type="file" id="custPhoto" accept="image/*">' +
        '<div id="photoPreview">' + photoHtml(c, "cust-photo big") + "</div>") +
      "<h3>🌾 জমির তথ্য (ঐচ্ছিক)</h3><div class=\"form-grid\">" +
      field("মোট জমি (গণ্ডা)", input("land_gonda", (c.land_info || {}).total_gonda, "number", "0")) +
      field("জমির অবস্থান / মৌজা", input("land_location", (c.land_info || {}).location)) +
      field("ফসল", input("land_crop", (c.land_info || {}).crop, "text", "যেমন: আমন ধান")) +
      "</div><h3>এই গ্রাহকের আলাদা হার (ঐচ্ছিক)</h3><div class=\"form-grid\">" +
      C.SERVICES.map(function (sv) {
        return field(sv.label + " হার (" + sv.unit + ")", input("crate_" + sv.key, (c.rates || {})[sv.key] || "", "number", "ফাঁকা রাখা যাবে"));
      }).join("") +
      "</div>" + field("নোট", '<textarea name="note" rows="2">' + esc(c.note || "") + "</textarea>") +
      '<div class="row"><button class="btn" type="submit">সেভ করুন</button>' +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    var photoData = c.photo || "";
    var photoInput = $("#custPhoto");
    if (photoInput) photoInput.onchange = function () {
      var file = photoInput.files && photoInput.files[0];
      if (!file) return;
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 320, scale = Math.min(1, max / Math.max(img.width, img.height));
        var canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        photoData = canvas.toDataURL("image/jpeg", 0.72);
        $("#photoPreview").innerHTML = photoHtml({ photo: photoData }, "cust-photo big");
        URL.revokeObjectURL(url);
      };
      img.src = url;
    };
    $("#custForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target);
      d.photo = photoData;
      d.land_info = { total_gonda: d.land_gonda, location: d.land_location, crop: d.land_crop };
      d.rates = {};
      C.SERVICES.forEach(function (sv) { var v = C.num(d["crate_" + sv.key]); if (v > 0) d.rates[sv.key] = v; });
      var row = C.normalizeCustomer(d);
      if (c.id) { row.id = c.id; if (c.code) row.code = c.code; }
      else row.code = genCode();
      saveRow("customers", row).then(function () {
        closeModal(); toast("গ্রাহক সেভ হয়েছে"); refresh();
      }).catch(errToast);
    };
  }

  function paymentModal(customerId) {
    modal("<h2>💰 জমা নিন</h2>" +
      '<p class="sub">' + esc(customerName(customerId)) + " — সব তথ্যই ঐচ্ছিক।</p>" +
      '<form id="payForm"><div class="form-grid">' +
      field("জমার পরিমাণ (৳)", input("amount", "", "number", "0")) +
      field("তারিখ", input("date", today(), "date")) +
      field("পেমেন্ট পদ্ধতি", '<select name="payment_method"><option value="">—</option>' +
        (appSettings().financial.payment_methods || []).map(function (m) {
          return "<option>" + esc(m) + "</option>"; }).join("") + "</select>") +
      "</div>" + field("নোট", input("note", "", "text", "যেমন: বিকাশে দিয়েছেন")) +
      '<div class="row"><button class="btn" type="submit">জমা সেভ করুন</button>' +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    $("#payForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target); d.customer_id = customerId;
      saveRow("payments", C.normalizePayment(d, today())).then(function () {
        closeModal(); toast("জমা সেভ হয়েছে"); refresh();
      }).catch(errToast);
    };
  }

  function workModal(w, presetCustomerId, presetService) {
    var isNew = !w;
    w = w || { service: presetService || "tractor", plots: [{ gonda: "", chash: "" }], date: today(),
               customer_id: presetCustomerId || "" };
    var custOptions = '<option value="">— গ্রাহক ছাড়া / পরে ঠিক করব —</option>' +
      state.customers.map(function (c) {
        return '<option value="' + esc(c.id) + '"' +
          (c.id === w.customer_id ? " selected" : "") + ">" + esc(c.name) + "</option>";
      }).join("");
    var svcOptions = enabledServices().filter(function (s) {
      return state.role !== "Employee" || allowedService(s.key) || s.key === w.service;
    }).map(function (s) {
      return '<option value="' + s.key + '"' + (s.key === w.service ? " selected" : "") +
        ">" + s.icon + " " + esc(s.label) + " (" + esc(s.unit) + ")</option>";
    }).join("");
    var seasonOptions = '<option value="">— সিজন ছাড়া —</option>' + C.SEASONS.map(function (s) {
      return '<option' + (s === w.season ? " selected" : "") + ">" + esc(s) + "</option>";
    }).join("");
    modal("<h2>" + (isNew ? "নতুন কাজ" : "কাজ সম্পাদনা") + "</h2>" +
      '<p class="sub">সব তথ্যই ঐচ্ছিক — ফাঁকা রেখেও সেভ করা যাবে, হিসাব নিজে নিজে হবে।</p>' +
      '<form id="workForm"><div class="form-grid">' +
      field("গ্রাহক", '<select name="customer_id">' + custOptions + "</select>") +
      field("সেবা", '<select name="service" id="svcSelect">' + svcOptions + "</select>") +
      field("তারিখ", input("date", w.date || today(), "date")) +
      field("সিজন", '<select name="season">' + seasonOptions + "</select>") +
      "</div>" +
      '<div id="tractorBox"><h3>🚜 জমির তালিকা</h3><div id="plotRows"></div>' +
      '<button class="btn small secondary" type="button" id="addPlot">➕ আরেকটি জমি যোগ করুন</button>' +
      '<div class="auto-box" id="tractorAuto"></div></div>' +
      '<div id="qtyBox"><div class="form-grid">' +
      field("পরিমাণ", input("qty", w.qty, "number", "0")) +
      field("একক", input("unit", w.unit || "", "text", "গণ্ডা / ঘণ্টা / কেজি")) +
      field("কাস্টম সেবার নাম (অন্যান্য হলে)", input("custom_name", w.custom_name)) +
      "</div></div>" +
      '<div class="form-grid">' +
      field("হার / দাম (৳)", input("rate", w.rate, "number", "গ্রাহকের হার বসবে, বদলানো যাবে")) +
      field("জমা দেওয়া হয়েছে (৳)", input("paid", w.paid, "number", "0")) +
      field("ডিসকাউন্ট (%)", input("discount_percent", w.discount_percent != null ? w.discount_percent : (isNew ? appSettings().financial.discount_percent : ""), "number", "0")) +
      field("ডিসকাউন্ট (টাকা)", input("discount_amount", w.discount_amount != null ? w.discount_amount : (isNew ? appSettings().financial.discount_amount : ""), "number", "0")) +
      field("পেমেন্ট পদ্ধতি", '<select name="payment_method"><option value="">—</option>' +
        (appSettings().financial.payment_methods || []).map(function (m) {
          return '<option' + (m === w.payment_method ? " selected" : "") + ">" + esc(m) + "</option>"; }).join("") + "</select>") +
      "</div>" +
      '<div class="auto-box" id="billAuto"></div>' +
      field("নোট", '<textarea name="note" rows="2" placeholder="যেমন: জমি কাদাযুক্ত ছিল / ডিজেল কৃষকের / বাকি টাকা ঈদের পরে দেবে">' +
        esc(w.note || "") + "</textarea>") +
      '<div class="row"><button class="btn" type="submit">কাজ সেভ করুন</button>' +
      (!isNew && canDelete() ? '<button class="btn red" type="button" id="delWork">মুছে ফেলুন</button>' : "") +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');

    var plots = (w.plots && w.plots.length ? w.plots : [{ gonda: "", chash: "" }])
      .map(function (p) { return { gonda: p.gonda, chash: p.chash }; });
    function drawPlots() {
      $("#plotRows").innerHTML = plots.map(function (p, i) {
        return '<div class="plot-row">' +
          field("জমি " + (i + 1) + " — গণ্ডা", '<input type="number" step="any" inputmode="decimal" data-plot-g="' + i + '" value="' + esc(p.gonda) + '" placeholder="0">') +
          field("চাষের সংখ্যা", '<input type="number" step="any" inputmode="decimal" data-plot-c="' + i + '" value="' + esc(p.chash) + '" placeholder="0">') +
          '<button class="btn small ghost" type="button" data-delplot="' + i + '">✕</button></div>';
      }).join("");
      document.querySelectorAll("[data-plot-g]").forEach(function (el) {
        el.oninput = function () { plots[+el.getAttribute("data-plot-g")].gonda = el.value; autoCalc(); };
      });
      document.querySelectorAll("[data-plot-c]").forEach(function (el) {
        el.oninput = function () { plots[+el.getAttribute("data-plot-c")].chash = el.value; autoCalc(); };
      });
      document.querySelectorAll("[data-delplot]").forEach(function (el) {
        el.onclick = function () {
          plots.splice(+el.getAttribute("data-delplot"), 1);
          if (!plots.length) plots = [{ gonda: "", chash: "" }];
          drawPlots(); autoCalc();
        };
      });
    }
    function currentWork() {
      var d = formData($("#workForm"));
      d.plots = plots;
      if (!d.rate) {
        var cust = state.customers.filter(function (x) { return x.id === d.customer_id; })[0];
        if (cust && cust.rates && cust.rates[d.service]) d.rate = cust.rates[d.service];
        else if (svcCfg(d.service).default_rate) d.rate = svcCfg(d.service).default_rate;
      }
      if (!d.unit) d.unit = svcCfg(d.service).unit;
      return C.normalizeWork(d, today());
    }
    function autoCalc() {
      var svc = $("#svcSelect").value;
      $("#tractorBox").style.display = svc === "tractor" ? "" : "none";
      $("#qtyBox").style.display = svc === "tractor" ? "none" : "";
      var t = C.tractorTotals(plots);
      $("#tractorAuto").textContent =
        "মোট মূল জমি: " + t.mainLand + " গণ্ডা • মোট চাষ: " + t.totalChash;
      $("#billAuto").textContent = "মোট বিল (অটো): " + bn(C.workBill(currentWork()));
    }
    drawPlots(); autoCalc();
    $("#addPlot").onclick = function () { plots.push({ gonda: "", chash: "" }); drawPlots(); autoCalc(); };
    $("#svcSelect").onchange = autoCalc;
    $("#workForm").addEventListener("input", autoCalc);
    $("#cancelM").onclick = closeModal;
    if (!isNew && canDelete() && $("#delWork")) $("#delWork").onclick = function () {
      if (!confirm("এই কাজটি মুছে যাবে। নিশ্চিত?")) return;
      deleteRow("works", w.id).then(function () { closeModal(); toast("মুছে ফেলা হয়েছে"); refresh(); })
        .catch(errToast);
    };
    $("#workForm").onsubmit = function (e) {
      e.preventDefault();
      var row = currentWork();
      if (!isNew) { row.id = w.id; row.memo_no = w.memo_no || row.memo_no; row.created_by = w.created_by || row.created_by; }
      else {
        var memoCfg = appSettings().memo;
        row.memo_no = C.memoNumber(memoCfg.prefix, memoCfg.next_serial);
      }
      saveRow("works", row).then(function () {
        if (isNew && canSettings()) {
          var next = appSettings(); next.memo.next_serial = C.num(next.memo.next_serial) + 1;
          setAppSettings(next); saveSettings().catch(function () {});
        }
        closeModal(); toast("কাজ সেভ হয়েছে — বিল " + bn(row.bill)); refresh();
      }).catch(errToast);
    };
  }

  function memberModal(m) {
    m = m || {};
    modal("<h2>" + (m.email ? "সদস্য সম্পাদনা" : "নতুন সদস্য") + "</h2>" +
      '<p class="sub">নাম ও পাসওয়ার্ড ঐচ্ছিক। ইমেইল ছাড়া সদস্য যোগ করা যায় না, কারণ লগইন ইমেইল দিয়েই হয়।</p>' +
      '<form id="memberForm"><div class="form-grid">' +
      field("ইমেইল", input("email", m.email, "email", "name@example.com")) +
      field("নাম", input("name", m.name)) +
      field("ভূমিকা", '<select name="role" id="memberRole">' +
        ["Employee", "Admin", "Owner"].map(function (r) {
          return '<option' + (r === (C.normalizeRole(m.role) || "Employee") ? " selected" : "") + ">" + r + "</option>";
        }).join("") + "</select>") +
      field("পাসওয়ার্ড (Owner/Admin বসাবেন)", input("password", "", "text", "ফাঁকা রাখলে বদলাবে না")) +
      "</div>" +
      (function () {
        var mp = C.permissionsFor(m.role || "Employee", m.permissions);
        return "<h3>অনুমতি (Employee-র জন্য)</h3>" +
          C.SERVICES.map(function (sv) {
            return sCheck("perm_svc_" + sv.key, sv.icon + " " + svcCfg(sv.key).label + " সেবা",
              mp.services.indexOf(sv.key) >= 0);
          }).join("") +
          sCheck("perm_view", "হিসাব দেখার অনুমতি", mp.can_view_accounts) +
          sCheck("perm_edit", "হিসাব সম্পাদনা/এন্ট্রি", mp.can_edit) +
          sCheck("perm_delete", "তথ্য মুছে ফেলার অনুমতি", mp.can_delete) +
          sCheck("perm_reports", "রিপোর্ট দেখা", mp.can_reports) +
          sCheck("perm_settings", "সেটিংস বদলানো", mp.can_settings);
      })() +
      '<div class="row"><button class="btn" type="submit">সেভ করুন</button>' +
      (m.email ? '<button class="btn secondary" type="button" id="toggleMember">' +
        (m.is_active === false ? "চালু করুন" : "বন্ধ করুন") + "</button>" +
        '<button class="btn red" type="button" id="delMember">মুছে ফেলুন</button>' : "") +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    $("#memberForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target);
      saveMember(d).then(function () { closeModal(); toast("সদস্য সেভ হয়েছে"); refresh(); })
        .catch(errToast);
    };
    if (m.email) {
      $("#toggleMember").onclick = function () {
        memberActive(m.email, m.is_active === false).then(function () {
          closeModal(); refresh();
        }).catch(errToast);
      };
      $("#delMember").onclick = function () {
        if (!confirm("এই সদস্য মুছে যাবেন। নিশ্চিত?")) return;
        memberDelete(m.email).then(function () { closeModal(); refresh(); }).catch(errToast);
      };
    }
  }
  function saveMember(d) {
    var email = String(d.email || "").trim().toLowerCase();
    if (!email) return Promise.reject(new Error("সদস্যের ইমেইল লাগবে (লগইনের জন্য)"));
    var role = C.normalizeRole(d.role) || "Employee";
    var permissions = {
      services: C.SERVICES.filter(function (sv) { return d["perm_svc_" + sv.key]; })
        .map(function (sv) { return sv.key; }),
      can_view_accounts: !!d.perm_view, can_edit: d.perm_edit !== undefined ? !!d.perm_edit : true,
      can_delete: !!d.perm_delete, can_reports: !!d.perm_reports, can_settings: !!d.perm_settings,
      can_members: role !== "Employee",
    };
    if (!ONLINE) {
      var i = state.members.findIndex(function (x) { return x.email === email; });
      var row = { email: email, name: d.name || "", role: role, is_active: true, permissions: permissions };
      if (i >= 0) state.members[i] = Object.assign({}, state.members[i], row);
      else state.members.push(row);
      demoSave(); return Promise.resolve();
    }
    return rpc("upsert_member", { p_email: email, p_name: d.name || "", p_role: role,
        p_permissions: permissions })
      .catch(function (e) {
        // migration-এর আগে: পুরনো role নামে পাঠাও (Employee তখন Reader)
        if (!/upsert_member|p_permissions|bad_role|function/i.test(String(e.message || e))) throw e;
        var legacy = role === "Owner" ? "Admin" : role === "Admin" ? "Editor" : "Reader";
        return rpc("upsert_member", { p_email: email, p_name: d.name || "", p_role: legacy });
      })
      .then(function () {
        logActivity("member_save", email + " " + role);
        if (!d.password) return null;
        /* Admin-এর বসানো পাসওয়ার্ড Edge Function দিয়ে Auth-এ যায়;
           service_role key কখনো browser-এ আসে না। */
        return api("/functions/v1/admin-create-user", {
          method: "POST", body: { email: email, password: d.password },
        });
      });
  }
  function memberActive(email, active) {
    if (!ONLINE) {
      state.members.forEach(function (m) { if (m.email === email) m.is_active = active; });
      demoSave(); return Promise.resolve();
    }
    return rpc("set_member_active", { p_email: email, p_active: active });
  }
  function memberDelete(email) {
    if (!ONLINE) {
      state.members = state.members.filter(function (m) { return m.email !== email; });
      demoSave(); return Promise.resolve();
    }
    return rpc("delete_member", { p_email: email });
  }

  /* ---------- বিল ---------- */
  function billHtml(customer, works, totals) {
    var t = totals || C.customerTotals(customer, works, []);
    var rows = works.map(function (w) {
      var detail = w.service === "tractor"
        ? (w.plots || []).map(function (p, i) {
            return "জমি " + (i + 1) + ": " + C.num(p.gonda) + " গণ্ডা × " + C.num(p.chash) + " চাষ";
          }).join("<br>") + "<br>" + esc(C.workQtyLabel(w))
        : esc(C.workQtyLabel(w));
      return "<tr><td>" + esc(w.date) + "</td><td><b>" + esc(C.serviceLabel(w)) + "</b><br>" +
        detail + (w.note ? "<br>নোট: " + esc(w.note) : "") + "</td><td>" + bn(w.rate) +
        "</td><td>" + bn(C.workBill(w)) + "</td></tr>";
    }).join("");
    var memoCfg2 = appSettings().memo, org2 = orgInfo();
    var gross = works.reduce(function (a, w) { return a + C.grossBill(w); }, 0);
    var disc = C.round2(gross - works.reduce(function (a, w) { return a + C.workBill(w); }, 0));
    var memoNos = works.map(function (w) { return w.memo_no; }).filter(Boolean);
    return '<div class="bill memo-' + esc(memoCfg2.template || "classic") + '"><div class="bill-head">' +
      (memoCfg2.show_logo !== false ? '<img src="' + esc(org2.logo || "assets/logo.jpeg") + '" alt="লোগো">' : "") +
      photoHtml(customer, "cust-photo big") +
      "<div><div class=\"brand-name\">" + esc(org2.name) + "</div>" +
      '<div class="brand-tag">' + esc(org2.slogan) + "</div>" +
      (org2.owner ? "<div>মালিক: " + esc(org2.owner) + "</div>" : "") +
      (memoNos.length ? "<div>মেমো নং: " + esc(memoNos.join(", ")) + "</div>" : "") +
      (memoCfg2.copy_label ? '<div class="badge">' + esc(memoCfg2.copy_label) + "</div>" : "") +
      (function () { var ci = contactInfo(); return "" +
        (ci.contacts[0].phone ? "<div>📞 " + esc(ci.contacts[0].phone) + "</div>" : "") +
        (ci.whatsapp ? "<div>WhatsApp: " + esc(ci.whatsapp) + "</div>" : "") +
        (ci.facebook ? "<div>" + esc(ci.facebook) + "</div>" : "") +
        (ci.address ? "<div>" + esc(ci.address) + "</div>" : ""); })() +
      "</div></div>" +
      "<p><b>গ্রাহক:</b> " + esc(customer.name || "নামহীন গ্রাহক") +
      (customer.phone ? " • " + esc(customer.phone) : "") +
      (customer.address ? " • " + esc(customer.address) : "") + "</p>" +
      "<table><tr><th>তারিখ</th><th>সেবা ও বিবরণ</th><th>হার</th><th>বিল</th></tr>" +
      (rows || '<tr><td colspan="4">কোনো কাজ নেই</td></tr>') + "</table>" +
      "<table>" +
      (disc > 0 ? "<tr><td>মোট (ডিসকাউন্টের আগে)</td><td>" + bn(gross) + "</td></tr>" +
        "<tr><td>ডিসকাউন্ট</td><td>−" + bn(disc) + "</td></tr>" : "") +
      "<tr><td>মোট বিল</td><td>" + bn(t.totalBill) + "</td></tr>" +
      "<tr><td>আগের বকেয়া</td><td>" + bn(t.openingDue) + "</td></tr>" +
      "<tr><td>মোট জমা</td><td>" + bn(t.totalPaid) + "</td></tr>" +
      '<tr><td class="bill-total">বর্তমান বকেয়া</td><td class="bill-total">' + bn(t.currentDue) + "</td></tr>" +
      "</table>" +
      seasonBreakdownHtml(customer, state.works.length ? state.works : (state.customerView ? state.customerView.works : []), state.payments.length ? state.payments : (state.customerView ? state.customerView.payments : [])) +
      contactBlockHtml() + qrHtml(customer) + signatureHtml() + "</div>";
  }
  function showBill(customer, works, totals) {
    var html = billHtml(customer, works, totals);
    modal("<h2>🧾 বিল</h2>" + html +
      '<div class="row" style="margin-top:14px">' +
      '<button class="btn" id="billPdf">📄 PDF / Print</button>' +
      '<button class="btn secondary" id="billShare">Share</button>' +
      '<button class="btn ghost" id="closeM">বন্ধ করুন</button></div>' +
      '<p class="sub">PDF বাটনে Print খুলবে — সেখান থেকে “Save as PDF” বেছে নিলেই PDF ডাউনলোড হবে।</p>');
    $("#closeM").onclick = closeModal;
    $("#billPdf").onclick = function () {
      $("#printArea").innerHTML = html;
      window.print();
    };
    $("#billShare").onclick = function () {
      var t = totals || C.customerTotals(customer, works, []);
      var text = "কৃষি সেবা — বিল\nগ্রাহক: " + (customer.name || "নামহীন গ্রাহক") +
        "\nমোট বিল: " + bn(t.totalBill) + "\nজমা: " + bn(t.totalPaid) +
        "\nবর্তমান বকেয়া: " + bn(t.currentDue);
      if (navigator.share) navigator.share({ title: "কৃষি সেবা বিল", text: text }).catch(function () {});
      else window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
    };
  }

  /* ---------- Login ---------- */
  function loginModal() {
    modal("<h2>লগইন</h2>" +
      '<p class="sub">শুধু Owner/Admin-এর যোগ করা ইউজার লগইন করবেন। গ্রাহক কোড দিয়ে নিজের হিসাব দেখবেন, login লাগবে না। এখানে নতুন অ্যাকাউন্ট খোলা (sign-up) নেই।</p>' +
      '<form id="loginForm">' +
      field("ইমেইল", input("email", "", "email")) +
      field("পাসওয়ার্ড", input("password", "", "password")) +
      '<div class="row"><button class="btn" type="submit">লগইন করুন</button>' +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    $("#loginForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target);
      api("/auth/v1/token?grant_type=password", {
        method: "POST", body: { email: d.email, password: d.password },
      }).then(function (s) {
        localStorage.setItem("krishi-seba-session", JSON.stringify(s));
        closeModal();
        return refresh().then(function () { logActivity("login", state.role || ""); });
      }).then(function () {
        toast(state.role ? "লগইন হয়েছে — " + state.role : "আপনার ইমেইল সদস্য তালিকায় নেই, Admin-কে বলুন");
      }).catch(errToast);
    };
  }
  function logout() {
    localStorage.removeItem("krishi-seba-session");
    try { sessionStorage.removeItem("krishi-pin-ok"); } catch (e) {}
    try { localStorage.removeItem(CACHE_KEY); } catch (e) {}
    state.cacheAt = 0;
    state.role = null; state.email = ""; state.customers = []; state.works = []; state.payments = []; state.expenses = [];
    refresh();
  }
  function errToast(e) { toast("সমস্যা: " + (e && e.message ? e.message : e)); }

  /* ---------- App install ---------- */
  var installPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault(); installPrompt = e; render();
  });
  window.addEventListener("appinstalled", function () { installPrompt = null; render(); });
  function isStandalone() {
    return window.matchMedia && window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;
  }
  function installApp() {
    if (installPrompt) {
      installPrompt.prompt();
      installPrompt.userChoice.then(function () { installPrompt = null; render(); });
      return;
    }
    modal("<h2>📱 App install করুন</h2>" +
      '<p>ফোনে app-এর মতো রাখলে internet ছাড়াও খুলবে, হিসাবও ফোনে জমা থাকবে।</p>' +
      '<p><b>Android (Chrome):</b> উপরের ডানদিকের ⋮ মেনু → <b>Install app</b> / <b>Home screen-এ যোগ করুন</b></p>' +
      '<p><b>iPhone (Safari):</b> নিচের Share বোতাম → <b>Add to Home Screen</b></p>' +
      '<div class="row"><button class="btn" id="closeM">বুঝেছি</button></div>');
    $("#closeM").onclick = closeModal;
  }

  /* ---------- Render ---------- */
  function skeletonHtml() {
    return '<div class="skeleton-wrap" aria-label="লোড হচ্ছে">' +
      '<div class="skeleton hero-sk"></div><div class="skeleton"></div>' +
      '<div class="skeleton"></div><div class="skeleton short"></div>' +
      '<div class="empty">লোড হচ্ছে…</div></div>';
  }
  function render() {
    applyPrefs();
    document.body.classList.toggle("big-font", !!state.bigFont);
    var brandName = document.querySelector(".brand-name");
    var brandTag = document.querySelector(".brand-tag");
    var logoImg = document.querySelector(".topbar .logo");
    if (brandName) brandName.textContent = orgInfo().name;
    if (brandTag) brandTag.textContent = orgInfo().slogan;
    if (logoImg && orgInfo().logo) logoImg.src = orgInfo().logo;
    var banner = $("#modeBanner");
    state.pending = ONLINE ? getQueue().length : 0;
    var cacheTime = state.cacheAt
      ? new Date(state.cacheAt).toLocaleString("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
      : "";
    if (!navigator.onLine) {
      banner.hidden = false;
      banner.innerHTML = "📴 offline — শেষ হালনাগাদ " + esc(cacheTime || "জানা নেই") +
        (state.pending ? " • ⏳ " + state.pending + "টি এন্ট্রি সেভ বাকি" : "") +
        "। এন্ট্রি ফোনে জমা থাকবে, internet এলেই সেভ হবে।";
    } else if (state.pending) {
      banner.hidden = false;
      banner.innerHTML = "⏳ " + state.pending + "টি এন্ট্রি সেভ বাকি " +
        (state.syncing ? "(সেভ হচ্ছে…)" : '<button class="btn small" id="syncRetry">আবার চেষ্টা করুন</button>');
      var sr = $("#syncRetry"); if (sr) sr.onclick = function () { syncQueue(); };
    } else if (!ONLINE) {
      banner.hidden = false;
      banner.textContent = "⚠️ ডেমো / লোকাল মোড — তথ্য শুধু এই ব্রাউজারেই আছে।";
    } else banner.hidden = true;

    var loggedIn = ONLINE && !!session();
    $("#topActions").innerHTML =
      '<button class="btn small secondary" id="bigFontBtn" aria-pressed="' + !!state.bigFont + '">অ+ বড় হরফ</button>' +
      (!isStandalone() ? '<button class="btn small secondary" id="installBtn">📱 App install করুন</button>' : "") +
      (state.pending ? '<span class="badge gold">⏳ ' + state.pending + "টি সেভ বাকি</span>" : "") +
      (state.role ? '<span class="badge">' + esc(state.role) + "</span>" : "") +
      (loggedIn ? '<button class="btn small ghost" id="logoutBtn">লগআউট</button>'
                : ONLINE ? '<button class="btn small" id="loginBtn">লগইন</button>' : "");
    $("#bigFontBtn").onclick = function () {
      state.bigFont = !state.bigFont;
      try { localStorage.setItem("krishi-big-font", state.bigFont ? "1" : ""); } catch (e) {}
      render();
    };
    var ib = $("#installBtn"); if (ib) ib.onclick = installApp;
    var lb = $("#loginBtn"); if (lb) lb.onclick = loginModal;
    var lo = $("#logoutBtn"); if (lo) lo.onclick = logout;

    var nav = $("#bottomNav");
    nav.hidden = !state.role;
    var navIcons = { home: "🏠", customers: "👨‍🌾", works: "🚜", expenses: "💸", reports: "📊", settings: "⚙️" };
    nav.querySelectorAll(".navbtn").forEach(function (b) {
      var tab = b.getAttribute("data-tab");
      b.innerHTML = "<span>" + navIcons[tab] + "</span>" + esc(t(tab));
      var visible = tab === "home" || tab === "works" || tab === "settings" ||
        (tab === "customers" && (canViewAccounts() || state.role === "Employee")) ||
        (tab === "expenses" && canViewAccounts()) ||
        (tab === "reports" && canReports());
      b.style.display = visible ? "" : "none";
      b.classList.toggle("active", tab === state.tab);
      b.onclick = function () { state.tab = tab; render(); };
    });

    if (!state.loaded) { app.innerHTML = skeletonHtml(); return; }
    if (state.customerView || state.customerNotFound) { viewCustomerScoped(); return; }
    if (!state.role) { viewPublic(); return; }
    if (pinGate()) return;
    if (state.tab === "expenses" && !canViewAccounts()) state.tab = "home";
    if (state.tab === "reports" && !canReports()) state.tab = "home";
    if (state.tab === "customers") viewCustomers();
    else if (state.tab === "works") viewWorks();
    else if (state.tab === "expenses") viewExpenses();
    else if (state.tab === "reports") viewReports();
    else if (state.tab === "settings") viewSettings();
    else viewHome();
  }
  window.addEventListener("offline", render);
  window.addEventListener("online", function () {
    syncQueue().then(function () { return refresh(); }).catch(errToast);
  });
  try { state.bigFont = !!localStorage.getItem("krishi-big-font"); } catch (e) {}

  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
  state.pending = ONLINE ? getQueue().length : 0;
  render();
  loadAll().then(render).then(function () { return syncQueue(); })
    .catch(function (e) { state.loaded = true; render(); errToast(e); });
})();
