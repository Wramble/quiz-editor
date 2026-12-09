const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createEditorServer } = require("../server.js");

function request(port, method, pathname, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path: pathname,
        headers: body
          ? { "content-type": "application/json", ...headers }
          : headers,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: data,
            json:
              res.headers["content-type"]?.includes("application/json") && data
                ? JSON.parse(data)
                : null,
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

test("serves document and sorted media through local API", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.mkdir(path.join(root, "media"), { recursive: true });
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.writeFile(path.join(root, "media", "b.webp"), "");
  await fs.writeFile(path.join(root, "media", "a.mp3"), "");
  await fs.mkdir(path.join(root, "dist", "theme"), { recursive: true });
  await fs.writeFile(path.join(root, "dist", "theme", "white.css"), "white");
  await fs.writeFile(path.join(root, "dist", "theme", "black.css"), "black");
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const port = server.address().port;
  assert.equal(
    (await request(port, "GET", "/api/document")).json.html,
    "<html>quiz</html>",
  );
  assert.deepEqual((await request(port, "GET", "/api/media")).json.files, [
    "media/a.mp3",
    "media/b.webp",
  ]);
  assert.deepEqual((await request(port, "GET", "/api/themes")).json.files, [
    "dist/theme/black.css",
    "dist/theme/white.css",
  ]);
});

test("serves the editor page", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const response = await request(server.address().port, "GET", "/");
  assert.equal(response.status, 200);
  assert.match(response.body, /Редактор квиза/);
  assert.match(response.body, /meta name="editor-backend" content="server"/);
  assert.match(response.body, /src="\.\/editor\/editor\.js"/);
});

test("opens an event stream for editor live reload", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const response = await new Promise((resolve, reject) => {
    const request = http.get(
      {
        host: "127.0.0.1",
        port: server.address().port,
        path: "/api/live-reload",
      },
      resolve,
    );
    request.on("error", reject);
  });
  assert.equal(response.statusCode, 200);
  assert.match(response.headers["content-type"], /text\/event-stream/);
  response.destroy();
});

test("serves editor stylesheet", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const response = await request(
    server.address().port,
    "GET",
    "/editor/editor.css",
  );
  assert.equal(response.status, 200);
  assert.match(response.body, /--surface/);
});

test("serves the shared quiz settings module", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const response = await request(
    server.address().port,
    "GET",
    "/editor/quiz-settings.mjs",
  );
  assert.equal(response.status, 200);
  assert.match(response.body, /export function readQuizSettings/);
  assert.match(response.headers["content-type"], /javascript/);
});

test("serves the generated editor bundle", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const response = await request(server.address().port, "GET", "/editor/editor.js");
  assert.equal(response.status, 200);
  assert.match(response.body, /buildQuizZip|zipSync/);
});

test("serves generated editor assets below the /editor/ alias", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const port = server.address().port;
  const script = await request(port, "GET", "/editor/editor/editor.js");
  const style = await request(port, "GET", "/editor/editor/editor.css");
  assert.equal(script.status, 200);
  assert.match(script.body, /buildQuizZip|zipSync/);
  assert.equal(style.status, 200);
  assert.match(style.body, /--surface/);
});

test("serves a media file below the project media directory", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  await fs.writeFile(path.join(root, "media", "picture.webp"), "image");
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  const response = await request(
    server.address().port,
    "GET",
    "/media/picture.webp",
  );
  assert.equal(response.status, 200);
  assert.equal(response.body, "image");
});

test("uploads a media file below the media directory", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const response = await request(
    server.address().port,
    "PUT",
    "/api/media?path=media%2Fround%2Fphoto.webp",
    "image-bytes",
    { "content-type": "image/webp" },
  );
  assert.equal(response.status, 200);
  assert.equal(response.json.path, "media/round/photo.webp");
  assert.equal(
    await fs.readFile(path.join(root, "media", "round", "photo.webp"), "utf8"),
    "image-bytes",
  );

  const invalidType = await request(
    server.address().port,
    "PUT",
    "/api/media?path=media%2Fscript.js",
    "bad",
    { "content-type": "text/javascript" },
  );
  assert.equal(invalidType.status, 400);

  const outside = await request(
    server.address().port,
    "PUT",
    "/api/media?path=media%2F..%2Foutside.webp",
    "bad",
    { "content-type": "image/webp" },
  );
  assert.equal(outside.status, 400);
});

test("returns a client error for a media directory request", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const response = await request(server.address().port, "GET", "/media/");
  assert.equal(response.status, 400);
  assert.match(response.json.error, /directory|EISDIR/i);
});

test("serves Reveal plugins used by the quiz document", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "quiz-editor-server-"));
  await fs.writeFile(path.join(root, "index.html"), "<html>quiz</html>");
  await fs.mkdir(path.join(root, "media"));
  await fs.mkdir(path.join(root, "plugin", "highlight"), { recursive: true });
  await fs.writeFile(
    path.join(root, "plugin", "highlight", "highlight.js"),
    "window.RevealHighlight = {};",
  );
  const server = createEditorServer({ rootDir: root });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });

  const response = await request(
    server.address().port,
    "GET",
    "/plugin/highlight/highlight.js",
  );
  assert.equal(response.status, 200);
  assert.equal(response.body, "window.RevealHighlight = {};");
});
