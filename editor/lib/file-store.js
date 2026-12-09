const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");

const MEDIA_EXTENSIONS = new Set([
  ".aac",
  ".avif",
  ".flac",
  ".gif",
  ".jpeg",
  ".jpg",
  ".m4a",
  ".mkv",
  ".mov",
  ".mp3",
  ".mp4",
  ".ogg",
  ".png",
  ".svg",
  ".wav",
  ".webm",
  ".webp",
]);

function assertInside(rootDir, candidatePath) {
  const root = path.resolve(rootDir);
  const candidate = path.resolve(candidatePath);
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`))
    throw new Error("Path is outside allowed directory");
  return candidate;
}

function isMediaFile(relativePath) {
  return MEDIA_EXTENSIONS.has(path.extname(relativePath).toLowerCase());
}

async function listMedia(rootDir) {
  const mediaDir = path.join(rootDir, "media");
  const files = [];
  async function visit(directory) {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(entryPath);
      if (entry.isFile()) {
        const relativePath = path.relative(rootDir, entryPath).split(path.sep).join("/");
        if (isMediaFile(relativePath)) files.push(relativePath);
      }
    }
  }
  await visit(mediaDir);
  return files.sort((a, b) => a.localeCompare(b));
}

async function listThemes(rootDir) {
  const themeDir = path.join(rootDir, "dist", "theme");
  const files = [];
  for (const entry of await fs.readdir(themeDir, { withFileTypes: true })) {
    if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== ".css")
      continue;
    files.push(
      path
        .relative(rootDir, path.join(themeDir, entry.name))
        .split(path.sep)
        .join("/"),
    );
  }
  return files.sort((a, b) => a.localeCompare(b));
}

async function writeMediaFile(rootDir, relativePath, readable) {
  const normalizedPath = relativePath.replaceAll("\\", "/");
  if (!normalizedPath.startsWith("media/") || !isMediaFile(normalizedPath))
    throw new Error("Only media files below media/ can be uploaded");
  const mediaRoot = assertInside(rootDir, path.join(rootDir, "media"));
  const filePath = assertInside(rootDir, path.join(rootDir, normalizedPath));
  if (!filePath.startsWith(`${mediaRoot}${path.sep}`))
    throw new Error("Media path is outside the media directory");
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await pipeline(readable, fsSync.createWriteStream(filePath));
  return normalizedPath;
}

function backupName(date) {
  return `index.html.bak-${date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "")}`;
}

async function writeDocumentWithBackup(
  rootDir,
  html,
  clock = () => new Date(),
) {
  const documentPath = assertInside(rootDir, path.join(rootDir, "index.html"));
  const backupPath = assertInside(
    rootDir,
    path.join(rootDir, backupName(clock())),
  );
  const temporaryPath = assertInside(
    rootDir,
    path.join(rootDir, `.index.html.${process.pid}.tmp`),
  );
  await fs.copyFile(documentPath, backupPath);
  await fs.writeFile(temporaryPath, html, "utf8");
  await fs.rename(temporaryPath, documentPath);
  return backupPath;
}

module.exports = {
  assertInside,
  isMediaFile,
  listMedia,
  listThemes,
  writeDocumentWithBackup,
  writeMediaFile,
};
