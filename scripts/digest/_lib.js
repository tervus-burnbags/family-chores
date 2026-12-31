// Shared helpers for the daily digest scripts (import-digest.js, list-digest.js).
// Contract: DIGEST_SCHEMA.md. Firebase access, the family ID and CLI parsing come
// from the events scripts: same service-account.json and family-id.txt, and
// firebase-admin is installed in scripts/events/node_modules.
//
// Rebuilt 2026-12-29 by the Chores AI after it overwrote the Governor's first
// version by mistake; the API is the one import-digest.js, list-digest.js and
// digest.test.js use.

const crypto = require('crypto');
const events = require('../events/_lib');

// 'games' is added by import-digest.js from games.js; a digest file may not contain it.
// The order is the page order, like a newspaper: front page, local, tech and life, sports last.
const TOPICS = [
  'world', 'us', 'talk',
  'charlotte', 'nc', 'schools', 'events',
  'ai', 'interests', 'projects', 'celebs',
  'history', 'word', 'science', 'country',
  'games', 'sports', 'liverpool', 'gators', 'bearcats', 'bengals', 'charlottefc'
];
// Topics that move slowly: a story up to SLOW_MAX_AGE days old is fine if he hasn't had it.
const SLOW_TOPICS = ['events', 'schools', 'nc', 'charlotte', 'interests', 'projects', 'science'];
// The four daily extras (DIGEST_PROFILE.md): written fresh each day, not news, so they never
// count against MAX_STORIES.
const EXTRA_TOPICS = ['history', 'word', 'science', 'country'];
// Of those, three are reference pages with an old date or none at all (Britannica, the Library
// of Congress, Merriam-Webster, BBC country profiles): their age says nothing, so don't judge it.
const UNDATED_TOPICS = ['history', 'word', 'country'];
const VOTES = ['yes', 'no'];
const MAX_STORIES = 20;
const MAX_SENTENCES = 5;
const MAX_WORDS = 110;
const MAX_MORE = 3;
const MAX_HEADLINE_CHARS = 120;
const FAST_MAX_AGE = 3;   // days; past 1 day it's a warning, past 3 an error
const SLOW_MAX_AGE = 7;
const REPEAT_DAYS = 7;    // a link used this recently is refused unless "update": true
// Travis, 2026-12-30: "Don't need to save the old news. One day is enough." So the Hub keeps
// today only, and a small record of links (digest/seen) remembers what was covered, so the
// repeat check still works without keeping the old stories around.
const KEEP_DAYS = 0;
const SEEN_DAYS = 7;

function digestRef(admin, familyId) {
  return admin.database().ref('families/' + familyId + '/digest/days');
}

function seenRef(admin, familyId) {
  return admin.database().ref('families/' + familyId + '/digest/seen');
}

function feedbackRef(admin, familyId) {
  return admin.database().ref('families/' + familyId + '/digest/feedback');
}

function text(v) {
  return typeof v === 'string' ? v.trim() : '';
}

// https, lowercase host, no "www.", no fragment, no tracking params, no trailing slash.
function urlKey(url) {
  let u;
  try { u = new URL(text(url)); } catch (e) { return text(url).toLowerCase(); }
  u.hash = '';
  const host = u.hostname.toLowerCase().replace(/^www\./, '') + (u.port ? ':' + u.port : '');
  Array.from(u.searchParams.keys()).forEach((k) => {
    if (/^(utm_|fbclid$|gclid$|mc_|cmp$|ref$|smid$|ito$)/i.test(k)) u.searchParams.delete(k);
  });
  return 'https://' + host + u.pathname.replace(/\/+$/, '') + u.search;
}

function itemId(url) {
  return 'dig_' + crypto.createHash('sha1').update(urlKey(url)).digest('hex').slice(0, 12);
}

// Sentences, ignoring initialisms, common abbreviations, initials and decimals
// ("U.S.", "Dr.", "Nov.", "J. Smith", "2.5").
function countSentences(s) {
  const cleaned = text(s)
    .replace(/\b(?:[A-Za-z]\.){2,}/g, (m) => m.replace(/\./g, ''))
    .replace(/\b(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Gov|Sen|Rep|Gen|Lt|Col|Sgt|Capt|Prof|Inc|Corp|Co|Ltd|vs|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Mt|Ft|approx|est)\./gi, (m) => m.slice(0, -1))
    .replace(/\b([A-Z])\.(?=\s+[A-Z])/g, '$1')
    .replace(/\bNo\.(?=\s*\d)/g, 'No')
    .replace(/(\d)\.(\d)/g, '$1$2');
  if (!cleaned) return 0;
  return cleaned.split(/[.!?]+["')\]]*(?:\s+|$)/).filter((p) => p.trim()).length;
}

function countWords(s) {
  return text(s).split(/\s+/).filter(Boolean).length;
}

const parseISODate = events.parseISODate;

function daysBetween(fromKey, toKey) {
  const a = parseISODate(fromKey);
  const b = parseISODate(toKey);
  if (!a || !b) return null;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

// Page order by topic; stories within a topic keep their order.
function inPageOrder(items) {
  return items.slice().sort((a, b) => TOPICS.indexOf(a.topic) - TOPICS.indexOf(b.topic));
}

// Returns { errors, warnings }. Errors stop the import; warnings are printed.
function validateDigest(d) {
  const errors = [];
  const warnings = [];
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { errors: ['The file must be one JSON object.'], warnings };
  if (!parseISODate(d.date)) errors.push('date must be a real YYYY-MM-DD date.');
  if (!Array.isArray(d.items) || !d.items.length) errors.push('items must be a non-empty array.');
  const quiet = d.quiet === undefined ? [] : d.quiet;
  if (!Array.isArray(quiet) || !quiet.every((t) => TOPICS.includes(t))) {
    errors.push('quiet must list topic keys from: ' + TOPICS.join(', ') + '.');
  }
  if (errors.length) return { errors, warnings };
  // The daily extras never count against the news sections (DIGEST_PROFILE.md).
  const newsCount = d.items.filter((item) => !item || !EXTRA_TOPICS.includes(item.topic)).length;
  if (newsCount > MAX_STORIES) {
    errors.push(newsCount + ' news stories; the limit is ' + MAX_STORIES + ' (the daily extras ' +
      EXTRA_TOPICS.join(', ') + ' don\'t count).');
  }

  const seen = new Map();
  d.items.forEach((item, i) => {
    const label = '#' + (i + 1) + (item && text(item.headline) ? ' "' + text(item.headline).slice(0, 50) + '"' : '');
    if (!item || typeof item !== 'object') { errors.push(label + ' is not an object.'); return; }
    if (item.topic === 'games') errors.push(label + ': leave games out; the import adds them.');
    if (!TOPICS.includes(item.topic)) errors.push(label + ': unknown topic "' + item.topic + '". Use one of: ' + TOPICS.join(', ') + '.');
    ['headline', 'summary', 'url', 'source'].forEach((f) => {
      if (!text(item[f])) errors.push(label + ': missing ' + f + '.');
    });
    ['headline', 'summary', 'source'].forEach((f) => {
      if (/[<>]/.test(text(item[f]))) errors.push(label + ': ' + f + ' must be plain text (no < or >).');
    });
    if (text(item.headline).length > MAX_HEADLINE_CHARS) errors.push(label + ': headline over ' + MAX_HEADLINE_CHARS + ' characters.');
    const n = countSentences(item.summary);
    if (n > MAX_SENTENCES) errors.push(label + ': summary has ' + n + ' sentences; the limit is ' + MAX_SENTENCES + '.');
    const w = countWords(item.summary);
    if (w > MAX_WORDS) errors.push(label + ': summary has ' + w + ' words; the limit is ' + MAX_WORDS + '.');
    if (text(item.url) && !/^https:\/\/[^\s/]+\.[^\s/]+/i.test(text(item.url))) errors.push(label + ': the link must be a full https:// address.');
    if (item.update !== undefined && typeof item.update !== 'boolean') errors.push(label + ': update must be true or false.');

    if (!text(item.publishedAt)) {
      warnings.push(label + ': no publishedAt date.');
    } else if (!parseISODate(item.publishedAt)) {
      errors.push(label + ': publishedAt must be YYYY-MM-DD.');
    } else {
      const age = daysBetween(item.publishedAt, d.date);
      const max = SLOW_TOPICS.includes(item.topic) ? SLOW_MAX_AGE : FAST_MAX_AGE;
      if (age < 0) errors.push(label + ': publishedAt is after the digest date.');
      else if (UNDATED_TOPICS.includes(item.topic)) { /* age means nothing for these: no error, no warning. */ }
      else if (age > max) errors.push(label + ': ' + age + ' days old; the limit for ' + item.topic + ' is ' + max + '.');
      else if (age > 1 && !SLOW_TOPICS.includes(item.topic)) warnings.push(label + ': ' + age + ' days old.');
    }

    const more = item.more === undefined ? [] : item.more;
    if (!Array.isArray(more) || more.length > MAX_MORE) {
      errors.push(label + ': more must be a list of at most ' + MAX_MORE + ' other articles.');
    } else {
      more.forEach((m) => {
        if (!m || !text(m.source) || /[<>]/.test(text(m.source)) || !/^https:\/\/[^\s/]+\.[^\s/]+/i.test(text(m.url))) {
          errors.push(label + ': each entry in more needs a plain-text source and an https:// url.');
        } else if (text(item.url) && urlKey(m.url) === urlKey(item.url)) {
          errors.push(label + ': more repeats the main link.');
        }
      });
      if (!more.length) warnings.push(label + ': only one source.');
    }

    if (text(item.url)) {
      const key = urlKey(item.url);
      if (seen.has(key)) errors.push(label + ': same link used twice (also ' + seen.get(key) + ').');
      else seen.set(key, label);
    }
  });

  const covered = new Set(d.items.map((item) => item && item.topic).concat(quiet));
  const missing = TOPICS.filter((t) => t !== 'games' && !covered.has(t));
  if (missing.length) warnings.push('Not in items or quiet: ' + missing.join(', ') + '.');
  return { errors, warnings };
}

module.exports = {
  die: events.die,
  parseCliArgs: events.parseCliArgs,
  initAdmin: events.initAdmin,
  resolveFamilyId: events.resolveFamilyId,
  parseISODate,
  digestRef,
  seenRef,
  feedbackRef,
  validateDigest,
  inPageOrder,
  countSentences,
  countWords,
  urlKey,
  itemId,
  text,
  TOPICS,
  SLOW_TOPICS,
  EXTRA_TOPICS,
  UNDATED_TOPICS,
  VOTES,
  MAX_STORIES,
  MAX_SENTENCES,
  MAX_WORDS,
  MAX_MORE,
  REPEAT_DAYS,
  KEEP_DAYS,
  SEEN_DAYS
};
