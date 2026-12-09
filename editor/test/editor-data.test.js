const assert = require("node:assert/strict");
const test = require("node:test");

async function loadDataSource() {
  return import("../public/editor-data.mjs");
}

function response(body, { status = 200, contentType = "application/json" } = {}) {
  const bytes = typeof body === "string" ? Buffer.from(body) : Buffer.from(JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => contentType },
    async json() { return typeof body === "string" ? JSON.parse(body) : body; },
    async text() { return Buffer.from(bytes).toString("utf8"); },
    async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); },
  };
}

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };
}

test("static data source loads manifests and keeps uploads in memory", async () => {
  const { createEditorDataSource } = await loadDataSource();
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (String(url).endsWith("/index.html")) return response("<html>quiz</html>", { contentType: "text/html" });
    if (String(url).endsWith("/media-manifest.json")) return response({ files: ["media/existing.webp"] });
    if (String(url).endsWith("/theme-manifest.json")) return response({ files: ["dist/theme/black.css"] });
    if (String(url).endsWith("/media/existing.webp")) return response("existing", { contentType: "image/webp" });
    throw new Error(`unexpected URL ${url}`);
  };
  const source = createEditorDataSource({
    backend: "static",
    fetchImpl,
    baseUrl: "https://example.test/quiz/editor.html",
    createObjectURL: () => "blob:uploaded",
  });

  assert.equal(source.supportsPersistence, false);
  assert.equal(await source.loadDocument(), "<html>quiz</html>");
  assert.deepEqual(await source.listMedia(), ["media/existing.webp"]);
  assert.deepEqual(await source.listThemes(), ["dist/theme/black.css"]);
  assert.deepEqual([...new Uint8Array(await source.readMedia("media/existing.webp"))], [...Buffer.from("existing")]);

  const file = {
    name: "новый.webp",
    async arrayBuffer() {
      const bytes = Buffer.from("uploaded");
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
  };
  assert.deepEqual(await source.uploadMedia("media/round/новый.webp", file), { path: "media/round/новый.webp" });
  assert.deepEqual(await source.listMedia(), ["media/existing.webp", "media/round/новый.webp"]);
  assert.equal(source.previewUrl("media/round/новый.webp"), "blob:uploaded");
  assert.deepEqual([...new Uint8Array(await source.readMedia("media/round/новый.webp"))].slice(-8), [...Buffer.from("uploaded")]);
  await assert.rejects(() => source.saveDocument("changed"), /static mode/);
  assert.ok(calls.every((url) => !url.includes("/api/")));
});

test("static data source saves the document and uploaded media in localStorage", async () => {
  const { createEditorDataSource } = await loadDataSource();
  const storage = memoryStorage();
  const fetchImpl = async (url) => {
    if (String(url).endsWith("/index.html")) return response("<html>base</html>", { contentType: "text/html" });
    if (String(url).endsWith("/media-manifest.json")) return response({ files: [] });
    throw new Error(`unexpected URL ${url}`);
  };
  const source = createEditorDataSource({
    backend: "static",
    fetchImpl,
    storage,
    baseUrl: "https://example.test/quiz/editor.html",
    createObjectURL: () => "blob:restored",
  });
  const file = {
    name: "новый.webp",
    type: "image/webp",
    async arrayBuffer() {
      return Uint8Array.from([1, 2, 3]).buffer;
    },
  };

  assert.equal(source.supportsPersistence, true);
  await source.loadDocument();
  await source.listMedia();
  await source.uploadMedia("media/round/новый.webp", file);
  assert.deepEqual(await source.saveDocument("<html>saved</html>"), { saved: "localStorage" });

  const restored = createEditorDataSource({
    backend: "static",
    fetchImpl,
    storage,
    baseUrl: "https://example.test/quiz/editor.html",
    createObjectURL: () => "blob:restored",
  });
  assert.equal(await restored.loadDocument(), "<html>saved</html>");
  assert.deepEqual(await restored.listMedia(), ["media/round/новый.webp"]);
  assert.equal(restored.previewUrl("media/round/новый.webp"), "blob:restored");
  assert.deepEqual([...await restored.readMedia("media/round/новый.webp")], [1, 2, 3]);
});

test("static data source asks before replacing an uploaded media path", async () => {
  const { createEditorDataSource, MediaUploadCancelledError } = await loadDataSource();
  const source = createEditorDataSource({
    backend: "static",
    fetchImpl: async () => response({ files: [] }),
    baseUrl: "https://example.test/quiz/editor.html",
    confirmReplace: () => false,
  });
  const file = {
    name: "same.webp",
    async arrayBuffer() {
      const bytes = Buffer.from("new");
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    },
  };
  await source.uploadMedia("media/same.webp", file);
  await assert.rejects(
    () => source.uploadMedia("media/same.webp", file),
    MediaUploadCancelledError,
  );
});

test("resolves uploaded media for relative URL variants and restores its stored path", async () => {
  const { createEditorDataSource } = await loadDataSource();
  const source = createEditorDataSource({
    backend: "static",
    fetchImpl: async (url) => {
      if (String(url).endsWith("/media-manifest.json")) return response({ files: [] });
      throw new Error(`unexpected URL ${url}`);
    },
    baseUrl: "https://example.test/quiz/editor.html",
    createObjectURL: () => "blob:uploaded",
  });
  const file = {
    name: "new.webp",
    async arrayBuffer() {
      return Uint8Array.from([1, 2, 3]).buffer;
    },
  };

  await source.uploadMedia("media/round/new.webp", file);
  assert.equal(source.previewUrl("./media/round/new.webp?v=2#slide"), "blob:uploaded");
  assert.equal(source.storedMediaPath("blob:uploaded"), "media/round/new.webp");
  assert.equal(
    source.storedMediaPath("https://example.test/quiz/media/round/new.webp?v=2"),
    "media/round/new.webp",
  );
});

test("server data source delegates document, manifests, save, upload, and reads", async () => {
  const { createEditorDataSource } = await loadDataSource();
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url) === "/api/document" && options.method === "PUT") return response({ backup: "index.html.bak" });
    if (String(url) === "/api/document") return response({ html: "<html>quiz</html>" });
    if (String(url) === "/api/media") return response({ files: ["media/existing.webp"] });
    if (String(url) === "/api/themes") return response({ files: ["dist/theme/black.css"] });
    if (String(url).startsWith("/api/media?")) return response({ path: "media/new.webp" });
    if (String(url) === "/media/existing.webp") return response("existing", { contentType: "image/webp" });
    throw new Error(`unexpected URL ${url}`);
  };
  const source = createEditorDataSource({ backend: "server", fetchImpl });

  assert.equal(source.supportsPersistence, true);
  assert.equal(await source.loadDocument(), "<html>quiz</html>");
  assert.deepEqual(await source.listMedia(), ["media/existing.webp"]);
  assert.deepEqual(await source.listThemes(), ["dist/theme/black.css"]);
  assert.deepEqual(await source.saveDocument("changed"), { backup: "index.html.bak" });
  assert.deepEqual(await source.uploadMedia("media/new.webp", { name: "new.webp" }), { path: "media/new.webp" });
  assert.deepEqual([...new Uint8Array(await source.readMedia("media/existing.webp"))], [...Buffer.from("existing")]);
  assert.ok(calls.some(({ url, options }) => url === "/api/document" && options.method === "PUT"));
  assert.ok(calls.some(({ url, options }) => url.startsWith("/api/media?") && options.method === "PUT"));
});

test("server data source confirms replacement of a file uploaded earlier in the session", async () => {
  const { createEditorDataSource, MediaUploadCancelledError } = await loadDataSource();
  const puts = [];
  const source = createEditorDataSource({
    backend: "server",
    confirmReplace: () => false,
    fetchImpl: async (url, options = {}) => {
      if (String(url) === "/api/media" && !options.method) return response({ files: [] });
      if (String(url).startsWith("/api/media?") && options.method === "PUT") {
        puts.push(String(url));
        return response({ path: "media/new.webp" });
      }
      throw new Error(`unexpected URL ${url}`);
    },
  });
  const file = { name: "new.webp", async arrayBuffer() { return Uint8Array.from([1]).buffer; } };

  await source.uploadMedia("media/new.webp", file);
  await assert.rejects(() => source.uploadMedia("media/new.webp", file), MediaUploadCancelledError);
  assert.equal(puts.length, 1);
});
