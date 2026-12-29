#!/usr/bin/env node
// Read the votes and the recent stories before writing a new digest.
//
//   node list-digest.js            (last 7 days)
//   node list-digest.js --days 14
//
// Prints JSON: vote totals by topic, every vote (newest first), and recent stories.

const lib = require('./_lib');

async function main() {
  const { flags } = lib.parseCliArgs(process.argv.slice(2));
  const days = Math.max(1, Number(flags.days) || lib.REPEAT_DAYS);
  const admin = lib.initAdmin();
  const familyId = lib.resolveFamilyId(flags.family);
  const [digests, feedback] = await Promise.all([
    lib.digestRef(admin, familyId).once('value'),
    lib.feedbackRef(admin, familyId).once('value')
  ]);

  const byTopic = {};
  lib.TOPICS.forEach((t) => { byTopic[t] = { shown: 0, yes: 0, no: 0 }; });
  const votes = Object.values(feedback.val() || {})
    .filter((v) => v && lib.VOTES.includes(v.vote))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
  votes.forEach((v) => { if (byTopic[v.topic]) byTopic[v.topic][v.vote] += 1; });

  const all = digests.val() || {};
  Object.values(all).forEach((d) => Object.values((d && d.items) || {}).forEach((item) => {
    if (byTopic[item.topic]) byTopic[item.topic].shown += 1;
  }));
  const recent = Object.keys(all).sort().reverse().slice(0, days).map((date) => ({
    date,
    quiet: all[date].quiet || [],
    items: Object.values(all[date].items || {}).sort((a, b) => a.order - b.order)
      .map((i) => ({ topic: i.topic, headline: i.headline, url: i.url, publishedAt: i.publishedAt }))
  }));
  console.log(JSON.stringify({
    byTopic,
    votes: votes.map((v) => ({ vote: v.vote, topic: v.topic, headline: v.headline, date: v.date })),
    recent
  }, null, 2));
}

main().then(() => process.exit(0)).catch((err) => {
  console.error('Read failed: ' + (err.message || err));
  process.exit(1);
});
