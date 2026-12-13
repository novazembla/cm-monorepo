# Permissions and roles

**One policy source**
Roles nest: administrator ⊃ editor ⊃ contributor ⊃ user. A single CASL policy in `@culturemap/core` is generated from the role matrix. The API and the admin app both use it. Its conditions use only equality and `in`. Every update checks the stored record and the merged result, not the input keys.

**Contributors and status**
A contributor may set only DRAFT, FORREVIEW or TRASHED, and never PUBLISHED. When a contributor saves an own PUBLISHED record, it goes back to review (FORREVIEW). Re-sending an unchanged restricted status (REJECTED, SUGGESTION, IMPORTED) keeps it. Any other restricted status is refused with FORBIDDEN, never silently corrected. This applies to events, locations, tours and pages.

**Ownership**
On create, the owner is the caller. A non-editor cannot change the owner or set `isImported: true`. The only accepted owner input is `{ connect: { id } }`. In the admin app, the owner select is disabled for every non-editor on every module.

Events, locations, tours and pages have an `owner` field with the owner's id, first name and last name, and no other user data. Callers who may update every record of the model (editors and administrators) read it on every record. A contributor reads it on their own records and gets `null` on other people's records, also where a public read shows them (nested lists, tour stops). Anonymous callers and role `user` always get `null`. The rule holds on every path that answers the type: lists, single reads, nested relations and mutation answers. The owner is loaded only when the query selects it.

**Visibility**
A caller without read rights on a model sees only published records. A contributor sees their own records. A tour stop is visible only when its tour is, and an anonymous caller does not see a stop whose location is unpublished. The stops a public reader sees are numbered 1..n in the order of their numbers, in the `tour` and `tours` queries (the stops and the stop count), the homepage highlights and the sitemap stop URLs alike. The stored numbers of a tour's stops are 1..n without gaps after every create, delete and reorder; a new stop goes last. A role-`user` token reads like an anonymous caller.

**Input shape and links**
Relation and JSON inputs are checked against a strict shape: unknown keys are refused, never stripped. Every linked record is checked against the policy. A contributor may link published records of others, such as locations and terms. A contributor cannot touch another user's image or tour stops. A public suggestion cannot change an existing image.

**Imports and exports**
Imports are for editors and above. An editor may update or delete another editor's import. Exports are open to contributors, limited to their own records. Permissions use the stored `type` of an import or export, never the type the client sends.

**Users**
`adminUsers` gives a contributor only their own row and refuses role `user`. An administrator cannot ban or demote themselves.

**Image list**
The `images` query serves each reader what the reader may see. A visitor (no login, or the role `user`) gets only images that a published location, event, tour, tour stop (of a published tour at a published location) or page uses as its hero image or in its gallery, and never one in status ERROR, TRASHED or DELETED; images that are still on their way (UPLOADED, PROCESSING, FAILEDRETRY) are listed, because the site's status poll needs them. Unused images, images of drafts and profile images are not listed, and a client filter only narrows what is served, it never widens it. Contributors, editors and administrators read every image. The share session of an edit link may not run the query.

**Image status**
`imageStatus(id, claimKey)` answers a visitor (no login, or the role `user`) for an image that a published record uses, in any status (a processing one turns ready), and for a suggestion image (type "suggestion", not yet taken over by a suggestion) only when the call carries that image's claim key, the one `/suggestionImage` answered. Any other image, a wrong key, a missing key and an id that does not exist all get the same answer, "Not found", so a caller cannot probe ids. Contributors, editors and administrators ask for every image without a key; the edit-link session asks for the images of its shared record and for published uses.

**Edit links**
Editors and administrators can hand out an edit link for one location or event. The link holder has the role `share`, which no account can have. A link holder reads and updates that one record in any status except trashed or deleted, and reads published content like a visitor: the public filters and the public view, the owner is `null`, and `meta` is filtered as for the public. They change the fields a contributor changes on their own record. They never change the owner or `isImported`, and never create or delete a record. Every save stores the record as FORREVIEW, whatever status was sent. An upload to the record and an image removal also send it to review. A link holder may remove the images that are attached to the record, whoever uploaded them, and only while they are attached. They may change an attached image (texts, crop, order) only while no other record, tour stop, page, tour or profile uses it; an image that is also used elsewhere can only be detached from the shared record, never edited, and an edit of it answers `FORBIDDEN`. A link holder can run only the operations the share mode needs; any other operation is refused with `FORBIDDEN` before it runs.
