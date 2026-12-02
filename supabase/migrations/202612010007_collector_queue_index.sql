-- Index pending work only. A city run can contain over 100,000 keyword queries.
create function private.collection_stage(payload jsonb) returns smallint
language sql immutable strict parallel safe set search_path='' as $$
  select case payload->>'kind' when 'sitemap' then -1 when 'detail' then 1
    when 'entity' then 2 when 'official' then 2 when 'match' then 2 else 0 end::smallint
$$;
revoke all on function private.collection_stage(jsonb) from public;
grant execute on function private.collection_stage(jsonb) to franchise_collector;
create index collection_work_wave on private.collection_tasks
  (run_id, ((payload->>'kind')='search'), private.collection_stage(payload), key)
  where status='pending';
