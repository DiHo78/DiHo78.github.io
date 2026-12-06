// Checks every HTML page in a built site with axe-core in Chromium, once in
// the Stack theme's light and once in its dark colour scheme.
// Usage: node tools/a11y/check.cjs <public-dir>
// Fails on any axe violation of the WCAG 2.0/2.1 A and AA and 2.2 AA rules,
// on an <img> without alt, and on a page that does not switch to the scheme.
// Serves the folder on 127.0.0.1 and blocks every request to another origin.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
const { htmlPages, serve } = require('./site.cjs');

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SCHEMES = ['light', 'dark'];

async function checkPage(context, origin, url, scheme) {
  const page = await context.newPage();
  // A redirect page (meta refresh) stays put, so each file is checked as it is:
  // the browser does not navigate on a 204 response.
  await page.route('**', (route) => (route.request().isNavigationRequest() && route.request().url() !== origin + url
    ? route.fulfill({ status: 204 }) : route.fallback()));
  try {
    await page.goto(origin + url, { waitUntil: 'load' });
    const problems = [];
    // Hugo's redirect pages (aliases) carry no theme and no scheme.
    const { set, redirect } = await page.evaluate(() => ({
      set: document.documentElement.dataset.scheme,
      redirect: document.querySelector('meta[http-equiv="refresh" i]') !== null,
    }));
    if (!redirect && set !== scheme) problems.push(`html data-scheme is "${set}", not "${scheme}"`);
    const noAlt = await page.$$eval('img:not([alt])', (imgs) => imgs.map((i) => i.outerHTML.slice(0, 120)));
    for (const html of noAlt) problems.push(`img without alt: ${html}`);
    const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    for (const v of violations) {
      for (const n of v.nodes) problems.push(`${v.id}: ${v.help} at ${n.target.join(' ')}`);
    }
    return problems;
  } finally {
    await page.close();
  }
}

async function main() {
  if (process.argv.length !== 3) {
    console.error('usage: node tools/a11y/check.cjs <public-dir>');
    return 2;
  }
  const root = fs.realpathSync(process.argv[2]);
  const pages = htmlPages(root);
  if (pages.length === 0) {
    console.error(`no HTML pages in ${root}`);
    return 1;
  }
  const browser = await chromium.launch();
  const server = await serve(root);
  const origin = `http://127.0.0.1:${server.address().port}`;
  let failed = 0;
  try {
    for (const scheme of SCHEMES) {
      const context = await browser.newContext({ colorScheme: scheme });
      await context.route((u) => u.origin !== origin, (route) => route.abort());
      await context.addInitScript((s) => localStorage.setItem('StackColorScheme', s), scheme);
      for (const url of pages) {
        const problems = await checkPage(context, origin, url, scheme);
        if (problems.length === 0) {
          console.log(`ok ${scheme} ${url}`);
        } else {
          failed++;
          for (const p of problems) console.log(`FAIL ${scheme} ${url} ${p}`);
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`${pages.length} pages, ${SCHEMES.length} schemes, ${failed} failed`);
  return failed ? 1 : 0;
}

main().then((code) => { process.exitCode = code; }, (err) => { console.error(err); process.exitCode = 1; });
