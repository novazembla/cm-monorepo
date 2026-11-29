# Decisions: round `suggestion-claim`

### D1 A suggestion image is proven by a claim key derived on the server
- **What:** `/suggestionImage` returns `claimKey`, an HMAC-SHA256 keyed with the API's JWT secret over a fixed label, the image id and its `nanoid`. Nothing stores it; no query, meta or file name shows it. The API recomputes and compares it in constant time.
- **Alternatives:** a random key stored hashed in a new `Image` column (migration); hiding meta and `nanoid` of pending suggestion images (breaks the website's upload preview).
- **Who:** owner, 2026-11-29 (Q1 a)
- **Kind:** rule (`docs/rules/uploads.md`)
- **Undo:** revert the step; rotating the JWT secret invalidates pending keys only.

### D2 The key travels inside `heroImage.connect`
- **What:** `eventSuggestion` and the location `suggestion` take `heroImage: { connect: { id, claimKey }, update }`; `claimKey` is required with an id. No GraphQL schema change.
- **Alternatives:** a separate mutation argument (schema change).
- **Who:** owner, 2026-11-29 (Q2 a)
- **Kind:** rule (`docs/rules/contract.md` in both repos)
- **Undo:** revert the step in both repos.

### D3 Required at once; API and website deploy together
- **What:** a suggestion naming an image without the right key is refused (`BAD_USER_INPUT` on `heroImage`, nothing stored, the image unchanged). A form whose image was uploaded before the deploy and sent after it fails once.
- **Alternatives:** optional key first, required in a later round.
- **Who:** owner, 2026-11-29 (Q3 a)
- **Kind:** rule
- **Undo:** revert the step in both repos.

### D4 Branch and gate
- **What:** both repos work on `feat/secure-uploadd` (monorepo branched from `staging` after `fix/flakes` was merged; website from `staging`). No baseline run; one final gate (monorepo `verify:step`, then the website's `verify:step`).
- **Who:** owner, 2026-11-29 (Q4)
- **Kind:** round
- **Undo:** —

### D5 Defaults by analogy
- **What:** the block at the top of the question file, approved with the answers: the claim is one conditional update in the same transaction as the insert, the e-mail after the commit, geocoding before; `/image` and `/profileImage` unchanged; no new expiry (24-hour housekeeping); rules updated in the same commits; the listed test changes.
- **Who:** owner, 2026-11-29
- **Kind:** rule (the refusal and the claim), round (the rest)
- **Undo:** revert the step.
