// Writes scripts/top200.json: English Wikipedia's most viewed articles, adding up every monthly
// top 1,000 since July 2015 (when Wikimedia's data starts). Run: node scripts/top-articles.mjs
// shortcut: months when an article missed the top 1,000 count as 0; fine for picking famous articles.
import { writeFileSync } from 'node:fs';

// Not articles, or lists that have no subject to guess.
const SKIP = /^(Main_Page|Special:|Wikipedia:|Portal:|File:|Help:|Category:|Template:|User:|Talk:|-$|404\.php|Undefined$|Deaths_in_|List_of_|Lists_of_|Search$|index\.html)/i;
// Adult pages, and pages whose views come mostly from bots and mistyped addresses.
const NOISE = /^(XHamster|\.?xxxx?$|XXX[_:](\(|_)?|XNXX|XVideos|Pornhub|Mia_Khalifa|Sex$|Null$|HTTP_404|Web_scraping|F5_Networks|AMGTV|Wiki$|BBC_World_Service)/i;
const total = new Map();
const now = new Date();
for (let y = 2015, m = 7; y < now.getUTCFullYear() || m <= now.getUTCMonth(); m === 12 ? (y++, m = 1) : m++) {
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${y}/${String(m).padStart(2, '0')}/all-days`;
  let res;
  for (let tries = 0; tries < 5; tries++) {
    await new Promise((r) => setTimeout(r, 1000));
    res = await fetch(url);
    if (res.status !== 429) break;
    await new Promise((r) => setTimeout(r, (Number(res.headers.get('retry-after')) || 30) * 1000));
  }
  if (res.status === 404) {
    console.log(`no data for ${y}-${m}`); // Wikimedia has gaps
    continue;
  }
  if (!res.ok) throw new Error(`${y}-${m}: ${res.status}`);
  for (const a of (await res.json()).items[0].articles) {
    if (!SKIP.test(a.article) && !NOISE.test(a.article)) total.set(a.article, (total.get(a.article) ?? 0) + a.views);
  }
}
const top = [...total].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([t]) => t.replace(/_/g, ' '));
writeFileSync('scripts/top200.json', JSON.stringify(top, null, 1) + '\n');
console.log(top.join(' · '));
