import { slideRanges } from "./slide-order.mjs";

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

export class QuizSettingsError extends Error {
  constructor(message) {
    super(message);
    this.name = "QuizSettingsError";
  }
}

function escapeHtml(value) {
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
    (_match, opening, closing) => `${opening}${escapeHtml(value)}${closing}`,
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
      (_match, opening, closing) => `${opening}${escapeHtml(themeHref)}${closing}`,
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
  const source = escapeHtml(audioSource);
  return html.replace(audioPattern, (tag) => {
    const srcPattern = /(\bsrc\s*=\s*["'])[^"']*(["'])/i;
    if (srcPattern.test(tag))
      return tag.replace(srcPattern, (_match, opening, closing) => `${opening}${source}${closing}`);
    return tag.replace(/>$/, ` src="${source}">`);
  });
}

export function readQuizSettings(html) {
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

export function applyQuizSettings(html, settings) {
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
    return `${opening}${escapeHtml(value)}${closing}`;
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
    return `${opening}${index + 1}. ${escapeHtml(rounds[index++].name)}</h3>`;
  });
  if (index < rounds.length) {
    const opening =
      contents.match(/<h3\b[^>]*>/i)?.[0] || "<h3>";
    const indentation = contents.match(/^[ \t]*(?=<h3\b)/im)?.[0] || "";
    const missing = rounds
      .slice(index)
      .map(
        (round, offset) =>
          `${indentation}${opening}${index + offset + 1}. ${escapeHtml(round.name)}</h3>`,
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
  const serialized = ` ${name}="${escapeHtml(value)}"`;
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

export function updateRoundSettings(html, roundId, settings) {
  const result = replaceRoundInDocument(html, roundId, (round) =>
    updateRoundBlock(round, settings),
  );
  return syncRoundListRegion(result);
}

export function syncRoundPresentation(html, roundId, name) {
  const result = replaceRoundInDocument(html, roundId, ({ id, encoded, inner }) =>
    roundBlock(
      id,
      encodeURIComponent(String(name)),
      replaceIntroHeading(inner, name, decodeRoundName(encoded)),
    ),
  );
  return syncRoundListRegion(result);
}
