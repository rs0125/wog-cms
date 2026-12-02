# Service pages

The CMS Services section contains 23 fixed page slots, grouped to match the
website navigation: Who We Serve (5), Industries (9), and Services (9).
`lib/service-catalog.ts` owns their labels, order and URLs, all under
`/services/{slug}`. The website mirrors this catalogue.

The editor reuses blog validation, blocks, image upload and related-blog
selection: headings, paragraphs, lists, tables, image groups, FAQs, title,
summary, SEO title/description, keywords, author, thumbnail, publication/update
dates, related blogs and sort order. Optional editorial fields default safely
when opening old revisions. Publication state remains the existing
draft/approved/deployed workflow. The website uses the blog reading layout,
contents navigation and sharing, with Service/WebPage structured data.

The original four URLs remain stable: `warehouse-search` now represents
Warehouse & Industrial Leasing; `build-to-suit` is Built-to-Suit Advisory;
`lease-negotiation` is Lease Structuring & Negotiation; and
`compliance-procurement` is Compliance Advisory.

## Navigation readiness

The CMS list shows how many saved drafts are ready out of 23. Every slot is
editable before it has a database row. Required fields are the page heading,
SEO title, description, summary and valid written body content. Keywords, FAQs,
author, thumbnail, dates, related blogs and sort order may be omitted; supplied
optional values still use the blog validation rules.

Once the required content is ready, turn on **Publish Service Pages**. One
authenticated action validates all current drafts, approves them together in
a transaction and immediately requests the existing website deployment hook.
No separate per-page publication or Deploy click is required. Pages and
navigation go live together when that deployment succeeds. The toggle checks
the reviewed revision set and rolls the collection back if an editor changes
a page during publication.

Turn the toggle off to remove all service pages and navigation in one deployment,
keeping every draft. When publication is on, **Publish saved changes** applies
later draft edits. A failed or unconfirmed deployment request retains the
approved content, reports the failure and offers a deployment retry. The UI
does not claim that a requested build is already live.

A partially approved collection has a separate **Remove all service pages**
action, even when drafts are unfinished. The switch represents a complete
approved collection; its status explains that the navigation needs all 23 pages.
Pending deployment/removal retries survive a page reload.
**Deployment help and retries** also remains available for builds that were
accepted but failed later; retrying never approves private drafts.
Build snapshots preserve editor revisions and skip pages changed during the
snapshot read, so a deploy cannot invalidate an otherwise current editor.

The website generator validates the approved CMS snapshot and emits the small
`serviceNavigation.generated.ts` flag. It is true only if **every** catalogue
slug has a complete approved page. The desktop Services control, its entire
megamenu, the mobile Services section and the `/services` index all use this
same flag. There is no browser fetch, separately configured feature flag, placeholder route
or partial-menu fallback. Changes take effect on a successful website build.
Unpublishing any page hides all of these on the next build. Private draft edits
do not hide previously approved pages.

## Publication

- All 23 editors are available even before any content is saved. There is no
  seeded service copy. A first save creates the database row.
- **Save draft** accepts unfinished content and writes only the private draft.
  An existing approved revision remains the input to website builds.
- **Publish Service Pages** is the collection control described above. It
  validates required content, publishes all pages and starts deployment.
- **Save for next build** requires complete metadata, an introduction and
  written body content in a paragraph, list or table. Titles, images, whitespace
  and empty blocks alone cannot publish a page.
- **Remove from website** clears the approved revision and preserves the draft.
  The page, any footer link and sitemap entry disappear on the next successful
  build, along with the entire Services navigation and index.
- Manual and nightly builds use only approved revisions. A build request
  snapshots approved content (or its removal), never the private draft.
- Every save checks the editor's revision. Concurrent first saves also fail
  without overwriting another editor's work.

The footer keeps its four existing service slots as text until published.
Only published, written services get clickable links, static HTML and sitemap
entries. Missing services show the normal 404 page. An API outage stops the
build; it cannot silently remove existing service pages or restore stale copy.

## Rollout

1. The original backend migration `scripts/sql/20260913_service_pages.sql`
   creates `ServicePage`. Apply the new backend-owned
   `scripts/sql/20261202_service_navigation.sql` to expand its slug constraint
   to all 23 slots. It preserves all rows and permissions, inserts no copy and
   is safe to rerun. No Prisma model change is needed for the JSON content.
2. Deploy the backend with `GET /service-pages` and `GET /service-pages/:slug`.
   These uncached endpoints expose only approved, written service content.
3. Deploy the CMS and website. The toggle uses the existing
   `WEBSITE_DEPLOY_HOOK_URL`; it is disabled with a clear message if the hook is
   not configured. No new environment variables are required. The
   website build requires the new endpoint, so the backend must go first.

Both repositories mirror the same Prisma model. Generate the CMS client with
`prisma generate`; never run schema push/migration commands from the CMS's
partial schema.

## Validation

Run `npm run test:services` in the CMS, backend and website, plus the CMS deploy
tests. The website eval harness's `test:services:build` exercises publication,
empty content, API failures, generated HTML, footer links, metadata and removal
through production builds in an isolated copy. It skips IndexNow and deployment.

`npm run test:services:browser` exercises the actual CMS components with isolated
actions: required-field gates, keyboard publication, partial collections,
deployment/removal retries after refresh, stale/lost responses, and blog fields
with a pending-save lock. It uses the sibling website/evals tooling; for an
isolated release checkout, set `WAREONGO_WORKSPACE_ROOT` to their parent folder.
No production content or deploy hook is called.

The sibling website eval harness's `npm run test:services:navigation` uses an
isolated checkout and read-only fixture API. It checks all 23 prerendered pages,
CMS failures, all-or-nothing visibility, desktop/mobile navigation at
1440/1280/834/390/320px, contact-dialog transfer and keyboard dismissal. It
writes screenshots to `wareongo-evals/output/services-navigation/`.
