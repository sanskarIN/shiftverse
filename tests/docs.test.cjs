const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'docs');
const pages = [
  'README.md', 'PLAYING.md', 'ARCHITECTURE.md', 'LEVEL-DESIGN.md',
  'TESTING.md', 'ACCESSIBILITY.md', 'CONTRIBUTING.md', 'RELEASING.md',
  'ROADMAP.md'
];

test('docs index links to every maintained guide', () => {
  const index = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  for (const page of pages.slice(1)) {
    assert.match(index, new RegExp(`\\(${page.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`), page);
  }
});

test('all relative links in player and developer docs resolve inside the repository', () => {
  for (const page of ['README.md', ...pages.map(p => 'docs/' + p)]) {
    const content = fs.readFileSync(path.join(root, page), 'utf8');
    const links = [...content.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]);
    for (const link of links) {
      if (/^(https?:|mailto:|#)/.test(link)) continue;
      const destination = path.resolve(root, path.dirname(page), link.split('#')[0]);
      assert.ok(destination.startsWith(root + path.sep), `${page}: link escapes repository: ${link}`);
      assert.ok(fs.existsSync(destination), `${page}: missing link ${link}`);
    }
  }
});

test('architecture and release docs distinguish verified implementation from pending submission', () => {
  const architecture = fs.readFileSync(path.join(dir, 'ARCHITECTURE.md'), 'utf8');
  const release = fs.readFileSync(path.join(dir, 'RELEASING.md'), 'utf8');
  assert.match(architecture, /120/);
  assert.match(architecture, /localStorage/);
  assert.match(release, /itch\.io/);
  assert.match(release, /submission/);
  assert.match(release, /AI.assistance/);
});
