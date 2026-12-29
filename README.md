# vinext-starter

## Public company website

Production `modestambitions.studio` is served by GitHub Pages from `public-site/`.
The `Deploy GitHub Pages` workflow publishes pushes to `master`; a vinext build
or a push to `sites-origin` does not update this public domain.

The homepage identifies Administrative Burden Ltd and its relationship to
PopaDex and LookupDock. It separates live products, studio notes,
failed experiments and public goods. `/support/` is the public, no-login company
and PopaDex contact page.
Keep registration details aligned with `COMPANY.md`. Verify these surfaces with
`node --test tests/company-support.test.mjs` before publication.

For the homepage journey and mobile/desktop layout, run
`node tests/homepage-browser.cjs` with `NODE_PATH` pointing to an installed
Playwright package. The test reads the site files directly and stubs analytics
and product destinations. It also checks the timeline with JavaScript disabled.

## Refreshing studio notes

The [reviewed public copy](docs/progress.json) feeds the homepage section
`#progress`. The homepage starts with the notes closed. Open **Studio notes**
to read the latest week. **Older** and **Newer** skip weeks without updates.
**All weeks** lists the dates and projects. **Close notes** folds the archive
back into one row. The **[AI Generated]** label stays visible.

Each week runs Monday through Sunday in Zürich. Use the Monday for a week
link such as `#week-2026-12-14`. Links to individual dates such as
`#progress-2026-12-19` open the same week and highlight the selected day.
Both work without JavaScript or an account.

1. On each weekly review, compare the latest note with dated project evidence.
   Record only meaningful changes, including stopped experiments and corrections.
   If nothing changed, leave the date and copy alone.
2. Pick something a reader can learn from. Show the mistake, unexpected detail
   or decision that changed what we did. Leave out routine status updates.
   Keep private projects, performance figures, research logs, names, contacts,
   customer records, links and campaign details out of the source. Never copy
   the internal dashboard or feed a raw log to the renderer. The text checks catch
   common mistakes but cannot establish public suitability. Apply the studio's
   humanizer review again after each edit.
3. Prepend a dated entry in `docs/progress.json`. Use one Zürich calendar date
   (`YYYY-MM-DD`) per update, newest first. For changes on the same date, edit
   that entry. Use one plain-text `project` label and `detail` paragraph per
   note. The renderer refuses to drop a date already on the homepage. If a
   date is missing, restore it in the source before regenerating.
4. Run the local checks below from this directory. Review the resulting diff.
   An edit inside the generated area stops the refresh. Reconcile it with the
   source before trying again.

```sh
node scripts/progress.mjs --write
node scripts/progress.mjs --check
node --test tests/company-support.test.mjs tests/progress.test.mjs
node tests/homepage-browser.cjs
git diff -- public-site/index.html docs/progress.json
```

The renderer writes only the marked area in `public-site/index.html`.
The default command without flags checks for drift. Neither command publishes,
pushes or schedules an update. Keep the local draft separate from the live
site until the founder approves publication. Each approval applies to one release.

A clean full-stack starter running on
[vinext](https://github.com/cloudflare/vinext), with optional Cloudflare D1 and
Drizzle support.

## Prerequisites

- Node.js `>=22.13.0`

## Quick Start

```bash
npm install
npm run dev
npm run build
```

This starter does not use `wrangler.jsonc`.

## Included Shape

- edit site code under `app/`
- `.openai/hosting.json` declares optional Sites D1 and R2 bindings
- `vite.config.ts` simulates declared bindings for local development
- `db/schema.ts` starts intentionally empty
- `examples/d1/` contains an optional D1 example surface
- `drizzle.config.ts` supports local migration generation when needed

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Useful Commands

- `npm run dev`: start local development
- `npm run build`: verify the vinext build output
- `npm test`: build the starter and verify its rendered loading skeleton
- `npm run db:generate`: generate Drizzle migrations after schema changes

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)
