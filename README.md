# কৃষি সেবা — আধুনিক কৃষির বিশ্বস্ত সঙ্গী

ট্রাক্টর, মাড়াই, হারভেস্টার, সেচ, রাইস মিল ও অন্যান্য সেবার হিসাব রাখার
ওয়েবসাইট। গ্রাহক, কাজ, জমা, বকেয়া, বিল (PDF/Print/Share) ও রিপোর্ট —
Admin / Editor / Reader ভূমিকাসহ। **কোনো তথ্যই mandatory নয়** —
সব ফর্ম ফাঁকা রেখেও সেভ করা যায়।

- **Frontend:** static site (HTML/CSS/JS, build লাগে না) — GitHub Pages-এ চলে।
- **Database:** Supabase (Postgres + Auth + RLS)। Editor/Reader সবাই একই
  হিসাব দেখবেন; Reader database স্তরেই read-only।
- Supabase config না বসালে **ডেমো/লোকাল মোড** চলবে (তথ্য শুধু ওই
  ব্রাউজারে, উপরে সতর্কবার্তাসহ) — design দেখার জন্য।

## ফাইল

| ফাইল | কাজ |
|---|---|
| `index.html`, `assets/` | ওয়েবসাইট (logo, styles, calc, app) |
| `assets/config.js` | Supabase URL + anon key বসানোর জায়গা |
| `assets/calc.js` | হিসাবের সূত্র (ট্রাক্টর গণ্ডা×চাষ, বকেয়া ইত্যাদি) |
| `supabase/schema.sql` | পুরো database schema + RLS + RPC (idempotent) |
| `supabase/functions/admin-create-user/` | Admin সদস্যের পাসওয়ার্ড বসানোর Edge Function |
| `tests/calc.test.mjs` | হিসাব পরীক্ষা (`node tests/calc.test.mjs`) |
| `.github/workflows/deploy.yml` | GitHub Pages deploy |

## Deploy checklist (ক্রম অনুযায়ী)

### ১. Supabase project
1. [supabase.com](https://supabase.com)-এ নতুন project খুলুন (নাম: `krishi-seba`)।
2. **SQL Editor** → `supabase/schema.sql`-এর পুরোটা paste করে **Run** করুন।
   এতে table, RLS, RPC ও প্রথম Admin (`monsurofficial71@gmail.com`) তৈরি হবে।
3. **Authentication → Users → Add user**: প্রথম Admin-এর ইমেইল
   `monsurofficial71@gmail.com` ও নিজের পাসওয়ার্ড দিয়ে user তৈরি করুন
   (Auto Confirm User চালু রাখুন)।
4. **Authentication → Providers → Email**: “Allow new users to sign up”
   **বন্ধ** করুন — ওয়েবসাইটে sign-up নেই, সদস্য শুধু Admin যোগ করবেন।
5. **Authentication → URL Configuration**: Site URL-এ পরে GitHub Pages
   লিংকটি বসান।
6. (সুপারিশ) Edge Function deploy করুন, যাতে Admin ওয়েবসাইট থেকেই
   সদস্যের পাসওয়ার্ড বসাতে পারেন:
   ```bash
   supabase link --project-ref <project-ref>
   supabase functions deploy admin-create-user
   ```
   Function না থাকলে বিকল্প: প্রতিটি সদস্যের Auth user Dashboard থেকে
   (ধাপ ৩-এর মতো) তৈরি করে, ওয়েবসাইটে শুধু ইমেইল+ভূমিকা যোগ করা।

### ২. Config বসানো
7. Supabase **Settings → API** থেকে Project URL ও **anon/publishable key**
   নিয়ে `assets/config.js`-এ বসান।
   ⚠️ `service_role`/secret key কখনো এখানে বা GitHub-এ বসাবেন না।

### ৩. GitHub Pages
8. GitHub-এ repository খুলুন — সুপারিশ: organization `krishi-seba` হলে
   repo নাম `krishi-seba.github.io` (লিংক হবে
   `https://krishi-seba.github.io/`); সাধারণ repo হলে নাম `krishi-seba`
   (লিংক `https://<username>.github.io/krishi-seba/`)।
   Static site বলে দুই ক্ষেত্রেই code বদলাতে হবে না (relative path)।
9. এই folder-এর সব ফাইল `main` branch-এ push করুন।
10. Repo **Settings → Pages → Build and deployment → Source:
    GitHub Actions** বেছে নিন। Push হলেই workflow deploy করবে।
11. Deploy শেষে লিংকটি Supabase-এর Site URL-এ (ধাপ ৫) বসান।

### ৪. প্রথম ব্যবহার যাচাই
12. লিংক খুলে দেখুন: public পেজে সেবার তালিকা দেখা যাচ্ছে, গ্রাহকের
    হিসাব দেখা যাচ্ছে না।
13. Admin ইমেইল/পাসওয়ার্ডে লগইন করে সেটিংসে সেবার হার বসান,
    একজন Editor ও একজন Reader যোগ করে পাসওয়ার্ড বসান।
14. Editor দিয়ে গ্রাহক ও ট্রাক্টর কাজ (একাধিক জমি) যোগ করে বিল দেখুন;
    Reader দিয়ে লগইন করে দেখুন সব হিসাব দেখা যায় কিন্তু এডিট করা যায় না।
15. ফাঁকা গ্রাহক ও ফাঁকা কাজ সেভ করে দেখুন — দুটোই সেভ হওয়ার কথা।
16. বিলের PDF/Print ও Share ফোনে পরীক্ষা করুন।

## ভূমিকা

| ভূমিকা | পারবেন |
|---|---|
| **Admin** | সদস্য যোগ/বদল/বন্ধ/মোছা + পাসওয়ার্ড বসানো, সব নিয়মিত কাজ |
| **Editor** | গ্রাহক, কাজ, জমা, নোট, হার/দাম বদল, বিল, রিপোর্ট |
| **Reader** | সব হিসাব শুধু দেখা (database-এই mutation বন্ধ) |
| **Public** | শুধু সেবার তালিকা ও বসানো হার |

শেষ সক্রিয় Admin-কে বন্ধ/মোছা/ভূমিকা-বদল করা যায় না (database guard)।
