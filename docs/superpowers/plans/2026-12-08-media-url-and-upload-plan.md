# Media URL and Local Upload Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (recommended) or superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** Add URL assignment and explicit local-file upload actions to the visual editor’s media-slot modal.

**Architecture:** Keep both actions in `editor/public/editor.js` and route them through the existing `replacePreviewMedia` function. Use the existing upload endpoint for local files and add only modal markup/style plus source-level regression tests.

**Tech Stack:** Browser DOM APIs, native `<dialog>` and `<input type=file>`, existing Node HTTP upload API, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-08-media-url-and-upload-design.md`

## Global Constraints

- Do not add dependencies.
- URL assignment must not upload or download the remote resource.
- Local uploads must continue using the validated `/api/media` endpoint.
- Existing media selection and drag-and-drop behavior must remain intact.

## Review Focus

- Whitespace-only URLs must not replace a slot.
- A URL must update the selected slot through the same persistence path as a project media file.
- Local upload must remain a separate action and continue showing upload errors in the modal.
- Existing media picker items must still work after adding the URL controls.

### Task 1: Add URL and explicit local-upload actions

**Files:**
- Modify: `editor/public/editor.js:40-41`
- Modify: `editor/public/editor.css:220-225`
- Test: `editor/test/editor-visual-editor.test.js`, `editor/test/editor-modal.test.js`

- [ ] Add failing assertions for the URL field, URL action, local upload action, and trimmed URL replacement flow.
- [ ] Run the focused tests and verify the new assertions fail.
- [ ] Add the URL input and action handler; reject empty trimmed values and call `replacePreviewMedia` with the trimmed value.
- [ ] Rename/clarify the local upload action without changing its existing API flow or error handling.
- [ ] Add compact styles for the two modal sections and action buttons.
- [ ] Run the focused tests and verify they pass.

### Task 2: Final verification

**Files:**
- Test: `editor/test/editor-visual-editor.test.js`, `editor/test/editor-modal.test.js`

- [ ] Run `npm run test:editor` and confirm zero failures.
- [ ] Run `node --check editor/public/editor.js` and `git diff --check` where repository metadata is available.
- [ ] Verify the modal in the running editor with a URL and local-file path before reporting completion.
