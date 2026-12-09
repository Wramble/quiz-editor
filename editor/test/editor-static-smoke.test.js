const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const { unzipSync } = require("fflate");

const rootDir = path.join(__dirname, "..", "..");

test("checked-in static artifact loads by relative paths and exports the current quiz", async () => {
  const [editorHtml, quizHtml, mediaManifest, themeManifest] = await Promise.all([
    fs.readFile(path.join(rootDir, "editor.html"), "utf8"),
    fs.readFile(path.join(rootDir, "index.html"), "utf8"),
    fs.readFile(path.join(rootDir, "editor", "media-manifest.json"), "utf8"),
    fs.readFile(path.join(rootDir, "editor", "theme-manifest.json"), "utf8"),
  ]);
  assert.match(editorHtml, /meta name="editor-backend" content="static"/);
  assert.match(editorHtml, /href="\.\/editor\/editor\.css"/);
  assert.match(editorHtml, /src="\.\/editor\/editor\.js"/);
  assert.deepEqual(JSON.parse(mediaManifest).files.length > 0, true);
  assert.deepEqual(JSON.parse(themeManifest).files.length > 0, true);

  const { buildQuizZip, collectMediaReferences } = await import("../public/quiz-export.mjs");
  const archive = await buildQuizZip({
    html: quizHtml,
    readMedia: async (relativePath) => new Uint8Array(await fs.readFile(path.join(rootDir, relativePath))),
  });
  const entries = unzipSync(archive);
  const expected = ["index.html", ...collectMediaReferences(quizHtml)];
  assert.deepEqual(Object.keys(entries).sort(), expected.sort());
});
