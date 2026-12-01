import assert from 'node:assert/strict';
import { test } from 'node:test';
import { censor, dayNumber, giveaways, hasGiveaway, isCorrect, puzzleFor, shareText, streak, type Puzzle } from '../src/game.ts';
import puzzles from '../src/puzzles.json' with { type: 'json' };

const p = { title: 'Café', aliases: ['RMS Titanic'] } as unknown as Puzzle;

test('day number', () => {
  assert.equal(dayNumber(new Date(2026, 11, 2, 0, 1)), 1);
  assert.equal(dayNumber(new Date(2026, 11, 3, 23, 59)), 2);
  assert.equal(dayNumber(new Date(2020, 0, 1)), 1);
  // Every local day is exactly one apart, across both daylight saving changes.
  for (let i = 0; i < 400; i++) assert.equal(dayNumber(new Date(2026, 11, 2 + i)), i + 1);
});

test('guesses', () => {
  assert.ok(isCorrect('cafe', p) && isCorrect(' rms_titanic ', p));
  assert.ok(!isCorrect('Titan', p) && !isCorrect('', p));
});

test('streak', () => {
  const win = { guesses: ['x'], won: true, daily: true };
  assert.equal(streak({ 1: win, 2: win }, 3), 2);
  assert.equal(streak({ 1: win, 2: win, 3: { ...win, guesses: ['a', 'b'], won: false } }, 3), 2); // today unfinished
  assert.equal(streak({ 1: win, 2: win, 3: { guesses: Array(6).fill('a'), won: false, daily: true } }, 3), 0);
  assert.equal(streak({ 1: win, 2: { ...win, daily: false } }, 3), 0); // archive plays don't count
});

test('censoring', () => {
  const words = giveaways(['Tour de France', 'Pizza']);
  assert.equal(censor('The Tour de France sells pizzas', words), 'The █████ de █████ sells █████');
  assert.equal(censor('Silk Road trade', giveaways(['Silk Road'])), '█████ trade');
  assert.equal(censor('known as 9/11', giveaways(['9/11'])), 'known as █████');
  assert.ok(!hasGiveaway('Franklin, Detour', words));
});

test('share text', () => {
  assert.equal(shareText(3, { guesses: ['a', '', 'b'], won: true, daily: true }, 'u'), 'WikiGloble Daily #3 3/6\n🌍 🟥⬜🟩\nu');
});

test('every puzzle has places and an opening and does not leak its answer', () => {
  assert.equal(new Set(puzzles.map((x) => x.title)).size, puzzles.length);
  assert.equal(puzzleFor(puzzles.length + 1, puzzles), puzzles[0]);
  for (const x of puzzles) {
    assert.ok(x.pins.length && x.opening, x.title);
    const clues = [...x.pins.map((q) => q.title), ...x.sections, x.opening].join(' | ');
    assert.ok(!hasGiveaway(clues, giveaways([x.title])), `${x.title} leaks`);
    for (const list of [x.pins, x.years]) {
      assert.ok(list.every((y, i) => !i || list[i - 1].count >= y.count), `${x.title} is out of frequency order`);
    }
  }
});
