alter table public.brand_owner_updates add column asset_key text;
create unique index brand_owner_update_asset on public.brand_owner_updates(asset_key) where asset_key is not null;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('brand-owner-logo-review','brand-owner-logo-review',false,524288,array['image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;

create policy "Brand owners upload scoped logo files" on storage.objects
for insert to authenticated with check(
  bucket_id='brand-owner-logo-review'
  and (storage.foldername(name))[2]=(select auth.uid())::text
  and exists(select from public.franchisor_brands b where b.brand_slug=(storage.foldername(name))[1]
    and private.is_franchisor_member(b.organization_id))
);
create policy "Editors and brand members read scoped logo files" on storage.objects
for select to authenticated using(
  bucket_id='brand-owner-logo-review'
  and ((select private.is_admin()) or exists(select from public.franchisor_brands b
    where b.brand_slug=(storage.foldername(name))[1] and private.is_franchisor_member(b.organization_id)))
);
create policy "Brand members remove unattached logo files" on storage.objects
for delete to authenticated using(
  bucket_id='brand-owner-logo-review'
  and (storage.foldername(name))[2]=(select auth.uid())::text
  and exists(select from public.franchisor_brands b where b.brand_slug=(storage.foldername(name))[1]
    and private.is_franchisor_member(b.organization_id))
  and not exists(select from public.brand_owner_updates u where u.asset_key=name)
);

create function public.submit_owner_logo(p_slug text,p_proposed text,p_evidence text,p_asset text)
returns void language plpgsql security definer set search_path='' as $$
declare target record;
begin
  select b.organization_id,p.revision into target from public.franchisor_brands b
    join public.brands p on p.slug=b.brand_slug and p.status='published'
    where b.brand_slug=p_slug and private.is_franchisor_member(b.organization_id);
  if not found then raise insufficient_privilege; end if;
  if p_asset is null or (storage.foldername(p_asset))[1] is distinct from p_slug
    or (storage.foldername(p_asset))[2] is distinct from auth.uid()::text
    or not exists(select from storage.objects where bucket_id='brand-owner-logo-review' and name=p_asset)
  then raise insufficient_privilege; end if;
  insert into public.brand_owner_updates(brand_slug,organization_id,requester,profile_revision,field,proposed,evidence_url,asset_key)
    values(p_slug,target.organization_id,auth.uid(),target.revision,'logo',btrim(p_proposed),p_evidence,p_asset);
end
$$;
revoke all on function public.submit_owner_logo(text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_owner_logo(text,text,text,text) to authenticated;
