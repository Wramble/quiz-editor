const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const moduleUrl = pathToFileURL(
  path.join(__dirname, "..", "public", "quiz-settings.mjs"),
).href;

const fixture = `<!doctype html>
<html>
<head>
<!-- quiz-editor:browser-title:start -->
<title>Сашенькин квиз</title>
<!-- quiz-editor:browser-title:end -->
<!-- quiz-editor:theme:start -->
<link rel="stylesheet" href="dist/theme/blood.css">
<!-- quiz-editor:theme:end -->
</head>
<body>
<section>
<!-- quiz-editor:cover:start -->
<h1 class="brand">Сашенькин</h1>
<h1>квиз</h1>
<!-- quiz-editor:cover:end -->
<!-- quiz-editor:title:start -->
<h2>Мемология</h2>
<!-- quiz-editor:title:end -->
</section>
<section>
<!-- quiz-editor:round-list:start -->
<h1>Темы</h1>
<h3 class="topic">1. Старая тема</h3>
<!-- quiz-editor:round-list:end -->
</section>
<!-- quiz-editor:rounds:start -->
<!-- quiz-editor:round id="warmup" name="%D0%A1%D1%82%D0%B0%D1%80%D0%B0%D1%8F%20%D1%82%D0%B5%D0%BC%D0%B0":start -->
<section>
  <section><h1>Старая тема</h1></section>
  <section><p data-custom="question">custom question</p></section>
  <section><p data-custom="answer">custom answer</p></section>
</section>
<!-- quiz-editor:round:end -->
<!-- quiz-editor:rounds:end -->
<section id="unmarked-footer">Keep me</section>
</body>
</html>`;

test("reads global quiz settings from owned markers", async () => {
  const { readQuizSettings } = await import(moduleUrl);

  assert.deepEqual(readQuizSettings(fixture), {
    quizTitle: "Мемология",
    browserTitle: "Сашенькин квиз",
    themeHref: "dist/theme/blood.css",
    cover: { primary: "Сашенькин", secondary: "квиз" },
    audioSrc: "",
  });
});

test("reads and applies the background audio source", async () => {
  const { readQuizSettings, applyQuizSettings } = await import(moduleUrl);
  const withAudio = fixture.replace(
    "<body>",
    '<body><audio id="audioplayer" controls src="media/back.mp3"></audio>',
  );
  assert.equal(readQuizSettings(withAudio).audioSrc, "media/back.mp3");
  const result = applyQuizSettings(withAudio, {
    ...readQuizSettings(withAudio),
    audioSrc: "media/round/music.mp3",
  });
  assert.match(result, /id="audioplayer"[^>]*src="media\/round\/music\.mp3"/);
});

test("keeps settings compatible with documents without a background audio player", async () => {
  const { readQuizSettings, applyQuizSettings } = await import(moduleUrl);
  const settings = readQuizSettings(fixture);
  assert.equal(settings.audioSrc, "");
  assert.doesNotThrow(() => applyQuizSettings(fixture, { ...settings, audioSrc: "media/music.mp3" }));
});

test("applies escaped settings and preserves unmarked document content", async () => {
  const { applyQuizSettings } = await import(moduleUrl);
  const result = applyQuizSettings(fixture, {
    quizTitle: "Новая <тема>",
    browserTitle: "Квиз & тест",
    themeHref: "dist/theme/white.css",
    cover: { primary: "Команда <одна>", secondary: "Весна & лето" },
  });

  assert.match(result, /<h2>Новая &lt;тема&gt;<\/h2>/);
  assert.match(result, /<title>Квиз &amp; тест<\/title>/);
  assert.match(result, /href="dist\/theme\/white\.css"/);
  assert.match(result, /<h1 class="brand">Команда &lt;одна&gt;<\/h1>/);
  assert.match(result, /<h1>Весна &amp; лето<\/h1>/);
  assert.match(result, /<section id="unmarked-footer">Keep me<\/section>/);
  assert.doesNotMatch(result, /<script>/);
});

test("treats replacement-looking dollar sequences as literal text", async () => {
  const { applyQuizSettings, readQuizSettings } = await import(moduleUrl);
  const result = applyQuizSettings(fixture, {
    quizTitle: "$&",
    browserTitle: "$`",
    themeHref: "dist/theme/white.css",
    cover: { primary: "$1", secondary: "$'" },
    audioSrc: "",
  });

  assert.deepEqual(readQuizSettings(result), {
    quizTitle: "$&",
    browserTitle: "$`",
    themeHref: "dist/theme/white.css",
    cover: { primary: "$1", secondary: "$'" },
    audioSrc: "",
  });
});

test("treats replacement-looking dollar sequences as literal round names", async () => {
  const { syncRoundPresentation } = await import(moduleUrl);
  const result = syncRoundPresentation(fixture, "warmup", "cost $&");

  assert.equal((result.match(/data-custom="question"/g) || []).length, 1);
  assert.match(result, /<h1>cost \$&amp;<\/h1>/);
});

test("updates round root settings without serializing nested slide HTML", async () => {
  const { updateRoundSettings } = await import(moduleUrl);
  const result = updateRoundSettings(fixture, "warmup", {
    name: "Новая тема",
    folder: "new-media",
    count: "7",
    seconds: "25",
  });

  assert.match(
    result,
    /<section data-quiz-media-folder="new-media" data-question-count="7" data-autoslide="25000">/,
  );
  assert.match(result, /<p data-custom="question">custom question<\/p>/);
  assert.match(result, /<p data-custom="answer">custom answer<\/p>/);
});

test("updates the intro heading after the intro slide was reordered", async () => {
  const { updateRoundSettings } = await import(moduleUrl);
  const reordered = fixture.replace(
    `  <section><h1>Старая тема</h1></section>
  <section><p data-custom="question">custom question</p></section>`,
    `  <section><p data-custom="question">custom question</p></section>
  <section><h1>Старая тема</h1></section>`,
  );

  const result = updateRoundSettings(reordered, "warmup", {
    name: "Новая тема",
    folder: "new-media",
    count: "7",
    seconds: "25",
  });

  assert.match(
    result,
    /<section><p data-custom="question">custom question<\/p><\/section>\s*<section><h1>Новая тема<\/h1><\/section>/,
  );
});

test("synchronizes round metadata, visible heading, and round list", async () => {
  const { syncRoundPresentation } = await import(moduleUrl);
  const result = syncRoundPresentation(fixture, "warmup", "Новая тема");

  assert.match(
    result,
    /quiz-editor:round id="warmup" name="%D0%9D%D0%BE%D0%B2%D0%B0%D1%8F%20%D1%82%D0%B5%D0%BC%D0%B0":start/,
  );
  assert.match(result, /<section><h1>Новая тема<\/h1><\/section>/);
  assert.match(result, /<h3 class="topic">1\. Новая тема<\/h3>/);
  assert.match(result, /<p data-custom="question">custom question<\/p>/);
  assert.match(result, /<p data-custom="answer">custom answer<\/p>/);
});

test("does not rename a matching round outside the rounds marker", async () => {
  const { syncRoundPresentation } = await import(moduleUrl);
  const outside =
    '<!-- quiz-editor:round id="warmup" name="outside":start --><section><h1>Outside</h1></section><!-- quiz-editor:round:end -->';
  const result = syncRoundPresentation(`${fixture}${outside}`, "warmup", "Новая тема");

  assert.match(result, /name="outside"/);
  assert.match(result, /<h1>Outside<\/h1>/);
});

test("preserves each round-list item's own attributes", async () => {
  const { syncRoundPresentation } = await import(moduleUrl);
  const secondRound =
    '<!-- quiz-editor:round id="second" name="%D0%92%D1%82%D0%BE%D1%80%D0%B0%D1%8F":start --><section><section><h1>Вторая</h1></section></section><!-- quiz-editor:round:end -->';
  const twoRounds = fixture
    .replace(
      '<h3 class="topic">1. Старая тема</h3>',
      '<h3 class="topic">1. Старая тема</h3>\n<h3 class="other" data-keep="true">2. Вторая</h3>',
    )
    .replace('<!-- quiz-editor:rounds:end -->', `${secondRound}<!-- quiz-editor:rounds:end -->`);
  const result = syncRoundPresentation(twoRounds, "warmup", "Новая тема");

  assert.match(result, /<h3 class="topic">1\. Новая тема<\/h3>/);
  assert.match(result, /<h3 class="other" data-keep="true">2\. Вторая<\/h3>/);
});

test("reports missing settings markers without guessing", async () => {
  const { QuizSettingsError, readQuizSettings } = await import(moduleUrl);

  assert.throws(
    () => readQuizSettings("<html><title>quiz</title></html>"),
    (error) => error instanceof QuizSettingsError && /marker/i.test(error.message),
  );
});

test("rejects duplicate or malformed owned settings regions", async () => {
  const { QuizSettingsError, readQuizSettings } = await import(moduleUrl);
  const duplicateCover = fixture.replace(
    '<!-- quiz-editor:cover:start -->',
    '<!-- quiz-editor:cover:start -->\n<!-- quiz-editor:cover:start -->',
  );
  const extraCoverHeading = fixture.replace(
    '<h1>квиз</h1>',
    '<h1>квиз</h1><h1>лишняя строка</h1>',
  );
  const invalidTheme = fixture.replace(
    '<link rel="stylesheet" href="dist/theme/blood.css">',
    '<a href="dist/theme/blood.css">not a stylesheet</a>',
  );

  for (const html of [duplicateCover, extraCoverHeading, invalidTheme]) {
    assert.throws(
      () => readQuizSettings(html),
      (error) => error instanceof QuizSettingsError,
    );
  }
});
