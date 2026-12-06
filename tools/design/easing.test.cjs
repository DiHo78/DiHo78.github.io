// Stack opens its page-jump dialog with a bounce (an overshooting
// cubic-bezier); custom.scss replaces it. The scans do not see CSS files,
// so this test builds the site and reads the computed timing function in
// headless Chromium. Needs Hugo and Chromium.
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { serve } = require('../a11y/site.cjs');

// A cubic-bezier overshoots when a y value of its control points leaves 0..1.
function bounces(timing) {
  return [...timing.matchAll(/cubic-bezier\(([^)]*)\)/g)].some((m) => {
    const [, y1, , y2] = m[1].split(',').map(Number);
    return y1 < 0 || y1 > 1 || y2 < 0 || y2 > 1;
  });
}

test('bounces() tells an overshooting curve from a plain one', () => {
  assert.ok(bounces('cubic-bezier(0.175, 0.885, 0.32, 1.275)'));
  assert.ok(!bounces('cubic-bezier(0.22, 1, 0.36, 1)'));
  assert.ok(!bounces('ease'));
});

test('the page-jump dialog opens without a bounce', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'design-easing-'));
  execFileSync('hugo', ['--quiet', '--destination', tmp], { cwd: path.join(__dirname, '..', '..'), stdio: 'inherit' });
  const server = await serve(fs.realpathSync(tmp));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    // The dialog exists only on paginated lists; Stack's CSS styles it by id.
    const timing = await page.evaluate(() => {
      const d = document.createElement('dialog');
      d.id = 'pagination-jump-dialog';
      document.body.append(d);
      d.showModal();
      return getComputedStyle(d).animationTimingFunction;
    });
    assert.notStrictEqual(timing, 'ease', 'Stack\'s dialog rule did not apply');
    assert.ok(!bounces(timing), timing);
  } finally {
    await browser.close();
    server.close();
  }
});
