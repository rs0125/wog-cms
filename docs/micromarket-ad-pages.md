# Micromarket ad-page template

Open **Ad pages → Micromarket ad pages**. Peenya is seeded from the approved
`/bangalore/peenya` page. It uses the Bangalore components and responsive layout.

All existing city and micromarket campaigns also appear directly under **Ad pages**,
alongside Bangalore. This list reads the existing records; it does not import,
republish or replace their copy. H1, optional intro text and local FAQs are editable
on every campaign. An empty intro adds no text to the live page. `copy.introText`
is optional for older records and independent of Bangalore's intro.

Deploy the compatible backend content readers first, then the website renderer,
then the CMS editor before publishing intro text. No SQL migration is required.
Listing counts remain inventory-derived; `{listings}` inserts the current count.

To add a page:

1. Choose **New micromarket ad page** and select a Bangalore inventory market, the southern group, Bangalore industrial sheds, Hosur or Hyderabad.
2. Fill in its local headings, area guide, map-card bylines, rent explanation and FAQs.
3. Preview the actual website at desktop and mobile widths.
4. Save a private draft, or choose **Save for next build** when complete.
5. Deploy or wait for the nightly website build. Bangalore areas use `/bangalore/{slug}`; Hosur and Hyderabad use `/hosur` and `/hyderabad`.

The name and slug come from inventory (or a configured identity: the southern group, industrial sheds or a city page) and stay fixed. Existing ads are omitted
from the creation picker; retrying creation opens the existing draft without
overwriting it. Page creation checks fresh inventory on the server.

Only local copy is editable. Shared services, benefits, audiences, fee FAQ,
buttons, forms, callback wording, footer, photos, map cameras, listing counts,
rent calculation and desktop/mobile styles stay in the template. The heading
automatically adds “in {market name}” (“in Bangalore” on the shed page). The local editor supports plain text and
`**emphasis**`; `{listings}` and `{rentRange}` use current inventory values.
Map card names and locations stay fixed while their optional bylines are editable. Peenya
listing cards require “Peenya” in the address and an asking rent of at least ₹25.
Counts and rent calculations continue to use the full tagged inventory.

The general JSON Schema is available at
`/api/ad-pages/micromarkets/schema` to authenticated editors. The editor also
downloads its current copy and a blank writing template. Apply the finished
copy using the editor. Unknown fields and shared overrides are rejected.
Required local text can be saved empty privately but must be complete before approval. Map bylines may be blank.

## Data and rollout

The backend owns `MicromarketAdPage`, keyed by `(citySlug, slug)`. The CMS schema
is a partial mirror: **never run Prisma schema push or migrations from the CMS**.
Apply the backend's additive `scripts/sql/20261014_micromarket_ad_pages.sql`
first. It creates the table with RLS and seeds Peenya's draft and approved copy;
running it again preserves existing edits. Deploy the backend API next, then
the website and CMS. The website must serve `/preview/ad-pages/micromarket`
before editors can use the new live preview.

The public `GET /ad-pages/micromarkets` exposes approved content only. Drafts
and deployment snapshots are never selected. The website build generates the
page registry and acquisition URL allowlist together, and refuses invalid
content or a missing Peenya seed. Ordinary new markets need no code change;
custom map cameras and neighboring rent comparisons are code-owned options.
The Bangalore layout is shared by every area. Supported identities are Bangalore
micromarkets and configured groups (`citySlug: bengaluru`, including `sheds`) and the
city pages Hosur and Hyderabad (`citySlug` and `slug` both `hosur` or `hyderabad`).

Apply `scripts/sql/20261014_area_ad_pages.sql` from the backend after the base
migration. It extends the city constraint and inserts four **private drafts**:

| CMS identity | Website route |
| --- | --- |
| bengaluru / hoskote | `/bangalore/hoskote` |
| bengaluru / nelamangala | `/bangalore/nelamangala` |
| bengaluru / electronic-city-jigani-bommasandra | `/bangalore/electronic-city-jigani-bommasandra` |
| hosur / hosur | `/hosur` |

The seeds use `handover-2026-10-14` local copy. Deploy the compatible backend,
CMS and website preview before approving these drafts. The older backend only
accepts Bangalore identities. The migration does not approve or overwrite any
existing content; rerunning it preserves revisions. The mini footer remains,
overriding the handoff's footer-removal note.

Inventory rules live in website `src/data/micromarket-ad-layouts/`, outside the
copy editor. Hoskote excludes Narsapura; Nelamangala excludes Dobbaspet, Makali
and Peenya. The southern group combines Hosur Road, Jigani and Bommasandra once
per listing and excludes Attibele and Bannerghatta. Hosur uses its city field
and shows Tamil Nadu on cards. The rent guide calculates current asking ranges;
counts, rates, featured listings and geographic filters are never CMS text
fields. New custom groupings or cities need a code-owned layout and identity
support; ordinary Bangalore micromarkets use the general template.

Roll out the 22 October pages in this order: deploy the backend, then the website,
apply the migration below, deploy the CMS, and only then approve the drafts. An older
backend or website rejects approved Hyderabad copy, which fails every website build;
an older website renders an approved shed page without its layout; and a CMS
deployed before the migration can create a blank shed or Hyderabad record that the
migration then leaves in place (`ON CONFLICT DO NOTHING`).

Apply `scripts/sql/20261022_hyderabad_sheds_ad_pages.sql` from the backend next.
It extends the city constraint to Hyderabad and inserts two more **private drafts**
with the 17 October review copy:

| CMS identity | Website route |
| --- | --- |
| hyderabad / hyderabad | `/hyderabad` |
| bengaluru / sheds | `/bangalore/sheds` |

Apply it after the 14 October migrations. Once a Hyderabad row exists, rerunning
`20261014_area_ad_pages.sql` stops at its older city constraint and its transaction
changes nothing; rerun the 22 October migration instead, which is also safe to repeat.

Hyderabad's copy has one untitled area card, so its `area` has no `whoItSuits`,
and its rent guide uses titled `rentGuide.sections` instead of a `description`.
The editor shows exactly the fields a page has, and saving refuses a different
shape (adding or removing the second area card, the description or the sections). The shed page (“Industrial
Sheds”) lists every Bangalore listing whose type is Shed; its headings name
Bangalore. Its map markers, rent rows and inventory rules live in the website
layouts `hyderabad.json` and `sheds.json`.

Saves use optimistic revision checks. A stale tab cannot overwrite another
edit; an identical retry can acknowledge a save whose response was lost. Build
snapshots preserve the editor revision and skip concurrently edited records.

## Verification

`npm run test:ad-pages`, `npm run test:deploy` and the backend's
`npm run test:ad-pages` check schema boundaries, authentication, private drafts,
approval, retry/conflict behavior, public reads and snapshot semantics.

Run `npm run test:ad-pages:postgres` with `CMS_TEST_DATABASE_URL` pointing to a
disposable local database named `cms_micromarket_ad_test` owned by `cms_test`.
The test refuses all other targets, uses the backend SQL, verifies idempotent
seeding and exercises real draft, create and approve actions.

`node scripts/check-website-previews.mjs --case=ad,ad-micromarket,ad-new-market,ad-nelamangala,ad-south,ad-hosur,ad-hyderabad,ad-sheds`
builds isolated fixture apps and checks local copy, desktop/mobile parity,
all generated area/city routes, Hosur regional copy and map attribution, Hyderabad's single area card,
sectioned rent guide and Telangana cards, the shed page's card titles, and absence of lead submissions.

### JSON upload for local ad pages

Every editor using the shared local-ad form (including Hosur, Hyderabad and Bangalore's shed/group pages) accepts its own current-copy or blank-template JSON download. Open **Writing template and schema**, download a file, fill its local copy, then use **Upload JSON** or **Paste JSON**. Review the before/after values and check each field to replace before applying. Unchecked fields and an omitted optional intro retain the current editor's copy.

Imports use the same local-copy validator as saves, with a 64,000-byte limit for both files and pasted JSON. The page identity, marker slugs/order, area-card shape and rent-guide structure must match the open editor. Unknown fields, HTML and unsupported placeholders are rejected. Arrays of FAQs or titled rent sections are reviewed as a whole. Incomplete text may be saved privately as a draft; publishing still requires complete copy.

Applying only updates the unsaved editor. **Undo last import** reverts its fields unless they were manually edited afterwards. **Save draft** and **Save for next build** retain their existing validation and revision-conflict checks. This change needs no backend or database migration.

Validation: `npm run test:ad-pages` covers imports and real save actions. `CMS_TEST_DATABASE_URL=... npm run test:ad-json:browser` builds an isolated production CMS and tests uploads, drafts and publication in a disposable local database. The runner requires the sibling backend, website and evaluation dependencies, and only accepts a localhost `cms_micromarket_ad_test` database with user `cms_test`. It initializes the ad-page table if missing and resets only its test fixtures; it never loads a production `.env`.
