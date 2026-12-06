create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
grant usage on schema extensions to anon,authenticated;
alter table public.brand_outlets
  add column district text check(length(btrim(district)) between 1 and 150);
create index listed_outlet_district on public.brand_outlets(state,lower(district),brand_slug)
  where district is not null and listing_status='listed';
create index listed_outlet_city on public.brand_outlets(state,lower(city),brand_slug) where listing_status='listed';

create or replace function public.published_cities(p_state text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(city order by city),'[]'::jsonb) from (
    select l.city from public.outlet_locations l join public.brands b on b.slug=l.brand_slug
      where b.status='published' and (p_state='' or l.state=p_state)
    union
    select o.city from public.brand_outlets o join public.brands b on b.slug=o.brand_slug
      where b.status='published' and o.listing_status='listed' and (p_state='' or o.state=p_state)
    union
    select t.city from public.franchise_territories t join public.brands b on b.slug=t.brand_slug
      where b.status='published' and t.city is not null and (p_state='' or t.state=p_state)
  ) cities
$$;

create function public.published_districts(p_state text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(district order by district),'[]'::jsonb)
  from (select distinct o.district from public.brand_outlets o join public.brands b on b.slug=o.brand_slug
    where b.status='published' and o.listing_status='listed' and o.district is not null
      and (p_state='' or o.state=p_state)) matches
$$;
revoke all on function public.published_districts(text) from public;
grant execute on function public.published_districts(text) to anon,authenticated;

create or replace function public.directory_page(f jsonb, requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with args as (
  select nullif(f->>'state','') st,nullif(lower(f->>'city'),'') city,
  nullif(lower(f->>'district'),'') district,
  nullif(f->>'availability','') availability, f->>'unknown'='1' unknowns,
  private.search_key(left(f->>'q',120)) query,
  nullif(f->>'investment','') investment,
  nullif(f->>'model','') model,
  case when f->>'budget' ~ '^[0-9]{1,15}$' then (f->>'budget')::numeric end budget
 ), eligible as materialized (
  select b.slug,b.profile->>'name' name,b.profile->>'category' category,b.profile->>'subcategory' subcategory,b.updated_at,false preview,
    b.profile->>'description' description,b.profile->>'origin' origin,b.profile->'aliases' aliases
  from public.brands b cross join args a
  left join lateral (
    select count(*) n,bool_or(t.status=a.availability) hit,bool_or(t.status='unknown') unknown
    from public.franchise_territories t where t.brand_slug=b.slug
    and (a.st is null or t.state=a.st)
    and (a.city is null or lower(t.city)=a.city or (a.st=t.state and t.city is null))
    and (a.district is null or exists(select from public.brand_outlets d where d.brand_slug=t.brand_slug
      and d.listing_status='listed' and lower(d.district)=a.district and d.state=t.state
      and (t.city is null or lower(d.city)=lower(t.city)) and (a.city is null or lower(d.city)=a.city)))
  ) terr on true
  where b.status='published' and (coalesce(f->>'category','')='' or b.profile->>'category'=f->>'category')
  and (case when a.availability is null then
    (a.st is null and a.city is null) or terr.n>0 or exists(select from public.outlet_locations l where l.brand_slug=b.slug
      and (a.st is null or a.st=l.state) and (a.city is null or a.city=lower(l.city)))
    or exists(select from public.brand_outlets o where o.brand_slug=b.slug and o.listing_status='listed'
      and (a.st is null or a.st=o.state) and (a.city is null or a.city=lower(o.city)))
    else terr.hit or ((a.unknowns or a.availability='unknown') and (terr.n=0 or terr.unknown)) end)
  and (a.district is null or exists(select from public.brand_outlets o where o.brand_slug=b.slug
    and o.listing_status='listed' and lower(o.district)=a.district
    and (a.st is null or a.st=o.state) and (a.city is null or a.city=lower(o.city))))
  and ((a.investment is null and a.model is null and a.budget is null) or exists(
    select from jsonb_array_elements(b.profile->'models') m
    cross join lateral (select coalesce((m->>'minInvestment')::numeric,(m->>'maxInvestment')::numeric) starting) price
    where (a.model is null or private.search_key(m->>'type')=a.model
      or a.model=any(string_to_array(private.search_key(m->>'name'),' ')))
      and (a.investment is null or private.investment_band(price.starting)=a.investment)
      and (a.budget is null or price.starting<=a.budget or (a.unknowns and price.starting is null))
  ) or (a.investment is null and a.model is null and a.unknowns and jsonb_array_length(b.profile->'models')=0))
  union all
  select p.slug,p.name,p.category,null,p.updated,true,null,null,null
  from public.brand_previews p cross join args a
  where (coalesce(f->>'category','')='' or f->>'category'=p.category)
    and a.st is null and a.city is null and a.district is null
    and (a.availability is null or a.availability='unknown' or a.unknowns)
    and (a.budget is null or a.unknowns)
    and a.investment is null and a.model is null and coalesce(f->>'published','') <> '1'
 ), ranked as (
  select e.*,case
    when a.query='' then 0
    when private.search_key(e.name)=a.query then 1
    when exists(select from jsonb_array_elements(coalesce(e.aliases,'[]'::jsonb)) label where private.search_key(label->>'name')=a.query) then 2
    when strpos(private.search_key(e.name),a.query)=1 then 3
    when strpos(private.search_key(e.name),a.query)>0 or exists(
      select from jsonb_array_elements(coalesce(e.aliases,'[]'::jsonb)) label where strpos(private.search_key(label->>'name'),a.query)>0) then 4
    when exists(select from unnest(array[e.category,e.subcategory,e.description,e.origin]) as field
      where strpos(private.search_key(field),a.query)>0)
      or (not e.preview and exists(select from public.outlet_locations l where l.brand_slug=e.slug
        and (strpos(private.search_key(l.city),a.query)>0 or strpos(private.search_key(l.state),a.query)>0))) then 5
    when length(a.query)>=4 and extensions.similarity(private.search_key(e.name),a.query)>=0.42 then 6
  end relevance
  from eligible e cross join args a
 ), hits as materialized (
  select * from ranked where relevance is not null
 ), totals as (
   select count(*) n,least(greatest(coalesce(requested_page,1),1),greatest(1,(count(*)+11)/12)) page from hits
 ), page_rows as (
   select h.* from hits h
   order by case when f->>'sort'='updated' then updated_at end desc,case when coalesce(f->>'sort','') not in ('name','updated') then relevance end,lower(name),slug
   limit 12 offset (select (page-1)*12 from totals)
 )
 select jsonb_build_object('total',n,'page',page,
   'rows',coalesce((select jsonb_agg(case when p.preview then
      jsonb_build_object('kind','preview','slug',p.slug,'name',p.name,'category',p.category)
      else (b.profile - 'sources') || jsonb_build_object('slug',b.slug,'updated',b.updated_at,'reviewed',b.reviewed,'confirmation',b.confirmation) end
     order by case when f->>'sort'='updated' then p.updated_at end desc,case when coalesce(f->>'sort','') not in ('name','updated') then p.relevance end,lower(p.name),p.slug)
     from page_rows p left join public.brands b on not p.preview and p.slug=b.slug and b.status='published'),'[]'::jsonb),
   'suggestions',coalesce((select jsonb_agg(jsonb_build_object('name',name,'category',category,'subcategory',subcategory,'aliases',aliases) order by lower(name),slug) from (select * from hits where f->>'suggest'='1' order by relevance,lower(name),slug limit 24) suggestions),'[]'::jsonb)
 ) from totals
$$;
