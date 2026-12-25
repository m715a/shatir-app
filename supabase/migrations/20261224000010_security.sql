-- Security before launch: an upload allowance for every student, and two-step sign-in that the DATABASE asks for.
-- Safe to run more than once.

-- ───────────── upload allowance ─────────────
-- Files are private already, but nothing stopped one visitor from filling the whole project. Change the numbers here only.
-- The size of the new file is not known while the rule is checked, so a student can pass the limit by one file at most per upload under way.
create or replace function public.storage_room(p_bucket text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); guest boolean; files int; used bigint; mb constant bigint := 1048576;
begin
  if uid is null or coalesce((select p.banned from public.profiles p where p.id = uid), false) then return false; end if;
  select coalesce(u.is_anonymous, false) into guest from auth.users u where u.id = uid;
  select count(*), coalesce(sum((o.metadata->>'size')::bigint), 0) into files, used
    from storage.objects o where o.bucket_id = p_bucket and o.name like uid::text || '/%';
  return case p_bucket
    when 'avatars' then files < 10
    when 'materials' then case when guest then files < 10 and used < 40 * mb else files < 200 and used < 200 * mb end
    else false end;
end $$;
revoke execute on function public.storage_room(text) from public, anon;
grant execute on function public.storage_room(text) to authenticated; -- the rules below run as the student; it only says yes or no about their own folder

drop policy if exists "avatar owner write" on storage.objects;
create policy "avatar owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.storage_room('avatars')));
drop policy if exists "materials owner write" on storage.objects;
create policy "materials owner write" on storage.objects for insert to authenticated
  with check (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.storage_room('materials')));

-- ───────────── two-step sign-in for admins ─────────────
-- Once an admin has added an authenticator app, the password alone is worth nothing: every admin function and rule asks is_admin().
-- An admin who has not added one yet still gets in, so nobody is locked out by this file.
-- Lost phone: the project owner removes the factor in the Supabase dashboard (Authentication → Users).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_admin and not p.banned from public.profiles p where p.id = auth.uid()), false)
    and (coalesce(auth.jwt()->>'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified'))
$$;
