# Plan: request limits for the GraphQL API (next round)

Status: **draft for the owner, not scheduled.** Written 2026-11-23 (owner answer to open point 15 of the `api` round, API-D34). Nothing has been changed yet.

## 1. Why

A single request can still make the database or the server work much harder than any real client does. It needs no login: public list queries take filters too. Today:

| Limit | Today | Where |
|---|---|---|
| Body size of `/graphql` | 100 KiB | `packages/api/src/server.ts › MAX_BODY_BYTES` |
| Batching, GET mutations | refused | GraphQL server (WP17) |
| Page size | at most 500 (`maxPageSize`) | `packages/api/src/config/index.ts`, `dao/model.ts` |
| Nesting of `where` / `orderBy` | at most 16 levels | `packages/api/src/dao/allowlist.ts › MAX_FILTER_DEPTH` |
| Length of `in` / `notIn` lists | **none** (only the body size) | `allowlist.ts › oneOrMany` |
| Length of `AND` / `OR` lists | **none** | `allowlist.ts` (`AND: each`, `OR: each`) |
| Depth and breadth of the selection (fields, aliases, nested lists) | **none** | – (`@pothos/plugin-complexity` deferred in WP21) |

Not new in this round: before the upgrade there was no check at all. Rating: medium, availability only.

## 2. Steps

**L1 – Measure what the real clients send.** For every document of the admin app (`packages/core/src/graphql`) and of the frontend fixture (`packages/api/test/fixtures/frontend/documents.json`): selection depth, complexity (Pothos' default: 1 per field, list fields multiplied by their page size), and the longest `in`/`AND`/`OR` list the screens build (e.g. a term filter with all terms of a taxonomy). Output: a table in the step's design note. The limits are then set at about 2× the largest real value.

**L2 – List caps in the allowlist.** `in` and `notIn` at most N values (proposal 500, ≥ number of terms + margin), `AND`/`OR` at most M entries (proposal 50). A longer list answers BAD_USER_INPUT "Invalid where input", like any other refused filter. Caps live next to `MAX_FILTER_DEPTH` and can be set in the site config (`limits` key) if L1 shows a site needs more.

**L3 – Selection limits with `@pothos/plugin-complexity`.** `defaultComplexity` 1, list fields multiplied by `pageSize` (capped at `maxPageSize`), limits `depth`, `breadth` and `complexity` from L1. A request over a limit is refused before execution with a GraphQL validation error (code to be decided: `BAD_USER_INPUT` or `GRAPHQL_VALIDATION_FAILED`; the admin app shows it like any failed request). Aliases count as fields.

**L4 – Tests.** Red-first integration tests: a public `events` query with an `in` list of N+1 ids, an `OR` of M+1 entries, a selection one level too deep and one too wide are refused; every admin and frontend document is accepted (contract test over the fixture and the core documents, as C7).

**L5 – Docs.** `apps/api/README.md` (limits, site config key), root `README.md` if a key is added.

## 3. Out of scope

- Per-IP request rates for all of `/graphql` (only the auth operations and uploads are rate-limited today). If wanted, a separate step; it depends on `trust proxy` (done: `loopback`).
- Database statement timeouts (`statement_timeout` on the pool) – a cheap extra safety net, owner to decide.

## 4. Open for the owner

1. Caps of L2 as proposed, or from L1 only?
2. Error code for a refused selection (L3).
3. Statement timeout (§3) yes/no.

Related bugs of the same area to schedule with it: KB-12902 and KB-12903 (internal error texts reach the client).
