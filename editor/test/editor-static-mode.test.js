const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const publicDir = path.join(__dirname, "..", "public");

test("static editor entrypoint uses relative resources and declares static backend", async () => {
  const page = await fs.readFile(path.join(publicDir, "index.html"), "utf8");
  assert.match(page, /meta name="editor-backend" content="static"/);
  assert.match(page, /href="\.\/editor\/editor\.css"/);
  assert.match(page, /src="\.\/editor\/editor\.js"/);
  assert.match(page, /id="export">Экспорт ZIP/);
});

test("editor wires static ZIP export and disables filesystem persistence", async () => {
  const script = await fs.readFile(path.join(publicDir, "editor.js"), "utf8");
  assert.match(script, /from ['"]\.\/quiz-export\.mjs['"]/);
  assert.match(script, /buildQuizZip/);
  assert.match(script, /dataSource\.readMedia/);
  assert.match(script, /supportsPersistence/);
  assert.match(script, /confirmReplace/);
  assert.match(script, /quiz-export\.zip/);
  assert.match(script, /new URL\(['"]\.\/['"],document\.baseURI\)/);
  assert.match(script, /dataSource\.storedMediaPath/);
  assert.match(script, /new EventSource\(['"]\/api\/live-reload['"]\)/);
});
