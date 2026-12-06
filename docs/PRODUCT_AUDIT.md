# FranchiseDekho product and codebase audit

**4 December 2026** · Clean baseline on `main` at `4c4ecc5`. This audit covers the checked-out Next.js 16.4.6 application, TypeScript and Supabase migrations, CLI research worker, tracked research documentation and the public API configured for this workspace.

The baseline counts below describe the initial audit. Hosted PostgreSQL access was restored later, and source-checked updates were saved to the hosted catalogue. The collector log records the subsequent verified counts and the discovery checkpoint. [Hosted collector run history](../COLLECTOR.md#hosted-collector-restart--4-december-2026)

The hosted checkpoint on 5 December counted 1,546 brand records, with 552 published profiles and 994 drafts. The public API served 992 identity previews. Of the published profiles, 488 carried the official-source checked label and 135 had at least one documented investment bound. The database held 685 published brand-city entries across 36 jurisdictions and 80 individually documented outlet addresses. [Publication and outlet checkpoint](../COLLECTOR.md#publication-and-outlet-checkpoint--5-december-2026-ist)

## Database and draft readiness

| Metric | Measured result | Scope |
| --- | ---: | --- |
| Published profiles visible to the public | 147 | Configured hosted Supabase |
| Released research previews | 1,315 | Configured hosted Supabase |
| Distinct public listings | 1,462 | No slug overlap between published and preview rows in the read |
| Published marked officially checked | 126 | Stored `reviewed` flag |
| Published with a model and recorded source | 147 | Structural check of stored profiles |
| Published with a setup cost bound on at least one model | 32 | Stored numeric minimum or maximum |
| Published with recorded representative confirmation | 0 | Stored confirmation field |
| Draft rows visible anonymously | 0 | Public `brands` access |
| Current private totals and queue | Unverified | Local PostgreSQL refused the connection. The configured privileged key received HTTP 401 from the hosted API. No collector DSN or editor token was configured. |

The hosted API exposed 34 published Food & Beverage profiles, 31 Health & Wellness, 29 Retail, 25 Services, 24 Education and four Other. Preview counts in those categories were 427, 162, 203, 182, 249 and 92. Preview counts measure visible identities. Private drafts without a public preview can exist.

The brief’s 1,457 total was an earlier local snapshot. The latest **documented local snapshot**, from 1 December, was **1,458 profiles, 21 published and 1,437 drafts**. At that point 322 were ready for an administrator to examine the evidence packet, 981 needed a model check, 82 needed a programme evidence check and 52 had an identity or staged-field conflict. That snapshot recorded 2,602 leads, including 1,843 without an official check, and zero editor rejections. The directory run left 869 queued tasks. Those figures are historical and do not describe the current hosted or local worker. [Collector run history](../COLLECTOR.md)

The current readiness logic considers the exact draft revision, editor decisions, identity and staged field conflicts, dated sources, intake or collector evidence and model presence. Ready means an editor has enough material to begin checking it. Recorded sources and model counts establish structure. The reviewer still needs to confirm that claims apply in India and to the named brand and model. Prioritise checked drafts and the ready tier once a signed-in editor can inspect the current queue.

## Product implementation

| Area | Status | Findings |
| --- | --- | --- |
| Directory | Implemented | Name and text search, autocomplete, category and location landing pages, budget and territory filters, pagination and sitemap. Public search serves database results and released previews. The bundled fallback works without a database. |
| Profiles and comparison | Implemented with coverage gaps | Profiles support model-level costs, fees, royalty, property and staffing, outlet locations, territory status, evidence and review dates. Compare up to three published profiles with browser-persisted selection. An identity preview provides name, category, website when available, and research status. It cannot answer operator or commercial questions. |
| Geography | Partial | All 36 jurisdictions are supported as discovery vocabulary. The launch records document outlet presence across all 36. Documented open territories covered 22 jurisdictions at the historical local check. Current detailed geographic coverage and representative access in smaller cities remain unmeasured. |
| Editorial | Implemented with remaining workflow gaps | Signed-in admins can edit and publish individual profiles, investigate imported evidence and handle correction, removal and confirmation requests. The new browser queue brings the existing readiness tiers into the dashboard. Bulk hold, rejection and check decisions use the CLI. Identity matches and staged conflicts still require operator review. |
| Intake and export | Partial | The tracked 27-column template and CLI intake preserve research, support stable identity matching and create private drafts. The optional `data/existing-brand-identities.csv` is ignored and absent here. There is no supported consolidated export command in `package.json`. |
| Measurement and decision tools | Missing or partial | Collector run metrics exist. Visitor search success, no-result demand, successful comparisons and freshness trends lack a tracked product instrumentation workflow. Dedicated operator and individual application availability fields, nearby alternatives, calculators and suitability tools remain future work. |
| Engagement and transactions | Waitlist only | The site captures waitlist email and accepts profile review submissions. Brand accounts, qualified buyer enquiries, franchise applications, payments, acquisition and resale remain future phases. |

The live public directory returned the Domino’s identity as a preview and matched `Gianis` to the published Giani’s profile. A combined Ahmedabad, Gujarat, open territory and ₹1 crore budget query returned two published profiles. These checks confirm query behaviour. They do not establish substantive availability beyond the stored records. Search currently checks normalized text fields and outlet cities. Private collector aliases do not drive public discovery. Alphabetical ordering can put less relevant substring matches ahead of the intended brand.

## Collector design and actual bottlenecks

The CLI connects to PostgreSQL and switches to the scoped `franchise_collector` role. Runs, tasks, lead observations, aliases, field evidence, host backoffs and audit records persist in PostgreSQL. A single advisory lock controls writers. Tasks use a priority queue so discovery precedes individual checks. Successful work, successor tasks and audit entries commit together. The worker runs on a persistent Node host, can resume unfinished runs and applies bounded per-host retries. The default concurrency and retry count are three each. It supports page, task, elapsed-time and paid-request budgets. Search calls reserve budget before dispatch. Paid search defaults to zero requests and this workspace has no Brave key configured. No LLM integration is present in the collector.

| Source | How it contributes |
| --- | --- |
| Business Franchise and Franchise Labs | Public listing leads. The former traverses sitemaps, sector and region links and listing pages. The latter follows permitted numeric and next pagination. |
| Indian Ice-Cream Manufacturers’ Association | Member identities for discovery. |
| First-party education programmes, regional seed sites and operator registry | Direct official checks, including documented India operating or master franchise relationships. |
| Wikidata and pinned Name Suggestion Index | Company and brand identity leads, with deduplicated Wikidata entity resolution. |
| Catalogue, saved candidates and saved leads | Rechecks, enrichment and resumed verification. |
| Licensed Brave Search | Optional nationwide category and state/UT discovery. City and regional-language scopes are available. Search results are leads. |

Name, slug, known alias and website matching detect repeats. Shared domains and fuzzy matches can stage ambiguity. The HTML extractor gates new drafts on a matched brand with an affirmative franchise offer and India context, or a supported operating relationship through the registered operator path. It handles structured HTML models and explicit location tables. Scanned documents, JavaScript-only pages and unfamiliar language or prose require manual source reading. [Implementation and controls](../COLLECTOR.md)

The documented bottleneck is evidence throughput. In the pre-scale run history, 560 tasks were blocked and 78 exhausted retries. Leading recorded reasons included 213 terms-review tasks, 108 excluded-site tasks and 93 unavailable HTML responses. One earlier nationwide directory pass logged 89 sightings and created zero profiles. The later sitemap found 823 programme URLs and produced a durable backlog. That larger pool includes repeat identities and programmes outside the editorial definition. Continued work should measure unique verified yield per source and distinguish evidence missing, terms blocked, source unavailable and identity ambiguous. Current logs and timestamps support task-level inquiry, with no measured current host-wide throughput or per-stage latency baseline.

## Performance, data quality and security

- The unfiltered directory RPC returned 12 listings and 1,462 autocomplete summaries, about 105 KB of decoded JSON. The one-result Domino’s search still carried about 102 KB in JSON. The samples took roughly 1.0–1.1 seconds end to end from this workspace, including hosted network latency. Filtered search cut the response sharply. Measure query plans and browser transfer before tuning. Return bounded suggestions, rank exact and alias matches, and defer full profile reads where a compact summary suffices. The home page and comparison currently load full published records server-side, and comparison passes them to a client component.
- The worker seeds large batches from full result sets, refreshes the identity list for evidence writes and serializes database commits. These are plausible scaling costs as volumes rise. Existing queue indexes, operating budgets and the one-writer design provide a baseline. Historical observations do not show a database capacity ceiling. Instrument stage duration and candidate-to-published yield before adding writers.
- Review investment semantics and evidence freshness before increasing publication speed. Only 32 published profiles have a stored setup bound. Resolve duplicate identities and mismatched model amounts; preserve missing and contested information. Record operator and individual access distinctly when the sources warrant it. Geography filters should continue to treat existing outlets and available territories as distinct concepts.
- Database row-level security limits anonymous brand reads to published data. Anonymous calls to the hosted editorial queue and research candidates were denied. The admin route also checks the signed-in user and membership. The collector restricts outbound HTTPS destinations, applies robots/terms controls and uses scoped database writes. Keep service credentials on operator hosts and use separate projects for write-capable previews.
- Public review and waitlist endpoints have basic validation. Application code and tracked migrations showed no explicit submission throttling. Confirm any hosting controls and add rate limiting at a layer that also covers direct RPC access. Keep moderation contact data private. Review authenticated grants and hosted configuration after privileged access is restored. Treat a hold or rejection as an editorial decision on a revision. The existing ordinary publish RPC has its own evidence acknowledgement and revision checks, and does not require a prior CLI checked decision.

## Prioritized roadmap

1. **Editorial throughput.** Start in the browser readiness queue shipped with this audit. Establish current private counts with a working editor session and collector connection. Recheck evidence and publish individually. Use documented India operator and programme evidence to turn high-demand previews into useful profiles.
2. **Search and measurement.** Add verified aliases, exact-name prioritisation and no-result measurement with privacy-aware aggregation. Use a dated cross-category and geographic search sample. Reduce suggestion payload while preserving autocomplete and filter behaviour.
3. **Coverage and freshness.** Measure the free backlog by source, state and category. Resume bounded batches, keep research checkpoints, record rejection reasons and monitor evidence age. Expand regional first-party discovery where yield warrants it. Use paid search only with the documented storage permission and explicit budget.
4. **Decision support.** Add explicit operator and application status, verified alternative opportunities and source-backed format comparisons. Defer financial calculators and offer rankings until source coverage can support them.
5. **Engagement and transactions.** Define representative access and enquiry operations before adding marketplace actions. Clear the working name and domain before public branding. Revalidate competitor features and counts before making external comparisons.

The browser queue uses the existing migration and publication workflow. It defaults to the ready tier and paginates by slug. Lint, type checking, the default test suite and the production build passed. A browser smoke test with a stubbed Supabase API covered the signed-out redirect, default tier, editor links, pagination and filter reset. The database integration tests and full editorial workflow still require a running local Supabase project. This audit made no database writes.
