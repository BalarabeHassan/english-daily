# English Daily

A small, personal English-learning site for Hassan: one week of days, each day with three
expressions (Arabic meaning + example), a normal and a slow audio record for shadowing, and
three new words. Each day brings back items from earlier in the week. Every week ends with an
assessment and a printable certificate. Works offline on the rig as a PWA.

Live: https://balarabehassan.github.io/english-daily/

## How it is put together

No build framework, no backend. Plain HTML/CSS/JS with hash routing, so it deploys straight to
GitHub Pages and works from a file server.

```
index.html          app shell
css/app.css         dark navy theme (#070b12 / #2b86f0 / Inter)
js/app.js           router, day view, shadowing, assessment, certificate, PDF export
data/index.json     year → month → week → day index (nav reads this)
data/days/*.json    one file per day: expressions, vocab, review items
audio/<day-id>/     <item>-n.mp3 (normal), <item>-s.mp3 (slow), <day-id>-vocab.mp3
vendor/             html2canvas + jsPDF (PDF export, served locally so it works offline)
fonts/              Inter variable woff2
sw.js               service worker (cache-first assets, network-first shell)
scripts/build.py    writes precache.json and stamps sw.js with a version hash
```

## Adding a day

1. Add `data/days/<day-id>.json` (copy an existing day and edit).
2. Add the day to the week's `days` list in `data/index.json`.
3. Drop the audio in `audio/<day-id>/` with the same file names as the JSON points to.
4. `python3 scripts/build.py` then commit and push.

## Adding a month or a year

`data/index.json` is a tree: `years[] → months[] → weeks[] → days[]`. Adding an entry is enough
for the nav dropdowns, the month page and the PDF export to pick it up; nothing in the UI is
hard-coded to one week.

## Shadowing

The browser records with `MediaRecorder`, plays the recording back next to the original, and
uses the Web Speech API to write down what it heard. It compares that with the target and marks
the words it matched. Corrections happen with us in chat; there is no backend and nothing is
uploaded anywhere.

## Notes

- Audio is generated with the same two voices he knows (Nadia / Mohamed). If a clip is missing
  the player falls back to the device's speech synthesis, so the page never breaks.
- The PDF export renders the pages in the browser (html2canvas → jsPDF), so it works offline too.
