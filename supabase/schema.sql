-- =====================================================================
-- কৃষি সেবা — Supabase schema (idempotent: বারবার চালানো যায়)
-- Supabase Dashboard → SQL Editor-এ পুরোটা paste করে Run করুন।
-- ভূমিকা: Admin (সদস্য ব্যবস্থাপনা + সব কাজ), Editor (হার বদলসহ সব
-- নিয়মিত কাজ), Reader (সব হিসাব শুধু দেখবেন — database স্তরেই
-- mutation বন্ধ)। Public visitor শুধু সেবার তালিকা ও হার দেখবেন।
-- কোনো তথ্যই mandatory নয়: সব column-এ default আছে।
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Tables ----------
create table if not exists public.members (
  email     text primary key,
  name      text not null default '',
  role      text not null default 'Editor' check (role in ('Admin','Editor','Reader')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'নামহীন গ্রাহক',
  phone       text not null default '',
  address     text not null default '',
  opening_due numeric not null default 0,
  note        text not null default '',
  rates       jsonb not null default '{}'::jsonb, -- গ্রাহকভেদে আলাদা হার {service: rate}
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.works (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  date        date not null default current_date,
  season      text not null default '',
  service     text not null default 'tractor'
              check (service in ('tractor','threshing','harvester','irrigation','ricemill','other')),
  custom_name text not null default '',
  unit        text not null default 'গণ্ডা',
  qty         numeric not null default 0,
  plots       jsonb not null default '[]'::jsonb,  -- ট্রাক্টর: [{gonda, chash}, ...]
  rate        numeric not null default 0,
  bill        numeric not null default 0,
  paid        numeric not null default 0,
  note        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.payments (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  date        date not null default current_date,
  amount      numeric not null default 0,
  note        text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.expenses (
  id         uuid primary key default gen_random_uuid(),
  date       date not null default current_date,
  category   text not null default 'অন্যান্য',
  amount     numeric not null default 0,
  season     text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.settings (
  id      int primary key default 1 check (id = 1),
  rates   jsonb not null default '{}'::jsonb,
  phone   text not null default '',
  address text not null default '',
  contact jsonb not null default '{}'::jsonb -- {whatsapp, facebook, address, contacts:[{name,phone,note}]}
);
-- আগের তৈরি settings table-এর জন্য (idempotent migration)
alter table public.settings
  add column if not exists contact jsonb not null default '{}'::jsonb;
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- প্রথম Admin (পরে Admin প্যানেল থেকে বদলানো/যোগ করা যাবে)
insert into public.members (email, name, role, is_active)
values ('monsurofficial71@gmail.com', '', 'Admin', true)
on conflict (email) do nothing;

-- ---------- বিল অটো-হিসাব (server-side, client ভুল করলেও ঠিক থাকে) ----------
create or replace function public.compute_work_bill()
returns trigger language plpgsql as $$
declare
  total_chash numeric := 0;
  p jsonb;
begin
  if new.service = 'tractor' then
    for p in select * from jsonb_array_elements(coalesce(new.plots, '[]'::jsonb))
    loop
      total_chash := total_chash
        + coalesce((p->>'gonda')::numeric, 0) * coalesce((p->>'chash')::numeric, 0);
    end loop;
    new.bill := round(total_chash * coalesce(new.rate, 0), 2);
  else
    new.bill := round(coalesce(new.qty, 0) * coalesce(new.rate, 0), 2);
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists works_compute_bill on public.works;
create trigger works_compute_bill
  before insert or update on public.works
  for each row execute function public.compute_work_bill();

-- ---------- ভূমিকা helper ----------
create or replace function public.my_role()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('email', m.email, 'name', m.name, 'role', m.role)
  from public.members m
  where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and m.is_active
  limit 1;
$$;

create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select m.role from public.members m
  where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and m.is_active
  limit 1;
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_role_name() is not null; $$;

create or replace function public.can_edit() returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_role_name() in ('Admin', 'Editor'); $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public
as $$ select public.current_role_name() = 'Admin'; $$;

-- Public: শুধু সেবার হার ও যোগাযোগ (গ্রাহকের হিসাব কখনো নয়)
create or replace function public.public_info()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('rates', s.rates, 'phone', s.phone, 'address', s.address, 'contact', s.contact)
  from public.settings s where s.id = 1;
$$;

-- ---------- সদস্য ব্যবস্থাপনা (শুধু Admin; শেষ Admin সুরক্ষিত) ----------
create or replace function public.list_members()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'email', m.email, 'name', m.name, 'role', m.role, 'is_active', m.is_active)
      order by case m.role when 'Admin' then 0 when 'Editor' then 1 else 2 end, m.email)
    from public.members m), '[]'::jsonb);
end $$;

create or replace function public.upsert_member(p_email text, p_name text, p_role text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  clean_email text := lower(trim(coalesce(p_email, '')));
  existing public.members%rowtype;
  active_admins int;
begin
  perform pg_advisory_xact_lock(hashtext('krishi_members_admin_guard'));
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  if clean_email = '' then
    raise exception 'email_required' using errcode = '22023';
  end if;
  if p_role not in ('Admin', 'Editor', 'Reader') then
    raise exception 'bad_role' using errcode = '22023';
  end if;
  select * into existing from public.members where email = clean_email;
  if found and existing.role = 'Admin' and existing.is_active and p_role <> 'Admin' then
    select count(*) into active_admins from public.members
     where is_active and role = 'Admin';
    if active_admins <= 1 then
      raise exception 'last_admin' using errcode = '23514';
    end if;
  end if;
  insert into public.members (email, name, role, is_active)
  values (clean_email, coalesce(trim(p_name), ''), p_role, true)
  on conflict (email) do update
    set name = excluded.name, role = excluded.role, is_active = true;
  return jsonb_build_object('email', clean_email, 'name', coalesce(trim(p_name), ''), 'role', p_role);
end $$;

create or replace function public.set_member_active(p_email text, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  existing public.members%rowtype;
  active_admins int;
begin
  perform pg_advisory_xact_lock(hashtext('krishi_members_admin_guard'));
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select * into existing from public.members
   where email = lower(trim(coalesce(p_email, '')));
  if not found then return; end if;
  if not p_active and existing.role = 'Admin' and existing.is_active then
    select count(*) into active_admins from public.members
     where is_active and role = 'Admin';
    if active_admins <= 1 then
      raise exception 'last_admin' using errcode = '23514';
    end if;
  end if;
  update public.members set is_active = p_active where email = existing.email;
end $$;

create or replace function public.delete_member(p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare
  existing public.members%rowtype;
  active_admins int;
begin
  perform pg_advisory_xact_lock(hashtext('krishi_members_admin_guard'));
  if not public.is_admin() then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select * into existing from public.members
   where email = lower(trim(coalesce(p_email, '')));
  if not found then return; end if;
  if existing.role = 'Admin' and existing.is_active then
    select count(*) into active_admins from public.members
     where is_active and role = 'Admin';
    if active_admins <= 1 then
      raise exception 'last_admin' using errcode = '23514';
    end if;
  end if;
  delete from public.members where email = existing.email;
end $$;

-- ---------- Row Level Security ----------
alter table public.members   enable row level security;
alter table public.customers enable row level security;
alter table public.works     enable row level security;
alter table public.payments  enable row level security;
alter table public.expenses  enable row level security;
alter table public.settings  enable row level security;

-- members: সরাসরি table access কারো নয়; শুধু উপরের RPC দিয়ে
drop policy if exists members_none on public.members;
create policy members_none on public.members for all using (false) with check (false);

-- customers / works / payments / expenses: সদস্যরা (Admin/Editor/Reader) সব দেখবেন,
-- লিখতে পারবেন শুধু Admin/Editor — Reader-এর mutation database-এই বন্ধ
do $$
declare t text;
begin
  foreach t in array array['customers', 'works', 'payments', 'expenses'] loop
    execute format('drop policy if exists %I_select on public.%I', t, t);
    execute format('drop policy if exists %I_insert on public.%I', t, t);
    execute format('drop policy if exists %I_update on public.%I', t, t);
    execute format('drop policy if exists %I_delete on public.%I', t, t);
    execute format('create policy %I_select on public.%I for select using (true)', t, t); -- সবাই Reader
    execute format('create policy %I_insert on public.%I for insert with check (public.can_edit())', t, t);
    execute format('create policy %I_update on public.%I for update using (public.can_edit()) with check (public.can_edit())', t, t);
    execute format('create policy %I_delete on public.%I for delete using (public.can_edit())', t, t);
  end loop;
end $$;

-- settings: সদস্যরা দেখবেন, Admin/Editor হার বদলাবেন; public শুধু public_info()
drop policy if exists settings_select on public.settings;
drop policy if exists settings_update on public.settings;
create policy settings_select on public.settings for select using (true);
create policy settings_update on public.settings for update
  using (public.can_edit()) with check (public.can_edit());

-- Table privilege (RLS policy-র পাশাপাশি grant-ও লাগে)
grant select, insert, update, delete on public.customers to authenticated;
grant select, insert, update, delete on public.works to authenticated;
grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select, update on public.settings to authenticated;
-- Reader = সবাই: login ছাড়াই সব হিসাব শুধু দেখা যাবে (edit নয়)
grant select on public.customers, public.works, public.payments, public.expenses, public.settings to anon;

-- ---------- Function execute অধিকার ----------
revoke all on function public.my_role() from public;
revoke all on function public.list_members() from public;
revoke all on function public.upsert_member(text, text, text) from public;
revoke all on function public.set_member_active(text, boolean) from public;
revoke all on function public.delete_member(text) from public;
grant execute on function public.public_info() to anon, authenticated;
grant execute on function public.my_role() to authenticated;
grant execute on function public.list_members() to authenticated;
grant execute on function public.upsert_member(text, text, text) to authenticated;
grant execute on function public.set_member_active(text, boolean) to authenticated;
grant execute on function public.delete_member(text) to authenticated;
