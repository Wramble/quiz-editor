const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const publicDir = path.join(__dirname, "..", "public");

test("makes visual slide editing the primary mode", async () => {
  const [script, stylesheet] = await Promise.all([
    fs.readFile(path.join(publicDir, "editor.js"), "utf8"),
    fs.readFile(path.join(publicDir, "editor.css"), "utf8"),
  ]);

  assert.match(script, /id="code-toggle"/);
  assert.match(script, /hidden/);
  assert.match(script, /data-visual-template/);
  assert.match(script, /application\/x-quiz-template/);
  assert.match(script, /visualObserver\.observe\(w,\{childList:true\}\)/);
  assert.match(script, /function bindVisualDropZone\(/);
  assert.match(script, /function handleVisualDrop\(/);
  assert.match(script, /function applyTemplateToCurrentSlide\(/);
  assert.match(script, /answer-image-music-text/);
  assert.match(script, /answer-music-two/);
  assert.match(script, /answer-video-two/);
  assert.match(script, /textCount/);
  assert.match(script, /stripSectionPresentation/);
  assert.match(script, /function resizeActiveTextHeading\(/);
  assert.match(script, /syncPreviewSlide\(frame\);frame\.contentWindow\?\.Reveal\?\.layout\?\.\(\)/);
  assert.doesNotMatch(script, /function resizeActiveTextHeading\([^}]*syncPreviewSlide\(frame\);preview\(document\.querySelector\('#preview'\)\)/);
  assert.match(script, /function preview\(p\)\{activeTextHeading=null;updateTextSizeControls\(\);/);
  assert.match(script, /data-text-size-up/);
  assert.match(script, /data-text-size-down/);
  assert.match(script, /nextHeadingTag\(/);
  assert.match(script, /card\.onclick=.*applyTemplateToCurrentSlide/);
  assert.match(script, /document\.addEventListener\('dragstart'/);
  assert.match(script, /event\.target\.closest\('\.media'\)/);
  assert.match(script, /class="media" draggable="true" data-m=/);
  assert.match(script, /item\.draggable=true/);
  assert.match(script, /setVisualDragState\(/);
  assert.doesNotMatch(script, /<select[^>]+data-template/);
  assert.match(stylesheet, /\.visual-toolbar\s*{/);
  assert.match(stylesheet, /\.visual-template-card\s*{/);
  assert.match(stylesheet, /#preview\.is-dragging \.slide-frame[^}]*pointer-events:\s*none/s);
});

test("wires interactive preview editing", async () => {
  const script = await fs.readFile(path.join(publicDir, "editor.js"), "utf8");

  assert.match(script, /function setupPreviewEditor\(/);
  assert.match(script, /function bindEditorDeleteControls\(/);
  assert.match(script, /function removePreviewElement\(/);
  assert.match(script, /function formatSlideMarkup\(/);
  assert.doesNotMatch(script, /\+function formatSlideMarkup\(/);
  assert.ok(script.includes("].join('\\n')"), "formatted markup must contain real line breaks");
  assert.doesNotMatch(script, /\]\.join\('\\\\n'\)/);
  assert.match(script, /formatSlideMarkup\(x\[si\]\?\.t\|\|''\)/);
  assert.match(script, /data-editor-delete-layer/);
  assert.match(script, /data-editor-delete-control/);
  assert.match(script, /data-editor-delete-target/);
  assert.match(script, /Удалить элемент/);
  assert.match(script, /querySelectorAll\('h1,h2,h3,h4,h5,h6,p,li,img,video,audio'\)/);
  assert.match(script, /function replacePreviewMedia\(/);
  assert.match(script, /function applyMediaUrl\(/);
  assert.match(script, /function openMediaPicker\(/);
  assert.match(script, /id="media-url"/);
  assert.match(script, /Подставить ссылку/);
  assert.match(script, /Загрузить и использовать/);
  assert.match(script, /data-upload-media/);
  assert.match(script, /url\.trim\(\)/);
  assert.match(script, /data-pick-media/);
  assert.match(script, /type="file"/);
  assert.match(script, /dataSource\.uploadMedia\(relativePath,file\)/);
  assert.match(script, /data-editor-media-slot/);
  assert.match(script, /function isEditorMediaFile\(/);
  assert.match(script, /media\.filter\(isEditorMediaFile\)/);
  assert.match(script, /templateKeyForSlide\(slide\)===template/);
  assert.match(script, /function bindPreviewEditorFrame\(/);
  assert.match(script, /bindPreviewEditorFrame\(f\)/);
  assert.match(script, /data-editor-media/);
  assert.match(script, /querySelectorAll\('img,video,audio'\)/);
  assert.match(script, /function syncPreviewSlide\(/);
  assert.match(script, /nodes=\[clone,\.\.\.clone\.querySelectorAll\('\*'\)\]/);
  assert.match(script, /contenteditable/);
  assert.match(script, /addEventListener\('drop'/);
  assert.match(script, /addEventListener\('input'/);
  assert.match(script, /let previewMode='stop'/);
  assert.match(script, /id="preview-playback"/);
  assert.match(script, /<option value="timer">По таймеру<\/option>/);
  assert.match(script, /previewTimer=previewMode==='timer'/);
  assert.match(script, /autoSlide:\$\{previewTimer\?5000:0\}/);
  assert.match(script, /const previewLoop=previewMode==='loop'/);
  assert.match(script, /loop:\$\{previewLoop\}/);
  assert.match(script, /function previewMarkup\(markup,keepTimerAttributes=false\)/);
  assert.match(script, /previewMarkup\(q\?\.\[3\]\|\|''\,previewTimer\)/);
});

test("classifies legacy and custom slides", async () => {
  const script = await fs.readFile(path.join(publicDir, "editor.js"), "utf8");

  assert.match(script, /ensureTemplateAttribute\([^)]*\)/);
  assert.match(script, /templateKeyForSlide\([^)]*\)/);
  assert.match(script, /'custom'/);
  assert.match(script, /data-template/);
});

test("synchronizes visual changes back to the slide HTML", async () => {
  const script = await fs.readFile(path.join(publicDir, "editor.js"), "utf8");

  assert.match(script, /function syncSlideMarkup\([^]*?formatSlideMarkup\(cleanPreviewMarkup\(slide\)\.outerHTML\)/);
  assert.match(script, /outerHTML/);
  assert.match(script, /saveSlide\(/);
  assert.match(script, /data-visual-media/);
});
