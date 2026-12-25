-- Everything is open to everyone: the server no longer asks for a plan before a timed exam or the mistakes practice.
-- Hearts, gems and the daily AI limits stay as they are. Matches FREE_FOR_ALL in app/lib/brand.ts.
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
  if p_kind = 'legend' and public.tier_of(uid) = 'free' then
    if w.gems < 100 then raise exception 'not enough gems'; end if;
    update public.wallets set gems = gems - 100, updated_at = now() where user_id = uid;
  end if;
  insert into public.lesson_sessions (user_id, node_id, kind) values (uid, p_node, p_kind) returning id into sid;
  return sid;
end $$;
