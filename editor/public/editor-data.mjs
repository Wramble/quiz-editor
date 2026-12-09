const MEDIA_ROOT = "media/";

export class StaticEditorPersistenceError extends Error {
  constructor(message = "Save is unavailable in static mode") {
    super(message);
    this.name = "StaticEditorPersistenceError";
  }
}

export class MediaUploadCancelledError extends Error {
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

export function createEditorDataSource({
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
