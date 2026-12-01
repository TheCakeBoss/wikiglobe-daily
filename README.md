# WikiGloble Daily

A daily guessing game built from [Wiki Globe](https://github.com/TheCakeBoss/wikiglobe). Every pin
on the globe is a place mentioned in one Wikipedia article: name the article in six guesses. Each
miss reveals a clue: 3 places, then 5 named places and 3 years, 10 and 10, half the section headings,
the other half, and the censored opening.

Purely static: no server, accounts or keys. Progress stays in the visitor's browser.

- `npm install`, then `npm run dev`. `?n=3` opens puzzle 3.
- `npm test` checks the rules and that no clue names its answer. `npm run build` writes `dist/`.
- `npm run puzzle` adds the next puzzle (or `npm run puzzle -- "Julius Caesar"`, a named one) to `src/puzzles.json` from `scripts/top200.json` (the most viewed
  articles, listed by `node scripts/top-articles.mjs`). Needs internet. Check it for giveaways, adding
  any to `HIDE` in the script.
- `src/wikiglobe/` is copied unchanged from Wiki Globe at `f7a6178`.

Clue text is adapted from Wikipedia (CC BY-SA 4.0). Map: OpenFreeMap, OpenMapTiles, OpenStreetMap.
