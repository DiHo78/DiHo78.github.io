// Runs check.cjs on small fixture sites in temp folders. Needs Chromium
// (see docs/agents/test.md).
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Sets data-scheme from localStorage, as the Stack theme does.
const schemeScript = `<script>
document.documentElement.dataset.scheme =
  localStorage.getItem('StackColorScheme') === 'dark' ? 'dark' : 'light';
</script>`;

function page({ lang = 'lang="en"', head = '', body = '<p>Hello</p>', script = schemeScript } = {}) {
  return `<!DOCTYPE html><html ${lang}><head><meta charset="utf-8"><title>T</title>${head}</head>
<body>${script}<main><h1>Title</h1>${body}</main></body></html>`;
}

function site(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function check(dir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'check.cjs'), dir], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}

test('passes an accessible site and names every page in both schemes', () => {
  const r = check(site({ 'index.html': page(), 'post/index.html': page({ lang: 'lang="de"' }) }));
  assert.strictEqual(r.status, 0, r.out);
  for (const p of ['/index.html', '/post/index.html']) {
    assert.match(r.out, new RegExp(`ok light ${p}`));
    assert.match(r.out, new RegExp(`ok dark ${p}`));
  }
});

test('checks a redirect page itself, not its target', () => {
  const refresh = '<meta http-equiv="refresh" content="0; url=/bad/">';
  const r = check(site({ 'old/index.html': page({ head: refresh, script: '' }), 'bad/index.html': page({ lang: '' }) }));
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /ok light \/old\/index\.html/);
  assert.match(r.out, /ok dark \/old\/index\.html/);
});

test('fails on an image without alt', () => {
  const r = check(site({ 'index.html': page({ body: '<img src="x.png" role="presentation">' }) }));
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /img without alt/);
});

test('fails on a page without html lang', () => {
  const r = check(site({ 'a/index.html': page({ lang: '' }) }));
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /\/a\/index\.html.*html-has-lang/);
});

test('fails on low contrast in the dark scheme only', () => {
  const css = '<style>html[data-scheme="dark"] body{background:#222;color:#333}</style>';
  const r = check(site({ 'index.html': page({ head: css }) }));
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /dark \/index\.html.*color-contrast/);
  assert.match(r.out, /ok light \/index\.html/);
});

test('fails when a page does not switch to the scheme', () => {
  const r = check(site({ 'index.html': page({ script: '' }) }));
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /dark \/index\.html.*data-scheme/);
});

test('fails on a folder without HTML pages', () => {
  const r = check(site({ 'style.css': 'body{}' }));
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /no HTML pages/);
});
