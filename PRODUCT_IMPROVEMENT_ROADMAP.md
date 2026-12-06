# FranchiseDekho product improvement roadmap

Phase 1 improves discovery and decision-making using the existing catalogue. The implementation is in the workspace. Hosted Supabase received the editorial data updates. The new database migrations and application still require an authorized release. Public brand registration and marketplace access remain on the waitlist. Phase 2 starts after the Phase 1 release checks.

## Baseline on 6 December 2026

The hosted database has 2,258 brand records, with 1,500 published and 758 drafts. The public API has 748 released identity previews. All 1,500 published brands have a source check and zero have a recorded representative confirmation. The investment, fee, royalty, property and staffing counts are 225, 75, 77, 209 and 16 respectively. There are 164 brands with a documented operating city, seven with individual addresses, 16 with territory records and 14 with open territory records. All 36 states and union territories appear in the sourced operating-city data. Twenty-one brands have sourced photographs. This is the baseline for the post-release coverage check. [Coverage command](scripts/audit-coverage.mjs) · [Collector checkpoint](COLLECTOR.md)

## Phase 1

| Feature and priority | Starting status | Implementation and dependencies | Acceptance and tests | Completion and remaining limits |
| --- | --- | --- | --- | --- |
| Homepage, About, Contact · P0 | Hero, editor picks, categories and recent updates. Email-only booking. | Aggregate published coverage, link to evidence and tools, add About and private contact storage. Supabase migration and server configuration for submissions. | Compare metrics with published queries. Submit each valid enquiry and exercise invalid and rate-limited requests. | Implemented. Popularity appears after sufficient observed traffic. The franchisor count includes approved legal-entity relationships. Historical first-publication timestamps remain unknown. |
| Waitlist and enquiries · P0 | Booking email deduplicated. No searchable inbox. | Keep all existing signups and add categories, validated submissions, editor inbox and CSV export. | Repeat submissions, check anonymous access, and export spreadsheet-safe data. | Implemented with private storage and spreadsheet-safe export. The public contact address supports manual replies. Automated delivery requires an email service. |
| Search demand · P0 | No recorded demand signals. | Store privacy-filtered search and action aggregates and show editor-only time series and top unmet queries. | Confirm search outcomes and link events, invalid input rejection, short-lived rate limits and private reads. | Implemented with 7-, 30- and 90-day reporting and private daily aggregates. Demand insights need live traffic after rollout. |
| Investment and calculators · P0 | Format-level ranges, fee, royalty, property and staffing. Max-starting-budget filter. | Add published investment bands and assumption-based financial tools. Extend sourced cost breakdown and format metadata without filling gaps. | Boundary/unknown regression cases and arithmetic tests. | Implemented for seven bands, combined format filters, source-linked cost fields and a user-input calculator. Historic fields remain unknown until sourced. |
| Geography · P0 | State and city pages, outlet addresses and territory status. | Improve location filters and coverage visibility, preserve explicit outlet and territory distinction, date each claim. | Confirm branch records never satisfy an open-territory filter. Measure city, outlet and territory coverage separately. | Implemented. District filters appear when individual listed addresses have sourced district values. The live catalogue still needs district evidence and broader documented territories. |
| Search and comparison · P1 | SQL substring search, alphabetic order and a three-brand comparison. | Rank names, documented aliases, prefixes, partials and typos. Add model filters, comparability, evidence and official links. | Real-name, alias and typo regressions. Test sorting, pagination and comparison on mobile. | Implemented. Search uses bounded autocomplete, shared city and budget filters, category grouping and ranked results. Comparison loads details for selected published brands. The compatibility path evaluates the full public catalogue while the hosted RPC migration is pending. Aliases and operating models need continued evidence review. |
| Data quality and AI collector · P1 | Resumable collector, editorial source review and research board. | Review existing evidence gaps, add optional evidence-anchored extraction and evaluate it on current profiles. | Reject unsupported extraction and conflicts. Compare sample claims to sources and record costs. | Partially verified. Eleven existing hosted profiles were improved. Evidence packet preparation, validation, checkpointing and token/cost tracking are implemented. Live model evaluation requires a configured provider, authorized documents and OCR dependencies for scans. |
| Owner portal · P1 | Editorial correction and representative confirmation. | Add scoped organization membership, brand claim review and staged revisions with database authorization. Keep public signup on the waitlist. | Test cross-organization isolation, role management and approval with multiple users. | Foundation implemented with tenant isolation, signed-in submissions, authority approval and profile-revision moderation. Public signup remains waitlist-only. A live invited account test and staff provisioning remain. |
| Profiles and media · P1/P2 | Models, checks, sourced outlets, territories, correction links and sourced photos. | Expose practical terms and similar opportunities where supported. Add authorization and review for logo uploads. | Check evidence, rights, placeholders and review moderation. | Implemented for scoped logo upload, private review, sourced logo fields and display. Editors publish authorized asset URLs through the profile editor. Hosted Storage needs verification with real users. |
| SEO, API and PWA · P2 | Brand metadata, sitemap, robots, category and location routes. | Index published content, add investment routes and structured data, provide read-only published API and safe offline fallback. | Assert canonical URLs, excluded previews, structured data, install metadata and offline behaviour. | Implemented and checked locally. Public previews use noindex. The service worker caches the offline document only. Production HTTPS and installation on actual Android and iOS devices still need checks. |
| Admin and operations · P2 | Editorial list, reviews and research board. | Link intake and analytics, present coverage gaps, add health endpoints and trace sensitive decisions. | Validate anonymous access, admin workflows and browser paths. Exercise restore on an isolated database. | Implemented editorial coverage, duplicate leads, collector status, recent activity, inbox, owner review and database health. Hosted uptime alerts, log capture and backup recovery drills need the operator environment. |

## Hosted coverage after Phase 1 profile updates

The existing editorial workflow verified and saved 11 profile revisions. A fresh hosted and public read reconciled 1,500 unique verified published brands, 758 private drafts and zero normalized-name collisions. [Collector run and source notes](COLLECTOR.md)

| Coverage metric | Before | After |
| --- | ---: | ---: |
| Verified published brands | 1,500 | 1,500 |
| Brands with documented setup investment | 225 | 225 |
| Brands with a documented operating city | 164 | 164 |
| Jurisdictions with operating evidence | 36 | 36 |
| Documented outlet addresses | 80 | 80 |
| Brands with documented open territory | 14 | 14 |
| Brands with structured official enquiry links | Prior field unavailable | 9 |
| Brands with structured training and support | Prior field unavailable | 7 |
| Brands with sourced structured aliases | Prior field unavailable | 3 |

The refreshed catalogue audit found 308 distinct city and jurisdiction pairs with operating evidence. Locality and outlet totals describe different coverage measures. [Coverage command](scripts/audit-coverage.mjs)

## Release and remaining work

- Apply migrations `202612060001` through `202612060007` using an authorized Supabase schema owner. The configured collector role cannot create public objects or alter `brands`. The existing hosted database does not yet expose the new dashboard RPC.
- Deploy the application with its canonical HTTPS origin, publishable key and server-only Supabase write secret. Use the inbox to verify contact persistence, duplicate waitlist submissions and CSV authorization. Run the owner workflow with separate invited owner, team member and unrelated accounts against hosted Auth and Storage.
- Add uptime monitoring for `/api/health`, retain deploy logs and rehearse database and storage recovery in an isolated environment. Complete installation checks on physical iOS and Android devices.
- Evaluate approved AI source packets with a funded model key and record operator review results. `pdftotext` prepares text PDFs. `pdftoppm` and Tesseract prepare scanned source material. The CLI consumes editor-supplied rendered captures for JavaScript sources.
- Review the 535 evidence-ready draft revisions with an authenticated editor. Continue improving commercial, district, outlet, territory and approved logo coverage from existing sources. Prioritize the largest observed search gaps after analytics has live activity.

The embedded PostgreSQL tests apply all repository migrations to a clean database and verify tenant boundaries, editor-only inbox and analytics, upload isolation, published-only metrics, waitlist deduplication and rate limiting. Browser checks cover desktop and a 390 px mobile viewport including search, comparison, financial scenarios and offline fallback. A second browser run exercised the actual contact, waitlist and analytics server actions over a local HTTP bridge backed by the isolated PostgreSQL schema. It observed one persisted enquiry, one waitlist row after duplicate submissions and one aggregate profile-view event. The production build, desktop and 390 px smoke tests, lint and type checks passed. The dependency audit reported zero known vulnerabilities. Four source-derived sample packets passed offline preparation and validation. Provider extraction awaits configuration.

## Phase 2

Expand to at least 4,000 independently verified published brands with a focus on regional businesses. Introduce verified legal franchisor entities and their brand relationships. Scale individual sourced outlet records separately from operating-city and territory evidence. Extend permitted AI-assisted enrichment and the review queues. Keep the live milestone and remaining evidence work in the collector guide. [Collector guide](COLLECTOR.md)

## Phase 3 and future capabilities

Sequence verified brand representatives, lead management, direct brand enquiries, investor and franchisor dashboards, buying and resale, booking, marketplace transactions, subscriptions, premium research and business partnerships. Availability alerts, investment-change notifications, saved brands, watchlists, verified franchisee reviews, official representative verification, conversational discovery, personalized recommendations, a franchise data API, regional-language access and the consultant ecosystem require their own release criteria. The transactional features are waitlist-only until separately approved.
