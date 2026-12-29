import assert from "node:assert";
import { createRequire } from "node:module";
const C = createRequire(import.meta.url)("../assets/calc.js");

// ট্রাক্টর: ১০ গণ্ডা×৩ চাষ + ৫ গণ্ডা×২ চাষ → মূল জমি ১৫, মোট চাষ ৪০, বিল ৪০×হার
const plots = [{ gonda: 10, chash: 3 }, { gonda: 5, chash: 2 }];
assert.deepEqual(C.tractorTotals(plots), { mainLand: 15, totalChash: 40 });
assert.equal(C.workBill({ service: "tractor", plots, rate: 100 }), 4000);
// বাংলা সংখ্যা
assert.equal(C.workBill({ service: "tractor", plots: [{ gonda: "১০", chash: "৩" }], rate: "১০০" }), 3000);
// অন্যান্য সেবা
assert.equal(C.workBill({ service: "threshing", qty: 20, rate: 50 }), 1000);
assert.equal(C.workBill({ service: "harvester", qty: 8, rate: 300 }), 2400);
assert.equal(C.workBill({ service: "irrigation", qty: 6, unit: "ঘণ্টা", rate: 400 }), 2400);
assert.equal(C.workBill({ service: "irrigation", qty: 15, unit: "গণ্ডা", rate: 80 }), 1200);
assert.equal(C.workBill({ service: "ricemill", qty: 250, rate: 12 }), 3000);
assert.equal(C.workBill({ service: "other", qty: 3, rate: 700 }), 2100);

// বকেয়া সূত্র: আগের বকেয়া + মোট বিল − মোট জমা (কাজের জমা + আলাদা জমা)
const cust = { id: "c1", opening_due: 5000 };
const works = [
  { id: "w1", customer_id: "c1", service: "tractor", plots, rate: 100, paid: 1500 },
  { id: "w2", customer_id: "c1", service: "ricemill", qty: 100, rate: 10, paid: 0 },
  { id: "w3", customer_id: "c2", service: "threshing", qty: 99, rate: 99, paid: 0 },
];
const pays = [{ id: "p1", customer_id: "c1", amount: 2000 }];
const t = C.customerTotals(cust, works, pays);
assert.equal(t.mainLand, 15);
assert.equal(t.totalChash, 40);
assert.equal(t.totalBill, 5000); // 4000 + 1000
assert.equal(t.totalPaid, 3500); // 1500 + 2000
assert.equal(t.currentDue, 6500); // 5000 + 5000 − 3500
assert.equal(t.byService.tractor, 4000);

// কোনো ফিল্ড mandatory নয়: সম্পূর্ণ ফাঁকা সেভ
assert.deepEqual(C.normalizeCustomer({}), {
  name: "নামহীন গ্রাহক", phone: "", address: "", opening_due: 0, note: "",
});
const blankWork = C.normalizeWork({}, "2026-12-29");
assert.equal(blankWork.date, "2026-12-29");
assert.equal(blankWork.service, "tractor");
assert.equal(blankWork.bill, 0);
assert.equal(blankWork.customer_id, null);
assert.deepEqual(C.normalizePayment({}, "2026-12-29"), {
  customer_id: null, date: "2026-12-29", amount: 0, note: "",
});

// ফাঁকা period রিপোর্টে শূন্য
assert.deepEqual(C.reportTotals(works, pays, () => false), {
  workCount: 0, totalBill: 0, totalPaid: 0, dueFromWorks: 0,
});

console.log("calc.test.mjs: সব হিসাব পরীক্ষা পাস ✅");
