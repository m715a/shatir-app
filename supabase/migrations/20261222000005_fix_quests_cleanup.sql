-- Fix: "newly || 'combo'" was parsed as an array literal (error when a quest completed). Use array_append.
-- Also: daily clean-up of abandoned guest accounts and of majors nobody uses.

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


-- guests (never signed up) inactive for 30 days are removed with everything they own
create or replace function public.cleanup_stale() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users u
   where u.is_anonymous and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '30 days';
  delete from public.majors m
   where m.created_at < now() - interval '7 days' and not exists (select 1 from public.profiles p where p.major_id = m.id);
end $$;
revoke execute on function public.cleanup_stale() from public, anon, authenticated;
select cron.schedule('cleanup-stale', '30 0 * * *', $$ select public.cleanup_stale() $$);
