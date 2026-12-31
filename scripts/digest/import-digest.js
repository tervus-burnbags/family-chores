#!/usr/bin/env node
// Write one day's digest to families/{id}/digest/days/{date}.
//
//   node import-digest.js ..\..\digest-inbox\2026-12-29.json --dry-run
//   node import-digest.js ..\..\digest-inbox\2026-12-29.json
//
// Input: { "date": "YYYY-MM-DD", "items": [...], "quiet": ["bengals"] }.
// Games today and tomorrow are added from ESPN (games.js), and stories are put in page order (TOPICS).
// Re-running a day replaces it. Ids come from the link, so votes stay attached. A link used in the last 7 days is refused unless
// the item has "update": true; that check reads digest/seen, a small record of links kept for 7 days. Only the current day's
// stories stay on the Hub (Travis, 2026-12-30). Votes are never removed.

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

  const admin = lib.initAdmin();
  const familyId = lib.resolveFamilyId(flags.family);
  const ref = lib.digestRef(admin, familyId);
  const seenReference = lib.seenRef(admin, familyId);
  const [existing, seenNow] = await Promise.all([
    ref.once('value').then((s) => s.val() || {}),
    seenReference.once('value').then((s) => s.val() || {})
  ]);
  const day = lib.parseISODate(digest.date);
  const age = (key) => {
    const d = lib.parseISODate(key);
    return d ? Math.round((day.getTime() - d.getTime()) / 86400000) : null;
  };

  // What has already been covered, from the record of links.
  const recent = new Map();
  Object.values(seenNow).forEach((entry) => {
    if (!entry || !entry.url || entry.date === digest.date) return;
    const a = age(entry.date);
    if (a !== null && a > 0 && a <= lib.REPEAT_DAYS) recent.set(lib.urlKey(entry.url), entry.date);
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

  // The record of links: add today's, drop anything past SEEN_DAYS.
  const seenUpdates = {};
  Object.values(items).forEach((item) => {
    seenUpdates[item.id] = { id: item.id, url: item.url, headline: item.headline, topic: item.topic, date: digest.date };
  });
  Object.keys(seenNow).forEach((id) => {
    const a = seenNow[id] && seenNow[id].date ? age(seenNow[id].date) : null;
    if (a === null || a > lib.SEEN_DAYS) seenUpdates[id] = null;
  });

  const tag = dryRun ? '[dry run] ' : '';
  console.log(tag + digest.date + ': ' + stories.length + ' stories' +
    (existing[digest.date] ? ', replacing the earlier version' : '') + (old.length ? '; removing old days: ' + old.join(', ') : ''));
  Object.values(items).forEach((item) => console.log('  ' + item.id + '  ' + item.topic + '  ' + item.headline));
  if (dryRun) { console.log('Nothing was written.'); return; }
  await ref.update(updates);
  await seenReference.update(seenUpdates);
  const saved = (await ref.child(digest.date + '/items').once('value')).val() || {};
  if (Object.keys(saved).length !== stories.length) lib.die('Read-back mismatch: ' + Object.keys(saved).length + ' saved.');
  console.log('Written and read back: ' + Object.keys(saved).length + ' stories.');
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('Import failed: ' + (err.message || err));
  process.exit(1);
});
