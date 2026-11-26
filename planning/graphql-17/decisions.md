# Decisions: round `graphql-17`

### D1 Verification: API tests per step, one full run at the end
- **What:** each step runs the API gate (plan §5): API types, the `unit` and `integration` Vitest projects on `packages/api`, `packages/core` and the repo checks, `verify:schema`. WP2 adds the admin type checks and `verify:build` (type checks and builds are not tests; runbook §11 requires the build after a dependency change). One full `verify:step` at the end (WP3). No full baseline.
- **Alternatives:** a full baseline and a full gate per dependency step (runbook §14.7).
- **Why:** the owner gave it with the task.
- **Consequence:** the full run has no baseline outside the API; non-API failures are traced at the round's start commit.
- **Who:** owner.
- **Undo:** run `verify:step` after any step.
- **Kind:** round.

### D2 Selected fields go by field name, not alias
- **What:** the helper that replaces `graphql-parse-resolve-info` reports the field names a query selected; aliased fields answer like unaliased ones. KB-21201 is proven in WP0 and closed in WP1.
- **Alternatives:** keep the alias keys (an exemption for a known bug).
- **Who:** owner (plan approval, recommended answer to Q1).
- **Undo:** revert WP1.
- **Kind:** round (a bug fix; no rule changes).

### D3 graphql-js wording of parse and validation errors follows graphql-js
- **What:** if graphql 17 changes the text of a parse or validation error that a test pins, the assertion takes the new text; error codes and HTTP statuses stay. The handover lists old → new text.
- **Alternatives:** map messages back to the graphql 16 text in our error formatting.
- **Who:** owner (plan approval, recommended answer to Q2).
- **Undo:** revert the assertion changes and add the mapping.
- **Applied in WP2:** two variable-error texts changed (`users-auth/auth-api.test.ts`, `users-auth/signup.test.ts`); the admin app reacts to neither. `docs/rules/contract.md` now states that the texts of GraphQL parse, validation and variable errors come from graphql-js and are not part of the contract, while their codes and HTTP statuses are.
- **Kind:** rule.

### D4 A formatting-only diff of the printed schema is accepted
- **What:** if graphql 17 prints `packages/api/graphql/schema.graphql` differently without changing any type, field, argument, default, nullability or directive, WP2 regenerates the file and the C1 snapshot and the handover lists the diff. Any other diff stops the round.
- **Alternatives:** every diff stops the round.
- **Who:** owner (plan approval, recommended answer to Q3).
- **Undo:** revert WP2.
- **Kind:** round.
