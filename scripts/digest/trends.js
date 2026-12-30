#!/usr/bin/env node
// What people in the US and North Carolina are searching for now, from Google Trends' public feed.
// Leads only: open and confirm the news articles before writing anything.
//
//   node trends.js

const FEEDS = [['United States', 'US'], ['North Carolina', 'US-NC']];
const decode = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(Number(n)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const tag = (xml, name) => decode((xml.match(new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>')) || [])[1]);

function parseTrends(xml) {
  return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map((x) => ({
    search: tag(x.replace(/<ht:news_item>[\s\S]*/, ''), 'title'),
    searches: tag(x, 'ht:approx_traffic'),
    since: tag(x, 'pubDate'),
    news: (x.match(/<ht:news_item>[\s\S]*?<\/ht:news_item>/g) || []).slice(0, 3)
      .map((n) => ({ title: tag(n, 'ht:news_item_title'), source: tag(n, 'ht:news_item_source'), url: tag(n, 'ht:news_item_url') }))
  })).sort((a, b) => parseInt(b.searches.replace(/\D/g, '') || '0', 10) - parseInt(a.searches.replace(/\D/g, '') || '0', 10));
}

module.exports = { parseTrends };

if (require.main === module) {
  Promise.all(FEEDS.map(async ([name, geo]) => {
    try {
      const res = await fetch('https://trends.google.com/trending/rss?geo=' + geo, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return { place: name, trends: parseTrends(await res.text()) };
    } catch (e) {
      return { place: name, error: e.message };
    }
  })).then((r) => console.log(JSON.stringify(r, null, 1)));
}
