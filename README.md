# Wiki Globe Daily

A daily guessing game built from [Wiki Globe](https://github.com/TheCakeBoss/wikiglobe). Every pin
on the globe is a place mentioned in one Wikipedia article: name the article in six guesses. Each
miss reveals a clue (main places, years, section headings, a censored sentence, the opening).

Purely static: no server, accounts or keys. Progress stays in the visitor's browser.

- `npm install`, then `npm run dev`. `?n=3` opens puzzle 3.
- `npm test` checks the rules and that no clue names its answer. `npm run build` writes `dist/`.
- `npm run puzzles` rebuilds `src/puzzles.json` from the list in `scripts/build-puzzles.mjs`
  (needs internet, takes a few minutes). Append articles; don't reorder them.
- `src/wikiglobe/` is copied unchanged from Wiki Globe at `f7a6178`.

Clue text is adapted from Wikipedia (CC BY-SA 4.0). Map: OpenFreeMap, OpenMapTiles, OpenStreetMap.
