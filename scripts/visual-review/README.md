# Visual review tools

Two scripts for the owner's review of screenshot differences (Playwright `toHaveScreenshot` failures). They are used in the upgrade rounds (API round WP31, and the frontend round later); no baseline is changed by them.

## 1. Build the review page

```sh
node scripts/visual-review/build-page.mjs <dir> [out.html]
```

- `<dir>` is searched recursively for `<shot>-expected.png`, `<shot>-actual.png` and `<shot>-diff.png` (the files Playwright writes for a failing screenshot, e.g. under `test-results/<run>/playwright-artifacts/`, or a copy of them). Copy them into a folder under `work/` first if the run's output may be cleaned.
- The page links the PNGs relatively, so keep it in the same folder tree and open it with `file://`. Default output: `<dir>/index.html`. Generated pages belong in `work/` (not committed).

What the page offers per shot:

- views: side by side (expected, actual, diff), one image at a time, flip (expected ↔ actual toggling in place), overlay slider;
- zoom from "fit width" to 800 %, the same for every pane, with synchronised scrolling; a click on an image opens it at full size in a new tab;
- approve / reject, and a comment: text plus screenshots pasted (Cmd+V), dropped or chosen; thumbnails open large on click;
- everything is saved in the browser (IndexedDB, per page path) while typing, so a reload or a later session keeps it;
- keyboard: `j`/`k` next/previous, `+`/`-`/`0` zoom, `1`/`2`/`3` expected/actual/diff, `f` flip, `a` approve, `r` reject (opens the comment), `c` comment panel, `Esc` closes a large image.

"Download review" saves one JSON file with every verdict, comment and pasted image.

## 2. Turn a downloaded review into Markdown

```sh
node scripts/visual-review/extract.mjs <visual-review-*.json> <out dir>
```

Writes `<out dir>/review.md` (rejected first, then undecided, then approved; comments as quotes) and the pasted images as `<shot>-comment-<n>.png` next to it. The orchestrator works from this file: approved shots get their baselines updated (`playwright test … -u` only for those specs), rejected ones become bug records or fixes.
