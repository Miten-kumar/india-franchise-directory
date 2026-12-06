create function public.catalogue_popular()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(r.card order by r.views desc, r.slug),'[]'::jsonb)
  from (
    select b.slug,sum(e.total) views,
      (b.profile-'sources') || jsonb_build_object('slug',b.slug,'reviewed',b.reviewed,'confirmation',b.confirmation) card
    from private.catalogue_event_totals e join public.brands b on b.slug=e.value and b.status='published'
    where e.kind='profile_view' and e.dimension='brand'
      and e.day >= (now() at time zone 'Asia/Kolkata')::date-29
    group by b.slug having sum(e.total)>=10
    order by views desc,b.slug limit 6
  ) r
$$;
revoke all on function public.catalogue_popular() from public;
grant execute on function public.catalogue_popular() to anon,authenticated;

create function public.editorial_quality(p_bundled_images text[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not private.is_admin() then raise insufficient_privilege using message='Admin access required'; end if;
  return jsonb_build_object(
    'missingInvestment',(select count(*) from public.brands b where b.status='published' and not exists (
      select 1 from jsonb_array_elements(b.profile->'models') m
      where jsonb_typeof(m->'minInvestment')='number' or jsonb_typeof(m->'maxInvestment')='number'
    )),
    'missingCities',(select count(*) from public.brands b where b.status='published' and not exists (
      select 1 from public.outlet_locations l where l.brand_slug=b.slug
    )),
    'missingTerritories',(select count(*) from public.brands b where b.status='published' and not exists (
      select 1 from public.franchise_territories t where t.brand_slug=b.slug and t.status in ('open','closed')
    )),
    'missingImages',(select count(*) from public.brands b where b.status='published' and not (b.profile ? 'cover') and b.slug <> all(
      coalesce(p_bundled_images,'{}'::text[]))),
    'duplicateLeads',(select count(*) from private.collection_leads where brand_slug is null and cardinality(possible_matches)>0),
    'recentActions',(select coalesce(jsonb_agg(to_jsonb(a) order by a.happened desc),'[]'::jsonb) from (
      select task_key as subject,replace(event,'_',' ') as action,created_at as happened
      from private.collection_audit where event in ('editorial_publication','editorial_publication_hold')
      union all
      select brand_slug,'brand review '||status,reviewed_at from public.brand_reviews where reviewed_at is not null
      union all
      select brand_slug,'owner claim '||status,reviewed_at from public.brand_owner_claims where reviewed_at is not null
      union all
      select brand_slug,'owner update '||status,reviewed_at from public.brand_owner_updates where reviewed_at is not null
      order by happened desc limit 10
    ) a),
    'claimRequests',(select count(*) from public.brand_owner_claims where status='pending'),
    'ownerUpdates',(select count(*) from public.brand_owner_updates where status='pending'),
    'waitlist',(select count(*) from public.waitlist_interests),
    'contact',(select count(*) from public.contact_enquiries),
    'collectorJobs', (select coalesce(jsonb_object_agg(status,n),'{}'::jsonb) from (
      select status,count(*) n from private.collection_tasks group by status
    ) tasks)
  );
end
$$;
revoke all on function public.editorial_quality(text[]) from public,anon,authenticated;
grant execute on function public.editorial_quality(text[]) to authenticated;
