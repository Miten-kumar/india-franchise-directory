# Franchise collection worker

The CLI connects directly to the application's Supabase PostgreSQL database. It runs without Next.js, Supabase Auth sessions or intermediary files. A new verified opportunity enters the existing editorial queue as a draft. Public profiles and representative confirmations remain under editorial control.

## Start locally

Use the Node version specified in package.json. Start Docker, then run these commands in the project directory. On the existing installation, applying migrations retains all catalogue and editorial data.

```sh
npm ci
npx supabase start
npx supabase migration up
npm run franchise:status
npm run franchise:dry-run -- --source official
npm run franchise:collect
```

A default full run processes registered discovery sources, existing brand profiles and private research candidates. Terminal output is newline-delimited JSON. The database count includes published and draft brands. Discovered events include source observations and repeat sightings. The count of created drafts measures catalogue growth.

## Commands

| Command | Operation |
| --- | --- |
| `npm run franchise:collect` | Discover candidates, resolve identities, check official pages, create eligible drafts, fill missing draft fields and stage differences. |
| `npm run franchise:discover` | Read sources and collect leads in PostgreSQL. No catalogue writes. |
| `npm run franchise:verify` | Recheck recorded leads and existing brands against official websites. Save field evidence and verification results. |
| `npm run franchise:enrich` | Revisit the stored leads and catalogue. Apply supported missing fields to editable drafts, stage other proposals and create an evidenced draft if the brand is new. |
| `npm run franchise:deduplicate` | Compare stored identities, aliases, domains and similar spellings. Record possible matches for editorial resolution. |
| `npm run franchise:status` | Print catalogue counts, latest run, task states and event totals. Add `-- --run UUID` to inspect a particular run. |
| `npm run franchise:resume -- --run UUID` | Continue pending work from the recorded options. Add `--retry` to retry tasks that exhausted their attempt budget. Policy blocks remain terminal for that run. |
| `npm run franchise:dry-run -- --limit 10` | Exercise the collection and write decisions in a rolled-back transaction. The summary shows projected counts. |
| `npm run franchise:worker` | Run continuously on a persistent Node host. Resume pending work between cycles. SIGINT and SIGTERM finish the active batch. |

Example invocations

```sh
npm run franchise:discover -- --state Kerala --category Education
npm run franchise:collect -- --source official,directory,association --limit 40
npm run franchise:collect -- --source operators
npm run franchise:discover -- --source labs
npm run franchise:verify -- --source catalog --category Retail --limit 25
npm run franchise:status -- --run UUID
npm run franchise:resume -- --run UUID --limit 100
npm run franchise:worker -- --limit 100
```

A task limit pauses a job at a durable checkpoint. Request limits apply to work items, not necessarily individual HTTP requests. An official site check may also read robots, the homepage, terms and a programme page. Collection is evidence-limited. It has no target count that can force publication or manufacture a listing.

## Discovery and verification

- **directory** follows Business Franchise's public index, regional pages, sector pages, and explicit official application links. It keeps link references. Fees and territory claims quoted by a directory do not populate the catalogue. State filtering scopes discovery and does not establish availability. [Business Franchise](https://www.businessfranchise.in/franchises) · [Terms](https://www.businessfranchise.in/terms)
- **labs** reads public Franchise Labs listing names and URLs and follows numbered pages. It keeps those names as leads. [Franchise Labs](https://franchiselabs.in/franchises)
- **association** reads company names from the Indian Ice-Cream Manufacturers' Association member committee. A membership supplies no evidence that a company franchises. [Member source](https://www.iicma.in/Managing%20Committee.html)
- **official** begins with public Indian education programme sites and follows same-site franchise links. Additional sites are discovered by the other adapters. **catalog** starts with each existing brand's known official site and same-host franchise evidence. **candidates** starts with the existing research-candidate table. **leads** resumes previously observed collector identities.
- **operators** checks registered first-party brand and operator pages for a specific franchise relationship in India, including internationally headquartered brands. Each task identifies the consumer brand by its own website, checks the operator document, and saves its geographic qualifications in the description. A master franchise does not establish an opportunity to buy a local outlet. Changed statements or restricted documents require review.
- **wikidata** queries the public SPARQL endpoint for company identities with India as their country or declared operating area and official websites across selected industries. It pages ordered results and requires a first-party offer before adding a draft. [Wikidata Query Service](https://query.wikidata.org/)
- **search** uses the licensed Brave Web Search API when configured. It schedules all six catalogue categories across all 28 states and eight union territories, or uses the requested category and state. It also searches for international master franchise operators by category. Each query honors the provider's available-pages signal. Search results and inferred geography do not supply official franchise terms. [Brave API](https://api-dashboard.search.brave.com/documentation/services/web-search)

The general website extractor requires an identified brand, an affirmative franchise offer and Indian programme context. The operator adapter also accepts a documented operating franchise relationship. It reads visible HTML, organisation markup, explicit model headings, model-labelled commercial tables, and explicitly captioned outlet and territory tables. Outlet cities and city-specific franchise availability are saved separately with their official sources. Unavailable values stay absent. A mailing address is not used as the brand's place of origin. An outlet, an earnings projection or an enquiry form alone cannot establish an open territory or total setup cost. Unstructured offers, scanned PDFs, multilingual passages outside the extractor's vocabulary, and unclear identities require further research.

## Settings

| Environment variable | Meaning |
| --- | --- |
| `COLLECTOR_DATABASE_URL` | Direct PostgreSQL or session-pool DSN. Local default is `postgresql://postgres:postgres@127.0.0.1:55422/postgres`. Use TLS for hosted connections. |
| `COLLECTOR_CONCURRENCY` | Concurrent network work items. Default 3, range 1–12. Database changes commit serially. |
| `COLLECTOR_DELAY_MS` | Minimum interval per host, default 1500 ms, range 500–60000. A longer robots crawl delay takes precedence. |
| `COLLECTOR_ATTEMPTS` | Maximum attempts per task, default 3. Temporary errors use backoff. HTTP 429/503 deadlines are saved per host. |
| `COLLECTOR_PAGES` | Optional page budget per source or search query. With the variable unset the worker follows available pages to exhaustion. Brave also caps queries at 10 pages. |
| `COLLECTOR_INTERVAL_SECONDS` | Background cycle interval, default 3600, range 5–604800. |
| `COLLECTOR_POLICY_FILE` | Optional JSON map of operator-reviewed hostnames to a terms `path` and `sha256`. The digest covers visible main text, falling back to body, after removing script, style, nav and footer and collapsing whitespace. Changed terms pause the source. |
| `BRAVE_SEARCH_API_KEY`, `COLLECTOR_SEARCH_STORAGE` | Optional. Enable search with a valid key and `COLLECTOR_SEARCH_STORAGE=allowed` when your agreement permits persistent result URLs. No key is required for the other adapters. |

For hosted use, apply migrations to the intended Supabase project and grant a dedicated service login membership in the NOLOGIN role `franchise_collector`. The CLI switches to this role at startup. Keep the DSN and search key only on the worker host. Use a session connection for the advisory lock. A persistent process supervisor can run `npm run franchise:worker`; a scheduler can run bounded collect/resume commands.

## Storage and operations

The worker has one active writer lock. A completed task, its children, audit records and catalogue decision commit together. A process crash leaves the remaining tasks pending. Cataloguing rechecks identities while serializing with other database writers. A short retry waits in-process. Longer waits stay checkpointed for resume. Exhausted or blocked tasks result in a partial run. A new run rechecks current evidence and policy.

Private PostgreSQL tables hold runs, queue entries, leads, observations, aliases, backoff deadlines and audit events. Inspect them with the worker role or an authorised database operator. Derive verification from `private.collection_verification`. Automated official evidence, editorial review, and authorised representative confirmation are distinct states. Review staged differences using SQL and use the existing editorial process to approve changes.

```sql
select verification, publication, count(*) from private.collection_verification group by 1,2;
select name, url, possible_matches, reason from private.collection_leads where verification='ambiguous';
select l.name,f.field,f.value,f.evidence_url,f.checked_at
from private.collection_fields f join private.collection_leads l on l.key=f.lead_key
where f.disposition='staged';
select status,error,count(*) from private.collection_tasks
where run_id='YOUR-RUN-UUID' group by 1,2;
```

A shared domain or fuzzy match alone cannot merge brands. Add an established alternative brand name in `private.collection_aliases` after review. Each official observation records its source URL, date and disposition. Public or approved fields are protected. Catalogue writes use narrow SQL functions. The worker role has no direct brand UPDATE or DELETE permission.

The HTTP client enforces robots rules, positive per-host delays, public DNS destinations, body and time limits, access restrictions and same-site redirects. It sends an identifiable user agent and never signs in. QFA and FAI prohibit scraping and are excluded. [QFA terms](https://franchise-association.org/india/en/terms-and-conditions) · [FAI terms](https://www.faiindia.com/legal)

## Verification commands

```sh
npm run lint
npm run typecheck
npm test
COLLECTOR_DB_TEST=1 node --env-file-if-exists=.env.local --import tsx --test tests/collector-database.test.ts
npm run build
```

## Initial local collection on 1 December 2026

The first live run (`236941e9-d9ce-4f56-bfa5-260c3f80e32f`) started with 1,394 brands. The collector followed the franchise link on the official I-Genius website, documented its Indian programme and created one draft. The total rose to 1,395, including 21 published and 1,374 drafts. A second pass filled the draft's missing subcategory. Subsequent passes matched it without adding another profile. [I-Genius franchise programme](https://igeniusindia.in/franchise)

The initial run finished with 51 completed tasks, 17 access or policy blocks, and one exhausted source failure. A separate Franchise Labs run discovered 18 names on page one and respected the indexing restriction on page two. The catalogue-wide identity audit (`d3537318-6c56-4037-b3dd-9b2e114cd63d`) checked all 1,395 brands and flagged 19 records for review. The Wikidata endpoint failed after three attempts. Brave was unconfigured. The worker completed a live cycle and shut down on SIGTERM.

## India operating coverage on 1 December 2026

A nationwide directory run (c0180059-eb48-4f5b-89a4-0505dc44f754) recorded 89 discovery observations. A separate pass over 669 stored candidates (2aee851a-615f-4911-aba4-f24859d45635) finished with 215 completed tasks, 403 policy or access blocks, and 61 exhausted failures. Several candidates shared directory pages. These figures measure source checks and cannot be added to the number of brands.

The operator adapter created a McDonald’s draft. Individual first-party research and the existing draft intake added 38 other brands, bringing the local database from 1,395 to 1,434 records, including 21 published. Replaying the intake created zero duplicates. Examples include Domino’s Pizza, IKEA, Subway, F45 Training, Hearty Mart and Interio by Godrej. The Godrej record retains the earlier Godrej Interio name in research intake for identity matching. Choice Hotels sub-brands with a shared website are in the private candidate queue for identity review. [Domino’s operator disclosure](https://www.jubilantfoodworks.com/Uploads/Files/1024foodfile-SEPRHongs.pdf#page=3) · [McDonald’s regional franchise statement](https://www.mcdonaldsindia.com/realestate.html) · [Hearty Mart’s Gujarat supermarket network](https://heartymart.in/retail/)

For nationwide discovery across Indian and international franchise brands operating in India, run `npm run franchise:collect`. To target the operator registry and public company discovery, run `npm run franchise:collect -- --source operators,wikidata`. The count includes drafts, and each new public listing still needs editorial review. The search adapter also needs the Brave credentials and storage entitlement listed above.

## Coverage follow-up on 1 December 2026

The directory, association and first-party source run `790e42df-0cdc-43d4-aafd-7fdb2cfaa78e` logged 89 discovery observations and created zero brands. Of 158 tasks, 121 completed, 35 encountered access or policy restrictions, and two exhausted their retries.

A separate first-party check of regional and national programmes added 23 distinct drafts across the six catalogue categories and attached evidence to two existing records. Four possible identity matches were withheld. Replaying the same batch created zero records. The local database reached 1,457 brands, including 21 published and 1,436 drafts. Published profiles had documented outlet locations across 36 states and union territories and recorded open franchise territories in 22. These geographic counts do not measure the proportion of Indian franchise brands covered.

For subsequent batches, prioritise missing brands from actual visitor searches when those data are available, and rotate state, sector and language to find regional operators. Measure public search coverage with representative brand names and aliases. Report the number of searches returning the correct published profile, together with the sample size and date. Track editorial publication separately from draft intake.

## Scale audit and controlled batch · 1 December 2026

The pre-change local database had 1,457 catalogue identities, 21 published profiles and 1,436 drafts. No work remained pending. Thirteen runs had completed or stopped with source failures. Their checkpoints held 1,971 completed tasks, 560 policy/access blocks and 78 exhausted failures. Search had no configured Brave credentials. The default concurrency was three, the retry limit was three, and the optional page cap was unset. Logs show exhausted discovery and access restrictions. They do not establish a database capacity limit or a runtime timeout at 1,457.

The largest historical failure groups were 213 requests for terms review, 108 tasks on excluded sites, 93 unavailable HTML responses, 64 unavailable robots policies and 29 website terms restrictions. These are task counts across runs, so a host can appear more than once. The previous nationwide pass recorded 89 sightings, 10 matches and zero new catalogue profiles. Existing directory navigation missed the complete sitemap and omitted sector traversal on nationwide runs. The scheduler could start individual verification before finishing discovery. Historical logs lack elapsed time per stage and a separate substantive rejection outcome for every unsuccessful check.

Before this batch there were 346 discovery events, 2,197 stored source leads, 672 separate excluded/deferred intake entries and 1,439 leads without a recorded official check. Lead states were 2,142 unverified, 49 ambiguous and six with official evidence. Imported identities and repeat observations occur across these groups. The catalogue verification view attributed six profiles to collector evidence and 1,451 to its unverified bucket. That view does not evaluate all manually supplied evidence packets.

| Exclusive draft review queue | Original 1,436 drafts | After the controlled batch |
| --- | ---: | ---: |
| Ready for an administrator to examine the model and evidence packet | 322 | 322 |
| Check the franchise model | 981 | 981 |
| Check programme evidence, date or scope | 82 | 82 |
| Resolve possible identity matches or staged field conflicts | 51 | 52 |

All original drafts had source links and 351 had at least one model. Queue assignment first checks for a conflict, then dated evidence and a qualifying intake packet or automated official check, then model presence. An intake packet contains supplied research that an editor still needs to inspect. Model terms, consent, territory availability and publication each require their own evidence.

| Controlled job | Observed outcome |
| --- | --- |
| Versioned Name Suggestion Index, run `e5733b4e-c9dd-4f5a-b76d-c8be5896e83a` | 404 observations, 320 distinct name spellings, 309 distinct Wikidata entity IDs, eight observations without an entity ID. 29 observations linked to a catalogue identity and one was ambiguous. |
| Identical index replay, run `2198f9d2-b925-4200-9e06-ce72e2086204` | All 404 sightings already existed. Zero source rows or profiles inserted. A live Wikidata check resolved Bloom Hotel to its website. Its hotel index entry supplies no franchise claim. |
| Directory, run `7e914313-f9b3-40b6-80d9-d14d3944e6b0` | The sitemap returned 823 English programme URLs. A two-task resume advanced the original checkpoint. 869 tasks remained, including those detail pages. Directory programmes include dealership and other commercial schemes. |
| Regional check, run `1858f425-907e-4673-af7d-e5f3434dc4f6` | Created the unreviewed draft `mr-goli-soda`. Run `7120ec92-3c41-4ec0-a337-749d989cbc22` corroborated the existing draft and created zero duplicates. The accessible Bharathiya document did not establish the required offer and remained a lead. [Mr. Goli Soda franchise programme](https://mrgolisoda.com/franchise) |
| Nationwide city dry-run | Staged 135,944 first-page search tasks across 7,130 city/state name pairs, six categories and 36 jurisdictions. Rolled back the entire job with zero search requests. |

The final local snapshot had **1,458 catalogue profiles, including 1,437 drafts and 21 published**. There were 2,602 source leads with 2,403 distinct lowercased name spellings, 2,545 unverified leads, 50 ambiguous leads and seven leads with automated official evidence. The database held 1,558 cumulative discovery events after replay and 1,843 leads without an official check. Seven catalogue identities had automated official evidence, 1,451 lacked a verification classification in the collector view, and zero drafts had an explicit editor rejection. Counts of past review decisions, source blocks, name spellings, gazetteer places, listings and outlets measure different things. Each programme still needs evidence that applies in India. The available sources do not establish a credible nationwide count of distinct franchisors or an expected yield of 10,000 brands.

### Discovery, enrichment and operating budgets

The existing PostgreSQL queue now prioritizes published sitemaps, directory/search indexes and detail pages ahead of individual site verification. The directory adapter follows same-origin sitemap children and English listing URLs, published sector links and forward pagination. Franchise Labs follows permitted numeric and next links until pages end or the publisher restricts indexing. Category and state directory runs start from their narrower indexes. The index and association sources have nationwide scope. An input geography is a discovery hint and supplies no evidence of open territories. [Directory sitemap](https://www.businessfranchise.in/sitemap.xml)

The `nsi` adapter downloads the pinned BSD-3-Clause Name Suggestion Index release 9.0.20261121. It keeps entries in the brands collection with an explicit India inclusion and no exclusions. Each source record retains its index reference. The run records the snapshot URL. Multiple tags can describe one entity. During enrichment, repeated Wikidata IDs share one lookup task, and the collector follows a single unambiguous P856 website through its existing official evidence checks. The `regional` adapter seeds documented regional brand pages. Existing operator checks cover Indian master franchise relationships including internationally based brands. [Name Suggestion Index and license](https://github.com/osmlab/name-suggestion-index) · [Pinned index](https://cdn.jsdelivr.net/npm/name-suggestion-index@9.0.20261121/dist/json/nsi.min.json)

```sh
npx supabase migration up --local
npm run franchise:status
npm run franchise:discover -- --source nsi
npm run franchise:enrich -- --source nsi --limit 40 --max-seconds 180
npm run franchise:collect -- --source regional --state "Tamil Nadu" --limit 10
npm run franchise:resume -- --run 7e914313-f9b3-40b6-80d9-d14d3944e6b0 --limit 50 --max-seconds 180
npm run franchise:dry-run -- --source search --cities --limit 1
```

For licensed search, set `BRAVE_SEARCH_API_KEY` and `COLLECTOR_SEARCH_STORAGE=allowed` in the worker environment. A new run defaults to zero paid calls. Set `COLLECTOR_SEARCH_BUDGET` or pass `--max-search-requests N`. Each request, including retries, reserves one unit in PostgreSQL before dispatch. A crash can consume a reservation without receiving a response. Resume preserves the cumulative budget. Explicitly raising it sets the **total** for that run. Each new worker run receives a fresh budget. Dry runs always disable paid calls. `COLLECTOR_MAX_SECONDS` or `--max-seconds` stops dispatching after the given processing window. Initialization and the last in-flight batch may extend wall time. `--limit` counts tasks per invocation.

```sh
npm run franchise:discover -- --source search --state Kerala --city Kochi --category Education --max-search-requests 5
npm run franchise:discover -- --source search --state "Tamil Nadu" --cities --category Retail --term 'ஃபிரான்சைஸ்' --max-search-requests 25 --max-seconds 180
npm run franchise:resume -- --run YOUR_RUN_UUID --max-search-requests 50 --max-seconds 180
```

City scopes accept a single city name or the optional GeoNames gazetteer. Additional search phrases support regional scripts. The bundled Indian gazetteer derives from the GeoNames cities500 extract and first-order administrative divisions, downloaded 1 December 2026. It includes populated places in that extract, deduplicates city names within each state and omits abandoned, historical and neighbourhood entries. A custom city can cover a place or spelling missing from the snapshot. To refresh, download the two GeoNames files and run `python3 scripts/collector/prepare-cities.py admin1CodesASCII.txt cities500.zip`. The output remains search vocabulary outside the franchise catalogue. Attribution: GeoNames, licensed under CC BY 4.0. [GeoNames downloads and field definitions](https://download.geonames.org/export/dump/readme.txt) · [GeoNames license](https://creativecommons.org/licenses/by/4.0/)

The controlled batch used local PostgreSQL and zero paid API requests. At Brave's advertised $5 per 1,000 search requests, 25 requests represent $0.125 at list price. Requesting every first page in the city dry-run would represent approximately $680 before pagination, credits, taxes or storage rights. Result slots include repeats and unrelated businesses. Storage entitlement can require a separate agreement. Persistent worker compute, database storage and network costs depend on the hosting plan and run frequency. No hosted bill or production deployment was measured. Start with the free directory backlog, measure new evidenced drafts per source, and expand paid searches where regional coverage is still thin. [Brave Search API pricing and storage terms](https://brave.com/search/api/)

### Bulk admin review in the terminal

Use the existing Supabase URL and publishable key plus `COLLECTOR_ADMIN_ACCESS_TOKEN`, a short-lived access token from a signed-in directory administrator. The collector database login has read access to the readiness report. Only an authenticated administrator can submit editorial decisions. The list returns profile details, candidate evidence, source dates, intake fields, staged findings and the exact revision. Pass the last slug with `--after` to page through results.

```sh
npm run franchise:review -- list --tier ready_for_admin_review --limit 20
npm run franchise:review -- list --tier resolve_conflict --after LAST_SLUG --limit 20
npm run franchise:review -- checked FIRST_SLUG@REVISION SECOND_SLUG@REVISION --note "Reviewed the listed India programme and model sources"
npm run franchise:review -- hold SLUG@REVISION --note "Model source needs clarification"
npm run franchise:review -- reject SLUG@REVISION --note "First-party evidence excludes this programme in India"
```

Each batch contains 1–100 explicit draft revisions and commits atomically. A stale revision cancels the batch. Decisions record the editor, time and note. Checked drafts remain in the existing publication workflow. Brand representative confirmation continues to use the existing independently reviewed confirmation flow. The existing 27-column CSV schema remains available for optional imports and exports.

```sh
COLLECTOR_DB_TEST=1 node --env-file-if-exists=.env.local --import tsx --test tests/*.test.ts
npm run lint
npm run typecheck
npm run build
```
