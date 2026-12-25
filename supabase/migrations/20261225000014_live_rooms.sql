-- Friends online: a room with a short code, up to 8 students, a race on the same questions or reading together against one clock.
-- The server keeps the answers, the clock, the points and the prizes; a phone only shows them. Safe to run more than once.

create table if not exists public.live_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  host uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('race', 'read')),
  title text not null default '',
  minutes int not null check (minutes between 1 and 60),
  total int not null check (total between 1 and 60),       -- questions, cards or pages
  deck jsonb,                                              -- [{q, h, o, a}]; null: everyone reads their own book and counts pages
  status text not null default 'lobby' check (status in ('lobby', 'run', 'done')),
  round int not null default 1,
  starts_at timestamptz, ends_at timestamptz,
  touched_at timestamptz not null default now());
create index if not exists live_rooms_host on public.live_rooms (host);
create index if not exists live_rooms_touched on public.live_rooms (touched_at);
create table if not exists public.live_members (
  room_id uuid not null references public.live_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(), seen_at timestamptz not null default now(),
  gone text check (gone in ('left', 'kicked')),
  done int not null default 0, correct int not null default 0, score int not null default 0, combo int not null default 0,
  last_at timestamptz, finished_at timestamptz, rank int, gems int not null default 0,
  react int, react_at timestamptz,
  primary key (room_id, user_id));
create index if not exists live_members_user on public.live_members (user_id);
create table if not exists public.live_prizes (
  user_id uuid not null references auth.users(id) on delete cascade, day date not null, n int not null default 1, primary key (user_id, day));
create table if not exists public.live_tries (user_id uuid not null references auth.users(id) on delete cascade, at timestamptz not null default now());
create index if not exists live_tries_user on public.live_tries (user_id, at);
alter table public.live_rooms enable row level security; alter table public.live_members enable row level security;
alter table public.live_prizes enable row level security; alter table public.live_tries enable row level security;   -- no rules: only the functions below reach them
revoke all on public.live_rooms, public.live_members, public.live_prizes, public.live_tries from anon, authenticated;
alter table public.wallets add column if not exists live_wins int not null default 0;

-- ───────────── inside helpers ─────────────
-- Keeps only well-formed questions, and drops those with insults, links or phone numbers: they are shown to other students.
create or replace function public.live_deck(p jsonb, p_max int) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare e jsonb; out jsonb := '[]'; txt text;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 60 or pg_column_size(p) > 60000 then raise exception 'bad deck'; end if;
  for e in select value from jsonb_array_elements(p) loop
    exit when jsonb_array_length(out) >= p_max;
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'q') is distinct from 'string' or jsonb_typeof(e->'o') is distinct from 'array' or jsonb_typeof(e->'a') is distinct from 'number' then continue; end if;
    if char_length(e->>'q') not between 1 and 300 or char_length(coalesce(e->>'h', '')) > 300 or jsonb_array_length(e->'o') not between 2 and 4 or (e->>'a') !~ '^[0-3]$' or (e->>'a')::int >= jsonb_array_length(e->'o') then continue; end if;
    if exists (select 1 from jsonb_array_elements(e->'o') x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') not between 1 and 200) then continue; end if;
    txt := concat_ws(' ', e->>'q', e->>'h', (select string_agg(x, ' | ') from jsonb_array_elements_text(e->'o') x));
    if not public.name_ok(txt) then continue; end if;
    out := out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('q', e->>'q', 'h', nullif(e->>'h', ''), 'o', e->'o', 'a', (e->>'a')::int)));
  end loop;
  return out;
end $$;

create or replace function public.live_setup(p_mode text, p_title text, p_minutes int, p_pages int, p_deck jsonb) returns public.live_rooms
language plpgsql immutable set search_path = '' as $$
declare r public.live_rooms; d jsonb;
begin
  r.mode := p_mode; r.minutes := p_minutes; r.title := case when public.name_ok(p_title) then left(trim(coalesce(p_title, '')), 60) else '' end;
  if p_mode = 'race' then
    if p_minutes not in (2, 3, 5) then raise exception 'bad time'; end if;
    d := public.live_deck(p_deck, case p_minutes when 2 then 10 when 3 then 15 else 20 end);
  elsif p_mode = 'read' then
    if p_minutes not in (10, 15, 25, 45) then raise exception 'bad time'; end if;
    if p_deck is null or jsonb_typeof(p_deck) = 'null' then if p_pages not in (5, 10, 20, 30) or p_pages is null then raise exception 'bad pages'; end if; r.total := p_pages; return r; end if;
    d := public.live_deck(p_deck, 30);
  else raise exception 'bad mode'; end if;
  if jsonb_array_length(d) < 5 then raise exception 'few questions'; end if;
  r.deck := d; r.total := jsonb_array_length(d); return r;
end $$;

-- Ends the round when the time is over or everybody still here has finished, and gives the prizes once.
-- Reading waits for everyone until the time is over: a locked phone beside a paper book is still reading.
create or replace function public.live_tick(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms; m record; busy int; prize int; today date := public.bg_today();
begin
  select * into r from public.live_rooms where id = p_room;
  if not found or r.status <> 'run' then return; end if;
  if now() < r.ends_at + interval '1 second' and exists (select 1 from public.live_members x where x.room_id = r.id and x.gone is null and x.finished_at is null and (r.mode = 'read' or x.seen_at > now() - interval '25 seconds')) then return; end if;
  if now() < r.starts_at + interval '5 seconds' then return; end if;
  select * into r from public.live_rooms where id = p_room for update;
  if r.status <> 'run' then return; end if;                      -- somebody else ended it while we waited
  update public.live_rooms set status = 'done', touched_at = now() where id = r.id;
  update public.live_members x set rank = o.n from (select user_id, row_number() over (order by score desc, done desc, finished_at nulls last, joined_at) n from public.live_members where room_id = r.id and done > 0 and gone is distinct from 'kicked') o
    where x.room_id = r.id and x.user_id = o.user_id;
  -- a prize needs company: two students who really did at least half of it
  select count(*) into busy from public.live_members where room_id = r.id and gone is distinct from 'kicked' and done * 2 >= r.total;
  if busy < 2 or now() - r.starts_at < make_interval(secs => case r.mode when 'race' then 20 else 60 end) then return; end if;
  for m in select * from public.live_members where room_id = r.id and gone is distinct from 'kicked' and done * 2 >= r.total order by user_id loop
    if r.mode = 'race' and m.rank = 1 and m.correct > 0 then update public.wallets set live_wins = live_wins + 1 where user_id = m.user_id; end if;
    prize := case when r.mode = 'read' then case when m.done >= r.total then 10 else 0 end when m.correct = 0 then 0 when m.rank = 1 then 15 when m.rank = 2 then 10 when m.rank = 3 then 5 else 3 end;
    if prize = 0 then continue; end if;
    insert into public.live_prizes as p (user_id, day) values (m.user_id, today) on conflict (user_id, day) do update set n = p.n + 1 where p.n < 5;   -- five prizes a day
    if not found then continue; end if;
    update public.wallets set gems = gems + prize, updated_at = now() where user_id = m.user_id;
    update public.live_members set gems = prize where room_id = r.id and user_id = m.user_id;
  end loop;
end $$;

-- What one student sees. The right answers of a race are never in here.
create or replace function public.live_view(p_room uuid, p_deck boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', r.code, 'mode', r.mode, 'title', r.title, 'minutes', r.minutes, 'total', r.total, 'status', r.status, 'round', r.round, 'book', r.deck is null,
    'starts_at', r.starts_at, 'ends_at', r.ends_at, 'now', clock_timestamp(), 'host', r.host = auth.uid(),
    'deck', case when p_deck and r.status <> 'lobby' and r.deck is not null then case when r.mode = 'race' then (select jsonb_agg(e - 'a' order by i) from jsonb_array_elements(r.deck) with ordinality t(e, i)) else r.deck end end,
    'members', (select jsonb_agg(jsonb_build_object('id', m.user_id, 'me', m.user_id = auth.uid(), 'host', m.user_id = r.host, 'name', case when b.blocked is null then coalesce(nullif(p.display_name, ''), 'طالب') else 'طالب' end, 'avatar', case when b.blocked is null then p.avatar else '' end, 'blocked', b.blocked is not null, 'wins', w.live_wins,
        'here', m.gone is null and m.seen_at > now() - interval '25 seconds', 'done', m.done, 'correct', m.correct, 'score', m.score, 'combo', m.combo, 'finished', m.finished_at is not null, 'rank', m.rank, 'gems', m.gems,
        'react', case when m.react_at > now() - interval '6 seconds' then m.react end, 'react_at', m.react_at) order by m.joined_at)
      from public.live_members m join public.profiles p on p.id = m.user_id join public.wallets w on w.user_id = m.user_id left join public.blocks b on b.user_id = auth.uid() and b.blocked = m.user_id
      where m.room_id = r.id and (m.gone is null or (r.status <> 'lobby' and m.gone = 'left' and m.done > 0))))
  from public.live_rooms r where r.id = p_room
$$;

/* the room of this code, if the student is in it */
create or replace function public.live_mine(p_code text) returns public.live_rooms
language plpgsql stable security definer set search_path = '' as $$
declare r public.live_rooms;
begin
  perform public.assert_active(auth.uid());
  select x.* into r from public.live_rooms x join public.live_members m on m.room_id = x.id where x.code = upper(p_code) and m.user_id = auth.uid() and m.gone is null;
  if not found then raise exception 'no room'; end if;
  return r;
end $$;

-- ───────────── what the app calls ─────────────
create or replace function public.live_create(p_mode text, p_title text, p_minutes int, p_pages int, p_deck jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s public.live_rooms; rid uuid; c text;
begin
  perform public.assert_active(uid);
  if (select count(*) from public.live_tries where user_id = uid and at > now() - interval '1 hour') >= 60 then raise exception 'too many'; end if;
  insert into public.live_tries (user_id) values (uid);
  s := public.live_setup(p_mode, p_title, p_minutes, p_pages, p_deck);
  delete from public.live_rooms where host = uid and status <> 'run';   -- one waiting room per student
  loop
    select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(uuid_send(gen_random_uuid()), 0) % 31), 1), '') into c from generate_series(1, 6);
    insert into public.live_rooms (code, host, mode, title, minutes, total, deck) values (c, uid, s.mode, s.title, s.minutes, s.total, s.deck) on conflict (code) do nothing returning id into rid;
    exit when rid is not null;
  end loop;
  insert into public.live_members (room_id, user_id) values (rid, uid);
  return public.live_view(rid, false);
end $$;

create or replace function public.live_join(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.live_rooms; was text;
begin
  perform public.assert_active(uid);
  if (select count(*) from public.live_tries where user_id = uid and at > now() - interval '1 hour') >= 60 then raise exception 'too many'; end if;   -- nobody can guess codes
  insert into public.live_tries (user_id) values (uid);
  select * into r from public.live_rooms where code = upper(trim(p_code)) for update;       -- one at a time, so a room never passes eight
  if not found then return jsonb_build_object('error', 'no room'); end if;                 -- not raised: the try must stay counted
  select coalesce(gone, 'in') into was from public.live_members where room_id = r.id and user_id = uid;
  if was = 'kicked' or exists (select 1 from public.live_members m join public.blocks b on (b.user_id = m.user_id and b.blocked = uid) or (b.user_id = uid and b.blocked = m.user_id) where m.room_id = r.id and m.gone is null) then
    return jsonb_build_object('error', 'cannot join'); end if;
  if was is distinct from 'in' and (select count(*) from public.live_members where room_id = r.id and gone is null) >= 8 then return jsonb_build_object('error', 'full'); end if;
  insert into public.live_members (room_id, user_id) values (r.id, uid) on conflict (room_id, user_id) do update set gone = null, seen_at = now();
  return public.live_view(r.id, true);
end $$;

create or replace function public.live_state(p_code text, p_deck boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms;
begin
  r := public.live_mine(p_code);
  update public.live_members set seen_at = now() where room_id = r.id and user_id = auth.uid() and seen_at < now() - interval '5 seconds';
  -- the owner of the room disappeared: the student who came first after them takes over
  if r.host <> auth.uid() and r.status <> 'run' and not exists (select 1 from public.live_members where room_id = r.id and user_id = r.host and gone is null and seen_at > now() - interval '40 seconds') then
    update public.live_rooms set host = (select user_id from public.live_members where room_id = r.id and gone is null and seen_at > now() - interval '25 seconds' order by joined_at limit 1)
      where id = r.id and host = r.host and exists (select 1 from public.live_members where room_id = r.id and gone is null and seen_at > now() - interval '25 seconds');
  end if;
  perform public.live_tick(r.id);
  return public.live_view(r.id, p_deck);
end $$;

create or replace function public.live_start(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms := public.live_mine(p_code);
begin
  if r.host <> auth.uid() then raise exception 'not host'; end if;
  if (select count(*) from public.live_members where room_id = r.id and gone is null and seen_at > now() - interval '25 seconds') < 2 then raise exception 'need two'; end if;
  update public.live_rooms set status = 'run', starts_at = now() + interval '4 seconds', ends_at = now() + interval '4 seconds' + make_interval(mins => r.minutes), touched_at = now() where id = r.id and status = 'lobby';
  return public.live_view(r.id, true);
end $$;

-- One answer. Points: 100 for a right one, up to 50 more for speed (by the server's clock), 20 more from the third in a row. A wrong one takes 25.
create or replace function public.live_answer(p_code text, p_i int, p_choice int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.live_rooms := public.live_mine(p_code); m public.live_members; secs numeric; ok boolean; a int; pts int;
begin
  if r.status <> 'run' or r.mode <> 'race' or now() < r.starts_at or now() > r.ends_at then raise exception 'not running'; end if;
  select * into m from public.live_members where room_id = r.id and user_id = uid for update;
  if p_i is distinct from m.done or m.done >= r.total then raise exception 'wrong turn'; end if;     -- each question once, in order
  a := (r.deck->p_i->>'a')::int; ok := p_choice is not distinct from a;
  secs := extract(epoch from now() - greatest(coalesce(m.last_at, r.starts_at), m.joined_at));
  pts := case when ok then 100 + greatest(0, 50 - floor(secs * 5))::int + case when m.combo >= 2 then 20 else 0 end else -25 end;
  update public.live_members set done = done + 1, correct = correct + ok::int, combo = case when ok then combo + 1 else 0 end, score = greatest(0, score + pts), last_at = now(), seen_at = now(),
    finished_at = case when done + 1 >= r.total then now() end where room_id = r.id and user_id = uid;
  perform public.live_tick(r.id);
  return jsonb_build_object('ok', ok, 'answer', a, 'points', pts, 'room', public.live_view(r.id, false));
end $$;

-- Reading together: one card or one page more. A page cannot be read in less than 10 seconds, a card in less than 2.
create or replace function public.live_step(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r public.live_rooms := public.live_mine(p_code); m public.live_members;
begin
  if r.status <> 'run' or r.mode <> 'read' or now() < r.starts_at or now() > r.ends_at then raise exception 'not running'; end if;
  select * into m from public.live_members where room_id = r.id and user_id = uid for update;
  if m.done < r.total and now() - greatest(coalesce(m.last_at, r.starts_at), m.joined_at) >= make_interval(secs => case when r.deck is null then 10 else 2 end) then
    update public.live_members set done = done + 1, score = score + 1, last_at = now(), seen_at = now(), finished_at = case when done + 1 >= r.total then now() end where room_id = r.id and user_id = uid;
  end if;
  perform public.live_tick(r.id);
  return public.live_view(r.id, false);
end $$;

-- Ready-made faces only: there is no writing between students.
create or replace function public.live_react(p_code text, p_n int) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms := public.live_mine(p_code);
begin
  if p_n is null or p_n not between 0 and 5 then raise exception 'bad face'; end if;
  update public.live_members set react = p_n, react_at = now() where room_id = r.id and user_id = auth.uid() and (react_at is null or react_at < now() - interval '1 second');
end $$;

-- Another round in the same room, with new questions or another kind.
create or replace function public.live_again(p_code text, p_mode text, p_title text, p_minutes int, p_pages int, p_deck jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms := public.live_mine(p_code); s public.live_rooms;
begin
  if r.host <> auth.uid() then raise exception 'not host'; end if;
  s := public.live_setup(p_mode, p_title, p_minutes, p_pages, p_deck);
  update public.live_rooms set mode = s.mode, title = s.title, minutes = s.minutes, total = s.total, deck = s.deck, status = 'lobby', round = round + 1, starts_at = null, ends_at = null, touched_at = now() where id = r.id and status = 'done';
  if not found then raise exception 'not done'; end if;
  delete from public.live_members where room_id = r.id and gone = 'left';
  update public.live_members set done = 0, correct = 0, score = 0, combo = 0, last_at = null, finished_at = null, rank = null, gems = 0 where room_id = r.id;
  return public.live_view(r.id, false);
end $$;

create or replace function public.live_leave(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms := public.live_mine(p_code); heir uuid;
begin
  update public.live_members set gone = 'left' where room_id = r.id and user_id = auth.uid();
  perform public.live_tick(r.id);                                -- before the last one out closes the room
  select user_id into heir from public.live_members where room_id = r.id and gone is null order by (seen_at > now() - interval '25 seconds') desc, joined_at limit 1;
  if heir is null then delete from public.live_rooms where id = r.id; return; end if;
  if r.host = auth.uid() then update public.live_rooms set host = heir where id = r.id; end if;
end $$;

create or replace function public.live_kick(p_code text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.live_rooms := public.live_mine(p_code);
begin
  if r.host <> auth.uid() or p_user = auth.uid() then raise exception 'not host'; end if;
  update public.live_members set gone = 'kicked' where room_id = r.id and user_id = p_user;
  return public.live_view(r.id, false);
end $$;

create or replace function public.live_cleanup() returns void
language sql security definer set search_path = '' as $$
  select public.live_tick(id) from public.live_rooms where status = 'run' and ends_at < now();   -- everybody closed the app before the end
  delete from public.live_rooms where touched_at < now() - interval '3 hours'; delete from public.live_tries where at < now() - interval '2 hours'; delete from public.live_prizes where day < public.bg_today() - 7;
$$;
select cron.schedule('live-cleanup', '20 * * * *', $$ select public.live_cleanup() $$);

revoke execute on function public.live_deck(jsonb, int), public.live_setup(text, text, int, int, jsonb), public.live_tick(uuid), public.live_view(uuid, boolean), public.live_mine(text), public.live_cleanup() from public, anon, authenticated;
revoke execute on function public.live_create(text, text, int, int, jsonb), public.live_join(text), public.live_state(text, boolean), public.live_start(text), public.live_answer(text, int, int), public.live_step(text),
  public.live_react(text, int), public.live_again(text, text, text, int, int, jsonb), public.live_leave(text), public.live_kick(text, uuid) from public, anon;
grant execute on function public.live_create(text, text, int, int, jsonb), public.live_join(text), public.live_state(text, boolean), public.live_start(text), public.live_answer(text, int, int), public.live_step(text),
  public.live_react(text, int), public.live_again(text, text, text, int, int, jsonb), public.live_leave(text), public.live_kick(text, uuid) to authenticated;
