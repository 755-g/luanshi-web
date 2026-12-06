# Repository Guidelines

## Project Structure & Module Organization

- `index.html` opens `skirmish.html`, which hosts the 2v2 battle, four-faction battle, and training modes.
- `skirmish-rules.js` implements combat, AI, and match state. `skirmish-scene.js` handles rendering, input, and audio.
- `style.css` styles the game. Local WAV effects live in `audio/`. Record sources, licenses, and edits for any added or replaced effects in `audio/LICENSES.md`.
- `skirmish.test.cjs` checks the game rules. `README.md` documents modes and controls.

## Build, Test, and Development Commands

- Open `index.html` or `skirmish.html` directly in desktop Edge or Chrome. The game runs offline without a server, dependency install, or build step.
- For the optional LAN mode, run `npm ci` and `npm run lan`. Run `npm run test:lan` to check the room server and shared rules.
- Run `node --test skirmish.test.cjs` from the root to check the game rules.
- Open `skirmish.html?training=dummy` or `skirmish.html?training=duel` to check a training mode directly.

## Coding Style & Naming Conventions

Follow nearby code. Use two-space indentation, single quotes, and statement terminators in JavaScript. Use `camelCase` for functions and variables, `UPPER_SNAKE_CASE` for fixed settings, and lowercase hyphenated names for multiword files and CSS classes. Keep game rules independent of browser APIs and usable through the existing browser and CommonJS exports. Keep script and asset paths relative so both pages work from disk. The project has no configured linter or formatter.

## Testing Guidelines

Use Node’s built-in `node:test` and `node:assert/strict` in root-level `*.test.cjs` files. Give each test a descriptive behavior name. Use fixed timesteps and explicit seeds where applicable. Add regression cases for changed rule behavior. For input, visual, or audio changes, play the affected mode in a desktop browser and check the relevant controls and feedback.

## Commit & Pull Request Guidelines

Use a short, imperative commit subject such as `Fix skirmish replay reset`. In the PR, identify the affected mode, summarize the player-visible change, and list the checks run and any failures. Link an issue when available and include a screenshot or short clip for visual changes.
