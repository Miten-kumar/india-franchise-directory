-- Match the autocomplete normalizer for names such as Lakmé Salon.
create or replace function private.search_key(s text)
returns text language sql immutable parallel safe as $$
  select trim(regexp_replace(
    replace(translate(
      regexp_replace(lower(normalize(coalesce(s,''), NFKD)), U&'[\0300-\036F]', '', 'g'),
      U&'\0027\2019', ''
    ), '&', ' and '),
    '[^[:alnum:]]+', ' ', 'g'
  ))
$$;
