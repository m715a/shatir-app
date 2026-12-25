-- ════════════════════════════════════════════════════════════════════════
-- Shatir — leagues + server-authoritative game logic (RPC)
-- Cohorts: school students compete with their own stage ("stage:prep6"),
-- university students with their own major ("major:<uuid>").
-- Inside a cohort, each week students are split into groups of up to 30 per
-- league tier (like the reference app). Saturday 00:00 Baghdad: top 7 go up,
-- bottom 5 go down.
-- ════════════════════════════════════════════════════════════════════════

-- ───────────── leagues ─────────────
create table public.league_groups (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  cohort text not null,
  tier int not null,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);
create index league_groups_lookup on public.league_groups (week_start, cohort, tier);
alter table public.league_groups enable row level security;   -- functions only

create table public.league_members (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  group_id uuid not null references public.league_groups(id) on delete cascade,
  cohort text not null,
  xp int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
create index league_members_group on public.league_members (group_id, xp desc);
create index league_members_cohort on public.league_members (week_start, cohort, xp desc);
alter table public.league_members enable row level security;  -- functions only

create or replace function public.cohort_of(uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p.role = 'university' and p.major_id is not null then 'major:' || p.major_id
    when p.role = 'school' and p.stage is not null then 'stage:' || p.stage
  end
  from public.profiles p where p.id = uid
$$;

-- adds XP to this week's league row, creating the membership (and group) on first XP
create or replace function public.league_add_xp(uid uuid, amount int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  wk date := public.week_start(public.bg_today());
  c text := public.cohort_of(uid);
  t int;
  g uuid;
begin
  if c is null or amount <= 0 then return; end if;
  update public.league_members set xp = xp + amount, updated_at = now()
   where user_id = uid and week_start = wk;
  if found then return; end if;
  select league_tier into t from public.wallets where user_id = uid;
  perform pg_advisory_xact_lock(hashtext(wk::text || c || t::text));
  select lg.id into g from public.league_groups lg
   where lg.week_start = wk and lg.cohort = c and lg.tier = t and not lg.closed
     and (select count(*) from public.league_members m where m.group_id = lg.id) < 30
   order by lg.created_at limit 1;
  if g is null then
    insert into public.league_groups (week_start, cohort, tier) values (wk, c, t) returning id into g;
  end if;
  insert into public.league_members (user_id, week_start, group_id, cohort, xp) values (uid, wk, g, c, amount)
  on conflict (user_id, week_start) do update set xp = public.league_members.xp + excluded.xp;
end $$;

-- ───────────── state snapshot (also regenerates hearts) ─────────────
create or replace function public.regen_hearts(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.wallets; gained int;
begin
  select * into w from public.wallets where user_id = uid for update;
  if w.hearts >= 5 or w.hearts_at is null then return; end if;
  gained := floor(extract(epoch from (now() - w.hearts_at)) / (5 * 3600))::int;
  if gained > 0 then
    update public.wallets set
      hearts = least(5, w.hearts + gained),
      hearts_at = case when w.hearts + gained >= 5 then null else w.hearts_at + make_interval(hours => 5 * gained) end
    where user_id = uid;
  end if;
end $$;

create or replace function public.get_my_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform public.regen_hearts(uid);
  select jsonb_build_object(
    'profile', to_jsonb(p) - 'is_admin' - 'banned' || jsonb_build_object(
        'is_admin', p.is_admin, 'banned', p.banned,
        'major_name', (select m.name from public.majors m where m.id = p.major_id),
        'is_anonymous', coalesce((select u.is_anonymous from auth.users u where u.id = uid), true),
        'email', (select u.email from auth.users u where u.id = uid)),
    'wallet', to_jsonb(w),
    'sub', to_jsonb(s) || jsonb_build_object('effective', public.tier_of(uid)),
    'progress', coalesce((select jsonb_object_agg(pr.node_id, pr.count) from public.progress pr where pr.user_id = uid), '{}'),
    'week_xp', coalesce((select lm.xp from public.league_members lm where lm.user_id = uid and lm.week_start = public.week_start(public.bg_today())), 0),
    'server_time', now(), 'today', public.bg_today()
  ) into res
  from public.profiles p join public.wallets w on w.user_id = p.id join public.subscriptions s on s.user_id = p.id
  where p.id = uid;
  return res;
end $$;

-- ───────────── lessons ─────────────
create or replace function public.assert_active(uid uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if uid is null then raise exception 'not signed in'; end if;
  if exists (select 1 from public.profiles where id = uid and banned) then raise exception 'account suspended'; end if;
end $$;

create or replace function public.start_lesson(p_node text, p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); sid uuid; w public.wallets; infinite boolean;
begin
  perform public.assert_active(uid);
  if p_node !~ '^[a-z0-9_-]{1,100}$' then raise exception 'bad node'; end if;
  if p_kind not in ('lesson', 'review', 'practice', 'legend', 'jump', 'exam', 'daily', 'mistakes', 'uni') then raise exception 'bad kind'; end if;
  -- rate limit: 40 lesson starts per hour
  if (select count(*) from public.lesson_sessions where user_id = uid and started_at > now() - interval '1 hour') >= 40 then
    raise exception 'too many lessons, take a break';
  end if;
  perform public.regen_hearts(uid);
  select * into w from public.wallets where user_id = uid for update;
  infinite := public.tier_of(uid) <> 'free' or coalesce(w.unlimited_until > now(), false);
  if p_kind in ('lesson', 'review') and not infinite and w.hearts <= 0 then raise exception 'no hearts'; end if;
  if p_kind in ('exam', 'mistakes') and public.tier_of(uid) = 'free' then raise exception 'subscription required'; end if;
  if p_kind = 'exam' and public.tier_of(uid) <> 'max' then raise exception 'max required'; end if;
  if p_kind = 'legend' and public.tier_of(uid) = 'free' then
    if w.gems < 100 then raise exception 'not enough gems'; end if;
    update public.wallets set gems = gems - 100, updated_at = now() where user_id = uid;
  end if;
  insert into public.lesson_sessions (user_id, node_id, kind) values (uid, p_node, p_kind) returning id into sid;
  return sid;
end $$;

-- Grades nothing itself (questions live in the app), but recomputes every reward
-- on the server with hard limits, so a modified client cannot inflate XP/gems.
create or replace function public.complete_lesson(p_session uuid, p_total int, p_correct int, p_mistakes int, p_best_combo int)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  s public.lesson_sessions;
  w public.wallets;
  pr public.profiles;
  day date := public.bg_today();
  secs numeric;
  infinite boolean;
  happy boolean := extract(hour from now() at time zone 'Asia/Baghdad') = 20;
  boosted boolean;
  base int; v_xp int; prev_count int;
  t jsonb; claimed text[]; newly text[] := '{}';
  q_target int; q_xp int; q_lessons int; q_combo int;
  v_streak int; v_freezes int; first_of_day boolean; gap int; lost jsonb;
  milestone int := 0; perfect boolean; perfect_gems int := 0; quest_gems int;
  m jsonb; month text := to_char(day, 'YYYY-MM'); m_quests int; m_done boolean := false;
  heart_earned boolean := false; hearts_lost int := 0; daily_xp int;
  legend_new boolean := false; unit_key text;
begin
  perform public.assert_active(uid);
  select * into s from public.lesson_sessions where id = p_session and user_id = uid for update;
  if not found then raise exception 'unknown session'; end if;
  if s.completed_at is not null then raise exception 'already completed'; end if;
  if p_total < 1 or p_total > 60 or p_correct < 0 or p_correct > p_total or p_mistakes < 0 or p_mistakes > p_total
     or p_best_combo < 0 or p_best_combo > p_total then raise exception 'bad result'; end if;
  secs := extract(epoch from now() - s.started_at);
  if secs < greatest(8, p_total * 2) then raise exception 'too fast'; end if;      -- bots answer in milliseconds
  if s.started_at < now() - interval '3 hours' then raise exception 'session expired'; end if;

  select * into w from public.wallets where user_id = uid for update;
  select * into pr from public.profiles where id = uid;
  infinite := public.tier_of(uid) <> 'free' or coalesce(w.unlimited_until > now(), false);
  boosted := happy or coalesce(w.xp_boost_until > now(), false);
  select count into prev_count from public.progress where user_id = uid and node_id = s.node_id;
  prev_count := coalesce(prev_count, 0);

  base := case s.kind
    when 'lesson' then 10 when 'review' then 15 when 'practice' then 10 when 'uni' then 10
    when 'legend' then case when prev_count = 0 then 40 else 15 end
    when 'jump' then case when prev_count = 0 then 30 else 10 end
    else least(30, p_correct * 2) end;                                       -- exam / daily / mistakes
  perfect := p_correct = p_total and p_mistakes = 0 and s.kind <> 'practice';
  v_xp := base + case when perfect then 5 else 0 end;
  if boosted then v_xp := v_xp * 2; end if;

  -- daily XP ceiling (protects the leaderboard)
  t := case when w.today->>'day' = day::text then w.today else jsonb_build_object('day', day, 'xp', 0, 'lessons', 0, 'best_combo', 0, 'claimed', '[]'::jsonb) end;
  daily_xp := (t->>'xp')::int;
  v_xp := greatest(0, least(v_xp, 2000 - daily_xp));

  -- quests
  q_target := coalesce(pr.daily_goal, 10) * 2;
  claimed := array(select jsonb_array_elements_text(t->'claimed'));
  q_xp := daily_xp + v_xp; q_lessons := (t->>'lessons')::int + 1; q_combo := greatest((t->>'best_combo')::int, p_best_combo);
  if q_xp >= q_target and not ('xp' = any(claimed)) then newly := array_append(newly, 'xp'); end if;
  if q_lessons >= 2 and not ('lessons' = any(claimed)) then newly := array_append(newly, 'lessons'); end if;
  if q_combo >= 5 and not ('combo' = any(claimed)) then newly := array_append(newly, 'combo'); end if;
  t := jsonb_build_object('day', day, 'xp', q_xp, 'lessons', q_lessons, 'best_combo', q_combo, 'claimed', to_jsonb(claimed || newly));

  -- v_streak (a freeze covers exactly one missed day)
  v_streak := w.streak; v_freezes := w.freezes; lost := w.lost_streak;
  first_of_day := w.last_active_day is distinct from day;
  if first_of_day then
    gap := coalesce(day - w.last_active_day, 1);
    if gap = 1 then v_streak := v_streak + 1;
    elsif gap = 2 and v_freezes > 0 then v_freezes := v_freezes - 1; v_streak := v_streak + 1;
    else
      if v_streak >= 2 then lost := jsonb_build_object('value', v_streak, 'day', day); end if;
      v_streak := 1;
    end if;
    if v_streak in (7, 14, 30, 50, 100) then milestone := v_streak * 2; end if;
  end if;

  -- monthly challenge
  m := case when w.monthly->>'month' = month then w.monthly else jsonb_build_object('month', month, 'quests', 0, 'done', false, 'badges', coalesce(w.monthly->'badges', '[]'::jsonb)) end;
  m_quests := (m->>'quests')::int + coalesce(array_length(newly, 1), 0);
  if not (m->>'done')::boolean and m_quests >= 30 then
    m_done := true;
    m := jsonb_build_object('month', month, 'quests', m_quests, 'done', true, 'badges', (m->'badges') || to_jsonb(month));
  else
    m := jsonb_set(m, '{quests}', to_jsonb(m_quests));
  end if;

  quest_gems := coalesce(array_length(newly, 1), 0) * 10 + case when m_done then 100 else 0 end;
  if perfect then perfect_gems := 5; end if;

  -- hearts
  if s.kind in ('lesson', 'review') and not infinite then hearts_lost := least(p_mistakes, w.hearts); end if;
  if s.kind = 'practice' and prev_count > 0 and w.hearts < 5 then heart_earned := true; end if;

  -- legendary unit: unit key = node id without the "-nX" part
  if s.kind = 'legend' and p_mistakes <= 3 then
    unit_key := regexp_replace(s.node_id, '-n[0-9]+$', '');
    if not (unit_key = any(w.legendary)) then legend_new := true; end if;
  end if;

  update public.wallets set
    xp = w.xp + v_xp,
    gems = w.gems + quest_gems + perfect_gems + milestone + case when legend_new then 20 else 0 end,
    hearts = greatest(0, w.hearts - hearts_lost + case when heart_earned then 1 else 0 end),
    hearts_at = case when hearts_lost > 0 and w.hearts = 5 then now() when heart_earned and w.hearts + 1 >= 5 then null else w.hearts_at end,
    streak = v_streak, freezes = v_freezes, lost_streak = lost, last_active_day = day,
    longest_streak = greatest(w.longest_streak, v_streak),
    lessons_done = w.lessons_done + 1,
    perfect_lessons = w.perfect_lessons + case when perfect then 1 else 0 end,
    today = t, monthly = m,
    legendary = case when legend_new then w.legendary || unit_key else w.legendary end,
    updated_at = now()
  where user_id = uid;

  insert into public.progress (user_id, node_id, count) values (uid, s.node_id, 1)
  on conflict (user_id, node_id) do update set count = public.progress.count + 1, updated_at = now();

  if v_xp > 0 then
    insert into public.xp_events (user_id, amount, reason) values (uid, v_xp, s.kind || ':' || s.node_id);
    perform public.league_add_xp(uid, v_xp);
  end if;

  update public.lesson_sessions set completed_at = now(),
    result = jsonb_build_object('total', p_total, 'correct', p_correct, 'mistakes', p_mistakes, 'xp', v_xp, 'secs', round(secs))
  where id = s.id;

  return jsonb_build_object(
    'xp', v_xp, 'boosted', boosted, 'happy_hour', happy,
    'streak_before', w.streak, 'streak_after', v_streak, 'first_of_day', first_of_day,
    'quests_now', to_jsonb(newly), 'gems_earned', quest_gems, 'perfect_gems', perfect_gems,
    'heart_earned', heart_earned, 'milestone_gems', milestone, 'monthly_done', m_done,
    'leaderboard_unlocked', w.lessons_done < 3 and w.lessons_done + 1 >= 3,
    'legendary', legend_new,
    'state', public.get_my_state());
end $$;

-- marks earlier units done after passing a "jump" test (only behind a passed jump session)
create or replace function public.complete_up_to(p_session uuid, p_nodes text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.lesson_sessions; n text;
begin
  perform public.assert_active(uid);
  select * into s from public.lesson_sessions where id = p_session and user_id = uid;
  if not found or s.kind <> 'jump' or s.completed_at is null or (s.result->>'mistakes')::int > 3 then raise exception 'jump test not passed'; end if;
  if array_length(p_nodes, 1) > 400 then raise exception 'too many nodes'; end if;
  foreach n in array p_nodes loop
    if n ~ '^[a-z0-9_-]{1,100}$' then
      insert into public.progress (user_id, node_id, count) values (uid, n, 2)
      on conflict (user_id, node_id) do update set count = greatest(public.progress.count, 2);
    end if;
  end loop;
end $$;

-- ───────────── chest, shop, streak repair, trial ─────────────
create or replace function public.open_chest(p_node text) returns int
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); g int := 15 + floor(random() * 11)::int;
begin
  perform public.assert_active(uid);
  if p_node !~ '^[a-z0-9_-]{1,100}$' then raise exception 'bad node'; end if;
  if exists (select 1 from public.progress where user_id = uid and node_id = p_node and count >= 1) then return 0; end if;
  insert into public.progress (user_id, node_id, count) values (uid, p_node, 1);
  update public.wallets set gems = gems + g, updated_at = now() where user_id = uid;
  return g;
end $$;

create or replace function public.buy_item(p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); w public.wallets; sup boolean;
begin
  perform public.assert_active(uid);
  perform public.regen_hearts(uid);
  select * into w from public.wallets where user_id = uid for update;
  sup := public.tier_of(uid) <> 'free';
  case p_item
    when 'refill' then
      if w.hearts >= 5 then raise exception 'hearts already full'; end if;
      if w.gems < 350 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - 350, hearts = 5, hearts_at = null where user_id = uid;
    when 'freeze' then
      if w.freezes >= 2 then raise exception 'max freezes'; end if;
      if w.gems < 200 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - 200, freezes = freezes + 1 where user_id = uid;
    when 'unlimited' then
      if w.gems < 450 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - 450, hearts = 5, hearts_at = null,
        unlimited_until = greatest(now(), coalesce(unlimited_until, now())) + interval '1 hour' where user_id = uid;
    when 'xp_boost' then
      if w.gems < 100 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - 100,
        xp_boost_until = greatest(now(), coalesce(xp_boost_until, now())) + interval '15 minutes' where user_id = uid;
    when 'repair' then
      if w.lost_streak is null or public.bg_today() - (w.lost_streak->>'day')::date > 2 then raise exception 'nothing to repair'; end if;
      if not sup and w.gems < 350 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - case when sup then 0 else 350 end,
        streak = (w.lost_streak->>'value')::int + w.streak, lost_streak = null,
        longest_streak = greatest(longest_streak, (w.lost_streak->>'value')::int + w.streak) where user_id = uid;
    else raise exception 'unknown item';
  end case;
  update public.wallets set updated_at = now() where user_id = uid;
  return public.get_my_state();
end $$;

create or replace function public.start_trial(p_tier text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  if p_tier not in ('super', 'max') then raise exception 'bad tier'; end if;
  if (select is_anonymous from auth.users where id = uid) then raise exception 'create an account first'; end if;
  update public.subscriptions set tier = p_tier, until = now() + interval '7 days', trial_used = true, source = 'trial', updated_at = now()
   where user_id = uid and not trial_used;
  if not found then raise exception 'trial already used'; end if;
  update public.wallets set hearts = 5, hearts_at = null where user_id = uid;
  return public.get_my_state();
end $$;

create or replace function public.cancel_subscription() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform public.assert_active(uid);
  -- trials end now; paid plans simply stop renewing (until stays) — payment provider will confirm
  update public.subscriptions set tier = case when source = 'payment' then tier else 'free' end,
    until = case when source = 'payment' then until else null end, plan = null, updated_at = now() where user_id = uid;
  return public.get_my_state();
end $$;

-- ───────────── majors: search + choose ─────────────
create or replace function public.search_majors(q text) returns table (id uuid, name text, students bigint)
language sql stable security definer set search_path = '' as $$
  select m.id, m.name, (select count(*) from public.profiles p where p.major_id = m.id) as students
  from public.majors m
  where m.approved and (public.norm_ar(q) = '' or m.norm like '%' || public.norm_ar(q) || '%'
        or extensions.similarity(m.norm, public.norm_ar(q)) > 0.3)
  order by (m.norm = public.norm_ar(q)) desc, extensions.similarity(m.norm, public.norm_ar(q)) desc, students desc
  limit 8
$$;

create or replace function public.set_major(p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); n text := public.norm_ar(p_name); mid uuid; clean text := btrim(regexp_replace(p_name, '\s+', ' ', 'g'));
begin
  perform public.assert_active(uid);
  if char_length(n) < 2 or char_length(clean) > 60 then raise exception 'bad major'; end if;
  select id into mid from public.majors where norm = n;
  if mid is null then
    if (select count(*) from public.majors where created_by = uid) >= 5 then raise exception 'too many new majors'; end if;
    insert into public.majors (name, norm, created_by) values (clean, n, uid)
    on conflict (norm) do update set norm = excluded.norm returning id into mid;
  end if;
  update public.profiles set major_id = mid, role = 'university' where id = uid;
  return jsonb_build_object('id', mid, 'name', (select name from public.majors where id = mid));
end $$;

-- ───────────── leaderboards ─────────────
-- My league group this week: rank, name, avatar, xp (only signed-up students appear)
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
      select jsonb_agg(jsonb_build_object('me', m.user_id = uid, 'name', coalesce(nullif(p.display_name, ''), 'طالب'), 'avatar', p.avatar, 'xp', m.xp) order by m.xp desc, m.updated_at)
      from public.league_members m join public.profiles p on p.id = m.user_id
      join auth.users u on u.id = m.user_id
      where m.group_id = g and not p.banned and (not u.is_anonymous or m.user_id = uid)), '[]'));
end $$;

-- Whole cohort this week (all of 6th prep, or everyone in my major): top 50 + my rank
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
      'rows', coalesce((select jsonb_agg(jsonb_build_object('rank', x.r, 'me', x.user_id = uid,
          'name', coalesce(nullif(p.display_name, ''), 'طالب'), 'avatar', p.avatar, 'xp', x.xp) order by x.r)
        from (select * from ranked order by r limit 50) x join public.profiles p on p.id = x.user_id), '[]')));
end $$;

-- Weekly close (cron): promote top 7, demote bottom 5 in every group of last week
create or replace function public.close_league_week(p_week date default null) returns int
language plpgsql security definer set search_path = '' as $$
declare wk date := coalesce(p_week, public.week_start(public.bg_today()) - 7); g record; n int := 0;
begin
  for g in select * from public.league_groups where week_start = wk and not closed loop
    with ranked as (
      select m.user_id, m.xp, row_number() over (order by m.xp desc, m.updated_at) as r, count(*) over () as total
      from public.league_members m where m.group_id = g.id)
    update public.wallets w set
      league_tier = case
        when x.r <= 7 and x.xp > 0 and g.tier < 9 then g.tier + 1
        when x.total >= 10 and x.r > x.total - 5 and g.tier > 0 then g.tier - 1
        else g.tier end,
      league_note = case
        when x.r <= 7 and x.xp > 0 and g.tier < 9 then 'up:' || (g.tier + 1)
        when x.total >= 10 and x.r > x.total - 5 and g.tier > 0 then 'down:' || (g.tier - 1)
        else 'stay:' || g.tier || ':' || x.r end
    from ranked x where w.user_id = x.user_id;
    update public.league_groups set closed = true where id = g.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.dismiss_league_note() returns void
language sql security definer set search_path = '' as $$
  update public.wallets set league_note = null where user_id = auth.uid()
$$;

-- ───────────── account deletion (really deletes) ─────────────
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  -- the app removes the user's files through the Storage API first (direct deletes on storage.objects are blocked)
  delete from auth.users where id = uid;   -- cascades to every table above
end $$;

-- ───────────── who can call what ─────────────
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.get_my_state(), public.start_lesson(text, text), public.complete_lesson(uuid, int, int, int, int),
  public.complete_up_to(uuid, text[]), public.open_chest(text), public.buy_item(text), public.start_trial(text),
  public.cancel_subscription(), public.search_majors(text), public.set_major(text), public.get_league(),
  public.get_cohort_board(), public.dismiss_league_note(), public.delete_my_account(), public.is_admin(),
  public.bg_today(), public.week_start(date), public.norm_ar(text)
to authenticated;
-- internal helpers stay callable only by other functions (definer = owner)
revoke execute on function public.league_add_xp(uuid, int), public.regen_hearts(uuid), public.close_league_week(date),
  public.handle_new_user(), public.cohort_of(uuid), public.tier_of(uuid), public.assert_active(uuid) from authenticated;

-- weekly league close: Saturday 00:00 Baghdad = Friday 21:00 UTC
create extension if not exists pg_cron;
select cron.schedule('close-league-week', '5 21 * * 5', $$ select public.close_league_week() $$);
