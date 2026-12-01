// Adds the next article from top200.json to src/puzzles.json: `npm run puzzle`. Or name the articles to
// add: `npm run puzzle -- "Julius Caesar" Napoleon`. Reuses Wiki Globe's own
// loading and scoring, with jsdom standing in for the browser.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { runnerImport } from 'vite';


/** Extra words that would give an article away. */
const HIDE = {
  Napoleon: ['Bonaparte', 'Napoleonic'],
  Stonehenge: ['henge', 'henges'],
  'Strait of Hormuz': ['Hormoz', 'Hormozgan', 'Ormuz'],
  'Great Wall of China': ['Chinese', 'walls'],
  'Julius Caesar': ['Caesarean', 'Caesarea', 'Julian'],
  'Barack Obama': ['Obamacare', 'Barack', 'Hussein'],
  'Amelia Earhart': ['Putnam'],
  Titanic: ['RMS', 'White Star', 'Harland', 'iceberg', 'Olympic', 'Molly'],
  'The Beatles': ['Lennon', 'McCartney', 'Starr', 'Ringo', 'Harrison', 'Abbey', 'Penny', 'Strawberry', 'Rock'],
  'John Lennon': ['Beatles', 'Lennon', 'Strawberry', 'Rock'],
  'United States': ['America', 'American', 'US'],
  'United Kingdom': ['Britain', 'British', 'UK'],
  Canada: ['Canadian'], France: ['French'], Germany: ['German'], China: ['Chinese'],
  Turkey: ['Turkish', 'Turkic', 'Türkiye'], Philippines: ['Philippine', 'Filipino'], 'Soviet Union': ['USSR', 'Soviet'],
  'Chernobyl disaster': ['Pripyat', 'reactor', 'nuclear'],
  'September 11 attacks': ['9/11', 'World Trade', 'Trade', 'Pentagon', 'Flight', 'Memorial', 'attack'],
};

const shuffleKey = (t) => createHash('sha1').update(t).digest('hex');
/** Scattered so the order doesn't follow popularity, the same way every time. */
const LIST = JSON.parse(readFileSync('scripts/top200.json', 'utf8')).sort((a, b) => (shuffleKey(a) < shuffleKey(b) ? -1 : 1));

const { window } = new JSDOM('', { url: 'https://example.org/' });
for (const k of ['window', 'document', 'Node', 'NodeFilter', 'HTMLElement', 'Element']) globalThis[k] = window[k];

// Replies are kept in .cache.local so a rebuild after changing HIDE doesn't download again; delete it to refresh.
const CACHE = '.cache.local';
mkdirSync(CACHE, { recursive: true });
// Wikipedia limits unpaced requests: one at a time, spaced out, waiting as long as it asks after a 429.
const rawFetch = fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let queue = Promise.resolve();
globalThis.fetch = (...args) => {
  const file = `${CACHE}/${shuffleKey(String(args[0]))}`;
  if (existsSync(file)) return Promise.resolve(new Response(readFileSync(file)));
  const job = queue.then(async () => {
    for (let tries = 0; ; tries++) {
      await wait(1000);
      const res = await rawFetch(...args);
      if (res.ok) {
        const body = Buffer.from(await res.arrayBuffer());
        writeFileSync(file, body);
        return new Response(body);
      }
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
const { indexYears, topYears } = await load('wikiglobe/timeline');
const { censor, giveaways, hasGiveaway } = await load('game');

const PINS = 40;
const YEARS = 10;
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

async function build(name) {
  const { title, places } = await loadArticle(name);
  const root = document.createElement('div');
  root.innerHTML = await loadArticleHtml(title);
  const { ranked } = new ArticleIndex(root).score(filterPlaces(places, false));

  const lead = [...root.querySelectorAll('section[data-mw-section-id="0"] > p')].find((p) => p.textContent.trim().length > 80);
  if (!lead) throw new Error('no opening');
  const bold = [...lead.querySelectorAll('b')].map((b) => b.textContent);
  const words = giveaways([title, ...bold, ...(HIDE[title] ?? [])]);

  // Names with brackets are often everyday words ("Love (Cirque du Soleil)"), so only their links are
  // counted. Very short names aren't counted in the text either. Ties keep relevance order.
  const pins = ranked
    .filter((p) => !hasGiveaway(p.title, words))
    .map((p) => ({ title: p.title, lat: +p.lat.toFixed(4), lon: +p.lon.toFixed(4), count: p.title.includes('(') ? p.links : Math.max(p.mentions, p.links) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, PINS);
  root.querySelectorAll('.mw-ref, sup, style').forEach((x) => x.remove());

  const opening = [];
  for (const s of sentences(noBrackets(lead.textContent))) {
    opening.push(s);
    if (opening.join(' ').length >= 90) break;
  }
  const sections = [...root.querySelectorAll('h2')].filter((h) => !h.closest(NON_PROSE)).map((h) => censor(clean(h.textContent), words));
  const years = topYears(indexYears(root), YEARS).map(({ year, count }) => ({ year, count })).sort((a, b) => b.count - a.count);

  return {
    title,
    aliases: await redirects(title),
    pins,
    years,
    sections,
    opening: censor(opening.join(' '), words),
  };
}

// Appending keeps earlier days' puzzles where they are.
const puzzles = JSON.parse(readFileSync('src/puzzles.json', 'utf8'));
const done = new Set(puzzles.map((p) => p.title));
const named = process.argv.slice(2);
for (const name of named.length ? named : LIST) {
  if (done.has(name)) continue;
  const p = await build(name);
  if (done.has(p.title)) continue; // a redirect to one already used
  if (!p.pins.length) {
    console.log(`Skipped ${p.title}: no places`);
    continue;
  }
  puzzles.push(p);
  writeFileSync('src/puzzles.json', JSON.stringify(puzzles));
  console.log(`Added #${puzzles.length}: ${p.title}\n ${p.pins.map((x) => `${x.title} ${x.count}`).join(' · ')}\n ${p.years.map((y) => `${y.year} ${y.count}`).join(', ')}\n ${p.sections.join(' / ')}\n ${p.opening}`);
  if (!named.length) break;
}
