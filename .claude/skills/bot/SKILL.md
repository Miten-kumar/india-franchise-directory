---
name: bot
description: Start, stop, restart or check the FranchiseDekho collector robot (the overnight discover/review/publish pipeline). Use for "bot chalu kar", "bot bandh kar", "bot status", "robot restart", or any request to run, pause or inspect the collector.
---

# The collector robot

One rule above all others: **the robot is a systemd user service. Never start it by hand.**

`npm run franchise:pipeline` typed into a terminal does not replace the service, it runs
*alongside* it. Both instances then fight for the same Postgres advisory lock
(`pg_try_advisory_lock(731905, 772)`), and roughly half of every cycle's discovery pass
dies with `Another collector is active`. This happened on the night of 2026-12-09 and
cost the whole night's work. Always drive it through `systemctl --user`.

## Commands

```bash
systemctl --user start   franchisedekho-collector     # chalu
systemctl --user stop    franchisedekho-collector     # bandh (SIGTERM, checkpoints, up to 600s)
systemctl --user restart franchisedekho-collector     # restart, picks up code changes
systemctl --user status  franchisedekho-collector     # unit state, current pid, uptime
```

`Restart=always` is set, so a crash restarts itself after 30s. A `stop` stays stopped
until started again; it does not come back on its own.

## Check it is healthy

```bash
cd /home/aspire/Desktop/india-franchise-directory
npm run franchise:monitor        # exit 0 = healthy; reads "problems" first
```

`franchise:monitor` is the real answer to "is it working". Read, in order:

- `problems` — empty means healthy. It flags a stale heartbeat, a publication stage that
  was skipped, a stage failing a fifth of its cycles, and no publication in the window.
- `brands.searchable` — what the live site actually shows. **This is the number that
  matters to a visitor.** Only published brands appear on the site.
- `brands.drafts` and `leads.total` — work in progress. Growth here does **not** change
  the live URL. A night that only grows these has produced nothing a visitor can see.
- `review_queue.ready` — drafts waiting on review. A large number here with
  `publication.published = 0` means review is rejecting them, not that it is behind.

## Logs

```bash
tail -f ~/.local/state/franchisedekho/collector.log     # the service's own log
tail -f ~/.local/state/franchisedekho/collector.err
```

Files under `backups/collector/*.log` are from manual runs and are **not** the service's
log. Reading one of those to judge the robot gives the wrong answer.

## Confirm there is exactly one

After any start, stop or restart, check the count:

```bash
# expect 1. The shell wrapper and the checking command itself also match the
# pattern, so a bare `pgrep -c` over-counts; these are filtered out.
pgrep -af 'collector/pipeline.ts' | grep -cv -e 'sh -c' -e 'bash -c'
pgrep -af 'scripts/collector' | grep -v -e 'sh -c' -e 'bash -c'
```

Expect one `pipeline.ts` and, while it is collecting, one `cli.ts worker` child. Two
`pipeline.ts` processes means a stray manual run: stop that pid with `kill -TERM <pid>`
and leave the systemd one alone. Confirm the survivor's parent chain reaches
`systemd --user`:

```bash
ps -o pid,ppid,cmd -p "$(pgrep -f 'node .*collector/pipeline.ts')"
```

## Settings

The unit sets `COLLECTOR_REVIEW_LIMIT`, `PATH`, `NODE_OPTIONS` and the log paths; the
pipeline reads everything else from `.env.local` itself, including
`COLLECTOR_ACCEPT_DOCUMENT_CHECK`. Changing `.env.local` needs a `restart`, not a
`daemon-reload`. Changing the unit file needs
`systemctl --user daemon-reload` and then `restart`.

Code changes: the pipeline spawns each stage as a fresh `tsx` child, so edits to
`cli.ts`, `auto-review.ts`, `publish.ts` and `monitor.ts` apply on the next cycle with no
restart. Edits to `pipeline.ts` or anything it imports at startup (`health.ts`) need a
`restart`.
