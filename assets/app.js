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
    role: null,          // Admin | Editor | Reader | null (public)
    email: "",
    customers: [], works: [], payments: [], expenses: [], members: [],
    settings: { rates: {}, phone: "", address: "", contact: {} },
    search: "", reportKind: "monthly", reportPeriod: "", workSeason: "", expenseSeason: "",
    demoRole: "Admin",
    loaded: false,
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
    return "৳" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function uid() { return "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function canEdit() { return state.role === "Admin" || state.role === "Editor"; }
  function isAdmin() { return state.role === "Admin"; }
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

  function loadAll() {
    if (!ONLINE) {
      var d = demoLoad();
      state.customers = d.customers; state.works = d.works;
      state.payments = d.payments; state.expenses = d.expenses || [];
      state.members = d.members;
      state.settings = d.settings || state.settings;
      state.role = state.demoRole; state.email = "demo@local";
      state.loaded = true;
      return Promise.resolve();
    }
    var s = session();
    if (!s) {
      // Reader = সবাই: login ছাড়াই সব হিসাব শুধু দেখা যাবে, edit নয়।
      state.role = "Reader";
      return Promise.all([
        rpc("public_info").catch(function () { return null; }),
        api("/rest/v1/customers?select=*&order=created_at.asc"),
        api("/rest/v1/works?select=*&order=date.desc,created_at.desc"),
        api("/rest/v1/payments?select=*&order=date.desc,created_at.desc"),
        api("/rest/v1/expenses?select=*&order=date.desc,created_at.desc").catch(function () { return []; }),
      ]).then(function (res) {
        if (res[0]) state.settings = { rates: res[0].rates || {}, phone: res[0].phone || "", address: res[0].address || "", contact: res[0].contact || {} };
        state.customers = res[1] || []; state.works = res[2] || []; state.payments = res[3] || [];
        state.expenses = res[4] || [];
        state.loaded = true;
      });
    }
    state.email = (s.user && s.user.email) || "";
    return rpc("my_role").then(function (me) {
      state.role = me && me.role ? me.role : "Reader";
      return Promise.all([
        api("/rest/v1/customers?select=*&order=created_at.asc"),
        api("/rest/v1/works?select=*&order=date.desc,created_at.desc"),
        api("/rest/v1/payments?select=*&order=date.desc,created_at.desc"),
        api("/rest/v1/settings?select=*&id=eq.1"),
        api("/rest/v1/expenses?select=*&order=date.desc,created_at.desc").catch(function () { return []; }),
      ]).then(function (res) {
        state.customers = res[0] || []; state.works = res[1] || [];
        state.payments = res[2] || []; state.expenses = res[4] || [];
        if (res[3] && res[3][0]) state.settings = res[3][0];
        state.loaded = true;
        if (isAdmin()) {
          return rpc("list_members").then(function (m) { state.members = m || []; })
            .catch(function () { state.members = []; });
        }
      });
    });
  }

  /* CRUD — demo ও online একই interface; Reader-এর mutation এখানেও আটকানো,
     online-এ database RLS/RPC-তেও আটকানো। */
  function guardEdit() {
    if (!canEdit()) { toast("Reader শুধু দেখতে পারবেন, এডিট করা যাবে না"); return false; }
    return true;
  }
  function saveRow(table, row) {
    if (!guardEdit()) return Promise.reject(new Error("read_only"));
    if (!ONLINE) {
      var list = state[table];
      if (row.id) {
        var i = list.findIndex(function (x) { return x.id === row.id; });
        if (i >= 0) list[i] = Object.assign({}, list[i], row); else list.push(row);
      } else { row.id = uid(); list.push(row); }
      demoSave(); return Promise.resolve(row);
    }
    if (row.id) {
      return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(row.id),
        { method: "PATCH", body: row, prefer: "return=representation" })
        .then(function (r) { return r && r[0]; });
    }
    return api("/rest/v1/" + table,
      { method: "POST", body: row, prefer: "return=representation" })
      .then(function (r) { return r && r[0]; });
  }
  function deleteRow(table, id) {
    if (!guardEdit()) return Promise.reject(new Error("read_only"));
    if (!ONLINE) {
      state[table] = state[table].filter(function (x) { return x.id !== id; });
      if (table === "customers") {
        state.works = state.works.filter(function (w) { return w.customer_id !== id; });
        state.payments = state.payments.filter(function (p) { return p.customer_id !== id; });
      }
      demoSave(); return Promise.resolve();
    }
    return api("/rest/v1/" + table + "?id=eq." + encodeURIComponent(id), { method: "DELETE" });
  }
  function saveSettings() {
    if (!guardEdit()) return Promise.reject(new Error("read_only"));
    if (!ONLINE) { demoSave(); return Promise.resolve(); }
    var body = { rates: state.settings.rates, phone: state.settings.phone,
                 address: state.settings.address, contact: state.settings.contact || {} };
    return api("/rest/v1/settings?id=eq.1", {
      method: "PATCH", body: body, prefer: "return=representation",
    }).catch(function (e) {
      // contact column not migrated yet: save legacy fields, keep defaults on screen
      if (!/contact/i.test(String(e && e.message || e))) throw e;
      delete body.contact;
      return api("/rest/v1/settings?id=eq.1", {
        method: "PATCH", body: body, prefer: "return=representation",
      });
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
    return '<input name="' + name + '" type="' + (type || "text") + '" value="' +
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
  function customerName(id) {
    var c = state.customers.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : "নামহীন গ্রাহক";
  }

  /* ---------- Views ---------- */
  function serviceCards() {
    var booking = telHref(contactInfo().contacts[0].phone);
    return '<div class="grid">' + C.SERVICES.map(function (s) {
      return '<div class="svc-card"><div class="icon">' + s.icon + '</div>' +
        '<div class="name">' + esc(s.label) + '</div>' +
        '<div class="unit">' + esc(s.unit) + "</div>" +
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
  function viewHome() {
    var html = '<section class="hero"><h1>কৃষি সেবা</h1>' +
      "<p>আধুনিক কৃষির বিশ্বস্ত সঙ্গী — ট্রাক্টর, মাড়াই, হারভেস্টার, সেচ ও রাইস মিল সেবা গ্রাহকের দোরগোড়ায়।</p>" +
      (state.settings.phone ? '<p style="margin-top:10px">' + phoneButtons(state.settings.phone) + "</p>" : "") +
      (state.settings.address ? "<p>" + esc(state.settings.address) + "</p>" : "") +
      "</section><h2>আমাদের সেবা</h2>" + serviceCards();

    var totalDue = state.customers.reduce(function (a, c) {
      return a + C.customerTotals(c, state.works, state.payments).currentDue;
    }, 0);
    var todayRep = C.reportTotals(state.works, state.payments, function (x) { return x.date === today(); });
    html += '<div class="kpis">' +
      kpi("মোট গ্রাহক", state.customers.length) +
      kpi("মোট কাজ", state.works.length) +
      kpi("আজকের বিল", bn(todayRep.totalBill)) +
      kpi("আজকের জমা", bn(todayRep.totalPaid)) +
      '<div class="kpi due"><div class="k-label">সর্বমোট বর্তমান বকেয়া</div><div class="k-value">' + bn(totalDue) + "</div></div>" +
      "</div>";
    if (canEdit()) {
      html += '<div class="row"><button class="btn" id="quickWork">➕ নতুন কাজ</button>' +
        '<button class="btn secondary" id="quickCustomer">➕ নতুন গ্রাহক</button></div>';
    }
    html += contactFooter();
    app.innerHTML = html;
    if (canEdit()) {
      $("#quickWork").onclick = function () { workModal(null); };
      $("#quickCustomer").onclick = function () { customerModal(null); };
    }
  }
  function kpi(label, value) {
    return '<div class="kpi"><div class="k-label">' + esc(label) +
      '</div><div class="k-value">' + esc(value) + "</div></div>";
  }

  function viewCustomers() {
    var q = state.search.trim();
    var list = state.customers.filter(function (c) {
      return !q || (c.name + " " + (c.phone || "") + " " + (c.address || "")).indexOf(q) >= 0;
    });
    var html = '<div class="row"><h2 style="flex:1">👨‍🌾 গ্রাহক</h2>' +
       '<button class="btn secondary" id="custPdf">📄 PDF</button>' + (canEdit() ? '<button class="btn" id="addCustomer">➕ গ্রাহক যোগ করুন</button>' : "") + "</div>" +
      '<input class="search" id="custSearch" placeholder="নাম / মোবাইল / ঠিকানা দিয়ে খুঁজুন" value="' + esc(state.search) + '">' +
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
      return '<div class="list-item ' + (due > 0 ? "due-row" : due < 0 ? "surplus-row" : "") + '"><div class="grow">' +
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
    if (canEdit()) $("#addCustomer").onclick = function () { customerModal(null); };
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
    modal("<h2>" + esc(c.name) + "</h2>" +
      '<p class="sub">' + esc(c.address || "") + "</p><p>" + phoneButtons(c.phone) + "</p>" +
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
        '<button class="btn secondary" id="addPayFor">💰 জমা নিন</button>' +
        '<button class="btn ghost" id="editCust">সম্পাদনা</button>' +
        '<button class="btn red" id="delCust">মুছে ফেলুন</button>' : "") +
      '<button class="btn ghost" id="closeM">বন্ধ করুন</button></div>');
    $("#closeM").onclick = closeModal;
    $("#combinedBill").onclick = function () { showBill(c, t.works, t); };
    $("#seasonCardBtn").onclick = function () { showSeasonCard(c); };
    bindWorkRows();
    if (canEdit()) {
      $("#addWorkFor").onclick = function () { workModal(null, c.id); };
      $("#addPayFor").onclick = function () { paymentModal(c.id); };
      $("#editCust").onclick = function () { customerModal(c); };
      $("#delCust").onclick = function () {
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
      '<div class="sub">' + esc(w.date) + (w.season ? " • " + esc(w.season) : "") + " • " +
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


  /* ---------- পেজভিত্তিক PDF (Print → Save as PDF) ---------- */
  function printList(title, head, rows, foot) {
    var html = '<div class="bill"><div class="bill-head"><div><div class="bill-name">কৃষি সেবা</div>' +
      '<div>আধুনিক কৃষির বিশ্বস্ত সঙ্গী</div></div><div>' + esc(title) +
      "<br>তারিখ: " + esc(today()) + "</div></div>" +
      "<table><tr>" + head.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") + "</tr>" +
      (rows.length ? rows.map(function (r) {
        return "<tr>" + r.map(function (c) { return "<td>" + esc(c) + "</td>"; }).join("") + "</tr>";
      }).join("") : '<tr><td colspan="' + head.length + '">কোনো তথ্য নেই</td></tr>') +
      "</table>" + (foot ? "<p><b>" + esc(foot) + "</b></p>" : "") + "</div>";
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
      return [w.date || "", customerName(w.customer_id), C.serviceLabel(w), w.season || "",
        C.workQtyLabel(w), bn(w.rate), bn(C.workBill(w)), bn(w.paid), w.note || ""];
    });
    var total = list.reduce(function (a, w) { return a + C.workBill(w); }, 0);
    printList("কাজের তালিকা" + (state.workSeason ? " — " + state.workSeason : ""),
      ["তারিখ", "গ্রাহক", "সেবা", "সিজন", "পরিমাণ", "হার", "বিল", "জমা", "নোট"],
      rows, "মোট কাজ: " + list.length + " • মোট বিল: " + bn(total));
  }
  function expensesPdf(list) {
    var rows = list.map(function (e) {
      return [e.date || "", e.category || "অন্যান্য", e.season || "", bn(e.amount), e.note || ""];
    });
    var total = list.reduce(function (a, e) { return a + C.num(e.amount); }, 0);
    printList("খরচের হিসাব" + (state.expenseSeason ? " — " + state.expenseSeason : ""),
      ["তারিখ", "ধরন", "সিজন", "পরিমাণ", "নোট"], rows,
      "মোট খরচ: " + bn(total));
  }
  function seasonFilterHtml(id, current) {
    return '<select id="' + id + '" class="search"><option value="">🌾 সব সিজন</option>' +
      C.SEASONS.map(function (sn) {
        return '<option' + (sn === current ? " selected" : "") + ">" + esc(sn) + "</option>";
      }).join("") + "</select>";
  }
  function viewWorks() {
    var list = state.workSeason
      ? state.works.filter(function (w) { return w.season === state.workSeason; })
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
    var html = '<div class="row"><h2 style="flex:1">💸 খরচের হিসাব</h2>' +
       '<button class="btn secondary" id="expPdf">📄 PDF</button>' + (canEdit() ? '<button class="btn" id="addExpense">➕ খরচ যোগ করুন</button>' : "") + "</div>" +
      '<div class="kpis">' + kpi("মোট খরচ", bn(total)) +
      kpi("এই মাসের খরচ", bn(monthTotal)) + "</div>" +
      profitHtml() + seasonFilterHtml("expenseSeasonFilter", state.expenseSeason) +
      '<div class="card">' +
      ((state.expenseSeason ? state.expenses.filter(function (e) { return e.season === state.expenseSeason; }) : state.expenses).length ? (state.expenseSeason ? state.expenses.filter(function (e) { return e.season === state.expenseSeason; }) : state.expenses).map(function (e) {
        return '<div class="list-item"><div class="grow">' +
          '<div class="title">' + esc(e.category || "অন্যান্য") + "</div>" +
          '<div class="sub">' + esc(e.date || "") + (e.season ? " • " + esc(e.season) : "") +
          (e.note ? " • " + esc(e.note) : "") + "</div></div>" +
          '<div class="amount due">' + bn(e.amount) + "</div>" +
          (canEdit() ? '<button class="btn small secondary" data-editexp="' + esc(e.id) + '">সম্পাদনা</button>' : "") +
          "</div>";
      }).join("") : '<div class="empty">এখনো কোনো খরচ যোগ করা হয়নি।</div>') +
      "</div>";
    app.innerHTML = html;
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
    var cats = ["ডিজেল", "মেরামত", "শ্রমিক", "ড্রাইভিং খরচ", "অন্যান্য"];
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
      field("সিজন", '<select name="season">' + seasonOptions + "</select>") +
      "</div>" + field("নোট", '<textarea name="note" rows="2">' + esc(e.note || "") + "</textarea>") +
      '<div class="row"><button class="btn" type="submit">সেভ করুন</button>' +
      (!isNew ? '<button class="btn red" type="button" id="delExp">মুছে ফেলুন</button>' : "") +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    if (!isNew) $("#delExp").onclick = function () {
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
    return "https://krishi-seba.github.io/?customer=" + encodeURIComponent(customer.id || "");
  }
  function qrHtml(customer) {
    if (!customer || !customer.id) return "";
    var src = "https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=" +
      encodeURIComponent(customerUrl(customer));
    return '<div class="qr-box"><img src="' + esc(src) + '" alt="গ্রাহকের হিসাবের QR code" width="140" height="140">' +
      '<div class="sub">QR scan করলে এই গ্রাহকের হিসাব দেখা যাবে</div></div>';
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
      (customer.address ? " • " + esc(customer.address) : "") + "</p>" +
      (svcRows ? "<table><tr><th>সেবা</th><th>বিল</th></tr>" + svcRows + "</table>"
               : '<div class="empty">এই সিজনে কোনো কাজ নেই</div>') +
      "<table>" +
      "<tr><td>মোট বিল</td><td>" + bn(t.totalBill) + "</td></tr>" +
      (season ? "" : "<tr><td>আগের বকেয়া</td><td>" + bn(t.openingDue) + "</td></tr>") +
      "<tr><td>আদায় (জমা)</td><td>" + bn(t.totalPaid) + "</td></tr>" +
      dueRow + "</table>" + qrHtml(customer) + "</div>";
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
        w.season || "", C.workQtyLabel(w), C.num(w.rate), C.workBill(w), C.num(w.paid), w.note || ""]));
    });
    lines.push("");
    lines.push(csvRow(["জমার তালিকা"]));
    lines.push(csvRow(["তারিখ", "গ্রাহক", "পরিমাণ", "নোট"]));
    state.payments.forEach(function (p) {
      lines.push(csvRow([p.date || "", customerName(p.customer_id), C.num(p.amount), p.note || ""]));
    });
    lines.push("");
    lines.push(csvRow(["খরচের তালিকা"]));
    lines.push(csvRow(["তারিখ", "ধরন", "সিজন", "পরিমাণ", "নোট"]));
    state.expenses.forEach(function (e) {
      lines.push(csvRow([e.date || "", e.category || "অন্যান্য", e.season || "",
        C.num(e.amount), e.note || ""]));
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

  function viewReports() {
    var kinds = [
      ["daily", "দৈনিক"], ["monthly", "মাসিক"], ["yearly", "বার্ষিক"],
      ["season", "সিজনভিত্তিক"], ["service", "সেবাভিত্তিক"], ["due", "বকেয়া"],
    ];
    var html = '<div class="row"><h2 style="flex:1">📊 রিপোর্ট</h2>' +
      '<button class="btn secondary" id="excelBtn">📥 Excel download</button></div>' +
      profitHtml() + "<div class=\"tabs\">" + kinds.map(function (k) {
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
        seasons.map(function (sn) {
          var r = C.reportTotals(state.works, state.payments, function (x) { return x.season === sn; });
          return "<tr><td>" + esc(sn) + "</td><td>" + r.workCount + "</td><td>" +
            bn(r.totalBill) + "</td><td>" + bn(r.totalPaid) + "</td></tr>";
        }).join("") + "</table></div>";
    } else {
      var isDaily = kind === "daily", isMonthly = kind === "monthly";
      var period = state.reportPeriod ||
        (isDaily ? today() : isMonthly ? today().slice(0, 7) : today().slice(0, 4));
      var r = C.reportTotals(state.works, state.payments, function (x) {
        var d = String(x.date || "");
        return isDaily ? d === period : isMonthly ? d.slice(0, 7) === period : d.slice(0, 4) === period;
      });
      html += '<div class="card"><div class="row"><label class="field" style="flex:1"><span>' +
        (isDaily ? "তারিখ" : isMonthly ? "মাস" : "বছর") + '</span><input id="repPeriod" type="' +
        (isDaily ? "date" : isMonthly ? "month" : "number") + '" value="' + esc(period) + '"></label></div>' +
        '<div class="kpis">' + kpi("কাজের সংখ্যা", r.workCount) + kpi("মোট বিল", bn(r.totalBill)) +
        kpi("মোট জমা", bn(r.totalPaid)) + kpi("বাকি", bn(r.dueFromWorks)) + "</div>" +
        (r.workCount === 0 ? '<div class="empty">এই সময়ে কোনো কাজ নেই — সব হিসাব ৳০</div>' : "") +
        "</div>";
    }
    app.innerHTML = html;
    $("#excelBtn").onclick = downloadExcel;
    app.querySelectorAll("[data-kind]").forEach(function (b) {
      b.onclick = function () { state.reportKind = b.getAttribute("data-kind"); state.reportPeriod = ""; viewReports(); };
    });
    var rp = $("#repPeriod");
    if (rp) rp.onchange = function () { state.reportPeriod = rp.value; viewReports(); };
  }

  function viewSettings() {
    var rates = state.settings.rates || {};
    var html = "<h2>⚙️ সেটিংস</h2>";
    if (!ONLINE) {
      html += '<div class="card"><h3>ডেমো মোডে ভূমিকা দেখুন</h3>' +
        "<p>আসল সাইটে ভূমিকা Admin ইমেইল দিয়ে ঠিক করেন। এখানে শুধু design দেখার জন্য বদলানো যাচ্ছে।</p>" +
        '<div class="tabs">' + ["Admin", "Editor", "Reader"].map(function (r) {
          return '<button class="tab' + (state.demoRole === r ? " active" : "") +
            '" data-demorole="' + r + '">' + r + "</button>";
        }).join("") + "</div></div>";
    }
    var info = contactInfo();
    var dis = canEdit() ? "" : " disabled";
    function cinput(name, value, type, ph) {
      return '<input name="' + name + '" type="' + (type || "text") + '" value="' +
        esc(value == null ? "" : value) + '" placeholder="' + esc(ph || "") + '"' + dis + ">";
    }
    html += '<form class="card" id="settingsForm"><h3>যোগাযোগ তথ্য (Admin/Editor এডিট)</h3>' +
      '<p class="sub">সবই ঐচ্ছিক — ফাঁকা রাখলে কার্ডের আগের তথ্যই দেখাবে। কোনো নির্দিষ্ট হার নেই — প্রত্যেক গ্রাহকের হার আলাদা।</p>' +
      '<div class="form-grid">' +
      field("WhatsApp নম্বর", cinput("contact_whatsapp", info.whatsapp, "tel", "01xxxxxxxxx")) +
      field("Facebook লিংক", cinput("contact_facebook", info.facebook, "url", "https://www.facebook.com/...")) +
      field("ঠিকানা", cinput("contact_address", info.address, "text", "ফাঁকা রাখা যাবে")) +
      "</div>" +
      info.contacts.map(function (c, i) {
        return "<h4>যোগাযোগ " + (i + 1) + (i === 0 ? " (বুকিং কল এই নম্বরে যাবে)" : "") + '</h4><div class="form-grid">' +
          field("নাম", cinput("contact_name_" + i, c.name)) +
          field("মোবাইল নম্বর", cinput("contact_phone_" + i, c.phone, "tel", "01xxxxxxxxx")) +
          field("চিহ্ন (bKash / WhatsApp)", cinput("contact_note_" + i, c.note, "text", "যেমন: bKash")) +
          "</div>";
      }).join("") +
      (canEdit() ? '<button class="btn" type="submit">সংরক্ষণ করুন</button>'
                 : '<p class="sub">Reader শুধু দেখতে পারবেন।</p>') +
      "</form>";

    if (isAdmin()) {
      html += '<div class="card"><h3>👥 Editor সদস্য (একাধিক যোগ করা যাবে)</h3>' +
        "<p class=\"sub\">Admin ইমেইল দিয়ে একাধিক Editor যোগ করেন ও পাসওয়ার্ড বসান। Editor সব নিয়মিত কাজ এডিট করতে পারবেন। Reader আলাদা করে যোগ করতে হয় না — পেজ যারা দেখবেন সবাই Reader, login ছাড়াই সব হিসাব শুধু দেখতে পারবেন।</p>" +
        (state.members.length ? state.members.map(function (m) {
          return '<div class="list-item"><div class="grow"><div class="title">' +
            esc(m.name || m.email) + ' <span class="badge">' + esc(m.role) + "</span>" +
            (m.is_active === false ? ' <span class="badge red">বন্ধ</span>' : "") + "</div>" +
            '<div class="sub">' + esc(m.email) + "</div></div>" +
            '<button class="btn small secondary" data-editmember="' + esc(m.email) + '">সম্পাদনা</button></div>';
        }).join("") : '<div class="empty">এখনো কোনো সদস্য যোগ করা হয়নি।</div>') +
        '<button class="btn" id="addMember" style="margin-top:10px">➕ সদস্য যোগ করুন</button></div>';
    }
    app.innerHTML = html;
    app.querySelectorAll("[data-demorole]").forEach(function (b) {
      b.onclick = function () { state.demoRole = b.getAttribute("data-demorole"); refresh(); };
    });
    $("#settingsForm").onsubmit = function (e) {
      e.preventDefault();
      if (!guardEdit()) return;
      var d = formData(e.target);
      var contacts = [0, 1, 2, 3].map(function (i) {
        return { name: clean(d["contact_name_" + i]), phone: clean(d["contact_phone_" + i]),
                 note: clean(d["contact_note_" + i]) };
      });
      state.settings.contact = { whatsapp: clean(d.contact_whatsapp),
        facebook: clean(d.contact_facebook), address: clean(d.contact_address), contacts: contacts };
      state.settings.address = clean(d.contact_address);
      state.settings.phone = contacts[0].phone;
      saveSettings().then(function () { toast("সংরক্ষণ হয়েছে"); render(); }).catch(errToast);
    };
    if (isAdmin()) {
      $("#addMember").onclick = function () { memberModal(null); };
      app.querySelectorAll("[data-editmember]").forEach(function (b) {
        b.onclick = function () {
          var m = state.members.filter(function (x) { return x.email === b.getAttribute("data-editmember"); })[0];
          memberModal(m);
        };
      });
    }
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
      "</div><h3>এই গ্রাহকের আলাদা হার (ঐচ্ছিক)</h3><div class=\"form-grid\">" +
      C.SERVICES.map(function (sv) {
        return field(sv.label + " হার (" + sv.unit + ")", input("crate_" + sv.key, (c.rates || {})[sv.key] || "", "number", "ফাঁকা রাখা যাবে"));
      }).join("") +
      "</div>" + field("নোট", '<textarea name="note" rows="2">' + esc(c.note || "") + "</textarea>") +
      '<div class="row"><button class="btn" type="submit">সেভ করুন</button>' +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');
    $("#cancelM").onclick = closeModal;
    $("#custForm").onsubmit = function (e) {
      e.preventDefault();
      var d = formData(e.target);
      d.rates = {};
      C.SERVICES.forEach(function (sv) { var v = C.num(d["crate_" + sv.key]); if (v > 0) d.rates[sv.key] = v; });
      var row = C.normalizeCustomer(d);
      if (c.id) row.id = c.id;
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

  function workModal(w, presetCustomerId) {
    var isNew = !w;
    w = w || { service: "tractor", plots: [{ gonda: "", chash: "" }], date: today(),
               customer_id: presetCustomerId || "" };
    var custOptions = '<option value="">— গ্রাহক ছাড়া / পরে ঠিক করব —</option>' +
      state.customers.map(function (c) {
        return '<option value="' + esc(c.id) + '"' +
          (c.id === w.customer_id ? " selected" : "") + ">" + esc(c.name) + "</option>";
      }).join("");
    var svcOptions = C.SERVICES.map(function (s) {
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
      "</div>" +
      '<div class="auto-box" id="billAuto"></div>' +
      field("নোট", '<textarea name="note" rows="2" placeholder="যেমন: জমি কাদাযুক্ত ছিল / ডিজেল কৃষকের / বাকি টাকা ঈদের পরে দেবে">' +
        esc(w.note || "") + "</textarea>") +
      '<div class="row"><button class="btn" type="submit">কাজ সেভ করুন</button>' +
      (!isNew ? '<button class="btn red" type="button" id="delWork">মুছে ফেলুন</button>' : "") +
      '<button class="btn ghost" type="button" id="cancelM">বাতিল</button></div></form>');

    var plots = (w.plots && w.plots.length ? w.plots : [{ gonda: "", chash: "" }])
      .map(function (p) { return { gonda: p.gonda, chash: p.chash }; });
    function drawPlots() {
      $("#plotRows").innerHTML = plots.map(function (p, i) {
        return '<div class="plot-row">' +
          field("জমি " + (i + 1) + " — গণ্ডা", '<input type="number" data-plot-g="' + i + '" value="' + esc(p.gonda) + '" placeholder="0">') +
          field("চাষের সংখ্যা", '<input type="number" data-plot-c="' + i + '" value="' + esc(p.chash) + '" placeholder="0">') +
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
      }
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
    if (!isNew) $("#delWork").onclick = function () {
      if (!confirm("এই কাজটি মুছে যাবে। নিশ্চিত?")) return;
      deleteRow("works", w.id).then(function () { closeModal(); toast("মুছে ফেলা হয়েছে"); refresh(); })
        .catch(errToast);
    };
    $("#workForm").onsubmit = function (e) {
      e.preventDefault();
      var row = currentWork();
      if (!isNew) row.id = w.id;
      saveRow("works", row).then(function () {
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
      field("ভূমিকা", '<select name="role">' +
        ["Editor", "Admin"].map(function (r) {
          return '<option' + (r === (m.role || "Editor") ? " selected" : "") + ">" + r + "</option>";
        }).join("") + "</select>") +
      field("পাসওয়ার্ড (Admin বসাবেন)", input("password", "", "text", "ফাঁকা রাখলে বদলাবে না")) +
      "</div>" +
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
    if (!ONLINE) {
      var i = state.members.findIndex(function (x) { return x.email === email; });
      var row = { email: email, name: d.name || "", role: d.role || "Editor", is_active: true };
      if (i >= 0) state.members[i] = Object.assign({}, state.members[i], row);
      else state.members.push(row);
      demoSave(); return Promise.resolve();
    }
    return rpc("upsert_member", { p_email: email, p_name: d.name || "", p_role: d.role || "Editor" })
      .then(function () {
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
    return '<div class="bill"><div class="bill-head">' +
      '<img src="assets/logo.jpeg" alt="কৃষি সেবা">' +
      "<div><div class=\"brand-name\">কৃষি সেবা</div>" +
      '<div class="brand-tag">আধুনিক কৃষির বিশ্বস্ত সঙ্গী</div>' +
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
      "<tr><td>মোট বিল</td><td>" + bn(t.totalBill) + "</td></tr>" +
      "<tr><td>আগের বকেয়া</td><td>" + bn(t.openingDue) + "</td></tr>" +
      "<tr><td>মোট জমা</td><td>" + bn(t.totalPaid) + "</td></tr>" +
      '<tr><td class="bill-total">বর্তমান বকেয়া</td><td class="bill-total">' + bn(t.currentDue) + "</td></tr>" +
      "</table>" + qrHtml(customer) + "</div>";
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
      '<p class="sub">শুধু Admin-এর যোগ করা Editor/Admin লগইন করে এডিট করতে পারবেন; বাকি সবাই Reader হিসেবে login ছাড়াই দেখতে পারবেন। এখানে নতুন অ্যাকাউন্ট খোলা (sign-up) নেই।</p>' +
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
        return refresh();
      }).then(function () {
        toast(state.role ? "লগইন হয়েছে — " + state.role : "আপনার ইমেইল সদস্য তালিকায় নেই, Admin-কে বলুন");
      }).catch(errToast);
    };
  }
  function logout() {
    localStorage.removeItem("krishi-seba-session");
    state.role = "Reader"; state.email = "";
    refresh();
  }
  function errToast(e) { toast("সমস্যা: " + (e && e.message ? e.message : e)); }

  /* ---------- Render ---------- */
  function render() {
    var banner = $("#modeBanner");
    if (!ONLINE) {
      banner.hidden = false;
      banner.textContent = "⚠️ ডেমো / লোকাল মোড — তথ্য শুধু এই ব্রাউজারেই আছে, অন্য কারো সঙ্গে share হচ্ছে না। Supabase যুক্ত করলেই সবাই একই হিসাব দেখবেন।";
    } else banner.hidden = true;

    var loggedIn = ONLINE && !!session();
    $("#topActions").innerHTML = '<span class="badge">' + esc(state.role || "Reader") + "</span>" +
      (loggedIn ? '<button class="btn small ghost" id="logoutBtn">লগআউট</button>'
                : ONLINE ? '<button class="btn small" id="loginBtn">লগইন</button>' : "");
    var lb = $("#loginBtn"); if (lb) lb.onclick = loginModal;
    var lo = $("#logoutBtn"); if (lo) lo.onclick = logout;

    var nav = $("#bottomNav");
    nav.hidden = !state.role;
    nav.querySelectorAll(".navbtn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === state.tab);
      b.onclick = function () { state.tab = b.getAttribute("data-tab"); render(); };
    });

    if (!state.loaded) { app.innerHTML = '<div class="empty">লোড হচ্ছে…</div>'; return; }
    if (!state.role) state.tab = "home";
    if (state.tab === "customers") viewCustomers();
    else if (state.tab === "works") viewWorks();
    else if (state.tab === "expenses") viewExpenses();
    else if (state.tab === "reports") viewReports();
    else if (state.tab === "settings") viewSettings();
    else viewHome();
  }

  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
  render();
  loadAll().then(function () {
    render();
    var cid = new URLSearchParams(location.search).get("customer");
    if (cid && state.customers.some(function (c) { return c.id === cid; })) {
      state.tab = "customers"; render(); customerDetail(cid);
    }
  }).catch(function (e) { state.loaded = true; render(); errToast(e); });
})();
