# Kneeboard

An installable, offline checklist app (PWA) for Microsoft Flight Simulator 2024 aircraft. Built for an Android phone used as a kneeboard beside the sim.

- Interactive flows and Boeing-style challenge/response checklists, cold and dark to secure
- "Check next" button for one-handed use, with progress saved per aircraft
- Reference tables (limits, speeds, weights) and sim-specific tips
- Dark, Night (red only) and Day displays, three text sizes, keep-screen-on
- Works offline after the first load
- WCAG 2.2 AA: checked with axe-core on every screen in all three themes

## Install on Android

1. Open the GitHub Pages address in Chrome.
2. Tap the menu (three dots), then **Add to home screen**, then **Install**.

## Adding an aircraft

Each aircraft is one JSON "pack". Two ways to add one:

- **In the app:** Aircraft (tap the aircraft name) > Add an aircraft > choose the .json file or paste it. Stored on that phone only.
- **Built in:** put the file in `aircraft/`, list it in `aircraft/index.json`, add it to `ASSETS` in `sw.js`, and bump the app version in `version.js`.

### Pack format

See `aircraft/TEMPLATE.json`. Items inside a phase:

| Key | Meaning |
|---|---|
| `{"h": "Title"}` | Section heading. Add `"checklist": true` for a formal checklist block |
| `{"c": "Challenge", "r": "Response"}` | A checkable item. Optional `"n"` (note) and `"sim"` (sim behaviour) |
| `{"warn": "Text"}` | Caution box |
| `{"n": "Text"}` / `{"sim": "Text"}` | Standalone note |

`reference` is a list of `{ "title", "note", "rows": [[label, value], ...] }`. `notes` is a list of `{ "title", "items": [...] }`.

## Versions

- **App:** `version.js` is the single source. To release: bump `version` (semver), set `date`, add a line to `changes`, commit, then tag `vX.Y.Z`. The service worker reads it, so phones refresh their offline cache, and the deploy stamps the commit id as `build`.
- **Aircraft packs:** each pack has its own `version` and `updated`. Bump the pack version when its content changes.
- Settings > About shows the app version, release date, build and current pack version, plus a "What's new" changelog and a "Check for updates" button. When a new version installs in the background, the app offers a Reload.

## Credits

Fonts: B612 and B612 Mono by Airbus / Intactile Design, SIL Open Font License 1.1. Designed for cockpit display legibility.

For flight simulation use only.
