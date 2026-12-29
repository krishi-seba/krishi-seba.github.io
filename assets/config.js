/* কৃষি সেবা — Supabase config
   Deploy-এর সময় এখানে নিজের Supabase project-এর URL ও anon (publishable) key বসান।
   খালি থাকলে অ্যাপটি "ডেমো / লোকাল মোড"-এ চলবে (তথ্য শুধু এই ব্রাউজারেই থাকবে,
   অন্য কারো সঙ্গে share হবে না) — design দেখার জন্য।
   সতর্কতা: service_role / secret key কখনো এখানে বসাবেন না। anon key public,
   আসল সুরক্ষা database-এর RLS নিয়মে। */
window.KRISHI_CONFIG = {
  supabaseUrl: "",      // যেমন: "https://xxxxxxxxxxxx.supabase.co"
  supabaseAnonKey: "",  // যেমন: "sb_publishable_..." বা anon JWT
};
