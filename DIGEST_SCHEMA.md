# Digest Schema

Contract for the **Daily Digest** screen (`#digest`, opened from the newspaper icon in the Hub header).

A scheduled job (`.ai_runtime/scheduled/run-job.ps1 -Job digest`, Windows task `FamilyHub Digest`, 7:00 AM, or when the computer next comes on) researches the day's news, writes `digest-inbox/<date>.json`, and imports it with `scripts/digest/import-digest.js`. The app only reads digests and writes votes. What to cover, and how, is set in the private `DIGEST_PROFILE.md`. The repo is public, so the profile, the job prompt, `digest-inbox/` and the digest content never go into git.

## Firebase paths

```
families/{familyId}/digest/days/{YYYY-MM-DD}       one digest per day, written by the import script
families/{familyId}/digest/feedback/{itemId}       one vote per story, written by the app only
```

Votes live outside the day record, so re-importing a day never wipes them. Digests over 30 days old are removed on import; votes never are.

## Input file (`digest-inbox/<date>.json`)

```json
{
  "date": "2026-12-29",
  "items": [
    { "topic": "ai", "headline": "Plain factual headline", "summary": "One to five sentences.",
      "url": "https://example.com/story", "source": "Example News", "publishedAt": "2026-12-29",
      "more": [{ "source": "Other News", "url": "https://example.org/same-story" }] }
  ],
  "quiet": ["schools", "bengals"]
}
```

## Day record (`digest/days/{date}`), as written by the import

| Field | Type | Notes |
|---|---|---|
| `date` | `YYYY-MM-DD` | Eastern date; equals the key. |
| `generatedAt` | number | Epoch ms. |
| `items` | object | Keyed by item id. Display order is `order`. |
| `items.{id}.id` | string | `dig_` + first 12 hex of SHA-1 of the normalized link (no `www.`, tracking tags or trailing slash). The same story always gets the same id. |
| `items.{id}.order` | number | Reading order, from 0. |
| `items.{id}.topic` | string | Topic key (below). The app groups by topic, in the order topics first appear. |
| `items.{id}.headline` | string | Plain text, ≤ 120 chars. |
| `items.{id}.summary` | string | Plain text, ≤ 5 sentences and ≤ 110 words. |
| `items.{id}.url` | string | `https://` link to the story. |
| `items.{id}.source` | string | Publisher. |
| `items.{id}.publishedAt` | string | `YYYY-MM-DD` from the page, or empty. |
| `items.{id}.update` | `true` | Optional: follows up a story shown in the last 7 days. |
| `items.{id}.more` | array | Optional: up to 3 other articles the summary draws on, each `{source, url}` (`https://`). Shown as "Also: ...". |
| `quiet` | string[] | Topic keys with nothing worth telling today. |

The import puts stories in page order (the order of `TOPICS`: front page, local, tech and life, sports last) and adds one more itself, at the start of the sports part: `games`, the followed teams' games today and tomorrow, straight from ESPN (`scripts/digest/games.js`). A digest file may not contain one. Its summary has one line per game.

Only the current day's stories are kept (`KEEP_DAYS = 0`). `digest/seen/{itemId}` keeps `{id, url, headline, topic, date}` for 7 days so the repeat check and `list-digest.js` still work without keeping old news. Votes are never removed.

Import limits: at most 20 stories (games not counted); plain text only (no `<` or `>`); each link once per day; a link used in the last 7 days is refused unless `update` is `true`; age by `publishedAt`: world, US, AI and sports up to 3 days; events, schools, NC, Charlotte and projects up to 7.

## Topic keys and display titles

| Key | Title in the app |
|---|---|
| `games` | Games today and tomorrow (added by the import) |
| `world` | World |
| `us` | US & politics |
| `talk` | What people are talking about |
| `celebs` | Celebrity news |
| `ai` | AI & tech |
| `nc` | North Carolina |
| `charlotte` | Charlotte |
| `events` | Coming up in Charlotte |
| `schools` | Catholic schools |
| `history` | This day in history |
| `word` | Word of the day |
| `science` | Science |
| `country` | Country in view |
| `sports` | Big in sports |
| `liverpool` | Liverpool |
| `charlottefc` | Charlotte FC |
| `gators` | Gators |
| `bearcats` | Bearcats |
| `bengals` | Bengals |
| `interests` | Worth knowing |
| `projects` | Heads up |

A new key needs a line in `TOPICS` in `scripts/digest/_lib.js` and a title in `DIGEST_TOPIC_TITLES` in `index.html` (unknown keys show their key as the title).

## Vote record (`digest/feedback/{itemId}`), written by the app

```json
{ "vote": "yes", "at": 1767010000000, "topic": "ai", "headline": "...", "url": "https://...", "date": "2026-12-29" }
```

`vote` is `"yes"` (thumbs up) or `"no"` (thumbs down). Tapping the active choice again clears it and removes the record. The headline and link are copied in, so a vote still means something after its day is removed.

## Scripts (`scripts/digest/`)

- `node scripts/digest/import-digest.js digest-inbox/<date>.json [--dry-run]`: validate and write one day (replaces that day; never touches votes); reads it back.
- `node scripts/digest/games.js [--date YYYY-MM-DD]`: shows the games story the import will add.
- `node scripts/digest/trends.js`: what the US and North Carolina are searching for now, from Google Trends' public feed. Leads only.
- `node scripts/digest/list-digest.js [--days 7]`: JSON with vote totals by topic, every vote (newest first) and the recent stories.
- `node --test scripts/digest/digest.test.js`: offline tests of validation and ids.

They use the same `service-account.json` and `family-id.txt` as the events scripts (`scripts/events/`).
