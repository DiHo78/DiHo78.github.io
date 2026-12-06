// Builds the site's layouts with fixture posts in a temp folder and checks
// <html lang>: a post's front matter `lang`, else the site's locale.
// Needs Hugo.
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('html lang comes from front matter, else from the site locale', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-lang-'));
  const post = (slug, extra) => {
    fs.mkdirSync(path.join(tmp, 'content', 'posts', slug), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'content', 'posts', slug, 'index.md'),
      `---\ntitle: ${slug}\nurl: /${slug}/\n${extra}---\n\nText.\n`);
  };
  post('german', 'lang: de\n');
  post('plain', '');
  execFileSync('hugo', ['--quiet', '--contentDir', path.join(tmp, 'content'),
    '--destination', path.join(tmp, 'public')], { cwd: path.join(__dirname, '..', '..'), stdio: 'inherit' });
  const lang = (p) => fs.readFileSync(path.join(tmp, 'public', p), 'utf8').match(/<html lang="([^"]*)"/)[1];
  assert.strictEqual(lang('german/index.html'), 'de');
  assert.strictEqual(lang('plain/index.html'), 'en-us');
  assert.strictEqual(lang('index.html'), 'en-us');
});
