-- Automated source-policy screening, worker health and automated publication audit.
-- The screener applies the same prohibition rule a reviewer applied by hand. Every
-- decision keeps the digest and the archived text so a reviewer can audit it later.

create table private.collection_source_policies (
  host text not null check (host = lower(host) and length(host) between 3 and 253),
  path text not null check (path like '/%' and length(path) <= 2000),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  decision text not null check (decision in ('permitted', 'restricted')),
  matched text,
  excerpt text not null,
  screener integer not null check (screener > 0),
  decided_at timestamptz not null default now(),
  primary key (host, path),
  check (decision <> 'restricted' or matched is not null)
);
create index collection_policy_host on private.collection_source_policies(host);

-- Superseded digests stay on file: a site that changes its terms keeps its history.
create table private.collection_policy_history (
  id bigint generated always as identity primary key,
  host text not null,
  path text not null,
  sha256 text not null,
  decision text not null check (decision in ('permitted', 'restricted')),
  matched text,
  screener integer not null,
  decided_at timestamptz not null default now()
);
create index collection_policy_history_host on private.collection_policy_history(host, path, decided_at desc);

create function private.collector_record_policy(
  p_host text, p_path text, p_sha256 text, p_decision text,
  p_matched text, p_excerpt text, p_screener integer
) returns void language plpgsql security definer set search_path='' as $$
begin
  insert into private.collection_source_policies as current
    (host, path, sha256, decision, matched, excerpt, screener)
  values (lower(p_host), p_path, p_sha256, p_decision, p_matched, left(p_excerpt, 20000), p_screener)
  on conflict (host, path) do update
    set sha256 = excluded.sha256, decision = excluded.decision, matched = excluded.matched,
        excerpt = excluded.excerpt, screener = excluded.screener, decided_at = now()
    where current.sha256 is distinct from excluded.sha256
       or current.decision is distinct from excluded.decision
       or current.screener is distinct from excluded.screener;
  insert into private.collection_policy_history (host, path, sha256, decision, matched, screener)
  select lower(p_host), p_path, p_sha256, p_decision, p_matched, p_screener
  where not exists (
    select 1 from private.collection_policy_history h
    where h.host = lower(p_host) and h.path = p_path and h.sha256 = p_sha256
      and h.decision = p_decision and h.screener = p_screener
  );
end $$;

-- One row per supervised worker. A stale heartbeat is what monitoring alerts on.
create table private.collection_worker_health (
  worker text primary key check (length(worker) between 1 and 120),
  hostname text not null,
  pid integer not null,
  started_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  phase text not null,
  cycle integer not null default 0,
  consecutive_failures integer not null default 0,
  last_error text,
  details jsonb not null default '{}'::jsonb
);

create view private.collection_worker_status as
select *,
  extract(epoch from clock_timestamp() - heartbeat_at)::int age_seconds,
  extract(epoch from clock_timestamp() - heartbeat_at) > 1800 stale
from private.collection_worker_health;

grant select, insert, update on private.collection_source_policies, private.collection_worker_health to franchise_collector;
grant select on private.collection_policy_history, private.collection_worker_status to franchise_collector;
grant execute on function private.collector_record_policy(text, text, text, text, text, text, integer) to franchise_collector;

-- Automated publication decisions are audited against the draft readiness rules that
-- an editor applies. The view keeps the gate in one place for the publisher and reports.
create view private.collection_publication_candidates as
select r.slug, r.revision, r.profile, r.readiness,
  r.model_count, r.source_count, r.dated_source, r.machine_evidence, r.intake_packet, r.conflict,
  (select jsonb_agg(distinct l.url) from private.collection_leads l
     where l.brand_slug = r.slug and l.verification = 'official_evidence' and l.url is not null) evidence_urls,
  (select max(f.checked_at) from private.collection_fields f
     join private.collection_leads l on l.key = f.lead_key where l.brand_slug = r.slug) evidence_checked_at,
  -- The publisher republishes the draft's own geography unchanged, so it reads the
  -- stored rows through this view rather than being granted the tables themselves.
  coalesce((select jsonb_agg(jsonb_build_object('state', o.state, 'city', o.city, 'source', o.source) order by o.id)
     from public.outlet_locations o where o.brand_slug = r.slug), '[]'::jsonb) locations,
  coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
       'state', t.state, 'city', t.city, 'status', t.status, 'source', t.source)) order by t.id)
     from public.franchise_territories t where t.brand_slug = r.slug), '[]'::jsonb) territories
from private.collection_draft_readiness r
where r.readiness = 'ready_for_admin_review';

grant select on private.collection_publication_candidates to franchise_collector;

-- What a visitor can actually learn from a published profile. The enrichment phase
-- moves these figures; a brand count on its own does not describe the catalogue's
-- worth. Exposed as a view so the collector role reads it without being granted the
-- catalogue's geography tables.
create view private.collection_catalogue_answers as
select b.slug, b.status,
  exists (select 1 from jsonb_array_elements(coalesce(b.profile->'models','[]'::jsonb)) m
    where (m->>'minInvestment') is not null) has_investment,
  exists (select 1 from jsonb_array_elements(coalesce(b.profile->'models','[]'::jsonb)) m
    where (m->>'fee') is not null) has_fee,
  exists (select 1 from jsonb_array_elements(coalesce(b.profile->'models','[]'::jsonb)) m
    where (m->>'royalty') is not null) has_royalty,
  exists (select 1 from jsonb_array_elements(coalesce(b.profile->'models','[]'::jsonb)) m
    where (m->>'area') is not null) has_area,
  exists (select 1 from public.outlet_locations o where o.brand_slug = b.slug) has_outlet_city,
  nullif(b.profile->>'application','') is not null has_enquiry_link,
  -- site_checked: an enrichment pass read this brand's own site successfully. This is
  -- the reporting measure. Discovery checks do not count, because they were looking
  -- for the brand, not for its commercial terms.
  --
  -- An enrichment pass is recognised by its seed as well as its mode, because the
  -- supervised loop runs phase one through the worker and the worker labels every run
  -- it opens 'collect'. Gating on the mode alone made that work invisible: the checks
  -- ran, the counters stood still, and the phase could never end. Only the catalogue
  -- seeds carry 'incomplete' or 'catalog'; a discovery run never does.
  exists (select 1 from private.collection_tasks t
    join private.collection_runs r on r.id = t.run_id
       and (r.mode = 'enrich' or r.options->'sources' ?| array['incomplete','catalog'])
    where t.payload->>'kind' = 'official' and t.payload->'lead'->>'slug' = b.slug
      and t.status = 'done') site_checked,
  -- site_settled: nothing further is worth trying. Either the site was read, or every
  -- attempt on it has reached a terminal state -- robots or the site's terms exclude
  -- it, or its retries are exhausted -- and none is still waiting. The depth-first
  -- phase is gated on this rather than on site_checked, because a site that refuses
  -- collection would otherwise hold the whole loop in phase one for good. A brand
  -- whose site simply publishes no figure is settled too: the phase ends when every
  -- brand has been asked, not when every brand has an answer.
  (exists (select 1 from private.collection_tasks t
     join private.collection_runs r on r.id = t.run_id
       and (r.mode = 'enrich' or r.options->'sources' ?| array['incomplete','catalog'])
     where t.payload->>'kind' = 'official' and t.payload->'lead'->>'slug' = b.slug)
   and not exists (select 1 from private.collection_tasks t
     join private.collection_runs r on r.id = t.run_id
       and (r.mode = 'enrich' or r.options->'sources' ?| array['incomplete','catalog'])
     where t.payload->>'kind' = 'official' and t.payload->'lead'->>'slug' = b.slug
       and t.status = 'pending')) site_settled
from public.brands b;

grant select on private.collection_catalogue_answers to franchise_collector;
