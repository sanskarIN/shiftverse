namespace SV {
  /** A deliberately small, browser-independent view of the standard Gamepad mapping. */
  export type PadSnapshot = {
    connected: boolean;
    mapping?: string;
    index: number;
    axes: readonly number[];
    buttons: readonly boolean[];
  };

  export type PadState = {
    connected: boolean;
    left: boolean;
    right: boolean;
    jump: boolean;
    jumpPressed: boolean;
    nextReality: boolean;
    previousReality: boolean;
    echo: boolean;
    pause: boolean;
    hint: boolean;
  };

  /**
   * Edge detection lives outside the render loop, making held controls deterministic.
   * One pad controls the game; disconnecting it clears latches immediately.
   */
  export class GamepadDriver {
    private previous = { jump: false, next: false, previous: false, echo: false, pause: false, hint: false };
    private index = -1;
    readonly deadzone = .26;

    poll(pads: readonly (PadSnapshot | null)[]): PadState {
      const pad = pads.find(p => !!p && p.connected && p.mapping === 'standard') ?? null;
      if (!pad) {
        this.index = -1;
        this.previous = { jump: false, next: false, previous: false, echo: false, pause: false, hint: false };
        return { connected: false, left: false, right: false, jump: false, jumpPressed: false,
          nextReality: false, previousReality: false, echo: false, pause: false, hint: false };
      }
      // On pad replacement, suppress actions already held during connection.
      const changed = pad.index !== this.index;
      this.index = pad.index;
      const pressed = (n: number) => pad.buttons[n] === true;
      const stick = Number.isFinite(pad.axes[0]) ? pad.axes[0] : 0;
      const actions = {
        jump: pressed(0) || pressed(12),
        next: pressed(5),
        previous: pressed(4),
        echo: pressed(1) || pressed(2),
        pause: pressed(9),
        hint: pressed(3) || pressed(8)
      };
      const edge = (key: keyof typeof actions) => actions[key] && !this.previous[key] && !changed;
      const result: PadState = {
        connected: true,
        left: pressed(14) || stick < -this.deadzone,
        right: pressed(15) || stick > this.deadzone,
        jump: actions.jump,
        jumpPressed: edge('jump'),
        nextReality: edge('next'),
        previousReality: edge('previous'),
        echo: edge('echo'),
        pause: edge('pause'),
        hint: edge('hint')
      };
      this.previous = actions;
      return result;
    }
  }

  export const SAVE_FORMAT = 'shiftverse-save';
  export const SAVE_SCHEMA = 1;
  const SAVE_LIMIT = 65536;

  /** Create a portable, versioned JSON backup without an account or server. */
  export function encodeSave(save: Save): string {
    return JSON.stringify({ format: SAVE_FORMAT, schema: SAVE_SCHEMA, data: parseSave(JSON.stringify(save)) }, null, 2) + '\n';
  }

  /** Fail closed: malformed backups must not replace a player's working progress. */
  export function decodeSave(raw: string): Save {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > SAVE_LIMIT) {
      throw new Error('The backup is empty or exceeds the 64 KB limit.');
    }
    let root: unknown;
    try { root = JSON.parse(raw); } catch { throw new Error('This file is not valid JSON.'); }
    if (!root || typeof root !== 'object' || Array.isArray(root)) throw new Error('Invalid backup structure.');
    const wrapper = root as Record<string, unknown>;
    if (wrapper.format !== SAVE_FORMAT || wrapper.schema !== SAVE_SCHEMA) {
      throw new Error('Unsupported ShiftVerse save format or version.');
    }
    const d = wrapper.data;
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Missing save data.');
    const record = d as Record<string, unknown>;
    if (!Number.isInteger(record.unlocked) || (record.unlocked as number) < 0 ||
        (record.unlocked as number) >= rooms.length) throw new Error('Invalid unlocked room.');
    for (const key of ['muted', 'music', 'reduced', 'contrast']) {
      if (typeof record[key] !== 'boolean') throw new Error(`Invalid ${key} preference.`);
    }
    if (!record.records || typeof record.records !== 'object' || Array.isArray(record.records)) {
      throw new Error('Invalid room records.');
    }
    const roomRecords = record.records as Record<string, unknown>;
    for (const [key, value] of Object.entries(roomRecords)) {
      const level = Number(key);
      if (!Number.isInteger(level) || String(level) !== key || level < 0 || level >= rooms.length || !value || typeof value !== 'object') {
        throw new Error('Invalid recorded room.');
      }
      const r = value as Record<string, unknown>;
      if (typeof r.seconds !== 'number' || !Number.isFinite(r.seconds) || r.seconds <= 0 || r.seconds > 1e7 ||
          !Number.isSafeInteger(r.deaths) || (r.deaths as number) < 0 ||
          !Number.isSafeInteger(r.shifts) || (r.shifts as number) < 0) {
        throw new Error('Invalid personal-best record.');
      }
    }
    if (record.campaign !== undefined) {
      const c = record.campaign;
      if (!c || typeof c !== 'object' || Array.isArray(c)) throw new Error('Invalid campaign record.');
      const r = c as Record<string, unknown>;
      if (r.rooms !== rooms.length || typeof r.seconds !== 'number' || !Number.isFinite(r.seconds) ||
          r.seconds <= 0 || r.seconds > 1e7 || !Number.isSafeInteger(r.deaths) || (r.deaths as number) < 0 ||
          !Number.isSafeInteger(r.shifts) || (r.shifts as number) < 0) {
        throw new Error('Invalid campaign record.');
      }
    }
    return parseSave(JSON.stringify(record));
  }
}
