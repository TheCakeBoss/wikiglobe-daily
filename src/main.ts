import './style.css';
import { dayNumber, isCorrect, isOver, MAX_GUESSES, puzzleFor, shareText, streak, type Game } from './game';
import { Globe } from './globe';
import puzzles from './puzzles.json';
import { attachSearch } from './search';
import { Timeline, yearLabel } from './wikiglobe/timeline';
import { toPageParam, wikipediaUrl } from './wikiglobe/wiki';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const link = (text: string, href: string) => Object.assign(document.createElement('a'), { textContent: text, href, target: '_blank', rel: 'noopener' });

// ------------------------------------------------------------------ saved games

const KEY = 'wgd:games';
let games: Record<string, Game> = {};
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  for (const [n, g] of Object.entries(saved as Record<string, Game>)) if (Array.isArray(g?.guesses)) games[n] = g;
} catch {
  /* no storage or damaged: start fresh */
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(games));
  } catch {
    /* storage blocked: the game still works, it just isn't remembered */
  }
};

// ------------------------------------------------------------------ this puzzle

const today = dayNumber(new Date());
const asked = Number(new URLSearchParams(location.search).get('n'));
// Prototype: any puzzle can be opened with ?n=, including ones still to come.
const last = Math.max(today, puzzles.length);
const n = Number.isInteger(asked) && asked >= 1 && asked <= last ? asked : today;
const puzzle = puzzleFor(n, puzzles);
const game: Game = (games[n] ??= { guesses: [], won: false, daily: n === today });

$('number').textContent = n === today ? `#${n} · Today` : `#${n}`;
for (const [id, to] of [['prev', n - 1], ['next', n + 1]] as const) {
  if (to >= 1 && to <= last) $<HTMLAnchorElement>(id).href = `?n=${to}`;
}

type Theme = 'dark' | 'light';
const root = document.documentElement;
const globe = new Globe($('globe'), root.dataset.theme as Theme);
const labelTheme = () => {
  const dark = root.dataset.theme === 'dark';
  $('theme').textContent = dark ? '☀' : '☾';
  $('theme').title = dark ? 'Light mode' : 'Dark mode';
  $('theme').setAttribute('aria-label', $('theme').title);
};
labelTheme();
$('theme').addEventListener('click', () => {
  const theme: Theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = theme;
  labelTheme();
  globe.setTheme(theme);
  try {
    localStorage.setItem('wgd:theme', theme);
  } catch {
    /* storage blocked: lasts until the page closes */
  }
});

const form = $<HTMLFormElement>('guess');
const input = $<HTMLInputElement>('guess-input');

function play(guess: string) {
  if (isOver(game)) return;
  if (guess && game.guesses.some((g) => g.toLowerCase() === guess.toLowerCase())) {
    $('message').textContent = `You already guessed ${guess}.`;
    return;
  }
  game.guesses.push(guess);
  game.won = !!guess && isCorrect(guess, puzzle);
  save();
  render();
  $('message').textContent = isOver(game) ? '' : `${guess ? `Not ${guess}.` : 'Skipped.'} New clue: ${CLUES[game.guesses.length].title.toLowerCase()}.`;
}

// ------------------------------------------------------------------ clues

const list = (items: string[]) => {
  const ul = el('ol', '', 'chips');
  ul.append(...items.map((t) => el('li', t)));
  return ul;
};

/** What the map and timeline show at each clue. */
const SHOWN = [
  { places: 3, years: 0, named: false },
  { places: 5, years: 3, named: true },
  { places: 10, years: 10, named: true },
];
const shownAt = (level: number) => SHOWN[Math.min(level, SHOWN.length) - 1];

function placesAndYears({ places, years }: (typeof SHOWN)[number]) {
  const div = el('div');
  const names = el('ol', '', 'chips');
  for (const p of puzzle.pins.slice(0, places)) {
    const b = el('button', `${p.title} ×${p.count}`) as HTMLButtonElement;
    b.type = 'button';
    b.addEventListener('click', () => globe.flyTo(p));
    const li = el('li');
    li.append(b);
    names.append(li);
  }
  div.append(names, list(puzzle.years.slice(0, years).map((y) => `${yearLabel(y.year)} ×${y.count}`)));
  return div;
}

/** An article can have fewer places or years than the clue allows for. */
const count = (n: number, have: number, word: string) => `${Math.min(n, have)} ${word}${Math.min(n, have) === 1 ? '' : 's'}`;
const top = ({ places, years }: (typeof SHOWN)[number]) =>
  `Top ${count(places, puzzle.pins.length, 'place')} and top ${count(years, puzzle.years.length, 'year')}`;
const headings = (items: string[]) => (items.length ? list(items) : el('p', 'None in this article.'));

const half = Math.ceil(puzzle.sections.length / 2);

/** One more each guess. */
const CLUES: { title: string; body: () => HTMLElement }[] = [
  { title: `Top ${count(3, puzzle.pins.length, 'place')}`, body: () => el('p', 'The most mentioned places. Bigger pins are mentioned more. Labels on the map are not clues.') },
  { title: top(SHOWN[1]), body: () => placesAndYears(SHOWN[1]) },
  { title: top(SHOWN[2]), body: () => placesAndYears(SHOWN[2]) },
  { title: 'First half of the section headings', body: () => headings(puzzle.sections.slice(0, half)) },
  { title: 'Second half of the section headings', body: () => headings(puzzle.sections.slice(half)) },
  { title: 'How the article opens', body: () => el('blockquote', puzzle.opening) },
];

/** Wiki Globe's timeline. It wants each year's mentions in the article, which would be spoilers, so it gets a blank one. */
const timeline = new Timeline($('timeline'), { onHover: () => {}, onSelect: () => {} });
const timelineYears = (n: number) => puzzle.years.slice(0, n).map((y) => ({ ...y, spans: [el('span')] })).sort((a, b) => a.year - b.year);

// ------------------------------------------------------------------ drawing

function render() {
  const over = isOver(game);
  const used = game.guesses.length;
  const level = over ? CLUES.length : used + 1;

  form.hidden = over;
  $('guesses').replaceChildren(
    ...Array.from({ length: MAX_GUESSES }, (_, i) => {
      const g = game.guesses[i];
      const right = game.won && i === used - 1;
      const li = el('li', g === undefined ? '' : g || 'Skipped', g === undefined ? '' : right ? 'right' : g ? 'wrong' : 'skipped');
      if (g) li.prepend(el('span', right ? '✓ ' : '✗ '));
      return li;
    }),
  );

  // Newest clue first, so it's always in view. Each map clue includes the one before, so only the latest shows.
  const from = Math.min(level, SHOWN.length) - 1;
  $('clues').replaceChildren(
    ...CLUES.slice(from, level).map((c, i) => {
      const s = el('section', '', 'clue');
      s.append(el('h2', `${from + i + 1}. ${c.title}`), c.body());
      return s;
    }).reverse(),
  );
  if (!over) $('clues').prepend(el('p', used === MAX_GUESSES - 1 ? 'Last guess.' : `Next clue: ${CLUES[level].title.toLowerCase()}.`, 'next'));

  const { places, years, named } = shownAt(level);
  void globe.setPins(puzzle.pins.slice(0, places), puzzle.pins[0].count, named);
  timeline.render(timelineYears(years));
  if (over) renderResult();
}

function renderResult() {
  const box = $('result');
  box.hidden = false;
  const wins = Object.values(games).filter((g) => g.won).length;
  const played = Object.values(games).filter(isOver).length;

  const share = el('button', 'Copy result') as HTMLButtonElement;
  share.type = 'button';
  share.addEventListener('click', async () => {
    const text = shareText(n, game, location.origin + location.pathname);
    try {
      await navigator.clipboard.writeText(text);
      share.textContent = 'Copied';
    } catch {
      window.prompt('Copy your result', text); // clipboard blocked
    }
  });

  const explore = el('p', '', 'explore');
  explore.append(
    link('Explore it on Wiki Globe', `https://thecakeboss.github.io/wikiglobe/?page=${encodeURIComponent(toPageParam(puzzle.title))}`),
    ' · ',
    link('Read it on Wikipedia', wikipediaUrl(puzzle.title)),
  );
  box.replaceChildren(
    el('p', game.won ? `Got it in ${game.guesses.length}. The article was` : 'Out of guesses. The article was'),
    el('h2', puzzle.title),
    explore,
    el('p', `Streak ${streak(games, today)} · Won ${wins} of ${played}`),
    share,
  );
  $('source').replaceChildren('Source: ', link(puzzle.title, wikipediaUrl(puzzle.title)), '.');

  if (n !== today) return;
  const clock = el('p');
  box.append(clock);
  const tick = () => {
    const now = new Date();
    const s = Math.max(0, Math.floor((+new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - +now) / 1000));
    clock.textContent = dayNumber(now) !== today ? 'A new puzzle is ready. Reload the page.'
      : `Next puzzle in ${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m ${s % 60}s`;
  };
  tick();
  setInterval(tick, 1000);
}

attachSearch(form, play);
$('skip').addEventListener('click', () => {
  input.value = '';
  play('');
});
render();
void globe.frame(puzzle.pins.slice(0, shownAt(game.guesses.length + 1).places));
