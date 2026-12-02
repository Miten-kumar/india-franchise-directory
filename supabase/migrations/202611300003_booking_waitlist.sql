create table public.booking_waitlist (
  email text primary key check (
    email = lower(btrim(email))
    and length(email) between 3 and 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  joined_at timestamptz not null default now()
);
alter table public.booking_waitlist enable row level security;
revoke all on public.booking_waitlist from public, anon, authenticated;
grant select on public.booking_waitlist to authenticated;
create policy "Editors read booking waitlist" on public.booking_waitlist
  for select to authenticated using ((select private.is_admin()));

create function public.join_booking_waitlist(p_email text)
returns void language sql security definer set search_path='' as $$
  insert into public.booking_waitlist(email) values(lower(btrim(p_email)))
  on conflict(email) do nothing;
$$;
revoke all on function public.join_booking_waitlist(text) from public;
grant execute on function public.join_booking_waitlist(text) to anon, authenticated;
