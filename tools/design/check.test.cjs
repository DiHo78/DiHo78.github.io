// Runs check.cjs on small fixture sites in temp folders. Needs impeccable and
// Chromium (see docs/agents/test.md).
const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function page({ head = '', body = '<p>A short paragraph of body text.</p>' } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>T</title>${head}</head>
<body><main><h1>Title</h1>${body}</main></body></html>`;
}

const inter = '<style>body { font-family: "Inter", sans-serif; }</style>';

function check(files, ...urls) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'design-'));
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), content);
  }
  const r = spawnSync(process.execPath, [path.join(__dirname, 'check.cjs'), dir, ...urls], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}

test('passes a site without findings', () => {
  const r = check({ 'index.html': page(), 'post/index.html': page() }, '/', '/post/');
  assert.strictEqual(r.status, 0, r.out);
});

test('fails on a finding in an HTML file', () => {
  const r = check({ 'index.html': page(), 'post/index.html': page({ head: inter }) }, '/');
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /overused-font/);
});

test('fails on an advisory finding', () => {
  const css = '<style>.x { transition: transform .3s cubic-bezier(.175, .885, .32, 1.275); }</style>';
  const r = check({ 'index.html': page({ head: css, body: '<p class="x">Text</p>' }) }, '/');
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /bounce-easing/);
});

test('passes a finding waived inline with a reason', () => {
  const waiver = '<!-- impeccable-disable overused-font -- fixture -->';
  const r = check({ 'index.html': page({ head: inter + waiver }) }, '/');
  assert.strictEqual(r.status, 0, r.out);
});

test('fails on a waiver that waives nothing', () => {
  const r = check({ 'index.html': page({ head: '<!-- impeccable-disable overused-font -- fixture -->' }) }, '/');
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /unused-ignore/);
});

test('fails on a finding in the rendered page only', () => {
  // Body text at the viewport edge is layout: the static scan does not see it.
  const text = '<p>A paragraph of body text that runs along the left edge of the viewport without any '
    + 'padding at all, long enough to wrap over several lines in a normal desktop window.</p>';
  const r = check({ 'index.html': page({ head: '<style>body { margin: 0; }</style>', body: text }) }, '/');
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /http:\/\/127\.0\.0\.1:\d+\/ body-text-viewport-edge/);
});

test('fails on a page path that does not exist', () => {
  const r = check({ 'index.html': page() }, '/missing/');
  assert.strictEqual(r.status, 1, r.out);
  assert.match(r.out, /\/missing\/: HTTP 404/);
});
