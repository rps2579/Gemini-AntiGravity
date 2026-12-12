# Workspace Instructions (`Gemini AntiGravity`)

## Workflow & Subagents
- Use subagents whenever practical to keep the main conversation context uncluttered.
- Choose subagent models based on task complexity (`flash` / `flash_lite` for file inspection and quick lookups; `inherit` / `pro` for multi-file edits, UI builds, and deep reasoning).

## Writing & Content Style
- Use **simple Indian English** across trip planners and docs.
- Keep content **bulleted and crisp** — **max 2 lines per bullet point** unless absolutely necessary.
- Use clean, share-friendly labels in headers and summaries (e.g., `4 Adults + 1 Kid` instead of personal names/ages).

## UI & Mobile Verification
- Treat **mobile responsiveness** as first-class: keep sticky headers compact (avoid covering content or taking excessive vertical height on mobile) and ensure horizontal tab bars scroll cleanly without awkward clipping.
- Before presenting UI/HTML changes, test both **mobile** (e.g. `375x812`) and **desktop** (`1280x800`) views using **Chrome DevTools MCP**, inspect screenshots/DOM layout, and iterate on any visual issues first.
- Always clear `emulate` viewport overrides (or close temporary test tabs) after Chrome DevTools verification so the browser window returns to normal full-width sizing.

## Git & GitHub Pages
- `main` is published on GitHub Pages (`https://rps2579.github.io/Gemini-AntiGravity/...`).
- Explore major structural or design changes on a separate branch (`explore/...`) and preview locally before merging to `main`.
