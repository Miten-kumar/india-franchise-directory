create table public.franchisor_organizations (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null check(length(btrim(legal_name)) between 2 and 200),
  authority_source text not null check(length(authority_source)<=1000 and authority_source ~ '^https?://'),
  verified_on date not null default current_date,
  verified_by uuid references auth.users(id) on delete set null
);
create unique index franchisor_legal_identity on public.franchisor_organizations(lower(btrim(legal_name)));
create table public.franchisor_members (
  organization_id uuid not null references public.franchisor_organizations(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check(role in ('owner','team')),
  primary key(organization_id,user_id)
);
create index franchisor_member_account on public.franchisor_members(user_id);
create table public.franchisor_brands (
  brand_slug text primary key references public.brands(slug),
  organization_id uuid not null references public.franchisor_organizations(id),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now()
);
create table public.brand_owner_claims (
  id uuid primary key default gen_random_uuid(),
  brand_slug text not null references public.brands(slug),
  requester uuid not null references auth.users(id) on delete cascade,
  legal_name text not null check(length(btrim(legal_name)) between 2 and 200),
  evidence text not null check(length(btrim(evidence)) between 10 and 3000),
  status text not null default 'pending' check(status in ('pending','approved','declined')),
  made_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  decision_note text
);
create unique index one_open_brand_claim on public.brand_owner_claims(brand_slug,requester) where status='pending';
create table public.brand_owner_updates (
  id uuid primary key default gen_random_uuid(),
  brand_slug text not null references public.franchisor_brands(brand_slug),
  organization_id uuid not null references public.franchisor_organizations(id),
  requester uuid not null references auth.users(id) on delete cascade,
  profile_revision integer not null,
  field text not null check(field in ('description','investment','models','outlets','territories','contact','application','logo','support')),
  proposed text not null check(length(btrim(proposed)) between 5 and 4000),
  evidence_url text not null check(length(evidence_url)<=1000 and evidence_url ~ '^https?://'),
  status text not null default 'pending' check(status in ('pending','approved','declined')),
  made_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  decision_note text
);
create table private.owner_portal_settings (id boolean primary key default true check(id), claims_enabled boolean not null default false);
insert into private.owner_portal_settings default values;
create table private.directory_super_admins (
  user_id uuid primary key references public.directory_admins(user_id) on delete cascade
);
alter table public.franchisor_organizations enable row level security;
alter table public.franchisor_members enable row level security;
alter table public.franchisor_brands enable row level security;
alter table public.brand_owner_claims enable row level security;
alter table public.brand_owner_updates enable row level security;
revoke all on public.franchisor_organizations,public.franchisor_members,public.franchisor_brands,public.brand_owner_claims,public.brand_owner_updates from public,anon,authenticated;
grant select on public.franchisor_organizations,public.franchisor_members,public.franchisor_brands,public.brand_owner_claims,public.brand_owner_updates to authenticated;

create function private.is_franchisor_member(p_org uuid,p_owner_only boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.franchisor_members where organization_id=p_org and user_id=(select auth.uid())
    and (not p_owner_only or role='owner'))
$$;
revoke all on function private.is_franchisor_member(uuid,boolean) from public;
grant execute on function private.is_franchisor_member(uuid,boolean) to authenticated;
create policy "Read permitted organizations" on public.franchisor_organizations for select to authenticated
  using((select private.is_admin()) or private.is_franchisor_member(id));
create policy "Read permitted membership" on public.franchisor_members for select to authenticated
  using((select private.is_admin()) or private.is_franchisor_member(organization_id));
create policy "Read permitted brands" on public.franchisor_brands for select to authenticated
  using((select private.is_admin()) or private.is_franchisor_member(organization_id));
create policy "Read permitted claims" on public.brand_owner_claims for select to authenticated
  using((select private.is_admin()) or requester=(select auth.uid()));
create policy "Read permitted updates" on public.brand_owner_updates for select to authenticated
  using((select private.is_admin()) or private.is_franchisor_member(organization_id));

create function public.submit_owner_claim(p_slug text,p_legal text,p_evidence text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not coalesce((select claims_enabled from private.owner_portal_settings where id),false) then
    raise insufficient_privilege using message='Brand claims are closed';
  end if;
  if not exists(select 1 from public.brands where slug=p_slug and status='published') then raise no_data_found; end if;
  insert into public.brand_owner_claims(brand_slug,requester,legal_name,evidence)
    values(p_slug,auth.uid(),btrim(p_legal),btrim(p_evidence))
  on conflict(brand_slug,requester) where status='pending' do nothing;
end
$$;

create function public.review_owner_claim(p_id uuid,p_approve boolean,p_note text,p_source text)
returns void language plpgsql security definer set search_path='' as $$
declare claim public.brand_owner_claims; org uuid; linked_org uuid;
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  if coalesce(length(btrim(p_note)),0) not between 10 and 3000 or p_approve is null then raise invalid_parameter_value; end if;
  select * into strict claim from public.brand_owner_claims where id=p_id and status='pending' for update;
  if p_approve then
    if p_source is null or length(p_source)>1000 or p_source !~ '^https?://' then raise invalid_parameter_value; end if;
    insert into public.franchisor_organizations(legal_name,authority_source,verified_by)
      values(claim.legal_name,p_source,auth.uid())
      on conflict((lower(btrim(legal_name)))) do nothing;
    select id into strict org from public.franchisor_organizations where lower(btrim(legal_name))=lower(btrim(claim.legal_name));
    -- Membership in an existing organization grants access to all its approved brands.
    -- Only its owner or a provisioned super admin may extend that access to a new user.
    if exists(select 1 from public.franchisor_members where organization_id=org)
      and not private.is_franchisor_member(org,true)
      and not exists(select 1 from private.directory_super_admins where user_id=auth.uid())
      and not exists(select 1 from public.franchisor_members where organization_id=org and user_id=claim.requester) then
      raise insufficient_privilege using message='Existing organization requires a super admin or organization owner';
    end if;
    insert into public.franchisor_brands(brand_slug,organization_id,approved_by)
      values(claim.brand_slug,org,auth.uid()) on conflict(brand_slug) do nothing;
    select organization_id into strict linked_org from public.franchisor_brands where brand_slug=claim.brand_slug;
    if linked_org<>org then raise unique_violation using message='Brand already belongs to a different organization'; end if;
    insert into public.franchisor_members(organization_id,user_id,role) values(org,claim.requester,
      case when exists(select 1 from public.franchisor_members where organization_id=org) then 'team' else 'owner' end)
      on conflict(organization_id,user_id) do nothing;
  end if;
  update public.brand_owner_claims set status=case when p_approve then 'approved' else 'declined' end,
    reviewed_by=auth.uid(),reviewed_at=now(),decision_note=btrim(p_note) where id=p_id;
end
$$;

create function public.submit_owner_update(p_slug text,p_field text,p_proposed text,p_evidence text)
returns void language plpgsql security definer set search_path='' as $$
declare target record;
begin
  select b.organization_id,p.revision into target from public.franchisor_brands b
    join public.brands p on p.slug=b.brand_slug and p.status='published'
    where b.brand_slug=p_slug and private.is_franchisor_member(b.organization_id);
  if not found then raise insufficient_privilege; end if;
  insert into public.brand_owner_updates(brand_slug,organization_id,requester,profile_revision,field,proposed,evidence_url)
    values(p_slug,target.organization_id,auth.uid(),target.revision,p_field,btrim(p_proposed),p_evidence);
end
$$;

create function public.review_owner_update(p_id uuid,p_approve boolean,p_note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  if coalesce(length(btrim(p_note)),0) not between 10 and 3000 or p_approve is null then raise invalid_parameter_value; end if;
  update public.brand_owner_updates u set status=case when p_approve then 'approved' else 'declined' end,
    reviewed_by=auth.uid(),reviewed_at=now(),decision_note=btrim(p_note)
    where u.id=p_id and u.status='pending'
    and (not p_approve or exists(select 1 from public.brands b where b.slug=u.brand_slug and b.revision=u.profile_revision));
  if not found then raise no_data_found using message='Request unavailable or profile revision changed'; end if;
end
$$;
create function public.brand_claims_open()
returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select claims_enabled from private.owner_portal_settings where id),false)
$$;
revoke all on function public.submit_owner_claim(text,text,text),public.review_owner_claim(uuid,boolean,text,text),
  public.submit_owner_update(text,text,text,text),public.review_owner_update(uuid,boolean,text),public.brand_claims_open()
  from public,anon,authenticated;
grant execute on function public.submit_owner_claim(text,text,text),public.review_owner_claim(uuid,boolean,text,text),
  public.submit_owner_update(text,text,text,text),public.review_owner_update(uuid,boolean,text),public.brand_claims_open() to authenticated;

create function public.verified_franchisor_count()
returns bigint language sql stable security definer set search_path='' as $$
  select count(distinct f.organization_id) from public.franchisor_brands f join public.brands b on b.slug=f.brand_slug
  where b.status='published'
$$;
revoke all on function public.verified_franchisor_count() from public;
grant execute on function public.verified_franchisor_count() to anon,authenticated;
