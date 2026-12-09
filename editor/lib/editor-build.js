const fs = require("node:fs/promises");
const path = require("node:path");

const { listMedia, listThemes } = require("./file-store.js");

function prepareEditorHtml(source) {
  let html = source
    .replace(/(?:\.\.\/|\.\/|\/)?editor\/editor\.css/g, "./editor/editor.css")
    .replace(/(?:\.\.\/|\.\/|\/)?editor\/editor\.js/g, "./editor/editor.js")
    .replace(/(?:\.\.\/|\.\/|\/)?editor\/quiz-settings\.mjs/g, "./editor/quiz-settings.mjs");
  const marker = '<meta name="editor-backend" content="static">';
  html = html.replace(/<meta\s+name=["']editor-backend["'][^>]*>/i, marker);
  if (!html.includes(marker)) {
    html = html.replace(/<head\b[^>]*>/i, (match) => `${match}${marker}`);
    if (!html.includes(marker)) html = `${marker}${html}`;
  }
  return html;
}

async function buildEditorBundle(sourcePath, outputPath) {
  const { rollup } = await import("rollup");
  const { nodeResolve } = await import("@rollup/plugin-node-resolve");
  const bundle = await rollup({ input: sourcePath, plugins: [nodeResolve()] });
  try {
    await bundle.write({ file: outputPath, format: "es", sourcemap: false });
  } finally {
    await bundle.close();
  }
}

async function buildEditorArtifacts(rootDir) {
  const sourceDir = path.join(rootDir, "editor", "public");
  const outputDir = path.join(rootDir, "editor");
  await fs.mkdir(outputDir, { recursive: true });

  const template = await fs.readFile(path.join(sourceDir, "index.html"), "utf8");
  await fs.writeFile(path.join(rootDir, "editor.html"), prepareEditorHtml(template), "utf8");
  await buildEditorBundle(
    path.join(sourceDir, "editor.js"),
    path.join(outputDir, "editor.js"),
  );
  await fs.copyFile(path.join(sourceDir, "editor.css"), path.join(outputDir, "editor.css"));
  await fs.copyFile(
    path.join(sourceDir, "quiz-settings.mjs"),
    path.join(outputDir, "quiz-settings.mjs"),
  );

  const [media, themes] = await Promise.all([listMedia(rootDir), listThemes(rootDir)]);
  const mediaManifestPath = path.join(outputDir, "media-manifest.json");
  const themeManifestPath = path.join(outputDir, "theme-manifest.json");
  await fs.writeFile(mediaManifestPath, `${JSON.stringify({ files: media }, null, 2)}\n`, "utf8");
  await fs.writeFile(themeManifestPath, `${JSON.stringify({ files: themes }, null, 2)}\n`, "utf8");

  return {
    editorHtmlPath: path.join(rootDir, "editor.html"),
    mediaManifestPath,
    themeManifestPath,
  };
}

module.exports = { buildEditorArtifacts, prepareEditorHtml };
