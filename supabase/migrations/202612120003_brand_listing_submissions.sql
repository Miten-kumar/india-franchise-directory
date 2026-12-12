-- A brand owner's self-submitted listing request: fuller than the generic
-- waitlist (category, investment, logo and cover image), stored privately until
-- an editor reads it. Submitting this never publishes or verifies anything by
-- itself; it only reaches the editorial inbox, the same way a waitlist or
-- contact submission does.
create table public.brand_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(btrim(name)) between 1 and 160),
  email text not null check(
    email = lower(btrim(email))
    and length(email) <= 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  phone text check(length(phone) <= 25),
  brand text not null check(length(btrim(brand)) between 1 and 160),
  website text check(length(website) <= 300),
  category text not null check(category in (
    'Food & Beverage','Retail','Education','Health & Wellness','Services','Other'
  )),
  origin_city text check(length(origin_city) <= 120),
  origin_state text check(length(origin_state) <= 120),
  min_investment bigint check(min_investment between 0 and 100000000000),
  max_investment bigint check(max_investment between 0 and 100000000000),
  franchise_fee bigint check(franchise_fee between 0 and 100000000000),
  area text check(length(area) <= 120),
  outlets_count integer check(outlets_count between 0 and 1000000),
  message text check(length(message) <= 2000),
  logo_path text check(length(logo_path) <= 300),
  cover_path text check(length(cover_path) <= 300),
  status text not null default 'new' check(status in ('new','contacted','converted','rejected')),
  created_at timestamptz not null default now()
);
create index brand_submissions_newest on public.brand_submissions(created_at desc,id);
alter table public.brand_submissions enable row level security;
revoke all on public.brand_submissions from public,anon,authenticated;
grant select on public.brand_submissions to authenticated;
create policy "Editors read brand submissions" on public.brand_submissions
  for select to authenticated using ((select private.is_admin()));
create policy "Editors update brand submissions" on public.brand_submissions
  for update to authenticated using ((select private.is_admin()))
  with check ((select private.is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('brand-submission-images','brand-submission-images',false,1572864,array['image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;
create policy "Editors read brand submission images" on storage.objects
  for select to authenticated using(
    bucket_id = 'brand-submission-images' and (select private.is_admin())
  );

-- Written only by the service role, from the public submission server action.
-- Rate limiting reuses the same bucket-based guard as waitlist and contact
-- submissions, under its own scope so the three never share a budget.
create function public.submit_brand_listing(
  p_fields jsonb, p_client text, p_sender text, p_logo_path text, p_cover_path text
) returns boolean language plpgsql security definer set search_path='' as $$
begin
  if p_client is null or p_client !~ '^[0-9a-f]{64}$'
    or p_sender is null or p_sender !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023',message='Invalid submission';
  end if;
  if not private.admit_public_request('brand_submission_sender',p_sender,2)
    or not private.admit_public_request('brand_submission_client',p_client,10) then
    return false;
  end if;
  insert into public.brand_submissions(
    name,email,phone,brand,website,category,origin_city,origin_state,
    min_investment,max_investment,franchise_fee,area,outlets_count,message,
    logo_path,cover_path
  ) values (
    p_fields->>'name',p_fields->>'email',p_fields->>'phone',p_fields->>'brand',
    p_fields->>'website',p_fields->>'category',p_fields->>'originCity',p_fields->>'originState',
    (p_fields->>'minInvestment')::bigint,(p_fields->>'maxInvestment')::bigint,
    (p_fields->>'franchiseFee')::bigint,p_fields->>'area',
    (p_fields->>'outletsCount')::integer,p_fields->>'message',
    p_logo_path,p_cover_path
  );
  return true;
end
$$;
revoke all on function public.submit_brand_listing(jsonb,text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_brand_listing(jsonb,text,text,text,text) to service_role;
