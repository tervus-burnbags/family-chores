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
  for (const sel of ['#tabBar', '#composer', '#familyModal', '#headerSettingsButton', '#digestHeaderButton']) {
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

// Bubble Gum Math helpers: read the problem, type an answer on the keypad.
async function readProblem(page) {
  const text = await page.locator('.math-problem').textContent();
  const [a, b] = text.match(/\d+/g).map(Number);
  return { a, b, minus: text.includes('−') };
}

async function typeAnswer(page, value) {
  await page.click(`[data-math-answer="${value}"]`);
}

test('bubble gum math: +3 keeps 3 fixed, 15 right with no mistakes earns the gum', async ({ page }) => {
  test.setTimeout(90000);
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-player="Alex"]');
  await page.click('[data-math-op="plus"]');
  await page.click('[data-math-n="3"]');
  await expect(page.locator('.arcade-how')).toContainText('15 right in 45 seconds');
  await page.click('#funMathStartBtn');

  for (let i = 0; i < 15; i++) {
    const { a, b } = await readProblem(page);
    expect(a).toBe(3);
    expect(b).toBeGreaterThanOrEqual(1);
    expect(b).toBeLessThanOrEqual(12);
    await typeAnswer(page, a + b);
  }
  await expect(page.locator('.gum-title')).toContainText('Alex earned the +3 bubble gum!');
  await expect(page.locator('.gum-stage')).toBeVisible();

  await page.click('#funMathSetupBtn');
  await expect(page.locator('[data-math-n="3"] .gum-badge')).toBeVisible();
  await expect(page.locator('[data-math-n="4"] .gum-badge')).toHaveCount(0);
});

test('bubble gum math: −10 stays within 12 and a mistake means no gum', async ({ page }) => {
  test.setTimeout(90000);
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-op="minus"]');
  await page.click('[data-math-n="10"]');
  await expect(page.locator('.arcade-how')).toContainText('12 − 10');
  await page.click('#funMathStartBtn');

  for (let i = 0; i < 16; i++) {
    const { a, b, minus } = await readProblem(page);
    expect(minus).toBe(true);
    expect(b).toBe(10);
    expect(a).toBeGreaterThanOrEqual(10);
    expect(a).toBeLessThanOrEqual(12);
    // Miss the first one on purpose by tapping a different button (answers here are 0–2).
    await typeAnswer(page, i === 0 ? (a - b + 1) % 3 : a - b);
  }
  await expect(page.locator('.gum-title')).toHaveText('So close!');
  await expect(page.locator('.arcade-big')).toContainText('1 mistake');
});

test('bubble gum math: every answer is on screen and the buttons never move', async ({ page }) => {
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-op="plus"]');
  await page.click('[data-math-n="1"]');
  await page.click('#funMathStartBtn');
  const answers = () => page.locator('[data-math-answer]').allTextContents();
  const first = await answers();
  expect(first).toEqual(['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']);
  for (let i = 0; i < 4; i++) {
    const { a, b } = await readProblem(page);
    await typeAnswer(page, a + b);
    expect(await answers()).toEqual(first);
  }

  await page.click('#funMathRestartBtn');
  await page.click('[data-fun-open="home"]');
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-op="minus"]');
  await page.click('[data-math-n="10"]');
  await page.click('#funMathStartBtn');
  expect(await answers()).toEqual(['0', '1', '2']);
});

test('bubble gum math: time runs out after 45 seconds', async ({ page }) => {
  await page.clock.install();
  await page.goto('/?play=pops');
  await page.click('[data-fun-open="math"]');
  await page.click('[data-math-op="plus"]');
  await page.click('[data-math-n="1"]');
  await page.click('#funMathStartBtn');
  const { a, b } = await readProblem(page);
  await typeAnswer(page, a + b);
  await expect(page.locator('.gum-counts')).toContainText('✅ 1 / 15');
  await page.clock.fastForward(46000);
  await expect(page.locator('.arcade-big')).toContainText('Time ran out at 1 of 15');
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

test('hangman: opening it asks one or two players unless a game is going', async ({ page }) => {
  const oneBtn = page.locator('#funHangmanStartBtn');
  const twoBtn = page.locator('#funHangmanTwoBtn');
  const reopen = async () => {
    await page.click('[data-fun-open="home"]');
    await page.click('[data-fun-open="hangman"]');
  };
  const savedWord = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith('hangmanState'));
    return HANGMAN_WORDS[JSON.parse(localStorage.getItem(key)).wordIndex].word;
  });

  await page.click('[data-fun-open="hangman"]');
  await expect(oneBtn).toHaveText('One Player');
  await expect(twoBtn).toHaveText('Two Players');

  // Backing out of the word entry and coming back asks again.
  await twoBtn.click();
  await expect(page.locator('#funHangmanWordInput')).toBeVisible();
  await reopen();
  await expect(oneBtn).toHaveText('One Player');

  // A game in progress resumes, even after a reload.
  await oneBtn.click();
  const word = await savedWord();
  await page.click(`[data-hangman-letter="${word[0]}"]`);
  await reopen();
  await expect(page.locator(`[data-hangman-letter="${word[0]}"]`)).toBeDisabled();
  await page.reload();
  await page.click('[data-fun-open="hangman"]');
  await expect(page.locator(`[data-hangman-letter="${word[0]}"]`)).toBeDisabled();
  await expect(oneBtn).toHaveCount(0);

  // Win it: both after-round buttons work.
  for (const letter of new Set(word.slice(1).replace(/[^A-Z]/g, '').replaceAll(word[0], ''))) {
    await page.click(`[data-hangman-letter="${letter}"]`);
  }
  await expect(page.locator('.hangman-result.won')).toBeVisible();
  await twoBtn.click();
  await expect(page.locator('#funHangmanWordInput')).toBeVisible();
  await page.click('#funHangmanCancelBtn');
  await expect(oneBtn).toHaveText('Play Again');
  await oneBtn.click();
  await expect(page.locator('.hangman-letter:disabled')).toHaveCount(0);

  // Lose one, then come back after a reload: the finished round is gone.
  const next = await savedWord();
  const misses = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((l) => !next.includes(l)).slice(0, 6);
  for (const letter of misses) await page.click(`[data-hangman-letter="${letter}"]`);
  await expect(page.locator('.hangman-result.lost')).toBeVisible();
  await page.reload();
  await page.click('[data-fun-open="hangman"]');
  await expect(oneBtn).toHaveText('One Player');
  await expect(twoBtn).toBeVisible();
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
