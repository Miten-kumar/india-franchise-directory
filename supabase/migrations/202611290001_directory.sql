create schema if not exists private;
create table public.directory_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.directory_admins enable row level security;
create policy "Read own membership" on public.directory_admins for select to authenticated using(user_id=auth.uid());
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.directory_admins where user_id=(select auth.uid()))
$$;
grant usage on schema private to authenticated, anon;
revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated,anon;
create table public.brands (
 slug text primary key check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 profile jsonb not null,
 status text not null default 'draft' check(status in ('draft','published')),
 updated_at timestamptz not null default now(),
 revision integer not null default 1,
 reviewed boolean not null default false,
 confirmation jsonb,
 check (profile ?& array['name','website','category','description','models','sources']),
 check (profile->>'category' in ('Food & Beverage','Retail','Education','Health & Wellness','Services','Other')),
 check (status <> 'published' or jsonb_array_length(profile->'sources')>0)
);
create unique index brands_name_key on public.brands(lower(trim(profile->>'name')));
create table public.outlet_locations (
 id bigint generated always as identity primary key, brand_slug text not null references public.brands(slug) on delete cascade,
 state text not null, city text not null, source text not null
);
create table public.franchise_territories (
 id bigint generated always as identity primary key, brand_slug text not null references public.brands(slug) on delete cascade,
 state text not null, city text, status text not null check(status in ('open','closed','unknown')), source text not null
);
create index outlet_brand on public.outlet_locations(brand_slug);
create index territory_brand on public.franchise_territories(brand_slug);
create table public.brand_reviews (
 id uuid primary key default gen_random_uuid(), brand_slug text not null references public.brands(slug),
 kind text not null check(kind in ('confirm','correction','removal')),
 name text not null check(length(trim(name)) between 1 and 160),
 role text not null check(length(trim(role)) between 1 and 160),
 email text not null check(length(email)<=254 and email ~ '^[^ @]+@[^ @]+\.[^ @]+$'),
 message text not null check(length(trim(message)) between 5 and 4000),
 status text not null default 'pending' check(status in ('pending','resolved','dismissed')),
 created_at timestamptz not null default now(), reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz, authority_note text, confirmed_scope text, confirmed_on date
);
alter table public.brands enable row level security;
alter table public.outlet_locations enable row level security;
alter table public.franchise_territories enable row level security;
alter table public.brand_reviews enable row level security;
create policy "Published or admin" on public.brands for select using(status='published' or (select private.is_admin()));
create policy "Public outlet footprint" on public.outlet_locations for select using(exists(select 1 from public.brands b where b.slug=brand_slug));
create policy "Public territory records" on public.franchise_territories for select using(exists(select 1 from public.brands b where b.slug=brand_slug));
create policy "Moderators read submissions" on public.brand_reviews for select to authenticated using((select private.is_admin()));
revoke all on public.brands,public.directory_admins,public.outlet_locations,public.franchise_territories,public.brand_reviews from public,anon,authenticated;
grant select on public.brands,public.outlet_locations,public.franchise_territories to anon,authenticated;
grant select on public.directory_admins,public.brand_reviews to authenticated;
-- All writes pass through narrow RPCs. Child replacements and publication are atomic.
create function public.save_brand(p_data jsonb,p_status text,p_reviewed boolean,p_revision integer)
returns void language plpgsql security definer set search_path='' as $$
declare s text:=p_data->>'slug'; rec jsonb;
begin
 if not private.is_admin() and coalesce(auth.role(),'') <> 'service_role' then raise exception 'Admin access required'; end if;
 if p_status='published' and ((not p_reviewed and coalesce(auth.role(),'') <> 'service_role') or jsonb_array_length(p_data->'sources')=0 or jsonb_array_length(p_data->'models')=0) then raise exception 'Review a franchise model and its first-party source before publishing'; end if;
 if p_revision=0 then
  insert into public.brands(slug,profile,status,reviewed) values(s,p_data-array['slug','locations','territories'],p_status,p_reviewed);
 else
  update public.brands set profile=p_data-array['slug','locations','territories'],status=p_status,reviewed=p_reviewed,updated_at=now(),revision=revision+1,
  confirmation=case when profile=p_data-array['slug','locations','territories'] and p_status='published'
    and coalesce((select jsonb_agg(to_jsonb(l)-array['id','brand_slug'] order by l.id) from public.outlet_locations l where l.brand_slug=s),'[]'::jsonb)=p_data->'locations'
    and coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(t)-array['id','brand_slug']) order by t.id) from public.franchise_territories t where t.brand_slug=s),'[]'::jsonb)=p_data->'territories'
    then confirmation else null end
  where slug=s and revision=p_revision;
  if not found then raise exception 'Profile changed. Reload before saving.'; end if;
 end if;
 delete from public.outlet_locations where brand_slug=s;
 delete from public.franchise_territories where brand_slug=s;
 for rec in select jsonb_array_elements(p_data->'locations') loop
  insert into public.outlet_locations(brand_slug,state,city,source) values(s,rec->>'state',rec->>'city',rec->>'source');
 end loop;
 for rec in select jsonb_array_elements(p_data->'territories') loop
  insert into public.franchise_territories(brand_slug,state,city,status,source) values(s,rec->>'state',rec->>'city',rec->>'status',rec->>'source');
 end loop;
end $$;
-- The caller cannot provide moderation status, timestamps or verification metadata.
create function public.submit_brand_review(p_slug text,p_kind text,p_name text,p_role text,p_email text,p_message text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.brands where slug=p_slug and status='published' for share) then raise exception 'Profile unavailable'; end if;
 insert into public.brand_reviews(brand_slug,kind,name,role,email,message) values(p_slug,p_kind,p_name,p_role,p_email,p_message);
end $$;
create function public.moderate_review(p_id uuid,p_action text,p_note text,p_scope text,p_date date)
returns void language plpgsql security definer set search_path='' as $$
declare r public.brand_reviews;
begin
 if not private.is_admin() then raise exception 'Admin access required'; end if;
 select * into strict r from public.brand_reviews where id=p_id and status='pending' for update;
 if p_action='verify' then
  if r.kind<>'confirm' or coalesce(length(trim(p_note)),0)<5 or coalesce(length(trim(p_scope)),0)<5 or p_date is null or p_date>current_date then raise exception 'Document authority, scope and confirmation date'; end if;
  update public.brands set confirmation=jsonb_build_object('scope',p_scope,'date',p_date), updated_at=now(), revision=revision+1 where slug=r.brand_slug and status='published';
  if not found then raise exception 'Publish the reviewed profile first'; end if;
 elsif p_action not in ('resolve','dismiss') then raise exception 'Invalid decision'; end if;
 update public.brand_reviews set status=case when p_action='dismiss' then 'dismissed' else 'resolved' end,reviewed_at=now(),reviewed_by=auth.uid(),authority_note=p_note,confirmed_scope=p_scope,confirmed_on=p_date where id=p_id;
end $$;
revoke all on function public.save_brand(jsonb,text,boolean,integer),public.submit_brand_review(text,text,text,text,text,text),public.moderate_review(uuid,text,text,text,date) from public,anon,authenticated;
grant execute on function public.save_brand(jsonb,text,boolean,integer),public.moderate_review(uuid,text,text,text,date) to authenticated;
grant execute on function public.submit_brand_review(text,text,text,text,text,text) to anon,authenticated;

grant execute on function public.save_brand(jsonb,text,boolean,integer) to service_role;
