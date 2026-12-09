function parseSectionTree(markup) {
  const topLevel = [];
  const stack = [];
  const tokenPattern = /<!--[\s\S]*?-->|<(?:script|style|textarea)\b[^>]*>[\s\S]*?<\/(?:script|style|textarea)\s*>|<\/?section\b[^>]*>/gi;

  for (const match of markup.matchAll(tokenPattern)) {
    const tag = match[0];
    if (!/^<\/?section\b/i.test(tag)) continue;
    const start = match.index;
    if (!/^<\//.test(tag)) {
      stack.push({ start, children: [] });
      continue;
    }

    const opened = stack.pop();
    if (!opened) continue;
    const range = { start: opened.start, end: start + tag.length, closeStart: start };
    if (stack.length === 0) {
      topLevel.push({ ...range, children: opened.children });
    } else if (stack.length === 1) {
      stack[0].children.push(range);
    }
  }

  return topLevel.sort((a, b) => a.start - b.start);
}

function slideLayout(markup) {
  const topLevel = parseSectionTree(markup);
  if (topLevel.length === 1) {
    return { slides: topLevel[0].children, container: topLevel[0] };
  }
  return { slides: topLevel, container: null };
}

function withMarkup(markup, ranges) {
  return ranges.map((range) => ({ ...range, t: markup.slice(range.start, range.end) }));
}

function slideRanges(markup) {
  const { slides } = slideLayout(markup);
  return withMarkup(markup, slides);
}

function insertSlideAt(roundMarkup, slideMarkup, index) {
  const { slides, container } = slideLayout(roundMarkup);
  if (typeof slideMarkup !== "string") return roundMarkup;

  const position = Math.max(0, Math.min(Number(index) || 0, slides.length));
  const insertionPoint =
    position < slides.length
      ? slides[position].start
      : container?.closeStart ?? slides[slides.length - 1]?.end ?? roundMarkup.length;
  return `${roundMarkup.slice(0, insertionPoint)}${slideMarkup}${roundMarkup.slice(insertionPoint)}`;
}

function moveSlide(roundMarkup, fromIndex, toIndex) {
  const { slides } = slideLayout(roundMarkup);
  if (slides.length < 2) return roundMarkup;

  const from = Number(fromIndex);
  const requestedTo = Number(toIndex);
  if (
    !Number.isInteger(from) ||
    from < 0 ||
    from >= slides.length ||
    !Number.isInteger(requestedTo)
  ) {
    return roundMarkup;
  }
  const to = Math.max(0, Math.min(requestedTo, slides.length - 1));
  if (from === to) return roundMarkup;

  const slideMarkup = withMarkup(roundMarkup, slides).map((range) => range.t);
  const gaps = slides
    .slice(0, -1)
    .map((slide, index) => roundMarkup.slice(slide.end, slides[index + 1].start));
  const moved = slideMarkup.splice(from, 1)[0];
  slideMarkup.splice(to, 0, moved);
  const prefix = roundMarkup.slice(0, slides[0].start);
  const suffix = roundMarkup.slice(slides[slides.length - 1].end);
  const reordered = slideMarkup.map((slide, index) => `${slide}${gaps[index] || ""}`).join("");
  return `${prefix}${reordered}${suffix}`;
}

const MARKERS = {
  browserTitle: [
    "<!-- quiz-editor:browser-title:start -->",
    "<!-- quiz-editor:browser-title:end -->",
  ],
  theme: [
    "<!-- quiz-editor:theme:start -->",
    "<!-- quiz-editor:theme:end -->",
  ],
  cover: [
    "<!-- quiz-editor:cover:start -->",
    "<!-- quiz-editor:cover:end -->",
  ],
  title: [
    "<!-- quiz-editor:title:start -->",
    "<!-- quiz-editor:title:end -->",
  ],
  roundList: [
    "<!-- quiz-editor:round-list:start -->",
    "<!-- quiz-editor:round-list:end -->",
  ],
  rounds: [
    "<!-- quiz-editor:rounds:start -->",
    "<!-- quiz-editor:rounds:end -->",
  ],
};

const ROUND_PATTERN =
  /<!-- quiz-editor:round id="([^"]+)" name="([^"]*)":start -->([\s\S]*?)<!-- quiz-editor:round:end -->/g;

class QuizSettingsError extends Error {
  constructor(message) {
    super(message);
    this.name = "QuizSettingsError";
  }
}

function escapeHtml$1(value) {
  return String(value).replace(/[&<>"']/g, (character) =>
    ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character],
  );
}

function decodeHtml(value) {
  return String(value)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function textContent(value) {
  return decodeHtml(String(value).replace(/<[^>]*>/g, "")).trim();
}

function markerIndexes(html, marker) {
  const indexes = [];
  let from = 0;
  while (true) {
    const index = html.indexOf(marker, from);
    if (index < 0) return indexes;
    indexes.push(index);
    from = index + marker.length;
  }
}

function readRange(html, name) {
  const [start, end] = MARKERS[name];
  const starts = markerIndexes(html, start);
  const ends = markerIndexes(html, end);
  const startIndex = starts[0] ?? -1;
  const endIndex = ends[0] ?? -1;
  if (
    starts.length !== 1 ||
    ends.length !== 1 ||
    startIndex < 0 ||
    endIndex < 0 ||
    startIndex >= endIndex
  )
    throw new QuizSettingsError(`Missing or invalid quiz-editor ${name} marker`);
  return {
    start,
    end,
    startIndex,
    endIndex,
    contents: html.slice(startIndex + start.length, endIndex),
  };
}

function replaceRange(html, name, contents) {
  const range = readRange(html, name);
  return `${html.slice(0, range.startIndex + range.start.length)}${contents}${html.slice(range.endIndex)}`;
}

function replaceElementText(contents, tagName, value, name) {
  const pattern = new RegExp(
    `(<${tagName}\\b[^>]*>)[\\s\\S]*?(<\\/${tagName}>)`,
    "i",
  );
  if (!pattern.test(contents))
    throw new QuizSettingsError(`Missing ${tagName} in quiz-editor ${name} marker`);
  return contents.replace(
    pattern,
    (_match, opening, closing) => `${opening}${escapeHtml$1(value)}${closing}`,
  );
}

function replaceThemeHref(contents, themeHref) {
  if (!/^dist\/theme\/[^/\\]+\.css$/i.test(String(themeHref)))
    throw new QuizSettingsError("Theme must be a dist/theme/*.css file");
  const linkPattern = /<link\b[^>]*>/i;
  const link = contents.match(linkPattern)?.[0];
  if (!link || !/\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["']/i.test(link))
    throw new QuizSettingsError("Missing theme stylesheet link");
  const hrefPattern = /(\bhref\s*=\s*["'])[^"']*(["'])/i;
  if (!hrefPattern.test(link))
    throw new QuizSettingsError("Missing theme stylesheet href");
  return contents.replace(linkPattern, (currentLink) =>
    currentLink.replace(
      hrefPattern,
      (_match, opening, closing) => `${opening}${escapeHtml$1(themeHref)}${closing}`,
    ),
  );
}

function readElementText(contents, tagName, name) {
  const pattern = new RegExp(
    `<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`,
    "i",
  );
  const match = contents.match(pattern);
  if (!match)
    throw new QuizSettingsError(`Missing ${tagName} in quiz-editor ${name} marker`);
  return textContent(match[1]);
}

function readThemeHref(contents) {
  const link = contents.match(/<link\b[^>]*>/i)?.[0];
  if (!link || !/\brel\s*=\s*["'][^"']*\bstylesheet\b[^"']*["']/i.test(link))
    throw new QuizSettingsError("Missing or invalid Reveal theme stylesheet link");
  const match = link.match(/\bhref\s*=\s*["']([^"']+)["']/i);
  if (!match || !/^dist\/theme\/[^/\\]+\.css$/i.test(match[1]))
    throw new QuizSettingsError("Missing or invalid Reveal theme stylesheet");
  return match[1];
}

function readCover(contents) {
  const matches = [...contents.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  if (matches.length !== 2)
    throw new QuizSettingsError("Cover marker must contain two h1 elements");
  return {
    primary: textContent(matches[0][1]),
    secondary: textContent(matches[1][1]),
  };
}

function readAudioSource(html) {
  const audio = String(html).match(/<audio\b[^>]*\bid\s*=\s*["']audioplayer["'][^>]*>/i)?.[0];
  return audio?.match(/\bsrc\s*=\s*["']([^"']*)["']/i)?.[1] ?? "";
}

function replaceAudioSource(html, audioSource) {
  const audioPattern = /<audio\b[^>]*\bid\s*=\s*["']audioplayer["'][^>]*>/i;
  if (!audioPattern.test(html)) return html;
  const source = escapeHtml$1(audioSource);
  return html.replace(audioPattern, (tag) => {
    const srcPattern = /(\bsrc\s*=\s*["'])[^"']*(["'])/i;
    if (srcPattern.test(tag))
      return tag.replace(srcPattern, (_match, opening, closing) => `${opening}${source}${closing}`);
    return tag.replace(/>$/, ` src="${source}">`);
  });
}

function readQuizSettings(html) {
  const browserTitle = readRange(html, "browserTitle");
  const theme = readRange(html, "theme");
  const cover = readRange(html, "cover");
  const title = readRange(html, "title");
  return {
    quizTitle: readElementText(title.contents, "h2", "title"),
    browserTitle: readElementText(browserTitle.contents, "title", "browserTitle"),
    themeHref: readThemeHref(theme.contents),
    cover: readCover(cover.contents),
    audioSrc: readAudioSource(html),
  };
}

function applyQuizSettings(html, settings) {
  const values = {
    quizTitle: settings?.quizTitle ?? "",
    browserTitle: settings?.browserTitle ?? "",
    themeHref: settings?.themeHref ?? "",
    cover: {
      primary: settings?.cover?.primary ?? "",
      secondary: settings?.cover?.secondary ?? "",
    },
    audioSrc: settings?.audioSrc ?? "",
  };

  let result = html;
  const title = readRange(result, "title");
  result = replaceRange(
    result,
    "title",
    replaceElementText(title.contents, "h2", values.quizTitle, "title"),
  );
  const browserTitle = readRange(result, "browserTitle");
  result = replaceRange(
    result,
    "browserTitle",
    replaceElementText(
      browserTitle.contents,
      "title",
      values.browserTitle,
      "browserTitle",
    ),
  );
  const theme = readRange(result, "theme");
  result = replaceRange(
    result,
    "theme",
    replaceThemeHref(theme.contents, values.themeHref),
  );
  const cover = readRange(result, "cover");
  let coverContents = cover.contents;
  const headingPattern = /(<h1\b[^>]*>)[\s\S]*?(<\/h1>)/gi;
  const headingMatches = [...coverContents.matchAll(headingPattern)];
  if (headingMatches.length !== 2)
    throw new QuizSettingsError("Cover marker must contain two h1 elements");
  let headingIndex = 0;
  coverContents = coverContents.replace(headingPattern, (full, opening, closing) => {
    const value = headingIndex++ === 0 ? values.cover.primary : values.cover.secondary;
    return `${opening}${escapeHtml$1(value)}${closing}`;
  });
  result = replaceRange(result, "cover", coverContents);
  return replaceAudioSource(result, values.audioSrc);
}

function decodeRoundName(encodedName) {
  try {
    return decodeURIComponent(encodedName);
  } catch (error) {
    throw new QuizSettingsError(`Invalid encoded round name: ${error.message}`);
  }
}

function parseRounds(contents) {
  const rounds = [];
  for (const match of contents.matchAll(ROUND_PATTERN)) {
    rounds.push({
      id: match[1],
      name: decodeRoundName(match[2]),
      full: match[0],
    });
  }
  return rounds;
}

function readRounds(html) {
  return parseRounds(readRange(html, "rounds").contents);
}

function replaceRoundInDocument(html, roundId, updater) {
  const roundsRange = readRange(html, "rounds");
  let matches = 0;
  const updatedContents = roundsRange.contents.replace(
    ROUND_PATTERN,
    (full, id, encoded, inner) => {
      if (id !== String(roundId)) return full;
      matches += 1;
      if (matches > 1) return full;
      return updater({ full, id, encoded, inner });
    },
  );
  if (matches === 0) throw new QuizSettingsError(`Round ${roundId} was not found`);
  if (matches > 1) throw new QuizSettingsError(`Round ${roundId} is duplicated`);
  return replaceRange(html, "rounds", updatedContents);
}

function firstSlideRange(markup, expectedName = "") {
  const slides = slideRanges(markup);
  const expected = String(expectedName).trim();
  const namedIntro = expected
    ? slides.find(({ t }) => {
        const visible = t.replace(/<!--[\s\S]*?-->/g, "");
        const heading = visible.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
        return heading && textContent(heading[1]) === expected;
      })
    : null;
  const intro = namedIntro || slides[0];
  if (!intro) throw new QuizSettingsError("Round does not contain a complete intro slide");
  return { start: intro.start, end: intro.end };
}

function replaceIntroHeading(inner, name, expectedName = "") {
  const intro = firstSlideRange(inner, expectedName);
  const introHtml = inner.slice(intro.start, intro.end);
  const updatedIntro = replaceElementText(introHtml, "h1", name, "round intro");
  return `${inner.slice(0, intro.start)}${updatedIntro}${inner.slice(intro.end)}`;
}

function roundBlock(id, encodedName, inner) {
  return `<!-- quiz-editor:round id="${id}" name="${encodedName}":start -->${inner}<!-- quiz-editor:round:end -->`;
}

function syncRoundList(contents, rounds) {
  const itemPattern = /<h3\b[^>]*>[\s\S]*?<\/h3>/gi;
  let index = 0;
  let result = contents.replace(itemPattern, (full) => {
    if (index >= rounds.length) return full;
    const opening = full.match(/<h3\b[^>]*>/i)[0];
    return `${opening}${index + 1}. ${escapeHtml$1(rounds[index++].name)}</h3>`;
  });
  if (index < rounds.length) {
    const opening =
      contents.match(/<h3\b[^>]*>/i)?.[0] || "<h3>";
    const indentation = contents.match(/^[ \t]*(?=<h3\b)/im)?.[0] || "";
    const missing = rounds
      .slice(index)
      .map(
        (round, offset) =>
          `${indentation}${opening}${index + offset + 1}. ${escapeHtml$1(round.name)}</h3>`,
      )
      .join("\n");
    result = `${result}\n${missing}`;
  }
  return result;
}

function syncRoundListRegion(html) {
  const rounds = readRounds(html);
  const roundList = readRange(html, "roundList");
  return replaceRange(html, "roundList", syncRoundList(roundList.contents, rounds));
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function setOpeningAttribute(opening, name, value) {
  const pattern = new RegExp(
    `(\\s${escapeRegExp(name)})(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+))?`,
    "i",
  );
  const serialized = ` ${name}="${escapeHtml$1(value)}"`;
  if (pattern.test(opening)) return opening.replace(pattern, () => serialized);
  return opening.replace(/>$/, `${serialized}>`);
}

function updateRoundBlock({ id, encoded, inner }, settings) {
  const root = inner.match(/<section\b[^>]*>/i);
  if (!root) throw new QuizSettingsError(`Round ${id} has no root section`);
  let opening = root[0];
  opening = setOpeningAttribute(opening, "data-quiz-media-folder", settings.folder ?? "");
  opening = setOpeningAttribute(opening, "data-question-count", settings.count ?? "");
  if (settings.seconds !== undefined && String(settings.seconds).trim())
    opening = setOpeningAttribute(
      opening,
      "data-autoslide",
      Number.parseInt(settings.seconds, 10) * 1000,
    );
  let updatedInner = `${inner.slice(0, root.index)}${opening}${inner.slice(root.index + root[0].length)}`;
  const name = String(settings.name ?? decodeRoundName(encoded));
  updatedInner = replaceIntroHeading(updatedInner, name, decodeRoundName(encoded));
  return roundBlock(id, encodeURIComponent(name), updatedInner);
}

function updateRoundSettings(html, roundId, settings) {
  const result = replaceRoundInDocument(html, roundId, (round) =>
    updateRoundBlock(round, settings),
  );
  return syncRoundListRegion(result);
}

function syncRoundPresentation(html, roundId, name) {
  const result = replaceRoundInDocument(html, roundId, ({ id, encoded, inner }) =>
    roundBlock(
      id,
      encodeURIComponent(String(name)),
      replaceIntroHeading(inner, name, decodeRoundName(encoded)),
    ),
  );
  return syncRoundListRegion(result);
}

const MEDIA_ROOT = "media/";

class StaticEditorPersistenceError extends Error {
  constructor(message = "Save is unavailable in static mode") {
    super(message);
    this.name = "StaticEditorPersistenceError";
  }
}

class MediaUploadCancelledError extends Error {
  constructor(path) {
    super(`Replacing media was cancelled: ${path}`);
    this.name = "MediaUploadCancelledError";
    this.path = path;
  }
}

function normalizeMediaPath(value) {
  const normalized = String(value || "").replaceAll("\\", "/").replace(/^\.\//, "");
  const path = normalized.split(/[?#]/, 1)[0];
  if (!path.startsWith(MEDIA_ROOT) || path.includes(".."))
    throw new Error("Media path must stay below media/");
  return normalized;
}

function sortUnique(values) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function assertResponse(response, url) {
  if (!response?.ok) throw new Error(`Request failed (${response?.status || 0}): ${url}`);
  return response;
}

function createEditorDataSource({
  backend = "static",
  fetchImpl = globalThis.fetch,
  baseUrl = typeof document === "undefined" ? "http://127.0.0.1/editor.html" : document.baseURI,
  createObjectURL = (file) => URL.createObjectURL(file),
  confirmReplace = () => true,
  storage,
} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("fetch is required");
  let persistentStorage = storage;
  if (storage === undefined) {
    try {
      persistentStorage = globalThis.localStorage;
    } catch {
      persistentStorage = null;
    }
  }
  const projectKey = encodeURIComponent(new URL("./index.html", baseUrl).href);
  const documentStorageKey = `quiz-editor:${projectKey}:document`;
  const mediaStorageKey = `quiz-editor:${projectKey}:media`;
  const uploaded = new Map();
  const previewUrls = new Map();
  let knownMedia = [];
  let mediaLoaded = false;
  let storageHydrated = false;
  const resolveStatic = (relativePath) => new URL(relativePath, baseUrl).href;

  function hydrateStorage() {
    if (storageHydrated || backend !== "static") return;
    storageHydrated = true;
    if (!persistentStorage) return;
    try {
      const savedMedia = persistentStorage.getItem(mediaStorageKey);
      if (!savedMedia) return;
      for (const [path, record] of JSON.parse(savedMedia)) {
        uploaded.set(path, new Blob([base64ToBytes(record.data)], { type: record.type || "application/octet-stream" }));
      }
    } catch {
      uploaded.clear();
    }
  }

  async function persistMedia() {
    const records = [];
    for (const [path, file] of uploaded) {
      records.push([
        path,
        {
          type: file.type || "application/octet-stream",
          data: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
        },
      ]);
    }
    persistentStorage.setItem(mediaStorageKey, JSON.stringify(records));
  }

  async function json(url, options) {
    const response = await assertResponse(await fetchImpl(url, options), url);
    return response.json();
  }

  async function loadDocument() {
    if (backend === "server") return (await json("/api/document")).html;
    hydrateStorage();
    if (persistentStorage) {
      const savedDocument = persistentStorage.getItem(documentStorageKey);
      if (savedDocument !== null) return savedDocument;
    }
    const response = await assertResponse(await fetchImpl(resolveStatic("./index.html")), "./index.html");
    return response.text();
  }

  async function listMedia() {
    hydrateStorage();
    const values = backend === "server"
      ? (await json("/api/media")).files
      : (await json(resolveStatic("./editor/media-manifest.json"))).files;
    knownMedia = sortUnique(values);
    mediaLoaded = true;
    return sortUnique([...knownMedia, ...uploaded.keys()]);
  }

  async function listThemes() {
    return backend === "server"
      ? (await json("/api/themes")).files
      : (await json(resolveStatic("./editor/theme-manifest.json"))).files;
  }

  async function saveDocument(html) {
    if (backend !== "server") {
      hydrateStorage();
      if (!persistentStorage)
        throw new StaticEditorPersistenceError("Save is unavailable because localStorage is unavailable in static mode");
      try {
        persistentStorage.setItem(documentStorageKey, html);
        await persistMedia();
        return { saved: "localStorage" };
      } catch (error) {
        throw new StaticEditorPersistenceError(`Could not save to localStorage: ${error.message}`);
      }
    }
    return json("/api/document", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ html }),
    });
  }

  async function uploadMedia(relativePath, file) {
    const path = normalizeMediaPath(relativePath);
    if (!mediaLoaded) await listMedia();
    if ((knownMedia.includes(path) || uploaded.has(path)) && !(await confirmReplace(path)))
      throw new MediaUploadCancelledError(path);
    if (backend === "server") {
      const payload = await json(`/api/media?path=${encodeURIComponent(path)}`, {
        method: "PUT",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      });
      knownMedia = sortUnique([...knownMedia, payload.path || path]);
      mediaLoaded = true;
      return payload;
    }
    uploaded.set(path, file);
    knownMedia = sortUnique([...knownMedia, path]);
    mediaLoaded = true;
    const oldPreviewUrl = previewUrls.get(path);
    if (oldPreviewUrl) {
      URL.revokeObjectURL?.(oldPreviewUrl);
      previewUrls.delete(path);
    }
    return { path };
  }

  async function readMedia(relativePath) {
    hydrateStorage();
    const path = normalizeMediaPath(relativePath);
    const file = uploaded.get(path);
    if (file) return new Uint8Array(await file.arrayBuffer());
    const url = backend === "server" ? `/${path}` : resolveStatic(`./${path}`);
    const response = await assertResponse(await fetchImpl(url), url);
    return new Uint8Array(await response.arrayBuffer());
  }

  function previewUrl(relativePath) {
    hydrateStorage();
    const path = normalizeMediaPath(relativePath);
    const lookupPath = path.split(/[?#]/, 1)[0];
    const file = uploaded.get(lookupPath);
    if (file) {
      if (!previewUrls.has(lookupPath)) previewUrls.set(lookupPath, createObjectURL(file));
      return previewUrls.get(lookupPath);
    }
    return backend === "server" ? `/${path}` : resolveStatic(`./${path}`);
  }

  function storedMediaPath(value) {
    const raw = String(value || "").trim().replaceAll("\\", "/");
    if (!raw) return null;
    for (const [path, previewUrlValue] of previewUrls) {
      if (previewUrlValue === raw) return path;
    }
    if (raw.startsWith(`./${MEDIA_ROOT}`) || raw.startsWith(MEDIA_ROOT)) {
      return raw.replace(/^\.\//, "").split(/[?#]/, 1)[0];
    }
    if (raw.startsWith("/media/")) return decodeURIComponent(raw.split(/[?#]/, 1)[0].slice(1));
    try {
      const absolute = new URL(raw, baseUrl);
      const baseDirectory = new URL("./", baseUrl);
      const basePath = baseDirectory.pathname.endsWith("/")
        ? baseDirectory.pathname
        : `${baseDirectory.pathname}/`;
      let path = absolute.pathname.startsWith(basePath)
        ? absolute.pathname.slice(basePath.length)
        : null;
      if (!path && absolute.pathname.startsWith("/media/")) path = absolute.pathname.slice(1);
      if (!path?.startsWith(MEDIA_ROOT)) return null;
      return decodeURIComponent(path);
    } catch {
      return null;
    }
  }

  return {
    backend,
    supportsPersistence: backend === "server" || Boolean(persistentStorage),
    loadDocument,
    listMedia,
    listThemes,
    saveDocument,
    uploadMedia,
    readMedia,
    previewUrl,
    storedMediaPath,
  };
}

// DEFLATE is a complex format; to read this code, you should probably check the RFC first:
// https://tools.ietf.org/html/rfc1951
// You may also wish to take a look at the guide I made about this program:
// https://gist.github.com/101arrowz/253f31eb5abc3d9275ab943003ffecad
// Some of the following code is similar to that of UZIP.js:
// https://github.com/photopea/UZIP.js
// However, the vast majority of the codebase has diverged from UZIP.js to increase performance and reduce bundle size.
// Sometimes 0 will appear where -1 would be more appropriate. This is because using a uint
// is better for memory in most engines (I *think*).

// aliases for shorter compressed code (most minifers don't do this)
var u8 = Uint8Array, u16 = Uint16Array, i32 = Int32Array;
// fixed length extra bits
var fleb = new u8([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0, /* unused */ 0, 0, /* impossible */ 0]);
// fixed distance extra bits
var fdeb = new u8([0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, /* unused */ 0, 0]);
// code length index map
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
// get base, reverse index map from extra bits
var freb = function (eb, start) {
    var b = new u16(31);
    for (var i = 0; i < 31; ++i) {
        b[i] = start += 1 << eb[i - 1];
    }
    // numbers here are at max 18 bits
    var r = new i32(b[30]);
    for (var i = 1; i < 30; ++i) {
        for (var j = b[i]; j < b[i + 1]; ++j) {
            r[j] = ((j - b[i]) << 5) | i;
        }
    }
    return { b: b, r: r };
};
var _a = freb(fleb, 2), fl = _a.b, revfl = _a.r;
// we can ignore the fact that the other numbers are wrong; they never happen anyway
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0), revfd = _b.r;
// map of value to reverse (assuming 16 bits)
var rev = new u16(32768);
for (var i = 0; i < 32768; ++i) {
    // reverse table algorithm from SO
    var x = ((i & 0xAAAA) >> 1) | ((i & 0x5555) << 1);
    x = ((x & 0xCCCC) >> 2) | ((x & 0x3333) << 2);
    x = ((x & 0xF0F0) >> 4) | ((x & 0x0F0F) << 4);
    rev[i] = (((x & 0xFF00) >> 8) | ((x & 0x00FF) << 8)) >> 1;
}
// create huffman tree from u8 "map": index -> code length for code index
// mb (max bits) must be at most 15
// TODO: optimize/split up?
var hMap = (function (cd, mb, r) {
    var s = cd.length;
    // index
    var i = 0;
    // u16 "map": index -> # of codes with bit length = index
    var l = new u16(mb);
    // length of cd must be 288 (total # of codes)
    for (; i < s; ++i) {
        if (cd[i])
            ++l[cd[i] - 1];
    }
    // u16 "map": index -> minimum code for bit length = index
    var le = new u16(mb);
    for (i = 1; i < mb; ++i) {
        le[i] = (le[i - 1] + l[i - 1]) << 1;
    }
    var co;
    if (r) {
        // u16 "map": index -> number of actual bits, symbol for code
        co = new u16(1 << mb);
        // bits to remove for reverser
        var rvb = 15 - mb;
        for (i = 0; i < s; ++i) {
            // ignore 0 lengths
            if (cd[i]) {
                // num encoding both symbol and bits read
                var sv = (i << 4) | cd[i];
                // free bits
                var r_1 = mb - cd[i];
                // start value
                var v = le[cd[i] - 1]++ << r_1;
                // m is end value
                for (var m = v | ((1 << r_1) - 1); v <= m; ++v) {
                    // every 16 bit value starting with the code yields the same result
                    co[rev[v] >> rvb] = sv;
                }
            }
        }
    }
    else {
        co = new u16(s);
        for (i = 0; i < s; ++i) {
            if (cd[i]) {
                co[i] = rev[le[cd[i] - 1]++] >> (15 - cd[i]);
            }
        }
    }
    return co;
});
// fixed length tree
var flt = new u8(288);
for (var i = 0; i < 144; ++i)
    flt[i] = 8;
for (var i = 144; i < 256; ++i)
    flt[i] = 9;
for (var i = 256; i < 280; ++i)
    flt[i] = 7;
for (var i = 280; i < 288; ++i)
    flt[i] = 8;
// fixed distance tree
var fdt = new u8(32);
for (var i = 0; i < 32; ++i)
    fdt[i] = 5;
// fixed length map
var flm = /*#__PURE__*/ hMap(flt, 9, 0);
// fixed distance map
var fdm = /*#__PURE__*/ hMap(fdt, 5, 0);
// get end of byte
var shft = function (p) { return ((p + 7) / 8) | 0; };
// typed array slice - allows garbage collector to free original reference,
// while being more compatible than .slice
var slc = function (v, s, e) {
    if (e == null || e > v.length)
        e = v.length;
    // can't use .constructor in case user-supplied
    return new u8(v.subarray(s, e));
};
// error codes
var ec = [
    'unexpected EOF',
    'invalid block type',
    'invalid length/literal',
    'invalid distance',
    'stream finished',
    'no stream handler',
    ,
    'no callback',
    'invalid UTF-8 data',
    'extra field too long',
    'date not in range 1980-2099',
    'filename too long',
    'stream finishing',
    'invalid zip data'
    // determined by unknown compression method
];
var err = function (ind, msg, nt) {
    var e = new Error(msg || ec[ind]);
    e.code = ind;
    if (Error.captureStackTrace)
        Error.captureStackTrace(e, err);
    if (!nt)
        throw e;
    return e;
};
// starting at p, write the minimum number of bits that can hold v to d
var wbits = function (d, p, v) {
    v <<= p & 7;
    var o = (p / 8) | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
};
// starting at p, write the minimum number of bits (>8) that can hold v to d
var wbits16 = function (d, p, v) {
    v <<= p & 7;
    var o = (p / 8) | 0;
    d[o] |= v;
    d[o + 1] |= v >> 8;
    d[o + 2] |= v >> 16;
};
// creates code lengths from a frequency table
var hTree = function (d, mb) {
    // Need extra info to make a tree
    var t = [];
    for (var i = 0; i < d.length; ++i) {
        if (d[i])
            t.push({ s: i, f: d[i] });
    }
    var s = t.length;
    var t2 = t.slice();
    if (!s)
        return { t: et, l: 0 };
    if (s == 1) {
        var v = new u8(t[0].s + 1);
        v[t[0].s] = 1;
        return { t: v, l: 1 };
    }
    t.sort(function (a, b) { return a.f - b.f; });
    // after i2 reaches last ind, will be stopped
    // freq must be greater than largest possible number of symbols
    t.push({ s: -1, f: 25001 });
    var l = t[0], r = t[1], i0 = 0, i1 = 1, i2 = 2;
    t[0] = { s: -1, f: l.f + r.f, l: l, r: r };
    // efficient algorithm from UZIP.js
    // i0 is lookbehind, i2 is lookahead - after processing two low-freq
    // symbols that combined have high freq, will start processing i2 (high-freq,
    // non-composite) symbols instead
    // see https://reddit.com/r/photopea/comments/ikekht/uzipjs_questions/
    while (i1 != s - 1) {
        l = t[t[i0].f < t[i2].f ? i0++ : i2++];
        r = t[i0 != i1 && t[i0].f < t[i2].f ? i0++ : i2++];
        t[i1++] = { s: -1, f: l.f + r.f, l: l, r: r };
    }
    var maxSym = t2[0].s;
    for (var i = 1; i < s; ++i) {
        if (t2[i].s > maxSym)
            maxSym = t2[i].s;
    }
    // code lengths
    var tr = new u16(maxSym + 1);
    // max bits in tree
    var mbt = ln(t[i1 - 1], tr, 0);
    if (mbt > mb) {
        // more algorithms from UZIP.js
        // TODO: find out how this code works (debt)
        //  ind    debt
        var i = 0, dt = 0;
        //    left            cost
        var lft = mbt - mb, cst = 1 << lft;
        t2.sort(function (a, b) { return tr[b.s] - tr[a.s] || a.f - b.f; });
        for (; i < s; ++i) {
            var i2_1 = t2[i].s;
            if (tr[i2_1] > mb) {
                dt += cst - (1 << (mbt - tr[i2_1]));
                tr[i2_1] = mb;
            }
            else
                break;
        }
        dt >>= lft;
        while (dt > 0) {
            var i2_2 = t2[i].s;
            if (tr[i2_2] < mb)
                dt -= 1 << (mb - tr[i2_2]++ - 1);
            else
                ++i;
        }
        for (; i >= 0 && dt; --i) {
            var i2_3 = t2[i].s;
            if (tr[i2_3] == mb) {
                --tr[i2_3];
                ++dt;
            }
        }
        mbt = mb;
    }
    return { t: new u8(tr), l: mbt };
};
// get the max length and assign length codes
var ln = function (n, l, d) {
    return n.s == -1
        ? Math.max(ln(n.l, l, d + 1), ln(n.r, l, d + 1))
        : (l[n.s] = d);
};
// length codes generation
var lc = function (c) {
    var s = c.length;
    // Note that the semicolon was intentional
    while (s && !c[--s])
        ;
    var cl = new u16(++s);
    //  ind      num         streak
    var cli = 0, cln = c[0], cls = 1;
    var w = function (v) { cl[cli++] = v; };
    for (var i = 1; i <= s; ++i) {
        if (c[i] == cln && i != s)
            ++cls;
        else {
            if (!cln && cls > 2) {
                for (; cls > 138; cls -= 138)
                    w(32754);
                if (cls > 2) {
                    w(cls > 10 ? ((cls - 11) << 5) | 28690 : ((cls - 3) << 5) | 12305);
                    cls = 0;
                }
            }
            else if (cls > 3) {
                w(cln), --cls;
                for (; cls > 6; cls -= 6)
                    w(8304);
                if (cls > 2)
                    w(((cls - 3) << 5) | 8208), cls = 0;
            }
            while (cls--)
                w(cln);
            cls = 1;
            cln = c[i];
        }
    }
    return { c: cl.subarray(0, cli), n: s };
};
// calculate the length of output from tree, code lengths
var clen = function (cf, cl) {
    var l = 0;
    for (var i = 0; i < cl.length; ++i)
        l += cf[i] * cl[i];
    return l;
};
// writes a fixed block
// returns the new bit pos
var wfblk = function (out, pos, dat) {
    // no need to write 00 as type: TypedArray defaults to 0
    var s = dat.length;
    var o = shft(pos + 2);
    out[o] = s & 255;
    out[o + 1] = s >> 8;
    out[o + 2] = out[o] ^ 255;
    out[o + 3] = out[o + 1] ^ 255;
    for (var i = 0; i < s; ++i)
        out[o + i + 4] = dat[i];
    return (o + 4 + s) * 8;
};
// writes a block
var wblk = function (dat, out, final, syms, lf, df, eb, li, bs, bl, p) {
    wbits(out, p++, final);
    ++lf[256];
    var _a = hTree(lf, 15), dlt = _a.t, mlb = _a.l;
    var _b = hTree(df, 15), ddt = _b.t, mdb = _b.l;
    var _c = lc(dlt), lclt = _c.c, nlc = _c.n;
    var _d = lc(ddt), lcdt = _d.c, ndc = _d.n;
    var lcfreq = new u16(19);
    for (var i = 0; i < lclt.length; ++i)
        ++lcfreq[lclt[i] & 31];
    for (var i = 0; i < lcdt.length; ++i)
        ++lcfreq[lcdt[i] & 31];
    var _e = hTree(lcfreq, 7), lct = _e.t, mlcb = _e.l;
    var nlcc = 19;
    for (; nlcc > 4 && !lct[clim[nlcc - 1]]; --nlcc)
        ;
    var flen = (bl + 5) << 3;
    var ftlen = clen(lf, flt) + clen(df, fdt) + eb;
    var dtlen = clen(lf, dlt) + clen(df, ddt) + eb + 14 + 3 * nlcc + clen(lcfreq, lct) + 2 * lcfreq[16] + 3 * lcfreq[17] + 7 * lcfreq[18];
    if (bs >= 0 && flen <= ftlen && flen <= dtlen)
        return wfblk(out, p, dat.subarray(bs, bs + bl));
    var lm, ll, dm, dl;
    wbits(out, p, 1 + (dtlen < ftlen)), p += 2;
    if (dtlen < ftlen) {
        lm = hMap(dlt, mlb, 0), ll = dlt, dm = hMap(ddt, mdb, 0), dl = ddt;
        var llm = hMap(lct, mlcb, 0);
        wbits(out, p, nlc - 257);
        wbits(out, p + 5, ndc - 1);
        wbits(out, p + 10, nlcc - 4);
        p += 14;
        for (var i = 0; i < nlcc; ++i)
            wbits(out, p + 3 * i, lct[clim[i]]);
        p += 3 * nlcc;
        var lcts = [lclt, lcdt];
        for (var it = 0; it < 2; ++it) {
            var clct = lcts[it];
            for (var i = 0; i < clct.length; ++i) {
                var len = clct[i] & 31;
                wbits(out, p, llm[len]), p += lct[len];
                if (len > 15)
                    wbits(out, p, (clct[i] >> 5) & 127), p += clct[i] >> 12;
            }
        }
    }
    else {
        lm = flm, ll = flt, dm = fdm, dl = fdt;
    }
    for (var i = 0; i < li; ++i) {
        var sym = syms[i];
        if (sym > 255) {
            var len = (sym >> 18) & 31;
            wbits16(out, p, lm[len + 257]), p += ll[len + 257];
            if (len > 7)
                wbits(out, p, (sym >> 23) & 31), p += fleb[len];
            var dst = sym & 31;
            wbits16(out, p, dm[dst]), p += dl[dst];
            if (dst > 3)
                wbits16(out, p, (sym >> 5) & 8191), p += fdeb[dst];
        }
        else {
            wbits16(out, p, lm[sym]), p += ll[sym];
        }
    }
    wbits16(out, p, lm[256]);
    return p + ll[256];
};
// deflate options (nice << 13) | chain
var deo = /*#__PURE__*/ new i32([65540, 131080, 131088, 131104, 262176, 1048704, 1048832, 2114560, 2117632]);
// empty
var et = /*#__PURE__*/ new u8(0);
// compresses data into a raw DEFLATE buffer
var dflt = function (dat, lvl, plvl, pre, post, st) {
    var s = st.z || dat.length;
    var o = new u8(pre + s + 5 * (1 + Math.ceil(s / 7000)) + post);
    // writing to this writes to the output buffer
    var w = o.subarray(pre, o.length - post);
    var lst = st.l;
    var pos = (st.r || 0) & 7;
    if (lvl) {
        if (pos)
            w[0] = st.r >> 3;
        var opt = deo[lvl - 1];
        var n = opt >> 13, c = opt & 8191;
        var msk_1 = (1 << plvl) - 1;
        //    prev 2-byte val map    curr 2-byte val map
        var prev = st.p || new u16(32768), head = st.h || new u16(msk_1 + 1);
        var bs1_1 = Math.ceil(plvl / 3), bs2_1 = 2 * bs1_1;
        var hsh = function (i) { return (dat[i] ^ (dat[i + 1] << bs1_1) ^ (dat[i + 2] << bs2_1)) & msk_1; };
        // 24576 is an arbitrary number of maximum symbols per block
        // 424 buffer for last block
        var syms = new i32(25000);
        // length/literal freq   distance freq
        var lf = new u16(288), df = new u16(32);
        //  l/lcnt  exbits  index          l/lind  waitdx          blkpos
        var lc_1 = 0, eb = 0, i = st.i || 0, li = 0, wi = st.w || 0, bs = 0;
        for (; i + 2 < s; ++i) {
            // hash value
            var hv = hsh(i);
            // index mod 32768    previous index mod
            var imod = i & 32767, pimod = head[hv];
            prev[imod] = pimod;
            head[hv] = imod;
            // We always should modify head and prev, but only add symbols if
            // this data is not yet processed ("wait" for wait index)
            if (wi <= i) {
                // bytes remaining
                var rem = s - i;
                if ((lc_1 > 7000 || li > 24576) && (rem > 423 || !lst)) {
                    pos = wblk(dat, w, 0, syms, lf, df, eb, li, bs, i - bs, pos);
                    li = lc_1 = eb = 0, bs = i;
                    for (var j = 0; j < 286; ++j)
                        lf[j] = 0;
                    for (var j = 0; j < 30; ++j)
                        df[j] = 0;
                }
                //  len    dist   chain
                var l = 2, d = 0, ch_1 = c, dif = imod - pimod & 32767;
                if (rem > 2 && hv == hsh(i - dif)) {
                    var maxn = Math.min(n, rem) - 1;
                    var maxd = Math.min(32767, i);
                    // max possible length
                    // not capped at dif because decompressors implement "rolling" index population
                    var ml = Math.min(258, rem);
                    while (dif <= maxd && --ch_1 && imod != pimod) {
                        if (dat[i + l] == dat[i + l - dif]) {
                            var nl = 0;
                            for (; nl < ml && dat[i + nl] == dat[i + nl - dif]; ++nl)
                                ;
                            if (nl > l) {
                                l = nl, d = dif;
                                // break out early when we reach "nice" (we are satisfied enough)
                                if (nl > maxn)
                                    break;
                                // now, find the rarest 2-byte sequence within this
                                // length of literals and search for that instead.
                                // Much faster than just using the start
                                var mmd = Math.min(dif, nl - 2);
                                var md = 0;
                                for (var j = 0; j < mmd; ++j) {
                                    var ti = i - dif + j & 32767;
                                    var pti = prev[ti];
                                    var cd = ti - pti & 32767;
                                    if (cd > md)
                                        md = cd, pimod = ti;
                                }
                            }
                        }
                        // check the previous match
                        imod = pimod, pimod = prev[imod];
                        dif += imod - pimod & 32767;
                    }
                }
                // d will be nonzero only when a match was found
                if (d) {
                    // store both dist and len data in one int32
                    // Make sure this is recognized as a len/dist with 28th bit (2^28)
                    syms[li++] = 268435456 | (revfl[l] << 18) | revfd[d];
                    var lin = revfl[l] & 31, din = revfd[d] & 31;
                    eb += fleb[lin] + fdeb[din];
                    ++lf[257 + lin];
                    ++df[din];
                    wi = i + l;
                    ++lc_1;
                }
                else {
                    syms[li++] = dat[i];
                    ++lf[dat[i]];
                }
            }
        }
        for (i = Math.max(i, wi); i < s; ++i) {
            syms[li++] = dat[i];
            ++lf[dat[i]];
        }
        pos = wblk(dat, w, lst, syms, lf, df, eb, li, bs, i - bs, pos);
        if (!lst) {
            st.r = (pos & 7) | w[(pos / 8) | 0] << 3;
            // shft(pos) now 1 less if pos & 7 != 0
            pos -= 7;
            st.h = head, st.p = prev, st.i = i, st.w = wi;
        }
    }
    else {
        for (var i = st.w || 0; i < s + lst; i += 65535) {
            // end
            var e = i + 65535;
            if (e >= s) {
                // write final block
                w[(pos / 8) | 0] = lst;
                e = s;
            }
            pos = wfblk(w, pos + 1, dat.subarray(i, e));
        }
        st.i = s;
    }
    return slc(o, 0, pre + shft(pos) + post);
};
// CRC32 table
var crct = /*#__PURE__*/ (function () {
    var t = new Int32Array(256);
    for (var i = 0; i < 256; ++i) {
        var c = i, k = 9;
        while (--k)
            c = ((c & 1) && -306674912) ^ (c >>> 1);
        t[i] = c;
    }
    return t;
})();
// CRC32
var crc = function () {
    var c = -1;
    return {
        p: function (d) {
            // closures have awful performance
            var cr = c;
            for (var i = 0; i < d.length; ++i)
                cr = crct[(cr & 255) ^ d[i]] ^ (cr >>> 8);
            c = cr;
        },
        d: function () { return ~c; }
    };
};
// deflate with opts
var dopt = function (dat, opt, pre, post, st) {
    if (!st) {
        st = { l: 1 };
        if (opt.dictionary) {
            var dict = opt.dictionary.subarray(-32768);
            var newDat = new u8(dict.length + dat.length);
            newDat.set(dict);
            newDat.set(dat, dict.length);
            dat = newDat;
            st.w = dict.length;
        }
    }
    return dflt(dat, opt.level == null ? 6 : opt.level, opt.mem == null ? (st.l ? Math.ceil(Math.max(8, Math.min(13, Math.log(dat.length))) * 1.5) : 20) : (12 + opt.mem), pre, post, st);
};
// Walmart object spread
var mrg = function (a, b) {
    var o = {};
    for (var k in a)
        o[k] = a[k];
    for (var k in b)
        o[k] = b[k];
    return o;
};
// write bytes
var wbytes = function (d, b, v) {
    for (; v; ++b)
        d[b] = v, v >>>= 8;
};
/**
 * Compresses data with DEFLATE without any wrapper
 * @param data The data to compress
 * @param opts The compression options
 * @returns The deflated version of the data
 */
function deflateSync(data, opts) {
    return dopt(data, opts || {}, 0, 0);
}
// flatten a directory structure
var fltn = function (d, p, t, o) {
    for (var k in d) {
        var val = d[k], n = p + k, op = o;
        if (Array.isArray(val))
            op = mrg(o, val[1]), val = val[0];
        if (val instanceof u8)
            t[n] = [val, op];
        else {
            t[n += '/'] = [new u8(0), op];
            fltn(val, n, t, o);
        }
    }
};
// text encoder
var te = typeof TextEncoder != 'undefined' && /*#__PURE__*/ new TextEncoder();
// text decoder
var td = typeof TextDecoder != 'undefined' && /*#__PURE__*/ new TextDecoder();
// text decoder stream
var tds = 0;
try {
    td.decode(et, { stream: true });
    tds = 1;
}
catch (e) { }
/**
 * Converts a string into a Uint8Array for use with compression/decompression methods
 * @param str The string to encode
 * @param latin1 Whether or not to interpret the data as Latin-1. This should
 *               not need to be true unless decoding a binary string.
 * @returns The string encoded in UTF-8/Latin-1 binary
 */
function strToU8(str, latin1) {
    var i; 
    if (te)
        return te.encode(str);
    var l = str.length;
    var ar = new u8(str.length + (str.length >> 1));
    var ai = 0;
    var w = function (v) { ar[ai++] = v; };
    for (var i = 0; i < l; ++i) {
        if (ai + 5 > ar.length) {
            var n = new u8(ai + 8 + ((l - i) << 1));
            n.set(ar);
            ar = n;
        }
        var c = str.charCodeAt(i);
        if (c < 128 || latin1)
            w(c);
        else if (c < 2048)
            w(192 | (c >> 6)), w(128 | (c & 63));
        else if (c > 55295 && c < 57344)
            c = 65536 + (c & 1023 << 10) | (str.charCodeAt(++i) & 1023),
                w(240 | (c >> 18)), w(128 | ((c >> 12) & 63)), w(128 | ((c >> 6) & 63)), w(128 | (c & 63));
        else
            w(224 | (c >> 12)), w(128 | ((c >> 6) & 63)), w(128 | (c & 63));
    }
    return slc(ar, 0, ai);
}
// extra field length
var exfl = function (ex) {
    var le = 0;
    if (ex) {
        for (var k in ex) {
            var l = ex[k].length;
            if (l > 65535)
                err(9);
            le += l + 4;
        }
    }
    return le;
};
// write zip header
var wzh = function (d, b, f, fn, u, c, ce, co) {
    var fl = fn.length, ex = f.extra, col = co && co.length;
    var exl = exfl(ex);
    wbytes(d, b, ce != null ? 0x2014B50 : 0x4034B50), b += 4;
    if (ce != null)
        d[b++] = 20, d[b++] = f.os;
    d[b] = 20, b += 2; // spec compliance? what's that?
    d[b++] = (f.flag << 1) | (c < 0 && 8), d[b++] = u && 8;
    d[b++] = f.compression & 255, d[b++] = f.compression >> 8;
    var dt = new Date(f.mtime == null ? Date.now() : f.mtime), y = dt.getFullYear() - 1980;
    if (y < 0 || y > 119)
        err(10);
    wbytes(d, b, (y << 25) | ((dt.getMonth() + 1) << 21) | (dt.getDate() << 16) | (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1)), b += 4;
    if (c != -1) {
        wbytes(d, b, f.crc);
        wbytes(d, b + 4, c < 0 ? -c - 2 : c);
        wbytes(d, b + 8, f.size);
    }
    wbytes(d, b + 12, fl);
    wbytes(d, b + 14, exl), b += 16;
    if (ce != null) {
        wbytes(d, b, col);
        wbytes(d, b + 6, f.attrs);
        wbytes(d, b + 10, ce), b += 14;
    }
    d.set(fn, b);
    b += fl;
    if (exl) {
        for (var k in ex) {
            var exf = ex[k], l = exf.length;
            wbytes(d, b, +k);
            wbytes(d, b + 2, l);
            d.set(exf, b + 4), b += 4 + l;
        }
    }
    if (col)
        d.set(co, b), b += col;
    return b;
};
// write zip footer (end of central directory)
var wzf = function (o, b, c, d, e) {
    wbytes(o, b, 0x6054B50); // skip disk
    wbytes(o, b + 8, c);
    wbytes(o, b + 10, c);
    wbytes(o, b + 12, d);
    wbytes(o, b + 16, e);
};
/**
 * Synchronously creates a ZIP file. Prefer using `zip` for better performance
 * with more than one file.
 * @param data The directory structure for the ZIP archive
 * @param opts The main options, merged with per-file options
 * @returns The generated ZIP archive
 */
function zipSync(data, opts) {
    if (!opts)
        opts = {};
    var r = {};
    var files = [];
    fltn(data, '', r, opts);
    var o = 0;
    var tot = 0;
    for (var fn in r) {
        var _a = r[fn], file = _a[0], p = _a[1];
        var compression = p.level == 0 ? 0 : 8;
        var f = strToU8(fn), s = f.length;
        var com = p.comment, m = com && strToU8(com), ms = m && m.length;
        var exl = exfl(p.extra);
        if (s > 65535)
            err(11);
        var d = compression ? deflateSync(file, p) : file, l = d.length;
        var c = crc();
        c.p(file);
        files.push(mrg(p, {
            size: file.length,
            crc: c.d(),
            c: d,
            f: f,
            m: m,
            u: s != fn.length || (m && (com.length != ms)),
            o: o,
            compression: compression
        }));
        o += 30 + s + exl + l;
        tot += 76 + 2 * (s + exl) + (ms || 0) + l;
    }
    var out = new u8(tot + 22), oe = o, cdl = tot - o;
    for (var i = 0; i < files.length; ++i) {
        var f = files[i];
        wzh(out, f.o, f, f.f, f.u, f.c.length);
        var badd = 30 + f.f.length + exfl(f.extra);
        out.set(f.c, f.o + badd);
        wzh(out, o, f, f.f, f.u, f.c.length, f.o, f.m), o += 16 + badd + (f.m ? f.m.length : 0);
    }
    wzf(out, o, files.length, cdl, oe);
    return out;
}

const MEDIA_ATTRIBUTE_PATTERN = /\b(src|poster|data-background(?:-[\w-]+)?)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

class QuizExportError extends Error {
  constructor(path, cause) {
    super(`Не удалось включить медиа в экспорт: ${path}`);
    this.name = "QuizExportError";
    this.path = path;
    this.cause = cause;
  }
}

function normalizeMediaReference(value) {
  const raw = decodeHtmlAttribute(String(value || "").trim().replaceAll("\\", "/"));
  if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(raw)) return null;
  const withoutQuery = raw.split(/[?#]/, 1)[0].replace(/^\.\//, "");
  if (!withoutQuery.startsWith("media/") || withoutQuery === "media/") return null;
  if (withoutQuery.includes("..")) return null;
  return withoutQuery;
}

function decodeHtmlAttribute(value) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#x27|#(\d+)|#x([\da-f]+));/gi, (match, decimal, hexadecimal) => {
    if (decimal) return String.fromCodePoint(Number(decimal));
    if (hexadecimal) return String.fromCodePoint(Number.parseInt(hexadecimal, 16));
    return {
      "&amp;": "&",
      "&quot;": '"',
      "&apos;": "'",
      "&lt;": "<",
      "&gt;": ">",
      "&#39;": "'",
      "&#x27;": "'",
    }[match.toLowerCase()] || match;
  });
}

function valuesFromAttribute(attribute, value) {
  return attribute === "data-background-video" ? value.split(",") : [value];
}

function collectMediaReferences(html) {
  const references = new Set();
  const source = String(html || "").replace(/<!--[\s\S]*?-->/g, "");
  for (const match of source.matchAll(MEDIA_ATTRIBUTE_PATTERN)) {
    const attribute = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    for (const candidate of valuesFromAttribute(attribute, value)) {
      const path = normalizeMediaReference(candidate);
      if (path) references.add(path);
    }
  }
  return [...references].sort((a, b) => a.localeCompare(b));
}

async function buildQuizZip({ html, readMedia }) {
  const entries = { "index.html": strToU8(String(html || "")) };
  for (const path of collectMediaReferences(html)) {
    try {
      const bytes = await readMedia(path);
      if (!(bytes instanceof Uint8Array)) throw new Error("Media reader must return Uint8Array");
      entries[path] = bytes;
    } catch (error) {
      throw new QuizExportError(path, error);
    }
  }
  return zipSync(entries, { level: 0 });
}

const BARE_SLIDE_ATTRIBUTES = new Set([
  "q-num",
  "start-audio",
  "stop-audio",
  "volumehalf",
  "volumefull",
]);

function isSlideSettingAttribute(name) {
  const normalized = name.toLowerCase();
  return normalized.startsWith("data-") || BARE_SLIDE_ATTRIBUTES.has(normalized);
}

function preserveSlideSettings(source, target, template) {
  for (const attribute of target.attributes) {
    const name = attribute.name.toLowerCase();
    if (name !== "data-template" && !name.startsWith("data-editor-") && isSlideSettingAttribute(name))
      target.removeAttribute(attribute.name);
  }
  for (const attribute of source.attributes) {
    const name = attribute.name.toLowerCase();
    if (name === "data-template" || name.startsWith("data-editor-")) continue;
    if (isSlideSettingAttribute(name))
      target.setAttribute(attribute.name, attribute.value);
  }
  target.setAttribute("data-template", template);
  return target;
}

const HEADING_TAG = /^H([1-6])$/i;

function stripAttributes(attributes) {
  return attributes.replace(/\s+(?:class|style)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}

function stripSectionPresentation(value) {
  if (typeof value === "string") {
    return value.replace(/(<section\b)([^>]*)(>)/gi, (_, open, attributes, close) => `${open}${stripAttributes(attributes)}${close}`);
  }

  if (!value) return value;
  const sections = [];
  if (value.tagName?.toLowerCase() === "section") sections.push(value);
  sections.push(...(value.querySelectorAll?.("section") || []));
  sections.forEach((section) => {
    section.removeAttribute("class");
    section.removeAttribute("style");
  });
  return value;
}

function nextHeadingTag(tagName, direction) {
  const match = String(tagName || "").match(HEADING_TAG);
  const step = Number(direction);
  if (!match || !Number.isFinite(step) || step === 0) return null;
  const level = Math.min(6, Math.max(1, Number(match[1]) + Math.sign(step)));
  return `h${level}`;
}

let codeOpen=false;
let previewMode='stop';
let previewAspect='16 / 9';
let activeTextHeading=null;
function setVisualDragState(active){document.querySelector('#preview')?.classList.toggle('is-dragging',active);}
function bindVisualTemplates(){document.querySelectorAll('[data-visual-template]').forEach(card=>{card.ondragstart=event=>{setVisualDragState(true);event.dataTransfer.effectAllowed='copy';event.dataTransfer.setData('application/x-quiz-template',card.dataset.visualTemplate);event.dataTransfer.setData('text/plain',card.dataset.visualTemplate);};card.ondragend=()=>setVisualDragState(false);card.onclick=()=>applyTemplateToCurrentSlide(card.dataset.visualTemplate);});}
document.addEventListener('click',event=>{let card=event.target.closest('[data-visual-template]');if(card&&!card.onclick)applyTemplateToCurrentSlide(card.dataset.visualTemplate);},true);
document.addEventListener('dragstart',event=>{let card=event.target.closest('[data-visual-template]'),item=event.target.closest('.media');if(!card&&!item)return;setVisualDragState(true);event.dataTransfer.effectAllowed='copy';if(card){event.dataTransfer.setData('application/x-quiz-template',card.dataset.visualTemplate);event.dataTransfer.setData('text/plain',card.dataset.visualTemplate);}else {let path=item.dataset.m||'';event.dataTransfer.setData('application/x-quiz-media',path);event.dataTransfer.setData('text/plain',path);}},true);
document.addEventListener('dragend',event=>{if(event.target.closest('[data-visual-template],.media'))setVisualDragState(false);},true);
function bindVisualMediaForEditor(){document.querySelectorAll('.media').forEach(item=>{let path=item.dataset.m||'';item.draggable=true;item.setAttribute('data-visual-media',path);item.ondragstart=event=>{setVisualDragState(true);event.dataTransfer.effectAllowed='copy';event.dataTransfer.setData('application/x-quiz-media',path);event.dataTransfer.setData('text/plain',path);};item.ondragend=()=>setVisualDragState(false);});}
const editorMediaExtensions=new Set(['.aac','.avif','.flac','.gif','.jpeg','.jpg','.m4a','.mkv','.mov','.mp3','.mp4','.ogg','.png','.svg','.wav','.webm','.webp']);
function isEditorMediaFile(file){return editorMediaExtensions.has((file.match(/\.[^.]+$/)?.[0]||'').toLowerCase())}
function currentMediaFolder(){let q=R()[ri],root=q?el(q[3]):null;return root?.getAttribute('data-quiz-media-folder')||''}
function mediaFilesForCurrentRound(){let folder=currentMediaFolder();return media.filter(isEditorMediaFile).filter(file=>!folder||file.startsWith(`media/${folder}/`))}
function renderMediaItems(){let list=document.querySelector('.media-items');if(!list)return;list.innerHTML=mediaFilesForCurrentRound().map(file=>`<div class="media" draggable="true" data-m="${escapeHtml(file)}">${escapeHtml(file)}</div>`).join('');bindVisualMediaForEditor();}
function activeHeading(){let node=activeTextHeading?.node;return node?.isConnected&&/^H[1-6]$/i.test(node.tagName)?node:null}
function updateTextSizeControls(){let node=activeHeading(),label=document.querySelector('[data-text-size-label]'),up=document.querySelector('[data-text-size-up]'),down=document.querySelector('[data-text-size-down]');node?Number(node.tagName.slice(1)):0;if(label)label.textContent=node?`Размер: ${node.tagName.toLowerCase()}`:'Выберите текст';if(up)up.disabled=!node||nextHeadingTag(node.tagName,-1)===node.tagName.toLowerCase();if(down)down.disabled=!node||nextHeadingTag(node.tagName,1)===node.tagName.toLowerCase();return node}
function setActiveTextHeading(frame,node){activeTextHeading={frame,node};updateTextSizeControls();}
function bindTextHeading(frame,node){node.addEventListener('focus',()=>setActiveTextHeading(frame,node));node.addEventListener('click',()=>setActiveTextHeading(frame,node));node.addEventListener('input',()=>syncPreviewSlide(frame));}
function resizeActiveTextHeading(direction){let node=updateTextSizeControls(),frame=activeTextHeading?.frame,next=node&&nextHeadingTag(node.tagName,direction);if(!node||!frame||!next||next===node.tagName.toLowerCase())return false;let replacement=node.ownerDocument.createElement(next);[...node.attributes].forEach(attribute=>replacement.setAttribute(attribute.name,attribute.value));while(node.firstChild)replacement.append(node.firstChild);node.replaceWith(replacement);bindTextHeading(frame,replacement);setActiveTextHeading(frame,replacement);syncPreviewSlide(frame);frame.contentWindow?.Reveal?.layout?.();updateTextSizeControls();return true}
function setPreviewAspect(value){let previewHost=document.querySelector('#preview');if(previewHost)previewHost.style.setProperty('--preview-ratio',value);}
function previewMarkup(markup,keepTimerAttributes=false){let value=keepTimerAttributes?markup:markup.replace(/\sdata-autoslide(?:-auto)?(?:="[^"]*")?/gi,'');return value.replace(/\b(src|poster|data-background(?:-[\w-]+)?)\s*=\s*(["'])([^"']+)\2/gi,(match,attribute,quote,url)=>{let path=url.replace(/^\.\//,'');if(!path.startsWith('media/')||path==='media/')return match;return attribute+'='+quote+escapeHtml(dataSource.previewUrl(url))+quote})}
function bindVisualDropZone(){let previewHost=document.querySelector('#preview');if(!previewHost||previewHost.dataset.visualDropBound)return;previewHost.dataset.visualDropBound='true';previewHost.ondragover=event=>{event.preventDefault();previewHost.classList.add('is-dragging-over');};previewHost.ondragleave=()=>previewHost.classList.remove('is-dragging-over');previewHost.ondrop=event=>{event.preventDefault();previewHost.classList.remove('is-dragging-over');setVisualDragState(false);handleVisualDrop(event);};}
function replaceSlideWithTemplate(slide,template){let replacement=el(templates[template]);preserveSlideSettings(slide,replacement,template);slide.replaceWith(replacement);return replacement}
function applyTemplateToCurrentSlide(template){let frame=document.querySelector('#preview iframe'),slide=currentPreviewSlide(frame);if(!frame||!slide||!templates[template])return false;if(templateKeyForSlide(slide)===template){slide.setAttribute('data-template',template);return true}let replacement=replaceSlideWithTemplate(slide,template);syncSlideMarkup(replacement.outerHTML);preview(document.querySelector('#preview'));return true}
function handleVisualDrop(event){let frame=document.querySelector('#preview iframe'),slide=currentPreviewSlide(frame);if(!frame||!slide)return;let template=event.dataTransfer.getData('application/x-quiz-template'),path=event.dataTransfer.getData('application/x-quiz-media')||event.dataTransfer.getData('text/plain');if(template&&applyTemplateToCurrentSlide(template))return;if(path&&path.startsWith('media/')){slide.append(el(mediaMarkup(path)));syncPreviewSlide(frame);}}
function templateKeyForSlide(slide){let explicit=slide?.getAttribute('data-template'),text=(slide?.textContent||'').trim().toLowerCase(),question=slide?.hasAttribute('q-num')||/\bвопрос\b|\bquestion\b/.test(text),answer=!question&&(slide?.querySelector('.fragment')||/\bответ\b|\banswer\b/.test(text)),textCount=slide?[...slide.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li')].length:0,mediaTypes=[];if(slide?.querySelector('img'))mediaTypes.push('image');if(slide?.querySelector('video'))mediaTypes.push('video');if(slide?.querySelector('audio'))mediaTypes.push('music');if(explicit)return explicit;if(question)return mediaTypes.length?`question-${mediaTypes.join('-')}`:'question';if(answer){let textSuffix=mediaTypes.length?(textCount>1?'-two':textCount===1?'-text':''):'';return mediaTypes.length?`answer-${mediaTypes.join('-')}${textSuffix}`:'answer'}if(mediaTypes.length)return mediaTypes.join('-');if(text)return 'text';return 'custom'}
function ensureTemplateAttribute(slide){let key=templateKeyForSlide(slide);if(slide&&!slide.hasAttribute('data-template'))slide.setAttribute('data-template',key);return key}
function renderVisualToolbar(){let previewHost=document.querySelector('#preview'),editor=previewHost?.closest('.editor'),code=document.querySelector('#code');if(!previewHost||!editor||!code)return;let slide=code.value?el(code.value):null,key=slide?ensureTemplateAttribute(slide):'custom';if(slide){let formatted=stripSectionPresentation(formatSlideMarkup(code.value));if(code.value!==formatted){code.value=formatted;saveSlide(formatted);}}let toolbar=document.querySelector('#visual-toolbar');if(!toolbar){toolbar=document.createElement('div');toolbar.id='visual-toolbar';toolbar.className='visual-toolbar';document.querySelector('.editor-column')?.prepend(toolbar);}toolbar.innerHTML=`<div class="visual-toolbar-head"><strong>Визуальный редактор</strong><span id="current-template">Шаблон: ${templateName(key)}</span></div><div class="visual-text-size"><span data-text-size-label>Выберите текст</span><button type="button" data-text-size-up title="Увеличить заголовок">↑</button><button type="button" data-text-size-down title="Уменьшить заголовок">↓</button></div><div class="visual-toolbar-hint">Перетащите шаблон или медиа на слайд</div><div class="visual-template-list">${Object.keys(templates).map(name=>`<div class="visual-template-card" draggable="true" data-visual-template="${name}" aria-label="Шаблон ${templateName(name)}">${templatePreview(name)}<span>${templateName(name)}</span></div>`).join('')}</div>`;let templateList=toolbar.querySelector('.visual-template-list'),templatePanel=document.querySelector('#template-panel .template-panel-content');if(templateList&&templatePanel)templatePanel.replaceChildren(templateList);toolbar.querySelector('[data-text-size-up]').onclick=()=>resizeActiveTextHeading(-1);toolbar.querySelector('[data-text-size-down]').onclick=()=>resizeActiveTextHeading(1);updateTextSizeControls();code.hidden=!codeOpen;document.querySelector('#code-toggle').onclick=()=>{codeOpen=!codeOpen;renderVisualToolbar();code.hidden=!codeOpen;};}
let html='',media=[],themes=[],ri=0,si=0,all=false,sidebarScrollTop=0;
const editorBackend=document.querySelector('meta[name="editor-backend"]')?.content||'server';
const dataSource=createEditorDataSource({backend:editorBackend,confirmReplace:path=>window.confirm(`Файл ${path} уже существует. Перезаписать?`)});
const previewBaseUrl=editorBackend==='static'?new URL('./',document.baseURI).href:`${location.origin}/`;
if(editorBackend==='server'&&typeof EventSource==='function'){const liveReload=new EventSource('/api/live-reload');liveReload.addEventListener('reload',()=>location.reload());}
const w=document.querySelector('#workspace'),s=document.querySelector('#status');
const sidebarPositionObserver=new MutationObserver(()=>{let nextSidebar=document.querySelector('aside.panel');if(nextSidebar)nextSidebar.scrollTop=sidebarScrollTop;});sidebarPositionObserver.observe(w,{childList:true});
function bindPreviewEditorFrame(frame){if(!frame||frame.dataset.visualBound)return;frame.dataset.visualBound='true';frame.addEventListener('load',()=>setupPreviewEditor(frame),{once:true});if(frame.contentDocument?.readyState==='complete')setupPreviewEditor(frame);}
const visualObserver=new MutationObserver(()=>{renderVisualToolbar();bindVisualTemplates();bindVisualMediaForEditor();bindVisualDropZone();bindPreviewEditorFrame(document.querySelector('#preview iframe'));});visualObserver.observe(w,{childList:true});
function formatSlideMarkup(markup){let root=el(markup);if(!root)return markup;let voidTags=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);let serialize=(node,depth=0)=>{if(node.nodeType===3){let text=node.nodeValue.replace(/\s+/g,' ').trim();return text?'  '.repeat(depth)+escapeHtml(text):''}if(node.nodeType!==1)return '';let indent='  '.repeat(depth),tag=node.tagName.toLowerCase(),attrs=[...node.attributes].map(attribute=>` ${attribute.name}="${escapeHtml(attribute.value)}"`).join(''),open=`${indent}<${tag}${attrs}>`;if(voidTags.has(tag))return open;let children=[...node.childNodes].filter(child=>child.nodeType!==8);if(!children.length)return `${open}</${tag}>`;if(children.every(child=>child.nodeType===3))return `${open}${children.map(child=>escapeHtml(child.nodeValue.trim())).join('')}</${tag}>`;return [open,...children.map(child=>serialize(child,depth+1)).filter(Boolean),`${indent}</${tag}>`].join('\n')};return serialize(root)}
const R=()=>[...html.matchAll(/<!-- quiz-editor:round id="([^"]+)" name="([^"]*)":start -->\s*([\s\S]*?)\s*<!-- quiz-editor:round:end -->/g)];
function S(t){return slideRanges(t).map(({start,t:markup})=>({i:start,t:markup}))}
const put=(i,n,v)=>html=html.slice(0,i)+v+html.slice(i+n);
const el=t=>new DOMParser().parseFromString(t,'text/html').body.firstElementChild;
function saveSlide(v){let q=R()[ri],x=S(q[3])[si],value=stripSectionPresentation(v);put(q.index+q[0].indexOf(q[3])+x.i,x.t.length,value);s.textContent='Несохранённые изменения';}
function preview(p){activeTextHeading=null;updateTextSizeControls();const previewLoop=previewMode==='loop',previewTimer=previewMode==='timer';let f=document.createElement('iframe'),q=R()[ri],round=previewMarkup(q?.[3]||'',previewTimer),d=new DOMParser().parseFromString(html,'text/html'),backgroundAudio=d.querySelector('#audioplayer')?.getAttribute('src')||'',audioPath=backgroundAudio.replace(/^\.\//,''),previewAudio=audioPath.startsWith('media/')&&audioPath!=='media/'?dataSource.previewUrl(backgroundAudio):backgroundAudio,css=[...d.head.querySelectorAll('link[rel="stylesheet"],style')].map(x=>x.outerHTML).join(''),js=[...d.body.querySelectorAll('script[src]')].map(x=>x.outerHTML).join('');f.className='slide-frame';f.allow='autoplay';f.srcdoc=`<!doctype html><html><head><base href="${previewBaseUrl}">${css}<style>html,body{width:100%;height:100%;margin:0;overflow:hidden}.reveal-viewport{width:100%;height:100%}</style></head><body><div class="bg"></div><div class="bg bg2"></div><div class="bg bg3"></div><div style="position:absolute;right:0;z-index:9999;display:inline-flex"><audio preload="none" id="audioplayer" controls loop src="${escapeHtml(previewAudio)}"></audio></div><div class="reveal"><div class="slides"><h1 style="position:fixed;top:0;left:0" id="number"></h1>${round}</div></div>${js}<script>Reveal.initialize({width:1920,height:1080,embedded:true,controls:false,progress:false,hash:false,autoSlide:${previewTimer?5000:0},loop:${previewLoop},plugins:[window.RevealNotes,window.RevealMarkdown,window.RevealHighlight].filter(Boolean)});setTimeout(()=>{Reveal.slide(0,${si});let v=Reveal.getCurrentSlide().querySelector('video');if(v){v.preload='metadata';v.load()}},0)</script></body></html>`;p.replaceChildren(f);bindPreviewEditorFrame(f);}
const templates={text:'<section><h2>Новый слайд</h2></section>',question:'<section data-autoslide="40000" data-autoslide-auto q-num="1"><h2>Вопрос</h2></section>',answer:'<section><h2>Ответ</h2></section>',image:'<section><img src="" height="900px"></section>',video:'<section><video controls data-autoplay src="" height="900px"></video></section>'};
Object.assign(templates,{"question-image":'<section data-autoslide="40000" data-autoslide-auto start-audio volumehalf q-num="1"><h2>Вопрос</h2><img src="media/" height="900px"></section>',"question-music":'<section data-autoslide="40000" data-autoslide-auto stop-audio volumehalf q-num="1"><h2>Вопрос</h2><audio preload="none" controls data-autoplay src="media/"></audio></section>',"question-video":'<section data-autoslide="40000" data-autoslide-auto stop-audio volumehalf q-num="1"><h2>Вопрос</h2><video preload="none" controls data-autoplay src="media/" height="900px"></video></section>',"question-image-music":'<section data-autoslide="40000" data-autoslide-auto stop-audio volumehalf q-num="1"><h2>Вопрос</h2><img src="media/" height="900px"><audio preload="none" controls data-autoplay src="media/"></audio></section>',"question-image-video":'<section data-autoslide="40000" data-autoslide-auto stop-audio volumehalf q-num="1"><h2>Вопрос</h2><img src="media/" height="500px"><video preload="none" controls data-autoplay src="media/" height="500px"></video></section>',"question-music-video":'<section data-autoslide="40000" data-autoslide-auto stop-audio volumehalf q-num="1"><h2>Вопрос</h2><audio preload="none" controls data-autoplay src="media/"></audio><video preload="none" controls data-autoplay src="media/" height="900px"></video></section>',"answer-image":'<section><img src="media/" height="900px"></section>',"answer-video":'<section stop-audio><video preload="none" controls data-autoplay src="media/" height="900px"></video></section>',"answer-music":'<section stop-audio><audio preload="none" controls data-autoplay src="media/"></audio></section>',"answer-image-text":'<section><img src="media/" height="900px"><h2 class="fragment fade-up">Ответ</h2></section>',"answer-video-text":'<section stop-audio><video preload="none" controls data-autoplay src="media/" height="900px"></video><h2 class="fragment fade-up">Ответ</h2></section>',"answer-music-text":'<section stop-audio><audio preload="none" controls data-autoplay src="media/"></audio><h2 class="fragment fade-up">Ответ</h2></section>',"answer-image-music-text":'<section stop-audio><img src="media/" height="500px"><audio preload="none" controls data-autoplay src="media/"></audio><h2 class="fragment fade-up">Ответ</h2></section>',"answer-music-two":'<section stop-audio><audio preload="none" controls data-autoplay src="media/"></audio><h2 class="fragment fade-up">Исполнитель</h2><h2 class="fragment fade-up">Название</h2></section>',"answer-video-two":'<section stop-audio><video preload="none" controls data-autoplay src="media/" height="700px"></video><h2 class="fragment fade-up">Исполнитель</h2><h2 class="fragment fade-up">Название</h2></section>',"answer-image-video":'<section stop-audio><img src="media/" height="500px"><video preload="none" controls data-autoplay src="media/" height="500px"></video></section>',"answer-music-video":'<section stop-audio><audio preload="none" controls data-autoplay src="media/"></audio><video preload="none" controls data-autoplay src="media/" height="900px"></video></section>'});
const appModal=document.querySelector('#app-modal'),modalTitle=document.querySelector('#modal-title'),modalBody=document.querySelector('#modal-body'),modalSubmit=document.querySelector('#modal-submit'),modalSecondary=document.querySelector('#modal-secondary');let modalSubmitHandler=()=>{},modalSecondaryHandler=()=>{};
function closeAppModal(){if(appModal.open)appModal.close();modalSubmitHandler=()=>{};modalSecondaryHandler=()=>{};modalSecondary.hidden=true;modalSecondary.textContent='';}
function showAppModal({title,body,submitText='Готово',onSubmit,secondaryText='',onSecondary}){modalTitle.textContent=title;modalBody.innerHTML=body;modalSubmit.textContent=submitText;modalSubmitHandler=onSubmit;modalSecondary.textContent=secondaryText;modalSecondary.hidden=!secondaryText;modalSecondaryHandler=onSecondary||(()=>true);appModal.showModal();}
async function uploadMediaFile(file,frame,node){let fileName=(file.name||'upload').replace(/[\\/:*?"<>|]+/g,'_'),folder=currentMediaFolder(),relativePath=`media/${folder?`${folder}/`:''}${fileName}`,payload=await dataSource.uploadMedia(relativePath,file);media=[...new Set([...media,payload.path])].sort((a,b)=>a.localeCompare(b));renderMediaItems();closeAppModal();replacePreviewMedia(frame,node,payload.path);}
function applyMediaUrl(frame,node,url){if(typeof url!=='string')return false;let value=url.trim();if(!value)return false;return replacePreviewMedia(frame,node,value)}
function openMediaPicker(frame,node){let files=mediaFilesForCurrentRound(),items=files.length?files.map(file=>`<button type="button" class="media-picker-item" data-pick-media="${escapeHtml(file)}">${escapeHtml(file)}</button>`).join(''):'<p class="media-picker-empty">Медиафайлы не найдены.</p>';showAppModal({title:'Медиа для слота',submitText:'Закрыть',body:`<div class="media-picker"><p class="media-picker-hint">Выберите файл из проекта, укажите ссылку или загрузите локальное медиа.</p><div class="media-url-section"><label class="modal-field"><span>Ссылка на медиа</span><input id="media-url" type="url" placeholder="https://example.com/media.jpg" autocomplete="off"></label><button type="button" class="media-picker-action" data-use-media-url>Подставить ссылку</button><p class="media-picker-status" data-media-url-status></p></div><div class="media-upload-section"><label class="media-upload"><span>Выбрать локальный файл</span><input id="media-upload" type="file" accept="image/*,video/*,audio/*"></label><button type="button" class="media-picker-action" data-upload-media>Загрузить и использовать</button><p class="media-picker-status" data-media-upload-status></p></div><div class="media-picker-items">${items}</div></div>`,onSubmit:()=>true});modalBody.querySelectorAll('[data-pick-media]').forEach(button=>button.onclick=()=>{replacePreviewMedia(frame,node,button.dataset.pickMedia);closeAppModal();});let urlInput=modalBody.querySelector('#media-url'),urlStatus=modalBody.querySelector('[data-media-url-status]');modalBody.querySelector('[data-use-media-url]').onclick=()=>{if(!applyMediaUrl(frame,node,urlInput.value)){urlStatus.textContent='Укажите ссылку на медиа';urlInput.focus();return}closeAppModal();};let input=modalBody.querySelector('#media-upload'),uploadButton=modalBody.querySelector('[data-upload-media]'),status=modalBody.querySelector('[data-media-upload-status]');uploadButton.onclick=async()=>{let file=input.files?.[0];if(!file){status.textContent='Выберите локальный файл';input.focus();return}status.textContent='Загрузка...';try{await uploadMediaFile(file,frame,node);}catch(error){status.textContent=error.message;}};}
document.querySelector('#modal-close').onclick=closeAppModal;document.querySelector('#modal-cancel').onclick=closeAppModal;modalSubmit.onclick=()=>{if(modalSubmitHandler()!==false)closeAppModal();};modalSecondary.onclick=()=>{if(modalSecondaryHandler()!==false)closeAppModal();};appModal.addEventListener('cancel',event=>{event.preventDefault();closeAppModal();});let modalBackdropClick=false,modalPointerStart=null;appModal.addEventListener('pointerdown',event=>{modalPointerStart=event.target===appModal?{x:event.clientX,y:event.clientY}:null;modalBackdropClick=false;});appModal.addEventListener('pointerup',event=>{let start=modalPointerStart;modalBackdropClick=Boolean(start&&event.target===appModal&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<4);modalPointerStart=null;});appModal.addEventListener('pointercancel',()=>{modalBackdropClick=false;modalPointerStart=null;});appModal.addEventListener('click',event=>{if(event.target===appModal&&modalBackdropClick)closeAppModal();modalBackdropClick=false;});
const templateNames={text:'Текст',question:'Вопрос',answer:'Ответ',image:'Изображение',video:'Видео',music:'Музыка',two:'Две строки'};
const templateName=key=>key.split('-').map(part=>templateNames[part]||part).join(' + ');
function templatePreview(key){let question=key.startsWith('question'),answer=key.startsWith('answer'),hasText=key==='text'||question||answer,media=[];if(key==='image'||key.includes('-image'))media.push('<span class="template-preview-media image">IMG</span>');if(key==='video'||key.includes('-video'))media.push('<span class="template-preview-media video">VIDEO</span>');if(key.includes('music'))media.push('<span class="template-preview-media music">AUDIO</span>');return `<div class="template-preview"><span class="template-preview-heading">${question?'ВОПРОС':answer?'ОТВЕТ':'СЛАЙД'}</span><span class="template-preview-content">${hasText?'<span class="template-preview-text"></span>':''}${media.join('')}</span></div>`}
function replaceCurrentRound(markup){let q=R()[ri];if(!q)return false;put(q.index+q[0].indexOf(q[3]),q[3].length,markup);s.textContent='Несохраненные изменения';return true}
function addTemplate(key,placement='after'){let q=R()[ri],round=q?.[3],count=round?S(round).length:0;if(!q||!templates[key])return false;let index=placement==='end'?count:Math.min(si+1,count),next=insertSlideAt(round,templates[key],index);if(next===round)return false;replaceCurrentRound(next);si=index;draw();return true}
function moveCurrentSlide(from,to){let q=R()[ri],round=q?.[3];if(!round||from===to)return false;let next=moveSlide(round,from,to);if(next===round){si=to;draw();return true}replaceCurrentRound(next);si=to;draw();return true}
function bindSlideSorting(){let draggedSlideIndex=null,buttons=[...document.querySelectorAll('[data-s]')],zones=[...document.querySelectorAll('[data-slide-drop]')],clear=()=>{draggedSlideIndex=null;buttons.forEach(button=>button.classList.remove('is-dragging'));zones.forEach(zone=>zone.classList.remove('is-drag-over'));};buttons.forEach(button=>{button.draggable=true;button.onclick=()=>{si=+button.dataset.s;draw();};button.ondragstart=event=>{draggedSlideIndex=+button.dataset.s;button.classList.add('is-dragging');event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('application/x-quiz-slide',String(draggedSlideIndex));};button.ondragend=clear;});zones.forEach(zone=>{zone.ondragover=event=>{if(draggedSlideIndex===null)return;event.preventDefault();zone.classList.add('is-drag-over');event.dataTransfer.dropEffect='move';};zone.ondragleave=()=>zone.classList.remove('is-drag-over');zone.ondrop=event=>{event.preventDefault();let from=draggedSlideIndex,to=+zone.dataset.slideDrop;if(from===null){clear();return}to=to>from?to-1:to;clear();moveCurrentSlide(from,to);};});}
function openTemplatePicker(){let selected='question';showAppModal({title:'Выберите шаблон',submitText:'Добавить после текущего',secondaryText:'Добавить в конец',body:`<div class="template-grid">${Object.keys(templates).map(key=>`<button type="button" class="template-card${key===selected?' selected':''}" data-template-key="${key}">${templatePreview(key)}<span class="template-card-name">${templateName(key)}</span></button>`).join('')}</div>`,onSubmit:()=>{addTemplate(selected,'after');},onSecondary:()=>addTemplate(selected,'end')});modalBody.querySelectorAll('[data-template-key]').forEach(card=>card.onclick=()=>{selected=card.dataset.templateKey;modalBody.querySelectorAll('[data-template-key]').forEach(item=>item.classList.toggle('selected',item===card));});}
function openTextModal(title,label,initial,onSubmit){showAppModal({title,submitText:'Создать',body:`<label class="modal-field"><span>${label}</span><input id="modal-input" type="text" autocomplete="off"></label>`,onSubmit:()=>{let value=document.querySelector('#modal-input').value.trim();if(!value)return false;onSubmit(value);}});let input=document.querySelector('#modal-input');input.value=initial;input.focus();input.select();}
function openConfirmModal(title,message,onConfirm){showAppModal({title,submitText:'Удалить',body:`<p class="modal-message">${message}</p>`,onSubmit:onConfirm});}
function quizThemeOptions(selected=''){let options=[...themes];if(selected&&!options.includes(selected))options.unshift(selected);return options.map(theme=>`<option value="${escapeHtml(theme)}"${theme===selected?' selected':''}>${escapeHtml(theme.replace(/^dist\/theme\//,'').replace(/\.css$/i,''))}</option>`).join('')}
function quizAudioOptions(selected=''){let options=media.filter(file=>/\.(aac|flac|m4a|mp3|ogg|wav)$/i.test(file));if(selected&&!options.includes(selected))options.unshift(selected);return `<option value="">Без фоновой музыки</option>${options.map(file=>`<option value="${escapeHtml(file)}"${file===selected?' selected':''}>${escapeHtml(file.replace(/^media\//,''))}</option>`).join('')}`}
function quizSettingsFormBody(settings){return `<div class="modal-settings"><label class="modal-field"><span>Название квиза</span><input id="quiz-title" type="text" value="${escapeHtml(settings.quizTitle)}" autocomplete="off"></label><label class="modal-field"><span>Название вкладки</span><input id="browser-title" type="text" value="${escapeHtml(settings.browserTitle)}" autocomplete="off"></label><label class="modal-field"><span>Тема Reveal.js</span><select id="quiz-theme">${quizThemeOptions(settings.themeHref)}</select></label><label class="modal-field"><span>Фоновая музыка</span><select id="quiz-audio">${quizAudioOptions(settings.audioSrc)}</select></label><label class="modal-field"><span>Обложка: первая строка</span><input id="cover-primary" type="text" value="${escapeHtml(settings.cover.primary)}" autocomplete="off"></label><label class="modal-field"><span>Обложка: вторая строка</span><input id="cover-secondary" type="text" value="${escapeHtml(settings.cover.secondary)}" autocomplete="off"></label></div>`}
function readQuizSettingsForm(){return {quizTitle:document.querySelector('#quiz-title').value,browserTitle:document.querySelector('#browser-title').value,themeHref:document.querySelector('#quiz-theme').value,audioSrc:document.querySelector('#quiz-audio').value,cover:{primary:document.querySelector('#cover-primary').value,secondary:document.querySelector('#cover-secondary').value}}}
function applyQuizSettingsFromForm(){let nextSettings=readQuizSettingsForm();try{let nextHtml=applyQuizSettings(html,nextSettings);html=nextHtml;s.textContent='Несохраненные изменения';draw();}catch(error){s.textContent=`Не удалось применить настройки квиза: ${error.message}`;return false}}
function openQuizSettingsModal(){let settings;try{settings=readQuizSettings(html);}catch(error){s.textContent=`Не удалось применить настройки квиза: ${error.message}`;return}showAppModal({title:'Настройки квиза',submitText:'Сохранить',body:quizSettingsFormBody(settings),onSubmit:applyQuizSettingsFromForm});document.querySelector('#quiz-title').focus();}
w.addEventListener('click',event=>{let button=event.target.closest('button'),id=button?.id;if(!['add-s','del-s','add-r','del-r'].includes(id))return;event.preventDefault();event.stopImmediatePropagation();if(id==='add-s'){openTemplatePicker();return}if(id==='add-r'){openThemeCreateModal();return}let q=R()[ri];if(id==='del-s'){let x=q?S(q[3]):[];if(x[si])openConfirmModal('Удалить слайд?','Слайд будет удалён из текущей темы.',()=>{saveSlide('');si=Math.max(0,si-1);draw();});return}if(q)openConfirmModal('Удалить тему?','Тема и её слайды будут удалены из документа.',()=>{put(q.index,q[0].length,'');ri=Math.max(0,ri-1);si=0;draw();});},true);
new MutationObserver(()=>{const input=document.querySelector('#folder');if(!input||input.tagName!=='INPUT')return;const selected=input.value,folders=[...new Set(media.map(file=>file.match(/^media\/([^/]+)\//)?.[1]).filter(Boolean))].sort(),select=document.createElement('select');select.id='folder';select.innerHTML=`<option value="">Все папки</option>${folders.map(folder=>`<option value="${folder}">${folder}</option>`).join('')}`;select.value=selected;input.replaceWith(select);}).observe(w,{childList:true,subtree:true});
w.addEventListener('change',event=>{if(event.target.id!=='folder')return;const folder=event.target.value,list=document.querySelector('.media-items'),files=media.filter(isEditorMediaFile).filter(file=>!folder||file.includes(`media/${folder}/`));list.innerHTML=files.map(file=>`<div class="media" draggable="true" data-m="${file}">${file}</div>`).join('');list.querySelectorAll('.media').forEach(item=>item.ondragstart=e=>e.dataTransfer.setData('text/plain',item.dataset.m));});
function updateRound(){let q=R()[ri],name=document.querySelector('#round-name').value,folder=document.querySelector('#folder').value,count=document.querySelector('#count').value,secs=document.querySelector('#secs').value;html=updateRoundSettings(html,q[1],{name,folder,count,seconds:secs});draw();}
const themeFieldId=(prefix,name)=>prefix?`${prefix}-${name}`:name;
function themeFolderOptions(selected=''){let folders=[...new Set(media.map(file=>file.match(/^media\/([^/]+)\//)?.[1]).filter(Boolean))].sort();if(selected&&!folders.includes(selected))folders.unshift(selected);return '<option value="">Все папки</option>'+folders.map(folder=>`<option value="${folder}">${folder}</option>`).join('')}
function themeFormBody(prefix=''){let id=name=>themeFieldId(prefix,name);return `<div class="modal-settings"><label class="modal-field"><span>Название</span><input id="${id('round-name')}" type="text"></label><label class="modal-field"><span>Вопросов</span><input id="${id('count')}" type="number" min="1"></label><label class="modal-field"><span>Секунд на вопрос</span><input id="${id('secs')}" type="number" min="1"></label><label class="modal-field"><span>Папка медиа</span><select id="${id('folder')}">${themeFolderOptions()}</select></label></div>`}
function readThemeForm(prefix=''){let id=name=>themeFieldId(prefix,name);return {name:document.querySelector(`#${id('round-name')}`).value.trim(),count:document.querySelector(`#${id('count')}`).value,secs:document.querySelector(`#${id('secs')}`).value,folder:document.querySelector(`#${id('folder')}`).value}}
function setThemeForm(prefix,values){let id=name=>themeFieldId(prefix,name);document.querySelector(`#${id('round-name')}`).value=values.name;document.querySelector(`#${id('count')}`).value=values.count;document.querySelector(`#${id('secs')}`).value=values.secs;document.querySelector(`#${id('folder')}`).value=values.folder;}
const slideAttributeNames=['data-autoslide','data-autoslide-auto','data-auto-animate','data-transition','start-audio','stop-audio','volumehalf','volumefull','q-num'];
function slideTransitionOptions(selected=''){let values=['','fade','fade-in','slide','convex','concave','zoom','none','page','cube'];if(selected&&!values.includes(selected))values.unshift(selected);return values.map(value=>`<option value="${escapeHtml(value)}"${value===selected?' selected':''}>${value||'По умолчанию'}</option>`).join('')}
function slideSettingsBody(o){let autoSlide=o?.getAttribute('data-autoslide'),seconds=autoSlide?Math.round(Number(autoSlide)/1000):'',questionNumber=o?.getAttribute('q-num')||'',audioAction=o?.hasAttribute('start-audio')?'start':o?.hasAttribute('stop-audio')?'stop':'';return `<div class="slide-settings"><label><span>Автопереход через, сек.</span><input id="slide-autoslide" type="number" min="1" step="1" value="${seconds}"></label><label class="settings-check"><input id="slide-autoslide-auto" type="checkbox"${o?.hasAttribute('data-autoslide-auto')?' checked':''}><span>Запускать таймер автоматически</span></label><label class="settings-check"><input id="slide-auto-animate" type="checkbox"${o?.hasAttribute('data-auto-animate')?' checked':''}><span>Автоанимация</span></label><label><span>Переход</span><select id="slide-transition">${slideTransitionOptions(o?.getAttribute('data-transition')||'')}</select></label><label><span>Фоновая музыка</span><select id="slide-audio-action"><option value="">Не менять</option><option value="start"${audioAction==='start'?' selected':''}>Запустить</option><option value="stop"${audioAction==='stop'?' selected':''}>Остановить</option></select></label><label><span>Громкость фоновой музыки</span><select id="slide-volume"><option value="">Не менять</option><option value="half"${o?.hasAttribute('volumehalf')?' selected':''}>Тихо (20%)</option><option value="full"${o?.hasAttribute('volumefull')?' selected':''}>Полная (100%)</option></select></label><label><span>Номер вопроса</span><input id="slide-q-num" type="number" min="1" step="1" value="${questionNumber}"></label></div>`}
function readSlideSettings(){let autoSlide=Number.parseInt(document.querySelector('#slide-autoslide').value,10),questionNumber=Number.parseInt(document.querySelector('#slide-q-num').value,10),audioAction=document.querySelector('#slide-audio-action').value;return {autoSlide:Number.isFinite(autoSlide)&&autoSlide>0?autoSlide:'',autoSlideAuto:document.querySelector('#slide-autoslide-auto').checked,autoAnimate:document.querySelector('#slide-auto-animate').checked,transition:document.querySelector('#slide-transition').value,audioAction,startAudio:audioAction==='start',stopAudio:audioAction==='stop',volume:document.querySelector('#slide-volume').value,questionNumber:Number.isFinite(questionNumber)&&questionNumber>0?questionNumber:''}}
function applySlideSettings(){let q=R()[ri],x=q&&S(q[3])[si];if(!x)return;let o=el(x.t),v=readSlideSettings(),c=document.querySelector('#code');slideAttributeNames.forEach(name=>o.removeAttribute(name));if(v.autoSlide)o.setAttribute('data-autoslide',String(v.autoSlide*1000));if(v.autoSlideAuto)o.setAttribute('data-autoslide-auto','');if(v.autoAnimate)o.setAttribute('data-auto-animate','');if(v.transition)o.setAttribute('data-transition',v.transition);if(v.startAudio)o.setAttribute('start-audio','');if(v.stopAudio)o.setAttribute('stop-audio','');if(v.volume==='half')o.setAttribute('volumehalf','');if(v.volume==='full')o.setAttribute('volumefull','');if(v.questionNumber)o.setAttribute('q-num',String(v.questionNumber));c.value=o.outerHTML;saveSlide(c.value);preview(document.querySelector('#preview'));}
const escapeHtml=value=>String(value).replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
function roundMarkup({name,count,secs,folder}){let questionCount=Math.max(1,Number.parseInt(count,10)||10),seconds=Math.max(1,Number.parseInt(secs,10)||40),duration=seconds*1000,questionSlides=Array.from({length:questionCount},(_,index)=>`<section data-autoslide="${duration}" data-autoslide-auto start-audio volumehalf q-num="${index+1}"><h2>Вопрос ${index+1}</h2></section>`).join(''),answerSlides=Array.from({length:questionCount},(_,index)=>`<section><h2 class="fragment fade-up">Ответ ${index+1}</h2></section>`).join(''),root=el(`<section data-quiz-media-folder="${escapeHtml(folder)}" data-question-count="${questionCount}" data-autoslide="${duration}"><section><h1>${escapeHtml(name)}</h1></section><section data-auto-animate><h1>Правила тура</h1></section><section data-auto-animate><h1>Правила тура</h1><h2 class="fade-up">Вопросы квиза<br>${questionCount} вопросов - ${seconds} секунд на ответ</h2></section><section data-auto-animate><h1>Готовы ?</h1></section><section data-auto-animate start-audio><h1>Поехали !</h1></section>${questionSlides}<section data-autoslide="${duration}" data-autoslide-auto start-audio volumefull><h1>Дописываем и сдаём</h1></section><section volumehalf><h1>Проверяем</h1></section>${answerSlides}<section start-audio volumehalf><h1>Конец тура</h1></section></section>`);return {markup:root.outerHTML,questionCount}}
function createRound(values){let id=`round-${Date.now()}`,round=roundMarkup(values),at=html.indexOf('<!-- quiz-editor:rounds:end -->');put(at,0,`<!-- quiz-editor:round id="${id}" name="${encodeURIComponent(values.name)}":start -->${round.markup}<!-- quiz-editor:round:end -->`);html=syncRoundPresentation(html,id,values.name);ri=R().length-1;si=0;draw();}
function openThemeCreateModal(){showAppModal({title:'Новая тема',submitText:'Создать тему',body:themeFormBody('create'),onSubmit:()=>{let values=readThemeForm('create');if(!values.name)return false;createRound(values);}});setThemeForm('create',{name:'Новая тема',count:10,secs:40,folder:''});let input=document.querySelector('#create-round-name');input.focus();input.select();}
function openThemeSettingsModal(){let q=R()[ri],o=q&&el(q[3]),folder=o?.getAttribute('data-quiz-media-folder')||'';showAppModal({title:'Настройки темы',submitText:'Сохранить',body:themeFormBody(),onSubmit:updateRound});setThemeForm('',{name:decodeURIComponent(q[2]),count:o?.getAttribute('data-question-count')||10,secs:Math.round((o?.getAttribute('data-autoslide')||0)/1000)||40,folder});}
async function exportHtml(){try{let archive=await buildQuizZip({html:stripSectionPresentation(html),readMedia:path=>dataSource.readMedia(path)}),blob=new Blob([archive],{type:'application/zip'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='quiz-export.zip';a.click();URL.revokeObjectURL(url);s.textContent='Экспортировано';}catch(error){s.textContent=error.message;}}
document.querySelector('#document-mode').onclick=()=>{all=!all;draw();};document.querySelector('#quiz-settings').onclick=openQuizSettingsModal;document.querySelector('#save').onclick=async()=>{try{let value=stripSectionPresentation(html);html=value;let p=await dataSource.saveDocument(value);s.textContent=p.error||'Сохранено';}catch(error){s.textContent=error.message;}};if(!dataSource.supportsPersistence)document.querySelector('#save').disabled=true;document.querySelector('#export').onclick=exportHtml;(async()=>{html=stripSectionPresentation(await dataSource.loadDocument());media=await dataSource.listMedia();themes=await dataSource.listThemes();draw();})();
function draw(){
  sidebarScrollTop=document.querySelector('aside.panel')?.scrollTop||0;
  if(all){w.innerHTML='<section class="panel all"><textarea id="a"></textarea></section>';let a=document.querySelector('#a');a.value=html;a.oninput=()=>html=stripSectionPresentation(a.value);return}
  let r=R(),q=r[ri],x=q?S(q[3]):[],o=q&&el(q[3]),folder=o?.getAttribute('data-quiz-media-folder')||'',m=mediaFilesForCurrentRound();
  let mediaPanel=`<section id="media-panel" class="media-list"><div class="media-panel-header"><h3>Медиа ${folder}</h3></div><div class="media-items">${m.map(z=>`<div class="media" draggable="true" data-m="${z}">${z}</div>`).join('')}</div></section>`;
  w.innerHTML=`<aside class="panel"><div class="bar"><h3>Темы</h3><button id="add-r">＋</button><button id="del-r">−</button><button id="round-settings" title="Настройки темы">⚙</button></div>${r.map((z,i)=>`<button class="${i===ri?' selected':''}" data-r="${i}">${escapeHtml(decodeURIComponent(z[2]))}</button>`).join('')}<div class="bar"><h3>Слайды</h3><button id="add-s"${q?'':' disabled'}>＋</button><button id="del-s"${q?'':' disabled'}>−</button></div>${x.map((z,i)=>`<div class="slide-drop-zone" data-slide-drop="${i}" aria-hidden="true"></div><button class="${i===si?' selected':''}" draggable="true" data-s="${i}">Слайд ${i+1}</button>`).join('')}<div class="slide-drop-zone" data-slide-drop="${x.length}" aria-hidden="true"></div></aside><aside id="template-panel" class="panel template-panel"><div class="template-panel-header"><h3>Шаблоны</h3></div><div class="template-panel-content"></div></aside><section class="panel editor"><div class="editor-stage"><div class="preview-pane"><div class="preview-controls"><label>Формат <select id="preview-aspect"><option value="16 / 9">16:9</option><option value="4 / 3">4:3</option><option value="3 / 4">3:4</option><option value="9 / 16">9:16</option><option value="1 / 1">1:1</option></select></label><label>Навигация <select id="preview-playback"><option value="stop">Остановлено</option><option value="loop">По кругу</option><option value="timer">По таймеру</option></select></label></div><div id="preview"></div></div><div class="editor-column"><div id="visual-toolbar" class="visual-toolbar"></div><div class="editor-toolbar"><button id="code-toggle" type="button" aria-expanded="${codeOpen}">${codeOpen?'Скрыть код':'Показать код'}</button></div><textarea id="code" rows="5"></textarea><div class="config"><div class="config-title">Настройки слайда</div>${slideSettingsBody(x[si]?el(x[si].t):null)}<button id="slide-save">Применить настройки</button></div></div></div>${mediaPanel}</section>`;
  let c=document.querySelector('#code'),p=document.querySelector('#preview');c.value=stripSectionPresentation(formatSlideMarkup(x[si]?.t||''));preview(p);setPreviewAspect(previewAspect);let aspect=document.querySelector('#preview-aspect'),playback=document.querySelector('#preview-playback');aspect.value=previewAspect;playback.value=previewMode;aspect.onchange=()=>{previewAspect=aspect.value;setPreviewAspect(previewAspect);};playback.onchange=()=>{previewMode=playback.value;preview(p);setPreviewAspect(previewAspect);};c.oninput=()=>{let value=stripSectionPresentation(c.value);if(value!==c.value)c.value=value;saveSlide(value);preview(p);};document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{ri=+b.dataset.r;si=0;draw();});bindSlideSorting();document.querySelector('#round-settings').onclick=openThemeSettingsModal;document.querySelector('#slide-save').onclick=applySlideSettings;document.querySelector('#add-s').onclick=openTemplatePicker;document.querySelector('#del-s').onclick=()=>{if(x[si])openConfirmModal('Удалить слайд?','Слайд будет удалён из текущей темы.',()=>{saveSlide('');si=Math.max(0,si-1);draw();});};document.querySelector('#add-r').onclick=()=>openTextModal('Новая тема','Название темы','Новая тема',name=>{let at=html.indexOf('<!-- quiz-editor:rounds:end -->');put(at,0,`<!-- quiz-editor:round id="${Date.now()}" name="${encodeURIComponent(name)}":start --><section><section><h1>${name}</h1></section></section><!-- quiz-editor:round:end -->`);ri=R().length-1;si=0;draw();});document.querySelector('#del-r').onclick=()=>{if(q)openConfirmModal('Удалить тему?','Тема и её слайды будут удалены из документа.',()=>{put(q.index,q[0].length,'');ri=Math.max(0,ri-1);si=0;draw();});};document.querySelectorAll('.media').forEach(e=>e.ondragstart=z=>z.dataTransfer.setData('text/plain',e.target.dataset.m));p.ondragover=e=>e.preventDefault();p.ondrop=e=>{e.preventDefault();let m=e.dataTransfer.getData('text/plain'),t=/\.(mp4|webm|mov)$/i.test(m)?`<video controls src="${m}"></video>`:/\.(mp3|ogg|wav)$/i.test(m)?`<audio controls src="${m}"></audio>`:`<img src="${m}">`;c.value=c.value.replace('</section>',t+'</section>');saveSlide(c.value);preview(p);};
}
function currentPreviewSlide(frame){return frame?.contentWindow?.Reveal?.getCurrentSlide?.()||frame?.contentDocument?.querySelector('.reveal .slides section.present')}
function removePreviewElement(frame,node,control){if(!frame||!node||!node.isConnected)return false;control?.remove();node.remove();syncPreviewSlide(frame);return true}
function bindEditorDeleteControls(frame,slide){let doc=frame?.contentDocument;if(!doc||!slide)return;let style=doc.querySelector('[data-editor-delete-style]');if(!style){style=doc.createElement('style');style.setAttribute('data-editor-delete-style','true');style.textContent='.editor-delete-layer{position:fixed;inset:0;z-index:10000;pointer-events:none}.editor-delete-control{position:fixed!important;z-index:10001!important;pointer-events:auto!important;display:grid!important;place-items:center!important;width:20px!important;height:20px!important;padding:0!important;margin:0!important;border:1px solid #fff!important;border-radius:50%!important;background:#d95769!important;color:#fff!important;font:700 14px/18px system-ui!important;cursor:pointer!important;box-shadow:0 2px 6px #0008!important}.editor-media-slot{outline:2px dashed #70b7ff!important;background:rgb(24 43 64 / 35%)!important;cursor:pointer!important;min-width:120px!important;min-height:80px!important}';doc.head.append(style);}let layer=doc.querySelector('[data-editor-delete-layer]');if(!layer){layer=doc.createElement('div');layer.className='editor-delete-layer';layer.setAttribute('data-editor-delete-layer','true');doc.body.append(layer);}slide.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,img,video,audio').forEach(node=>{if(node.id==='number'||node.hasAttribute('data-editor-delete-target'))return;node.setAttribute('data-editor-delete-target','true');let control=doc.createElement('button');control.type='button';control.className='editor-delete-control';control.textContent='×';control.title='Удалить элемент';control.setAttribute('aria-label','Удалить элемент');control.setAttribute('data-editor-delete-control','true');let update=()=>{if(!node.isConnected){control.remove();return}let rect=node.getBoundingClientRect();control.style.left=`${Math.round(rect.right-22)}px`;control.style.top=`${Math.round(rect.top+2)}px`;};control.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();removePreviewElement(frame,node,control);});layer.append(control);update();node.addEventListener('input',update);frame.contentWindow?.addEventListener('resize',update);});}
function restorePreviewMedia(slide){[slide,...slide.querySelectorAll('*')].forEach(node=>{[...node.attributes].filter(attribute=>/^(?:src|poster|data-background(?:-|$))/i.test(attribute.name)).forEach(attribute=>{let path=dataSource.storedMediaPath(attribute.value);if(path)node.setAttribute(attribute.name,path);});});return slide}
function cleanPreviewMarkup(slide){let clone=stripSectionPresentation(restorePreviewMedia(slide.cloneNode(true))),nodes=[clone,...clone.querySelectorAll('*')];nodes.forEach(node=>{node.removeAttribute('contenteditable');['data-editor-text','data-editor-drop-target','data-editor-media','data-editor-media-slot','data-editor-delete-target'].forEach(name=>node.removeAttribute(name));node.classList.remove('editor-media-slot');['data-index-h','data-index-v','data-previous-index-h','data-previous-index-v','aria-hidden'].forEach(name=>node.removeAttribute(name));node.classList.remove('present','past','future','stack');});return clone}
function syncSlideMarkup(markup){let code=document.querySelector('#code'),slide=el(markup);if(!slide)return '';let key=ensureTemplateAttribute(slide),value=formatSlideMarkup(cleanPreviewMarkup(slide).outerHTML);code.value=value;saveSlide(value);let label=document.querySelector('#current-template');if(label)label.textContent=`Шаблон: ${templateName(key)}`;s.textContent='Несохранённые изменения';return value}
function syncPreviewSlide(frame){let slide=currentPreviewSlide(frame);return slide?syncSlideMarkup(slide.outerHTML):''}
function mediaMarkup(path,preferredType=''){let safe=escapeHtml(path),tag=(preferredType||'').toLowerCase();if(tag==='video')return `<video controls data-autoplay src="${safe}"></video>`;if(tag==='audio')return `<audio controls data-autoplay src="${safe}"></audio>`;if(/\.(mp4|webm|mov|mkv)(?:[?#].*)?$/i.test(path))return `<video controls data-autoplay src="${safe}"></video>`;if(/\.(mp3|ogg|wav|m4a|flac)(?:[?#].*)?$/i.test(path))return `<audio controls data-autoplay src="${safe}"></audio>`;return `<img src="${safe}" alt="">`}
function isEditorMediaPlaceholder(node){let src=node.getAttribute('src')||'';return !src||src==='media/'}
function replacePreviewMedia(frame,node,path){let value=(path||'').trim();if(!frame||!node||!value)return false;node.replaceWith(el(mediaMarkup(value,value.startsWith('media/')?'':node.tagName)));syncPreviewSlide(frame);preview(document.querySelector('#preview'));return true}
function setupPreviewEditor(frame){let slide=currentPreviewSlide(frame);if(!slide)return;ensureTemplateAttribute(slide);slide.setAttribute('data-editor-drop-target','true');slide.addEventListener('dragover',event=>{event.preventDefault();event.dataTransfer.dropEffect='copy';});slide.addEventListener('drop',event=>{event.preventDefault();let template=event.dataTransfer.getData('application/x-quiz-template'),path=event.dataTransfer.getData('application/x-quiz-media')||event.dataTransfer.getData('text/plain');if(template&&templates[template]){applyTemplateToCurrentSlide(template);return}if(path&&path.startsWith('media/')){slide.append(el(mediaMarkup(path)));syncPreviewSlide(frame);}});slide.querySelectorAll('img,video,audio').forEach(node=>{node.setAttribute('data-editor-media','true');let placeholder=isEditorMediaPlaceholder(node);if(placeholder){node.classList.add('editor-media-slot');node.setAttribute('data-editor-media-slot','true');node.title='Выбрать медиа';node.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openMediaPicker(frame,node);});}node.addEventListener('dragover',event=>{event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect='copy';});node.addEventListener('drop',event=>{event.preventDefault();event.stopPropagation();let path=event.dataTransfer.getData('application/x-quiz-media')||event.dataTransfer.getData('text/plain');replacePreviewMedia(frame,node,path);});});slide.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li').forEach(node=>{if(node.id==='number')return;node.setAttribute('contenteditable','true');node.setAttribute('data-editor-text','true');bindTextHeading(frame,node);});bindEditorDeleteControls(frame,slide);}
