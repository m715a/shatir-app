-- Paying for a plan through Qi Card. The website's server opens an order, Qi takes the money on its own page, and the server
-- asks Qi before it settles the order. No card number ever reaches us. Safe to run more than once.
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),                     -- also Qi's requestId
  user_id uuid references auth.users(id) on delete set null,         -- the record of the money stays when an account is deleted
  plan text not null check (plan in ('super_1m', 'max_1m', 'max_2m')),
  amount int not null check (amount > 0),                            -- Iraqi dinars
  provider_id text unique,
  status text not null default 'open' check (status in ('open', 'paid')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payments_user on public.payments (user_id, created_at desc);
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;

create or replace function public.pay_open(p_user uuid, p_plan text, p_amount int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare oid uuid;
begin
  perform public.assert_active(p_user);
  if coalesce((select u.is_anonymous from auth.users u where u.id = p_user), true) then raise exception 'account required'; end if; -- a guest is erased after 30 days
  if (select count(*) from public.payments where user_id = p_user and created_at > now() - interval '1 hour') >= 10 then raise exception 'too many tries'; end if;
  insert into public.payments (user_id, plan, amount) values (p_user, p_plan, p_amount) returning id into oid;
  return oid;
end $$;

-- Called only after Qi itself said the money arrived. True the first time, false for every repeat.
-- Time already bought is never lost: the same plan adds up, Super days become half as many Max days, and Super bought during Max adds half of it to Max.
create or replace function public.pay_settle(p_order uuid, p_provider_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare o public.payments; s public.subscriptions; now_tier text; left_time interval; add_time interval; till timestamptz; give text;
begin
  select * into o from public.payments where id = p_order for update;
  if not found then raise exception 'unknown order'; end if;
  if o.status = 'paid' then return false; end if;
  if o.provider_id is distinct from p_provider_id then raise exception 'wrong payment'; end if;
  update public.payments set status = 'paid', paid_at = now() where id = o.id;
  if o.user_id is null then return false; end if;
  select * into s from public.subscriptions where user_id = o.user_id for update;
  now_tier := public.tier_of(o.user_id);
  left_time := case when now_tier = 'free' then interval '0' else s.until - now() end;
  add_time := case o.plan when 'max_2m' then interval '2 months' else interval '1 month' end;
  give := o.plan;
  if o.plan = 'super_1m' and now_tier = 'max' then give := 'max_1m'; till := s.until + add_time / 2;
  elsif o.plan <> 'super_1m' and now_tier = 'super' then till := now() + left_time / 2 + add_time;
  else till := now() + left_time + add_time; end if;
  return public.billing_apply('qi:' || p_provider_id, o.user_id, 'paid', give, till, false, p_provider_id);
end $$;
revoke execute on function public.pay_open(uuid, text, int), public.pay_settle(uuid, text) from public, anon, authenticated;
grant execute on function public.pay_open(uuid, text, int), public.pay_settle(uuid, text) to service_role;
grant select, insert, update on public.payments to service_role;
