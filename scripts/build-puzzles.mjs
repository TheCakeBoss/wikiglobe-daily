// Turns the list below into src/puzzles.json: `npm run puzzles`. Reuses Wiki Globe's own
// loading and scoring, with jsdom standing in for the browser. Append to the list, don't reorder.
import { writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { runnerImport } from 'vite';

/** [article, extra words that would give it away] */
const LIST = [
  ['Amelia Earhart', 'Putnam'],
  ['Coffee', 'coffea', 'caffeine', 'espresso', 'arabica', 'robusta'],
  ['Tour de France', 'tours', 'Vuelta', 'Giro', 'yellow'],
  ['Trans-Siberian Railway', 'Siberia', 'Siberian', 'rail', 'railways'],
  ['Napoleon', 'Bonaparte', 'Napoleonic'],
  ['James Bond', '007', 'Fleming', 'Goldfinger', 'Casino', 'Spectre', 'Skyfall', 'Moonraker', 'Connery', 'Goldeneye', 'MI6'],
  ['Hannibal', 'Barca', 'Barcid', 'Carthage', 'Carthaginian', 'elephant'],
  ['The Beatles', 'Beatles', 'Lennon', 'McCartney', 'Starr', 'Ringo', 'Harrison', 'Beatlemania', 'Abbey', 'Penny', 'Strawberry', 'Rock'],
  ['Concorde', 'supersonic', 'Aérospatiale', 'BAC', 'transatlantic', 'Flight', 'Tupolev'],
  ['Titanic', 'RMS', 'White Star', 'Harland', 'iceberg', 'Olympic', 'Molly'],
  ['Pizza', 'pizzeria', 'margherita'],
  ['Silk Road', 'silk'],
  ['Ernest Shackleton', 'Endurance', 'Nimrod', 'Quest', 'Discovery'],
  ['Apollo 11', 'NASA', 'Armstrong', 'Aldrin', 'lunar', 'moon', 'Kennedy', 'Space', 'spacecraft', 'Saturn', 'Johnson', 'Columbia', 'Eagle'],
];

const { window } = new JSDOM('', { url: 'https://example.org/' });
for (const k of ['window', 'document', 'Node', 'NodeFilter', 'HTMLElement', 'Element']) globalThis[k] = window[k];

// Wikipedia limits unpaced requests: one at a time, spaced out, waiting as long as it asks after a 429.
const rawFetch = fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let queue = Promise.resolve();
globalThis.fetch = (...args) => {
  const job = queue.then(async () => {
    for (let tries = 0; ; tries++) {
      await wait(1500);
      const res = await rawFetch(...args);
      if (res.status !== 429 || tries === 5) return res;
      await wait((Number(res.headers.get('retry-after')) || 30) * 1000);
    }
  });
  queue = job.catch(() => {});
  return job;
};

const load = async (f) => (await runnerImport(`./src/${f}.ts`)).module;
const { loadArticle } = await load('wikiglobe/wiki');
const { loadArticleHtml, NON_PROSE } = await load('wikiglobe/article');
const { ArticleIndex } = await load('wikiglobe/relevance');
const { filterPlaces } = await load('wikiglobe/filter');
const { indexYears, yearLabel } = await load('wikiglobe/timeline');
const { censor, giveaways, hasGiveaway } = await load('game');

const PINS = 24;
const clean = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:)])/g, '$1').trim();
const sentences = (s) => [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(s)].map((x) => clean(x.segment));
/** Drops pronunciations, dates and translations, which sit in (nested) brackets. */
const noBrackets = (s) => {
  for (let prev; prev !== s; ) s = (prev = s).replace(/\s*\([^()]*\)/g, '');
  return s;
};

async function redirects(title) {
  const out = [];
  let cont = {};
  do {
    const q = new URLSearchParams({
      action: 'query', format: 'json', formatversion: '2', titles: title, redirects: '1',
      prop: 'redirects', rdnamespace: '0', rdprop: 'title|fragment', rdlimit: 'max', ...cont,
    });
    const res = await fetch(`https://en.wikipedia.org/w/api.php?${q}`);
    if (!res.ok) throw new Error(`redirects ${res.status}`);
    const json = await res.json();
    // A redirect to a section is a subtopic, not another name.
    out.push(...(json.query.pages[0].redirects ?? []).filter((r) => !r.fragment).map((r) => r.title));
    cont = json.continue;
  } while (cont);
  return out;
}

async function build([name, ...extra]) {
  const { title, places } = await loadArticle(name);
  const root = document.createElement('div');
  root.innerHTML = await loadArticleHtml(title);
  const { ranked } = new ArticleIndex(root).score(filterPlaces(places, false));

  const lead = [...root.querySelectorAll('section[data-mw-section-id="0"] > p')].find((p) => p.textContent.trim().length > 80);
  const bold = [...lead.querySelectorAll('b')].map((b) => b.textContent);
  const words = giveaways([title, ...bold, ...extra]);

  const pins = ranked.filter((p) => !hasGiveaway(p.title, words)).slice(0, PINS);
  const top = pins[0].score;
  root.querySelectorAll('.mw-ref, sup, style').forEach((x) => x.remove());

  const opening = [];
  for (const s of sentences(noBrackets(lead.textContent))) {
    opening.push(s);
    if (opening.join(' ').length >= 90) break;
  }
  // A body sentence about one of the pins, so it ties the map to the story.
  const body = [...root.querySelectorAll('section:not([data-mw-section-id="0"]) p')]
    .filter((p) => !p.closest(NON_PROSE)).flatMap((p) => sentences(noBrackets(p.textContent)));
  const sentence = pins
    .map((p) => p.title.split(',')[0].replace(/ \(.*/, ''))
    .flatMap((n) => body.filter((s) => s.length > 70 && s.length < 220 && /[\p{Ll}\d]{2}[."”]+$/u.test(s) && !s.endsWith('..') && s.includes(n) && !hasGiveaway(s, words)))[0]
    ?? body.find((s) => s.length > 70 && s.length < 260);

  const sections = [...root.querySelectorAll('h2')].filter((h) => !h.closest(NON_PROSE)).map((h) => censor(clean(h.textContent), words));
  const years = [...indexYears(root).values()].sort((a, b) => b.count - a.count).slice(0, 6).sort((a, b) => a.year - b.year);

  return {
    title,
    aliases: await redirects(title),
    pins: pins.map((p) => ({ title: p.title, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), w: +(p.score / top).toFixed(2) })),
    years: years.map((y) => yearLabel(y.year)),
    sections,
    sentence: censor(sentence, words),
    opening: censor(opening.join(' '), words),
  };
}

const puzzles = [];
for (const entry of LIST) {
  puzzles.push(await build(entry)); // one at a time, to stay polite to Wikipedia
  const p = puzzles.at(-1);
  console.log(`\n== ${p.title} (${p.pins.length} pins, ${p.aliases.length} aliases)\n ${p.pins.map((x) => x.title).join(' · ')}\n ${p.years.join(' ')}\n ${p.sections.join(' / ')}\n S: ${p.sentence}\n O: ${p.opening}`);
}
writeFileSync('src/puzzles.json', JSON.stringify(puzzles));
