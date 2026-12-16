import {chromium, expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';

const executable = resolve('src-tauri/target/release/cns-test.exe');
const index = resolve('dist-desktop/index.html');
const output = resolve('test-results/desktop');
if (process.platform !== 'win32') throw new Error('This smoke test requires Windows and WebView2.');
if (!existsSync(executable) || !existsSync(index)) {
  throw new Error('Missing desktop build. Run npm.cmd run desktop:build first.');
}
const html = readFileSync(index, 'utf8');
mkdirSync(output, {recursive: true});

async function checkSettings(page, name) {
  const footer = page.locator('#app > footer');
  const main = page.locator('#main');
  await expect(footer).toBeVisible();
  const before = await footer.boundingBox();
  const height = await page.evaluate(() => innerHeight);
  expect(before.y + before.height).toBeCloseTo(height, 0);
  const scroll = await main.evaluate(el => {
    el.scrollTop = el.scrollHeight;
    return {offset: el.scrollTop, bottom: el.getBoundingClientRect().bottom};
  });
  if (name === '720p') expect(scroll.offset).toBeGreaterThan(0);
  expect(scroll.bottom).toBeLessThanOrEqual(before.y + 1);
  await page.screenshot({path: join(output, name + '.png')});
  expect(await footer.boundingBox()).toEqual(before);
  for (const id of ['back-btn', 'reset-settings-btn', 'start-test-btn']) {
    await expect(footer.locator('#' + id)).toBeInViewport({ratio: 1});
  }
  console.log(name, {height, scroll: scroll.offset, footerTop: before.y});
}

async function checkRelease(page) {
  page.setDefaultTimeout(10000);
  await page.waitForURL('http://tauri.localhost/**');
  expect(await page.evaluate(() => !!window.__TAURI_INTERNALS__)).toBe(true);
  for (const [selector, attribute] of [['script[type=module][src]', 'src'], ['link[rel=stylesheet]', 'href']]) {
    const asset = await page.locator(selector).first().getAttribute(attribute);
    expect(html).toContain('"' + asset + '"');
    console.log('Verified embedded asset', asset);
  }
  const reaction = page.locator('#service-reaction');
  await expect(reaction, 'Desktop dashboard unavailable. Check activation.').toBeVisible();
  await page.screenshot({path: join(output, 'home.png')});
  await reaction.click();
  await checkSettings(page, 'initial');
  await page.setViewportSize({width: 1280, height: 720});
  await checkSettings(page, '720p');
  if (process.argv.includes('--desktop-feedback')) {
    const protocol = page.locator('#protocol-select');
    await expect(protocol).toBeVisible();
    await expect(protocol).toHaveValue('optimal');
    expect(await protocol.locator('option').evaluateAll(options => options.map(o => o.value)))
      .toEqual(['optimal', 'feedback']);
    await protocol.selectOption('feedback');
    for (const [mode, field] of [['mobility', 'compact-stimulus-count-fb'], ['strength', 'compact-duration']]) {
      await page.locator('#mode-select').selectOption(mode);
      await expect(page.locator('#' + field)).toBeVisible();
      await checkSettings(page, 'feedback-' + mode);
    }
  }
  await page.locator('#back-btn').click();
  await page.locator('#service-profiles').click();
  await page.locator('#main-page-btn').click();
  await expect(reaction).toBeVisible();
}

// Only this child gets a disposable WebView2 profile and a dynamic debugging port.
const profile = mkdtempSync(join(tmpdir(), 'cns-desktop-'));
const app = spawn(executable, [], {
  windowsHide: true,
  env: {...process.env, WEBVIEW2_USER_DATA_FOLDER: profile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=0'},
});
// Spawn errors are handled by the spawn await below. Close still fires on failure.
const closed = new Promise(resolve => app.once('close', resolve));
let browser;
try {
  await once(app, 'spawn');
  const file = join(profile, 'EBWebView', 'DevToolsActivePort');
  await expect.poll(() => existsSync(file) && readFileSync(file, 'utf8').trim().length > 0,
    {timeout: 20000, message: 'Waiting for the WebView2 debugging port'}).toBe(true);
  const port = Number(readFileSync(file, 'utf8').split('\n')[0]);
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, {timeout: 10000});
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? await context.waitForEvent('page', {timeout: 10000});
  await checkRelease(page);
} finally {
  try {
    await browser?.close();
  } finally {
    if (app.pid && app.exitCode === null && app.signalCode === null) app.kill();
    await closed;
    rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
  }
}
console.log('Desktop smoke test passed. Screenshots in', output);
