create index brands_public_name on public.brands(lower(profile->>'name'),slug) where status='published';
create index brands_public_updated on public.brands(updated_at desc,slug) where status='published';
create index outlets_geography on public.outlet_locations(state,lower(city),brand_slug);
create index territory_geography on public.franchise_territories(state,lower(city),brand_slug);

create function private.search_key(s text) returns text language sql immutable parallel safe as $$
 select trim(regexp_replace(replace(translate(lower(normalize(coalesce(s,''),NFKD)), U&'\0027\2019',''),'&',' and '),'[^[:alnum:]]+',' ','g'))
$$;

create function public.published_cities(p_state text) returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(city order by city),'[]'::jsonb) from (
  select l.city from public.outlet_locations l join public.brands b on b.slug=l.brand_slug
    where b.status='published' and (p_state='' or l.state=p_state)
  union
  select t.city from public.franchise_territories t join public.brands b on b.slug=t.brand_slug
    where b.status='published' and t.city is not null and (p_state='' or t.state=p_state)
 ) cities
$$;

-- The database counts filtered matches and returns full card data only for this page.
create function public.directory_page(f jsonb, requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with args as (
  select nullif(f->>'state','') st,nullif(lower(f->>'city'),'') city,
  nullif(f->>'availability','') availability, f->>'unknown'='1' unknowns,
  private.search_key(f->>'q') query,
  case when f->>'budget' ~ '^[0-9]{1,15}$' then (f->>'budget')::numeric end budget
 ), eligible as materialized (
  select b.slug,b.profile->>'name' name,b.profile->>'category' category,b.profile->>'subcategory' subcategory,b.updated_at
  from public.brands b cross join args a
  left join lateral (
    select count(*) n,bool_or(t.status=a.availability) hit,bool_or(t.status='unknown') unknown
    from public.franchise_territories t where t.brand_slug=b.slug
    and (a.st is null or t.state=a.st)
    and (a.city is null or lower(t.city)=a.city or (a.st=t.state and t.city is null))
  ) terr on true
  where b.status='published' and (coalesce(f->>'category','')='' or b.profile->>'category'=f->>'category')
  and (case when a.availability is null then
    (a.st is null and a.city is null) or terr.n>0 or exists(select from public.outlet_locations l where l.brand_slug=b.slug
      and (a.st is null or a.st=l.state) and (a.city is null or a.city=lower(l.city)))
    else terr.hit or ((a.unknowns or a.availability='unknown') and (terr.n=0 or terr.unknown)) end)
  and (a.budget is null or exists(select from jsonb_array_elements(b.profile->'models') as m
     where coalesce((m->>'minInvestment')::numeric,(m->>'maxInvestment')::numeric)<=a.budget
       or (a.unknowns and m->>'minInvestment' is null and m->>'maxInvestment' is null))
     or (a.unknowns and jsonb_array_length(b.profile->'models')=0))
 ), hits as materialized (
  select e.* from eligible e join public.brands b using(slug) cross join args a
  where a.query='' or exists(select from unnest(array[e.name,e.category,e.subcategory,b.profile->>'description',b.profile->>'origin']) as field
   where strpos(private.search_key(field),a.query)>0)
   or exists(select from public.outlet_locations l where l.brand_slug=e.slug and strpos(private.search_key(l.city),a.query)>0)
 ), totals as (
   select count(*) n,least(greatest(coalesce(requested_page,1),1),greatest(1,(count(*)+11)/12)) page from hits
 ), page_rows as (
   select h.* from hits h
   order by case when f->>'sort'='updated' then updated_at end desc,lower(name),slug
   limit 12 offset (select (page-1)*12 from totals)
 )
 select jsonb_build_object('total',n,'page',page,
   'rows',coalesce((select jsonb_agg((b.profile - 'sources') || jsonb_build_object('slug',b.slug,'updated',b.updated_at,'reviewed',b.reviewed,'confirmation',b.confirmation)
     order by case when f->>'sort'='updated' then p.updated_at end desc,lower(p.name),p.slug)
     from page_rows p join public.brands b using(slug)),'[]'::jsonb),
   'suggestions',coalesce((select jsonb_agg(jsonb_build_object('name',name,'category',category,'subcategory',subcategory) order by lower(name),slug) from eligible),'[]'::jsonb)
 ) from totals
$$;
revoke all on function public.directory_page(jsonb,integer),public.published_cities(text) from public;
grant execute on function public.directory_page(jsonb,integer),public.published_cities(text) to anon,authenticated;
