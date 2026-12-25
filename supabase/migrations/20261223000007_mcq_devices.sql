-- Shatir — migration 7: exam questions and translation allowances, PowerPoint copies, photo ownership, usage by device and feature.
-- Safe to run more than once.

-- ───────────── AI allowance: two new tasks ─────────────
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

-- ───────────── storage ─────────────
-- PowerPoint and plain files can now be kept too (the app reads files on the device; this is only the private copy)
update storage.buckets set allowed_mime_types = array['application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/msword', 'application/vnd.ms-powerpoint',
  'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/markdown']
where id = 'materials';
-- a student may list their own photos: without this an old photo cannot be found and removed
drop policy if exists "avatars owner read" on storage.objects;
create policy "avatars owner read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ───────────── owner dashboard: which devices, which features, which uploads fail ─────────────
create or replace function public.admin_usage(p_days int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90));
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return jsonb_build_object(
    'devices', (select coalesce(jsonb_agg(x), '[]') from (
      select left(props->>'device', 12) as device, (props->>'app') = 'true' as app, count(distinct user_id) as people, count(*) as opens
      from public.events where name = 'open' and at >= since and props ? 'device' group by 1, 2 order by 3 desc limit 12) x),
    'features', (select coalesce(jsonb_agg(x), '[]') from (
      select name, count(*) as n, count(distinct user_id) as people from public.events
      where at >= since and name in ('mcq_start', 'mcq_more', 'translate_on', 'cards_open', 'calm_choice', 'sprint_start', 'pace_change', 'suggest_shown', 'suggest_open', 'upload_ok', 'upload_fail', 'lesson_done', 'lesson_quit')
      group by 1 order by 2 desc) x),
    'uploads', (select coalesce(jsonb_agg(x), '[]') from (
      select left(props->>'type', 12) as type, left(props->>'why', 40) as why, count(*) as n from public.events
      where at >= since and name = 'upload_fail' group by 1, 2 order by 3 desc limit 15) x));
end $$;
revoke execute on function public.admin_usage(int) from public, anon, authenticated;
grant execute on function public.admin_usage(int) to authenticated;
