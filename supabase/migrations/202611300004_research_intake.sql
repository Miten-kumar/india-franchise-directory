-- Keep supplied research and editorial notes out of the public profile payload.
create table public.brand_research_intake (
  brand_slug text not null references public.brands(slug) on delete cascade,
  source_url text not null,
  supplied jsonb not null,
  received_at timestamptz not null default now(),
  primary key (brand_slug,source_url)
);
alter table public.brand_research_intake enable row level security;
revoke all on public.brand_research_intake from public,anon,authenticated;
grant select on public.brand_research_intake to authenticated;
create policy "Editors read incoming research" on public.brand_research_intake
  for select to authenticated using ((select private.is_admin()));

create function public.import_research_batch(items jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item jsonb; p jsonb; raw_row jsonb; added int:=0; staged int:=0; repeated int:=0;
begin
 for item in select jsonb_array_elements(items) loop
   p:=item->'profile'; raw_row:=item->'supplied';
   if not (item->>'existing')::boolean then
     perform public.save_brand(p,'draft',false,0);
     added:=added+1;
   end if;
   insert into public.brand_research_intake(brand_slug,source_url,supplied)
   values(p->>'slug',raw_row->>'franchise_evidence_url',raw_row)
   on conflict (brand_slug,source_url) do update set supplied=excluded.supplied,received_at=now()
   where public.brand_research_intake.supplied is distinct from excluded.supplied;
   if not found then repeated:=repeated+1;
   elsif (item->>'existing')::boolean then staged:=staged+1; end if;
 end loop;
 return jsonb_build_object('created_drafts',added,'updated_research',staged,'already_imported',repeated);
end $$;
revoke all on function public.import_research_batch(jsonb) from public,anon,authenticated;
grant execute on function public.import_research_batch(jsonb) to service_role;
