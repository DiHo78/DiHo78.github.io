// Design check of a built site with impeccable: every HTML file in the folder
// (static scan; CSS files are not scanned), then the given pages rendered in
// headless Chromium (URL scan). Fails on every finding, advisory included,
// and on an inline waiver that waives nothing.
// Usage: node tools/design/check.cjs <public-dir> <page-path>...
// The browser is IMPECCABLE_BROWSER, else Playwright's headless Chromium in
// PLAYWRIGHT_BROWSERS_PATH.
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { htmlPages, serve } = require('../a11y/site.cjs');

const repo = path.join(__dirname, '..', '..');

function browser() {
  if (process.env.IMPECCABLE_BROWSER) return process.env.IMPECCABLE_BROWSER;
  const dir = process.env.PLAYWRIGHT_BROWSERS_PATH || '';
  const shell = fs.existsSync(dir) && fs.readdirSync(dir).find((d) => d.startsWith('chromium_headless_shell-'));
  if (!shell) throw new Error('no browser: set IMPECCABLE_BROWSER or PLAYWRIGHT_BROWSERS_PATH');
  return path.join(dir, shell, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
}

// Runs impeccable detect from the repo root, so .impeccable/config.json applies.
// Exit 0: no primary finding, 2: primary findings; both print the JSON list.
function detect(args, env) {
  return new Promise((resolve, reject) => {
    execFile('impeccable', ['detect', '--json', ...args], { cwd: repo, env, maxBuffer: 64 << 20 },
      (err, stdout, stderr) => {
        const code = err ? err.code : 0;
        if (code !== 0 && code !== 2) {
          reject(new Error(`impeccable exited with ${code}: ${stderr}`));
          return;
        }
        resolve(JSON.parse(stdout));
      });
  });
}

function print(findings) {
  for (const f of findings) {
    const where = f.file.startsWith('http') ? f.file : path.relative(repo, f.file);
    console.log(`FAIL ${where}${f.line ? ':' + f.line : ''} ${f.antipattern}: ${f.snippet}`);
  }
}

async function main() {
  const [dir, ...pagePaths] = process.argv.slice(2);
  if (!dir || pagePaths.length === 0) {
    console.error('usage: node tools/design/check.cjs <public-dir> <page-path>...');
    return 2;
  }
  const root = fs.realpathSync(dir);
  const files = htmlPages(root).map((p) => path.join(root, p));
  if (files.length === 0) {
    console.error(`no HTML pages in ${root}`);
    return 1;
  }
  const findings = await detect(['--report-unused-ignores', ...files], process.env);
  console.log(`${files.length} HTML files scanned`);

  const server = await serve(root);
  try {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const urls = pagePaths.map((p) => origin + p);
    for (const url of urls) {
      const code = (await fetch(url, { redirect: 'manual' })).status;
      if (code !== 200) {
        console.log(`FAIL ${url.slice(origin.length)}: HTTP ${code}`);
        return 1;
      }
    }
    findings.push(...await detect(urls, { ...process.env, IMPECCABLE_BROWSER: browser() }));
    console.log(`${urls.length} pages scanned rendered: ${pagePaths.join(' ')}`);
  } finally {
    server.close();
  }
  print(findings);
  console.log(`${findings.length} findings`);
  return findings.length ? 1 : 0;
}

main().then((code) => { process.exitCode = code; }, (err) => { console.error(err); process.exitCode = 1; });
