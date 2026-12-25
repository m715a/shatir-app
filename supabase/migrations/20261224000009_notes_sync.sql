-- ════════════════════════════════════════════════════════════════════════
-- Shatir — migration 9: notes follow the account from one device to another.
-- One row per note and one per stroke or text box, so two devices can write on the same sheet and both keep their ink.
-- Same rules as before: RLS on, no direct writes, every function checks the caller. Safe to run more than once.
-- ════════════════════════════════════════════════════════════════════════

create sequence if not exists public.notes_seq;

create table if not exists public.notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[fn]-[a-zA-Z0-9_-]{1,80}$'),
  data jsonb not null default '{}',          -- title, paper, page sizes, small picture
  made bigint not null,                      -- ms: a note written again after it was deleted is a new one
  edited bigint not null,                    -- ms: the newest change wins
  deleted boolean not null default false,
  reborn bigint not null default 0,          -- ms: when it was last deleted, if it was written again. Ink older than that is gone on every device
  bytes bigint not null default 0,           -- size of its items, for the allowance
  seq bigint not null,
  primary key (user_id, id)
);
create index if not exists notes_user_seq on public.notes (user_id, seq);

create table if not exists public.note_items (
  user_id uuid not null,
  note_id text not null,
  id text not null check (id ~ '^[a-zA-Z0-9_-]{1,40}$'),
  data jsonb,                                -- null: erased
  edited bigint not null,
  seq bigint not null,
  primary key (user_id, note_id, id),
  foreign key (user_id, note_id) references public.notes (user_id, id) on delete cascade
);
create index if not exists note_items_user_seq on public.note_items (user_id, seq);

alter table public.notes enable row level security;
alter table public.note_items enable row level security;
revoke all on public.notes, public.note_items from public, anon, authenticated;   -- functions only
revoke all on sequence public.notes_seq from public, anon, authenticated;

/* p = [{ id, made, edited, deleted, data, items: [{ id, edited, data | null }] }]
   Returns { from, to, now, gone }: a device whose last pull was "from" already knows everything up to "to". */
create or replace function public.push_notes(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  n jsonb; cur public.notes; v_from bigint; v_id text; v_made bigint; v_edited bigint; grown bigint; gone text[] := '{}';
begin
  perform public.assert_active(uid);
  if (select u.is_anonymous from auth.users u where u.id = uid) then raise exception 'account needed'; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 100 or octet_length(p::text) > 3000000 then raise exception 'bad notes'; end if;
  perform pg_advisory_xact_lock(hashtextextended('notes:' || uid::text, 0));  -- one writer per student: numbers appear in order, a reader never skips one
  select greatest(coalesce((select max(x.seq) from public.notes x where x.user_id = uid), 0), coalesce((select max(x.seq) from public.note_items x where x.user_id = uid), 0)) into v_from;

  for n in select * from jsonb_array_elements(p) loop
    v_id := n->>'id'; v_made := (n->>'made')::bigint; v_edited := least((n->>'edited')::bigint, now_ms);  -- a clock that runs ahead cannot win for ever
    if v_id is null or v_made is null or v_edited is null then raise exception 'bad note'; end if;
    select * into cur from public.notes x where x.user_id = uid and x.id = v_id;

    if coalesce((n->>'deleted')::boolean, false) then
      if cur.id is not null and not cur.deleted then
        delete from public.note_items x where x.user_id = uid and x.note_id = v_id;
        update public.notes set deleted = true, edited = v_edited, data = '{}', bytes = 0, seq = nextval('public.notes_seq') where user_id = uid and id = v_id;
      end if;
      continue;
    end if;
    if cur.id is not null and cur.deleted and v_made <= cur.edited then gone := gone || v_id; continue; end if; -- deleted on another device
    if jsonb_typeof(n->'data') is distinct from 'object' or octet_length((n->'data')::text) > 120000 then raise exception 'bad note'; end if;

    if cur.id is null then
      if (select count(*) from public.notes x where x.user_id = uid and not x.deleted) >= 1000 then raise exception 'notes full'; end if;
      insert into public.notes (user_id, id, data, made, edited, seq) values (uid, v_id, n->'data', v_made, v_edited, nextval('public.notes_seq'));
    elsif cur.deleted then
      update public.notes set data = n->'data', made = v_made, reborn = cur.edited, edited = v_edited, deleted = false, seq = nextval('public.notes_seq') where user_id = uid and id = v_id;
    elsif v_edited >= cur.edited then
      update public.notes set data = n->'data', edited = v_edited, seq = nextval('public.notes_seq') where user_id = uid and id = v_id;
    end if;

    if jsonb_typeof(coalesce(n->'items', '[]')) <> 'array' or jsonb_array_length(coalesce(n->'items', '[]')) > 2000 then raise exception 'bad items'; end if;
    with come as (
      select distinct on (i->>'id') i->>'id' as id, case when jsonb_typeof(i->'data') = 'object' then i->'data' end as data, least((i->>'edited')::bigint, now_ms) as edited
      from jsonb_array_elements(coalesce(n->'items', '[]')) i order by i->>'id', (i->>'edited')::bigint desc
    ), old as (
      select x.id, coalesce(octet_length(x.data::text), 0) as size, x.edited from public.note_items x join come on come.id = x.id where x.user_id = uid and x.note_id = v_id
    ), done as (
      insert into public.note_items as t (user_id, note_id, id, data, edited, seq)
      select uid, v_id, come.id, come.data, come.edited, nextval('public.notes_seq') from come left join old on old.id = come.id where old.id is null or come.edited >= old.edited
      on conflict (user_id, note_id, id) do update set data = excluded.data, edited = excluded.edited, seq = excluded.seq
      returning t.id, coalesce(octet_length(t.data::text), 0) as size
    )
    select coalesce(sum(done.size - coalesce(old.size, 0)), 0) into grown from done left join old on old.id = done.id;
    if grown <> 0 then update public.notes set bytes = bytes + grown where user_id = uid and id = v_id; end if;
    -- 30 MB of ink per student (about 50,000 strokes). Erasing is always allowed.
    if grown > 0 and (select sum(x.bytes) from public.notes x where x.user_id = uid) > 30000000 then raise exception 'notes full'; end if;
  end loop;

  return jsonb_build_object('from', v_from, 'now', now_ms, 'gone', to_jsonb(gone),
    'to', greatest(coalesce((select max(x.seq) from public.notes x where x.user_id = uid), 0), coalesce((select max(x.seq) from public.note_items x where x.user_id = uid), 0)));
end $$;

/* Everything after p_after, oldest first, one page at a time. */
create or replace function public.pull_notes(p_after bigint, p_limit int default 600) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lim int := least(greatest(coalesce(p_limit, 600), 1), 1000); res jsonb;
begin
  if uid is null then raise exception 'sign in first'; end if;
  with page as (
    select * from (
      (select x.seq, 'note' as kind, x.id as note, null::text as id, x.data, x.made, x.edited, x.deleted, x.reborn from public.notes x where x.user_id = uid and x.seq > p_after order by x.seq limit lim)
      union all
      (select x.seq, 'item', x.note_id, x.id, x.data, null::bigint, x.edited, x.data is null, (select h.reborn from public.notes h where h.user_id = uid and h.id = x.note_id) from public.note_items x where x.user_id = uid and x.seq > p_after order by x.seq limit lim)
    ) a order by a.seq limit lim
  )
  select jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('note', note, 'id', id, 'made', made, 'edited', edited, 'deleted', deleted, 'reborn', nullif(reborn, 0))) || jsonb_build_object('data', data) order by seq), '[]'),
    'to', coalesce(max(seq), p_after), 'more', count(*) = lim, 'now', (extract(epoch from clock_timestamp()) * 1000)::bigint) into res from page;
  return res;
end $$;

revoke execute on function public.push_notes(jsonb), public.pull_notes(bigint, int) from public, anon, authenticated;
grant execute on function public.push_notes(jsonb), public.pull_notes(bigint, int) to authenticated;
