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
test('refuses the same link twice, ignoring tracking tags', () => {
  assert.match(check([item(), item({ url: 'https://www.example.com/a/?utm_source=x' })])[0], /twice/);
});
test('quiet must be known topics', () => assert.match(check([item()], { quiet: ['Sports'] })[0], /quiet/));
test('the id depends only on the link, not its tracking tags', () => {
  assert.equal(lib.itemId('https://www.example.com/a/?utm_source=x'), lib.itemId('https://example.com/a'));
  assert.notEqual(lib.itemId('https://example.com/a'), lib.itemId('https://example.com/b'));
  assert.match(lib.itemId('https://example.com/a'), /^dig_[0-9a-f]{12}$/);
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
