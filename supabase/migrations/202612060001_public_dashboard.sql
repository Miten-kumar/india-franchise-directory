-- Existing records have no established first publication timestamp.
alter table public.brands add column first_published_at timestamptz;

create function private.record_first_publication()
returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='published' and new.first_published_at is null
    and (tg_op='INSERT' or old.status is distinct from new.status) then
    new.first_published_at=now();
  end if;
  return new;
end
$$;
revoke all on function private.record_first_publication() from public;
create trigger record_first_publication before insert or update of status on public.brands
for each row execute function private.record_first_publication();

create index brands_public_first_publication on public.brands(first_published_at desc)
where status='published' and first_published_at is not null;

create function private.investment_band(p_price numeric)
returns text language sql immutable strict parallel safe set search_path='' as $$
  select case when p_price < 100000 then 'under-1-lakh'
    when p_price < 500000 then '1-to-5-lakh' when p_price < 1000000 then '5-to-10-lakh'
    when p_price < 2000000 then '10-to-20-lakh' when p_price < 5000000 then '20-to-50-lakh'
    when p_price <= 10000000 then '50-lakh-to-1-crore' else 'above-1-crore' end
$$;
revoke all on function private.investment_band(numeric) from public;
grant execute on function private.investment_band(numeric) to anon,authenticated;

create function public.catalogue_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
  with published as materialized (
    select slug, profile, reviewed, confirmation, first_published_at, updated_at
    from public.brands where status='published'
  ), city_index as materialized (
    select distinct l.state,l.city from public.outlet_locations l join published b on b.slug=l.brand_slug
    union
    select o.state,o.city from public.brand_outlets o join published b on b.slug=o.brand_slug where o.listing_status='listed'
    union
    select t.state,t.city from public.franchise_territories t join published b on b.slug=t.brand_slug
    where t.status in ('open','closed')
  ), regional as (
    select p.slug,p.profile,p.reviewed,p.confirmation
    from published p
    where p.profile->>'origin' like '%,%'
      and exists (select from city_index l
        where l.state not in ('Delhi','Chandigarh') and strpos(lower(p.profile->>'origin'),lower(l.state))>0)
    order by md5(p.slug || current_date::text) limit 6
  ), sourced as (
    select slug,profile->>'name' name,profile->>'category' category,
      (select max(s->>'checked') from jsonb_array_elements(profile->'sources') s) as checked
    from published where reviewed or confirmation is not null
  )
  select jsonb_build_object(
    'published', (select count(*) from published),
    'outlets', (select count(*) from public.brand_outlets o join published b on b.slug=o.brand_slug where o.listing_status='listed'),
    'categories', (select count(distinct profile->>'category') from published),
    'states', (select count(distinct state) from city_index),
    'cities', (select count(*) from city_index where city is not null),
    'investments', (select count(*) from published where exists (
      select 1 from jsonb_array_elements(profile->'models') m
      where jsonb_typeof(m->'minInvestment')='number' or jsonb_typeof(m->'maxInvestment')='number'
    )),
    'openTerritories', (select count(distinct t.brand_slug) from public.franchise_territories t join published b on b.slug=t.brand_slug where t.status='open'),
    'recentAdded', (select count(*) from published where first_published_at >= now()-interval '30 days'),
    'recentUpdated', (select count(*) from published where updated_at >= now()-interval '30 days'),
    'regional', (select coalesce(jsonb_agg(
      (profile-'sources') || jsonb_build_object('slug',slug,'reviewed',reviewed,'confirmation',confirmation)
    ),'[]'::jsonb) from regional),
    'availableBands', (select coalesce(jsonb_agg(distinct private.investment_band(price)), '[]'::jsonb)
      from published cross join lateral jsonb_array_elements(profile->'models') m
      cross join lateral (select coalesce((m->>'minInvestment')::numeric,(m->>'maxInvestment')::numeric) price) amounts
      where price is not null),
    'locations', coalesce((select jsonb_agg(jsonb_build_object('state',r.state,'city',r.city)) from (
      select state,city from city_index where city is not null order by state,city
    ) r),'[]'::jsonb),
    'added', coalesce((select jsonb_agg(to_jsonb(r)) from (
      select slug,profile->>'name' name,profile->>'category' category,first_published_at as date
      from published where first_published_at is not null order by first_published_at desc,slug limit 5
    ) r),'[]'::jsonb),
    'updated', coalesce((select jsonb_agg(to_jsonb(r)) from (
      select slug,profile->>'name' name,profile->>'category' category,updated_at as date
      from published order by updated_at desc,slug limit 5
    ) r),'[]'::jsonb),
    'verified', coalesce((select jsonb_agg(to_jsonb(r)) from (
      select slug,name,category,checked as date from sourced where checked is not null order by checked desc,slug limit 5
    ) r),'[]'::jsonb),
    'featured', coalesce((select jsonb_agg(r.card) from (
      select (profile-'sources') || jsonb_build_object('slug',slug,'reviewed',reviewed,'confirmation',confirmation) card
      from published where profile @> '{"featured":true}' order by slug limit 6
    ) r),'[]'::jsonb)
  )
$$;

revoke all on function public.catalogue_summary() from public;
grant execute on function public.catalogue_summary() to anon,authenticated;
