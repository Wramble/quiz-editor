# Визуальный редактор слайдов Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

## Global Constraints

- Сохраняем существующий Reveal.js iframe-предпросмотр и формат HTML-документа.
- Не добавляем зависимости: используем native `contenteditable` и HTML5 drag-and-drop.
- Drag-and-drop карточек шаблонов и media — основной визуальный способ добавления/замены элементов; новый dropdown для выбора шаблона не добавляем.
- Поле ручного HTML-кода скрыто по умолчанию и остаётся резервным режимом через кнопку «Показать код».
- Источником истины остаётся HTML модели; кнопка «Сохранить» по-прежнему отвечает за отправку документа на сервер.
- При первом выборе слайда без `data-template` тип определяется и записывается в корневой `<section>`.

## Review Focus

- Новый слайд без `data-template`: должен получить распознанный тип, а не незаметно стать `custom`; тест: `templateKeyForSlide` по q-num, тексту и медиа.
- Слайд с неизвестной комбинацией: должен получить `custom` и не ломать исходный HTML; тест: произвольный section сохраняется без потери атрибутов.
- Drag/drop шаблона: должен заменить только текущий section и обновить textarea/model; тест: drop handler вызывает синхронизацию.
- Редактирование текста: должно обновить код без перезагрузки iframe и потери фокуса; тест: input handler сериализует текущий section.
- Ручной режим: textarea скрыта по умолчанию, но ручная правка снова обновляет preview; тест: toggle и существующий `oninput` остаются связаны.

---

### Task 1: Add failing contracts for visual editing

**Files:**
- Modify: `editor/test/editor-modal.test.js`
- Create: `editor/test/editor-visual-editor.test.js`
- Test: `editor/test/editor-visual-editor.test.js`

**Interfaces:**
- Consumes: current `editor.js` template registry, `preview`, `saveSlide`, and code textarea.
- Produces: executable contracts for the visual toolbar, hidden code mode, template detection, and iframe synchronization.

- [ ] **Step 1: Write the failing tests**

  Add assertions for:

  - a `code-toggle` control with «Показать код»;
  - visual draggable template cards and `data-visual-template` payloads;
  - `templateKeyForSlide`, `ensureTemplateAttribute`, `setupPreviewEditor`, and `syncPreviewSlide` functions;
  - `contenteditable` setup and `drop`/`input` listeners inside the preview;
  - `data-template` being included in template markup and absent slides being assigned a type;
  - no new template-selection `<select>` being introduced.

- [ ] **Step 2: Run the focused tests and verify RED**

  Run: `node --test editor/test/editor-visual-editor.test.js editor/test/editor-modal.test.js`

  Expected: FAIL because the visual editor contracts and functions do not exist yet.

### Task 2: Implement template identification and assignment

**Files:**
- Modify: `editor/public/editor.js:9-10, 17-20, 43-47`
- Test: `editor/test/editor-visual-editor.test.js`

**Interfaces:**
- Consumes: a parsed slide root `Element` and the existing `templates` object.
- Produces: `templateKeyForSlide(slide) -> string` and `ensureTemplateAttribute(slide) -> string`.

- [ ] **Step 1: Implement `templateKeyForSlide(slide)`**

  Prefer an existing `data-template`; otherwise identify `question` from `q-num` or question text, `answer` from answer text/fragment markup, and media suffixes from `<img>`, `<video>`, and `<audio>`. Return `text` for plain text, or `custom` when the structure cannot be classified.

- [ ] **Step 2: Implement `ensureTemplateAttribute(slide)`**

  Set `data-template` only when it is absent, return the resolved key, and leave all existing attributes/children untouched.

- [ ] **Step 3: Add the marker to generated templates**

  Add `data-template` to the root section produced by each entry in `templates` and by `roundMarkup`, while preserving existing Reveal.js attributes.

- [ ] **Step 4: Run the focused tests and verify GREEN**

  Run: `node --test editor/test/editor-visual-editor.test.js`

  Expected: PASS for template classification and assignment contracts.

### Task 3: Build the visual toolbar and hide the code editor

**Files:**
- Modify: `editor/public/editor.js:43-47`
- Modify: `editor/public/editor.css:35-115`
- Test: `editor/test/editor-visual-editor.test.js`, `editor/test/editor-layout.test.js`

**Interfaces:**
- Consumes: `templates`, `templatePreview`, `templateName`, and the resolved current slide type.
- Produces: visual controls rendered next to `#preview`, with draggable template cards and a `code-toggle` button.

- [ ] **Step 1: Render the visual toolbar**

  Add a preview toolbar containing a `code-toggle`, the current template label, a drop hint, and compact draggable cards for all supported templates. Each card sets `application/x-quiz-template` and `text/plain` during `dragstart`.

- [ ] **Step 2: Hide/show the code textarea**

  Render `#code` with `hidden` by default, keep its value synchronized, and make `code-toggle` switch between «Показать код» and «Скрыть код» without changing the model.

- [ ] **Step 3: Add layout rules**

  Keep the preview area usable as the drop target, keep the toolbar visible without shrinking the iframe below its current minimum, and preserve the existing media collapse behavior.

- [ ] **Step 4: Run the focused tests and verify GREEN**

  Run: `node --test editor/test/editor-visual-editor.test.js editor/test/editor-layout.test.js editor/test/editor-modal.test.js`

  Expected: PASS with no regression in existing editor layout/modal contracts.

### Task 4: Synchronize iframe editing, template drops, and media drops

**Files:**
- Modify: `editor/public/editor.js:7-8, 43-47`
- Modify: `editor/public/editor.css:80-115`
- Test: `editor/test/editor-visual-editor.test.js`

**Interfaces:**
- Consumes: the active iframe created by `preview`, `saveSlide`, `ensureTemplateAttribute`, and media drag payloads.
- Produces: `setupPreviewEditor(frame)`, `syncPreviewSlide(frame)`, and drop behavior that updates the model and code immediately.

- [ ] **Step 1: Add `syncPreviewSlide(frame)`**

  Read the current Reveal slide from `frame.contentDocument`, ensure its root has `data-template`, serialize `outerHTML`, update `#code`, call `saveSlide`, and update the status without rebuilding the iframe.

- [ ] **Step 2: Add `setupPreviewEditor(frame)`**

  On iframe load, mark text elements (`h1`–`h6`, `p`, `li`) as editable while excluding the quiz number/control elements. Attach `input` listeners that call `syncPreviewSlide` and a `drop`/`dragover` pair on the current slide root.

- [ ] **Step 3: Handle template drops**

  Read `application/x-quiz-template`, replace the current section with the selected template markup, preserve the current slide index, update `data-template`, and rebuild the preview once so Reveal.js initializes the new structure.

- [ ] **Step 4: Handle media drops**

  Read the existing media path payload, append `<img>`, `<video controls data-autoplay>`, or `<audio controls data-autoplay>` according to the extension, then call `syncPreviewSlide` without a full reload.

- [ ] **Step 5: Keep manual code fallback working**

  Preserve textarea `input` behavior; when manually edited, update the model and preview as before. Do not auto-open the code editor during visual operations.

- [ ] **Step 6: Run the focused tests and verify GREEN**

  Run: `node --test editor/test/editor-visual-editor.test.js editor/test/editor-modal.test.js editor/test/editor-layout.test.js editor/test/editor-round-generation.test.js`

  Expected: PASS for synchronization, drag/drop contracts, template generation, and existing modal/layout behavior.

### Task 5: Verify the complete editor and browser behavior

**Files:**
- Modify: none unless verification exposes a regression.
- Test: all editor tests and the running browser at `http://localhost:8091/`.

- [ ] **Step 1: Run the full editor suite**

  Run: `npm run test:editor`

  Expected: all editor tests pass.

- [ ] **Step 2: Run syntax validation**

  Run: `node --check editor/public/editor.js`

  Expected: exit code 0.

- [ ] **Step 3: Verify the browser flow**

  Confirm in Chrome that:

  - the code field is hidden initially and opens via «Показать код»;
  - the active slide exposes editable text in the iframe;
  - dragging a template card onto the frame changes the slide and code;
  - dragging a media item onto the frame changes the slide and code;
  - a legacy slide without `data-template` receives the detected marker;
  - manual code editing still refreshes the preview.

- [ ] **Step 4: Review the final diff**

  Run: `git -c safe.directory=M:/ai/quiz-memes-2026 status --short`

  Confirm only the intended editor, tests, and design/plan documents are changed; report any pre-existing unrelated changes separately.
