namespace SV {
  /** Portable, deterministic input recordings for testing and player bug reports. */
  export const REPLAY_FORMAT = 'shiftverse-replay';
  export const REPLAY_SCHEMA = 1;
  export const REPLAY_MAX_FRAMES = 120 * 60 * 40;
  export const REPLAY_MAX_BYTES = 1024 * 1024;
  export const REPLAY_CHECKPOINT_EVERY = 120;

  export type ReplayRun = [inputBits: number, frames: number];
  export type ReplayCheckpoint = { frame: number; hash: string };
  export type ReplayTape = {
    format: typeof REPLAY_FORMAT;
    schema: typeof REPLAY_SCHEMA;
    startLevel: number;
    initialHash: string;
    frameCount: number;
    inputHash:string;
    runs: ReplayRun[];
    checkpoints: ReplayCheckpoint[];
    finalHash: string;
    outcome: 'playing' | 'won';
  };
  export type ReplayState = {
    level: number;
    reality: number;
    p: {x:number;y:number;w:number;h:number};
    vx: number; vy: number; clock: number; elapsed: number;
    roomElapsed: number;
    deaths: number; roomDeaths: number; shifts: number; roomShifts: number;
    cooldown: number; grounded: boolean; coyote: number; buffer: number;
    carrier: number; status: 'playing' | 'won';
    collected: Set<number>; relays: Set<string>;
    echo: {body:{x:number;y:number;w:number;h:number};reality:number}|null;
    results: Array<{level:number;seconds:number;deaths:number;shifts:number}>;
    lastInput: Input;
    step(input: Input, dt?: number): void;
  };

  /** Stable canonical representation independent of Set insertion order. */
  export function replayStateVector(game: ReplayState): string {
    const number = (value:number) => {
      if (!Number.isFinite(value)) throw new Error('Replay state contains a non-finite number.');
      return Math.round(value * 1e6) / 1e6;
    };
    const box = (r:{x:number;y:number;w:number;h:number}) => [number(r.x),number(r.y),number(r.w),number(r.h)];
    const results = game.results.map(r=>[r.level,number(r.seconds),r.deaths,r.shifts]);
    const input = replayInputBits(game.lastInput);
    return JSON.stringify([
      game.level,game.reality,box(game.p),number(game.vx),number(game.vy),
      number(game.clock),number(game.elapsed),number(game.roomElapsed),
      game.deaths,game.roomDeaths,game.shifts,game.roomShifts,
      number(game.cooldown),game.grounded,number(game.coyote),number(game.buffer),
      game.carrier,game.status,
      [...game.collected].sort((a,b)=>a-b),[...game.relays].sort(),
      game.echo?[box(game.echo.body),game.echo.reality]:null,results,input
    ]);
  }

  /** FNV-1a over UTF-16 code units; stable across browsers and Node. */
  export function replayHashString(value: string): string {
    let hash=2166136261;
    for(let i=0;i<value.length;i++){
      const code=value.charCodeAt(i);
      hash=Math.imul(hash ^ (code&255),16777619)>>>0;
      hash=Math.imul(hash ^ (code>>>8),16777619)>>>0;
    }
    return hash.toString(16).padStart(8,'0');
  }
  export function replayHash(game: ReplayState): string {
    return replayHashString(replayStateVector(game));
  }

  /** Encodes button edges and explicit direct reality selection in 8 bits. */
  export function replayInputBits(input:Input):number {
    if(input.reality!==undefined&&(!Number.isInteger(input.reality)||input.reality<0||input.reality>2)){
      throw new Error('Replay reality must be Prime, Inverse or Chrono.');
    }
    return Number(input.left===true)
      | Number(input.right===true)<<1
      | Number(input.jump===true)<<2
      | Number(input.shift===true)<<3
      | Number(input.echo===true)<<4
      | Number(input.reality!==undefined)<<5
      | ((input.reality??0)<<6);
  }
  export function replayInput(bits:number):Input {
    if(!Number.isInteger(bits)||bits<0||bits>255||(bits&224)===224||(bits&32)===0&&(bits&192)!==0){
      throw new Error('Invalid replay input encoding.');
    }
    const reality=(bits>>6)&3;
    if((bits&32)!==0&&reality>2)throw new Error('Invalid replay reality.');
    const input:Input={
      left:!!(bits&1),right:!!(bits&2),jump:!!(bits&4),
      shift:!!(bits&8),echo:!!(bits&16)
    };
    if(bits&32)input.reality=reality as Reality;
    return input;
  }

  function replayPlainObject(value:unknown):value is Record<string,unknown> {
    return !!value && typeof value==='object' && !Array.isArray(value);
  }
  function replayInt(value:unknown,min:number,max:number):value is number {
    return typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
  }
  function replayHex(value:unknown):value is string {
    return typeof value==='string'&&/^[0-9a-f]{8}$/.test(value);
  }

  /** Validate size, order, run lengths, and canonical encoding before simulation. */
  export function parseReplay(raw:string, roomCount:number):ReplayTape {
    if(typeof raw!=='string'||raw.length===0||raw.length>REPLAY_MAX_BYTES){
      throw new Error('Replay is empty or too large.');
    }
    if(!replayInt(roomCount,1,100))throw new Error('Invalid campaign size.');
    let parsed:unknown;
    try{parsed=JSON.parse(raw);}catch{throw new Error('Replay is not valid JSON.');}
    if(!replayPlainObject(parsed)||parsed.format!==REPLAY_FORMAT||parsed.schema!==REPLAY_SCHEMA){
      throw new Error('Unsupported replay format or version.');
    }
    if(!replayInt(parsed.startLevel,0,roomCount-1))throw new Error('Invalid start room.');
    if(!replayHex(parsed.initialHash))throw new Error('Invalid initial replay checksum.');
    if(!replayInt(parsed.frameCount,1,REPLAY_MAX_FRAMES))throw new Error('Invalid replay duration.');
    if(!Array.isArray(parsed.runs)||parsed.runs.length===0||parsed.runs.length>parsed.frameCount){
      throw new Error('Invalid input runs.');
    }
    let total=0,previous=-1;
    const runs:ReplayRun[]=[];
    for(const run of parsed.runs){
      if(!Array.isArray(run)||run.length!==2||!replayInt(run[0],0,255)||!replayInt(run[1],1,REPLAY_MAX_FRAMES)){
        throw new Error('Invalid replay run.');
      }
      replayInput(run[0]);
      if(run[0]===previous)throw new Error('Non-canonical adjacent input runs.');
      total+=run[1];
      if(total>parsed.frameCount)throw new Error('Replay run length exceeds the duration.');
      runs.push([run[0],run[1]]);
      previous=run[0];
    }
    if(total!==parsed.frameCount)throw new Error('Replay run length does not match duration.');
    if(!replayHex(parsed.inputHash)||parsed.inputHash!==replayHashString(JSON.stringify(runs))){
      throw new Error('Replay input checksum does not match the encoded controls.');
    }
    if(!Array.isArray(parsed.checkpoints)||parsed.checkpoints.length!==Math.floor(total/REPLAY_CHECKPOINT_EVERY)){
      throw new Error('Incorrect number of replay checkpoints.');
    }
    const checkpoints:ReplayCheckpoint[]=[];
    for(let i=0;i<parsed.checkpoints.length;i++){
      const checkpoint=parsed.checkpoints[i];
      if(!replayPlainObject(checkpoint)||checkpoint.frame!==(i+1)*REPLAY_CHECKPOINT_EVERY||!replayHex(checkpoint.hash)){
        throw new Error('Malformed or unordered replay checkpoint.');
      }
      checkpoints.push({frame:checkpoint.frame,hash:checkpoint.hash});
    }
    if(!replayHex(parsed.finalHash))throw new Error('Invalid final replay checksum.');
    if(parsed.outcome!=='playing'&&parsed.outcome!=='won')throw new Error('Invalid replay outcome.');
    return {
      format:REPLAY_FORMAT,schema:REPLAY_SCHEMA,startLevel:parsed.startLevel,
      initialHash:parsed.initialHash,frameCount:parsed.frameCount,inputHash:parsed.inputHash,runs,checkpoints,finalHash:parsed.finalHash,outcome:parsed.outcome
    };
  }

  export class ReplayRecorder {
    private runs:ReplayRun[]=[];
    private checkpoints:ReplayCheckpoint[]=[];
    private count=0;
    private finished=false;
    private finalHash='';
    private initialHash='';
    private outcome:'playing'|'won'='playing';
    readonly startLevel:number;

    constructor(game:ReplayState){
      if(!replayInt(game.level,0,99))throw new Error('Invalid recording start room.');
      this.startLevel=game.level;
      this.finalHash=replayHash(game);
      this.initialHash=this.finalHash;
    }
    get frameCount(){return this.count;}
    get isFinished(){return this.finished;}

    /** Advance exactly one simulation step while capturing the effective input. */
    tick(game:ReplayState,input:Input={}):void {
      if(this.finished)throw new Error('Replay is already finalized.');
      if(this.count>=REPLAY_MAX_FRAMES)throw new Error('Replay duration limit reached.');
      const bits=replayInputBits(input);
      if(this.runs.length&&this.runs[this.runs.length-1][0]===bits)this.runs[this.runs.length-1][1]++;
      else this.runs.push([bits,1]);
      game.step(replayInput(bits),STEP);
      this.count++;
      this.finalHash=replayHash(game);
      this.outcome=game.status;
      if(this.count%REPLAY_CHECKPOINT_EVERY===0){
        this.checkpoints.push({frame:this.count,hash:this.finalHash});
      }
    }

    /** Finalizing makes the recording immutable, preventing stale checksums. */
    finish(roomCount:number):ReplayTape {
      if(!this.count)throw new Error('Cannot save an empty replay.');
      const raw:ReplayTape={
        format:REPLAY_FORMAT,schema:REPLAY_SCHEMA,startLevel:this.startLevel,
        initialHash:this.initialHash,frameCount:this.count,
        inputHash:replayHashString(JSON.stringify(this.runs)),
        runs:this.runs.map(run=>[run[0],run[1]]),
        checkpoints:this.checkpoints.map(c=>({...c})),
        finalHash:this.finalHash,outcome:this.outcome
      };
      const serialized=JSON.stringify(raw);
      const verified=parseReplay(serialized,roomCount);
      this.finished=true;
      return verified;
    }
  }

  export type ReplayVerification = {
    verified:boolean;
    frames:number;
    finalHash:string;
    level:number;
    reality:number;
    deaths:number;
    shifts:number;
    outcome:'playing'|'won';
  };
  export class ReplayMismatch extends Error {
    constructor(readonly frame:number,readonly expected:string,readonly actual:string){
      super(`Replay diverged on frame ${frame}: expected ${expected}, got ${actual}.`);
      this.name='ReplayMismatch';
    }
  }

  /** A compact, side-effect-free-by-default cursor: only the provided game mutates. */
  export class ReplayPlayer {
    private frame=0;
    private run=0;
    private runOffset=0;
    private checkpoint=0;
    constructor(readonly tape:ReplayTape,readonly game:ReplayState){
      if(game.level!==tape.startLevel)throw new Error('Replay must begin in its recorded room.');
      const actual=replayHash(game);
      if(actual!==tape.initialHash)throw new ReplayMismatch(0,tape.initialHash,actual);
    }
    get position(){return this.frame;}
    get complete(){return this.frame===this.tape.frameCount;}
    /** Inspect the next recorded controls without advancing the simulation. */
    peekInput():Input|null {
      if(this.complete)return null;
      const segment=this.tape.runs[this.run];
      if(!segment)throw new Error('Replay ended before its advertised duration.');
      return replayInput(segment[0]);
    }
    next():boolean {
      if(this.complete)return false;
      const segment=this.tape.runs[this.run];
      if(!segment)throw new Error('Replay ended before its advertised duration.');
      const input=replayInput(segment[0]);
      this.game.step(input,STEP);
      this.frame++;
      this.runOffset++;
      if(this.runOffset===segment[1]){this.run++;this.runOffset=0;}
      if(this.checkpoint<this.tape.checkpoints.length&&this.frame===this.tape.checkpoints[this.checkpoint].frame){
        const expected=this.tape.checkpoints[this.checkpoint].hash, actual=replayHash(this.game);
        if(actual!==expected)throw new ReplayMismatch(this.frame,expected,actual);
        this.checkpoint++;
      }
      if(this.complete){
        const actual=replayHash(this.game);
        if(actual!==this.tape.finalHash)throw new ReplayMismatch(this.frame,this.tape.finalHash,actual);
        if(this.game.status!==this.tape.outcome){
          throw new Error(`Replay outcome differs: ${this.game.status} instead of ${this.tape.outcome}.`);
        }
      }
      return true;
    }
    advance(count:number):number {
      if(!replayInt(count,0,REPLAY_MAX_FRAMES))throw new Error('Invalid replay step count.');
      let advanced=0;
      while(advanced<count&&this.next())advanced++;
      return advanced;
    }
    verify():ReplayVerification {
      while(this.next()){}
      return {
        verified:true,frames:this.frame,finalHash:replayHash(this.game),
        level:this.game.level,reality:this.game.reality,
        deaths:this.game.deaths,shifts:this.game.shifts,outcome:this.game.status
      };
    }
  }

  /** Parse with full validation before constructing a fresh simulation. */
  export function verifyReplay(raw:string,roomCount:number,createGame:(level:number)=>ReplayState):ReplayVerification {
    const tape=parseReplay(raw,roomCount);
    return new ReplayPlayer(tape,createGame(tape.startLevel)).verify();
  }
}
