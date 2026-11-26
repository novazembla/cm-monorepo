# Permissions and roles

**One policy source**
Roles nest: administrator ⊃ editor ⊃ contributor ⊃ user. A single CASL policy in `@culturemap/core` is generated from the role matrix. The API and the admin app both use it. Its conditions use only equality and `in`. Every update checks the stored record and the merged result, not the input keys.

**Contributors and status**
A contributor may set only DRAFT, FORREVIEW or TRASHED, and never PUBLISHED. When a contributor saves an own PUBLISHED record, it goes back to review (FORREVIEW). Re-sending an unchanged restricted status (REJECTED, SUGGESTION, IMPORTED) keeps it. Any other restricted status is refused with FORBIDDEN, never silently corrected. This applies to events, locations, tours and pages.

**Ownership**
On create, the owner is the caller. A non-editor cannot change the owner or set `isImported: true`. The only accepted owner input is `{ connect: { id } }`. In the admin app, the owner select is disabled for every non-editor on every module.

**Visibility**
A caller without read rights on a model sees only published records. A contributor sees their own records. A tour stop is visible only when its tour is, and an anonymous caller does not see a stop whose location is unpublished. The stops a public reader sees are numbered 1..n in the order of their numbers, in the `tour` and `tours` queries (the stops and the stop count), the homepage highlights and the sitemap stop URLs alike. The stored numbers of a tour's stops are 1..n without gaps after every create, delete and reorder; a new stop goes last. A role-`user` token reads like an anonymous caller.

**Input shape and links**
Relation and JSON inputs are checked against a strict shape: unknown keys are refused, never stripped. Every linked record is checked against the policy. A contributor may link published records of others, such as locations and terms. A contributor cannot touch another user's image or tour stops. A public suggestion cannot change an existing image.

**Imports and exports**
Imports are for editors and above. An editor may update or delete another editor's import. Exports are open to contributors, limited to their own records. Permissions use the stored `type` of an import or export, never the type the client sends.

**Users**
`adminUsers` gives a contributor only their own row and refuses role `user`. An administrator cannot ban or demote themselves.
