const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shiftverse-support-'));
const output = path.join(tmp, 'support.js');
try {
  execFileSync(process.platform === 'win32' ? 'tsc.cmd' : 'tsc', [
    'src/engine.ts', 'src/support.ts', '--target', 'ES2020', '--module', 'none', '--strict', '--outFile', output
  ], {shell: process.platform === 'win32'});
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(output, 'utf8'), sandbox);
  const { GamepadDriver, encodeSave, decodeSave, parseSave, rooms, SAVE_FORMAT, SAVE_SCHEMA } = sandbox.SV;
  const empty = () => ({ connected: true, mapping: 'standard', index: 0,
    axes: [0, 0, 0, 0], buttons: Array.from({length: 17}, () => false) });
  const tapped = (pad, n) => ({...pad, buttons: pad.buttons.map((b, i) => i === n || b)});

  test('standard gamepads use a deadzone and D-pad directions', () => {
    const g = new GamepadDriver();
    const p = empty();
    assert.equal(g.poll([p]).connected, true);
    assert.equal(g.poll([{...p, axes:[.25,0]}]).right, false);
    assert.equal(g.poll([{...p, axes:[.28,0]}]).right, true);
    assert.equal(g.poll([{...p, axes:[-.75,0]}]).left, true);
    assert.equal(g.poll([tapped(p, 14)]).left, true);
    assert.equal(g.poll([tapped(p, 15)]).right, true);
  });

  test('jump holds for multiple frames but emits one edge', () => {
    const g = new GamepadDriver(), p = empty();
    g.poll([p]);
    assert.equal(g.poll([tapped(p, 0)]).jumpPressed, true);
    assert.equal(g.poll([tapped(p, 0)]).jump, true);
    assert.equal(g.poll([tapped(p, 0)]).jumpPressed, false);
    g.poll([p]);
    assert.equal(g.poll([tapped(p, 12)]).jumpPressed, true);
  });

  test('shoulders, echo, pause, and hints are single-press actions', () => {
    const g = new GamepadDriver(), p = empty();
    g.poll([p]);
    for (const [button, action] of [[4,'previousReality'], [5,'nextReality'],
      [1,'echo'], [2,'echo'], [9,'pause'], [3,'hint'], [8,'hint']]) {
      assert.equal(g.poll([tapped(p, button)])[action], true, `button ${button}`);
      assert.equal(g.poll([tapped(p, button)])[action], false, `held button ${button}`);
      g.poll([p]);
    }
  });

  test('disconnected pads clear held controls; nonstandard mappings are ignored', () => {
    const g = new GamepadDriver(), p = empty();
    g.poll([p]);
    assert.equal(g.poll([tapped(p, 0)]).jump, true);
    assert.equal(g.poll([]).connected, false);
    assert.equal(g.poll([{...p, mapping: ''}]).connected, false);
    assert.equal(g.poll([p]).jumpPressed, false);
    assert.equal(g.poll([tapped(p, 0)]).jumpPressed, true);
  });

  test('connecting a pad with held buttons cannot trigger menu actions', () => {
    const g = new GamepadDriver(), p = empty();
    assert.equal(g.poll([tapped(p, 9)]).pause, false);
    assert.equal(g.poll([tapped(p, 9)]).pause, false);
    g.poll([p]);
    assert.equal(g.poll([tapped(p, 9)]).pause, true);
    assert.equal(g.poll([{...tapped(p, 9), index: 2}]).pause, false);
  });

  test('missing, NaN, and Infinity axes never generate spurious input', () => {
    const g = new GamepadDriver(), p = empty();
    for (const x of [NaN, Infinity, -Infinity, undefined]) {
      const s = g.poll([{...p, axes:[x]}]);
      assert.equal(s.left || s.right, false);
    }
  });

  test('portable backup round trips all settings, records, and a campaign result', () => {
    const save = parseSave(null);
    Object.assign(save, { unlocked: 6, music: false, muted: true, reduced: true, contrast: true });
    save.records[0] = { seconds: 8.25, deaths: 0, shifts: 3 };
    save.campaign = { seconds: 500, deaths: 1, shifts: 50, rooms: rooms.length };
    const raw = encodeSave(save);
    const wrapped = JSON.parse(raw);
    assert.equal(wrapped.format, SAVE_FORMAT);
    assert.equal(wrapped.schema, SAVE_SCHEMA);
    assert.equal(decodeSave(raw).records[0].seconds, 8.25);
    assert.equal(decodeSave(raw).campaign.rooms, rooms.length);
    assert.equal(decodeSave(raw).music, false);
  });

  test('unsupported formats and schemas fail closed rather than erasing progress', () => {
    const good = JSON.parse(encodeSave(parseSave(null)));
    for (const item of [{...good, format:'other'}, {...good, schema:999},
      {...good, data:null}, {...good, data:[]}, null, 42]) {
      assert.throws(() => decodeSave(JSON.stringify(item)));
    }
  });

  test('malformed, truncated, and oversized backup files are rejected', () => {
    for (const raw of ['', '{oops', 'x'.repeat(65537), '{}', 'null']) {
      assert.throws(() => decodeSave(raw));
    }
  });

  test('reject malformed record values without silently dropping them', () => {
    const good = JSON.parse(encodeSave(parseSave(null)));
    for (const change of [
      d => {d.records[0] = {seconds:-1,deaths:0,shifts:0}},
      d => {d.records[0] = {seconds:10,deaths:2.5,shifts:0}},
      d => {d.records[0] = {seconds:10,deaths:0,shifts:Infinity}},
      d => {d.records[999] = {seconds:10,deaths:0,shifts:0}},
      d => {d.records['01'] = {seconds:10,deaths:0,shifts:0}},
      d => {d.unlocked = 1000},
      d => {d.music = 'false'},
      d => {d.campaign = {rooms:1,seconds:10,deaths:0,shifts:0}}
    ]) {
      const data = JSON.parse(JSON.stringify(good));
      change(data.data);
      assert.throws(() => decodeSave(JSON.stringify(data)));
    }
  });

  test('no extra fields are imported into the trusted save object', () => {
    const good = JSON.parse(encodeSave(parseSave(null)));
    good.data.evil = 'not permitted';
    good.data.__proto__ = 'surprise';
    const parsed = decodeSave(JSON.stringify(good));
    assert.equal(Object.hasOwn(parsed, 'evil'), false);
    assert.equal(Object.hasOwn(parsed, '__proto__'), false);
  });
} finally {
  fs.rmSync(tmp, {recursive: true, force: true});
}
