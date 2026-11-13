# Careers

The CMS editor at `/careers` manages the website's `/careers` page: heading,
introduction, culture copy, SEO fields, application email, ordered roles and
the general applications widget's heading, description, button and success copy.
Each role has a title, department, summary, location, employment type, optional
duration and stipend/compensation, optional HTTPS application URL and open/closed
status. Location, employment type, duration and compensation render as shared
badge chips; blank optional values are omitted. Filters are derived from open
roles' departments. Older roles without the optional chip fields remain valid.

The editor starts with `content/careers.json` when no row exists. It currently
contains only the Marketing Intern opening, including its Google Form URL,
Bangalore / Hybrid location, full-time internship, three-month duration and
₹25,000 monthly stipend. The summary explains the performance-based opportunity
to become a Marketing Manager. All these values are editable in the CMS.
The first save creates a draft. Confirm
the details and supply a shared application email or a URL for each open role
before using **Save for next build**. Empty roles are valid and intentionally
produce the website's no-openings state. Closed roles stay in the CMS but are
excluded from the public API and generated website snapshot.

Draft saves never change approved content. All saves require authentication,
check the editor's revision atomically, and preserve typed values on errors.
Drafts may contain unfinished copy and roles. Approval requires complete page
copy and complete open roles; unfinished closed roles remain private. Invalid
application URLs are rejected even in drafts.
The existing deploy action snapshots approved careers content without changing
the content revision. As elsewhere in this CMS, that snapshot records a build
request, not a confirmed deployment.

Preview uses the real website renderer at `/preview/cms`, including department
filters and mobile layout. Unsaved drafts cross the iframe boundary in memory;
they are not placed in URLs, storage or public API responses. Application links
are contained by the existing preview frame.
The general applications widget also rejects submissions in preview, both in
the component and submission service.

## General applications

The compact dark widget alongside the culture copy (stacked below it on smaller
screens) opens a shared dialog asking
for name and email, with optional phone and introduction. It uses the website's
shared inputs, textarea, button, type and color tokens. Closing and reopening
preserves unfinished details, and focus returns to the trigger when closed.
The CMS button label controls both the opener and submit action. The form
posts to `POST /career-applications`, which validates
bounded fields, trims values and writes only to `CareerApplication`. The endpoint
allows ten attempts per IP per fifteen minutes. There is no public read endpoint.
Database failures return an error; the website preserves entered details for a
retry and only shows confirmation after a successful save.

Authenticated editors can review these submissions at `/careers/applications`,
linked from Careers in navigation and the careers editor. The list shows newest
first, twenty-five per page, with email, optional phone, note and submission time
in IST. Reads require authentication in the data helper as well as the page
layout. User-entered notes render as escaped text. Role-specific applications
continue to use their configured Google Form or other application destination.

Careers submissions never enter the sales enquiry table, CRM, Sheets, sales
notifications or lead attribution pipeline. They call no analytics hooks. The
widget uses an accessible `role="form"` container with labeled controls,
validation and keyboard submission, without a native HTML form or submit event.
This keeps it outside GA4 Enhanced Measurement's native form detection, without
changing GA4 configuration or sales forms. `data-analytics-ignore` also excludes
its links from the site's delegated interaction tracker. Both the CTA and the
portaled modal carry that exclusion. See Google's
[Enhanced measurement documentation](https://support.google.com/analytics/answer/9216061)
for automatic form events.

## Editor UX

Roles come first. Each role groups its title and description, chip fields, and
application destination. Chip fields have examples and a live value summary;
clearing optional duration or compensation removes that chip. The full desktop
and mobile preview uses the actual website renderer.

New roles start closed and focus the title field. Reordering keeps role IDs and
values together. Removing a role offers an undo action. Fallback email, page
copy, and search metadata live in separate collapsible sections. Validation
marks fields, opens the relevant section, and focuses the first correction.
Draft/save failures preserve edits. Deploy stays disabled while this editor has
unsaved or unapproved changes.

## Rollout

1. Reconcile the backend-owned Prisma schema with the live database before
   applying schema changes. Apply
   `WareOnGo-Website-Backend/scripts/sql/20261104_careers_page.sql` if not already
   applied, then `WareOnGo-Website-Backend/scripts/sql/20261113_career_applications.sql`.
   These create `CareersPage` and the separate `CareerApplication` table, enable
   RLS and publish no sample content. Do not push the CMS's partial Prisma schema.
2. Deploy the backend with the generated Prisma client. `GET /careers-page`
   returns approved content with `Cache-Control: no-store`, or `data: null`
   when nothing has been approved. A missing table or database error is an
   error response, never an empty-content fallback. Deploy the new applications
   table and POST endpoint before the CMS applications list and website widget.
3. Deploy the CMS and website. Website builds now run
   `scripts/generate-careers.mjs` before SSG. A failed or malformed API response
   stops the build before replacing its snapshot. No new environment variables
   are required.
4. Edit and approve the roles in the CMS, then use the existing website deploy
   flow. The page is prerendered; visiting it does not fetch CMS data.

The website's development server shows matching initial content only when its
generated snapshot is `null`. Production never substitutes this initial content.
An approved empty roles array also stays empty in development. Keep the website's
`src/data/careers.sample.json` and this CMS's initial content in sync. Updating
these files does not overwrite an existing saved CMS revision.

## Checks

- `npm run test:careers` in the website, CMS and backend covers validation,
  authentication, draft isolation, conflicts, public response shaping, private
  list pagination, dedicated submission payloads, rate limits and error handling.
- `npm run test:deploy` in the CMS covers approved build snapshots.
- `npm run test:careers:browser` in the CMS exercises the real editor at
  320/390/768/1440px and the actual desktop/mobile website preview. It checks
  chip editing and clearing, application links, validation focus, private drafts,
  removal/undo, ordering, pending saves, deployment guards, widget copy and the
  applications list's mobile layout, escaped notes and empty states. Saves are isolated
  in memory; screenshots are written to a temporary directory. No database or
  deployment requests are made.
- In `wareongo-evals`, run
  `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/opt/google/chrome/chrome npx playwright test --config=playwright.careers.config.ts`
  for responsive layouts, filtering, focus restoration, application links,
  keyboard validation, failed-submit recovery, duplicate-submit prevention,
  preview submission isolation and the real CMS preview. It checks that careers
  emits no native form or manual lead events, then verifies the existing Contact
  Us form still sends `generate_lead`. External requests are blocked; this is a
  browser/dataLayer regression check, not a live GA4 report test.
