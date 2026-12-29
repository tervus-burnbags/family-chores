// tests/digest.spec.js — Daily Digest view (#digest) and fitness removal checks.
//
// Requires test digest data seeded first:
//   node tests/seed-test-digest.js
//
// Run against a local server:
//   TEST_URL=http://127.0.0.1:4176 npx playwright test tests/digest.spec.js --workers=1

const { test, expect } = require('@playwright/test');
const { loginAs } = require('./helpers');

// Prevent sw.js from caching production firebase-config.js across page.reload().
test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

test('fitness entry points are removed and digest header icon opens #digest', async ({ page }) => {
  await loginAs(page);

  await expect(page.locator('#fitnessCornerLink')).toHaveCount(0);
  await page.click('#headerSettingsButton');
  await expect(page.locator('#headerSettingsPanel')).toBeVisible();
  await expect(page.locator('#headerSettingsPanel')).not.toContainText(/fitness|steady/i);

  const btn = page.locator('#digestHeaderButton');
  await expect(btn).toBeVisible();
  await btn.click();

  await expect(page).toHaveURL(/#digest$/);
  await expect(page.locator('#viewDigest')).toHaveClass(/active/);
  await expect(btn).toHaveClass(/active/);
  await expect(page.locator('#composer')).toBeHidden();
});

test('shows grouped stories in reading order with links, dates, update badge, quiet topics, and end cap', async ({ page }) => {
  await loginAs(page);
  await page.click('#digestHeaderButton');
  await page.waitForSelector('.digest-card', { timeout: 15000 });

  // Sections appear in order of first appearance: world, ai, gators.
  const topics = await page.locator('.digest-section').evaluateAll((els) => els.map((e) => e.dataset.digestTopic));
  expect(topics).toEqual(['world', 'ai', 'gators']);

  const titles = await page.locator('.digest-section-title').allTextContents();
  expect(titles).toEqual(['World', 'AI & tech', 'Gators']);

  // Story link opens in a new tab with rel protection and shows source + date.
  const worldCard = page.locator('.digest-card[data-digest-id="dig_world0000001"]');
  const link = worldCard.locator('a.digest-headline');
  await expect(link).toHaveAttribute('href', 'https://example.com/world-trade');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(worldCard.locator('.digest-meta')).toContainText('AP News');
  await expect(worldCard.locator('.digest-meta')).toContainText('Dec 29');

  // Update badge renders when item.update is true.
  const aiCard = page.locator('.digest-card[data-digest-id="dig_ai0000000001"]');
  await expect(aiCard.locator('.digest-update-badge')).toHaveText('Update');

  // Quiet topics and calm end-of-page cap render at bottom.
  await expect(page.locator('.digest-quiet')).toContainText('Catholic schools');
  await expect(page.locator('.digest-quiet')).toContainText('Bengals');
  await expect(page.locator('.digest-done')).toContainText('caught up');
});

test('escapes HTML and refuses non-https links', async ({ page }) => {
  await loginAs(page);
  await page.goto('/#digest');
  await page.waitForSelector('.digest-card', { timeout: 15000 });

  const xssCard = page.locator('.digest-card[data-digest-id="dig_escape000001"]');
  await expect(xssCard.locator('.digest-headline')).toHaveText('<script>alert("xss")</script> & "quoted" headline');
  await expect(xssCard.locator('a.digest-headline')).toHaveCount(0);
  await expect(xssCard.locator('.digest-summary b')).toHaveCount(0);
  await expect(xssCard.locator('.digest-meta i')).toHaveCount(0);

  const more = page.locator('.digest-card[data-digest-id="dig_world0000001"] .digest-more a');
  await expect(more).toHaveCount(1);
  await expect(more).toHaveText('BBC <b>');
  await expect(more).toHaveAttribute('href', 'https://example.org/trade');
  await expect(xssCard.locator('.digest-more')).toHaveCount(0);
});

test('thumbs up / down votes persist across reload and clear when tapped again', async ({ page }) => {
  await loginAs(page);
  await page.goto('/#digest');
  await page.waitForSelector('.digest-card', { timeout: 15000 });

  const card = page.locator('.digest-card[data-digest-id="dig_world0000001"]');
  const yesBtn = card.locator('[data-digest-vote="yes"]');
  const noBtn = card.locator('[data-digest-vote="no"]');

  if (await yesBtn.getAttribute('aria-pressed') === 'true') await yesBtn.click();
  if (await noBtn.getAttribute('aria-pressed') === 'true') await noBtn.click();

  // Thumbs up, and verify it survives a full page reload
  await yesBtn.click();
  await expect(yesBtn).toHaveClass(/active/);
  await expect(yesBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toHaveClass(/voted-yes/);

  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('.digest-card[data-digest-id="dig_world0000001"]', { timeout: 15000 });
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="yes"]')).toHaveClass(/active/);
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="yes"]')).toHaveAttribute('aria-pressed', 'true');

  // Switch to thumbs down, and verify across reload
  await page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]').click();
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]')).toHaveClass(/active/);
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="yes"]')).not.toHaveClass(/active/);

  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('.digest-card[data-digest-id="dig_world0000001"]', { timeout: 15000 });
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]')).toHaveClass(/active/);

  // Tap active vote again to clear and verify across reload
  await page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]').click();
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]')).not.toHaveClass(/active/);
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]')).toHaveAttribute('aria-pressed', 'false');

  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('.digest-card[data-digest-id="dig_world0000001"]', { timeout: 15000 });
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="no"]')).not.toHaveClass(/active/);
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"] [data-digest-vote="yes"]')).not.toHaveClass(/active/);
});

test('day switcher, older-day copy, 48px targets, and zero horizontal overflow', async ({ page }) => {
  await loginAs(page);
  await page.goto('/#digest');
  await page.waitForSelector('.digest-card', { timeout: 15000 });

  const olderBtn = page.locator('[data-digest-day="2026-12-28"]');
  await expect(olderBtn).toBeVisible();
  const navBtnBox = await olderBtn.boundingBox();
  expect(navBtnBox.height).toBeGreaterThanOrEqual(48);
  const selectBox = await page.locator('#digestDaySelect').boundingBox();
  expect(selectBox.height).toBeGreaterThanOrEqual(48);

  await olderBtn.click();
  await expect(page.locator('.digest-card[data-digest-id="dig_prev00000001"]')).toBeVisible();
  await expect(page.locator('.digest-done')).not.toContainText("today’s digest");
  await expect(page.locator('.digest-done')).toContainText('Dec 28 digest');

  const newerBtn = page.locator('[data-digest-day="2026-12-29"]');
  await newerBtn.click();
  await expect(page.locator('.digest-card[data-digest-id="dig_world0000001"]')).toBeVisible();

  const voteBox = await page.locator('.digest-vote-btn').first().boundingBox();
  expect(voteBox.height).toBeGreaterThanOrEqual(48);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('newer day arrives automatically when unpinned, while an explicitly picked older day stays put', async ({ page }) => {
  await loginAs(page);
  await page.goto('/#digest');
  await page.waitForSelector('.digest-card[data-digest-id="dig_world0000001"]', { timeout: 15000 });

  try {
    // Push a newer day (2026-12-30) while the screen is open and unpinned -> must auto-switch.
    await page.evaluate(async () => {
      await window.phaseRuntime.dbRef('digest/days/2026-12-30').set({
        date: '2026-12-30',
        generatedAt: Date.UTC(2026, 11, 30, 12, 0, 0),
        quiet: [],
        items: {
          dig_newday000001: {
            id: 'dig_newday000001',
            order: 0,
            topic: 'world',
            headline: 'Fresh morning digest headline',
            summary: 'This arrived while the installed app was left open overnight.',
            url: 'https://example.com/fresh-day',
            source: 'AP News',
            publishedAt: '2026-12-30'
          }
        }
      });
    });
    await expect(page.locator('.digest-card[data-digest-id="dig_newday000001"]')).toBeVisible({ timeout: 10000 });

    // Explicitly pick an older day (2026-12-28) -> must stay put even when another newer day arrives.
    await page.selectOption('#digestDaySelect', '2026-12-28');
    await expect(page.locator('.digest-card[data-digest-id="dig_prev00000001"]')).toBeVisible();

    await page.evaluate(async () => {
      await window.phaseRuntime.dbRef('digest/days/2026-12-31').set({
        date: '2026-12-31',
        generatedAt: Date.UTC(2026, 11, 31, 12, 0, 0),
        quiet: [],
        items: {
          dig_newday000002: {
            id: 'dig_newday000002',
            order: 0,
            topic: 'ai',
            headline: 'Even newer digest headline',
            summary: 'Arrived while user was reading an older edition.',
            url: 'https://example.com/newer-day',
            source: 'Ars Technica',
            publishedAt: '2026-12-31'
          }
        }
      });
    });
    await page.waitForTimeout(400);
    await expect(page.locator('.digest-card[data-digest-id="dig_prev00000001"]')).toBeVisible();

    // Navigating away and reopening Digest returns to the newest edition (2026-12-31).
    await page.click('[data-tab="bulletin"]');
    await page.click('#digestHeaderButton');
    await expect(page.locator('.digest-card[data-digest-id="dig_newday000002"]')).toBeVisible({ timeout: 10000 });
  } finally {
    await page.evaluate(async () => {
      await window.phaseRuntime.dbRef('digest/days/2026-12-30').remove();
      await window.phaseRuntime.dbRef('digest/days/2026-12-31').remove();
    });
  }
});

test('shows clean empty state when no digest exists yet', async ({ page }) => {
  await loginAs(page);
  await page.goto('/#digest');
  await page.waitForSelector('.digest-card', { timeout: 15000 });

  const snapshot = await page.evaluate(async () => {
    const ref = window.phaseRuntime.dbRef('digest/days');
    const val = (await ref.once('value')).val();
    await ref.set(null);
    return val;
  });
  try {
    await expect(page.locator('.digest-empty')).toContainText('No digest yet');
    await expect(page.locator('.digest-empty')).toContainText('7:00 AM');
  } finally {
    await page.evaluate(async (val) => {
      await window.phaseRuntime.dbRef('digest/days').set(val);
    }, snapshot);
  }
});
