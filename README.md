# Kanji Family Builder

A personal Japanese kanji study tool for grouping kanji into families by visual similarity, shared radicals, and meaning.

## Pages

- **Kanji** — browse all 2211 JLPT kanji, group them into families by dragging
- **Radicals** — explore kanji by their traditional Kangxi radicals
- **Workspace** — compare kanji in a family side by side, annotate stroke colours
- **Discover** — explore kanji relationships

## How to use

Open `grid.html` in any modern browser to start.

## Features

- Group kanji into colour-coded families
- Inspect popup with meanings, readings, radicals and example words
- Filter by JLPT level (N5–N1)
- Sort and group by radical, stroke count, or family
- Undo/redo (Ctrl+Z / Ctrl+Y)
- Dark/light theme
- All data saved locally in your browser — optionally also backed up to the cloud so it follows you to another computer, see below

## Cloud sync (optional)

By default your families, mindmap boards, and settings are saved only in
this browser, on this device — the same as before. To have that data
follow you when you switch computers, turn on cloud sync once:

1. Open `firebase_config.js` and follow the setup steps written at the
   top of that file (create a free Firebase project, paste in its keys —
   about 10 minutes).
2. Open the app, click the ⚙ Settings icon, and under **Cloud sync**
   create an account (just an email + password — this is your own private
   Firebase project, nobody else can see it).
3. On any other computer, open the app and sign into the same account —
   your data is pulled down automatically.

Nothing changes if you skip this — the app works exactly as before, saved
only to the browser you're using.
