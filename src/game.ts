/** Game rules with no DOM, so they can be tested in Node. */

export interface Puzzle {
  title: string;
  /** Redirect titles that also count as the answer. */
  aliases: string[];
  /** Most mentioned first. */
  pins: { title: string; lat: number; lon: number; count: number }[];
  /** Most mentioned first; negative is BC. */
  years: { year: number; count: number }[];
  sections: string[];
  opening: string;
}

export interface Game {
  /** Article titles guessed; '' is a skip. */
  guesses: string[];
  won: boolean;
  /** Played on its own day, so it counts towards the streak. */
  daily: boolean;
}

export const MAX_GUESSES = 7;
export const isOver = (g: Game) => g.won || g.guesses.length >= MAX_GUESSES;

/** Puzzle number for a local calendar day. UTC arithmetic keeps daylight saving out of it. */
export const dayNumber = (d: Date) =>
  Math.max(1, (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 2)) / 86_400_000 + 1);

// shortcut: puzzles repeat after the last one, and adding more moves later days; append before they run out.
export const puzzleFor = (n: number, puzzles: Puzzle[]) => puzzles[(n - 1) % puzzles.length];

const norm = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_\s]+/g, ' ').replace(/[–—]/g, '-').replace(/[’]/g, "'").trim();

export const isCorrect = (guess: string, p: Puzzle) => [p.title, ...p.aliases].some((t) => norm(t) === norm(guess));

/** Wins in a row, ending today or (if today isn't finished) yesterday. */
export function streak(games: Record<string, Game>, today: number): number {
  const won = (n: number) => !!games[n]?.won && games[n].daily;
  let n = games[today] && isOver(games[today]) ? today : today - 1;
  let count = 0;
  for (; won(n); n--) count++;
  return count;
}

export const shareText = (n: number, g: Game, url: string) =>
  `WikiGloble Daily #${n} ${g.won ? g.guesses.length : 'X'}/${MAX_GUESSES}\n🌍 ${g.guesses
    .map((x, i) => (g.won && i === g.guesses.length - 1 ? '🟩' : x ? '🟥' : '⬜'))
    .join('')}\n${url}`;

const COMMON = new Set(['the', 'and', 'of', 'for', 'with', 'from', 'in', 'on', 'de', 'la', 'le']);

/** Words that would give an answer away. */
export const giveaways = (names: string[]) => [
  ...new Set(
    names.flatMap((n) => n.match(/[\p{L}\p{N}]+(?:\/\p{N}+)*/gu) ?? []).map((w) => w.toLowerCase()).filter((w) => w.length > 1 && !COMMON.has(w)),
  ),
];

/** Whole words, or words starting with a giveaway of four letters or more ("pizza" hides "pizzas"). */
const pattern = (words: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map((w) => (w.length > 3 ? `${w}[\\p{L}\\p{N}]*` : w)).join('|')})(?![\\p{L}\\p{N}])`, 'giu');

export const hasGiveaway = (text: string, words: string[]) => pattern(words).test(text);
export const censor = (text: string, words: string[]) => text.replace(pattern(words), '█████').replace(/█████(?:[\s-]+█████)+/g, '█████');
