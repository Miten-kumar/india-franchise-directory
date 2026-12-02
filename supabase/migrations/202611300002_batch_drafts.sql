create function public.import_brand_drafts(p_rows jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare item jsonb; total integer:=0;
begin
 if not private.is_admin() then raise exception 'Admin access required'; end if;
 for item in select jsonb_array_elements(p_rows) loop
  begin
   perform public.save_brand(item,'draft',false,0);
  exception when unique_violation then
   raise exception 'Row % duplicates an existing brand name or URL.',total+2;
  end;
  total:=total+1;
 end loop;
 return total;
end $$;
revoke all on function public.import_brand_drafts(jsonb) from public,anon,authenticated;
grant execute on function public.import_brand_drafts(jsonb) to authenticated;
