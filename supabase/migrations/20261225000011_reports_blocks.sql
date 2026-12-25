-- What the app stores ask for wherever students see each other or AI text: report, block, a filter for names, and a place where the
-- owner answers reports. Safe to run more than once.

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('ai', 'student')),
  target uuid references auth.users(id) on delete cascade,
  detail text not null default '' check (char_length(detail) <= 2000),
  created_at timestamptz not null default now(),
  handled_at timestamptz);
create index if not exists reports_open on public.reports (created_at desc) where handled_at is null;
create index if not exists reports_by on public.reports (reporter, created_at);
create index if not exists reports_target on public.reports (target);
alter table public.reports enable row level security; -- no rules: only the functions below reach it
revoke all on public.reports from anon, authenticated;

create table if not exists public.blocks (
  user_id uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked));
create index if not exists blocks_blocked on public.blocks (blocked);
alter table public.blocks enable row level security;
revoke all on public.blocks from anon, authenticated;

create or replace function public.report_content(p_kind text, p_target uuid default null, p_detail text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  if p_kind = 'student' and (p_target is null or p_target = uid) then raise exception 'bad target'; end if;
  if (select count(*) from public.reports where reporter = uid and created_at > now() - interval '1 day') >= 30 then raise exception 'limit'; end if;
  insert into public.reports (reporter, kind, target, detail) values (uid, p_kind, case when p_kind = 'student' then p_target end, left(coalesce(p_detail, ''), 2000));
end $$;

create or replace function public.block_student(p_target uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  if p_target is null or p_target = uid then raise exception 'bad target'; end if;
  if not p_on then delete from public.blocks where user_id = uid and blocked = p_target; return; end if;
  if (select count(*) from public.blocks where user_id = uid) >= 500 then raise exception 'limit'; end if;
  insert into public.blocks (user_id, blocked) values (uid, p_target) on conflict do nothing;
end $$;

-- ───────────── names ─────────────
-- A short list of plain insults (whole words), links and phone numbers. A refused name becomes empty, and the boards then show «طالب».
create or replace function public.name_ok(p text) returns boolean
language sql immutable set search_path = '' as $$
  select not (
    translate(lower(coalesce(p, '')), 'أإآىةـ', 'اااهه') ~ '(^|[^[:alpha:]])(كس|كسمك|كسختك|طيز|طيزك|زب|زبي|عير|عيري|قحبه|كحبه|شرموطه|شرموط|منيوك|منيوج|نيج|نيك|انيجك|انيكك|خنيث|ديوث|كواد|قواد|سكس|porn|sex|fuck|fucker|fucking|shit|bitch|dick|pussy|cunt|nigger|nigga|faggot|whore|slut)([^[:alpha:]]|$)'
    or coalesce(p, '') ~* '(https?:|www\.|t\.me|\.com|@)' or coalesce(p, '') ~ '([0-9٠-٩][ -]?){7,}')
$$;
create or replace function public.clean_name() returns trigger
language plpgsql set search_path = '' as $$ begin if not public.name_ok(new.display_name) then new.display_name := ''; end if; return new; end $$;
drop trigger if exists profiles_clean_name on public.profiles;
create trigger profiles_clean_name before insert or update of display_name on public.profiles for each row execute function public.clean_name();

-- ───────────── boards: the same as before, plus who is who (to report or block), and blocked students without name or photo ─────────────
create or replace function public.get_league() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); wk date := public.week_start(public.bg_today()); g uuid; w public.wallets; c text;
begin
  perform public.assert_active(uid);
  select * into w from public.wallets where user_id = uid;
  c := public.cohort_of(uid);
  select group_id into g from public.league_members where user_id = uid and week_start = wk;
  return jsonb_build_object(
    'tier', w.league_tier, 'cohort', c, 'week_start', wk,
    'week_ends', (wk + 7)::timestamp at time zone 'Asia/Baghdad',
    'unlocked', w.lessons_done >= 3,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('me', m.user_id = uid, 'id', m.user_id, 'blocked', b.blocked is not null,
        'name', case when b.blocked is null then coalesce(nullif(p.display_name, ''), 'طالب') else 'طالب محظور' end,
        'avatar', case when b.blocked is null then p.avatar else '' end, 'xp', m.xp) order by m.xp desc, m.updated_at)
      from public.league_members m join public.profiles p on p.id = m.user_id
      join auth.users u on u.id = m.user_id
      left join public.blocks b on b.user_id = uid and b.blocked = m.user_id
      where m.group_id = g and not p.banned and (not u.is_anonymous or m.user_id = uid)), '[]'));
end $$;

create or replace function public.get_cohort_board() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); wk date := public.week_start(public.bg_today()); c text := public.cohort_of(uid);
begin
  perform public.assert_active(uid);
  if c is null then return jsonb_build_object('cohort', null, 'rows', '[]'::jsonb); end if;
  return (
    with ranked as (
      select m.user_id, m.xp, rank() over (order by m.xp desc) as r
      from public.league_members m join public.profiles p on p.id = m.user_id join auth.users u on u.id = m.user_id
      where m.week_start = wk and m.cohort = c and not p.banned and not u.is_anonymous)
    select jsonb_build_object(
      'cohort', c,
      'label', case when c like 'stage:%' then substr(c, 7) else (select name from public.majors where id = substr(c, 7)::uuid) end,
      'total', (select count(*) from ranked),
      'my_rank', (select r from ranked where user_id = uid),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', x.r, 'me', x.user_id = uid, 'id', x.user_id, 'blocked', b.blocked is not null,
          'name', case when b.blocked is null then coalesce(nullif(p.display_name, ''), 'طالب') else 'طالب محظور' end,
          'avatar', case when b.blocked is null then p.avatar else '' end, 'xp', x.xp) order by x.r)
        from (select * from ranked order by r limit 50) x join public.profiles p on p.id = x.user_id
        left join public.blocks b on b.user_id = uid and b.blocked = x.user_id), '[]')));
end $$;

-- ───────────── dashboard ─────────────
create or replace function public.admin_reports() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
    select r.id, r.kind, r.detail, r.created_at, r.target, p.display_name as name, p.avatar, p.banned
    from public.reports r left join public.profiles p on p.id = r.target
    where r.handled_at is null order by r.created_at desc limit 200) x), '[]');
end $$;
-- p_do: 'done' (nothing wrong), 'clean' (remove the name and the photo), 'ban' (stop the account). It closes every open report about the same student.
create or replace function public.admin_handle_report(p_id bigint, p_do text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if p_do not in ('done', 'clean', 'ban') then raise exception 'bad action'; end if;
  select * into r from public.reports where id = p_id; if r.id is null then raise exception 'no report'; end if;
  if p_do <> 'done' and r.target is null then raise exception 'no student'; end if;
  if p_do <> 'done' then update public.profiles set display_name = '', avatar = 'color:#6c4cf1' where id = r.target; end if;
  if p_do = 'ban' then perform public.admin_set_banned(r.target, true); end if;
  update public.reports set handled_at = now() where handled_at is null and (id = p_id or (r.target is not null and target = r.target));
  perform public.admin_log('report_' || p_do, r.target, jsonb_build_object('report', p_id));
end $$;

revoke execute on function public.report_content(text, uuid, text), public.block_student(uuid, boolean), public.get_league(), public.get_cohort_board(), public.admin_reports(), public.admin_handle_report(bigint, text), public.clean_name() from public, anon;
revoke execute on function public.clean_name() from authenticated;
grant execute on function public.report_content(text, uuid, text), public.block_student(uuid, boolean), public.get_league(), public.get_cohort_board(), public.admin_reports(), public.admin_handle_report(bigint, text), public.name_ok(text) to authenticated;
