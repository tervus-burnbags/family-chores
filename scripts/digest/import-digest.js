#!/usr/bin/env node
// Write one day's digest to families/{id}/digest/days/{date}.
//
//   node import-digest.js ..\..\digest-inbox\2026-12-29.json --dry-run
//   node import-digest.js ..\..\digest-inbox\2026-12-29.json
//
// Input: { "date": "YYYY-MM-DD", "items": [...], "quiet": ["bengals"] }.
// Games today and tomorrow are added from ESPN (games.js), and stories are put in page order (TOPICS).
// Re-running a day replaces it. Ids come from the link, so votes stay attached. A link used in the last 7 days is refused unless the
// item has "update": true. Digests over 30 days old are removed; votes never are.

const fs = require('fs');
const path = require('path');
const lib = require('./_lib');
const { getGames } = require('./games');

async function main() {
  const { positional, flags } = lib.parseCliArgs(process.argv.slice(2));
  const dryRun = Boolean(flags['dry-run']);
  // parseCliArgs lets a bare flag swallow the next word; accept the file either side.
  const file = positional[0] || (typeof flags['dry-run'] === 'string' ? flags['dry-run'] : '');
  if (!file) lib.die('Usage: node import-digest.js <digest.json> [--family <id>] [--dry-run]');
  let digest;
  try {
    digest = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8').replace(/^\uFEFF/, ''));
  } catch (e) {
    lib.die('Could not read ' + file + ': ' + e.message);
  }

  const { errors, warnings } = lib.validateDigest(digest);
  warnings.forEach((w) => console.log('Note: ' + w));
  if (errors.length) {
    console.error('Not written. ' + errors.length + ' problem(s):');
    errors.forEach((e) => console.error('  ' + e));
    process.exit(1);
  }

  const ref = lib.digestRef(lib.initAdmin(), lib.resolveFamilyId(flags.family));
  const existing = (await ref.once('value')).val() || {};
  const day = lib.parseISODate(digest.date);
  const age = (key) => {
    const d = lib.parseISODate(key);
    return d ? Math.round((day.getTime() - d.getTime()) / 86400000) : null;
  };

  const recent = new Map();
  Object.keys(existing).forEach((key) => {
    const a = age(key);
    Object.values((existing[key] && existing[key].items) || {}).forEach((item) => {
      if (a > 0 && a <= lib.REPEAT_DAYS) recent.set(lib.urlKey(item.url), key);
    });
  });
  const repeats = digest.items.filter((item) => !item.update && recent.has(lib.urlKey(item.url)));
  if (repeats.length) {
    console.error('Not written. Already used in the last ' + lib.REPEAT_DAYS + ' days:');
    repeats.forEach((item) => console.error('  ' + item.headline + '  (' + recent.get(lib.urlKey(item.url)) + ')'));
    process.exit(1);
  }

  const games = await getGames(digest.date);
  games.warnings.forEach((w) => console.log('Note: ' + w));
  const stories = lib.inPageOrder((games.item ? [games.item] : []).concat(digest.items));

  const items = {};
  stories.forEach((item, i) => {
    const id = lib.itemId(item.url);
    items[id] = {
      id, order: i, topic: item.topic,
      headline: lib.text(item.headline), summary: lib.text(item.summary),
      url: lib.text(item.url), source: lib.text(item.source), publishedAt: lib.text(item.publishedAt)
    };
    if (item.update) items[id].update = true;
    if (item.more && item.more.length) items[id].more = item.more.map((m) => ({ source: lib.text(m.source), url: lib.text(m.url) }));
  });
  const updates = {};
  updates[digest.date] = { date: digest.date, generatedAt: Date.now(), items, quiet: digest.quiet || [] };
  const old = Object.keys(existing).filter((key) => age(key) !== null && age(key) > lib.KEEP_DAYS);
  old.forEach((key) => { updates[key] = null; });

  const tag = dryRun ? '[dry run] ' : '';
  console.log(tag + digest.date + ': ' + stories.length + ' stories' +
    (existing[digest.date] ? ', replacing the earlier version' : '') + (old.length ? '; removing old days: ' + old.join(', ') : ''));
  Object.values(items).forEach((item) => console.log('  ' + item.id + '  ' + item.topic + '  ' + item.headline));
  if (dryRun) { console.log('Nothing was written.'); return; }
  await ref.update(updates);
  const saved = (await ref.child(digest.date + '/items').once('value')).val() || {};
  if (Object.keys(saved).length !== stories.length) lib.die('Read-back mismatch: ' + Object.keys(saved).length + ' saved.');
  console.log('Written and read back: ' + Object.keys(saved).length + ' stories.');
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('Import failed: ' + (err.message || err));
  process.exit(1);
});
