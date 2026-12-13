# Uploads and files

**Uploads are REST**
Uploads stay REST routes (`/image`, `/profileImage`, `/suggestionImage`, `/file`, `/import`), built by one shared route factory. GraphQL takes no uploads.

**Who may upload**
`/suggestionImage` is anonymous: it reads only the `image` field and ignores the Authorization header. Every other route needs a login. Role `user` gets 403 on `/profileImage`. The owner always comes from the token, never from the form. `connectWith` may name only the caller's own records and only relation keys. Anything else is refused and nothing is stored. A link holder uploads only to `/image`, and only with a `connectWith` that names the shared record (hero image or gallery of a location, hero image or gallery of an event). An upload without one, or naming another record, is refused with 400 and nothing is stored. The owner of the image is the editor or administrator who created the link, and the upload sends the record to review. The new image is used by the shared record alone, so the link holder may edit it. An upload into a gallery (`connectWith` with `locations` or `events`) that already holds ten images is refused with 400 and the text "A gallery holds at most 10 images."; no image row and no file stay. The count and the link are made together under a lock on the record, so of two uploads into a gallery of nine one is refused. Tour stop galleries have no limit. A refused upload (401/403) is answered before its file is read; the server reads at most the route's size limit of it and then closes the connection.

**Who may claim a suggestion image**
The `/suggestionImage` answer carries a `claimKey` next to the image; the other upload routes answer none. The key is derived on the server from the image's id and `nanoid` with the server's secret and is stored nowhere, so nothing a client can read (an id, the `nanoid`, the image's meta or file names) gives it away. A suggestion takes the image over only when it sends the key together with the id in `heroImage.connect`. The image is claimed once: one conditional update, in the same transaction as the suggestion, turns the image from type "suggestion" into a normal image. A suggestion that sends no key, a wrong key or the key of another image, or names an image that is already claimed, is refused with `BAD_USER_INPUT` on `heroImage`; nothing is stored and the image stays as it was. Of two suggestions that name the same image, one wins. The same key also opens the status poll: `imageStatus(id, claimKey)` answers a visitor for a suggestion image only with its key, and with a wrong or missing key it answers as for an id that does not exist.

**Limits and types**
Images (`/image`, `/profileImage`, `/suggestionImage`): at most 10 MiB, JPEG, PNG or WebP. Documents (`/file`): at most 10 MiB, PDF, DOC or DOCX. Data import (`/import`): at most 50 MiB, CSV in UTF-8. The type is detected from the content, never from the client's name or MIME type. A refused upload leaves no file on disk.

**Limits live in the API config**
Size limits and allowed types are API config values, overridable in the site config, and read per request. Each kind lists only types of its own family. An unknown type stops the API at start-up. A wrong type answers 415. A non-CSV file on `/import` answers 200 with `{ file: null, errors }`.

**Upload rate limits**
Each upload route has a rate limit per client, counted per IPv4 address or per IPv6 /56 network, set in the site config: 10 per minute on `/suggestionImage` and 60 per minute elsewhere. Express runs with `trust proxy = loopback`, because Apache on the same host forwards to the API.

**Export downloads**
Exports are served under `/exports/…` only through a signed link, valid for 25 hours. Export files live 24 hours after their last update. The static folder never serves them.
