-- ════════════════════════════════════════════════════════════════════════
-- Shatir — core schema (profiles, economy, progress, subscriptions, majors)
--
-- Security model
--   • Every table has Row Level Security ON.
--   • Students may READ their own rows. They may only UPDATE harmless profile
--     columns (name, avatar, settings, plan …) through column grants.
--   • Anything that is worth cheating for (XP, gems, hearts, streak, progress,
--     subscription, league) is written ONLY by SECURITY DEFINER functions that
--     recompute the result on the server. The client never sends a gem count.
--   • Admin power comes from profiles.is_admin, which no client can set.
-- Times are timestamptz (UTC). "Day" means the calendar day in Asia/Baghdad.
-- ════════════════════════════════════════════════════════════════════════

create extension if not exists pg_trgm with schema extensions;

-- ───────────── helpers ─────────────
create or replace function public.bg_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Baghdad')::date $$;

-- Saturday that starts the Iraqi week containing d
create or replace function public.week_start(d date) returns date
language sql immutable set search_path = '' as $$ select d - ((extract(dow from d)::int + 1) % 7) $$;

-- Arabic-aware normalisation used to match majors typed by different students
create or replace function public.norm_ar(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        translate(lower(coalesce(t, '')), 'أإآٱىةؤئ', 'ااااييهوي'),
        '[ًٌٍَُِّْـ]', '', 'g'),              -- tashkeel + tatweel
      '(^|\s)ال', '\1', 'g'),                  -- leading "ال" of every word
    '[^a-z0-9\u0621-\u064a]+', ' ', 'g'))    -- punctuation → space
$$;

-- ───────────── majors (university) ─────────────
create table public.majors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  norm text not null unique,
  approved boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index majors_norm_trgm on public.majors using gin (norm extensions.gin_trgm_ops);
alter table public.majors enable row level security;
create policy "majors readable" on public.majors for select to authenticated using (approved);

-- ───────────── profiles ─────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 40),
  avatar text not null default 'color:#6c4cf1' check (char_length(avatar) <= 300),
  role text check (role in ('school', 'university')),
  stage text check (stage in ('mid3', 'prep4', 'prep5', 'prep6')),
  branch text check (branch in ('scientific', 'applied', 'literary')),
  subject text not null default 'arabic' check (char_length(subject) <= 40),
  major_id uuid references public.majors(id) on delete set null,
  daily_goal int not null default 10 check (daily_goal in (5, 10, 15, 20)),
  streak_goal int check (streak_goal in (7, 14, 30, 50)),
  onboarding jsonb not null default '{}' check (octet_length(onboarding::text) < 2000),
  settings jsonb not null default '{}' check (octet_length(settings::text) < 2000),
  plan jsonb not null default '{}' check (octet_length(plan::text) < 20000),
  onboarded boolean not null default false,
  is_admin boolean not null default false,
  banned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_stage on public.profiles (stage);
create index profiles_major on public.profiles (major_id);
alter table public.profiles enable row level security;
create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and not banned) with check (id = (select auth.uid()));
-- column-level: a student can never touch is_admin / banned / major_id / ids
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, avatar, role, stage, branch, subject, daily_goal, streak_goal, onboarding, settings, plan, onboarded)
  on public.profiles to authenticated;

-- ───────────── wallet (all game economy, server-written only) ─────────────
create table public.wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp bigint not null default 0 check (xp >= 0),
  gems int not null default 500 check (gems >= 0),
  hearts int not null default 5 check (hearts between 0 and 5),
  hearts_at timestamptz,
  unlimited_until timestamptz,
  xp_boost_until timestamptz,
  streak int not null default 0,
  longest_streak int not null default 0,
  last_active_day date,
  freezes int not null default 0 check (freezes between 0 and 2),
  lost_streak jsonb,
  lessons_done int not null default 0,
  perfect_lessons int not null default 0,
  today jsonb not null default '{}',
  monthly jsonb not null default '{}',
  legendary text[] not null default '{}',
  league_tier int not null default 0 check (league_tier between 0 and 9),
  league_note text,
  updated_at timestamptz not null default now()
);
alter table public.wallets enable row level security;
create policy "own wallet read" on public.wallets for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.wallets from anon, authenticated;

-- ───────────── progress (node completions) ─────────────
create table public.progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id text not null check (node_id ~ '^[a-z0-9_-]{1,100}$'),
  count int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, node_id)
);
alter table public.progress enable row level security;
create policy "own progress read" on public.progress for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.progress from anon, authenticated;

-- ───────────── subscriptions ─────────────
create table public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null default 'free' check (tier in ('free', 'super', 'max')),
  until timestamptz,
  plan text check (plan in ('super_1m', 'max_1m', 'max_2m')),
  trial_used boolean not null default false,
  source text check (source in ('trial', 'admin', 'payment')),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create policy "own sub read" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));
revoke insert, update, delete on public.subscriptions from anon, authenticated;

create or replace function public.tier_of(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when s.tier <> 'free' and s.until > now() then s.tier else 'free' end
                   from public.subscriptions s where s.user_id = uid), 'free')
$$;

-- ───────────── lesson sessions + XP ledger (anti-cheat & audit) ─────────────
create table public.lesson_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  node_id text not null,
  kind text not null check (kind in ('lesson', 'review', 'practice', 'legend', 'jump', 'exam', 'daily', 'mistakes', 'uni')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  result jsonb
);
create index lesson_sessions_user_time on public.lesson_sessions (user_id, started_at desc);
alter table public.lesson_sessions enable row level security;   -- no policies: functions only

create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount int not null,
  reason text not null,
  created_at timestamptz not null default now()
);
create index xp_events_user_time on public.xp_events (user_id, created_at desc);
alter table public.xp_events enable row level security;          -- no policies: functions/admin only

-- ───────────── admin helpers ─────────────
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin and not p.banned from public.profiles p where p.id = auth.uid()), false)
$$;

create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null,
  target uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.admin_actions enable row level security;
create policy "admins read log" on public.admin_actions for select to authenticated using ((select public.is_admin()));

-- ───────────── new user → profile + wallet + free subscription ─────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.wallets (user_id) values (new.id) on conflict do nothing;
  insert into public.subscriptions (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
