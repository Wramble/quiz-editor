# Quiz Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add global quiz settings for the visible title, browser title, Reveal.js theme, and both cover lines, while keeping round settings separate and synchronized.

**Architecture:** Keep `index.html` as the only source of truth. Add explicit editor markers for the cover, browser title, and Reveal theme; expose existing theme CSS files through a local API; share pure HTML transformation helpers between the browser editor and Node tests through an ES module.

**Tech Stack:** Node.js 18+, dependency-free `node:http`, browser ES modules, `node:test`, existing Reveal.js CSS files.

**Spec:** `docs/superpowers/specs/2026-12-09-quiz-settings-design.md`

## Global Constraints

- Do not add a JSON settings file or a second persistent source of truth.
- Preserve arbitrary HTML outside the explicitly owned markers.
- Do not create, edit, rename, delete, or upload CSS theme files.
- Keep `data-editor-*` transient preview metadata separate from persistent quiz settings.
- Changing the question count of an existing round must not create or delete populated slides.
- Source view must continue to allow full-document saves and report unavailable structured regions.

## Review Focus

- Missing or malformed new markers must fail explicitly instead of rewriting guessed HTML. Test in `quiz-settings.test.js`.
- User-provided `&`, `<`, quotes, and Cyrillic in names must remain text, not markup. Test in `quiz-settings.test.js`.
- A theme selection must be limited to CSS files returned by the local project endpoint. Test in `file-store.test.js` and `server.test.js`.
- Renaming a round must update metadata, its visible intro heading, and the round-list item without changing question HTML. Test in `quiz-settings.test.js`.
- A failed settings update must leave the in-memory document unchanged and keep the modal usable. Test in `editor-settings-ui.test.js` or source-level equivalent.

---

### Task 1: Shared quiz-settings transformations and marker migration

**Files:**

- Create: `editor/public/quiz-settings.mjs`
- Create: `editor/test/quiz-settings.test.js`
- Modify: `index.html` around the document title, Reveal theme link, and cover headings

**Interfaces:**

- Produces `readQuizSettings(html)` returning `{ quizTitle, browserTitle, themeHref, cover: { primary, secondary } }`.
- Produces `applyQuizSettings(html, settings)` returning the updated full HTML string.
- Produces `updateRoundSettings(html, roundId, settings)` returning the updated round region without serializing nested slide HTML.
- Produces `syncRoundPresentation(html, roundId, name)` returning HTML with the round metadata, first visible round heading, and round-list item synchronized.
- Throws a named `QuizSettingsError` when an owned marker or required target is missing or malformed.

- [ ] **Step 1: Write failing pure transformation tests**

  Add fixtures with `quiz-editor:browser-title`, `quiz-editor:theme`, `quiz-editor:cover`, and the existing `quiz-editor:title` markers. Assert that:

  ```js
  const settings = readQuizSettings(fixture);
  assert.deepEqual(settings, {
    quizTitle: "Мемология",
    browserTitle: "Сашенькин квиз",
    themeHref: "dist/theme/blood.css",
    cover: { primary: "Сашенькин", secondary: "квиз" },
  });
  ```

  Assert that `applyQuizSettings` escapes `<script>`, updates only owned regions, and preserves an unmarked footer. Assert that `syncRoundPresentation` changes the round name/list/intro heading while preserving a custom question and answer section byte-for-byte.

- [ ] **Step 2: Run the focused test and verify RED**

  Run: `node --test editor/test/quiz-settings.test.js`

  Expected: FAIL because the shared module and markers do not exist yet.

- [ ] **Step 3: Migrate the current document markers**

  Add markers around the existing `<title>`, Reveal theme `<link>`, and the two cover `<h1>` elements. Keep current text, attributes, ordering, and whitespace outside the newly owned regions unchanged.

- [ ] **Step 4: Implement the shared transformations**

  Use exact marker boundaries, HTML-escape text values, preserve existing element attributes while replacing text content, and validate the selected theme as a `dist/theme/*.css` path. Implement round matching by stable marker ID rather than by array position.

- [ ] **Step 5: Run the focused tests and verify GREEN**

  Run: `node --test editor/test/quiz-settings.test.js`

  Expected: PASS.

- [ ] **Step 6: Check the migration diff**

  Run: `git diff --check -- index.html editor/public/quiz-settings.mjs editor/test/quiz-settings.test.js`

  Expected: no whitespace errors.

---

### Task 2: Theme discovery API and browser module delivery

**Files:**

- Modify: `editor/lib/file-store.js`
- Modify: `editor/server.js`
- Modify: `editor/test/file-store.test.js`
- Modify: `editor/test/server.test.js`

**Interfaces:**

- Produces `listThemes(rootDir)` returning sorted project-relative paths such as `dist/theme/black.css`.
- Adds `GET /api/themes` returning `{ files: string[] }`.
- Serves `GET /editor/quiz-settings.mjs` as JavaScript.

- [ ] **Step 1: Write failing filesystem and API tests**

  Assert that nested source directories and non-CSS files are excluded, CSS files are sorted, `/api/themes` returns the list, and `/editor/quiz-settings.mjs` is served with a JavaScript content type.

- [ ] **Step 2: Run focused tests and verify RED**

  Run: `node --test editor/test/file-store.test.js editor/test/server.test.js`

  Expected: FAIL because `listThemes` and the new route do not exist.

- [ ] **Step 3: Implement theme discovery and routes**

  Read only `dist/theme`, include regular `.css` files, return project-relative paths, and reuse the existing guarded file-serving behavior. Do not expose arbitrary filesystem paths through the new endpoint.

- [ ] **Step 4: Run focused tests and verify GREEN**

  Run: `node --test editor/test/file-store.test.js editor/test/server.test.js`

  Expected: PASS.

---

### Task 3: Global settings modal and editor integration

**Files:**

- Modify: `editor/public/index.html`
- Modify: `editor/public/editor.js`
- Modify: `editor/public/editor.css`
- Create: `editor/test/editor-settings-ui.test.js`

**Interfaces:**

- Adds a `Настройки квиза` action in the document header.
- Adds `openQuizSettingsModal()` and a form with fields for quiz title, browser title, Reveal theme, cover primary line, and cover secondary line.
- Loads `/api/themes` together with the existing document and media requests.
- Applies settings to the in-memory `html`, updates the status to unsaved, redraws the editor, and does not write to disk until the existing `Сохранить` action is used.

- [ ] **Step 1: Write failing UI contract tests**

  Assert that the page contains the new action and that the browser script imports the shared module, fetches `/api/themes`, defines the modal, renders all five controls, applies `applyQuizSettings`, and handles a failed update without clearing the current source.

- [ ] **Step 2: Run the focused test and verify RED**

  Run: `node --test editor/test/editor-settings-ui.test.js`

  Expected: FAIL because the new action, modal, and theme load do not exist.

- [ ] **Step 3: Implement the modal and state flow**

  Reuse the existing in-page `dialog`, modal handlers, escaping conventions, status message, and save/export workflow. The modal must not use `prompt()` or `confirm()`. Display a clear error when markers are unavailable and leave the current `html` unchanged.

- [ ] **Step 4: Integrate shared helpers and theme loading**

  Import `readQuizSettings`, `applyQuizSettings`, and `syncRoundPresentation` from `/editor/quiz-settings.mjs`; initialize the form from the current document and populate the theme select from the API response, retaining the current theme if it is not in the returned list.

- [ ] **Step 5: Run focused tests and verify GREEN**

  Run: `node --test editor/test/editor-settings-ui.test.js editor/test/editor-modal.test.js`

  Expected: PASS.

---

### Task 4: Round-name synchronization and documentation

**Files:**

- Modify: `editor/public/editor.js`
- Modify: `editor/README.md`
- Modify: `package.json`
- Modify: `editor/test/editor-round-generation.test.js`
- Modify: `editor/test/quiz-settings.test.js`

**Interfaces:**

- `updateRound()` uses stable round IDs and `syncRoundPresentation` so renaming a round updates all three user-facing locations.
- The existing round settings form retains its current count, seconds, and media-folder behavior.
- `npm run test:editor` includes the new settings tests.

- [ ] **Step 1: Add failing round integration assertions**

  Assert that the editor script invokes `syncRoundPresentation` when saving round settings and that the current generated-round path still contains the configured name, count, seconds, and media folder.

- [ ] **Step 2: Run focused tests and verify RED**

  Run: `node --test editor/test/editor-round-generation.test.js editor/test/quiz-settings.test.js`

  Expected: FAIL until the existing direct string replacement is replaced with the synchronized path.

- [ ] **Step 3: Replace direct round rename behavior**

  Keep round root attributes and existing slide HTML intact, then call the shared round synchronization helper for metadata and presentation text. Do not regenerate populated questions or answers when editing round defaults.

- [ ] **Step 4: Document the new settings levels**

  Explain global quiz settings, round settings, slide settings, marker ownership, and the fact that source view remains the escape hatch for custom markup.

- [ ] **Step 5: Update the editor test command and run focused tests**

  Run: `node --test editor/test/editor-round-generation.test.js editor/test/quiz-settings.test.js`

  Expected: PASS.

---

### Task 5: Full verification and handoff

- [x] **Step 1: Run the complete editor suite**

  Run: `npm run test:editor`

  Expected: all editor tests pass.

- [x] **Step 2: Run syntax and whitespace checks**

  Run: `node --check editor/public/quiz-settings.mjs; node --check editor/server.js; node --check editor/public/editor.js`

  Syntax checks passed. A tracked diff/whitespace check is unavailable because this checkout has no `HEAD` and all files are untracked.

- [x] **Step 3: Verify the current document parses and settings round-trip**

  Run a Node test or small checked command that imports the shared module, reads the current `index.html`, changes all five global fields, and confirms the generated document retains the existing round marker and a representative media path.

- [x] **Step 4: Update the running summary and report the changed files, tests, and any limitation**

