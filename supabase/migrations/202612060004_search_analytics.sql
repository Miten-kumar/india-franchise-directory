create table private.catalogue_event_totals (
  day date not null,
  kind text not null check(kind in ('search','zero_results','profile_view','compare','application_click','website_click','waitlist')),
  dimension text not null check(length(dimension) between 1 and 35),
  value text not null check(length(value) between 1 and 100),
  total bigint not null default 1,
  primary key(day,kind,dimension,value)
);
revoke all on private.catalogue_event_totals from public,anon,authenticated;

create function private.add_catalogue_event(p_day date,p_kind text,p_dimension text,p_value text)
returns void language sql set search_path='' as $$
  insert into private.catalogue_event_totals(day,kind,dimension,value)
    values(p_day,p_kind,p_dimension,p_value)
  on conflict(day,kind,dimension,value)
    do update set total=private.catalogue_event_totals.total+1
$$;
revoke all on function private.add_catalogue_event(date,text,text,text) from public,anon,authenticated;

create function public.record_catalogue_event(p_kind text,p_dimensions jsonb,p_client text)
returns boolean language plpgsql security definer set search_path='' as $$
declare item record; today date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  if p_kind is null or p_kind not in ('search','zero_results','profile_view','compare','application_click','website_click')
    or jsonb_typeof(p_dimensions) is distinct from 'object' or p_client is null or p_client !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023',message='Invalid catalogue event';
  end if;
  if not private.admit_public_request('catalogue_analytics',p_client,1200) then return false; end if;
  delete from private.catalogue_event_totals where day < today-90;
  perform private.add_catalogue_event(today,p_kind,'event','total');
  for item in select key,value from jsonb_each_text(p_dimensions)
    where key in ('keyword','category','state','city','district','budget','investment','model','availability','brand','filter')
      and length(value) between 1 and 100
    order by key
  loop
    perform private.add_catalogue_event(today,p_kind,item.key,item.value);
  end loop;
  return true;
end
$$;
revoke all on function public.record_catalogue_event(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.record_catalogue_event(text,jsonb,text) to service_role;

create function private.count_waitlist_conversion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.add_catalogue_event((now() at time zone 'Asia/Kolkata')::date,'waitlist','event','total');
  perform private.add_catalogue_event((now() at time zone 'Asia/Kolkata')::date,'waitlist','category',new.category);
  return new;
end
$$;
revoke all on function private.count_waitlist_conversion() from public,anon,authenticated;
create trigger count_waitlist_conversion after insert on public.waitlist_interests
for each row execute function private.count_waitlist_conversion();

create function public.catalogue_analytics(p_days integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare first_day date:=(now() at time zone 'Asia/Kolkata')::date - greatest(0,least(coalesce(p_days,30),90)-1);
begin
  if not private.is_admin() then raise insufficient_privilege using message='Admin access required'; end if;
  return jsonb_build_object(
    'daily', coalesce((select jsonb_agg(to_jsonb(r) order by day,kind) from (
      select day,kind,total from private.catalogue_event_totals where day>=first_day and dimension='event'
    ) r),'[]'::jsonb),
    'top', coalesce((select jsonb_agg(to_jsonb(r) order by kind,dimension,rank) from (
      select *,row_number() over(partition by kind,dimension order by total desc,value) rank from (
        select kind,dimension,value,sum(total)::bigint total from private.catalogue_event_totals
        where day>=first_day and dimension<>'event'
        group by kind,dimension,value
        having dimension<>'keyword' or sum(total)>=3
      ) grouped
    ) r where rank<=15),'[]'::jsonb)
  );
end
$$;
revoke all on function public.catalogue_analytics(integer) from public,anon,authenticated;
grant execute on function public.catalogue_analytics(integer) to authenticated;
