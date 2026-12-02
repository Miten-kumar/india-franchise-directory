-- Explicitly released identity snapshots. Research edits and newly imported drafts stay private.
create table public.brand_previews (
  slug text primary key references public.brands(slug) on delete cascade,
  name text not null,
  category text not null,
  website text check (website ~ '^https://[a-zA-Z0-9.-]+/$'),
  revision integer not null,
  updated timestamptz not null default now()
);
alter table public.brand_previews enable row level security;
revoke all on public.brand_previews from public,anon,authenticated;
grant select on public.brand_previews to anon,authenticated;
create policy "Public brand identities" on public.brand_previews for select using(true);

create function private.withdraw_brand_preview() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  delete from public.brand_previews where slug=new.slug;
  return new;
end $$;
revoke all on function private.withdraw_brand_preview() from public;
create trigger replace_brand_preview after update of status on public.brands
for each row when (new.status='published') execute function private.withdraw_brand_preview();
create trigger withdraw_held_preview after insert on private.collection_editor_decisions
for each row when (new.decision in ('reject','hold')) execute function private.withdraw_brand_preview();

-- Preview submissions go through the ordinary editorial inbox. Only a complete
-- published revision may later receive representative-confirmed status.
create or replace function public.submit_brand_review(p_slug text,p_kind text,p_name text,p_role text,p_email text,p_message text,p_revision integer)
returns void language plpgsql security definer set search_path='' as $$
declare version integer;
begin
  select revision into version from public.brands where slug=p_slug and status='published' and revision=p_revision for share;
  if not found then
    perform 1 from public.brand_previews where slug=p_slug and revision=p_revision for share;
    if not found then raise exception 'Profile unavailable'; end if;
  end if;
  insert into public.brand_reviews(brand_slug,kind,name,role,email,message,profile_revision)
  values(p_slug,p_kind,p_name,p_role,p_email,p_message,version);
end $$;

create or replace function public.directory_page(f jsonb, requested_page integer)
returns jsonb language sql stable security invoker set search_path='' as $$
 with args as (
  select nullif(f->>'state','') st,nullif(lower(f->>'city'),'') city,
  nullif(f->>'availability','') availability, f->>'unknown'='1' unknowns,
  private.search_key(f->>'q') query,
  case when f->>'budget' ~ '^[0-9]{1,15}$' then (f->>'budget')::numeric end budget
 ), eligible as materialized (
  select b.slug,b.profile->>'name' name,b.profile->>'category' category,b.profile->>'subcategory' subcategory,b.updated_at,false preview,
    b.profile->>'description' description,b.profile->>'origin' origin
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
  union all
  select p.slug,p.name,p.category,null,p.updated,true,null,null
  from public.brand_previews p cross join args a
  where (coalesce(f->>'category','')='' or f->>'category'=p.category)
    and a.st is null and a.city is null
    and (a.availability is null or a.availability='unknown' or a.unknowns)
    and (a.budget is null or a.unknowns)
 ), hits as materialized (
  select e.* from eligible e cross join args a
  where a.query='' or exists(select from unnest(array[e.name,e.category,e.subcategory,e.description,e.origin]) as field
   where strpos(private.search_key(field),a.query)>0)
   or (not e.preview and exists(select from public.outlet_locations l where l.brand_slug=e.slug and strpos(private.search_key(l.city),a.query)>0))
 ), totals as (
   select count(*) n,least(greatest(coalesce(requested_page,1),1),greatest(1,(count(*)+11)/12)) page from hits
 ), page_rows as (
   select h.* from hits h
   order by case when f->>'sort'='updated' then updated_at end desc,lower(name),slug
   limit 12 offset (select (page-1)*12 from totals)
 )
 select jsonb_build_object('total',n,'page',page,
   'rows',coalesce((select jsonb_agg(case when p.preview then
      jsonb_build_object('kind','preview','slug',p.slug,'name',p.name,'category',p.category)
      else (b.profile - 'sources') || jsonb_build_object('slug',b.slug,'updated',b.updated_at,'reviewed',b.reviewed,'confirmation',b.confirmation) end
     order by case when f->>'sort'='updated' then p.updated_at end desc,lower(p.name),p.slug)
     from page_rows p left join public.brands b on not p.preview and p.slug=b.slug and b.status='published'),'[]'::jsonb),
   'suggestions',coalesce((select jsonb_agg(jsonb_build_object('name',name,'category',category,'subcategory',subcategory) order by lower(name),slug) from eligible),'[]'::jsonb)
 ) from totals
$$;
