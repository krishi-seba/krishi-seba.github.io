/* কৃষি সেবা — হিসাবের মূল সূত্র (browser + node test দুটোতেই চলে) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KrishiCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var SERVICES = [
    { key: "tractor", label: "ট্রাক্টর", unit: "গণ্ডা × চাষ", icon: "🚜" },
    { key: "threshing", label: "মাড়াই", unit: "গণ্ডা", icon: "🌾" },
    { key: "harvester", label: "হারভেস্টার", unit: "গণ্ডা", icon: "🚜" },
    { key: "irrigation", label: "সেচ", unit: "গণ্ডা / ঘণ্টা", icon: "💧" },
    { key: "ricemill", label: "রাইস মিল", unit: "কেজি", icon: "🍚" },
    { key: "other", label: "অন্যান্য", unit: "কাস্টম", icon: "🧰" },
  ];
  var SEASONS = ["আমন", "বোরো", "আউশ", "রবি", "অন্যান্য"];

  function num(v) {
    if (v === null || v === undefined || v === "") return 0;
    var s = String(v).replace(/[০-৯]/g, function (d) {
      return "০১২৩৪৫৬৭৮৯".indexOf(d);
    }).replace(/,/g, "");
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function round2(n) { return Math.round((num(n) + Number.EPSILON) * 100) / 100; }

  /* ট্রাক্টর: plots = [{gonda, chash}, ...] অসীম সংখ্যক */
  function tractorTotals(plots) {
    var mainLand = 0, totalChash = 0;
    (plots || []).forEach(function (p) {
      var g = num(p && p.gonda), c = num(p && p.chash);
      mainLand += g;
      totalChash += g * c;
    });
    return { mainLand: round2(mainLand), totalChash: round2(totalChash) };
  }

  /* একটি কাজের বিল */
  function grossBill(work) {
    if (!work) return 0;
    var rate = num(work.rate);
    if (work.service === "tractor") return round2(tractorTotals(work.plots).totalChash * rate);
    return round2(num(work.qty) * rate);
  }
  /* ডিসকাউন্ট: % + নির্দিষ্ট টাকা, মোট বিলের বেশি নয় */
  function applyDiscount(gross, pct, amount) {
    gross = Math.max(0, num(gross));
    var d = round2(gross * Math.min(100, Math.max(0, num(pct))) / 100 + Math.max(0, num(amount)));
    d = Math.min(gross, d);
    return { gross: round2(gross), discount: d, net: round2(gross - d) };
  }
  function workBill(work) {
    if (!work) return 0;
    return applyDiscount(grossBill(work), work.discount_percent, work.discount_amount).net;
  }
  function memoNumber(prefix, serial) {
    var n = Math.max(0, Math.floor(num(serial)));
    return String(prefix || "KS-") + String(n).padStart(4, "0");
  }
  /* Roles: পুরনো Admin→Owner, Editor→Admin; নতুন Owner/Admin/Employee */
  function normalizeRole(role) {
    if (role === "Admin") return "Owner";
    if (role === "Editor") return "Admin";
    return ["Owner","Admin","Employee"].indexOf(role) >= 0 ? role : null;
  }
  function defaultPermissions(role) {
    role = normalizeRole(role);
    if (role === "Owner" || role === "Admin")
      return { services: SERVICES.map(function(x){return x.key;}), can_view_accounts: true, can_edit: true, can_delete: role === "Owner", can_reports: true, can_settings: true, can_members: true };
    if (role === "Employee")
      return { services: [], can_view_accounts: false, can_edit: true, can_delete: false, can_reports: false, can_settings: false, can_members: false };
    return { services: [], can_view_accounts: false, can_edit: false, can_delete: false, can_reports: false, can_settings: false, can_members: false };
  }
  function permissionsFor(role, perms) {
    var d = defaultPermissions(role), p = (perms && typeof perms === "object") ? perms : {};
    if (normalizeRole(role) === "Owner") return d; // Owner সবসময় পূর্ণ
    return {
      services: Array.isArray(p.services) ? p.services.filter(function(k){return SERVICES.some(function(x){return x.key===k;});}) : d.services,
      can_view_accounts: p.can_view_accounts == null ? d.can_view_accounts : !!p.can_view_accounts,
      can_edit: p.can_edit == null ? d.can_edit : !!p.can_edit,
      can_delete: p.can_delete == null ? d.can_delete : !!p.can_delete,
      can_reports: p.can_reports == null ? d.can_reports : !!p.can_reports,
      can_settings: p.can_settings == null ? d.can_settings : !!p.can_settings,
      can_members: p.can_members == null ? d.can_members : !!p.can_members,
    };
  }
  function canService(role, perms, service) {
    var r = normalizeRole(role); if (!r) return false;
    if (r === "Owner" || r === "Admin") return true;
    return permissionsFor(r, perms).services.indexOf(service) >= 0;
  }
  function employeeReport(works, payments, expenses) {
    var map = {};
    function row(email){ email = String(email||"").trim() || "(জানা নেই)"; if(!map[email]) map[email]={email:email,workCount:0,totalBill:0,totalPaid:0,totalExpense:0}; return map[email]; }
    (works||[]).forEach(function(w){var r=row(w.created_by);r.workCount++;r.totalBill=round2(r.totalBill+workBill(w));r.totalPaid=round2(r.totalPaid+num(w.paid));});
    (payments||[]).forEach(function(x){var r=row(x.created_by);r.totalPaid=round2(r.totalPaid+num(x.amount));});
    (expenses||[]).forEach(function(x){var r=row(x.created_by);r.totalExpense=round2(r.totalExpense+num(x.amount));});
    return Object.keys(map).sort().map(function(k){return map[k];});
  }

  function workQtyLabel(work) {
    if (!work) return "";
    if (work.service === "tractor") {
      var t = tractorTotals(work.plots);
      return "মূল জমি " + t.mainLand + " গণ্ডা, মোট চাষ " + t.totalChash;
    }
    var unit = work.unit || defaultUnit(work.service);
    return num(work.qty) + " " + unit;
  }

  function defaultUnit(service) {
    if (service === "threshing" || service === "harvester" || service === "irrigation") return "গণ্ডা";
    if (service === "ricemill") return "কেজি";
    return "একক";
  }
  function serviceLabel(work) {
    if (!work) return "";
    if (work.service === "other" && work.custom_name) return work.custom_name;
    var s = SERVICES.filter(function (x) { return x.key === work.service; })[0];
    return s ? s.label : (work.service || "অন্যান্য");
  }

  /* গ্রাহকের মোট হিসাব: বর্তমান বকেয়া = আগের বকেয়া + মোট বিল − মোট জমা
     জমা = কাজের সঙ্গে দেওয়া জমা + আলাদা জমা (payments) */
  function customerTotals(customer, works, payments) {
    var cid = customer && customer.id;
    var myWorks = (works || []).filter(function (w) { return w.customer_id === cid; });
    var myPays = (payments || []).filter(function (p) { return p.customer_id === cid; });
    var mainLand = 0, totalChash = 0, totalBill = 0, paidWithWork = 0;
    var byService = {};
    myWorks.forEach(function (w) {
      var bill = workBill(w);
      totalBill += bill;
      paidWithWork += num(w.paid);
      byService[w.service] = round2((byService[w.service] || 0) + bill);
      if (w.service === "tractor") {
        var t = tractorTotals(w.plots);
        mainLand += t.mainLand;
        totalChash += t.totalChash;
      }
    });
    var separatePaid = myPays.reduce(function (a, p) { return a + num(p.amount); }, 0);
    var opening = num(customer && customer.opening_due);
    var totalPaid = round2(paidWithWork + separatePaid);
    return {
      works: myWorks,
      payments: myPays,
      mainLand: round2(mainLand),
      totalChash: round2(totalChash),
      byService: byService,
      totalBill: round2(totalBill),
      openingDue: round2(opening),
      totalPaid: totalPaid,
      currentDue: round2(opening + totalBill - totalPaid),
    };
  }

  /* কোনো ফিল্ডই mandatory নয় — ফাঁকা সেভে default বসে */
  function normalizeCustomer(input, today) {
    input = input || {};
    return {
      name: String(input.name || "").trim() || "নামহীন গ্রাহক",
      phone: String(input.phone || "").trim(),
      address: String(input.address || "").trim(),
      opening_due: round2(num(input.opening_due)),
      note: String(input.note || "").trim(),
      rates: (input.rates && typeof input.rates === "object") ? input.rates : {},
      photo: String(input.photo || ""),
      land_info: (input.land_info && typeof input.land_info === "object") ? {
        total_gonda: round2(num(input.land_info.total_gonda)),
        location: String(input.land_info.location || "").trim(),
        crop: String(input.land_info.crop || "").trim(),
      } : { total_gonda: 0, location: "", crop: "" },
    };
  }
  function normalizeWork(input, today) {
    input = input || {};
    var service = SERVICES.some(function (s) { return s.key === input.service; })
      ? input.service : "tractor";
    var plots = (input.plots || []).map(function (p) {
      return { gonda: num(p && p.gonda), chash: num(p && p.chash) };
    });
    if (service === "tractor" && plots.length === 0) plots = [{ gonda: 0, chash: 0 }];
    var work = {
      customer_id: input.customer_id || null,
      date: input.date || today || new Date().toISOString().slice(0, 10),
      season: input.season || "",
      service: service,
      custom_name: String(input.custom_name || "").trim(),
      unit: String(input.unit || "").trim() || defaultUnit(service),
      qty: round2(num(input.qty)),
      plots: plots,
      rate: round2(num(input.rate)),
      paid: round2(num(input.paid)),
      discount_percent: Math.min(100, Math.max(0, num(input.discount_percent))),
      discount_amount: Math.max(0, round2(num(input.discount_amount))),
      payment_method: String(input.payment_method || "").trim(),
      memo_no: String(input.memo_no || "").trim(),
      created_by: String(input.created_by || "").trim(),
      note: String(input.note || "").trim(),
    };
    work.bill = workBill(work);
    return work;
  }
  function normalizePayment(input, today) {
    input = input || {};
    return {
      customer_id: input.customer_id || null,
      date: input.date || today || new Date().toISOString().slice(0, 10),
      amount: round2(num(input.amount)),
      payment_method: String(input.payment_method || "").trim(),
      created_by: String(input.created_by || "").trim(),
      note: String(input.note || "").trim(),
    };
  }

  function normalizeExpense(input, today) {
    input = input || {};
    return {
      date: input.date || today || new Date().toISOString().slice(0, 10),
      category: String(input.category || "").trim() || "অন্যান্য",
      amount: round2(num(input.amount)),
      season: String(input.season || "").trim(),
      service: SERVICES.some(function (x) { return x.key === input.service; }) ? input.service : "",
      payment_method: String(input.payment_method || "").trim(),
      created_by: String(input.created_by || "").trim(),
      note: String(input.note || "").trim(),
    };
  }
  function seasonLabel(v) { return String(v || "").trim() || "সিজন দেওয়া নেই"; }
  function machineLabel(v) {
    var s = SERVICES.filter(function (x) { return x.key === v; })[0];
    return s ? s.label : "যন্ত্র নির্দিষ্ট নয়";
  }
  /* সিজনভিত্তিক আলাদা হিসাব (ফাঁকা সিজনসহ সবই দেখা যায়) */
  function seasonBreakdown(customer, works, payments) {
    var cid = customer && customer.id;
    var keys = SEASONS.concat([""]);
    (works || []).forEach(function (w) {
      if (w.customer_id === cid && keys.indexOf(w.season || "") < 0) keys.push(w.season);
    });
    return keys.map(function (sn) {
      var t = seasonTotals(customer, works, payments, sn === "" ? "__none__" : sn);
      return { season: sn, label: seasonLabel(sn), workCount: t.works.length,
        totalBill: t.totalBill, totalPaid: t.totalPaid, currentDue: t.currentDue };
    }).filter(function (r) { return r.workCount > 0 || SEASONS.indexOf(r.season) >= 0; });
  }
  /* যন্ত্রভিত্তিক খরচ ও লাভ: সেবার আদায় − সেই যন্ত্রের খরচ */
  function machineTotals(expenses, works) {
    return SERVICES.map(function (sv) { return sv.key; }).concat([""]).map(function (key) {
      var ex = (expenses || []).filter(function (e) { return (e.service || "") === key; });
      var wk = (works || []).filter(function (w) { return w.service === key; });
      var expense = round2(ex.reduce(function (a, e) { return a + num(e.amount); }, 0));
      var income = round2(wk.reduce(function (a, w) { return a + num(w.paid); }, 0));
      var bill = round2(wk.reduce(function (a, w) { return a + workBill(w); }, 0));
      return { service: key, label: machineLabel(key), expenseCount: ex.length,
        totalExpense: expense, totalBill: bill, totalPaid: income,
        profit: round2(income - expense) };
    });
  }

  /* খরচ ও লাভ-লোকসান: লাভ = মোট আদায় (জমা) − মোট খরচ */
  function expenseTotals(expenses, works, payments) {
    var totalExpense = (expenses || []).reduce(function (a, e) { return a + num(e.amount); }, 0);
    var paidWork = (works || []).reduce(function (a, w) { return a + num(w.paid); }, 0);
    var paidSep = (payments || []).reduce(function (a, x) { return a + num(x.amount); }, 0);
    var totalPaid = round2(paidWork + paidSep);
    return {
      expenseCount: (expenses || []).length,
      totalExpense: round2(totalExpense),
      totalPaid: totalPaid,
      profit: round2(totalPaid - totalExpense),
    };
  }

  /* সিজন কার্ড: নির্দিষ্ট সিজনে শুধু সেই সিজনের কাজ (+ কাজের সঙ্গে জমা);
     সব সিজন হলে আগের বকেয়া ও আলাদা জমাসহ পুরো হিসাব */
  function seasonTotals(customer, works, payments, season) {
    if (!season) {
      var all = customerTotals(customer, works, payments);
      all.season = "";
      return all;
    }
    var cid = customer && customer.id;
    var myWorks = (works || []).filter(function (w) {
      return w.customer_id === cid && (season === "__none__" ? !(w.season || "") : w.season === season);
    });
    var t = customerTotals({ id: cid, opening_due: 0 }, myWorks, []);
    t.season = season;
    return t;
  }

  /* রিপোর্ট: period অনুযায়ী যোগফল; ফাঁকা period-এ শূন্য */
  function reportTotals(works, payments, filterFn) {
    var ws = (works || []).filter(filterFn || function () { return true; });
    var ps = (payments || []).filter(filterFn || function () { return true; });
    var bill = ws.reduce(function (a, w) { return a + workBill(w); }, 0);
    var paidWork = ws.reduce(function (a, w) { return a + num(w.paid); }, 0);
    var paidSep = ps.reduce(function (a, p) { return a + num(p.amount); }, 0);
    return {
      workCount: ws.length,
      totalBill: round2(bill),
      totalPaid: round2(paidWork + paidSep),
      dueFromWorks: round2(bill - paidWork - paidSep),
    };
  }


  /* ---------- offline entry queue (pure logic, testable) ---------- */
  function isNetworkError(e) {
    if (!e) return false;
    if (typeof navigator !== "undefined" && navigator && navigator.onLine === false) return true;
    var m = String(e.message || e);
    return /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet|err_network|err_connection|timeout|timed out/i.test(m);
  }
  /* queue-তে item যোগ; settings একটাই থাকে (শেষটা), offline-এ তৈরি row
     মুছলে তার create/update ও তার ওপর নির্ভরশীল item বাদ (server-এ যাওয়ার দরকার নেই) */
  function enqueue(queue, item) {
    var q = (queue || []).slice();
    if (item.kind === "settings") {
      q = q.filter(function (x) { return x.kind !== "settings"; });
      q.push(item); return q;
    }
    if (item.kind === "delete") {
      var hadCreate = q.some(function (x) {
        return x.kind === "save" && x.op === "create" && x.table === item.table &&
               x.row && x.row.id === item.id;
      });
      if (hadCreate) {
        return q.filter(function (x) {
          if (x.kind === "save" && x.table === item.table && x.row && x.row.id === item.id) return false;
          if (item.table === "customers" && x.kind === "save" && x.row && x.row.customer_id === item.id) return false;
          return true;
        });
      }
      q = q.filter(function (x) {
        return !(x.kind === "save" && x.table === item.table && x.row && x.row.id === item.id);
      });
      q.push(item); return q;
    }
    q.push(item); return q;
  }

  return {
    SERVICES: SERVICES, SEASONS: SEASONS, num: num, round2: round2,
    tractorTotals: tractorTotals, workBill: workBill, workQtyLabel: workQtyLabel,
    defaultUnit: defaultUnit, serviceLabel: serviceLabel,
    customerTotals: customerTotals,
    normalizeCustomer: normalizeCustomer, normalizeWork: normalizeWork,
    normalizePayment: normalizePayment, normalizeExpense: normalizeExpense,
    expenseTotals: expenseTotals, seasonTotals: seasonTotals,
    seasonLabel: seasonLabel, machineLabel: machineLabel,
    seasonBreakdown: seasonBreakdown, machineTotals: machineTotals,
    reportTotals: reportTotals, grossBill: grossBill, applyDiscount: applyDiscount,
    memoNumber: memoNumber, normalizeRole: normalizeRole, defaultPermissions: defaultPermissions,
    permissionsFor: permissionsFor, canService: canService, employeeReport: employeeReport,
    isNetworkError: isNetworkError, enqueue: enqueue,
  };
});
