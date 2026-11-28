# Visual review tools

Two scripts for the owner's review of screenshots: differences of `npm run test:e2e:visual` (Playwright `toHaveScreenshot` failures) and new baselines; no baseline is changed by them. Taken over from the website repo (`scripts/visual-review/`), whose copy is the lead. The script is the same in both repos (it finds `e2e/tests/__screenshots__/` here, `test/browser/__screenshots__/` there); a change on one side is copied to the other (this repo formats it with Biome).

## 1. Build the review page

```sh
node scripts/visual-review/build-page.mjs                                 # the usual call: newest run → work/review/index.html
node scripts/visual-review/build-page.mjs work/review/index.html          # the same, page named
node scripts/visual-review/build-page.mjs --from <dir> work/review/index.html
node scripts/visual-review/build-page.mjs <dir> [out.html]
```

- With only a page name, the script takes the newest `test-results/<run>/` that holds screenshot differences (after `npm run test:e2e:visual`), copies its `<shot>-expected.png`, `-actual.png` and `-diff.png` into `shots/` next to the page and writes the page. The copy keeps the review working after the run's output is cleaned.
- `--from <dir>` does the same with a folder you name.
- `<dir> [out.html]` uses the PNGs where they are (no copy); the default page is `<dir>/index.html`.
- Open the page with `file://`; generated pages belong in `work/` (not committed). `--help` prints the usage.

What the page offers per shot:

- views: side by side (expected, actual, diff), one image at a time, flip (expected ↔ actual toggling in place), overlay slider;
- zoom from "fit width" to 800 %, the same for every pane, with synchronised scrolling; a click on an image opens it at full size in a new tab;
- approve / reject, and a comment: text plus screenshots pasted (Cmd+V), dropped or chosen; thumbnails open large on click, and the large view steps through the shot's comment images with ‹ / › or `←`/`→` (looping);
- everything is saved in the browser (IndexedDB, per page path) while typing, so a reload or a later session keeps it;
- ‹ / › buttons next to the shot list, and keyboard: `j`/`k` or `→`/`←` next/previous (looping), `+`/`-`/`0` zoom, `1`/`2`/`3` expected/actual/diff, `f` flip, `a` approve, `r` reject (both move on to the next shot; go back with `←` to comment on a rejected one), `c` comment panel, `Esc` closes a large image (while it is open, `←`/`→` move between the comment images instead of the shots).

"Download review" saves one JSON file with every verdict, comment and pasted image.

## 2. Turn a downloaded review into Markdown

```sh
node scripts/visual-review/extract.mjs <visual-review-*.json> <out dir>
```

Writes `<out dir>/review.md` (rejected first, then undecided, then approved; comments as quotes) and the pasted images as `<shot>-comment-<n>.png` next to it. The orchestrator works from this file: approved shots get their baselines updated (`playwright test … -u` only for those specs), rejected ones become bug records or fixes.

## 3. New baselines

```sh
npm run visual:review:new                                   # -> work/review-new/index.html
npm run visual:review:new -- work/<round>/review-wpN/index.html
```

A new baseline has no expected image. `--new` takes the untracked PNGs under `e2e/tests/__screenshots__/` (`git ls-files --others`), copies each as `<spec>__<name>-actual.png` (the spec, e.g. `events`, taken from the `<spec>.visual.spec.ts` folder, in the name, because the page keeps verdicts per shot name) and builds the page. It shows one image per shot; flip and overlay need two and stay empty.

## npm scripts

`npm run visual:review` (differences, section 1; with no differences it shows the new baselines instead), `npm run visual:review:new` (new baselines, section 3), `npm run visual:review:extract -- <json> <out dir>` (section 2).
