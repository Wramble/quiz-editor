const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const publicDir = path.join(__dirname, "..", "public");

test("provides an export button for the current quiz document", async () => {
  const [page, script, stylesheet] = await Promise.all([
    fs.readFile(path.join(publicDir, "index.html"), "utf8"),
    fs.readFile(path.join(publicDir, "editor.js"), "utf8"),
    fs.readFile(path.join(publicDir, "editor.css"), "utf8"),
  ]);

  assert.match(page, /id="export">Экспорт ZIP/);
  assert.match(script, /function exportHtml\(\)/);
  assert.match(script, /buildQuizZip/);
  assert.match(script, /new Blob\(\[archive\],\s*\{\s*type:\s*['"]application\/zip/);
  assert.match(script, /download\s*=\s*['"]quiz-export\.zip['"]/);
  assert.match(script, /querySelector\(['"]#export['"]\)\.onclick/);
  assert.match(stylesheet, /#save,\s*#document-mode,\s*#export\s*\{/);
});
