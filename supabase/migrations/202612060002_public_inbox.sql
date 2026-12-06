create table public.waitlist_interests (
  id uuid primary key default gen_random_uuid(),
  category text not null check(category in ('list','book','buy','sell','owner','marketplace')),
  name text check(length(name) between 1 and 160),
  email text not null check(email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  phone text check(length(phone)<=25),
  brand text check(length(brand)<=160),
  city text check(length(city)<=120),
  budget bigint check(budget between 0 and 100000000000),
  reason text check(length(reason)<=1000),
  created_at timestamptz not null default now(),
  unique(category,email)
);
create table public.contact_enquiries (
  id uuid primary key default gen_random_uuid(),
  category text not null check(category in ('general','correction','listing','partnership','franchise','technical','feedback')),
  name text not null check(length(btrim(name)) between 1 and 160),
  email text not null check(email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  message text not null check(length(btrim(message)) between 10 and 4000),
  created_at timestamptz not null default now()
);
create index waitlist_interests_newest on public.waitlist_interests(created_at desc,id);
create index contact_enquiries_newest on public.contact_enquiries(created_at desc,id);
alter table public.waitlist_interests enable row level security;
alter table public.contact_enquiries enable row level security;
revoke all on public.waitlist_interests,public.contact_enquiries from public,anon,authenticated;
grant select on public.waitlist_interests,public.contact_enquiries to authenticated;
create policy "Editors read waitlist interests" on public.waitlist_interests for select to authenticated using((select private.is_admin()));
create policy "Editors read contact enquiries" on public.contact_enquiries for select to authenticated using((select private.is_admin()));

insert into public.waitlist_interests(category,email,created_at)
select 'book',email,joined_at from public.booking_waitlist
on conflict(category,email) do nothing;

create table private.public_request_limits (
  scope text not null,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null,
  primary key(scope,bucket,window_start)
);
create index public_request_expiry on private.public_request_limits(window_start);
revoke all on private.public_request_limits from public,anon,authenticated;
create function private.admit_public_request(p_scope text,p_bucket text,p_limit int)
returns boolean language plpgsql security invoker set search_path='' as $$
declare accepted integer;
begin
  delete from private.public_request_limits where window_start < now()-interval '2 hours';
  insert into private.public_request_limits(scope,bucket,window_start,hits)
    values(p_scope,p_bucket,date_bin(interval '15 minutes',now(),timestamptz '2026-01-01 00:00:00+00'),1)
  on conflict(scope,bucket,window_start) do update set hits=private.public_request_limits.hits+1
    where private.public_request_limits.hits<p_limit
  returning hits into accepted;
  return accepted is not null;
end
$$;
revoke all on function private.admit_public_request(text,text,int) from public,anon,authenticated;

create or replace function public.join_booking_waitlist(p_email text)
returns void language plpgsql security definer set search_path='' as $$
declare email_address text:=lower(btrim(p_email));
begin
  if not private.admit_public_request('legacy_booking','global',100) then
    raise exception using errcode='P0001',message='Rate limited';
  end if;
  insert into public.booking_waitlist(email) values(email_address) on conflict(email) do nothing;
  insert into public.waitlist_interests(category,email) values('book',email_address) on conflict(category,email) do nothing;
end
$$;

create function public.receive_public_submission(p_kind text,p_fields jsonb,p_client text,p_sender text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_kind is null or p_kind not in ('waitlist','contact') or p_client is null or p_client !~ '^[0-9a-f]{64}$'
    or p_sender is null or p_sender !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023',message='Invalid submission';
  end if;
  if not private.admit_public_request(p_kind||'_sender',p_sender,3)
    or not private.admit_public_request(p_kind||'_client',p_client,20) then return false; end if;
  if p_kind='contact' then
    insert into public.contact_enquiries(category,name,email,message)
    values(p_fields->>'category',p_fields->>'name',p_fields->>'email',p_fields->>'message');
  else
    insert into public.waitlist_interests(category,name,email,phone,brand,city,budget,reason)
    values(p_fields->>'category',p_fields->>'name',p_fields->>'email',p_fields->>'phone',
      p_fields->>'brand',p_fields->>'city',(p_fields->>'budget')::bigint,p_fields->>'reason')
    on conflict(category,email) do nothing;
  end if;
  return true;
end
$$;
revoke all on function public.receive_public_submission(text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.receive_public_submission(text,jsonb,text,text) to service_role;
