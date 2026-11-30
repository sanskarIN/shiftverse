'use strict';

const { execFileSync } = require('node:child_process');

/**
 * Invoke this repository's TypeScript compiler through Node, without a shell.
 * Windows cmd.exe cannot alter the compiler arguments or quote paths.
 */
function runTypeScript(args, options = {}) {
  if (!Array.isArray(args) || args.some(arg => typeof arg !== 'string')) {
    throw new TypeError('TypeScript arguments must be an array of strings.');
  }
  return execFileSync(process.execPath, [require.resolve('typescript/lib/tsc.js'), ...args], {
    ...options,
    shell: false,
  });
}

module.exports = { runTypeScript };
