# FranchiseDekho India

A mobile-first franchise directory built with Next.js App Router, TypeScript, Tailwind CSS, Supabase PostgreSQL and Supabase Auth. The launch catalogue includes 21 real profiles across six categories. Documented outlets or service locations span all 28 states and eight union territories. Published data drives directory results, location pages and the sitemap.

## Run locally

Use Node.js 22.13 or newer and npm. Fonts and editorial images are bundled locally.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. With empty Supabase settings, the site serves the researched catalogue from `data/brands.json`. Search, filters, profiles and comparison work in this mode. Database-backed editing and submissions require the connection below.

## Enable the database and admin dashboard

1. Install Docker and the Supabase CLI. Run `npx supabase start` in this directory. The CLI applies the tracked migrations to a fresh local project. For an existing local database, run `npx supabase migration up`.
2. Run `npx supabase status` to find the local API URL and keys. Put the API URL in `NEXT_PUBLIC_SUPABASE_URL` and the publishable key (or legacy anon key) in `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Set `SUPABASE_SERVICE_ROLE_KEY` only in your local seed or test environment. The configured local API port is 55421 and Studio port is 55423.
3. Run `npm run catalog:load` to insert the researched profiles into this database. The command preserves existing profiles, edits and unpublished records on a repeat run. The connected site uses the database exclusively, including when it is empty.
4. For a local editor, run `npm run admin:local`. It prints a generated password once. Supply an email after `--` to create a different local editor. Alternatively, in Supabase Studio, create an email/password account under **Authentication → Users** and confirm its email. Use the SQL editor to grant the account editorial access. Substitute its actual user UUID.

```sql
insert into public.directory_admins (user_id)
values ('YOUR-AUTH-USER-UUID'::uuid)
on conflict do nothing;
```

5. Restart `npm run dev` and open `/admin`. The dashboard shows published profiles, drafts and pending reviews. Public registration is disabled in the local config.

For the optional fictional local draft, run `npm run demo:seed`. The script accepts a loopback Supabase URL and adds **Demo Neighbourhood Books** as a draft. Automatic database seeding is disabled. The preview release migration references only existing real brand identities in its dated cohort.

## Public research previews

The 2 December 2026 release makes 1,437 selected brand identities publicly discoverable at their existing `/brands/[slug]` URLs. The directory, category pages, search suggestions and sitemap include those previews. Each shows its name, category, listed website and research status. The full draft, commercial details and research notes stay private. Freshly imported drafts remain private.

Apply both `202612020001` and `202612020002` to the database serving the site. The second migration matches the selected slugs and identity fingerprints against the target catalogue. A database missing those records will skip them. Deploy the matching app with its public Supabase URL, publishable key and canonical site origin. With the public key, the exact row count on `brand_previews` gives the visible preview total.

Publishing replaces the preview at the same URL. Subsequently unpublishing the full profile removes it from public view. To withdraw a preview from the review queue, record an editorial hold or rejection with the existing `franchise:review` command. Review submissions from previews go into the editorial inbox.

## Editorial workflow

- Select **Published awaiting source check** on the dashboard to review profiles that are already visible and still need editorial source confirmation.
- Open **Research board** from `/admin`. **Draft review** opens with drafts ready for evidence review and links to the profile editor. **Discovery leads** filters stored lead records by brand, category, source domain and verification status. Follow source and match links to verify the identity before creating a draft.
- Create a draft at `/admin/new`, or upload/paste a CSV at `/admin/import`. Download the header template from that screen. Required columns are `name`, `category`, `website` and `description`. Optional columns are `slug`, `subcategory`, `origin`, `source_url`, `source_label` and `checked` (YYYY-MM-DD). The three source fields belong together. The six accepted category names appear in the directory. Quoted fields and commas are supported.
- Validation reports row numbers, malformed fields, unknown categories, duplicate names and duplicate slugs. Validation errors leave the batch untouched. Database uniqueness also handles concurrent imports. The batch is committed in one database transaction. A failure rolls back every row in that batch.
- Open the draft. Record the official source URL, the specific claims it supports and the last-checked date. Add franchise models and link them to their source. Enter total setup bounds and the fee in rupees. Leave undisclosed amounts blank. Maintain outlet cities and new franchise territories in their respective sections.
- Check the first-party evidence and select **Publish profile**. The site then displays **Official source checked**. Launch research profiles display **First-party sources** until an editor performs that review. A saved profile keeps its original URL. Revision checks prevent one editor from overwriting a newer save.
- Copy the public profile URL from the dashboard. The brand team can choose **Review this profile** to confirm particular claims, suggest corrections or request removal without logging in. Submissions enter the private queue. Contact details stay private.
- Apply a correction or unpublish in the profile editor, then resolve its submission. For a confirmation, independently check the representative’s authority. Record the authority check, precise claims and confirmation date before choosing **Record authorised confirmation**. The submission must still match the published profile revision. This enables the scoped **Brand verified** label. Changes to the confirmed content clear the public confirmation.
- **Unpublish to draft** removes the public page, directory entry, comparison data and sitemap entry. Existing outlet locations and territory records inherit the parent’s visibility.

## Public directory behaviour

A shared directory URL preserves the search, state, city, category, budget, availability and unknown-value options. A location search considers documented outlets and territories. Selecting an availability status matches the territory records for that geography. The budget filter compares the documented starting amount for each model with the visitor’s ceiling. A model can cost more than its lower bound. Unknown values enter a budget or open/closed search only when explicitly requested.

Visitors can compare up to three published profiles. Selections persist in the browser. Category, state and city landing pages have canonical metadata. The sitemap includes populated collections, published profiles and released research previews. Each launch brand has a bundled cover and a source link on its profile. Source metadata is stored in `data/covers.json`. Editors can override the cover with an HTTPS image URL, description and source in the profile editor. Brands without a sourced photograph receive a labeled monogram. An independently reviewed logo appears separately from the cover.

## Deploy to Vercel

For an existing populated local database, create an empty hosted Supabase project and migrate the existing roles, schema and data, including the private collector tables, Auth identities, preview rows and migration history. Rehearse the transfer and compare table counts, anonymous directory access and admin access before changing the website connection. Local recovery archives in `backups/` contain private records. Keep a separate private copy off this computer. [Supabase migration and restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

For a fresh installation with only the bundled launch catalogue, follow steps 1 and 2. Once a populated database has been migrated, continue at step 3.

1. Create a hosted Supabase project. From this checkout, run `npx supabase login`, `npx supabase link --project-ref YOUR_PROJECT_REF` and `npx supabase db push`. Inspect the target project before applying migrations.
2. Set the hosted project URL and keys in your local operator environment, run `npm run catalog:load`, and provision an editor as above. Keep the service-role key in that operator environment. Public catalogue reads use the publishable key and row-level security. The deployed contact, waitlist and analytics server functions use a server-only Supabase secret.
3. Import this repository into Vercel. Select the Next.js framework preset, use the repository root, npm and Node 22 or 24. Use `npm run build` for the build command. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SITE_URL` to their production values before building. Use a separate Supabase project for deployment previews that need write access.
4. Set the Supabase Auth Site URL to the final HTTPS origin, disable public signups, and deploy. Check the public catalogue, sign-in, review queue, `/robots.txt` and `/sitemap.xml`. Rebuild after changing public environment variables.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For the complete browser test, start the local Supabase project and Next.js server with matching environment variables, then run the commands below.

```sh
npx playwright install chromium
npm run test:workflow
```

The test creates a temporary local Auth user and draft, signs in through the dashboard, imports CSV, checks duplicate detection and draft privacy, publishes a model and territory, finds it with combined filters, compares it, submits a login-free confirmation, moderates it, and unpublishes. It removes its fixture and account in a final cleanup. Set `TEST_SITE_URL` for a non-default local port or `TEST_BROWSER_CHANNEL=chrome` to use installed Google Chrome.

## Evidence and live integrations

[Research inventory](RESEARCH.md) lists every launch brand, its first-party evidence and the treatment of conflicting or undisclosed figures. The source check date for the launch research is 29 November 2026. The 99 city-specific openings come from Chai Sutta Bar’s published city list. Representative confirmation remains pending for all real records.

Hosted Supabase, production editor accounts, a Vercel project and a production domain require operator credentials. The editorial dashboard includes owner proposals and public enquiry channels. Direct lead management and FranchiseDekho transactions remain later releases.

Contact and waitlist forms save private records in Supabase. Editors use `/admin/inbox` for filtering and CSV export. Search demand reports are in `/admin/analytics`, with owner claims and updates in `/admin/owners`. The owner portal uses invited Auth accounts and approved organization memberships. Public signup stays disabled and the database claim toggle starts closed. Automated email delivery is a separate release dependency.

## Importing research CSVs

Run `npm run research:import -- /path/to/franchise-drafts.csv` in an operator environment with the target Supabase URL and service-role key. This accepts the research export with `brand_name`, `franchise_evidence_url`, `last_checked_date` and the structured draft fields. The importer matches names, stable slugs and normalized website addresses, checks for ambiguous matches, and writes the batch in one transaction. New brands enter the draft queue. Existing profiles keep their public content and receive the incoming record under **Imported research** in the editor. The full supplied row preserves notes, source dates, commercial ranges and territory qualifications for review. Re-importing the same file is idempotent.

The same import command accepts an unverified-candidates CSV with `brand_name`, `category`, `candidate_source_url`, `last_checked_date` and `why_excluded`. Category may be blank. Review these leads in the `research_candidates` table in local Supabase Studio. Importing a lead creates no public profile or editable brand draft. Re-importing the same brand and source updates its private research entry.

The directory shows 12 public brand listings per page and the admin dashboard shows 20 profiles per page. Share the directory URL to preserve filters, sorting and the current page.

## Automated franchise research

Run `npm run franchise:collect` for database-backed discovery and enrichment, or `npm run franchise:dry-run` to preview the work. [Collector setup, sources, CLI commands, worker settings and operations](COLLECTOR.md).


## Phase 1 release checks

Apply the Phase 1 migrations with an authorized Supabase schema owner. Use a separate Supabase project for write-enabled previews. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_SITE_URL`. Enable form and aggregate analytics writes with `FRANCHISEDEKHO_SERVER_SUPABASE_KEY` or `SUPABASE_SERVICE_ROLE_KEY` as a server-only secret. Never prefix that key with `NEXT_PUBLIC_`. Vercel deployments use its forwarded client address for short-lived keyed rate-limit buckets. A deployment without a trusted ingress integration shares a bucket.

Run `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` and `npm audit --audit-level=low`. Run `npx playwright install chromium` and `npm run test:product-browser` against a production build started in read-only fallback mode at `http://127.0.0.1:3219`. Set `FD_BROWSER_BASE_URL` for another localhost port. Exercise contact, waitlist, analytics, owner claims and storage with separate accounts on a write-enabled preview. The health endpoint at `/api/health` distinguishes a reachable database from an unavailable or unconfigured instance. Keep deployment logs and set up uptime checks in the operator environment. Test restores into an isolated database, including Auth, catalogue, storage objects and private schemas.

The public site exposes a published brand at `/api/v1/brands/{slug}`. Profile previews remain discoverable in the directory. They carry noindex and are omitted from the sitemap. Recent addition statistics start at deployment of the first-publication timestamp migration. The PWA caches only its static offline notice. [Product improvement roadmap](PRODUCT_IMPROVEMENT_ROADMAP.md)
