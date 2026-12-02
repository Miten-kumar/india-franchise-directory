-- Discovery leads are private and cannot be published as directory entries.
create table public.research_candidates (
  brand_name text not null check (length(trim(brand_name)) > 0),
  category text,
  candidate_source_url text not null,
  last_checked_date date not null,
  why_excluded text not null check (length(trim(why_excluded)) > 0),
  primary key (brand_name, candidate_source_url)
);
alter table public.research_candidates enable row level security;
revoke all on public.research_candidates from public, anon, authenticated;
grant select on public.research_candidates to authenticated;
grant select, insert, update on public.research_candidates to service_role;
create policy "Editors read discovery leads" on public.research_candidates
  for select to authenticated using ((select private.is_admin()));
