import {expect, test, type Page} from '@playwright/test';

// Keep native scrollbars visible in desktop screenshots, including the block table.
const scrollTest = test.extend({launchOptions: {ignoreDefaultArgs: ['--hide-scrollbars']}});

const cardOptions = {animations: 'disabled' as const};
const snapshotOptions = {fullPage: true, ...cardOptions};
const reactionSamples = [242, 251, 259, 266, 274, 281, 287, 294, 302, 309, 317, 328];

test.beforeEach(async ({page}) => {
  await page.addInitScript(() => localStorage.clear());
  await page.goto('./');
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase('CnsTestDatabase');
      request.addEventListener('success', () => resolve());
      request.addEventListener('error', () => reject(request.error));
    });
  });
  await page.reload();
  await page.locator('#language-toggle').check();
});

async function openRoute(page: Page, route: string): Promise<void> {
  await page.evaluate((nextRoute) => {
    const destination = new URL(`.${nextRoute}`, new URL('.', window.location.href));
    history.pushState({}, '', destination.pathname);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, route);
}

async function importExampleUser(page: Page, mixedProfile = false, multipleUsers = false): Promise<void> {
  page.on('dialog', (dialog) => dialog.accept());
  await page.locator('#service-profiles').click();
  await expect(page.locator('#users-screen')).toBeVisible();

  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('#import-data-btn').click();
  const chooser = await chooserPromise;
  const definitions = [
    {id: 101, testMode: 'shapes', testType: 'svmr', stimulus: 'circle', expectedAction: 'DEFAULT'},
    {id: 102, testMode: 'colors', testType: 'crt1-3', stimulus: 'red', expectedAction: 'DEFAULT'},
    {id: 103, testMode: 'words', testType: 'crt2-3', stimulus: 'cat', expectedAction: 'RIGHT'},
  ];
  if (mixedProfile) definitions.push(
    {id: 104, testMode: 'shapes', testType: 'crt2-3', stimulus: 'circle', expectedAction: 'RIGHT'},
    {id: 105, testMode: 'shapes', testType: 'svmr', stimulus: 'circle', expectedAction: 'DEFAULT'},
    {id: 106, testMode: 'shapes', testType: 'crt2-3', stimulus: 'circle', expectedAction: 'RIGHT'},
    {id: 107, testMode: 'colors', testType: 'svmr', stimulus: 'red', expectedAction: 'DEFAULT'},
  );
  const tests = definitions.map((definition, testIndex) => ({
    id: definition.id,
    userKey: 'Ada|Example',
    testSettings: {
      protocolMode: 'optimal',
      testMode: definition.testMode,
      stimulusSize: 25,
      exposureTime: 700,
      exposureDelay: [500, 1900],
      stimulusCount: reactionSamples.length,
      testType: definition.testType,
      hand: 'right',
      usePregenerated: {exposureDelay: true, stimuli: true},
    },
    trials: reactionSamples.map((reactionTime, trialIndex) => {
      const action = definition.testType === 'crt2-3'
        ? (trialIndex % 2 === 0 ? 'LEFT' : 'RIGHT')
        : definition.expectedAction;

      return {
        trialIndex,
        stimulus: definition.stimulus,
        reactionTime: reactionTime + testIndex * 18,
        outcome: 'Success',
        expectedAction: action,
        actualAction: action,
        exposureMs: 700,
        motorComponent: 82 + (trialIndex % 5) * 4,
      };
    }),
    date: `2026-01-${15 + testIndex}T10:00:00.000Z`,
  }));
  await chooser.setFiles({
    name: 'visual-test-data.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify([{user: {
      firstName: 'Ada', lastName: 'Example', gender: 'female', age: 34,
    }, tests}, ...(multipleUsers ? [
      {user: {firstName: 'Leo', lastName: 'Martin', gender: 'male', age: 28},
        tests: [{...tests[0], id: 201, userKey: 'Leo|Martin', date: '2026-02-10T14:30:00Z'}]},
      {user: {firstName: 'Maya', lastName: 'Chen', gender: 'female', age: 42},
        tests: tests.slice(0, 2).map((test, i) => ({...test, id: 301 + i, userKey: 'Maya|Chen',
          date: i ? '2025-12-03T09:15:00Z' : '2025-11-10T10:00:00Z'}))},
      {user: {firstName: 'Ben', lastName: 'Taylor', gender: 'male', age: 31}, tests: []},
    ] : [])])),
  });
  await expect(page.locator('.users-list th').filter({hasText: 'Ada Example'})).toContainText('Ada Example');
}

async function fillPersonalData(page: Page): Promise<void> {
  await page.locator('#surname-input').fill('Example');
  await page.locator('#name-input').fill('Ada');
  await page.locator('#age-input').fill('34');
  await page.locator('#gender-select').selectOption('female');
}

async function expectStandardBackButton(page: Page, selector: string): Promise<void> {
  const button = page.locator(selector);
  await expect(button).toHaveClass(/btn-outline/);
  await expect(button).toHaveClass(/btn-success/);
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeLessThanOrEqual(20);
  expect(box!.y).toBeGreaterThan(page.viewportSize()!.height / 2);
}

test('dashboard page', async ({page}) => {
  await expect(page.locator('#dashboard-content')).toBeVisible();
  await expect(page).toHaveScreenshot('dashboard.png', snapshotOptions);

  await page.locator('#service-reaction').click();
  await expect(page.locator('#back-btn')).toBeVisible();
  await page.locator('#back-btn').click();
  await expect(page.locator('#dashboard-content')).toBeVisible();
});

test('settings page', async ({page}) => {
  await page.locator('#service-reaction').click();
  await expectStandardBackButton(page, '#back-btn');
  await expect(page).toHaveScreenshot('settings.png', snapshotOptions);
});

const activeStimulusCases = [
  {mode: 'shapes', stimulusSelector: ':scope > svg'},
  {mode: 'words', stimulusSelector: ':scope > span'},
  {mode: 'colors', stimulusSelector: ':scope > div'},
] as const;

for (const {mode, stimulusSelector} of activeStimulusCases) {
  test(`active test renders a real ${mode} stimulus`, async ({page}) => {
    await page.locator('#service-reaction').click();
    await fillPersonalData(page);
    await page.locator('#test-type-select').selectOption('svmr');
    await page.locator('#stimulus-select').selectOption(mode);
    await page.locator('#compact-use-pregenerated-delay').uncheck();
    await page.locator('#compact-use-pregenerated-stimuli').check();
    await page.locator('#compact-delay-min').fill('250');
    await page.locator('#compact-delay-max').fill('250');
    await page.locator('#compact-exposure-time').fill('1500');
    await page.locator('#start-test-btn').click();

    const stimulusContainer = page.locator('#test-stimulus-container');
    await expect(page.locator('#test-screen')).toBeVisible();
    await expect(stimulusContainer.locator(stimulusSelector)).toBeVisible({timeout: 7_000});
    await expect(page.locator('#stimuli-counter')).toHaveText('1/50');
    await expect(page).toHaveScreenshot(`active-test-${mode}.png`, snapshotOptions);
  });
}

test('spam warning page', async ({page}) => {
  await openRoute(page, '/spam-warning');
  await expect(page.locator('#spam-warning-screen')).toBeVisible();
  await expectStandardBackButton(page, '#spam-warning-home-btn');
  await expect(page).toHaveScreenshot('spam-warning.png', snapshotOptions);
});

test('users page with saved data', async ({page}) => {
  await importExampleUser(page, false, true);
  await expect(page.locator('.users-list th')).toHaveText(['Leo Martin', 'Ada Example', 'Maya Chen', 'Ben Taylor']);
  await expectStandardBackButton(page, '#main-page-btn');
  await expect(page).toHaveScreenshot('users.png', snapshotOptions);
  const names = page.locator('.users-list th');
  for (const [column, first, second] of [
    ['name', 'Ada Example', 'Maya Chen'],
    ['age', 'Leo Martin', 'Maya Chen'],
    ['gender', 'Ada Example', 'Ben Taylor'],
    ['count', 'Ada Example', 'Ben Taylor'],
    ['latest', 'Leo Martin', 'Maya Chen'],
  ]) {
    const button = page.locator(`[data-sort="${column}"]`);
    await button.click();
    await expect(names.first()).toHaveText(first);
    await button.click();
    await expect(names.first()).toHaveText(second);
    await expect(page.locator('th[aria-sort]')).toHaveCount(1);
  }
});

for (const language of ['en', 'uk'] as const) {
  test(`user profile page with saved test history in ${language}`, async ({page}) => {
    await importExampleUser(page, true);
    if (language === 'uk') {
      await page.locator('#language-toggle').uncheck();
      await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
    }
    await page.locator('.view-profile-btn').click();
    await expect(page.locator('#user-profile-screen')).toBeVisible();
    await expect(page.locator('#user-profile-screen canvas')).toHaveCount(7);
    await expect(page.locator('[data-cpi-mode="shapes"] td').last()).toContainText('18.00');
    await expect(page.locator('.cpi-card-value .font-mono').filter({hasText: /^18\.00$/})).toHaveCount(1);
    await expect(page.locator('#cpi-shapes-pzmr-select option')).toHaveCount(2);
    await expect(page.locator('#cpi-shapes-crt23-select option')).toHaveCount(2);
    await expect(page.locator('[data-cpi-mode="words"] td').last().locator('[data-localize="cpiNoBaseline"]')).toBeVisible();
    await expect(page.locator('[data-cpi-mode="colors"] td').last().locator('[data-localize="cpiNoCrt23"]')).toBeVisible();
    await expect(page.locator('[data-cpi-mode="combined"] [data-localize="cpiNoBaseline"]')).toBeVisible();
    await expect(page.locator('#user-profile-screen')).not.toContainText(/🔴|🔤|🎨|🔀/);
    await expect(page.locator('#user-profile-screen [data-localize-tip="cpiBaselineHelp"]')).toHaveCount(0);
    await expect(page.locator('#cpi-summary-card [data-localize="cpiFormulaHint"]')).toHaveCount(0);
    await expect(page.locator('#cpi-summary-card')).toHaveScreenshot(`cpi-summary-mixed-${language}.png`, cardOptions);
    await expectStandardBackButton(page, '#users-page-btn');
    const profile = page.locator('#user-profile-screen');
    await expect(page.locator('#users-page-btn')).toBeInViewport({ratio: 1});
    await profile.evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await profile.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await expect(profile.locator('canvas').last()).toBeInViewport();
    await expect(page.locator('#users-page-btn')).toBeInViewport({ratio: 1});
    await expect(page).toHaveScreenshot(`user-profile-bottom-${language}.png`, snapshotOptions);
    await profile.evaluate(el => { el.scrollTop = 0; });
    await expect(page).toHaveScreenshot(
      language === 'en' ? 'user-profile.png' : 'user-profile-uk.png',
      snapshotOptions,
    );
    await page.locator('#users-page-btn').click();
    await expect(page.locator('#users-screen')).toBeVisible();
  });
}

test('CPI table matches baselines and selections independently for all four modes', async ({page}) => {
  await importExampleUser(page);
  await page.locator('.view-profile-btn').click();
  await expect(page.locator('#user-profile-screen')).toBeVisible();
  await page.evaluate(() => {
    const {user, tests} = history.state;
    const baseline = tests.find((record: {testSettings: {testType: string}}) => record.testSettings.testType === 'svmr');
    const records = ['shapes', 'words', 'colors', 'combined'].flatMap((testMode, index) =>
      ['svmr', 'crt2-3'].map((testType, offset) => ({
        ...baseline,
        id: index * 10 + offset + 1,
        testSettings: {...baseline.testSettings, testMode, testType},
        trials: baseline.trials.map((trial: {reactionTime: number}) => ({
          ...trial,
          reactionTime: 200 + index * 10 + offset * (100 + index * 20),
        })),
      })),
    );
    records.push({
      ...records[0], id: 99, date: '2025-01-01T10:00:00.000Z',
      trials: records[0].trials.map((trial: {reactionTime: number}) => ({...trial, reactionTime: 250})),
    });
    history.replaceState({user, tests: records}, '', location.href);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  const table = page.locator('#cpi-summary-table');
  await expect(table.locator('tbody tr')).toHaveCount(4);
  for (const [index, mode] of ['shapes', 'words', 'colors', 'combined'].entries()) {
    await expect(table.locator(`[data-cpi-mode="${mode}"] td`).last()).toContainText(`${100 + index * 20}.00`);
    await expect(page.locator(`#cpi-${mode}-crt23-select option`)).toHaveCount(1);
  }
  await expect(page.locator('.cpi-card-value')).toHaveCount(4);
  await page.locator('#cpi-shapes-pzmr-select').selectOption('99');
  await expect(table.locator('[data-cpi-mode="shapes"] td').last()).toContainText('50.00');
  await expect(table.locator('[data-cpi-mode="words"] td').last()).toContainText('120.00');
  await expect(page.locator('.cpi-card-value[data-test-id="2"]')).toContainText('50.00');
  await page.locator('#cpi-shapes-pzmr-select').selectOption('1');
  await expect(table.locator('[data-cpi-mode="shapes"] td').last()).toContainText('100.00');
  await expect(page.locator('#cpi-summary-card')).toHaveScreenshot('cpi-summary-modes.png', cardOptions);
  const dimensions = () => table.locator('tbody tr:first-child > *').evaluateAll(
    (cells) => cells.map((cell) => ({width: cell.getBoundingClientRect().width, height: cell.getBoundingClientRect().height})),
  );
  const before = await dimensions();
  for (const cell of before) expect(cell.width).toBeCloseTo(before[0].width, 0);
  await page.locator('#cpi-shapes-pzmr-select').selectOption('99');
  await page.locator('#language-toggle').uncheck();
  await expect(page.locator('#cpi-shapes-pzmr-select')).toHaveValue('99');
  for (const mode of ['shapes', 'words', 'colors', 'combined']) {
    for (const type of ['pzmr', 'crt23']) {
      const option = page.locator(`#cpi-${mode}-${type}-select option`).first();
      await expect(option).toContainText('Останній (Авто)');
      await expect(option).toContainText('15.01.2026');
      await expect(option).not.toContainText('Latest');
    }
  }
  expect(await dimensions()).toEqual(before);
  await expect(table.locator('[data-cpi-mode="shapes"] td').last()).toContainText('50.00');
  await expect(page.locator('#cpi-summary-card')).toHaveScreenshot('cpi-summary-modes-uk.png', cardOptions);
  await page.locator('#language-toggle').check();
  await expect(page.locator('#cpi-shapes-pzmr-select option').first()).toContainText('Latest (Auto)');
  await expect(page.locator('#cpi-shapes-pzmr-select')).toHaveValue('99');
  expect(await dimensions()).toEqual(before);
});

test('results page with completed trials', async ({page}) => {
  await page.locator('#service-reaction').click();
  await fillPersonalData(page);
  await page.locator('#start-test-btn').click();
  await expect(page.locator('#test-screen')).toBeVisible();

  await page.evaluate((samples) => {
    const destination = new URL('./results', new URL('.', window.location.href));
    const stimuli = ['circle', 'square', 'triangle'];
    const reactionTimes = new Map(samples.map((reactionTime, trialIndex) => [trialIndex, {
      trialIndex,
      stimulus: stimuli[trialIndex % stimuli.length],
      reactionTime,
      outcome: 'Success',
      expectedAction: 'DEFAULT',
      actualAction: 'DEFAULT',
      exposureMs: 700,
      motorComponent: 80 + (trialIndex % 5) * 5,
    }]));
    history.pushState({reactionTimes}, '', destination.pathname);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, reactionSamples);

  await expect(page.locator('#results-screen')).toBeVisible();
  await expect(page.locator('#frequencyChart')).toBeVisible();
  await expect(page.locator('#secondary-stats-grid > div')).toHaveCount(3);
  await expect(page).toHaveScreenshot('results.png', snapshotOptions);
});

for (const feedbackMode of ['mobility', 'strength'] as const) {
  test(`results page for feedback ${feedbackMode}`, async ({page}) => {
    await page.locator('#service-reaction').click();
    await fillPersonalData(page);
    await page.locator('#protocol-select').selectOption('feedback');
    await page.locator('#mode-select').selectOption(feedbackMode);
    await expect(page.locator('#test-type-select')).toHaveValue('crt2-3');
    await page.locator('#start-test-btn').click();
    await expect(page.locator('#test-screen')).toBeVisible();

    await page.evaluate((samples) => {
      const destination = new URL('./results', new URL('.', window.location.href));
      const exposureSteps = [340, 320, 340, 320, 300, 320, 300, 280, 300, 280, 260, 280];
      const reactionTimes = new Map(samples.map((reactionTime, trialIndex) => [trialIndex, {
        trialIndex,
        stimulus: 'circle',
        reactionTime,
        outcome: exposureSteps[trialIndex + 1] > exposureSteps[trialIndex] ? 'MixUp' : 'Success',
        expectedAction: 'DEFAULT',
        actualAction: 'DEFAULT',
        exposureMs: exposureSteps[Math.min(trialIndex, exposureSteps.length - 1)],
        motorComponent: 80 + (trialIndex % 5) * 5,
      }]));
      history.pushState({reactionTimes}, '', destination.pathname);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, reactionSamples);

    await expect(page.locator('#results-screen')).toBeVisible();
    await expect(page.locator('[data-localize="statMinExposure"]')).toBeVisible();
    await expect(page.locator('#frequencyChart')).toHaveCount(0);
    await expect(page.locator('#exposureTimeChart')).toBeVisible();
    await expect(page).toHaveScreenshot(`results-feedback-${feedbackMode}.png`, snapshotOptions);
    await page.clock.setFixedTime(new Date('2026-01-20T10:00:00.000Z'));
    await page.locator('#save-results-btn').click();
    await expect(page.locator('#user-profile-screen')).toBeVisible();
    await expect(page.locator('#user-profile-screen canvas[id^="histogram-"]')).toHaveCount(0);
    await expect(page.locator('#user-profile-screen canvas[id^="exposure-"]')).toBeVisible();
    await expect(page).toHaveScreenshot(`user-profile-feedback-${feedbackMode}.png`, snapshotOptions);
    await page.locator('#language-toggle').uncheck();
    await expect(page.locator('#user-profile-screen canvas[id^="exposure-"]'))
      .toHaveAttribute('aria-label', 'Час експозиції за спробами');
    await expect(page).toHaveScreenshot(`user-profile-feedback-${feedbackMode}-uk.png`, snapshotOptions);
    await page.evaluate(() => {
      const {user, tests} = history.state;
      const record = tests[0];
      record.trials = Array.from({length: 120}, (_, trialIndex) => ({
        ...record.trials[trialIndex % record.trials.length], trialIndex,
        exposureMs: 900 - Math.min(trialIndex, 68) * 10 + (trialIndex % 5) * 20,
      }));
      history.replaceState({user, tests}, '', location.href);
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.locator('#user-profile-screen canvas[id^="exposure-"]')).toBeVisible();
    await expect(page.locator('#user-profile-screen canvas[id^="exposure-"]').locator('..'))
      .toHaveScreenshot(`exposure-long-${feedbackMode}.png`, {animations: 'disabled'});
  });
}

test('results page without route state shows its error state', async ({page}) => {
  await openRoute(page, '/results');
  await expect(page.getByText('Error loading results. Please try again.')).toBeVisible();
  await expect(page).toHaveScreenshot('results-error.png', snapshotOptions);
});

test('profile page without route state shows its error state', async ({page}) => {
  await openRoute(page, '/profile');
  await expect(page.getByText('Error loading profile. Please try again.')).toBeVisible();
  await expect(page).toHaveScreenshot('profile-error.png', snapshotOptions);
});

const crtResultCases = [
  {testType: 'crt1-3', language: 'en'},
  {testType: 'crt2-3', language: 'en'},
  {testType: 'crt2-3', language: 'uk'},
] as const;

for (const {testType, language} of crtResultCases) {
  test(`results page for ${testType} in ${language}`, async ({page}) => {
    // Importing the example user supplies the SVMR baseline used to calculate CPI.
    await importExampleUser(page);
    if (language === 'uk') {
      await page.locator('#language-toggle').uncheck();
      await expect(page.locator('html')).toHaveAttribute('lang', 'uk');
    }
    await openRoute(page, '/settings');
    await fillPersonalData(page);
    await page.locator('#test-type-select').selectOption(testType);
    await page.locator('#stimulus-select').selectOption('shapes');
    await page.locator('#start-test-btn').click();
    await expect(page.locator('#test-screen')).toBeVisible();

    await page.evaluate(({samples, selectedTestType}) => {
      const destination = new URL('./results', new URL('.', window.location.href));
      const stimuli = ['circle', 'square', 'triangle'];
      const reactionTimes = new Map(samples.map((reactionTime, trialIndex) => {
        const action = selectedTestType === 'crt2-3'
          ? (trialIndex % 2 === 0 ? 'LEFT' : 'RIGHT')
          : 'DEFAULT';
        return [trialIndex, {
          trialIndex,
          stimulus: stimuli[trialIndex % stimuli.length],
          reactionTime: reactionTime + (selectedTestType === 'crt2-3' ? 45 : 25),
          outcome: 'Success',
          expectedAction: action,
          actualAction: action,
          exposureMs: 700,
          motorComponent: 84 + (trialIndex % 5) * 4,
        }];
      }));
      history.pushState({reactionTimes}, '', destination.pathname);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, {samples: reactionSamples, selectedTestType: testType});

    await expect(page.locator('#results-screen')).toBeVisible();
    await expect(page.locator('#frequencyChart')).toBeVisible();
    await expect(page.locator('#secondary-stats-grid > div')).toHaveCount(2);
    if (testType === 'crt2-3') {
      await expect(page.locator('#cpi-result-value .loading')).toHaveCount(0);
      await expect(page.locator('#cpi-result-value')).toContainText('45.00');
      await expect(page.locator('#cpi-result-value [data-localize="cpiNoBaseline"]')).toHaveCount(0);
      expect(await page.locator('#cpi-result-desc').evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      )).toBe(true);
    } else {
      await expect(page.locator('#cpi-result-stat')).toHaveCount(0);
    }
    expect(await page.locator('#error-stats-group .stat-title, #primary-stats-grid .stat-desc, #secondary-stats-grid .stat-desc').evaluateAll(
      (elements) => elements
        .filter((element) => element.scrollWidth > element.clientWidth)
        .map((element) => element.textContent?.trim()),
    )).toEqual([]);
    expect(await page.locator('#results-screen .stat-value, #results-screen .stat-desc').allTextContents())
      .not.toEqual(expect.arrayContaining([
        expect.stringMatching(/\d(?:ms|мс|bits|біти|arb\. u\.|ум\. од\.)/),
      ]));
    const languageSuffix = language === 'uk' ? '-uk' : '';
    await expect(page).toHaveScreenshot(`results-${testType}${languageSuffix}.png`, snapshotOptions);
  });
}

test('disabled biological age calculator is unavailable', async ({page}) => {
  await openRoute(page, '/bio-age-calculator');
  await expect(page.locator('#dashboard-content')).toBeVisible();
  await expect(page.locator('#service-bio-age')).toHaveCount(0);
  await expect(page.locator('#ba-calculate-btn')).toHaveCount(0);
});

for (const language of ['en', 'uk']) {
  test(`forced rhythm progression, results and saved history in ${language}`, async ({page}) => {
    const suffix = language === 'uk' ? '-uk' : '';
    if (language === 'uk') await page.locator('#language-toggle').uncheck();
    test.setTimeout(60_000);
    await page.clock.install({time: new Date('2026-01-20T09:59:00Z')});
    await page.clock.pauseAt(new Date('2026-01-20T10:00:00Z'));
    await page.locator('#service-reaction').click();
    await fillPersonalData(page);
    await page.locator('#protocol-select').selectOption('forced-rhythm');
    await page.locator('#rhythm-speed-meta .tooltip').hover();
    await expect(page.locator('#rhythm-speed-help')).toHaveCSS('opacity', '1');
    await expect(page).toHaveScreenshot(`forced-rhythm-speed-help${suffix}.png`, snapshotOptions);
    await page.locator('#compact-use-pregenerated-stimuli').check();
    await page.locator('#start-test-btn').click();
    await expect(page.locator('#test-screen')).toBeVisible();

    // Answer the fixed shape sequence, then leave block two unanswered.
    await page.clock.runFor(4000);
    for (const [index, key] of ['', 'ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowRight', '',
      'ArrowLeft', '', '', 'ArrowLeft', 'ArrowRight'].entries()) {
      const delay = 250 + index * 7;
      await page.clock.runFor(delay);
      if (key) await page.keyboard.down(key);
      await page.clock.runFor(80);
      if (key) await page.keyboard.up(key);
      await page.clock.runFor(2700 - delay - 80);
    }
    await expect(page.locator('#rhythm-continue')).toBeVisible();
    await expect(page.locator('#test-stimulus-container tfoot')).toHaveCount(0);
    await expect(page.locator('#test-stimulus-container tbody td')).toHaveText(['1', '30', '11', '29.70', '0', '0.00%']);
    await expect(page.locator('[data-localize="rhythmPassed"]')).toHaveText(language === 'uk' ? 'Серію пройдено' : 'Block passed');
    await expect(page).toHaveScreenshot(`forced-rhythm-break${suffix}.png`, snapshotOptions);
    await page.locator('#rhythm-continue').click();
    await expect(page.locator('#test-stimulus-container')).toHaveText('3');
    await page.clock.runFor(34_000);
    await page.locator('#end-finish-btn').click();
    await page.clock.runFor(1500);
    await expect(page.locator('#important-stats-group')).toContainText('41.67%');
    await expect(page.locator('#results-screen tfoot td')).toHaveText(['—', '24', '58.30', '10', '41.67%']);
    await expect(page.locator('#important-stats-group [data-localize="feedbackMobility"]')).toHaveText(
      language === 'uk' ? 'Функціональна рухливість' : 'Functional mobility');
    await expect(page).toHaveScreenshot(`results-forced-rhythm${suffix}.png`, snapshotOptions);
    await page.locator('#save-results-btn').click();
    await expect(page.locator('#user-profile-screen')).toBeVisible();
    await page.clock.runFor(1500);
    await expect(page).toHaveScreenshot(`user-profile-forced-rhythm${suffix}.png`, snapshotOptions);
  });

  scrollTest(`forced rhythm eight-block results and profile in ${language}`, async ({page}) => {
    if (language === 'uk') await page.locator('#language-toggle').uncheck();
    await page.clock.install({time: new Date('2026-01-20T09:59:00Z')});
    await page.clock.pauseAt(new Date('2026-01-20T10:00:00Z'));
    await page.locator('#service-reaction').click();
    await fillPersonalData(page);
    await page.locator('#protocol-select').selectOption('forced-rhythm');
    await page.locator('#start-test-btn').click();
    await expect(page.locator('#test-screen')).toBeVisible();

    // Fixed trial history for the default settings. Two misses end the eighth block.
    await page.evaluate(samples => {
      const reactionTimes = new Map();
      let onset = 0;
      [11, 13, 15, 17, 19, 20, 21, 23].forEach((count, block) => {
        const rhythmSpeed = 30 + block * 10;
        for (let i = 0; i < count; i++) {
          const trialIndex = reactionTimes.size;
          const expectedAction = ['LEFT', 'RIGHT', 'NONE'][i % 3];
          const miss = block === 7 && i < 2;
          const answered = !miss && expectedAction !== 'NONE';
          const reactionTime = answered ? samples[trialIndex % samples.length] : -1;
          reactionTimes.set(trialIndex, {
            trialIndex, rhythmSpeed, exposureMs: 700, expectedAction, reactionTime,
            stimulus: ['circle', 'square', 'triangle'][i % 3],
            actualAction: answered ? expectedAction : 'NONE',
            outcome: miss ? 'Miss' : answered ? 'Success' : 'CorrectRejection',
            motorComponent: answered ? 80 : null,
            stimulusOnsetMs: {kind: 'Recorded', timestampMs: onset},
            responseTimestampMs: answered ? {kind: 'Recorded', timestampMs: onset + reactionTime} : {kind: 'NoResponse'},
          });
          onset += 700 + 60_000 / rhythmSpeed;
        }
      });
      history.pushState({reactionTimes}, '', new URL('./results', location.href).pathname);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, reactionSamples);

    for (const screen of ['results', 'user-profile']) {
      if (screen === 'user-profile') await page.locator('#save-results-btn').click();
      const table = page.locator(`#${screen}-screen table`).filter({has: page.locator('[data-localize="rhythmTotal"]')});
      await expect(table.locator('tbody tr')).toHaveCount(8);
      await page.clock.runFor(1500); // Finish the histogram animation before capturing the canvas.
      await expect(table.locator('tbody tr').last().locator('td')).toHaveText(['8', '100', '23', '29.90', '2', '8.70%']);
      await expect(table.locator('tfoot td')).toHaveText(['—', '139', '232.89', '2', '1.44%']);
      await expect(page).toHaveScreenshot(`${screen}-forced-rhythm-eight-blocks-${language}.png`, snapshotOptions);
      const viewport = table.locator('..');
      if (screen === 'user-profile') {
        expect(await viewport.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
        continue;
      }
      const range = table.locator('[data-block-range]');
      await expect(range).toContainText('1–3 / 8');
      const header = table.locator('thead');
      const footer = table.locator('tfoot');
      const top = await header.boundingBox();
      const bottom = await footer.boundingBox();
      // Align row 3 with the bottom of the sticky header instead of slicing through a row.
      await viewport.evaluate(el => {
        const rows = el.querySelectorAll('tbody tr');
        el.scrollTop = rows[2].getBoundingClientRect().top - rows[0].getBoundingClientRect().top;
      });
      await expect(range).toContainText('3–5 / 8');
      expect(await header.boundingBox()).toEqual(top);
      expect(await footer.boundingBox()).toEqual(bottom);
      await expect(page).toHaveScreenshot(`forced-rhythm-mid-scroll-${language}.png`, snapshotOptions);
      await viewport.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await expect(range).toContainText('6–8 / 8');
      expect(await header.boundingBox()).toEqual(top);
      expect(await footer.boundingBox()).toEqual(bottom);
      await expect(table.locator('tbody tr').last()).toBeInViewport({ratio: 1});
      await expect(page).toHaveScreenshot(`forced-rhythm-scrolled-${language}.png`, snapshotOptions);
    }
  });

  test(`forced rhythm eight completed blocks in ${language}`, async ({page}) => {
    test.setTimeout(90_000);
    if (language === 'uk') await page.locator('#language-toggle').uncheck();
    await page.clock.install({time: new Date('2026-01-20T09:59:00Z')});
    await page.clock.pauseAt(new Date('2026-01-20T10:00:00Z'));
    await page.locator('#service-reaction').click();
    await fillPersonalData(page);
    await page.locator('#protocol-select').selectOption('forced-rhythm');
    await page.locator('#compact-use-pregenerated-stimuli').check();
    await page.locator('#start-test-btn').click();
    const panel = page.locator('#test-stimulus-container');
    // React to each displayed target, leaving triangles alone.
    await panel.evaluate(container => {
      new MutationObserver(() => {
        const shape = container.querySelector('svg > *')?.tagName;
        const code = shape === 'circle' ? 'ArrowLeft' : shape === 'rect' ? 'ArrowRight' : null;
        if (!code) return;
        setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', {code})), 250);
        setTimeout(() => document.dispatchEvent(new KeyboardEvent('keyup', {code})), 330);
      }).observe(container, {childList: true});
    });
    await page.clock.runFor(4000);
    for (let block = 1; block <= 8; block++) {
      await page.clock.runFor(30_000);
      await expect(panel.locator('tbody tr')).toHaveCount(block);
      if (block < 8) {
        await page.locator('#rhythm-continue').click();
        await page.clock.runFor(4000);
      }
    }
    await expect(panel.locator('tbody tr').last()).toBeInViewport({ratio: 1});
    await expect(panel.locator('tfoot')).toBeInViewport({ratio: 1});
    await expect(panel.locator('tfoot th')).toHaveText(language === 'uk' ? 'Разом' : 'Total');
    await expect(page).toHaveScreenshot(`forced-rhythm-eight-blocks-${language}.png`, snapshotOptions);
  });
}
