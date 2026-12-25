-- ════════════════════════════════════════════════════════════════════════
-- AI quotas, first-party behaviour events, learner signals, card-only trials.
-- Same rules as before: RLS on, no direct writes, every function checks the caller.
-- ════════════════════════════════════════════════════════════════════════

-- ───────────── AI quota (one row per student, day and task) ─────────────
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default public.bg_today(),
  task text not null,
  n int not null default 0,
  primary key (user_id, day, task)
);
create index if not exists ai_usage_day on public.ai_usage (day);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Takes one unit of today's allowance. Called by the app server with the student's own session, before the provider is called.
create or replace function public.ai_take(p_task text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t text; lim int; used int; r text; guest boolean;
begin
  perform public.assert_active(uid);
  t := public.tier_of(uid);
  lim := case p_task
    when 'study'     then case t when 'max' then 150 when 'super' then 40 else 10 end
    when 'questions' then case t when 'max' then 60  when 'super' then 20 else 6 end
    when 'explain'   then case t when 'max' then 150 when 'super' then 15 else 3 end
    when 'grade'     then case t when 'max' then 100 when 'super' then 30 else 6 end
    when 'placement' then 6
    when 'coach'     then 3
    when 'admin'     then case when public.is_admin() then 30 else 0 end
    else null end;
  if lim is null then raise exception 'bad task'; end if;
  select is_anonymous into guest from auth.users where id = uid;
  -- the whole app may not pass 4000 requests a day, guests together may not pass 1000
  if (select coalesce(sum(n), 0) from public.ai_usage where day = public.bg_today()) >= 4000 then return jsonb_build_object('ok', false, 'why', 'busy'); end if;
  if guest and (select coalesce(sum(a.n), 0) from public.ai_usage a join auth.users u on u.id = a.user_id where a.day = public.bg_today() and u.is_anonymous) >= 1000 then
    return jsonb_build_object('ok', false, 'why', 'busy'); end if;
  insert into public.ai_usage as a (user_id, task, n) values (uid, p_task, 1)
    on conflict (user_id, day, task) do update set n = a.n + 1 where a.n < lim
    returning a.n into used;
  if used is null or lim = 0 then return jsonb_build_object('ok', false, 'why', 'limit', 'limit', lim, 'tier', t); end if;
  select role into r from public.profiles where id = uid;
  return jsonb_build_object('ok', true, 'left', lim - used, 'tier', t, 'role', r);
end $$;

-- ───────────── behaviour events (no names, no text typed by the student) ─────────────
create table if not exists public.events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  props jsonb not null default '{}',
  at timestamptz not null default now()
);
create index if not exists events_user_at on public.events (user_id, at desc);
create index if not exists events_name_at on public.events (name, at desc);
alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;

create or replace function public.log_events(p_events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 40 then raise exception 'bad events'; end if;
  if (select count(*) from public.events where user_id = uid and at > now() - interval '1 day') >= 1500 then return; end if;
  insert into public.events (user_id, name, props, at)
  select uid, e->>'n', coalesce(e->'p', '{}'),
         -- "ago" is seconds before now, so a wrong clock on the phone cannot move events in time
         now() - make_interval(secs => least(greatest(coalesce((e->>'ago')::numeric, 0), 0), 86400)::double precision)
  from jsonb_array_elements(p_events) e
  where e->>'n' ~ '^[a-z_]{2,30}$' and pg_column_size(coalesce(e->'p', '{}')) <= 700
    and jsonb_typeof(coalesce(e->'p', '{}')) = 'object';
end $$;

-- ───────────── learner signals: the small summary the app adapts to ─────────────
create table if not exists public.learner_signals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.learner_signals enable row level security;
revoke all on public.learner_signals from anon, authenticated;
grant select on public.learner_signals to authenticated;
drop policy if exists "own signals read" on public.learner_signals;
create policy "own signals read" on public.learner_signals for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.save_signals(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  if jsonb_typeof(p) <> 'object' or pg_column_size(p) > 12000 then raise exception 'bad signals'; end if;
  insert into public.learner_signals (user_id, data) values (uid, p)
  on conflict (user_id) do update set data = excluded.data, updated_at = now();
end $$;

-- the student turned personalisation off: forget what was collected
create or replace function public.forget_behavior() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'sign in first'; end if;
  delete from public.events where user_id = uid;
  delete from public.learner_signals where user_id = uid;
end $$;

-- ───────────── what the owner sees ─────────────
create or replace function public.admin_insights(p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => least(greatest(p_days, 1), 90));
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'days', least(greatest(p_days, 1), 90),
    'people', (select count(distinct user_id) from public.events where at > since),
    'onboarding', (select coalesce(jsonb_agg(jsonb_build_object('step', step, 'n', n) order by ord), '[]') from (
        select props->>'step' as step, min((props->>'i')::int) as ord, count(distinct user_id) as n
        from public.events where name = 'onb_step' and at > since and props->>'i' ~ '^\d{1,2}$' group by 1) x),
    'funnel', (select jsonb_build_object(
        'opened', count(distinct user_id) filter (where name = 'onb_step'),
        'registered', count(distinct user_id) filter (where name = 'onb_done'),
        'placed', count(distinct user_id) filter (where name = 'place_done'),
        'started', count(distinct user_id) filter (where name = 'lesson_start'),
        'finished', count(distinct user_id) filter (where name = 'lesson_done')) from public.events where at > since),
    -- of the students who joined in the window and had time to return, how many did
    'retention', (with joined as (select id, (created_at at time zone 'Asia/Baghdad')::date as d from auth.users where created_at > since),
        act as (select distinct user_id, (at at time zone 'Asia/Baghdad')::date as d from public.events where at > since)
        select jsonb_build_object(
          'd1_base', count(*) filter (where j.d <= public.bg_today() - 1),
          'd1', count(*) filter (where exists (select 1 from act where act.user_id = j.id and act.d = j.d + 1)),
          'd7_base', count(*) filter (where j.d <= public.bg_today() - 7),
          'd7', count(*) filter (where j.d <= public.bg_today() - 7 and exists (select 1 from act where act.user_id = j.id and act.d between j.d + 1 and j.d + 7))) from joined j),
    'quits', (select coalesce(jsonb_agg(jsonb_build_object('q', q, 'n', n) order by q), '[]') from (
        select least((props->>'at')::int, 20) as q, count(*) as n from public.events
        where name = 'lesson_quit' and at > since and props->>'at' ~ '^\d{1,3}$' group by 1) x),
    'kinds', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'n', n, 'right', r, 'ms', ms) order by n desc), '[]') from (
        select k.key as kind, sum((k.value->>0)::int) as n, sum((k.value->>1)::int) as r, round(sum((k.value->>2)::numeric) / greatest(sum((k.value->>0)::int), 1)) as ms
        from public.events e, jsonb_each(case when jsonb_typeof(e.props->'kinds') = 'object' then e.props->'kinds' else '{}' end) k
        where e.name in ('lesson_done', 'lesson_quit') and e.at > since and jsonb_typeof(k.value) = 'array'
          and k.value->>0 ~ '^\d{1,4}$' and k.value->>1 ~ '^\d{1,4}$' and k.value->>2 ~ '^\d{1,9}$' group by 1) x),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h), '[]') from (
        select extract(hour from completed_at at time zone 'Asia/Baghdad')::int as h, count(*) as n
        from public.lesson_sessions where completed_at > since group by 1) x),
    'screens', (select coalesce(jsonb_agg(jsonb_build_object('path', path, 'views', v, 'people', p, 'secs', s, 'exits', ex) order by v desc), '[]') from (
        select props->>'path' as path, count(*) as v, count(distinct user_id) as p,
               round(avg(least((props->>'s')::numeric, 1800))) as s, count(*) filter (where props->>'last' = 'true') as ex
        from public.events where name = 'screen' and at > since and props->>'s' ~ '^\d{1,6}$' and length(props->>'path') < 40 group by 1 order by 2 desc limit 20) x),
    'reads', (select jsonb_build_object('n', count(*), 'people', count(distinct user_id)) from public.events where name = 'lesson_done' and at > since and props->>'calm' = 'true'),
    'ai', (select coalesce(jsonb_object_agg(task, n), '{}') from (select task, sum(n) as n from public.ai_usage where day > public.bg_today() - 14 group by 1) x));
end $$;

create or replace function public.admin_user_behavior(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return jsonb_build_object(
    'signals', (select data from public.learner_signals where user_id = p_user),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('n', name, 'p', props, 'at', at) order by at desc), '[]')
               from (select name, props, at from public.events where user_id = p_user order by at desc limit 60) x));
end $$;

-- ───────────── trials: only with a card, through the payment provider ─────────────
-- The payment provider holds the card and charges it. This database only stores what the provider's signed webhook reports.
alter table public.subscriptions add column if not exists renews boolean not null default false;
alter table public.subscriptions add column if not exists provider_ref text;
create table if not exists public.billing_events (
  id text primary key,                       -- the provider's event id: the same event is never applied twice
  user_id uuid references auth.users(id) on delete set null,
  kind text not null,
  at timestamptz not null default now()
);
alter table public.billing_events enable row level security;
revoke all on public.billing_events from anon, authenticated;

create or replace function public.billing_apply(p_event text, p_user uuid, p_kind text, p_plan text, p_until timestamptz, p_renews boolean, p_ref text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_kind not in ('trial', 'paid', 'stopped') or p_plan not in ('super_1m', 'max_1m', 'max_2m') then raise exception 'bad billing event'; end if;
  insert into public.billing_events (id, user_id, kind) values (p_event, p_user, p_kind) on conflict do nothing;
  if not found then return false; end if;
  if p_kind = 'trial' and (select trial_used from public.subscriptions where user_id = p_user) then raise exception 'trial already used'; end if;
  update public.subscriptions set
    tier = case when p_plan = 'super_1m' then 'super' else 'max' end, plan = p_plan, until = p_until, renews = p_renews and p_kind <> 'stopped',
    trial_used = trial_used or p_kind = 'trial', source = case when p_kind = 'trial' then 'trial' else 'payment' end,
    provider_ref = coalesce(p_ref, provider_ref), updated_at = now()
  where user_id = p_user;
  return true;
end $$;

-- cancelling keeps what was already given until its last day, for trials too
create or replace function public.cancel_subscription() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  update public.subscriptions set renews = false, plan = null, updated_at = now() where user_id = uid;
  return public.get_my_state();
end $$;

-- ───────────── cleanup + grants ─────────────
create or replace function public.cleanup_behavior() returns void
language sql security definer set search_path = '' as $$
  delete from public.events where at < now() - interval '90 days';
  delete from public.ai_usage where day < public.bg_today() - 30;
$$;
select cron.schedule('cleanup-behavior', '45 0 * * *', $$ select public.cleanup_behavior() $$);

revoke execute on function public.ai_take(text), public.log_events(jsonb), public.save_signals(jsonb), public.forget_behavior(),
  public.admin_insights(int), public.admin_user_behavior(uuid), public.cleanup_behavior(),
  public.billing_apply(text, uuid, text, text, timestamptz, boolean, text) from public, anon, authenticated;
grant execute on function public.ai_take(text), public.log_events(jsonb), public.save_signals(jsonb), public.forget_behavior(),
  public.admin_insights(int), public.admin_user_behavior(uuid) to authenticated;
grant execute on function public.billing_apply(text, uuid, text, text, timestamptz, boolean, text) to service_role;
-- a trial without a card is no longer possible
revoke execute on function public.start_trial(text) from public, anon, authenticated;
