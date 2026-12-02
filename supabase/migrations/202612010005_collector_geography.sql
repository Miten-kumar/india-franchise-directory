create function private.collector_location(s text, kind text, observation jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare b public.brands; st text:=observation->>'state'; ct text:=observation->>'city';
 src text:=observation->>'source'; avail text:=observation->>'status';
 existing_statuses text[];
begin
 select * into strict b from public.brands where slug=s for update;
 if st is null or ct is null or src !~ '^https://' then raise exception 'Invalid geography';end if;
 if kind='territories' then
   if avail is null or avail not in ('open','closed','unknown') then raise exception 'Invalid availability';end if;
   select array_agg(distinct status) into existing_statuses from public.franchise_territories
    where brand_slug=s and state=st and (lower(city)=lower(ct) or city is null);
   if existing_statuses is not null then
     if existing_statuses=array[avail] and exists(select from public.franchise_territories where brand_slug=s and state=st and lower(city)=lower(ct)) then return 'corroborated';end if;
     return 'staged';
   end if;
 elsif kind='locations' then
   if exists(select from public.outlet_locations where brand_slug=s and state=st and lower(city)=lower(ct)) then return 'corroborated';end if;
 else raise exception 'Invalid location type';end if;
 if b.status<>'draft' or b.reviewed or b.confirmation is not null then return 'staged';end if;
 if kind='territories' then insert into public.franchise_territories(brand_slug,state,city,status,source) values(s,st,ct,avail,src);
 else insert into public.outlet_locations(brand_slug,state,city,source) values(s,st,ct,src);end if;
 if not exists(select from jsonb_array_elements(b.profile->'sources') x where x->>'url'=src) then
 b.profile:=jsonb_set(b.profile,'{sources}',(b.profile->'sources')||jsonb_build_array(jsonb_build_object('url',src,'checked',current_date,'label','Official location information')));end if;
 update public.brands set profile=b.profile,revision=revision+1,updated_at=now() where slug=s;
 return 'applied';
end $$;
revoke all on function private.collector_location(text,text,jsonb) from public;
grant execute on function private.collector_location(text,text,jsonb) to franchise_collector;
