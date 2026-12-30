#!/usr/bin/env node
// Games today and tomorrow for the teams the family follows, from ESPN's schedules.
// import-digest.js adds the result to the sports section, so no AI ever retypes a day, time or channel.
//
//   node games.js [--date 2026-12-30]     prints the story, or "No games"

const fs = require('fs');
const path = require('path');

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/';
const TZ = 'America/New_York';
const TEAMS = [
  { name: 'Liverpool', path: 'soccer/all/teams/364/schedule?fixture=true', id: '364' },
  { name: 'Gators', path: 'football/college-football/teams/57/schedule', id: '57', sport: 'football', college: true },
  { name: 'Gators', path: 'basketball/mens-college-basketball/teams/57/schedule', id: '57', sport: "men's basketball", college: true },
  { name: 'Bearcats', path: 'football/college-football/teams/2132/schedule', id: '2132', sport: 'football', college: true },
  { name: 'Bearcats', path: 'basketball/mens-college-basketball/teams/2132/schedule', id: '2132', sport: "men's basketball", college: true },
  { name: 'Bengals', path: 'football/nfl/teams/4/schedule', id: '4' },
  { name: 'Charlotte FC', path: 'soccer/all/teams/21300/schedule?fixture=true', id: '21300' }
];
const CHANNELS = { 'USA Net': 'USA Network', Fox: 'FOX', TNT: 'TNT and HBO Max' };
// Private list of what the family can watch: digest-inbox/channels.json, {"have": ["ESPN", ...]}. Not in the repo; optional.
const CHANNELS_FILE = path.join(__dirname, '../../digest-inbox/channels.json');
const SKIP_CHANNELS = ['ERADM', 'Universo', 'Tele', 'Telemundo'];

const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
function nextDay(key) {
  const d = new Date(key + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
function ourChannels() {
  try { return JSON.parse(fs.readFileSync(CHANNELS_FILE, 'utf8')).have.map((c) => c.toLowerCase()); } catch (e) { return null; }
}
// One channel to name: one we have if there is one. Without the list, just the first.
function pickChannel(names, have) {
  const all = names.filter((n) => n && !SKIP_CHANNELS.includes(n)).map((n) => CHANNELS[n] || n);
  if (!all.length) return '';
  const ours = have && all.find((n) => have.includes(n.toLowerCase()));
  return ', on ' + (ours || all[0]) + (have && !ours ? ' (not one of our channels)' : '');
}
const plain = (s) => String(s || '').replace(/[<>]/g, '').trim();

function readGame(team, event, date, have) {
  const comp = (event.competitions || [])[0];
  if (!comp || !event.date) return null;
  const type = (comp.status && comp.status.type) || {};
  if (type.completed || /POSTPONED|CANCELED|CANCELLED|FINAL/.test(type.name || '')) return null;
  const start = new Date(event.date);
  const key = dayKey(start);
  if (key !== date && key !== nextDay(date)) return null;
  const us = (comp.competitors || []).find((c) => c.team && String(c.team.id) === team.id);
  const them = (comp.competitors || []).find((c) => c.team && String(c.team.id) !== team.id);
  if (!us || !them) return null;
  const opponent = plain((team.college && them.team.location) || them.team.displayName || them.team.shortDisplayName);
  const joiner = comp.neutralSite || (team.college && /bowl/i.test(JSON.stringify(comp.notes || []))) ? 'vs.' : us.homeAway === 'home' ? 'vs.' : 'at';
  const channel = pickChannel((comp.broadcasts || []).map((b) => (b.media && b.media.shortName) || (b.names || [])[0]), have);
  const time = event.timeValid === false || comp.timeValid === false ? 'time not set'
    : new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(start).replace(/\s/g, ' ').replace('12:00 PM', 'noon').replace(':00', '') + ' ET';
  const note = plain(((comp.notes || []).find((n) => /bowl|final|round|cup|championship|playoff/i.test(n.headline || '')) || {}).headline);
  const link = ((event.links || []).find((l) => /^https:\/\/www\.espn\.com\/.*\/gameId\//.test(l.href || '')) || {}).href;
  if (!link) return null;
  const detail = [note, team.sport].filter(Boolean).join(', ');
  return {
    start: start.getTime(), today: key === date, team: team.name, url: link,
    line: (key === date ? 'Today' : 'Tomorrow') + ', ' + time + ': ' + team.name + ' ' + joiner + ' ' + opponent +
      (detail ? ' (' + detail + ')' : '') + channel
  };
}

const list = (names) => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];

// games: readGame results. Returns a digest item, or null when nobody plays.
function buildItem(games, date) {
  if (!games.length) return null;
  const sorted = games.slice().sort((a, b) => a.start - b.start);
  const names = (today) => Array.from(new Set(sorted.filter((g) => g.today === today).map((g) => g.team)));
  const parts = [];
  if (names(true).length) parts.push(list(names(true)) + ' today');
  if (names(false).length) parts.push(list(names(false)) + ' tomorrow');
  const headline = parts.join('; ');
  const item = {
    topic: 'games', headline, summary: sorted.map((g) => g.line).join('\n'),
    url: sorted[0].url, source: 'ESPN', publishedAt: date
  };
  const more = sorted.slice(1, 4).map((g) => ({ source: g.team + ' game', url: g.url }));
  if (more.length) item.more = more;
  return item;
}

async function getGames(date) {
  const warnings = [];
  const have = ourChannels();
  if (!have) warnings.push('Games: no channel list, so channels are not marked.');
  const found = await Promise.all(TEAMS.map(async (team) => {
    try {
      const res = await fetch(BASE + team.path, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      return (data.events || []).map((e) => readGame(team, e, date, have)).filter(Boolean);
    } catch (e) {
      warnings.push('Games: could not read ' + team.name + (team.sport ? ' ' + team.sport : '') + ' (' + e.message + '). Say so in the log.');
      return [];
    }
  }));
  return { item: buildItem(found.flat(), date), warnings };
}

module.exports = { pickChannel, getGames, readGame, buildItem, TEAMS };

if (require.main === module) {
  const i = process.argv.indexOf('--date');
  const date = i > 0 ? process.argv[i + 1] : dayKey(new Date());
  getGames(date).then(({ item, warnings }) => {
    warnings.forEach((w) => console.log('Note: ' + w));
    console.log(item ? JSON.stringify(item, null, 2) : 'No games on ' + date + ' or the day after.');
  });
}
