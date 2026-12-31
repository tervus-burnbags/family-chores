// node --test scripts/digest/digest.test.js   (no database access)
const test = require('node:test');
const assert = require('node:assert');
const lib = require('./_lib');

const item = (over) => Object.assign({
  topic: 'world', headline: 'A headline', summary: 'One. Two.', url: 'https://example.com/a',
  source: 'Example', publishedAt: '2026-12-29'
}, over);
const check = (items, over) => lib.validateDigest(Object.assign({ date: '2026-12-29', items, quiet: [] }, over)).errors;

test('counts sentences without tripping on abbreviations or decimals', () => {
  assert.equal(lib.countSentences('The U.S. economy grew 2.5% in Nov. and Dr. Lee agreed. Rates held.'), 2);
  assert.equal(lib.countSentences('He said "no." She left! Why?'), 3);
});
test('accepts a normal digest', () => assert.deepEqual(check([item()]), []));
test('refuses six sentences', () => assert.match(check([item({ summary: 'A b. C d. E f. G h. I j. K l.' })])[0], /6 sentences/));
test('refuses an unknown topic, a non-https link, markup and a stale story', () => {
  assert.match(check([item({ topic: 'fitness' })])[0], /unknown topic/);
  assert.match(check([item({ url: 'http://example.com' })])[0], /https/);
  assert.match(check([item({ headline: '<b>x</b>' })])[0], /plain text/);
  assert.match(check([item({ publishedAt: '2026-12-10' })])[0], /19 days old/);
  assert.match(check([item({ publishedAt: '2026-12-30' })])[0], /after the digest date/);
});
test('the daily extras are not judged on their page date', () => {
  // Britannica, the Library of Congress, Merriam-Webster and BBC country profiles carry old dates or none.
  assert.deepEqual(check([item({ topic: 'history', publishedAt: '2019-07-20' })]), []);
  assert.deepEqual(check([item({ topic: 'word', publishedAt: undefined })]), []);
  assert.deepEqual(check([item({ topic: 'country', publishedAt: '2016-01-04' })]), []);
  // Science gets a week; news topics keep their 3 days.
  assert.deepEqual(check([item({ topic: 'science', publishedAt: '2026-12-25' })]), []);
  assert.match(check([item({ topic: 'science', publishedAt: '2026-12-21' })])[0], /8 days old/);
  assert.match(check([item({ topic: 'charlotte', publishedAt: '2026-12-21' })])[0], /8 days old/);
  // The format and future-date checks still apply to every topic.
  assert.match(check([item({ topic: 'history', publishedAt: '12/29/2026' })])[0], /YYYY-MM-DD/);
  assert.match(check([item({ topic: 'word', publishedAt: '2026-12-30' })])[0], /after the digest date/);
  // An old extra raises no "days old" warning either.
  const { warnings } = lib.validateDigest({ date: '2026-12-29', items: [item({ topic: 'history', publishedAt: '2019-07-20' })], quiet: [] });
  assert.equal(warnings.filter((w) => /days old/.test(w)).length, 0);
});
test('a 5-day-old Charlotte story is fine but a 5-day-old fast topic is not', () => {
  assert.deepEqual(check([item({ topic: 'charlotte', publishedAt: '2026-12-24' })]), []);
  assert.match(check([item({ topic: 'world', publishedAt: '2026-12-24' })])[0], /5 days old/);
});
test('only news stories count against the limit', () => {
  const news = (n) => Array.from({ length: n }, (_, i) => item({ url: 'https://example.com/n' + i }));
  const extras = ['history', 'word', 'science', 'country'].map((topic, i) => item({ topic, url: 'https://example.com/x' + i, publishedAt: undefined }));
  assert.deepEqual(check(news(20).concat(extras)), []);
  assert.match(check(news(21))[0], /21 news stories; the limit is 20/);
  assert.match(check(news(21).concat(extras))[0], /21 news stories; the limit is 20/);
});
test('refuses the same link twice, ignoring tracking tags', () => {
  assert.match(check([item(), item({ url: 'https://www.example.com/a/?utm_source=x' })])[0], /twice/);
});
test('quiet must be known topics', () => assert.match(check([item()], { quiet: ['Sports'] })[0], /quiet/));
test('the id depends only on the link, not its tracking tags', () => {
  assert.equal(lib.itemId('https://www.example.com/a/?utm_source=x'), lib.itemId('https://example.com/a'));
  assert.notEqual(lib.itemId('https://example.com/a'), lib.itemId('https://example.com/b'));
  assert.match(lib.itemId('https://example.com/a'), /^dig_[0-9a-f]{12}$/);
});

test('games: right day in Eastern time, order, channel, and finished games left out', () => {
  const { readGame, buildItem } = require('./games');
  const ev = (date, over) => ({
    date, timeValid: true, links: [{ href: 'https://www.espn.com/x/game/_/gameId/' + Date.parse(date) + '/a-b' }],
    competitions: [Object.assign({
      status: { type: { name: 'STATUS_SCHEDULED' } }, notes: [], broadcasts: [{ media: { shortName: 'USA Net' } }],
      competitors: [{ homeAway: 'away', team: { id: '1', displayName: 'Us' } }, { homeAway: 'home', team: { id: '2', displayName: 'Them' } }]
    }, over)]
  });
  const team = { name: 'Bengals', id: '1' };
  // 8:15 PM Eastern on Dec 31 is already Jan 1 in UTC.
  const late = readGame(team, ev('2027-01-01T01:15Z'), '2026-12-30');
  assert.equal(late.line, 'Tomorrow, 8:15 PM ET: Bengals at Them, on USA Network');
  const today = readGame(team, ev('2026-12-30T17:00Z'), '2026-12-30');
  assert.equal(today.line, 'Today, noon ET: Bengals at Them, on USA Network');
  assert.equal(readGame(team, ev('2027-01-01T17:00Z'), '2026-12-30'), null);
  assert.equal(readGame(team, ev('2026-12-30T17:00Z', { status: { type: { name: 'STATUS_FINAL', completed: true } } }), '2026-12-30'), null);
  const item = buildItem([late, today], '2026-12-30');
  assert.equal(item.headline, 'Bengals today; Bengals tomorrow');
  assert.equal(item.summary.split('\n')[0], today.line);
  assert.equal(buildItem([], '2026-12-30'), null);
});
test('names a channel the family has when there is one, and says when there is none', () => {
  const { pickChannel } = require('./games');
  assert.equal(pickChannel(['ESPN2', 'Disney+'], ['disney+']), ', on Disney+');
  assert.equal(pickChannel(['USA Net', 'Universo'], ['espn']), ', on USA Network (not one of our channels)');
  assert.equal(pickChannel(['Fox'], ['fox']), ', on FOX');
  assert.equal(pickChannel([], ['espn']), '');
});
test('stories go in page order, sports last, keeping their order within a section', () => {
  const out = lib.inPageOrder([{ topic: 'gators', n: 1 }, { topic: 'games' }, { topic: 'talk', n: 1 }, { topic: 'world' }, { topic: 'talk', n: 2 }]);
  assert.deepEqual(out.map((x) => x.topic + (x.n || '')), ['world', 'talk1', 'talk2', 'games', 'gators1']);
});
test('a digest file may not write its own games', () => assert.match(check([item({ topic: 'games' })])[0], /import adds/));
test('reads the Google Trends feed, busiest first', () => {
  const { parseTrends } = require('./trends');
  const t = parseTrends('<item><title>small</title><ht:approx_traffic>100+</ht:approx_traffic></item><item><title>a &amp; b</title><ht:approx_traffic>5000+</ht:approx_traffic><ht:news_item><ht:news_item_title>N</ht:news_item_title><ht:news_item_url>https://x.com</ht:news_item_url></ht:news_item></item>');
  assert.equal(t[0].search, 'a & b');
  assert.equal(t[0].news[0].title, 'N');
});

test('every topic has a title in the app', () => {
  const { TOPICS } = require('./_lib');
  const html = require('fs').readFileSync(require('path').join(__dirname, '../../index.html'), 'utf8');
  const titles = html.match(/DIGEST_TOPIC_TITLES = \{([\s\S]*?)\}/)[1];
  for (const key of TOPICS) assert.match(titles, new RegExp('\\b' + key + ':'), key);
});

test('other articles: up to 3, https, not the main link', () => {
  const m = { source: 'B', url: 'https://example.org/b' };
  assert.deepEqual(check([item({ more: [m] })]), []);
  assert.match(check([item({ more: [m, m, m, m] })])[0], /at most 3/);
  assert.match(check([item({ more: [{ source: 'B', url: 'http://example.org/b' }] })])[0], /https/);
  assert.match(check([item({ more: [{ source: 'B', url: 'https://example.com/a' }] })])[0], /repeats/);
});
