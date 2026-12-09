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

export function slideRanges(markup) {
  const { slides } = slideLayout(markup);
  return withMarkup(markup, slides);
}

export function insertSlideAt(roundMarkup, slideMarkup, index) {
  const { slides, container } = slideLayout(roundMarkup);
  if (typeof slideMarkup !== "string") return roundMarkup;

  const position = Math.max(0, Math.min(Number(index) || 0, slides.length));
  const insertionPoint =
    position < slides.length
      ? slides[position].start
      : container?.closeStart ?? slides[slides.length - 1]?.end ?? roundMarkup.length;
  return `${roundMarkup.slice(0, insertionPoint)}${slideMarkup}${roundMarkup.slice(insertionPoint)}`;
}

export function moveSlide(roundMarkup, fromIndex, toIndex) {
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
