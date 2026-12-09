const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const { buildEditorArtifacts } = require("../lib/editor-build.js");

async function createFixture() {
  const root = await fs.mkdtemp(path.join(__dirname, "..", ".tmp-editor-build-"));
  await fs.mkdir(path.join(root, "media", "round"), { recursive: true });
  await fs.mkdir(path.join(root, "dist", "theme"), { recursive: true });
  await fs.mkdir(path.join(root, "editor", "public"), { recursive: true });
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.writeFile(
    path.join(root, "editor", "public", "index.html"),
    '<!doctype html><link rel="stylesheet" href="/editor/editor.css"><script type="module" src="/editor/editor.js"></script>',
  );
  await fs.writeFile(
    path.join(root, "editor", "public", "editor.js"),
    'import { zipSync } from "fflate"; export const editor = zipSync;',
  );
  await fs.writeFile(path.join(root, "editor", "public", "editor.css"), "body { color: red; }");
  await fs.writeFile(path.join(root, "editor", "public", "quiz-settings.mjs"), "export const settings = true;");
  await fs.writeFile(path.join(root, "media", "round", "z.webp"), "z");
  await fs.writeFile(path.join(root, "media", "a.mp3"), "a");
  await fs.writeFile(path.join(root, "dist", "theme", "white.css"), "white");
  await fs.writeFile(path.join(root, "dist", "theme", "black.css"), "black");
  return root;
}

test("builds a project-path-safe editor entrypoint and manifests", async (t) => {
  const root = await createFixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const result = await buildEditorArtifacts(root);
  const editorHtml = await fs.readFile(path.join(root, "editor.html"), "utf8");
  const mediaManifest = JSON.parse(
    await fs.readFile(path.join(root, "editor", "media-manifest.json"), "utf8"),
  );
  const themeManifest = JSON.parse(
    await fs.readFile(path.join(root, "editor", "theme-manifest.json"), "utf8"),
  );

  assert.equal(result.editorHtmlPath, path.join(root, "editor.html"));
  assert.match(editorHtml, /href="\.\/editor\/editor\.css"/);
  assert.match(editorHtml, /src="\.\/editor\/editor\.js"/);
  assert.match(editorHtml, /meta name="editor-backend" content="static"/);
  assert.deepEqual(mediaManifest.files, ["media/a.mp3", "media/round/z.webp"]);
  assert.deepEqual(themeManifest.files, ["dist/theme/black.css", "dist/theme/white.css"]);
  const bundle = await fs.readFile(path.join(root, "editor", "editor.js"), "utf8");
  assert.match(bundle, /zipSync/);
  assert.doesNotMatch(bundle, /from ["']fflate["']/);
  assert.equal(await fs.readFile(path.join(root, "editor", "editor.css"), "utf8"), "body { color: red; }");
  assert.equal(await fs.readFile(path.join(root, "index.html"), "utf8"), "<html>quiz</html>");

  await buildEditorArtifacts(root);
  const rebuiltHtml = await fs.readFile(path.join(root, "editor.html"), "utf8");
  assert.match(rebuiltHtml, /href="\.\/editor\/editor\.css"/);
  assert.doesNotMatch(rebuiltHtml, /\.\.\/editor\/editor\.(?:css|js)/);
});
