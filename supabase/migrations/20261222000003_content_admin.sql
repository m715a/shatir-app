-- ════════════════════════════════════════════════════════════════════════
-- Shatir — admin-managed content, university materials, storage, admin RPCs
-- ════════════════════════════════════════════════════════════════════════

-- ───────────── content added from the dashboard ─────────────
-- Extra subjects (the built-in ones live in the app code; these are added by admins)
create table public.content_subjects (
  key text primary key check (key ~ '^[a-z0-9_]{2,30}$'),
  title text not null check (char_length(title) between 2 and 40),
  icon text not null default '📘' check (char_length(icon) <= 4),
  color text not null default '#6c4cf1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  stages text[] not null default '{}',
  branches text[] not null default '{}',          -- empty = every branch
  published boolean not null default false,
  created_at timestamptz not null default now()
);

-- Units for any subject (built-in key like "physics" or a custom key) in a stage
create table public.content_units (
  id uuid primary key default gen_random_uuid(),
  stage text not null check (stage in ('mid3', 'prep4', 'prep5', 'prep6')),
  branch text check (branch in ('scientific', 'applied', 'literary')),   -- null = every branch
  subject_key text not null check (subject_key ~ '^[a-z0-9_]{2,30}$'),
  title text not null check (char_length(title) between 2 and 80),
  rule text not null default '' check (char_length(rule) <= 4000),       -- the explanation shown in the guidebook
  position int not null default 0,
  published boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index content_units_lookup on public.content_units (stage, subject_key, position);

create table public.content_questions (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.content_units(id) on delete cascade,
  prompt text not null check (char_length(prompt) between 3 and 500),
  options text[] not null check (array_length(options, 1) between 2 and 6),
  answer int not null,
  explain text not null default '' check (char_length(explain) <= 1000),
  position int not null default 0,
  created_at timestamptz not null default now(),
  check (answer >= 0 and answer < array_length(options, 1))
);
create index content_questions_unit on public.content_questions (unit_id, position);

alter table public.content_subjects enable row level security;
alter table public.content_units enable row level security;
alter table public.content_questions enable row level security;
create policy "read published subjects" on public.content_subjects for select to authenticated using (published or (select public.is_admin()));
create policy "read published units" on public.content_units for select to authenticated using (published or (select public.is_admin()));
create policy "read questions of published units" on public.content_questions for select to authenticated
  using ((select public.is_admin()) or exists (select 1 from public.content_units u where u.id = unit_id and u.published));
create policy "admins write subjects" on public.content_subjects for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins write units" on public.content_units for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins write questions" on public.content_questions for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create trigger content_units_touch before update on public.content_units for each row execute function public.touch_updated_at();

-- ───────────── university: a student's own subjects ─────────────
create table public.uni_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  data jsonb not null default '{}' check (octet_length(data::text) < 3000000),   -- uploads meta, units, reading plan
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index uni_subjects_user on public.uni_subjects (user_id);
alter table public.uni_subjects enable row level security;
create policy "own uni subjects" on public.uni_subjects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger uni_subjects_touch before update on public.uni_subjects for each row execute function public.touch_updated_at();
create or replace function public.limit_uni_subjects() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.uni_subjects where user_id = new.user_id) >= 40 then raise exception 'subject limit reached'; end if;
  return new;
end $$;
create trigger uni_subjects_limit before insert on public.uni_subjects for each row execute function public.limit_uni_subjects();

-- ───────────── storage ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 1048576, array['image/jpeg', 'image/png', 'image/webp']),
  ('materials', 'materials', false, 26214400, array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
     'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/markdown'])
on conflict (id) do nothing;

-- files live under "<user id>/…": a student can only touch their own folder
create policy "avatar owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar owner update" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatar owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "materials owner read" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "materials owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "materials owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ───────────── admin RPCs (each checks is_admin and is logged) ─────────────
create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if not public.is_admin() then raise exception 'admins only'; end if; end $$;

create or replace function public.admin_log(p_action text, p_target uuid, p_details jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_actions (admin_id, action, target, details) values (auth.uid(), p_action, p_target, coalesce(p_details, '{}'))
$$;

create or replace function public.admin_stats() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d date := public.bg_today();
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'users', (select count(*) from auth.users),
    'accounts', (select count(*) from auth.users where not is_anonymous),
    'active_today', (select count(*) from public.wallets where last_active_day = d),
    'active_week', (select count(*) from public.wallets where last_active_day > d - 7),
    'lessons_today', (select count(*) from public.lesson_sessions where completed_at >= (d::timestamp at time zone 'Asia/Baghdad')),
    'subscribers', (select jsonb_object_agg(t, n) from (select public.tier_of(user_id) t, count(*) n from public.subscriptions group by 1) x),
    'by_stage', (select coalesce(jsonb_object_agg(coalesce(stage, role, 'غير محدد'), n), '{}') from (select stage, role, count(*) n from public.profiles group by 1, 2) x),
    'majors', (select count(*) from public.majors),
    'content_units', (select count(*) from public.content_units),
    'content_questions', (select count(*) from public.content_questions),
    'signups_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'n', n) order by day), '[]') from (
        select (created_at at time zone 'Asia/Baghdad')::date as day, count(*) as n from auth.users
        where created_at > now() - interval '14 days' group by 1) x));
end $$;

create or replace function public.admin_users(q text default '', p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, is_anonymous boolean, display_name text, avatar text, role text, stage text, branch text,
  major text, xp bigint, gems int, streak int, lessons_done int, last_active_day date, tier text, sub_until timestamptz,
  is_admin boolean, banned boolean, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query
  select u.id, u.email::text, u.is_anonymous, p.display_name, p.avatar, p.role, p.stage, p.branch, m.name, w.xp, w.gems, w.streak,
         w.lessons_done, w.last_active_day, public.tier_of(u.id), s.until, p.is_admin, p.banned, u.created_at
  from auth.users u join public.profiles p on p.id = u.id join public.wallets w on w.user_id = u.id
  left join public.subscriptions s on s.user_id = u.id left join public.majors m on m.id = p.major_id
  where coalesce(q, '') = '' or u.email ilike '%' || q || '%' or p.display_name ilike '%' || q || '%' or u.id::text = q
  order by u.created_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end $$;

create or replace function public.admin_adjust_gems(p_user uuid, p_delta int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if abs(p_delta) > 100000 then raise exception 'too large'; end if;
  update public.wallets set gems = greatest(0, gems + p_delta), updated_at = now() where user_id = p_user;
  perform public.admin_log('adjust_gems', p_user, jsonb_build_object('delta', p_delta));
end $$;

create or replace function public.admin_set_subscription(p_user uuid, p_tier text, p_days int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_tier not in ('free', 'super', 'max') or p_days < 0 or p_days > 730 then raise exception 'bad input'; end if;
  update public.subscriptions set tier = p_tier,
    until = case when p_tier = 'free' then null else now() + make_interval(days => p_days) end,
    source = 'admin', updated_at = now() where user_id = p_user;
  perform public.admin_log('set_subscription', p_user, jsonb_build_object('tier', p_tier, 'days', p_days));
end $$;

create or replace function public.admin_set_banned(p_user uuid, p_banned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_user = auth.uid() then raise exception 'cannot ban yourself'; end if;
  update public.profiles set banned = p_banned where id = p_user;
  perform public.admin_log(case when p_banned then 'ban' else 'unban' end, p_user, null);
end $$;

create or replace function public.admin_set_admin(p_user uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_user = auth.uid() and not p_admin then raise exception 'cannot remove your own admin role'; end if;
  if (select is_anonymous from auth.users where id = p_user) then raise exception 'guest accounts cannot be admins'; end if;
  update public.profiles set is_admin = p_admin where id = p_user;
  perform public.admin_log(case when p_admin then 'grant_admin' else 'revoke_admin' end, p_user, null);
end $$;

create or replace function public.admin_majors() returns table (id uuid, name text, approved boolean, students bigint, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query select m.id, m.name, m.approved, (select count(*) from public.profiles p where p.major_id = m.id), m.created_at
  from public.majors m order by 4 desc, m.name;
end $$;

create or replace function public.admin_update_major(p_id uuid, p_name text, p_approved boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  update public.majors set name = btrim(p_name), norm = public.norm_ar(p_name), approved = p_approved where id = p_id;
  perform public.admin_log('update_major', p_id, jsonb_build_object('name', p_name, 'approved', p_approved));
end $$;

-- merge a duplicate major into the right one: students move over, their week's league rows follow
create or replace function public.admin_merge_majors(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if p_from = p_into then raise exception 'same major'; end if;
  update public.profiles set major_id = p_into where major_id = p_from;
  update public.league_members set cohort = 'major:' || p_into where cohort = 'major:' || p_from;
  update public.league_groups set cohort = 'major:' || p_into where cohort = 'major:' || p_from;
  delete from public.majors where id = p_from;
  perform public.admin_log('merge_majors', p_into, jsonb_build_object('from', p_from));
end $$;

create or replace function public.admin_recent_actions(p_limit int default 50) returns setof public.admin_actions
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return query select * from public.admin_actions order by created_at desc limit least(p_limit, 200);
end $$;

-- ───────────── grants ─────────────
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.assert_admin(), public.admin_log(text, uuid, jsonb), public.limit_uni_subjects() from authenticated;
grant execute on function public.admin_stats(), public.admin_users(text, int, int), public.admin_adjust_gems(uuid, int),
  public.admin_set_subscription(uuid, text, int), public.admin_set_banned(uuid, boolean), public.admin_set_admin(uuid, boolean),
  public.admin_majors(), public.admin_update_major(uuid, text, boolean), public.admin_merge_majors(uuid, uuid),
  public.admin_recent_actions(int)
to authenticated;   -- every one of them checks is_admin() first
