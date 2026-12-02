-- Retry-After survives process restarts, shared across all jobs for a source host.
create table private.collection_backoff(host text primary key, until_time timestamptz not null);
grant select,insert,update on private.collection_backoff to franchise_collector;
