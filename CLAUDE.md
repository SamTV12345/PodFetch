# PodFetch – guide for AI coding agents

This file tells you how this repository is built and how to change it without
breaking its structure. Read it fully before your first change. Where it says
"check the neighbours", open two or three files next to the one you are about
to write and copy their shape: the codebase is consistent, and consistency
beats cleverness.

## 1. What PodFetch is

A self-hosted podcast server (also plays audiobooks and syncs with gPodder
clients). One Rust binary serves the REST API, a WebSocket, the web UI and the
downloaded files.

| Part | Where | Stack |
|---|---|---|
| Backend | `crates/*`, `src/` | Rust (edition 2024), axum, diesel, tokio, utoipa (OpenAPI) |
| Web UI | `ui/` | React, Vite, TanStack Query, `openapi-react-query`, Biome, Vitest + MSW, Playwright |
| Mobile app | `mobile/` | Expo / React Native |
| Desktop app | `desktop/` | Tauri |
| Database | `migrations/sqlite`, `migrations/postgres`, `migrations/mysql` | SQLite, PostgreSQL and MySQL/MariaDB, same code for all |
| User docs | `docs/src` | mdBook |
| Design docs | `docs/superpowers/specs`, `docs/superpowers/plans` | one dated spec and one plan per larger feature |

It runs on small machines (a Raspberry Pi 3 with 1 GB RAM is a real target),
so memory use matters. See section 8.

## 2. Architecture in one page

The backend is a **modular monolith organised in bounded contexts**. Each
context is its own crate and owns its data, its rules and its tables.
`podfetch-web` is the **composition root**: it is the only crate that knows
all the others, wires them together and exposes HTTP.

```
                         src/main.rs  (reads config once, builds, runs)
                                │
                         podfetch-web   (HTTP adapters + wiring)
      ┌──────────┬────────┬─────┴────┬──────────┬──────────┬─────────────┐
   catalog     media   identity   library   listening   gpodder   audiobooks …
      │           │         ▲          ▲          ▲          │          │
      └─────┬─────┴─────────┴──────────┴──────────┴──────────┴──────────┘
            ▼
     podfetch-events  (event bus)      podfetch-kernel (ids only)
            ▼
     common-infrastructure  (config, db, errors, http, logging, retry …)
```

### 2.1 The crates

| Crate | Role |
|---|---|
| `common-infrastructure` | Cross-cutting plumbing: `EnvironmentService` (config), `Database`, `CustomError`, HTTP client, logging, retry, background-thread helpers. Depends on no other workspace crate. |
| `podfetch-kernel` | **Shared kernel, deliberately tiny**: only identifier types (e.g. `UserId`) that contexts use to refer to each other's aggregates. Never put entities or logic here. |
| `podfetch-events` | Database-backed event bus with a transactional outbox, retries and dead-lettering. |
| `podfetch-domain`, `podfetch-persistence` | Shared settings/podcast-settings types and the Diesel schema/migration runner. |
| `podfetch-storage` | Local-disk and S3 file storage, file naming, sanitising. |
| `podfetch-identity` | Users, roles, sessions, invites, login, two-factor, API keys. |
| `podfetch-catalog` | Podcasts, episodes, feeds, chapters, feed-check scheduling. |
| `podfetch-media` | Downloading episodes, audio conversion and tagging, cover images, YouTube, rescans. |
| `podfetch-library` | Favorites, tags, playlists, saved filters, episode triage (inbox / waiting list / archive). |
| `podfetch-listening` | Playback progress (the gPodder action log), listening events, statistics. |
| `podfetch-gpodder` | gPodder API: devices, subscriptions, sync groups. |
| `podfetch-audiobooks` | Audiobookshelf-compatible API and audiobook libraries. |
| `podfetch-notifications` | Notifications and push. |
| `podfetch-transcripts` | Transcripts and transcription jobs. |
| `podfetch-casting`, `podfetch-cast`, `podfetch-agent-protocol` | Chromecast / cast agent. |
| `podfetch-web` | Controllers (axum + utoipa), `AppState`, `Application::build`, background jobs, adapters between contexts, integration tests. The largest crate by far (roughly 40-50 % of the code). |

### 2.2 Dependency rules (hold the line)

Today, in the `Cargo.toml` files:

* A context crate depends on `common-infrastructure`, `podfetch-events`,
  `podfetch-kernel` and, where it needs to know who is calling,
  `podfetch-identity`. Technical crates are added only where needed
  (`podfetch-media` and `podfetch-transcripts` use `podfetch-storage`;
  `podfetch-casting` uses `podfetch-cast` and `podfetch-agent-protocol`, which
  belong to the same cast group). **It does not depend on
  another context crate** (`podfetch-catalog` does not depend on
  `podfetch-media` or the other way round). Do not add such an edge.
* `podfetch-web` is the only crate that depends on many contexts.
* Nothing depends on `podfetch-web`, except the binary.
* **These rules are enforced**: `crates/podfetch-web/src/architecture_tests.rs`
  lists, for every workspace crate, the workspace crates it may depend on, and
  fails `cargo test` on any other edge. A new crate needs an entry there. Do not
  widen the list to make a test pass; changing it is an architecture decision
  that belongs in the PR description and in this section.

When context A needs something from context B, use one of these, in this
order of preference:

1. **An event.** B publishes a fact, A subscribes. Example:
   `podfetch_identity::events::UserDeleted` (`TYPE = "identity.user_deleted"`)
   lets every context remove its per-user data without identity knowing them.
   Events are written in the same transaction as the change that caused them.
2. **A port that A declares and the web crate adapts.** A defines a small trait
   for what it needs (`podfetch_library::handlers::FeedResolver`,
   `podfetch_listening::services::stats::PodcastLookup`). `podfetch-web`
   implements it on top of B's published API (see
   `crates/podfetch-web/src/catalog_ports.rs`). A never imports B.
3. **B's published `api` module**, as with `podfetch_identity::api::Principal`.
   Other contexts see a user only as a `Principal` (id, username, role).
   Credentials and profile data never leave identity through it.

Contexts refer to each other's data by **id only** (`UserId`, a podcast `Uuid`,
an episode guid). They never share entities or tables.

### 2.3 Layers inside a context

Look at `podfetch-listening`, `podfetch-library` or `podfetch-gpodder` as the
model. Not every crate has every part (`podfetch-identity` has no `dto/` or
`handlers.rs`, `podfetch-catalog` is organised around `feed/` and
`subscribe.rs`); follow the neighbours. A context crate is laid out as:

```
domain/        entities, value types and the repository traits (no Diesel, no HTTP)
persistence/   Diesel implementations of the repository traits, table definitions
services/      application services: the use cases, they call repositories
dto/           types that cross the crate boundary (serialisable, utoipa::ToSchema)
handlers.rs    thin functions the web crate's controllers call
api.rs         published interface for other contexts (optional)
events.rs      events this context publishes (optional)
```

* Dependencies point **inwards**: `persistence` and `services` know `domain`;
  `domain` knows nothing about Diesel, axum or the other layers.
* A repository is a trait in `domain/` (`pub trait EpisodeRepository: Send + Sync`)
  and an implementation in `persistence/`. Services receive it as
  `Arc<dyn …Repository>`.
* Business rules live in `domain/` and `services/`, not in controllers and not
  in SQL.
* Some older code has a flatter layout (for example `podfetch-notifications`
  with `domain.rs`, `persistence.rs`, `service.rs`). Follow the layout of the
  crate you are editing; do not reorganise it as a side effect of a fix.

### 2.4 The web crate (`podfetch-web`)

* `controllers/*.rs` are **HTTP adapters**: extract the request, call a
  service or `handlers` function, map the result to JSON. No business rules
  here. Every handler carries a `#[utoipa::path(...)]` and is registered with
  `.routes(routes!(handler))` in that controller's `get_*_router()`.
* `app_state.rs` (`AppState`) holds every service. `application/mod.rs`
  (`Application::build`) is the composition root: it builds the services,
  the router and the background jobs. New services are constructed there and
  handed in.
* `usecases/` holds use cases that span several contexts and therefore cannot
  live in one context crate (`smart_playlist`, `timeline`, `watchtime`).
* `*_tests.rs` files (`identity_tests.rs`, `catalog_tests.rs`, …) are the
  integration tests per context. `test_support.rs` and `test_utils/` build the
  test server and test data (section 9).
* `auth_middleware.rs` authenticates every request and inserts the
  `Extension<Principal>` (id, username, role) and, where the web crate still
  needs the full row, `Extension<User>` that the handlers read. It accepts basic auth, an OIDC bearer
  token, a proxy header and an `X-API-Key`. Never read a username from the
  request body to decide whose data to touch: use the authenticated user.

### 2.5 Where does new code go? (decision table)

| You are adding … | Put it in … |
|---|---|
| A rule about users, roles, sessions, API keys | `podfetch-identity` (`domain/` or `services/`) |
| A rule about podcasts, episodes, feeds | `podfetch-catalog` |
| Downloading, tagging, converting, covers | `podfetch-media` |
| A new REST endpoint | the context's `handlers.rs`/service, then a controller in `podfetch-web/src/controllers/` |
| A table or column | a migration in **each** of `migrations/sqlite`, `migrations/postgres` and `migrations/mysql` (section 5), then the context's `persistence/` |
| Something that must happen "when X happens elsewhere" | an event in the publishing context's `events.rs`, a subscriber in the interested context |
| A query that joins data of two contexts | not a SQL join across contexts: ask through a port or build it in `podfetch-web/src/usecases/` |
| A new setting read from the environment | `common-infrastructure/src/config.rs` (`EnvironmentService`), passed in, never read with `std::env` elsewhere |
| A new bounded context | a new crate `podfetch-<name>`, added to `[workspace] members` and `[workspace.dependencies]`, with its own `api`/`events` if others need it; talk to the existing crates only as in 2.2 |

## 3. Rust rules for this repository

Edition 2024, `rust-version = "1.94.1"`. Let-chains (`if let Some(x) = a && x > 1`)
are used and fine.

**Lints.** `unsafe_code` and `clippy::unwrap_used` are **denied** workspace-wide
(`clippy.toml` allows `unwrap()` in tests). The few existing `unwrap()`s carry
`#[allow(clippy::unwrap_used)] // baseline: …`; do not add such an attribute to
new code, use `?` or `expect("why this cannot fail")`. `cargo deny check`
(`deny.toml`) checks licenses, security advisories, sources and wildcard
versions of the dependencies; run it after you change a dependency. The
workspace also enables `unsafe_op_in_unsafe_fn = "deny"` and a list
of Clippy lints as warnings (`manual_let_else`, `map_unwrap_or`,
`uninlined_format_args`, `redundant_closure_for_method_calls`, `unused_self`, …,
see `[workspace.lints.clippy]` in the root `Cargo.toml`). Treat every warning
as an error: run Clippy with `-D warnings` (section 9) before you push. Write
code that is clean the first time instead of adding `#[allow]`.

**Errors**

* Library and service code returns `Result<T, CustomError>`
  (`common_infrastructure::error`). It has an inner kind
  (`CustomErrorInner::NotFound`, `BadRequest`, `Forbidden`, `Conflict`, …) and a
  severity (`Info`, `Warning`, `Error`, `Critical`, …) that decides how it is logged.
  Create it with `CustomErrorInner::X(...).into()`.
* Handlers return `Result<Json<T>, CustomError>`, or `ErrorType` when the
  client needs a stable machine-readable `errorCode` (the UI translates those
  codes).
* Use `?`. `unwrap()` is denied by Clippy outside tests; `expect()` is not, but
  use it only for a true invariant. A panic while serving a request or in a
  background job is an outage. In tests `unwrap()` is fine. `expect("why this cannot fail")` is acceptable only for
  a true invariant (a constant regex, a static header), with the reason in the
  message. The code base still has some baseline `unwrap()`s on the request path
  (each marked with `#[allow(clippy::unwrap_used)]`); fix the ones you touch.
* A context may have its own `thiserror` error enum for its rules
  (`UserAdminControllerError`) and a function in the controller that maps it to
  `CustomError`/`ApiError`. Do not leak Diesel or reqwest errors through a
  public API.
* Never `println!`/`eprintln!` in library code. Use `tracing` (`info!`,
  `warn!`, `error!`). Never log secrets: passwords, API keys, tokens, the
  `apiKey` query parameter.

**Types and ownership**

* Take the most general borrowed type: `&str` not `&String`, `&Path` not
  `&PathBuf`, `&[T]` not `&Vec<T>`. Return owned values from constructors.
* Prefer newtypes and enums over strings and booleans for domain concepts
  (`UserId`, `Role`, `FileType`). Parse and validate at the boundary
  (controller or `TryFrom`), then pass the typed value inwards.
* Make invalid states hard to build: private fields plus a constructor that
  validates, builders for types with many optional fields.
* Do not clone to silence the borrow checker. If you clone, you should be able
  to say why.
* Derive what you need and no more. Domain types do not derive
  `utoipa::ToSchema` or Diesel traits; DTOs and persistence entities do.
* Traits used as ports are `Send + Sync` and held as `Arc<dyn Trait>`.
  Dependencies come in through the constructor (`Service::new(repo, config)`).
  No global mutable state, no `lazy_static` for configuration.

**Async and blocking**

* The server runs on tokio. Do not block a runtime worker: `reqwest::blocking`, copies of large files, long-running or CPU-heavy work must
  not run directly in an `async fn` that is awaited on the request path. (Short
  Diesel calls in handlers are the existing pattern and are accepted.)
  `common_infrastructure::background::run_isolated` runs such work on its own
  thread with its own runtime; `reqwest::blocking` panics inside an async
  context, so it must go through it.
* Do not hold a `std::sync::Mutex` guard across an `.await`. Handle a
  poisoned lock deliberately: `common_infrastructure::mutex::LockResultExt`
  (`ignore_poison`) or `PoisonError::into_inner`, not `unwrap()`.
* Use `common_infrastructure::retry::do_retry` or a bounded loop for retries.
  Retries need a limit and a back-off, and must not repeat a request that is
  already known to be hopeless (an HTTP 404 is not retried; a 5xx or 429 is).

**Input from outside is hostile.** Feeds, downloaded files and HTTP bodies come
from the internet. Check sizes with `checked_add` / `checked_mul` or
`u64::try_from`, bound allocations before you make them, do not index a slice
with a value you read from a file without checking it, and never build a file
path from untrusted text without going through `podfetch-storage`
(`Sanitizer`, `FilenameBuilder`). File names are limited to 255 **bytes** per
path component on common file systems, not characters.

**Style.** Run `cargo fmt --all`. Small functions with one job. Comments
explain *why* (a constraint, a bug number, a surprising decision), not what the
next line does. Doc-comment public items of a context's published interface.
Keep a diff to what the task needs: do not reformat or rename unrelated code.

## 4. Configuration

All configuration comes from environment variables and is read **once** in
`src/main.rs` into `EnvironmentService`, which is passed down as
`Arc<EnvironmentService>`. To add an option, add a field in
`common-infrastructure/src/config.rs`, document it in `docs/src`, and give it a
default that keeps old installations working. Tests use
`EnvironmentService::for_tests()`.

## 5. Database and migrations

* `common_infrastructure::db::Database` wraps an r2d2 pool of
  `DBType`, a `diesel::MultiConnection` over SQLite, PostgreSQL and MySQL.
* The Cargo features `sqlite`, `postgresql` and `mysql` (all on by default) pick the
  supported databases. **Every change should compile and pass with each of
  `--no-default-features --features sqlite` and the default features.** CI
  only runs `cargo build --release`, so this is on you: run clippy and the
  tests for both sets yourself.
  Write portable SQL and portable Diesel; do not use a feature of one database
  without a counterpart for the others. If you need `#[cfg(feature = …)]`, look
  at how `db.rs` does it first.
* `mysql` needs a client library at link time (`libmariadb-dev`; the release
  workflow links it statically with vcpkg). Check a database change with
  `--no-default-features --features mysql` as well.
  What MySQL can't do, and shared code therefore must not use: `RETURNING`
  (`get_result` on an insert or update does not compile; use
  `common_infrastructure::write_returning!`), `LIMIT` in the subquery of an `IN`, an update of a table that its
  own subquery reads, `$n` placeholders, and an index or unique key on text of
  unknown length.
* **No database pays for what another one can't do.** One shared query is fine
  as long as it is as fast on every database. Otherwise each database gets its
  own branch: `write_returning!` for writes, a `match` on `DBType` for the rest
  (see `search_by_text` in `podcast_episode.rs`).
* A new schema change is a migration with the same directory name in
  `migrations/sqlite/`, `migrations/postgres/` and `migrations/mysql/`
  (`migration_directories.rs` checks it; the older ones are not identical):
  `YYYY-MM-DD-HHMMSS_short_name/{up.sql,down.sql}`. `down.sql` must really
  undo `up.sql`.
* MySQL starts with `2026-12-30-120000_baseline`, which holds the result of
  all migrations before it. There, text that is part of a key is a `VARCHAR`,
  long text is kept unique by a generated hash column, and a schema change
  can't be rolled back, so keep a migration small.
* Tables are declared with `diesel::table!` next to the repository that uses
  them (`podfetch-catalog/src/persistence/…`), and the older shared ones in
  `crates/podfetch-persistence/src/schema.rs`. When you add a column, update
  the declaration that the table already has.
* A write that must be followed by an event goes through the event bus's
  transaction (`bus.transaction(...)`) so both are committed together.
* Repositories return domain types, not Diesel entities.

## 6. HTTP API and the UI contract

* The API lives under `/api/v1`. The OpenAPI document is generated from the
  `#[utoipa::path]` attributes and served at `/api-docs/openapi.json`.
* `ui/schema.d.ts` (and `mobile/schema.d.ts`) are TypeScript types generated
  from it with `pnpm generate:types` in `ui/` while the server runs on port
  8000. After you add or change an endpoint, update `ui/schema.d.ts`. If the
  generator does not run in your environment, add the path and the operation
  by hand in exactly the shape of the neighbouring entries (path entries are
  sorted alphabetically, operations follow the same order). Do not
  regenerate `mobile/schema.d.ts` just to add one endpoint it does not use:
  a full regeneration produces thousands of unrelated changed lines.
* Authorisation is decided in the backend. Hiding a button in the UI is not a
  security measure. Derive "whose data" from the authenticated user, not from
  a path or body field the client controls.
* Keep error responses consistent: `ErrorType::ApiErrorType` with an
  upper-snake `errorCode` when the UI needs to translate the message.

## 7. Frontend (`ui/`)

* Feature folders under `ui/src/features/<feature>/`, shared pieces in
  `ui/src/components`, hooks in `ui/src/hooks`.
* Server state goes through `$api` from `ui/src/lib/http`
  (`$api.useQuery('get', path)`, `$api.useMutation('post', path)`), typed by
  `schema.d.ts`. After a mutation, invalidate the affected query keys
  (`queryClient.invalidateQueries({ queryKey: getKey(path) })`).
* Every user-visible string goes through `t('key')`. Keys live in
  `ui/src/language/json/<lang>.json`; `en.json` is the source. A key added to
  `en.json` must be added to all the other language files (`da`, `de`, `es`,
  `fr`, `pl`, `zh`, with the plural forms each language needs);
  `translations.test.ts` checks it.
* Do not use browser APIs that need a secure context (`crypto.randomUUID`,
  `crypto.subtle`, `navigator.clipboard`) for something the page must do over
  plain http: many installs run on a LAN address without TLS. Let the server do
  it, or use `crypto.getRandomValues`.
  Biome enforces this for `crypto.randomUUID()` with the rule in
  `ui/biome-rules/no-random-uuid.grit`; add a rule file there for the next
  such API instead of relying on review.
* Style comes from Biome (`pnpm lint`, `pnpm format`). Types must pass
  `pnpm tsc:check`.

## 8. Resource limits (small devices)

* **Never read a whole media file into memory.** Episodes can be hundreds of
  MB. Stream downloads to disk, stage next to the destination (so the final
  move is a rename on the same file system), and use APIs that work in chunks.
  Be careful with libraries that look streaming but are not: tagging an MP4
  whose `moov` box is before `mdat` made `mp4ameta` load the whole file, which
  is why a layout step has to move it first (see the MP4 handling in
  `podfetch-media/src/audio/`, if present on your branch).
* Do not leave temporary files behind on any path: success, error and early
  return. Prefer an RAII guard whose `Drop` removes the file.
* `/tmp` can be a RAM disk. Do not stage large files there.
* Respect the configured limits (for example the maximum number of database
  connections) and do not spawn an unbounded number of tasks per feed item.

## 9. Testing

**Add or update a test with every behaviour change, wherever it is possible.**
A bug fix starts with a test that fails for the reason the bug report gives;
see it fail, then fix, then see it pass. A test that has never failed has not
shown that it can.

Rust

* Unit tests sit in the same file, `#[cfg(test)] mod tests`. Test the rule, not
  the implementation: name tests as a sentence of behaviour
  (`a_second_run_changes_nothing`).
* Integration tests use `crate::test_support::tests::handle_test_startup()`
  in `podfetch-web`. It returns a `TestServerWrapper` with an `axum_test`
  `TestServer` and its own migrated database (a temporary SQLite file, or a
  database in a shared Postgres or MySQL container for a build with only that
  feature, which needs Docker; a server that already listens on 55002 or 55003
  (`root` without password; MariaDB works too) is used instead). Call endpoints with `server.test_server.post("/api/v1/…")` and
  assert on status and JSON. Handler-level tests call the handler directly with
  `State(app_state())` and `Extension(user)`.
* Build test data with the builders in `podfetch-web/src/test_utils/test_builder`
  (`UserTestDataBuilder`, `NotificationTestDataBuilder`, …). Add a builder method
  instead of hand-filling large structs.
* Use unique names (`format!("{prefix}-{}", Uuid::new_v4())`) so tests sharing a
  database do not collide.
* Keep tests independent of the network and the clock. Serve fixtures from a
  local listener (see the slow-server helper in the tests of
  `podfetch-media/src/images.rs`); small fixtures live next to the crate that
  uses them (e.g. `podfetch-transcripts/src/fixtures`).
  A test that needs an external program (ffmpeg) must skip itself when it is
  missing, and say so.
* Assert the outcome a user would notice (the file bytes, the status, the
  stored value), plus one assertion for what must **not** have happened
  (no file left behind, the other row untouched, the old key rejected).

Frontend

* Vitest, Testing Library and MSW. Mock endpoints with `apiGet` and
  `http.<verb>(`${API}/…`)` from `ui/test/api.ts`; build data with the fixtures
  in `ui/test/fixtures.ts`; render with `renderWithProviders`.
* Playwright end-to-end tests are in `ui/e2e/tests`.

Commands

```bash
# Backend: format, lint (both feature sets; CI does not run these), test
cargo fmt --all
cargo clippy --workspace --all-targets --no-default-features --features sqlite -- -D warnings
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy --workspace --all-targets --no-default-features --features mysql -- -D warnings  # database changes
cargo test -p <crate> <filter>            # a focused run; the full suite is slow

# Frontend (in ui/)
pnpm test              # vitest
pnpm lint              # biome
pnpm tsc:check         # types
pnpm e2e               # playwright

# Run the app
touch static/index.html                   # the file only has to exist
cargo run --package podfetch --bin podfetch
cd ui && pnpm dev
```

`utoipa-swagger-ui` downloads the Swagger UI at build time. On a machine
without access to that download, point `SWAGGER_UI_DOWNLOAD_URL` at a local
`file:///…/v<version>.zip`.

## 10. Working method

1. Read the issue or request twice. Find the code that is really responsible
   before you change anything; reproduce a bug first (a failing test, a
   `curl`, a log line).
2. Decide which context and layer owns the change (section 2.5). If the change
   needs a new edge between crates, stop and use an event or a port instead.
3. Write the test, see it fail for the right reason, make the smallest change
   that fixes it, see it pass.
4. Build only what was asked. No extra features, no drive-by refactors, no
   renamed files, no new dependencies unless the task needs them. If you see
   another problem, mention it in the PR text and leave it.
5. Before you finish: `cargo fmt --all`, both Clippy runs, the tests of the
   crates you touched, and for UI changes `pnpm lint`, `pnpm tsc:check` and
   `pnpm test`.
6. Say honestly what you did not run or could not verify.

## 11. Git and pull requests

* One concern per pull request, branched from `main`. Short imperative subject
  (`Profile: the server makes the new API key`, or a `feat:`/`fix:` prefix).
  Mention the issue (`Fixes #1234`) in the body.
* The body says what was wrong, what changed, how you checked it, and what is
  not covered or changes for users (a migration, a changed default, a client
  that must update).
* Do not force-push to a branch someone else may use, do not push to `main`
  directly, do not delete other people's branches, and do not post comments
  on issues or pull requests on behalf of the maintainer.
* Never commit secrets, `.env` files, local databases or downloaded media.

## 12. Things that look wrong but are intended

* `podfetch-web` is big. That is the composition root and the adapter layer;
  do not split a context out of it unless that is the task.
* `podfetch-kernel` is nearly empty on purpose.
* Some context crates have a flat layout while others have
  `domain/persistence/services`. Both exist; follow the neighbours.
* `diesel.toml` still names an old schema path. The schema lives in
  `crates/podfetch-persistence/src/schema.rs` and next to the repositories.
* Playback progress and "played" state are stored as gPodder episode actions in
  `podfetch-listening`. Marking an episode as unplayed stores position 0;
  marking it as played stores its duration as the position.
