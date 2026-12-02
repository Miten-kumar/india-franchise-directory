-- A session worker assumes this limited role before doing any work.
do $$ begin
  if not exists(select from pg_roles where rolname='franchise_collector') then
    create role franchise_collector nologin;
  end if;
end $$;
grant franchise_collector to postgres;
grant usage on schema private,public to franchise_collector;
create table private.collection_runs(
 id uuid primary key default gen_random_uuid(), mode text not null, options jsonb not null,
 started_at timestamptz not null default now(), finished_at timestamptz,
 status text not null default 'running' check(status in ('running','paused','complete','partial'))
);
create table private.collection_tasks(
 run_id uuid references private.collection_runs not null, key text not null, payload jsonb not null,
 status text not null default 'pending', attempts integer not null default 0, available_at timestamptz not null default now(),
 error text, primary key(run_id,key)
);
create index collection_ready on private.collection_tasks(run_id,status,available_at);
create table private.collection_leads(
 key text primary key, name text, url text, discovered_at text not null, payload jsonb not null,
 verification text not null default 'unverified', brand_slug text references public.brands(slug),
 possible_matches text[] not null default '{}', reason text, checked_at timestamptz
);
create table private.collection_fields(
 lead_key text not null references private.collection_leads, field text not null, evidence_url text not null,
 value jsonb not null, disposition text not null, checked_at timestamptz not null default now(),
 primary key(lead_key,field,evidence_url)
);
create table private.collection_audit(
 id bigint generated always as identity primary key, run_id uuid not null references private.collection_runs,
 task_key text not null, event text not null, details jsonb not null, created_at timestamptz not null default now()
);
create index collection_events on private.collection_audit(run_id,event);
create table private.collection_aliases(
 brand_slug text not null references public.brands(slug), name text not null, primary key(brand_slug,name)
);
create view private.collection_verification as
 select b.slug,case when b.confirmation is not null then 'brand_confirmed'
 when b.reviewed then 'editor_reviewed' when exists(select from private.collection_leads l where l.brand_slug=b.slug and l.verification='official_evidence')
 then 'official_evidence' else 'unverified' end as verification,b.status as publication
 from public.brands b;
grant select on private.collection_verification, public.brands,public.brand_research_intake,public.research_candidates to franchise_collector;
create policy "Collector reads identities" on public.brands for select to franchise_collector using(true);
create policy "Collector reads incoming aliases" on public.brand_research_intake for select to franchise_collector using(true);
create policy "Collector reads discovery leads" on public.research_candidates for select to franchise_collector using(true);
grant select,insert,update on private.collection_runs,private.collection_tasks,private.collection_leads,private.collection_fields to franchise_collector;
grant select on private.collection_aliases to franchise_collector;
grant select,insert on private.collection_audit to franchise_collector;
grant usage on sequence private.collection_audit_id_seq to franchise_collector;

-- Narrow write interface. Recheck editorial state under row lock; never replace child tables.
create function private.collector_save(s text, proposed jsonb, evidence text, create_new boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.brands; patch jsonb:='{}'; decisions jsonb:='{}'; k text; v jsonb;
  src jsonb:=jsonb_build_object('url',evidence,'checked',current_date,'label','Official franchise programme');
begin
 if evidence !~ '^https://' or proposed->>'website' !~ '^https://' or
    jsonb_typeof(proposed)<>'object' then raise exception 'Invalid official evidence'; end if;
 select * into b from public.brands where slug=s for update;
 if not found then
   if not create_new then raise exception 'Identity changed; retry'; end if;
   if not (proposed ?& array['name','website','description','category']) then raise exception 'Incomplete draft'; end if;
   insert into public.brands(slug,profile,status,reviewed)
    values(s, (select jsonb_object_agg(key,value) from jsonb_each(proposed)
        where key in ('name','website','description','category','subcategory','origin','models'))
        || jsonb_build_object('models',coalesce(proposed->'models','[]'),'sources',jsonb_build_array(src)),'draft',false);
   return jsonb_build_object('action','created','fields',(select jsonb_object_agg(key,'applied'::text) from jsonb_each(proposed)));
 end if;
 for k,v in select * from jsonb_each(proposed) loop
   if k not in ('name','website','description','category','subcategory','origin','models') then continue; end if;
   if b.profile->k=v then decisions:=decisions||jsonb_build_object(k,'corroborated');
   elsif b.status='draft' and not b.reviewed and b.confirmation is null and
     k in ('subcategory','origin','models','description') and
     (b.profile->k is null or b.profile->k in ('null','""','[]')) then
     patch:=patch||jsonb_build_object(k,v); decisions:=decisions||jsonb_build_object(k,'applied');
   else decisions:=decisions||jsonb_build_object(k,'staged'); end if;
 end loop;
 if patch<>'{}' then
   if not exists(select from jsonb_array_elements(b.profile->'sources') x where x->>'url'=evidence) then
     patch:=patch||jsonb_build_object('sources',(b.profile->'sources')||jsonb_build_array(src));
   end if;
   update public.brands set profile=profile||patch,updated_at=now(),revision=revision+1 where slug=s;
 end if;
 return jsonb_build_object('action',case when patch='{}' then 'matched' else 'updated' end,'fields',decisions);
end $$;
revoke all on function private.collector_save(text,jsonb,text,boolean) from public,anon,authenticated;
grant execute on function private.collector_save(text,jsonb,text,boolean) to franchise_collector;
grant execute on function private.is_admin() to franchise_collector;
