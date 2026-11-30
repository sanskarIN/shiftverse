namespace SV {
  /** Invariants are checked against the real simulation object without modifying it. */
  export type QAState = ReplayState & {
    room: Room;
    complete: boolean;
    gateOpen(gate: Gate): boolean;
  };
  export type QASeverity='error'|'warning';
  export type QAConstraint =
    'finite'|'player-size'|'horizontal-bound'|'vertical-bound'|'reality'|'level'
    |'counter'|'clock'|'physics-speed'|'cooldown'|'coyote'|'jump-buffer'
    |'collected'|'relay'|'carrier'|'echo'|'result'|'gate'|'completion';
  export type QAIssue = {code:QAConstraint;severity:QASeverity;path:string;message:string};
  export type QAFrameReport={ok:boolean;issues:QAIssue[];room:number;reality:number;frame?:number};
  export type QAOptions={width?:number;height?:number;roomCount?:number;strictPhysics?:boolean};
  const qaFinite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
  const qaNatural=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
  const qaClose=(a:number,b:number)=>Math.abs(a-b)<0.0001;
  const qaBound=(value:number,min:number,max:number)=>value>=min-0.0001&&value<=max+0.0001;
  const qaRect=(r:unknown):r is Rect=>{
    if(!r||typeof r!=='object')return false;
    const rect=r as Partial<Rect>;
    return qaFinite(rect.x)&&qaFinite(rect.y)&&qaFinite(rect.w)&&qaFinite(rect.h)
      &&rect.w>0&&rect.h>0;
  };

  /** Detect silent corruption before it accumulates into an impossible puzzle. */
  export function auditGameFrame(state:QAState, options:QAOptions={}):QAFrameReport {
    const width=options.width??W, height=options.height??H, roomCount=options.roomCount??rooms.length;
    if(![width,height,roomCount].every(v=>Number.isSafeInteger(v)&&v>0)){
      throw new Error('QA dimensions and room count must be positive integers.');
    }
    const issues:QAIssue[]=[];
    const add=(code:QAConstraint,path:string,message:string,severity:QASeverity='error')=>
      issues.push({code,path,message,severity});
    if(!Number.isSafeInteger(state.level)||state.level<0||state.level>=roomCount){
      add('level','level','Room index is not inside the campaign.');
    }
    if(state.reality!==0&&state.reality!==1&&state.reality!==2){
      add('reality','reality','Unknown reality index.');
    }
    if(!qaRect(state.p)){
      add('finite','p','Player rectangle must be finite with positive dimensions.');
    }else{
      if(!qaClose(state.p.w,26)||!qaClose(state.p.h,34)){
        add('player-size','p','Player size changed after room initialization.');
      }
      if(!qaBound(state.p.x,0,width-state.p.w)){
        add('horizontal-bound','p.x','Player has escaped horizontal playfield bounds.');
      }
      // The engine kills and resets a player crossing the vertical bounds.
      // A one-tick tolerance is retained for moving-platform interaction.
      if(!qaBound(state.p.y,-45,height+30)){
        add('vertical-bound','p.y','Player has escaped safe vertical simulation bounds.');
      }
    }
    for(const key of ['vx','vy','clock','elapsed','roomElapsed','cooldown','coyote','buffer'] as const){
      if(!qaFinite(state[key]))add('finite',key,`${key} is not finite.`);
    }
    for(const key of ['deaths','roomDeaths','shifts','roomShifts'] as const){
      if(!qaNatural(state[key]))add('counter',key,`${key} must be a nonnegative integer.`);
    }
    if(qaFinite(state.clock)&&qaFinite(state.elapsed)&&
      (state.clock < -0.0001||state.clock > state.elapsed+.0001)){
      add('clock','clock','Machinery time cannot exceed total simulated time.');
    }
    if(qaFinite(state.roomElapsed)&&qaFinite(state.elapsed)&&
      (state.roomElapsed < -.0001||state.roomElapsed > state.elapsed+.0001)){
      add('clock','roomElapsed','Room time cannot exceed cumulative time.');
    }
    if(qaNatural(state.roomDeaths)&&qaNatural(state.deaths)&&state.roomDeaths>state.deaths){
      add('counter','roomDeaths','Room faults cannot exceed all recorded faults.');
    }
    if(qaNatural(state.roomShifts)&&qaNatural(state.shifts)&&state.roomShifts>state.shifts){
      add('counter','roomShifts','Room shifts cannot exceed all recorded shifts.');
    }
    if(options.strictPhysics!==false){
      if(qaFinite(state.vx)&&Math.abs(state.vx)>300+.0001){
        add('physics-speed','vx','Horizontal velocity exceeds the movement cap.');
      }
      if(qaFinite(state.vy)&&Math.abs(state.vy)>650+.0001){
        add('physics-speed','vy','Vertical velocity exceeds the fall-speed cap.');
      }
      if(qaFinite(state.cooldown)&&!qaBound(state.cooldown,0,.18)){
        add('cooldown','cooldown','Reality cooldown escaped its permitted range.');
      }
      if(qaFinite(state.coyote)&&!qaBound(state.coyote,0,.10)){
        add('coyote','coyote','Coyote-time allowance escaped its permitted range.');
      }
      if(qaFinite(state.buffer)&&!qaBound(state.buffer,0,.12)){
        add('jump-buffer','buffer','Jump buffer escaped its permitted range.');
      }
    }
    if(!(state.collected instanceof Set)){
      add('collected','collected','Collected fragment state must be a Set.');
    }else{
      const size=state.room?.shards?.length??0;
      for(const index of state.collected){
        if(!qaNatural(index)||index>=size){
          add('collected','collected',`Unknown collected fragment index: ${String(index)}.`);
        }
      }
    }
    if(!(state.relays instanceof Set)){
      add('relay','relays','Activated relay state must be a Set.');
    }else{
      const ids=new Set((state.room?.relays??[]).map(relay=>relay.id));
      for(const relay of state.relays){
        if(!ids.has(relay))add('relay','relays',`Unknown active relay ID: ${String(relay)}.`);
      }
    }
    if(!Number.isInteger(state.carrier)||state.carrier< -1||
       state.carrier>=(state.room?.machines?.length??0)){
      add('carrier','carrier','Carried platform index is not valid.');
    }else if(state.carrier>=0&&state.room.machines[state.carrier].kind!=='platform'){
      add('carrier','carrier','Player cannot ride a laser machine.');
    }
    if(state.echo!==null){
      if(!state.echo||!qaRect(state.echo.body)||
        ![0,1,2].includes(state.echo.reality)){
        add('echo','echo','Phase echo geometry or reality is corrupted.');
      }
      if(!(state.room?.plates?.length)){
        add('echo','echo','An echo cannot persist in a room without plates.');
      }
    }
    if(!Array.isArray(state.results)){
      add('result','results','Campaign results must be an array.');
    }else{
      for(let index=0;index<state.results.length;index++){
        const entry=state.results[index];
        if(!entry||!qaNatural(entry.level)||entry.level>=roomCount||
          !qaFinite(entry.seconds)||entry.seconds<=0||
          !qaNatural(entry.deaths)||!qaNatural(entry.shifts)){
          add('result',`results[${index}]`,'Result contains invalid metrics or room index.');
          continue;
        }
        if(index>0&&entry.level!==state.results[index-1].level+1){
          add('result',`results[${index}]`,'Completed rooms must form a contiguous run.');
        }
      }
    }
    const room=state.room;
    if(room?.gates&&state.relays instanceof Set){
      for(let index=0;index<room.gates.length;index++){
        const gate=room.gates[index];
        if(typeof state.gateOpen!=='function'){
          add('gate','gateOpen','Gate dependency check is unavailable.');
          break;
        }
        let actual:boolean;
        try{actual=state.gateOpen(gate);}catch{
          add('gate',`gates[${index}]`,'Gate state check threw an exception.');
          continue;
        }
        const matching=(room.plates??[]).some(p=>p.id===gate.relay&&
          !!state.echo&&state.echo.reality===p.reality&&
          state.echo.body.x<p.x+p.w&&state.echo.body.x+state.echo.body.w>p.x&&
          state.echo.body.y<p.y+p.h&&state.echo.body.y+state.echo.body.h>p.y);
        const expected=state.relays.has(gate.relay)||matching;
        if(actual!==expected){
          add('gate',`gates[${index}]`,'Gate open status does not match its relay or anchored echo.');
        }
      }
    }
    if(state.complete&&room&&state.collected instanceof Set&&state.relays instanceof Set&&
       (state.collected.size!==room.shards.length||state.relays.size!==(room.relays?.length??0))){
      add('completion','complete','Room is marked complete without all required objects.');
    }
    issues.sort((a,b)=>a.code.localeCompare(b.code)||a.path.localeCompare(b.path));
    return {ok:issues.every(i=>i.severity!=='error'),issues,room:state.level,reality:state.reality};
  }

  export function assertGameFrame(state:QAState, options:QAOptions={}):void {
    const report=auditGameFrame(state,options);
    if(report.ok)return;
    const issue=report.issues.find(i=>i.severity==='error')!;
    throw new Error(`QA ${issue.code} in room ${state.level+1} at ${issue.path}: ${issue.message}`);
  }

  /** Reproducible, local input streams make intermittent bugs actionable. */
  export class QARandom {
    private seed:number;
    constructor(seed:number){
      if(!Number.isSafeInteger(seed))throw new Error('QA seed must be a safe integer.');
      this.seed=seed>>>0;
    }
    next():number {
      this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
      return this.seed/4294967296;
    }
    choose(count:number):number {
      if(!Number.isSafeInteger(count)||count<1||count>65536)throw new Error('Invalid QA choice size.');
      return Math.floor(this.next()*count);
    }
  }

  export type QAStrategy='traversal'|'phase'|'hazards'|'echo'|'stochastic';
  export type QAInputOptions={strategy:QAStrategy;frame:number;random:QARandom};
  export function generateQAInput(options:QAInputOptions):Input {
    const {strategy,frame,random}=options;
    if(!Number.isSafeInteger(frame)||frame<0)throw new Error('Invalid QA frame.');
    const chance=(p:number)=>random.next()<p;
    if(strategy==='traversal'){
      const right=frame%550<370;
      return {left:!right,right,jump:frame%68===0,shift:frame%233===0};
    }
    if(strategy==='phase'){
      const selected=frame%103===0?random.choose(3) as Reality:undefined;
      return {left:frame%210>=140,right:frame%210<140,jump:frame%51===0,
        reality:selected,shift:frame%357===0};
    }
    if(strategy==='hazards'){
      return {right:chance(.60),left:chance(.13),jump:chance(.16),
        shift:chance(.04),reality:chance(.014)?random.choose(3) as Reality:undefined};
    }
    if(strategy==='echo'){
      return {right:frame%280<180,left:frame%280>=180,jump:frame%111===0,
        echo:frame%89===0,shift:frame%155===0};
    }
    return {left:chance(.34),right:chance(.36),jump:chance(.12),shift:chance(.08),
      echo:chance(.09),reality:chance(.035)?random.choose(3) as Reality:undefined};
  }

  export type QAFailure = {
    frame:number;
    issue:QAIssue;
    inputSequence:Input[];
    seed:number;
    strategy:QAStrategy;
  };
  export type QASequenceResult = {
    seed:number;
    strategy:QAStrategy;
    room:number;
    checkedFrames:number;
    finalHash:string;
    deaths:number;
    shifts:number;
    failure?:QAFailure;
  };
  export type QASequenceOptions = {
    room:number;
    seed:number;
    frames:number;
    strategy:QAStrategy;
    createGame:(level:number)=>QAState;
    roomCount:number;
    inspect?:(game:QAState)=>QAIssue[];
  };

  /** Inspect the state after each tick, stopping on the first invalid transition. */
  export function runQASequence(options:QASequenceOptions):QASequenceResult {
    const {room,seed,frames,strategy,createGame,roomCount}=options;
    if(!Number.isSafeInteger(frames)||frames<1||frames>24000){
      throw new Error('QA test length must be within 1–24000 frames.');
    }
    if(!Number.isSafeInteger(room)||room<0||room>=roomCount||
       !Number.isSafeInteger(roomCount)||roomCount<1||roomCount>100){
      throw new Error('Invalid QA room or campaign size.');
    }
    const random=new QARandom(seed),game=createGame(room);
    const inputSequence:Input[]=[];
    let checkedFrames=0;
    for(let frame=0;frame<frames;frame++){
      const input=generateQAInput({strategy,frame,random});
      inputSequence.push(input);
      let issues:QAIssue[]=[];
      try{
        game.step(input,STEP);
        issues=options.inspect?.(game)??auditGameFrame(game,{roomCount}).issues;
      }catch(error){
        issues=[{code:'finite',severity:'error',path:'step',
          message:error instanceof Error?error.message:'Simulation step threw an error.'}];
      }
      checkedFrames++;
      const failure=issues.find(issue=>issue.severity==='error');
      if(failure){
        return {seed,strategy,room,checkedFrames,
          finalHash:'unverified',deaths:game.deaths,shifts:game.shifts,
          failure:{frame:checkedFrames,issue:failure,inputSequence,seed,strategy}};
      }
      if(game.status==='won')break;
    }
    return {seed,strategy,room,checkedFrames,finalHash:replayHash(game),
      deaths:game.deaths,shifts:game.shifts};
  }

  export type QAMinimization={inputs:Input[];suppressedFrames:number;trials:number;stillFails:boolean};
  /**
   * Minimize noise without changing event timing. Inputs are replaced by neutral
   * frames rather than removed: jump buffers and cooldowns keep their cadence.
   */
  export function minimizeQAInputs(
    original:readonly Input[],
    fails:(candidate:readonly Input[])=>boolean,
    maxTrials=150
  ):QAMinimization {
    if(!Array.isArray(original)||original.length<1||original.length>24000||
      !Number.isSafeInteger(maxTrials)||maxTrials<1||maxTrials>1000){
      throw new Error('Invalid QA minimization input or trial budget.');
    }
    const input=original.map(value=>replayInput(replayInputBits(value)));
    let trials=0;
    if(!fails(input))return {inputs:input,suppressedFrames:0,trials:1,stillFails:false};
    trials++;
    let chunk=Math.max(1,2**Math.floor(Math.log2(input.length/2)));
    for(;chunk>=1&&trials<maxTrials;chunk=Math.floor(chunk/2)){
      for(let start=0;start<input.length&&trials<maxTrials;start+=chunk){
        const end=Math.min(input.length,start+chunk);
        if(input.slice(start,end).every(item=>replayInputBits(item)===0))continue;
        const previous=input.slice(start,end);
        for(let j=start;j<end;j++)input[j]={};
        trials++;
        let preserved=false;
        try{preserved=fails(input);}catch{preserved=false;}
        if(!preserved)for(let j=start;j<end;j++)input[j]=previous[j-start];
      }
      if(chunk===1)break;
    }
    return {inputs:input,
      suppressedFrames:input.reduce((count,item,i)=>count+Number(replayInputBits(item)===0&&
        replayInputBits(original[i])!==0),0),trials,stillFails:true};
  }
}
