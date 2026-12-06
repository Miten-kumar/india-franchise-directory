-- Address-level evidence is independent from city coverage and franchise territories.
create table public.brand_outlets (
  brand_slug text not null references public.brands(slug),
  outlet_key text not null check (outlet_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(btrim(name)) between 1 and 200),
  state text not null check (length(btrim(state)) between 1 and 80),
  city text not null check (length(btrim(city)) between 1 and 150),
  address text not null check (length(btrim(address)) between 5 and 500),
  source text not null check (source ~ '^https://[^[:space:]]+$'),
  checked_on date not null check (checked_on <= current_date),
  listing_status text not null check (listing_status in ('listed', 'temporarily_closed', 'permanently_closed')),
  ownership text not null default 'undisclosed' check (ownership in ('undisclosed', 'company', 'franchise')),
  primary key (brand_slug, outlet_key)
);

create index brand_outlets_location on public.brand_outlets(brand_slug, state, city, outlet_key);
create unique index brand_outlets_address on public.brand_outlets(
  brand_slug, lower(btrim(state)), lower(btrim(city)),
  lower(regexp_replace(btrim(address), '[[:space:]]+', ' ', 'g'))
);

alter table public.brand_outlets enable row level security;
revoke all on public.brand_outlets from public, anon, authenticated, service_role;
grant select on public.brand_outlets to anon, authenticated;
grant select, insert, update on public.brand_outlets to service_role;

create policy "Read addresses of published brands" on public.brand_outlets
  for select to anon, authenticated
  using (exists (
    select 1 from public.brands b where b.slug = brand_slug and b.status = 'published'
  ));
