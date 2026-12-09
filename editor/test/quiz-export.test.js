const assert = require("node:assert/strict");
const test = require("node:test");

async function loadExporter() {
  return import("../public/quiz-export.mjs");
}

function readStoredZip(bytes) {
  const buffer = Buffer.from(bytes);
  const entries = new Map();
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const flags = buffer.readUInt16LE(offset + 6);
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    assert.equal(flags & 0x08, 0, "test archive must not use data descriptors");
    assert.equal(method, 0, "test archive must use stored entries");
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = buffer.subarray(nameStart, dataStart - extraLength).toString("utf8");
    entries.set(name, buffer.subarray(dataStart, dataStart + compressedSize));
    offset = dataStart + compressedSize;
  }
  return entries;
}

test("collects only local media references from supported HTML attributes", async () => {
  const { collectMediaReferences } = await loadExporter();
  const html = [
    '<img src="media/round/photo.webp?version=2#slide">',
    '<video poster="media/poster.png"></video>',
    '<video><source src="media/video.mp4"></video>',
    '<section data-background-image="media/background.webp"></section>',
    '<section data-background-video="media/video.mp4,media/alternate.mp4"></section>',
    '<img src="https://example.test/remote.webp">',
    '<img src="data:image/png;base64,abc">',
    '<img src="dist/reveal.png">',
  ].join("");
  assert.deepEqual(collectMediaReferences(html), [
    "media/alternate.mp4",
    "media/background.webp",
    "media/poster.png",
    "media/round/photo.webp",
    "media/video.mp4",
  ]);
});

test("handles unquoted attributes, decodes entities, ignores comments, and skips empty slots", async () => {
  const { collectMediaReferences } = await loadExporter();
  const html = [
    '<!-- <img src="media/comment.webp"> -->',
    '<source src=media/song.mp3>',
    '<img src="media/A&amp;B.png">',
    '<img src="media/">',
  ].join("");
  assert.deepEqual(collectMediaReferences(html), ["media/A&B.png", "media/song.mp3"]);
});

test("builds a ZIP containing index and referenced Unicode media paths", async () => {
  const { buildQuizZip } = await loadExporter();
  const html = '<img src="media/раунд/фото.webp?cache=1"><audio src="media/sound.mp3"></audio>';
  const files = new Map([
    ["media/раунд/фото.webp", Buffer.from("photo")],
    ["media/sound.mp3", Buffer.from("sound")],
  ]);
  const archive = await buildQuizZip({
    html,
    readMedia: async (path) => new Uint8Array(files.get(path)),
  });
  const entries = readStoredZip(archive);
  assert.deepEqual([...entries.keys()].sort(), ["index.html", "media/sound.mp3", "media/раунд/фото.webp"].sort());
  assert.equal(entries.get("index.html").toString("utf8"), html);
  assert.equal(entries.get("media/раунд/фото.webp").toString("utf8"), "photo");
});

test("reports a missing local media file without changing the HTML", async () => {
  const { buildQuizZip, QuizExportError } = await loadExporter();
  const html = '<img src="media/missing.webp">';
  await assert.rejects(
    () => buildQuizZip({ html, readMedia: async () => { throw new Error("not found"); } }),
    (error) => error instanceof QuizExportError && error.path === "media/missing.webp",
  );
});
