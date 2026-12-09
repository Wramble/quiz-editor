const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const publicDir = path.join(__dirname, "..", "public");

test("uses in-page modals for template selection and editor questions", async () => {
  const [page, script, stylesheet] = await Promise.all([
    fs.readFile(path.join(publicDir, "index.html"), "utf8"),
    fs.readFile(path.join(publicDir, "editor.js"), "utf8"),
    fs.readFile(path.join(publicDir, "editor.css"), "utf8"),
  ]);

  assert.match(page, /<dialog[^>]+id="app-modal"/);
  assert.match(script, /function openTemplatePicker\(\)/);
  assert.match(script, /function openTextModal\(/);
  assert.match(script, /function openConfirmModal\(/);
  assert.match(script, /function openThemeSettingsModal\(\)/);
  assert.match(script, /['"]round-settings['"]/);
  assert.match(script, /document\.querySelector\('#round-settings'\)\.onclick=openThemeSettingsModal/);
  assert.match(script, /event\.stopImmediatePropagation\(\)/);
  assert.match(script, /['"]add-s['"]/);
  assert.match(script, /submitText:'Добавить после текущего'/);
  assert.match(page, /id="modal-secondary"/);
  assert.match(script, /secondaryText:'Добавить в конец'/);
  assert.match(script, /onSecondary:\(\)=>addTemplate\(selected,'end'\)/);
  assert.match(script, /modalSecondary\.hidden=!secondaryText/);
  assert.doesNotMatch(script, /data-template-add-end/);
  assert.match(script, /addTemplate\(selected,'end'\)/);
  assert.doesNotMatch(script, /\bprompt\s*\(|nativePrompt/);
  assert.match(script, /window\.confirm\(/);
  assert.doesNotMatch(script, /<summary>Настройки темы<\/summary>/);
  assert.doesNotMatch(script, /Дополнительные атрибуты/);
  assert.doesNotMatch(script, /round-attrs/);
  assert.match(script, /function slideSettingsBody\(/);
  assert.match(script, /Автопереход через, сек\./);
  assert.match(script, /Запускать таймер автоматически/);
  assert.match(script, /Автоанимация/);
  assert.match(script, /Переход/);
  assert.match(script, /id="slide-audio-action"/);
  assert.match(script, /Не менять/);
  assert.match(script, /value="start"/);
  assert.match(script, /value="stop"/);
  assert.match(script, /startAudio:audioAction==='start'/);
  assert.match(script, /stopAudio:audioAction==='stop'/);
  assert.doesNotMatch(script, /id="slide-start-audio"/);
  assert.doesNotMatch(script, /id="slide-stop-audio"/);
  assert.match(script, /Громкость фоновой музыки/);
  assert.match(script, /Номер вопроса/);
  assert.match(script, /function readSlideSettings\(/);
  assert.doesNotMatch(script, /<summary>Атрибуты слайда<\/summary>/);
  assert.doesNotMatch(script, /slide-attrs/);
  assert.match(script, /id="code-toggle"/);
  assert.doesNotMatch(script, /\bmediaOpen\b/);
  assert.doesNotMatch(script, /id="media-toggle"/);
  assert.match(script, /id="media-panel" class="media-list"/);
  assert.match(script, /class="media-items"/);
  assert.match(script, /class="media-picker"/);
  assert.match(script, /let modalBackdropClick=false/);
  assert.match(script, /appModal\.addEventListener\('pointerdown'/);
  assert.match(script, /event\.target===appModal&&modalBackdropClick/);
  assert.match(script, /class="media-url-section"/);
  assert.match(script, /class="media-upload-section"/);
  assert.match(stylesheet, /\.media-url-section\s*{/);
  assert.match(stylesheet, /\.media-upload-section\s*{/);
  assert.match(stylesheet, /\.editor-media-slot\s*{/);
  assert.doesNotMatch(script, /<details id="media-panel"/);
  assert.match(script, /class="config"><div class="config-title">Настройки слайда<\/div>/);
  assert.doesNotMatch(script, /<details class="config"/);
  assert.match(stylesheet, /\.app-modal\s*{/);
  assert.match(stylesheet, /\.modal-actions button\[hidden\]\s*\{[^}]*display:\s*none\s*;/);
  assert.match(stylesheet, /\.template-card\s*{/);
  assert.match(stylesheet, /\.media-panel-header\s*{/);
  assert.match(stylesheet, /\.config-title\s*{[^}]*font-weight:\s*700\s*;/);
  assert.doesNotMatch(stylesheet, /media-collapsed/);
  assert.doesNotMatch(stylesheet, /grid-template-columns:\s*minmax\(0, 1fr\)\s+34px/);
});
