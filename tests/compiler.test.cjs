'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runTypeScript } = require('../scripts/tsc.cjs');

function withTemporaryProject(callback) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shiftverse compiler space '));
  try { return callback(directory); }
  finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

test('compiles with input and output paths containing spaces', () => {
  withTemporaryProject(directory => {
    const input = path.join(directory, 'source file.ts');
    const output = path.join(directory, 'compiled output.js');
    fs.writeFileSync(input, 'namespace CompilerProbe { export const value: number = 7; }\n');
    runTypeScript([input, '--target', 'ES2020', '--module', 'none', '--outFile', output], { cwd: directory });
    assert.match(fs.readFileSync(output, 'utf8'), /CompilerProbe\.value\s*=\s*7/);
  });
});

test('reports TypeScript compilation failures', () => {
  withTemporaryProject(directory => {
    const input = path.join(directory, 'invalid file.ts');
    const output = path.join(directory, 'invalid output.js');
    fs.writeFileSync(input, 'const broken: number = "not a number";\n');
    assert.throws(() => runTypeScript([input, '--strict', '--outFile', output], {
      cwd: directory, stdio: 'pipe'
    }), /Command failed/);
  });
});

test('rejects non-string compiler arguments', () => {
  assert.throws(() => runTypeScript(['--version', 3]), TypeError);
  assert.throws(() => runTypeScript('--version'), TypeError);
});

test('compiler calls cannot fall through to cmd.exe', () => {
  const source = fs.readFileSync(require.resolve('../scripts/tsc.cjs'), 'utf8');
  assert.match(source, /execFileSync\(process\.execPath/);
  assert.match(source, /shell:\s*false/);
  assert.doesNotMatch(source, /tsc\.cmd/);
});
