const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const scriptPath = path.join(__dirname, "..", "public", "editor.js");

test("lists only nested media directories as theme folders", async () => {
  const script = await fs.readFile(scriptPath, "utf8");

  assert.match(script, /file\.match\(\/\^media\\\/\(\[\^\/\]\+\)\\\//);
  assert.doesNotMatch(script, /function themeFolderOptions[\s\S]*?file\.split\(['"]\/['"]\)\[1\]/);
});
