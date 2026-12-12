-- Rate limit for the AI franchise advisor (POST /api/advisor). It is a read path
-- with no visitor-identified data to hold, so it only needs the per-client-bucket
-- limiter already used for anonymous writes, reused here for an anonymous read
-- that can call a paid model.
create function public.admit_advisor_request(p_client text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_client !~ '^[0-9a-f]{64}$' then return false; end if;
  return private.admit_public_request('advisor_client', p_client, 20);
end $$;
revoke all on function public.admit_advisor_request(text) from public, anon, authenticated;
grant execute on function public.admit_advisor_request(text) to service_role;
