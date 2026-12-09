# SDD ledger — plan: docs/superpowers/plans/2026-12-08-visual-slide-editor.md

## Setup

- Ruling: use the existing `M:/ai/quiz-memes-2026` checkout — it is the user's active `gh-pages` workspace with prior editor work and approved design/plan files; creating a new worktree would omit those uncommitted plan artifacts and risk splitting the requested change.
- Pre-flight: Task 1 produces visual-editor contracts; Tasks 2–4 consume those contracts and the existing `templates`, `preview`, `saveSlide`, and textarea model. No interface conflict found.

## Tasks

- [x] Task 1: Add failing contracts for visual editing — RED observed: missing `code-toggle` contract and visual synchronization functions.
- [x] Task 2: Implement template identification and assignment — `node --test --test-name-pattern="classifies legacy and custom slides" editor/test/editor-visual-editor.test.js` → PASS.
- [x] Task 3: Build the visual toolbar and hide the code editor — visual toolbar, hidden code toggle, template cards, and native drag state are implemented; click fallback was added for browser automation/trackpad cases.
- [x] Task 4: Synchronize iframe editing, template drops, and media drops — iframe text editing, template/media drop handlers, type assignment, source synchronization, and preview rebuild are implemented; live browser verified template application and preview refresh.
- [x] Task 5: Verify the complete editor and browser behavior — npm run test:editor → PASS (30/30), node --check editor/public/editor.js → PASS, live Chrome verified visual mode, code toggle, and template application. The repository-wide npm test remains at its existing Reveal.js baseline failure (63/223 QUnit failures, repeated null innerText errors plus test-scroll with no tests); editor tests are unaffected.
