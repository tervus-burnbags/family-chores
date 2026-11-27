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

test('math dash: plus up to 10, counts right answers in 60 seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?play=pops');
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-player="Alex"]');
  await page.click('[data-math-op="plus"]');
  await page.click('[data-math-max="10"]');
  await expect(page.locator('.arcade-how')).toContainText('10 + 10');
  await page.click('#funMathStartBtn');

  for (let i = 0; i < 3; i++) {
    const text = await page.locator('.math-problem').textContent();
    const [a, b] = text.match(/\d+/g).map(Number);
    expect(a).toBeLessThanOrEqual(10);
    expect(b).toBeLessThanOrEqual(10);
    await page.click(`[data-math-choice="${a + b}"]`);
  }
  await expect(page.locator('.math-bar')).toContainText('✅ 3');

  await page.clock.fastForward(61000);
  await expect(page.locator('.mm-status')).toContainText('Alex got 3 right');
  await expect(page.locator('.arcade-big')).toContainText('New best');
});

test('math dash: minus never goes below zero', async ({ page }) => {
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-op="minus"]');
  await page.click('[data-math-max="5"]');
  await page.click('#funMathStartBtn');
  for (let i = 0; i < 8; i++) {
    const [a, b] = (await page.locator('.math-problem').textContent()).match(/\d+/g).map(Number);
    expect(a).toBeLessThanOrEqual(5);
    expect(b).toBeLessThanOrEqual(a);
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
  const title = async () => (await page.locator('.fun-shell').textContent());

  await page.click('[data-madlib-player="Bennie"]');
  let text = await title();
  expect(little.some((t) => text.includes(t))).toBe(true);

  await page.click('[data-madlib-player="Alex"]');
  text = await title();
  expect(big.some((t) => text.includes(t))).toBe(true);
  expect(little.some((t) => text.includes(t))).toBe(false);
});
