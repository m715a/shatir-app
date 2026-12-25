-- Rewards and plans: more gems for more play, gems that buy upload room, and gems for subscribers.
-- Lessons stay open to everyone (migration 8). Prices are only shown by the app: app/lib/store.ts. Safe to run more than once.
-- The numbers here must match PLAY_GEMS, GEM_TIMES, SUB_GEMS, ROOM_* and STUDY_* in app/lib/store.ts (checked by app/tests/rewards.mjs).

alter table public.wallets add column if not exists room_packs int not null default 0 check (room_packs between 0 and 4);
alter table public.wallets add column if not exists study_day date;
alter table public.wallets add column if not exists study_packs int not null default 0 check (study_packs between 0 and 2);
alter table public.subscriptions add column if not exists gift_at timestamptz;
alter table public.subscriptions add column if not exists gift_gems int not null default 0;

-- ───────────── what a plan gives ─────────────
create or replace function public.gem_times(uid uuid) returns int
language sql stable security definer set search_path = '' as $$ select case public.tier_of(uid) when 'max' then 3 when 'super' then 2 else 1 end $$;

-- Once every 31 days while the plan runs, whoever turned it on. A trial gives none. Moving up from Super to Max in the middle pays the difference.
create or replace function public.give_monthly_gems(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.subscriptions; want int; fresh boolean;
begin
  want := case public.tier_of(uid) when 'max' then 2500 when 'super' then 1000 else 0 end;
  if want = 0 then return; end if;
  if exists (select 1 from public.subscriptions x where x.user_id = uid and (x.source = 'trial' or (x.gift_at > now() - interval '31 days' and x.gift_gems >= want))) then return; end if;
  perform 1 from public.wallets where user_id = uid for update;   -- two devices at once: the second one waits, then finds it already given
  select * into s from public.subscriptions where user_id = uid;
  fresh := s.gift_at is null or s.gift_at <= now() - interval '31 days';
  if not fresh and s.gift_gems >= want then return; end if;
  update public.wallets set gems = gems + want - case when fresh then 0 else s.gift_gems end, updated_at = now() where user_id = uid;
  update public.subscriptions set gift_at = case when fresh then now() else gift_at end, gift_gems = want where user_id = uid;
end $$;
revoke execute on function public.gem_times(uuid), public.give_monthly_gems(uuid) from public, anon, authenticated;

-- ───────────── the same functions as before, with the new parts ─────────────
create or replace function public.get_my_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); res jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform public.regen_hearts(uid);
  perform public.give_monthly_gems(uid);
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
  play_gems int := 0; times int;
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
  -- the more lessons in a day, the more gems: the 3rd, the 6th and the 10th. The count only goes up by one, so none is paid twice.
  play_gems := case q_lessons when 3 then 10 when 6 then 20 when 10 then 30 else 0 end;
  times := public.gem_times(uid);
  quest_gems := quest_gems * times; perfect_gems := perfect_gems * times; play_gems := play_gems * times;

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
    gems = w.gems + quest_gems + perfect_gems + play_gems + milestone + case when legend_new then 20 else 0 end,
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
    'quests_now', to_jsonb(newly), 'gems_earned', quest_gems, 'perfect_gems', perfect_gems, 'play_gems', play_gems,
    'heart_earned', heart_earned, 'milestone_gems', milestone, 'monthly_done', m_done,
    'leaderboard_unlocked', w.lessons_done < 3 and w.lessons_done + 1 >= 3,
    'legendary', legend_new,
    'state', public.get_my_state());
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
    when 'room' then       -- 50 more files and 50 MB more, for good
      if w.room_packs >= 4 then raise exception 'max room'; end if;
      if w.gems < 400 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - 400, room_packs = room_packs + 1 where user_id = uid;
    when 'study' then      -- the AI reads 10 more lecture parts today
      if w.study_day = public.bg_today() and w.study_packs >= 2 then raise exception 'max today'; end if;
      if w.gems < 150 then raise exception 'not enough gems'; end if;
      update public.wallets set gems = gems - 150, study_day = public.bg_today(),
        study_packs = case when study_day = public.bg_today() then study_packs + 1 else 1 end where user_id = uid;
    else raise exception 'unknown item';
  end case;
  update public.wallets set updated_at = now() where user_id = uid;
  return public.get_my_state();
end $$;

create or replace function public.ai_take(p_task text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t text; lim int; used int; r text; guest boolean;
begin
  perform public.assert_active(uid);
  t := public.tier_of(uid);
  lim := case p_task
    when 'study'     then case t when 'max' then 150 when 'super' then 40 else 10 end
    when 'questions' then case t when 'max' then 60  when 'super' then 20 else 6 end
    when 'mcq'       then case t when 'max' then 250 when 'super' then 80 else 20 end
    when 'translate' then case t when 'max' then 200 when 'super' then 60 else 20 end
    when 'explain'   then case t when 'max' then 150 when 'super' then 15 else 3 end
    when 'grade'     then case t when 'max' then 100 when 'super' then 30 else 6 end
    when 'placement' then 6
    when 'coach'     then 3
    when 'admin'     then case when public.is_admin() then 30 else 0 end
    else null end;
  if lim is null then raise exception 'bad task'; end if;
  if p_task = 'study' then lim := lim + 10 * coalesce((select w.study_packs from public.wallets w where w.user_id = uid and w.study_day = public.bg_today()), 0); end if;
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

create or replace function public.storage_room(p_bucket text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); guest boolean; files int; used bigint; mb constant bigint := 1048576; room int;
begin
  if uid is null or coalesce((select p.banned from public.profiles p where p.id = uid), false) then return false; end if;
  select coalesce(u.is_anonymous, false) into guest from auth.users u where u.id = uid;
  -- files and megabytes share one number. 1000 files is as many as the app can list, so nothing may go past it.
  room := case when guest then 10 else case public.tier_of(uid) when 'max' then 800 when 'super' then 400 else 200 end end
        + 50 * coalesce((select w.room_packs from public.wallets w where w.user_id = uid), 0);
  select count(*), coalesce(sum((o.metadata->>'size')::bigint), 0) into files, used
    from storage.objects o where o.bucket_id = p_bucket and o.name like uid::text || '/%';
  return case p_bucket
    when 'avatars' then files < 10
    when 'materials' then files < room and used < (room + case when guest then 30 else 0 end) * mb
    else false end;
end $$;
