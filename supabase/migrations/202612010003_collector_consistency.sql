-- Serialize the short identity decision with imports and editorial writes.
create function private.collector_lock_identities() returns void language plpgsql security definer
set search_path='' as $$ begin lock table public.brands in share row exclusive mode; end $$;
revoke all on function private.collector_lock_identities() from public;
grant execute on function private.collector_lock_identities() to franchise_collector;

-- Add missing attributes only to a uniquely identified model in an unreviewed draft.
create function private.collector_model_fields(s text, proposed jsonb, evidence text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.brands; incoming jsonb; original jsonb; merged jsonb; models jsonb; k text; v jsonb;
 i int; hits int; changed boolean:=false; disposition text; decisions jsonb:='{}';
begin
 select * into strict b from public.brands where slug=s for update;
 models:=b.profile->'models';
 for incoming in select * from jsonb_array_elements(proposed) loop
   select min(ord)::int,count(*) into i,hits from jsonb_array_elements(models) with ordinality as m(obj,ord)
    where lower(trim(obj->>'name'))=lower(trim(incoming->>'name'));
   original:=models->(i-1); merged:=original;
   for k,v in select * from jsonb_each(incoming) loop
     if k not in ('minInvestment','maxInvestment','fee','royalty','area','staff') then continue; end if;
     if hits=1 and original->k=v then disposition:='corroborated';
     elsif hits=1 and b.status='draft' and not b.reviewed and b.confirmation is null
      and (original->k is null or original->k='null') then
       merged:=merged||jsonb_build_object(k,v); disposition:='applied';
     else disposition:='staged'; end if;
     decisions:=decisions||jsonb_build_object('models.'||(incoming->>'name')||'.'||k,disposition);
   end loop;
   if merged is distinct from original then
     if (merged->>'minInvestment')::numeric > (merged->>'maxInvestment')::numeric then
       for k in select jsonb_object_keys(incoming) loop
         if decisions->>('models.'||(incoming->>'name')||'.'||k)='applied' then
           decisions:=decisions||jsonb_build_object('models.'||(incoming->>'name')||'.'||k,'staged');
         end if;
       end loop;
     else models:=jsonb_set(models,array[(i-1)::text],merged);changed:=true;end if;
   end if;
 end loop;
 if changed then
   if not exists(select from jsonb_array_elements(b.profile->'sources') src where src->>'url'=evidence) then
     b.profile:=jsonb_set(b.profile,'{sources}',b.profile->'sources'||jsonb_build_array(jsonb_build_object('url',evidence,'checked',current_date,'label','Documented franchise model terms')));
   end if;
   update public.brands set profile=jsonb_set(b.profile,'{models}',models),revision=revision+1,updated_at=now() where slug=s;
 end if;
 return decisions;
end $$;
revoke all on function private.collector_model_fields(text,jsonb,text) from public;
grant execute on function private.collector_model_fields(text,jsonb,text) to franchise_collector;
