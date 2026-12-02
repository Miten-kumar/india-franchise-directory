alter table private.collection_runs
  add column search_requests integer not null default 0 check (search_requests >= 0),
  add column search_budget integer not null default 0 check (search_budget >= 0);

create index collection_lead_brand on private.collection_leads(brand_slug);
create index collection_lead_alternatives on private.collection_leads using gin(possible_matches);
create table private.collection_editor_decisions (
  slug text not null references public.brands(slug),
  revision integer not null,
  reviewer uuid not null references auth.users(id),
  decision text not null check (decision in ('checked','hold','reject')),
  note text not null,
  decided_at timestamptz not null default now(),
  primary key(slug,revision)
);

create view private.collection_draft_readiness as
with facts as (
 select b.slug,b.revision,b.reviewed,b.profile,
   jsonb_array_length(coalesce(b.profile->'sources','[]')) source_count,
   jsonb_array_length(coalesce(b.profile->'models','[]')) model_count,
   exists(select from jsonb_array_elements(b.profile->'sources') s
     where s->>'url' ~ '^https://' and s->>'checked' ~ '^\d{4}-\d{2}-\d{2}$') dated_source,
   exists(select from private.collection_leads l where l.brand_slug=b.slug and l.verification='official_evidence') machine_evidence,
   exists(select from public.brand_research_intake i where i.brand_slug=b.slug
     and i.supplied->>'franchise_evidence_url' ~ '^https://' and i.supplied->>'last_checked_date' ~ '^\d{4}-\d{2}-\d{2}$'
     and (i.supplied->>'franchise_evidence_type' in ('official_franchise_page','official_franchise_document','official_franchise_brochure','company_filing')
       or i.supplied->>'research_method'='individual first-party document check')
     and nullif(i.supplied->>'franchise_evidence_scope','') is not null) intake_packet,
   exists(select from private.collection_leads l where l.verification='ambiguous' and l.possible_matches @> array[b.slug])
     or exists(select from private.collection_leads l join private.collection_fields f on f.lead_key=l.key
       where l.brand_slug=b.slug and f.disposition='staged') conflict,
   d.decision
 from public.brands b left join private.collection_editor_decisions d on d.slug=b.slug and d.revision=b.revision
 where b.status='draft')
select *,case when decision='reject' then 'rejected_by_editor' when decision='hold' then 'editor_hold'
 when reviewed then 'editor_checked' when conflict then 'resolve_conflict'
 when not dated_source or not (machine_evidence or intake_packet) then 'check_programme_evidence'
 when model_count=0 then 'check_model' else 'ready_for_admin_review' end readiness from facts;
grant select on private.collection_draft_readiness to franchise_collector;

-- Signed-in editors inspect the exact revision, details and source packet before deciding.
create function public.collector_review_queue(tier text, after_slug text, batch_size integer)
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.is_admin() then raise exception 'Admin access required'; end if;
 return query select to_jsonb(q) || jsonb_build_object('intake',coalesce((
   select jsonb_agg(i.supplied) from public.brand_research_intake i where i.brand_slug=q.slug),'[]'),
   'collector_evidence',coalesce((select jsonb_agg(jsonb_build_object('field',f.field,'value',f.value,'url',f.evidence_url,'checked',f.checked_at,'disposition',f.disposition))
    from private.collection_fields f join private.collection_leads l on f.lead_key=l.key where l.brand_slug=q.slug),'[]'))
 from private.collection_draft_readiness q where (tier is null or readiness=tier) and q.slug>coalesce(after_slug,'')
 order by q.slug limit least(greatest(coalesce(batch_size,25),1),100);
end $$;

create function public.collector_review_batch(items jsonb, disposition text, review_note text)
returns int language plpgsql security definer set search_path='' as $$
declare item jsonb; n int:=0; q private.collection_draft_readiness;
begin
 if not private.is_admin() then raise exception 'Admin access required'; end if;
 if disposition not in ('checked','hold','reject') or disposition is null or length(trim(coalesce(review_note,'')))<5
   or jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) not between 1 and 100 then raise exception 'Invalid review batch'; end if;
 for item in select value from jsonb_array_elements(items) order by value->>'slug' loop
   perform 1 from public.brands where slug=item->>'slug' for update;
   select * into q from private.collection_draft_readiness where slug=item->>'slug' and revision=(item->>'revision')::integer;
   if not found then raise exception 'Draft changed or missing: %',item->>'slug'; end if;
   if disposition='checked' and (not q.dated_source or q.model_count=0 or q.conflict or not (q.machine_evidence or q.intake_packet)) then
     raise exception 'Resolve evidence, model or identity for %',q.slug; end if;
   update public.brands set reviewed=disposition='checked',revision=revision+1,updated_at=now() where slug=q.slug;
   insert into private.collection_editor_decisions values(q.slug,q.revision+1,auth.uid(),disposition,review_note,now());
   n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.collector_review_queue(text,text,integer),public.collector_review_batch(jsonb,text,text) from public,anon;
grant execute on function public.collector_review_queue(text,text,integer),public.collector_review_batch(jsonb,text,text) to authenticated;
