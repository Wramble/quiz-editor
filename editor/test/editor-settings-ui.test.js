const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const publicDir = path.join(__dirname, "..", "public");

test("provides a global quiz settings modal", async () => {
  const [page, script] = await Promise.all([
    fs.readFile(path.join(publicDir, "index.html"), "utf8"),
    fs.readFile(path.join(publicDir, "editor.js"), "utf8"),
  ]);

  assert.match(page, /id="quiz-settings"/);
  assert.match(script, /from ['"]\.\/quiz-settings\.mjs['"]/);
  assert.match(script, /function openQuizSettingsModal\(\)/);
  assert.match(script, /createEditorDataSource/);
  for (const id of [
    "quiz-title",
    "browser-title",
    "quiz-theme",
    "quiz-audio",
    "cover-primary",
    "cover-secondary",
  ]) {
    assert.match(script, new RegExp(`id=["']${id}["']`));
  }
  assert.match(script, /applyQuizSettings\(/);
  assert.match(script, /function quizAudioOptions\(/);
  assert.match(script, /#audioplayer/);
  assert.match(script, /Не удалось применить настройки квиза/);
  assert.doesNotMatch(script, /\bprompt\s*\(/);
  assert.match(script, /window\.confirm\(/);
});

test("keeps existing source when applying global settings fails", async () => {
  const script = await fs.readFile(path.join(publicDir, "editor.js"), "utf8");

  assert.match(script, /try\s*\{[\s\S]*applyQuizSettings\([\s\S]*\}\s*catch/);
  assert.match(script, /html\s*=\s*nextHtml/);
});

test("escapes round names rendered in the sidebar", async () => {
  const script = await fs.readFile(path.join(publicDir, "editor.js"), "utf8");

  assert.match(script, /escapeHtml\(decodeURIComponent\(z\[2\]\)\)/);
});
