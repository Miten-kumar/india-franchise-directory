-- Enrichment is a cadence, not a single pass.
--
-- site_settled answered "has this brand been asked yet", and once asked, a brand was
-- settled for ever. The depth-first phase is gated on it, so after the first sweep the
-- gate could never re-open: brands_unsettled sat at 0 while 1,405 published brands had
-- no investment figure, and the reported coverage was stuck at the 14.7% that one pass
-- had found. The window below lets a readable brand go stale and be read again.
--
-- The view's columns are unchanged; only site_settled's test moves.

create or replace view private.collection_catalogue_answers as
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
       and t.status = 'pending')
   -- ...and the reading has not gone stale. Settling a brand for good was what froze
   -- the enrichment phase: every published brand had been asked once, so nothing was
   -- ever unsettled again, the loop could never leave discovery, and the share of
   -- profiles carrying an investment figure could not move past what one pass found.
   -- A brand the collector could actually read comes back up for a fresh reading after
   -- the refresh window, because a site that published no terms in December may publish
   -- them in January. A brand whose site refuses collection has no successful reading
   -- to go stale, so it stays settled and is not asked again.
   and not (exists (select 1 from private.collection_tasks t
       join private.collection_runs r on r.id = t.run_id
         and (r.mode = 'enrich' or r.options->'sources' ?| array['incomplete','catalog'])
       where t.payload->>'kind' = 'official' and t.payload->'lead'->>'slug' = b.slug
         and t.status = 'done')
     and (select max(r.started_at) from private.collection_tasks t
       join private.collection_runs r on r.id = t.run_id
         and (r.mode = 'enrich' or r.options->'sources' ?| array['incomplete','catalog'])
       where t.payload->>'kind' = 'official' and t.payload->'lead'->>'slug' = b.slug)
       < now() - interval '30 days')) site_settled
from public.brands b;
