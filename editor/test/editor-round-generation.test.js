const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");

const scriptPath = path.join(__dirname, "..", "public", "editor.js");

test("creates a complete round from the theme parameters", async () => {
  const script = await fs.readFile(scriptPath, "utf8");

  assert.match(script, /function openThemeCreateModal\(\)/);
  assert.match(script, /function createRound\(/);
  assert.match(script, /themeFormBody\('create'\)/);
  assert.match(script, /themeFieldId/);
  assert.match(script, /Правила тура/);
  assert.match(script, /Готовы \?/);
  assert.match(script, /Поехали !/);
  assert.match(script, /Дописываем и сдаём/);
  assert.match(script, /Проверяем/);
  assert.match(script, /Конец тура/);
  assert.match(script, /Array\.from\(\{length:questionCount\}/);
  assert.match(script, /questionSlides/);
  assert.match(script, /answerSlides/);
  assert.match(script, /if\(id==='add-r'\)\{openThemeCreateModal\(\);return\}/);
  assert.match(script, /html=updateRoundSettings\(html,q\[1\],\{name,folder,count,seconds:secs\}\)/);
  assert.match(script, /html=syncRoundPresentation\(html,id,values\.name\)/);
});
