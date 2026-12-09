# Static Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the quiz editor work as a static `editor.html` beside `index.html` on GitHub Pages, with browser uploads and ZIP export containing `index.html` plus only referenced `media/` files.

**Architecture:** Keep the existing browser-side editing logic and add a data-source boundary with `static` and `server` backends. A build command generates the root entrypoint, runtime editor assets, and sorted media/theme manifests; static mode reads those files and keeps edits/uploads in memory. A browser ZIP exporter resolves only local `media/` references from either the repository or uploaded files.

**Tech Stack:** Node.js >=18, CommonJS build/test utilities, browser ES modules, Rollup for the static editor bundle, and `fflate` bundled locally for ZIP creation; no runtime CDN or network dependency.

**Spec:** `docs/superpowers/specs/2026-12-09-static-editor-design.md`

## Global Constraints

- The static entry point is `editor.html` next to `index.html`; editor runtime files remain under `editor/`.
- The static editor does not publish, commit, call the GitHub API, or write back to the repository.
- The local `npm run editor` mode keeps filesystem-backed Save, backups, uploads, and live reload.
- `npm run build:editor` writes checked-in `editor.html` and generated manifest/runtime files directly into the repository.
- Export includes only local references under `media/`; Reveal assets and project files outside `media/` are not copied.
- External URLs and `data:` URLs remain unchanged; missing local `media/...` files are export errors.
- New uploads use `media/<current-round-folder>/<filename>` and require confirmation before replacing an existing path.
- Relative URLs must work when the repository is hosted below a GitHub Pages project path.
- The ZIP implementation must be bundled locally and must not load a CDN at runtime.

## Review Focus

- Project-subpath URLs: the root `editor.html`, generated bundle, manifests, `index.html`, and media must resolve without leading-slash assumptions. Test in the static build task and static smoke task.
- Media reference variants: `src`, `poster`, `<source>`, and Reveal background attributes with query strings/fragments must normalize to the correct `media/...` entry. Test in the ZIP task.
- External and data media: URLs outside `media/` must remain in HTML and must not become missing-file errors. Test in the ZIP task.
- Uploaded files and collisions: new files must preview through browser object URLs, appear in the media list, preserve Unicode/subfolder paths, and require confirmation before replacement. Test in the data-source/UI task.
- Local-server compatibility: server Save, backups, uploads, API loading, and live reload must continue working while the static backend uses no API. Test in the server/static integration task.

### Task 1: Build the static artifact and manifests

**Files:**
- Create: `editor/lib/editor-build.js`
- Create: `editor/build-editor.js`
- Create: `editor/test/editor-build.test.js`
- Modify: `editor/public/index.html`
- Modify: `package.json`
- Generate: `editor.html`, `editor/editor.js`, `editor/editor.css`, `editor/quiz-settings.mjs`, `editor/media-manifest.json`, `editor/theme-manifest.json`

**Interfaces:**
- Produces `async buildEditorArtifacts(rootDir: string): Promise<{ editorHtmlPath: string, mediaManifestPath: string, themeManifestPath: string }>`.
- Reads the existing editor source from `editor/public/` and writes the static runtime layout under the project root.
- Writes sorted project-relative media and theme arrays as JSON manifests.

- [ ] **Step 1: Write failing build tests**

  Add a temporary project fixture with `index.html`, `media/` files, theme CSS files, and the editor template. Assert that the build writes root `editor.html`, rewrites editor asset URLs to relative project paths, writes sorted manifests, and does not modify the quiz `index.html`.

- [ ] **Step 2: Run the focused build tests to verify RED**

  Run: `node --test editor/test/editor-build.test.js`

  Expected: FAIL because the build entrypoint and `buildEditorArtifacts` do not yet exist.

- [ ] **Step 3: Implement `buildEditorArtifacts` and the `build:editor` CLI**

  Copy the editor template/assets into the checked-in static layout, generate manifests using the existing file-store traversal rules, and bundle the browser entrypoint with Rollup. Ensure the template carries a `static` backend marker and uses relative URLs.

- [ ] **Step 4: Add the build script and run the focused tests**

  Add `"build:editor": "node editor/build-editor.js"` and any required local bundle dependency. Run `node --test editor/test/editor-build.test.js`; expected: all build tests pass.

### Task 2: Add a dual-mode editor data source

**Files:**
- Create: `editor/public/editor-data.mjs`
- Create: `editor/test/editor-data.test.js`
- Modify: `editor/public/editor.js`
- Modify: `editor/public/index.html`

**Interfaces:**
- Produces `createEditorDataSource({ backend, fetchImpl, baseUrl, confirmReplace }): EditorDataSource`.
- `EditorDataSource.loadDocument(): Promise<string>`.
- `EditorDataSource.listMedia(): Promise<string[]>`.
- `EditorDataSource.listThemes(): Promise<string[]>`.
- `EditorDataSource.saveDocument(html: string): Promise<{ backup?: string }>`.
- `EditorDataSource.uploadMedia(relativePath: string, file: File): Promise<{ path: string }>`.
- `EditorDataSource.readMedia(relativePath: string): Promise<Uint8Array>`.
- `EditorDataSource.previewUrl(relativePath: string): string`.
- `EditorDataSource.supportsPersistence: boolean`.

- [ ] **Step 1: Write failing data-source tests**

  Test static loading from `./index.html` and `./editor/*.json`, static in-memory uploads, uploaded-file preview URLs, repository media reads, and static Save being unavailable. Test server mode delegates to the existing `/api/document`, `/api/media`, `/api/themes`, and PUT endpoints.

- [ ] **Step 2: Run the focused data-source tests to verify RED**

  Run: `node --test editor/test/editor-data.test.js`

  Expected: FAIL because the data-source module and backend boundary do not yet exist.

- [ ] **Step 3: Implement the static/server data source**

  Detect the backend from the editor HTML metadata. Static mode uses relative same-origin paths and an in-memory `Map` of uploaded files; server mode preserves the current API behavior. Keep the current round-folder placement and confirm-before-replace contract in the upload method.

- [ ] **Step 4: Route editor loading, saving, media listing, and upload through the data source**

  Replace direct `fetch` calls in `editor/public/editor.js` with the shared interface while retaining the existing UI state and server behavior. Make preview markup use `previewUrl` for uploaded files without changing the stored HTML paths.

- [ ] **Step 5: Run the focused data-source tests**

  Run: `node --test editor/test/editor-data.test.js editor/test/editor-round-generation.test.js`

  Expected: all tests pass, including existing round-generation behavior.

### Task 3: Implement ZIP export for referenced media

**Files:**
- Create: `editor/public/quiz-export.mjs`
- Create: `editor/test/quiz-export.test.js`
- Modify: `package.json`
- Modify: `editor/public/editor.js`

**Interfaces:**
- Produces `collectMediaReferences(html: string): string[]`.
- Produces `async buildQuizZip({ html: string, readMedia: (path: string) => Promise<Uint8Array> }): Promise<Uint8Array>`.
- Produces `QuizExportError` with the missing normalized `media/...` path when an asset cannot be read.

- [ ] **Step 1: Write failing ZIP/export tests**

  Assert that references from `src`, `poster`, `<source>`, and `data-background-*` are collected; query strings/fragments are removed for lookup; duplicate references become one ZIP entry; external/data URLs and non-`media/` project assets are not copied; Unicode paths survive; and missing `media/...` references fail with `QuizExportError`.

- [ ] **Step 2: Run the focused export tests to verify RED**

  Run: `node --test editor/test/quiz-export.test.js`

  Expected: FAIL because the collector and ZIP builder do not yet exist.

- [ ] **Step 3: Add the local ZIP dependency and implement the exporter**

  Use `fflate` through the static bundle, add `index.html` as UTF-8 content, add only resolved `media/...` entries, and preserve the original HTML references. Do not copy `dist/`, `plugin/`, `js/`, or editor files.

- [ ] **Step 4: Run the focused export tests**

  Run: `node --test editor/test/quiz-export.test.js`

  Expected: all archive-content and error-handling tests pass.

### Task 4: Wire static-mode UI and export behavior

**Files:**
- Modify: `editor/public/index.html`
- Modify: `editor/public/editor.js`
- Modify: `editor/public/editor.css`
- Create or modify: `editor/test/editor-static-mode.test.js`
- Modify: `editor/test/editor-settings-ui.test.js`

**Interfaces:**
- Static mode hides or disables filesystem Save and makes Export download `quiz-export.zip`.
- Server mode retains Save and continues to offer the same editor operations.
- Upload confirmation uses the existing in-page confirmation pattern and updates the media list immediately after acceptance.

- [ ] **Step 1: Write failing UI/source tests**

  Assert the backend marker, relative asset paths, static-mode Save behavior, ZIP export wiring, collision confirmation, uploaded media list update, and the unchanged global/round/slide settings entry points.

- [ ] **Step 2: Run the focused UI tests to verify RED**

  Run: `node --test editor/test/editor-static-mode.test.js editor/test/editor-settings-ui.test.js`

  Expected: FAIL for the new static-mode assertions.

- [ ] **Step 3: Implement the browser UI wiring**

  Connect the data source and ZIP builder, preserve existing in-memory editing semantics, use object URLs only for preview, revoke them when replaced/cleared, and show export errors without losing the current document.

- [ ] **Step 4: Run focused UI and existing editor tests**

  Run: `node --test editor/test/editor-static-mode.test.js editor/test/editor-settings-ui.test.js editor/test/editor-visual-editor.test.js editor/test/editor-modal.test.js`

  Expected: all tests pass.

### Task 5: Preserve the local server and expose the generated static layout

**Files:**
- Modify: `editor/server.js`
- Modify: `editor/test/server.test.js`
- Modify: `editor/README.md`
- Modify: `README.md`
- Modify: `package.json`

**Interfaces:**
- `/editor/` serves generated root `editor.html` with the `server` backend marker for local development.
- `/editor/editor.js`, `/editor/editor.css`, and `/editor/quiz-settings.mjs` serve generated runtime assets.
- Existing `/api/document`, `/api/media`, `/api/themes`, `/api/live-reload`, asset serving, backups, and uploads remain supported.

- [ ] **Step 1: Write failing server/static-layout tests**

  Assert that the local editor page is served from the generated root entrypoint, server mode is injected only for `/editor/`, generated resources are served below `/editor/`, and all existing API tests remain valid.

- [ ] **Step 2: Run the focused server tests to verify RED**

  Run: `node --test editor/test/server.test.js`

  Expected: FAIL on the new generated-layout assertions.

- [ ] **Step 3: Update server routes and scripts**

  Serve the generated artifact paths, keep file-system APIs unchanged, watch the source/output directories needed for local reload, and make `npm run editor` build the static artifacts before starting the server.

- [ ] **Step 4: Document both modes**

  Document `npm run build:editor`, the root `editor.html` URL, local server mode, static-mode limitations, upload folder placement, and ZIP contents.

- [ ] **Step 5: Run server and full editor tests**

  Run: `node --test editor/test/server.test.js`; then `npm run test:editor`.

  Expected: all server tests and the complete editor suite pass.

### Task 6: Build and verify the GitHub Pages artifact

**Files:**
- Modify: generated `editor.html` and `editor/*` artifacts as produced by Task 1
- Create: `editor/test/editor-static-smoke.test.js`

- [ ] **Step 1: Write the static smoke test**

  Build a temporary static fixture, assert that `editor.html` references only relative editor resources, that the generated manifests are valid JSON, that static backend initialization does not request `/api/`, and that a ZIP export contains exactly `index.html` plus referenced `media/` files.

- [ ] **Step 2: Run the smoke test to verify RED**

  Run: `node --test editor/test/editor-static-smoke.test.js`

  Expected: FAIL until the complete static artifact exists.

- [ ] **Step 3: Generate the checked-in artifact**

  Run: `npm run build:editor` and inspect the generated root/file layout without changing the quiz `index.html`.

- [ ] **Step 4: Run complete verification**

  Run: `npm run build:editor; npm run test:editor; node --check editor/server.js; node --check editor/public/editor.js; node --check editor/public/editor-data.mjs; node --check editor/public/quiz-export.mjs; node --test editor/test/editor-static-smoke.test.js`

  Expected: every command exits 0 and the smoke test confirms project-subpath-safe static behavior.

- [ ] **Step 5: Review generated diff and report handoff**

  Confirm that only the requested editor/static artifacts, source, tests, and documentation changed; report the exact ZIP behavior and any browser-only limitation.
