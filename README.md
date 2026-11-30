# indy-library

Indy Center's courseware library, at
[library.flyindycenter.com](https://library.flyindycenter.com). Anyone signed in
through Indy Center's identity service reads the current version of every
course: its modules and lesson plans, with each lesson plan's outline, resources,
tasks and scenarios. Teachers of a course also see its teacher notes, and a
course's authors can read its draft before it is published.

The courseware is written by training staff in the CMS (Payload, at
`cms.flyindycenter.com`). This app only reads it; nothing is written here, and
no student data passes through it.

SvelteKit on Cloudflare Workers, with Svelte 5 and Tailwind v4. The look is
[Indy Centerline](https://centerline.flyindycenter.com), Indy Center's design
system (see Centerline below).

## Pages

Every page but the welcome page (`/`) needs a session.

| Route                               | Shows                                                                                                                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                 | A welcome: by name with a card for each section when signed in, else a button to sign in. Nothing from the CMS is sent to a visitor who is not signed in                                                              |
| `/courses`                          | A card for every course with a current edition (needs, earns, length, lesson plan count), plus drafts the reader may see                                                                                              |
| `/courses/{code}`                   | The current edition: its facts (enrolment, Academy exam, length, consolidation, rating exam, credential earned, Moodle), modules in order with their lesson plans (task and scenario counts), the completion standard |
| `/courses/{code}/lesson-plans/{id}` | Code, time, exam flag, minimum grade, body, lesson outline, resources, tasks grouped by the top of the task tree (every level folds), scenarios (each folds; teachers see their events and setup), previous and next  |

The old scenario URL, `/courses/{code}/scenarios/{id}`, redirects (308) to
`/courses/{code}`, keeping `?version=draft`. Task and competency URLs are 404s.

Add `?version=draft` to any `/courses/...` page to read the course's draft
instead. Pages beneath a draft keep it in their links, and every draft page is
marked as a draft.

## Who sees what

Decided on the server for each request:

| Reader                                                    | Current versions | Teacher notes              | Drafts         |
| --------------------------------------------------------- | ---------------- | -------------------------- | -------------- |
| Anyone signed in                                          | All              | None                       | None           |
| A teacher qualified on a course (training-tools)          | All              | That course's              | None           |
| A course author (CID on the course in the CMS)            | All              | Only if they also teach it | Their courses' |
| Training Admin (`training:admin`), lead (`training:lead`) | All              | Every course's             | Every course's |

Older published versions are never shown.

- **Teacher notes** and the rest of a lesson plan's teacher-only material (a
  task's teacher notes, teacher-only resources and every resource's note, an
  outline item's teacher note and its picks of teacher-only resources, and a
  scenario's teacher position, description, events and ATCTrainer id) are
  stripped in the server load, by `lessonPlanForReader` in
  `src/lib/server/reader.ts`: a reader who may not see them gets `null` in their
  place, and no teacher-only resources, so they never reach the browser. Whether
  a teacher may see them comes from training-tools (below), asked only when the
  lesson plan has some to decide on, at most once per request. If it throws or
  takes longer than 1.5 seconds, none is shown and the page renders anyway.
- **Drafts** are fetched only for readers who may see them. Who may is decided
  from the CMS's course list (which carries each course's authors) before the
  draft is asked for. Anyone else gets a 404, as if there were no draft.
- Roles come from identity. `training:lead` may not exist in identity yet; until
  it does, only `training:admin` counts.

## Signing in

Through the OAuth flow of [identity](https://id.flyindycenter.com/docs)
(`src/lib/server/identity.ts`). The library is an unregistered first-party
client: identity lets any app on `*.flyindycenter.com` or localhost sign in, so
its client id, `indy-library`, is a label and there is no secret.

| Route             | Does                                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`          | Keeps `?return_url=` for 10 minutes in a cookie named by a new `state`, one per sign-in, and redirects to identity's `/oauth/authorize`                                       |
| `/login/callback` | Checks `state` (a 400 if it does not match), exchanges the code at `/oauth/token`, keeps the access token in the `library_token` cookie, and returns the reader to their page |
| `/logout`         | Clears `library_token` and redirects to identity's `/logout`, which ends the reader's sessions in every app, then returns them to the library's welcome page                  |

`library_token` is HttpOnly, Secure, SameSite=Lax and sent only to the library's
own host. A return URL on any other host is replaced by the home page.

`handle` in `src/hooks.server.ts` asks identity's `/oauth/userinfo` who the
token belongs to on every request, and keeps nothing past it, so a sign-out, a
ban or a role change counts at once. `locals.session` is the library's own
`Session`: CID, name, roles and the two ratings. With no token, or one identity
refuses (a 401, which clears the cookie), the reader is redirected to `/login`
with the absolute URL they asked for, and comes back to it. When identity fails
or takes over 5 seconds the reader is signed out for that request only: the
cookie stays. The welcome page is the exception: it asks a reader with no session
to sign in instead of redirecting them, and checks once per tab, in a hidden
iframe, whether identity already knows them from another app. That is `/login`
with `prompt=none`: identity answers with a code or `login_required` and shows
nothing, and the iframe ends on the blank `/login/done`.

`/login`, `/login/callback`, `/login/done` and `/logout` read no session, so signing out clears
the cookie even while identity is down. The gate is in
`handle`, never in a layout load, which would stop protecting pages on client
navigation.

## Reading the CMS

All reads go through `src/lib/server/cms/index.ts`, which asks the CMS for three
documents with `Authorization: Bearer $LIBRARY_API_TOKEN`:

| Path                                         | What                                                         |
| -------------------------------------------- | ------------------------------------------------------------ |
| `GET /api/courseware/courses`                | Every course, its authors, current and draft version numbers |
| `GET /api/courseware/courses/{code}/current` | One whole course version (a 404 means there is none)         |
| `GET /api/courseware/courses/{code}/draft`   | The same for the draft                                       |
| `GET /api/courseware/catalogue`              | The task tree, frameworks, competencies, sources             |

Their shapes are the contract in `src/lib/server/cms/types.ts`, copied from the
payload repo's `src/courseware/document.ts`. When the CMS changes the contract,
copy it again, change the test fixtures with it, and bump the shape version
(below).

Each document is kept in the Workers Cache API (shared by every isolate in a
data centre; no KV or D1 to provision):

- **Fresh for 5 minutes** (drafts 1 minute): served without asking the CMS. A
  published edit shows in the library within that window.
- **Kept for 7 days**: when the CMS fails, answers with an error, or takes over
  5 seconds, the last good copy is served instead, so a CMS outage does not stop
  a teacher mid-session.
- With no copy at all and the CMS down, the page is a 503.

Copies are filed under an invented host (`indy-library-copies.internal`) so no
request from outside can ever be served one from Cloudflare's cache. They hold
teacher notes, which is why they never leave the server.

Copies are also filed under the contract's shape version (`SHAPE_VERSION` in
`src/lib/server/cms/index.ts`). When the contract changes shape, bump it along
with the copied types: a copy kept in the old shape is then never read again,
not even as the fallback, so until the CMS has been read once in the new shape
a CMS outage is a 503.

## Centerline

The look is [Indy Centerline](https://centerline.flyindycenter.com)
(`@indy-center/centerline-tokens` and `-svelte`), set up in `src/app.css`,
`src/app.html`, `src/hooks.server.ts` and the root layout. Each reader's light
or dark choice comes from the `indy-color-scheme` cookie shared across
`flyindycenter.com`; with none, the page is dark. The time zone is read from
`indy-time-zone` and not yet saved to identity. Pages carry no `Cache-Control`
of their own, so `handle` sends `private`: a reader's zone and teacher notes
never sit in a shared cache.

## Bindings, vars and secrets

All in `wrangler.jsonc`:

| Name                  | Kind            | What                                                                                         |
| --------------------- | --------------- | -------------------------------------------------------------------------------------------- |
| `TRAINING`            | Service binding | `training-tools`, entrypoint `Teaching`: `coursesTaught(cid)`, the courses a CID may teach   |
| `PUBLIC_IDENTITY_URL` | Var             | `https://id.flyindycenter.com`: signing in and out, and who is signed in                     |
| `IDENTITY_CLIENT_ID`  | Var             | `indy-library`, the library's client id at identity                                          |
| `CMS_URL`             | Var             | `https://cms.flyindycenter.com`                                                              |
| `LIBRARY_API_TOKEN`   | **Secret**      | The CMS's server credential for the documents above. `wrangler secret put LIBRARY_API_TOKEN` |

Without `TRAINING`, nobody but the Training Admin and leads sees teacher notes.
Without `LIBRARY_API_TOKEN`, the CMS refuses every read and only copies already
kept are served.

## Local development

Requires Node 22 or later and pnpm. For sign-in, run identity alongside on port
8787, as its README describes; it needs VATSIM Connect sandbox credentials. Open
the library at `localhost`, where its cookies need not be Secure.

```bash
pnpm install
cp .dev.vars.example .dev.vars   # identity on localhost:8787, CMS_URL and the token
pnpm dev                         # http://localhost:5173
```

`vite dev` joins Wrangler's dev registry, so `TRAINING` resolves against a local
training-tools (`pnpm preview` there) when it is running. Without identity every
page redirects to sign-in; without training-tools only Training Admin and leads
see teacher notes. When there is no Cache API in dev, copies are kept in memory
instead.

`.dev.vars` is read at startup only; restart after editing it.

### Preview

```bash
PREVIEW=1 pnpm dev               # http://localhost:5173/?as=admin
```

Serves every page with no identity, CMS or training-tools running. It shows the
test fixtures (`src/lib/testing/fixtures.ts`), not the CMS's courseware. Pick
the reader with `?as=<name>` on any page; the pick is kept in a
`library_preview_as` cookie until the browser closes, and without either you are
`student`:

| `?as=`    | Reader                                                           |
| --------- | ---------------------------------------------------------------- |
| `student` | No roles, teaches nothing                                        |
| `teacher` | Teaches S-GC, the fixtures' course with teacher notes            |
| `author`  | An author of S-GC and X-NEW in the fixtures, teaches nothing     |
| `admin`   | The Training Admin (`training:admin`)                            |
| `rated`   | VATSIM controller rating C1 and pilot rating PPL, for the header |

The preview also lays extra, made-up cases over the fixtures
(`src/lib/testing/preview-fixtures.ts`), for states the fixtures cannot hold
because load tests pin them. No test imports that file:

- `/courses/P-CASES/lesson-plans/lp-preview-rich`: a lesson plan whose body has
  headings, lists, a link and an image.

`P-CASES` is not on the course list (a load test pins the list); open it by
address. There is no preview state with no courses at all: it would need a
separate toggle.

An unknown name shows `student` and logs the names there are. `PREVIEW` is read
from the shell (`process.env`), not `.dev.vars`. The preview only runs under
`vite dev`: the Worker build leaves it out and always needs a real session.

## Checks and tests

```bash
pnpm format:check && pnpm build && pnpm check && pnpm test
```

`check` runs `scripts/check-style.mjs` first (no raw palette colours or
hex/rgb/hsl colours, no `label=` on `Breadcrumbs`, no `px-5` inside a `Panel`),
then `svelte-check`.

The pre-commit hook runs lint-staged (Prettier) and `pnpm test`, not `pnpm
check`: that made commits slow. CI still runs it, so a type or style slip shows
on the pull request; run `pnpm check` yourself before pushing.

`build` comes before `check`, as in training-tools. CI runs exactly these on
every pull request (`.github/workflows/ci.yml`). Each push to `main` runs them
again and, if they pass, deploys the Worker
(`.github/workflows/build-and-deploy.yml`).

Tests run each page's server load (and `handle`, for the redirect) with a
session or none, a fake CMS serving fixtures shaped exactly like the contract
(`src/lib/testing/fixtures.ts`), a fake training-tools, and identity faked over
`fetch` (`src/lib/testing/identity.ts`). They assert what each kind of reader is
sent. The fixtures' content is made up: this repository
is public, so never put real courseware or VATUSA's wording in a test.

## Not yet set up

1. The maintainer still has to set the `LIBRARY_API_TOKEN` secret on the
   `indy-library` Worker, matching the credential the CMS expects.
2. The `TRAINING` binding goes live once training-tools ships its `Teaching`
   entrypoint (branch `lesson-plan`). Until then the call fails, and no teacher
   notes are shown except to the Training Admin and leads.
