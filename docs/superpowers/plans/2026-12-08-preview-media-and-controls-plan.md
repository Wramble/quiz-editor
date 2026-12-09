# Preview Media and Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add direct media assignment/upload, media-only listing, deterministic preview playback, and selectable preview aspect ratios.

**Architecture:** Keep the editor client-side state in `editor/public/editor.js`, add one validated raw-file upload route to the existing local server, and use CSS/Reveal configuration for preview-only controls. Existing template replacement and preview synchronization remain the single persistence path.

**Tech Stack:** Browser DOM APIs, native `<dialog>` and `<input type=file>`, Node `http`, Node `fs/promises`, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-08-preview-media-and-controls-design.md`

## Global Constraints

- No new dependencies.
- Uploaded files must remain below the project `media/` directory.
- Preview controls must not alter exported quiz HTML.
- Existing editor tests must remain green.

## Review Focus

- A template media slot with `src="media/"` must be visible and replaceable.
- Upload paths with traversal or non-media extensions must be rejected.
- Existing `.js`, `.md`, and test files under `media/` must not appear in the media list.
- Slides with `data-autoslide` must not advance in stopped preview mode.
- Changing aspect ratio must resize only the preview frame.

### Task 1: Media discovery and upload API

**Files:**
- Modify: `editor/lib/file-store.js`
- Modify: `editor/server.js`
- Test: `editor/test/file-store.test.js`, `editor/test/server.test.js`

- [ ] Add failing tests for supported-extension filtering and validated raw upload.
- [ ] Run the focused tests and verify they fail for the missing API/filter behavior.
- [ ] Implement `isMediaFile`, filtered `listMedia`, and a safe upload writer.
- [ ] Add `PUT /api/media?path=...` with bounded path validation and JSON response.
- [ ] Run focused tests and verify they pass.

### Task 2: Direct media slot assignment

**Files:**
- Modify: `editor/public/editor.js`
- Modify: `editor/public/editor.css`
- Test: `editor/test/editor-visual-editor.test.js`, `editor/test/editor-modal.test.js`

- [ ] Add failing source tests for media slot markers, picker/upload flow, and media-only client filtering.
- [ ] Run the focused tests and verify the new assertions fail.
- [ ] Mark empty media elements as visible clickable/drop targets; add a native modal picker and upload flow using the new API.
- [ ] Reuse `replacePreviewMedia` for selected and uploaded files, refresh the media list, and keep drag-and-drop working.
- [ ] Run focused tests and verify they pass.

### Task 3: Deterministic preview playback

**Files:**
- Modify: `editor/public/editor.js`
- Modify: `editor/public/editor.css`
- Test: `editor/test/editor-visual-editor.test.js`, `editor/test/editor-layout.test.js`

- [ ] Add failing tests for preview stop/loop controls and `autoSlide: 0` initialization.
- [ ] Run the focused tests and verify they fail.
- [ ] Add stopped-default preview mode, loop toggle, and Reveal configuration that ignores slide timers.
- [ ] Run focused tests and verify they pass.

### Task 4: Preview aspect ratios and final verification

**Files:**
- Modify: `editor/public/editor.js`
- Modify: `editor/public/editor.css`
- Test: `editor/test/editor-layout.test.js`

- [ ] Add failing tests for the ratio selector and supported ratio CSS.
- [ ] Run the focused tests and verify they fail.
- [ ] Add 16:9, 4:3, 3:4, 9:16, and 1:1 selector behavior without persisting it to the document.
- [ ] Run the full editor suite, syntax checks, and `git diff --check`.
