// tests/guest-play.spec.js: Pops' games-only link (?play=pops).
// No family code, no Firebase sign-in, and nothing but the Fun games.

const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  await page.goto('/?play=pops');
});

test('opens straight to the games with nothing else showing', async ({ page }) => {
  await expect(page).toHaveTitle("Pops' Games");
  await expect(page.locator('#headerTitle')).toHaveText("Pops' Games");
  await expect(page.locator('[data-fun-open="ttt"]')).toBeVisible();
  await expect(page.locator('[data-fun-open="snake"]')).toBeVisible();
  for (const sel of ['#tabBar', '#composer', '#familyModal', '#headerSettingsButton', '#fitnessCornerLink']) {
    await expect(page.locator(sel)).toBeHidden();
  }
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'play-manifest.json');
});

test('never signs in to the family database', async ({ page }) => {
  const auth = await page.evaluate(() => typeof firebase !== 'undefined' && firebase.apps.length);
  expect(auth).toBeFalsy();
});

test('other tabs in the URL still land on the games', async ({ page }) => {
  await page.goto('/?play=pops#bank');
  await expect(page).toHaveURL(/#fun$/);
  await expect(page.locator('#viewBank')).toBeHidden();
  await expect(page.locator('[data-fun-open="ttt"]')).toBeVisible();
});

test('players are Pops and the grandkids', async ({ page }) => {
  await page.click('[data-fun-open="ttt"]');
  const p1 = page.locator('select.game-player-select.p1');
  await expect(p1.locator('option')).toHaveText(['Pops', 'Declan', 'Bennie', 'Alex', 'Louisa', 'Caroline']);
  await expect(p1).toHaveValue('Pops');
  await expect(page.locator('select.game-player-select.p2')).toHaveValue('Declan');
  await page.click('[data-fun-open="home"]');
  await page.click('[data-fun-open="snake"]');
  await expect(page.locator('#funContent')).toContainText('Pops');
});

test('trivia questions follow who is playing', async ({ page }) => {
  await page.click('[data-fun-open="trivia"]');
  // First kid on the roster is the default player.
  await expect(page.locator('[data-trivia-player="Declan"]')).toHaveClass(/active/);
  await expect(page.locator('.trivia-level')).toHaveText(/Pokémon/);

  await page.click('[data-trivia-player="Bennie"]');
  await expect(page.locator('.trivia-level')).toHaveText('Tap the picture');
  await expect(page.locator('.trivia-choices.picture')).toBeVisible();

  await page.click('[data-trivia-player="Alex"]');
  await expect(page.locator('.trivia-level')).toHaveText(/Bluey/);
  const classic = await page.evaluate(() => KID_TRIVIA.map((q) => q.question));
  // Alex gets new questions before any of the old set, and none repeat.
  const asked = new Set();
  for (let i = 0; i < 10; i++) {
    const q = (await page.locator('.trivia-question').textContent()).trim();
    expect(classic).not.toContain(q);
    expect(asked.has(q)).toBe(false);
    asked.add(q);
    await page.click('[data-trivia-choice="0"]');
    await page.click('#funTriviaNextBtn');
  }
});

test('math dash: set first and second numbers, count right answers in 60 seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?play=pops');
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-player="Alex"]');
  await page.click('[data-math-op="plus"]');
  // Alex starts at 10 and 10; bring the second number down to 3.
  await expect(page.locator('[data-math-limit="max1"]')).toHaveText('10');
  for (let i = 0; i < 7; i++) await page.click('[data-math-step="max2:-1"]');
  await expect(page.locator('[data-math-limit="max2"]')).toHaveText('3');
  await expect(page.locator('.arcade-how')).toContainText('10 + 3');
  await page.click('#funMathStartBtn');

  for (let i = 0; i < 3; i++) {
    const [a, b] = (await page.locator('.math-problem').textContent()).match(/\d+/g).map(Number);
    expect(a).toBeLessThanOrEqual(10);
    expect(b).toBeLessThanOrEqual(3);
    await page.click(`[data-math-choice="${a + b}"]`);
  }
  await expect(page.locator('.math-bar')).toContainText('✅ 3');

  await page.clock.fastForward(61000);
  await expect(page.locator('.mm-status')).toContainText('Alex got 3 right');
  await expect(page.locator('.arcade-big')).toContainText('New best');
  await expect(page.locator('.fun-meta').last()).toContainText('Up to 10 + 3');

  // Settings are remembered for Alex.
  await page.click('#funMathSetupBtn');
  await expect(page.locator('[data-math-limit="max2"]')).toHaveText('3');
});

test('math dash: minus 12 and 3 never goes below zero', async ({ page }) => {
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-op="minus"]');
  // Declan starts at 5 and 5.
  for (let i = 0; i < 7; i++) await page.click('[data-math-step="max1:1"]');
  for (let i = 0; i < 2; i++) await page.click('[data-math-step="max2:-1"]');
  await expect(page.locator('.arcade-how')).toContainText('12 − 3');
  await page.click('#funMathStartBtn');
  for (let i = 0; i < 10; i++) {
    const [a, b] = (await page.locator('.math-problem').textContent()).match(/\d+/g).map(Number);
    expect(a).toBeLessThanOrEqual(12);
    expect(b).toBeLessThanOrEqual(Math.min(a, 3));
    await page.click(`[data-math-choice="${a - b}"]`);
  }
});

test('battleship is gone', async ({ page }) => {
  await expect(page.locator('[data-fun-open="ttt"]')).toBeVisible();
  await expect(page.locator('[data-fun-open="battleship"]')).toHaveCount(0);
});

test('hangman: one player types a phrase, the other guesses it', async ({ page }) => {
  await page.click('[data-fun-open="hangman"]');
  await page.click('#funHangmanTwoBtn');
  await expect(page.locator('select.game-player-select.p1')).toHaveValue('Pops');
  await expect(page.locator('select.game-player-select.p2')).toHaveValue('Declan');
  await page.fill('#funHangmanWordInput', 'Go Bengals!');
  await page.fill('#funHangmanHintInput', 'Football');
  await page.click('#funHangmanTwoStartBtn');

  // The phrase is hidden; spaces and punctuation show from the start.
  await expect(page.locator('.hangman-word')).not.toContainText('GO');
  await expect(page.locator('.hangman-word')).toContainText('!');
  await expect(page.locator('.hangman-category')).toHaveText('Hint: Football');
  await expect(page.locator('.hangman-turn')).toContainText('Declan is guessing Pops');

  for (const letter of ['G', 'O', 'B', 'E', 'N', 'A', 'L', 'S']) {
    await page.click(`[data-hangman-letter="${letter}"]`);
  }
  await expect(page.locator('.hangman-result')).toContainText('Declan got it!');
  await expect(page.locator('.game-scoreboard')).toContainText('Declan 1 wins');

  // Swap: now Declan picks and Pops guesses.
  await page.click('#funHangmanSwapBtn');
  await expect(page.locator('select.game-player-select.p1')).toHaveValue('Declan');
  await expect(page.locator('select.game-player-select.p2')).toHaveValue('Pops');
});

test('hangman: an empty word is refused', async ({ page }) => {
  await page.click('[data-fun-open="hangman"]');
  await page.click('#funHangmanTwoBtn');
  await page.click('#funHangmanTwoStartBtn');
  await expect(page.locator('.hangman-error')).toBeVisible();
});

test('mad libs follow who is playing', async ({ page }) => {
  await page.click('[data-fun-open="madlibs"]');
  const little = await page.evaluate(() => KID_MADLIBS_LITTLE.map((t) => t.title));
  const big = await page.evaluate(() => KID_MADLIBS.map((t) => t.title));
  // The story title shows in an h4 or the card's subtitle; compare exact titles.
  const shownTitles = () => page.locator('.fun-shell h4, .fun-shell .fun-meta').allTextContents();

  await page.click('[data-madlib-player="Bennie"]');
  expect((await shownTitles()).some((t) => little.includes(t.trim()))).toBe(true);

  await page.click('[data-madlib-player="Alex"]');
  const alex = (await shownTitles()).map((t) => t.trim());
  expect(alex.some((t) => big.includes(t))).toBe(true);
  expect(alex.some((t) => little.includes(t))).toBe(false);
});

test('trivia: Pops sits out, Caroline gets picture questions', async ({ page }) => {
  await page.click('[data-fun-open="trivia"]');
  await expect(page.locator('[data-trivia-player]')).toHaveText(['Declan', 'Bennie', 'Alex', 'Louisa', 'Caroline']);
  await page.click('[data-trivia-player="Caroline"]');
  await expect(page.locator('.trivia-level')).toHaveText('Tap the picture');

  // Picking Pops in Math Dash doesn't put him in trivia.
  await page.click('[data-fun-open="home"]');
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-player="Pops"]');
  await page.click('[data-fun-open="home"]');
  await page.click('[data-fun-open="trivia"]');
  await expect(page.locator('.level-chip.active[data-trivia-player]')).not.toHaveText('Pops');
});

test('text is bigger on the Pops link only, and nothing overflows', async ({ page }) => {
  const size = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(size).toBeGreaterThan(18);
  const screens = ['home', 'trivia', 'math', 'hangman', 'madlibs', 'ttt', 'connect4', 'memory', 'snake'];
  for (const id of screens) {
    if (id !== 'home') await page.click(`[data-fun-open="${id}"]`);
    if (id === 'hangman') await page.click('#funHangmanStartBtn');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, id).toBeLessThanOrEqual(0);
    if (id !== 'home') await page.click('[data-fun-open="home"]');
  }
  await page.goto('/');
  const normal = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  expect(normal).toBe(16);
});
