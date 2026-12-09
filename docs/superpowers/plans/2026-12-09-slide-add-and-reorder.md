# Добавление и сортировка слайдов — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить два режима вставки слайда и drag-and-drop сортировку слайдов внутри текущей темы.

**Architecture:** Чистые операции над HTML темы будут вынесены в `slide-order.mjs`, чтобы их можно было проверить без браузера. `editor.js` будет отвечать только за модалку, отображение drop-зон, обработку drag-and-drop и сохранение результата через существующий `html`/`draw()` механизм.

**Tech Stack:** Vanilla browser JavaScript modules, Node.js built-in test runner, Rollup через существующую сборку редактора.

**Spec:** `docs/superpowers/specs/2026-12-09-slide-add-and-reorder-design.md`

## Global Constraints

- Слайды изменяются только внутри текущей темы.
- Перемещается точный HTML слайда, включая атрибуты, вложенные секции и пользовательский HTML.
- Добавление после текущего и добавление в конец должны быть доступны из одного выбора шаблона.
- Работают серверный и статический режимы редактора.
- Сортировка тем и перенос слайда между темами не входят в задачу.

## Review Focus

- Вставка в середину темы должна не затереть соседние слайды — тест `inserts a slide after the selected slide` в `slide-order.test.js`.
- Вставка в конец должна сохранить закрывающие контейнеры темы — тест `inserts a slide at the end of a round`.
- Перенос вперед должен корректно учитывать сдвиг индексов — тест `moves a slide forward to the requested final index`.
- Перенос назад и в конец должен сохранить HTML каждого слайда — тест `moves a slide backward and to the end without changing slide markup`.
- Drop на исходную позицию и повторный drop должны быть безопасны — тест `keeps markup unchanged when the source and destination are equal`.

---

### Task 1: Pure slide insertion and reordering operations

**Files:**
- Create: `editor/public/slide-order.mjs`
- Test: `editor/test/slide-order.test.js`

**Interfaces:**
- Produces `insertSlideAt(roundMarkup, slideMarkup, index)` and `moveSlide(roundMarkup, fromIndex, toIndex)`, both returning the updated round markup string.

- [ ] **Step 1: Write the failing tests**

  Add tests for inserting after the current slide, inserting at the end, moving forward, moving backward, moving to the last position, and no-op moves. Use a round fixture with an outer section and three nested slide sections, each with distinct attributes and content.

- [ ] **Step 2: Run the focused test file and verify it fails**

  Run: `node --test editor/test/slide-order.test.js`

  Expected: FAIL because `slide-order.mjs` does not exist yet.

- [ ] **Step 3: Implement the minimal HTML range operations**

  Implement a section-range parser that treats the inner sections of the round wrapper as slides, then insert or move exact ranges without reparsing or reserializing their contents. Clamp destination indexes to the available slide positions and return the original markup for a no-op.

- [ ] **Step 4: Run the focused tests and verify they pass**

  Run: `node --test editor/test/slide-order.test.js`

  Expected: all slide-order tests pass.

### Task 2: Editor insertion controls and slide drag-and-drop

**Files:**
- Modify: `editor/public/editor.js`
- Modify: `editor/public/editor.css`
- Modify: `editor/test/editor-modal.test.js`
- Modify: `editor/test/editor-layout.test.js`

**Interfaces:**
- Consumes `insertSlideAt` and `moveSlide` from `./slide-order.mjs`.
- Produces a template picker with «Добавить после текущего» as the primary action and «Добавить в конец» as a secondary action.
- Produces draggable slide buttons with drop zones for every insertion position, including the end of the current topic.

- [ ] **Step 1: Add failing source/UI assertions**

  Extend the modal test to require both insertion labels and the secondary end-action handler. Extend the layout test to require `draggable="true"`, slide drop-zone markup, and scoped drag handlers.

- [ ] **Step 2: Run the focused UI tests and verify they fail**

  Run: `node --test editor/test/editor-modal.test.js editor/test/editor-layout.test.js`

  Expected: FAIL because the new controls and drag markup are absent.

- [ ] **Step 3: Implement insertion modes**

  Import the pure helpers. Change `addTemplate` to accept a placement, compute the insertion index from the current `si` or the current slide count, replace only the current round markup, select the inserted slide, and redraw. Keep the existing template selection state while wiring the two actions.

- [ ] **Step 4: Implement sortable slide list UI**

  Render draggable slide buttons and drop zones before each slide and after the list. Track the dragged slide index only for the slide list, prevent default on drop targets, translate a drop-zone index into the final index after removal, call `moveSlide`, preserve the moved slide as selected, and redraw. Add minimal cursor/highlight styles without affecting template/media drag-and-drop.

- [ ] **Step 5: Run the focused UI tests and verify they pass**

  Run: `node --test editor/test/editor-modal.test.js editor/test/editor-layout.test.js`

  Expected: all focused tests pass.

### Task 3: Full build and regression verification

**Files:**
- No additional source files.
- Modify: `package.json` to include the new slide-order test in `test:editor`.

- [ ] **Step 1: Build the static editor**

  Run: `npm run build:editor`

  Expected: `editor.html` and the bundled `editor/editor.js` are generated successfully, with the imported slide-order module bundled into the output.

- [ ] **Step 2: Run syntax verification**

  Run: `node --check editor/public/editor.js`

  Expected: exit code 0.

- [ ] **Step 3: Run the full editor suite**

  Run: `npm run test:editor`

  Expected: all editor tests pass with zero failures.

