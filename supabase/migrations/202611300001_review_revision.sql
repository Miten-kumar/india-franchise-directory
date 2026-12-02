-- Bind each written confirmation to the published revision the visitor reviewed.
alter table public.brand_reviews add column profile_revision integer;
drop function public.submit_brand_review(text,text,text,text,text,text);
create function public.submit_brand_review(p_slug text,p_kind text,p_name text,p_role text,p_email text,p_message text,p_revision integer)
returns void language plpgsql security definer set search_path='' as $$
declare version integer;
begin
 select revision into version from public.brands where slug=p_slug and status='published' and revision=p_revision for share;
 if not found then raise exception 'Profile unavailable'; end if;
 insert into public.brand_reviews(brand_slug,kind,name,role,email,message,profile_revision)
 values(p_slug,p_kind,p_name,p_role,p_email,p_message,version);
end $$;
revoke all on function public.submit_brand_review(text,text,text,text,text,text,integer) from public;
grant execute on function public.submit_brand_review(text,text,text,text,text,text,integer) to anon,authenticated;
create or replace function public.moderate_review(p_id uuid,p_action text,p_note text,p_scope text,p_date date)
returns void language plpgsql security definer set search_path='' as $$
declare r public.brand_reviews;
begin
 if not private.is_admin() then raise exception 'Admin access required'; end if;
 select * into strict r from public.brand_reviews where id=p_id and status='pending' for update;
 if p_action='verify' then
  if r.kind<>'confirm' or coalesce(length(trim(p_note)),0)<5 or coalesce(length(trim(p_scope)),0)<5 or p_date is null or p_date>current_date then
   raise exception 'Document authority, scope and confirmation date';
  end if;
  update public.brands set confirmation=jsonb_build_object('scope',p_scope,'date',p_date),updated_at=now(),revision=revision+1
  where slug=r.brand_slug and status='published' and revision=r.profile_revision;
  if not found then raise exception 'The profile has changed. Obtain confirmation of the current published profile.'; end if;
 elsif p_action not in ('resolve','dismiss') then raise exception 'Invalid decision'; end if;
 update public.brand_reviews set status=case when p_action='dismiss' then 'dismissed' else 'resolved' end,
 reviewed_at=now(),reviewed_by=auth.uid(),authority_note=p_note,confirmed_scope=p_scope,confirmed_on=p_date where id=p_id;
end $$;
