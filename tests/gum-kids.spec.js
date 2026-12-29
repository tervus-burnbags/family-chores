// tests/gum-kids.spec.js: Alex's and Louisa's Bubble Gum Math links (?gum=alex, ?gum=louisa).
// Only the math game, school rules (30 right in 90 seconds), and a "what to work on" coach.

const { test, expect } = require('@playwright/test');

async function readProblem(page) {
  const text = await page.locator('.math-problem').textContent();
  const [a, b] = text.match(/\d+/g).map(Number);
  return { a, b, minus: text.includes('−') };
}

async function tap(page, value) {
  await page.click(`[data-math-answer="${value}"]`);
}

test('alex link opens only Bubble Gum Math, for Alex, with nowhere else to go', async ({ page }) => {
  await page.goto('/?gum=alex');
  await expect(page).toHaveTitle("Alex's Bubble Gum Math");
  await expect(page.locator('#headerTitle')).toHaveText("Alex's Bubble Gum Math");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'gum-alex-manifest.json');
  await expect(page.locator('.gum-hello')).toHaveText(/Hi Alex!/);
  await expect(page.locator('[data-math-player]')).toHaveCount(0);
  await expect(page.locator('.fun-back-btn')).toBeHidden();
  await expect(page.locator('[data-fun-open="ttt"]')).toHaveCount(0);
  for (const sel of ['#tabBar', '#composer', '#familyModal', '#headerSettingsButton', '#digestHeaderButton']) {
    await expect(page.locator(sel)).toBeHidden();
  }
  await expect(page.locator('.arcade-how')).toContainText('30 right in 90 seconds');
  await expect(page.locator('.gum-coach')).toContainText('Play +1 once');
  const signedIn = await page.evaluate(() => typeof firebase !== 'undefined' && firebase.apps.length);
  expect(signedIn).toBeFalsy();
  // Normal text size (the bigger text is only for Pops).
  const size = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  expect(size).toBe('16px');
});

test('louisa link is Louisa\'s', async ({ page }) => {
  await page.goto('/?gum=louisa#bank');
  await expect(page).toHaveTitle("Louisa's Bubble Gum Math");
  await expect(page).toHaveURL(/#fun$/);
  await expect(page.locator('.gum-hello')).toHaveText(/Hi Louisa!/);
  await expect(page.locator('#viewBank')).toBeHidden();
});

test('30 right with no mistakes earns the gum, then the coach points to the next number', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/?gum=alex');
  await page.click('[data-math-op="plus"]');
  await page.click('[data-math-n="2"]');
  await page.click('#funMathStartBtn');
  await expect(page.locator('.gum-counts')).toContainText('0 / 30');
  for (let i = 0; i < 30; i++) {
    const { a, b } = await readProblem(page);
    expect(a).toBe(2);
    await tap(page, a + b);
  }
  await expect(page.locator('.gum-title')).toContainText('Alex earned the +2 bubble gum!');
  await expect(page.locator('.gum-coach')).toContainText('Next up: try +1!');

  await page.click('#funMathSetupBtn');
  await expect(page.locator('[data-math-n="2"] .gum-badge')).toBeVisible();
  await expect(page.locator('.gum-coach')).toContainText('You have the +2 gum!');
  await expect(page.locator('.gum-coach')).toContainText('Next gum to earn: +1');
});

test('a missed fact shows up in "what to work on", now and next time', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?gum=louisa');
  await page.click('[data-math-op="plus"]');
  await page.click('[data-math-n="5"]');
  await page.click('#funMathStartBtn');
  const q = await readProblem(page);
  await tap(page, q.a + q.b + 1); // wrong on purpose
  await page.clock.fastForward(91000);
  await expect(page.locator('.arcade-big')).toContainText('Time ran out at 0 of 30');
  const fact = `${q.a} + ${q.b} = ${q.a + q.b}`;
  const review = page.locator('.gum-coach');
  await expect(review).toContainText('Missed:');
  await expect(review).toContainText(fact);
  await expect(review).toContainText(`you tapped ${q.a + q.b + 1}`);

  await page.click('#funMathSetupBtn');
  await expect(page.locator('.gum-coach')).toContainText('Practice these:');
  await expect(page.locator('.gum-coach')).toContainText(fact);
  await expect(page.locator('.gum-coach')).toContainText('missed 1 time');
});

test('time runs out after 90 seconds, not 45', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?gum=alex');
  await page.click('[data-math-op="minus"]');
  await page.click('[data-math-n="3"]');
  await page.click('#funMathStartBtn');
  const { a, b } = await readProblem(page);
  await tap(page, a - b);
  await page.clock.fastForward(46000);
  await expect(page.locator('#mathTimer')).toHaveText(/^4[34]s$/);
  await page.clock.fastForward(45000);
  await expect(page.locator('.arcade-big')).toContainText('Time ran out at 1 of 30');
});

test('school-rules gum is kept apart from the 15-in-45 game', async ({ page }) => {
  await page.goto('/?gum=alex');
  await page.evaluate(() => {
    localStorage.setItem('familyChores.fun.global.gum', JSON.stringify({ Alex: { 'plus|1': { tries: 1, earned: 1, bestTime: 20 } } }));
  });
  await page.reload();
  await expect(page.locator('[data-math-n="1"] .gum-badge')).toHaveCount(0);
});
