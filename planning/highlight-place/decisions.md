# Decisions: round `highlight-place`

- **D1 (rule):** An event entry of the homepage highlights carries the event's `hasOwnPlace`, `lat` and `lng`, next to its `location`. Requested by the website (round `highlights`), approved by the owner on 2026-11-30.
- **D2 (rule):** While `hasOwnPlace` is true, `lat` and `lng` are the event's stored point. While it is false, they are the point of the entry's `location` (the same first published location the entry already shows), and null when the entry has no location. Owner, Q3, 2026-11-30.
- **D3 (round):** Run as its own small round before `admin-lists` (owner, Q1).
- **D4 (round):** The dev seed's `Location: two paragraph description` gets a point; admin and API validation of location coordinates stay as they are (owner, Q2).
- **D5 (round):** `Event: homepage highlight` in the dev seed gets an own place, so the homepage shows the case (partner request, optional part).
