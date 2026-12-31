# Listening — data files

Content for the Listening section. Nothing here is UI: these are data files, one per clip, plus a
manifest and a library list. Written to match the style of `data/days/*.json`.

```
data/clips/index.json           manifest: the six clips, in order (read this for the menu)
data/clips/<id>-<slug>.json     one clip: transcript, questions, expressions
data/library.json               ten podcasts and series to listen to outside the app
audio/clips/<id>-<slug>.mp3     the five VOA clips (bundle-safe only)
```

## Two kinds of clip

`delivery` says what the app is allowed to do with the audio.

| `delivery` | Meaning | What the UI does |
| --- | --- | --- |
| `bundle` | Public domain (VOA Learning English). The MP3 is in `audio/clips/` and may ship inside the app. | Play `audioLocal` with the existing audio player. Works offline. |
| `embed` | CC BY-NC-ND (TED). The audio may **not** be downloaded or repackaged. | Show `embedUrl` in an iframe. Show the transcript and expressions even offline, with a line saying the audio needs a connection. |

Each clip file also carries `licence`, `licenceType`, `licenceNote`, `credit` and `sourceUrl`. Show
the credit and the source link next to the player. Do not strip them.

## Clip file shape

```json
{
  "id": "c1",
  "order": 1,
  "title": "...",
  "series": "Words and Their Stories",
  "source": "VOA Learning English (Voice of America)",
  "sourceUrl": "https://...",          // the page the transcript and audio come from
  "published": "2025-01-25",
  "licence": "Public domain",
  "licenceType": "public-domain",      // public-domain | cc-by-nc-nd
  "licenceNote": "...",                // full plain-language explanation
  "credit": "...",                     // the attribution line to display
  "delivery": "bundle",                // bundle | embed
  "deliveryNote": "...",
  "audioUrl": "https://...",           // official audio (bundle clips)
  "audioLocal": "audio/clips/...mp3",  // what the player uses (bundle clips)
  "embedUrl": "https://embed.ted.com/...",  // embed clips only
  "durationSec": 209,
  "duration": "3:29",
  "level": "B1",
  "accent": "...",
  "hasTimecodes": false,
  "timecodeNote": "...",
  "whyWorthIt": "...",                 // Arabic, one line
  "transcript": [ { "i": 1, "spk": null, "text": "..." } ],
  "questions": [ { "id": "c1q1", "q": "...", "options": ["..."], "answer": "...", "where": "...", "why": "..." } ],
  "expressions": [ { "id": "c1x1", "phrase": "...", "asSpoken": "...", "ar": "...", "meaningEn": "...", "example": "...", "when": "...", "where": "Line 7", "timecode": null } ]
}
```

Notes that matter when rendering:

- **`transcript`** is one sentence per line (paragraph per line for the TED clip), each with a stable
  `i`. `spk` is `"A"` / `"B"` / `"Tanya"` / `"Boss"` on dialogue lines and `null` elsewhere, so
  dialogue can be styled differently. Line numbers are the anchor for the whole file.
- **`expressions[].where`** is `"Line 7"` (or `"Lines 8 to 12"`). Use it to scroll to and highlight the
  line in the transcript when an expression is tapped. This is the locator for every clip.
- **`expressions[].timecode`** is `"0:00"` only where the publisher gives timecodes (the TED clip).
  For the VOA clips it is `null` and `hasTimecodes` is `false`: VOA publishes no timecodes, so do not
  invent a seek position — use `where` instead. `timecodeNote` says this in plain words.
- **`questions[].answer`** is always the exact text of one of the `options`, so a quiz can compare
  strings. `where` says where in the clip the answer is, `why` is the Arabic explanation.
- **`expressions[]`** is the heart of the feature: 8 to 10 per clip, `asSpoken` is the phrase exactly
  as it appears in the transcript, `ar` is the Egyptian Arabic meaning, `example` is a sentence from
  his own world (rig, crew, reports), `when` is when people use it.

## Wiring it up

1. Read `data/clips/index.json` for the list.
2. Load `data/clips/<file>` per clip.
3. Add `data/clips/*.json`, `data/library.json` and `audio/clips/*.mp3` to the service worker precache:
   run `python3 scripts/build.py`, which walks the tree and picks up `.json` and `.mp3` automatically.
4. If the nav should show a Listening entry, add one line to `data/index.json` (for example
   `"listening": { "manifest": "data/clips/index.json" }`) — nothing else in the app needs to change.

The `data/days/*.json` files are untouched by this work.
