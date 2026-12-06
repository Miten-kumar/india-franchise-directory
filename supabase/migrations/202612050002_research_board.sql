create view private.research_board_leads as
select key, nullif(btrim(name), '') as name, url, discovered_at as source,
  regexp_replace(lower(substring(discovered_at from '^https://([^/:?#]+)')), '^www\.', '') as source_host,
  payload->>'category' as category, verification, brand_slug, possible_matches,
  reason, checked_at
from private.collection_leads;

create function public.research_board_summary()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;

  return (
    with lead_sources as (
      select source_host, count(*) as leads,
        count(*) filter (where brand_slug is null and cardinality(possible_matches) = 0) as unmatched,
        count(*) filter (where checked_at is null) as unchecked,
        count(*) filter (where verification = 'official_evidence') as with_evidence
      from private.research_board_leads group by source_host
    ), coverage as (
      select profile->>'category' as category,
        count(*) filter (where status = 'published') as published,
        count(*) filter (where status = 'draft') as drafts,
        count(*) filter (where status = 'published' and reviewed) as checked
      from public.brands group by profile->>'category'
    )
    select jsonb_build_object(
      'lead_count', (select coalesce(sum(leads), 0) from lead_sources),
      'unmatched_count', (select coalesce(sum(unmatched), 0) from lead_sources),
      'unchecked_count', (select coalesce(sum(unchecked), 0) from lead_sources),
      'sources', (select coalesce(jsonb_agg(to_jsonb(s) order by s.unmatched desc, s.source_host), '[]')
        from (select * from lead_sources where source_host is not null
          order by unmatched desc, source_host limit 12) s),
      'coverage', (select coalesce(jsonb_agg(to_jsonb(c) order by c.published desc, c.category), '[]') from coverage c),
      'draft_counts', (select coalesce(jsonb_object_agg(readiness, total), '{}') from (
        select readiness, count(*) as total from private.collection_draft_readiness group by readiness
      ) d)
    )
  );
end $$;

create function public.research_board_lead_queue(
  lead_status text, search_term text, category_filter text, source_filter text,
  after_key text, batch_size integer
)
returns setof jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;

  return query
  select to_jsonb(l)
  from private.research_board_leads l
  left join private.research_board_leads cursor_lead on cursor_lead.key = after_key
  where case lead_status
      when 'all' then true
      when 'unmatched' then l.brand_slug is null and cardinality(l.possible_matches) = 0
      when 'unchecked' then l.checked_at is null
      when 'ambiguous' then l.verification = 'ambiguous'
      when 'official_evidence' then l.verification = 'official_evidence'
      else false
    end
    and (nullif(category_filter, '') is null or l.category = category_filter)
    and (nullif(source_filter, '') is null or l.source_host = source_filter)
    and (nullif(search_term, '') is null or strpos(lower(coalesce(l.name, '')), lower(left(search_term, 100))) > 0)
    and (l.name is null, coalesce(lower(l.name), ''), l.key) >
      (cursor_lead.key is not null and cursor_lead.name is null,
        coalesce(lower(cursor_lead.name), ''), coalesce(cursor_lead.key, ''))
  order by l.name is null, coalesce(lower(l.name), ''), l.key
  limit least(greatest(coalesce(batch_size, 21), 1), 100);
end $$;

revoke all on function public.research_board_summary(),
  public.research_board_lead_queue(text, text, text, text, text, integer) from public, anon;
grant execute on function public.research_board_summary(),
  public.research_board_lead_queue(text, text, text, text, text, integer) to authenticated;
