const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const {
  isMediaFile,
  listMedia,
  listThemes,
  writeDocumentWithBackup,
} = require("../lib/file-store.js");

test("lists only sorted project-relative media files", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "media", "nested"), { recursive: true });
  await fs.writeFile(path.join(root, "media", "z.webp"), "");
  await fs.writeFile(path.join(root, "media", "nested", "a.mp3"), "");
  await fs.writeFile(path.join(root, "media", "notes.md"), "");
  await fs.writeFile(path.join(root, "media", "optimize.js"), "");
  assert.deepEqual(await listMedia(root), [
    "media/nested/a.mp3",
    "media/z.webp",
  ]);
});

test("recognizes supported media extensions only", () => {
  assert.equal(isMediaFile("media/photo.JPG"), true);
  assert.equal(isMediaFile("media/video.mkv"), true);
  assert.equal(isMediaFile("media/sound.flac"), true);
  assert.equal(isMediaFile("media/script.js"), false);
  assert.equal(isMediaFile("media/readme.md"), false);
});

test("lists only sorted Reveal theme CSS files", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "dist", "theme", "source"), {
    recursive: true,
  });
  await fs.writeFile(path.join(root, "dist", "theme", "white.css"), "");
  await fs.writeFile(path.join(root, "dist", "theme", "black.css"), "");
  await fs.writeFile(path.join(root, "dist", "theme", "README.md"), "");
  await fs.writeFile(
    path.join(root, "dist", "theme", "source", "custom.scss"),
    "",
  );

  assert.deepEqual(await listThemes(root), [
    "dist/theme/black.css",
    "dist/theme/white.css",
  ]);
});

test("backs up index before replacement", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, "index.html"), "old");
  await writeDocumentWithBackup(
    root,
    "new",
    () => new Date("2026-09-08T12:00:00Z"),
  );
  assert.equal(
    await fs.readFile(
      path.join(root, "index.html.bak-20260908T120000Z"),
      "utf8",
    ),
    "old",
  );
  assert.equal(await fs.readFile(path.join(root, "index.html"), "utf8"), "new");
});
