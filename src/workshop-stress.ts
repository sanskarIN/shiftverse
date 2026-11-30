namespace SV {
  /** Bounded property-based playtest runner. It checks invariants in an isolated
   * WorkshopSandbox and exports a frame-accurate repro for every observed fault. */
  export const WORKSHOP_STRESS_FORMAT='shiftverse-workshop-stress';
  export type WorkshopStressCode='nonfinite-player'|'horizontal-bounds'|'vertical-bounds'|
    'reality-range'|'invalid-fragment-index'|'unknown-relay'|'invalid-echo'|
    'negative-counter'|'counter-regression'|'clock-regression'|'simulation-exception'|
    'state-inconsistency'|'input-integrity';
  export type WorkshopStressViolation={code:WorkshopStressCode;frame:number;
    message:string;player:{x:number|string;y:number|string;w:number|string;h:number|string};
    reality:Reality;stage:WorkshopSandboxStage};
  export type WorkshopStressInput={seed:number;frames:number;allowEcho:boolean;
    allowShift:boolean;allowJump:boolean;moveBias:number;idleBias:number};
  export type WorkshopStressWitness={room:string;seed:number;inputs:Input[];
    originalFrames:number;violation:WorkshopStressViolation;digest:string};
  export type WorkshopStressCase={seed:number;frames:number;status:'passed'|'failed';
    eventCounts:Record<string,number>;phaseFrames:[number,number,number];
    maxX:number;maxY:number;faults:number;fragments:number;relays:number;
    violation:WorkshopStressViolation|null;witness:WorkshopStressWitness|null;
    notes:string[]};
  export type WorkshopStressReport={room:string;cases:WorkshopStressCase[];seed:number;
    passing:number;failing:number;frames:number;violations:Record<string,number>;
    coverage:{phases:[boolean,boolean,boolean];events:string[]};
    notes:string[]};
  export type WorkshopStressPlan={seed:number;cases:number;framesPerCase:number;
    allowEcho?:boolean;allowShift?:boolean;allowJump?:boolean;
    moveBias?:number;idleBias?:number};
  const wsCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wsInt=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&
    Number.isSafeInteger(x)&&x>=a&&x<=b;
  const wsFinite=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
  const wsHash=(source:string)=>{let h=2166136261;
    for(let i=0;i<source.length;i++)h=Math.imul(h^source.charCodeAt(i),16777619)>>>0;
    return h.toString(16).padStart(8,'0');};
  const wsRand=(seed:number)=>{
    let state=(seed||0x6d2b79f5)>>>0;
    return ()=>{state+=0x6d2b79f5;let t=state;
      t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
      return ((t^(t>>>14))>>>0)/4294967296;};
  };
  function wsConfig(config:WorkshopStressInput):void{
    if(!config||!wsInt(config.seed,0,0xffffffff)||!wsInt(config.frames,1,7200)||
      typeof config.allowEcho!=='boolean'||typeof config.allowShift!=='boolean'||
      typeof config.allowJump!=='boolean'||!wsFinite(config.moveBias)||
      !wsFinite(config.idleBias)||config.moveBias<0||config.idleBias<0||
      config.moveBias>1||config.idleBias>1||config.moveBias+config.idleBias>1)
      throw new Error('Invalid stress scenario settings or input probabilities.');
  }
  /** The generator models held controls with small bursts and edge-triggered
   * shift/echo/jump input. Every replay receives the exact generated frames. */
  export function generateWorkshopStressInputs(config:WorkshopStressInput):Input[]{
    wsConfig(config);const rng=wsRand(config.seed),out:Input[]=[];
    let movement:'left'|'right'|'none'='none',until=0,lastShift=false,lastEcho=false;
    for(let frame=0;frame<config.frames;frame++){
      if(frame>=until){
        const roll=rng();movement=roll<config.idleBias?'none':
          roll<config.idleBias+config.moveBias?(rng()<.5?'left':'right'):'none';
        until=frame+1+Math.floor(rng()*50);
      }
      const jump=config.allowJump&&rng()<.015;
      const shift:boolean=config.allowShift&&!lastShift&&rng()<.012;
      const echo:boolean=config.allowEcho&&!lastEcho&&rng()<.01;
      const input:Input={};
      if(movement==='left')input.left=true;
      else if(movement==='right')input.right=true;
      if(jump)input.jump=true;
      if(shift){
        if(rng()<.45)input.reality=Math.floor(rng()*3) as Reality;
        else input.shift=true;
      }
      if(echo)input.echo=true;
      lastShift=shift;lastEcho=echo;out.push(input);
    }
    return out;
  }
  const wsScalar=(value:unknown):number|string=>
    typeof value==='number'&&Number.isFinite(value)?value:
    typeof value==='number'?String(value):'missing';
  const wsViolation=(code:WorkshopStressCode,frame:number,g:WorkshopSimulationState,
    stage:WorkshopSandboxStage,message:string):WorkshopStressViolation=>({
      code,frame,message,
      player:{x:wsScalar(g?.p?.x),y:wsScalar(g?.p?.y),
        w:wsScalar(g?.p?.w),h:wsScalar(g?.p?.h)},
      reality:g?.reality as Reality,stage
    });
  const wsValidReplay=(inputs:readonly Input[],max:number):Input[]=>{
    if(!Array.isArray(inputs)||!inputs.length||inputs.length>max)
      throw new Error('Stress witness must contain a bounded, nonempty input list.');
    return inputs.map(i=>{
      if(!i||typeof i!=='object'||Array.isArray(i))throw new Error('Invalid stress input object.');
      const c:Input={};
      for(const [key,v] of Object.entries(i)){
        if(key==='reality'){
          if(v!==0&&v!==1&&v!==2)throw new Error('Invalid stress reality input.');
          c.reality=v;
        }else if(['left','right','jump','shift','echo'].includes(key)){
          if(typeof v!=='boolean')throw new Error('Invalid stress control input.');
          (c as Record<string,unknown>)[key]=v;
        }else throw new Error(`Unexpected stress input '${key}'.`);
      }
      if(c.left&&c.right)throw new Error('Stress inputs cannot contain conflicting directions.');
      return c;
    });
  };
  /** Snapshot-only checks do not mutate simulation fields or interpret a
   * non-winning run as an impossible puzzle. */
  export function inspectWorkshopStressState(g:WorkshopSimulationState,
    room:Room,frame:number,stage:WorkshopSandboxStage,
    previous?:{deaths:number;shifts:number;elapsed:number;clock:number}):WorkshopStressViolation|null{
    if(!g||!g.p||![g.p.x,g.p.y,g.p.w,g.p.h,g.vx,g.vy].every(wsFinite))
      return wsViolation('nonfinite-player',frame,g,stage,'Nonfinite player position, size or velocity.');
    if(g.p.w<=0||g.p.h<=0||g.p.x<-.001||g.p.x+g.p.w>W+.001)
      return wsViolation('horizontal-bounds',frame,g,stage,'Player exceeded horizontal world bounds.');
    if(g.p.y< -80||g.p.y>H+80)
      return wsViolation('vertical-bounds',frame,g,stage,'Player exceeded reset bounds without recovery.');
    if(g.reality!==0&&g.reality!==1&&g.reality!==2)
      return wsViolation('reality-range',frame,g,stage,'Engine selected an undefined reality.');
    if(![g.deaths,g.shifts,g.roomDeaths,g.roomShifts].every(x=>wsInt(x,0,100000000)))
      return wsViolation('negative-counter',frame,g,stage,'Fault or shift counts are not bounded integers.');
    if(!wsFinite(g.elapsed)||!wsFinite(g.roomElapsed)||!wsFinite(g.clock)||
      g.elapsed<0||g.roomElapsed<0||g.clock<0)
      return wsViolation('state-inconsistency',frame,g,stage,'Elapsed or machine clock is invalid.');
    if(previous&&(g.deaths<previous.deaths||g.shifts<previous.shifts||g.elapsed+1e-8<previous.elapsed))
      return wsViolation('counter-regression',frame,g,stage,'Cumulative counters decreased during simulation.');
    if(previous&&g.clock+1e-8<previous.clock&&g.roomElapsed>0&&
      g.event!=='death'&&g.event!=='restart')
      return wsViolation('clock-regression',frame,g,stage,'Machine time moved backward without a room restart.');
    for(const index of g.collected){
      if(!wsInt(index,0,room.shards.length-1))
        return wsViolation('invalid-fragment-index',frame,g,stage,'Collected set contains unknown fragment.');
    }
    const ids=new Set((room.relays??[]).map(x=>x.id));
    for(const id of g.relays){if(!ids.has(id))
      return wsViolation('unknown-relay',frame,g,stage,`Activated relay '${id}' is not in room data.`);}
    if(g.echo){const body=g.echo.body;
      if(!body||![body.x,body.y,body.w,body.h].every(wsFinite)||
        body.w<=0||body.h<=0||!([0,1,2].includes(g.echo.reality)))
        return wsViolation('invalid-echo',frame,g,stage,'Stored phase echo has invalid geometry or reality.');
    }
    return null;
  }
  const wsChecksum=(w:WorkshopStressWitness)=>wsHash(JSON.stringify({room:w.room,seed:w.seed,
    inputs:w.inputs,originalFrames:w.originalFrames,violation:w.violation}));
  export function runWorkshopStressCase(room:Room,inputs:readonly Input[],
    options:WorkshopSandboxOptions,seed=0):WorkshopStressCase{
    if(!wsInt(seed,0,0xffffffff))throw new Error('Stress case seed is invalid.');
    const clean=wsValidReplay(inputs,Math.min(7200,options.maxFrames??7200));
    const sandbox=new WorkshopSandbox(room,{createGame:options.createGame,
      campaignSize:options.campaignSize,maxFrames:Math.max(120,clean.length)});
    let violation:WorkshopStressViolation|null=null;
    const eventCounts:Record<string,number>={},phaseFrames:[number,number,number]=[0,0,0];
    let maxX=sandbox.game?.p.x??0,maxY=sandbox.game?.p.y??0,consumed=0;
    try{
      sandbox.start();
      for(let i=0;i<clean.length;i++){
        const g=sandbox.game!;
        const old={deaths:g.deaths,shifts:g.shifts,elapsed:g.elapsed,clock:g.clock};
        try{sandbox.step(clean[i]);}catch(error){
          violation=wsViolation('simulation-exception',i+1,g,sandbox.stage,
            `Engine threw during replay: ${String(error).slice(0,200)}`);break;
        }
        consumed=sandbox.frames;const after=sandbox.game!;
        violation=inspectWorkshopStressState(after,room,consumed,sandbox.stage,old);
        if(violation)break;
        phaseFrames[after.reality]++;
        if(after.event)eventCounts[after.event]=(eventCounts[after.event]??0)+1;
        maxX=Math.max(maxX,after.p.x);maxY=Math.max(maxY,after.p.y);
        if(sandbox.stage==='won')break;
      }
      const summary=sandbox.summary();
      const witness=violation?{room:room.name,seed,inputs:clean.slice(0,violation.frame),
        originalFrames:clean.length,violation,digest:''}:null;
      if(witness)witness.digest=wsChecksum(witness);
      return {seed,frames:consumed,status:violation?'failed':'passed',eventCounts,
        phaseFrames,maxX,maxY,faults:summary.deaths,fragments:summary.collected,
        relays:summary.synchronized,violation,witness,
        notes:[violation?'An actual engine invariant violation was observed in a detached run.':
          'No tested invariant failed; this does not prove the room is bug-free or solvable.',
          'The original campaign and browser saves were not modified.']};
    }finally{sandbox.dispose();}
  }
  export function verifyWorkshopStressWitness(room:Room,witness:WorkshopStressWitness,
    options:WorkshopSandboxOptions):{verified:boolean;current:WorkshopStressViolation|null;notes:string[]}{
    if(!witness||witness.room!==room.name||!wsInt(witness.seed,0,0xffffffff)||
      !wsInt(witness.originalFrames,1,7200)||!witness.violation||
      witness.digest!==wsChecksum(witness))throw new Error('Stress witness metadata or checksum is invalid.');
    const rerun=runWorkshopStressCase(room,witness.inputs,options,witness.seed);
    const same=rerun.violation?.code===witness.violation.code&&
      rerun.violation?.frame===witness.violation.frame;
    return {verified:same,current:rerun.violation,notes:[same?
      'Invariant failure reproduced under the supplied engine.':
      'Witness did not reproduce; engine behavior or room may have changed.',
      'Witness checksums detect accidental modifications, not cryptographic tampering.']};
  }
  /** Delta debugging removes chunks while preserving the exact violation code.
   * Every candidate is tested on a fresh independent sandbox. */
  export function minimizeWorkshopStressWitness(room:Room,witness:WorkshopStressWitness,
    options:WorkshopSandboxOptions,budget=75):{witness:WorkshopStressWitness;
    attempts:number;removed:number;verified:boolean}{
    if(!wsInt(budget,1,250))throw new Error('Minimizer budget must be 1–250 reruns.');
    const initial=verifyWorkshopStressWitness(room,witness,options);
    if(!initial.verified)throw new Error('Cannot minimize a nonreproducing witness.');
    let candidate=wsCopy(witness.inputs),attempts=0,partitions=2;
    while(candidate.length>1&&attempts<budget){
      const piece=Math.ceil(candidate.length/partitions);
      let improved=false;
      for(let start=0;start<candidate.length&&attempts<budget;start+=piece){
        const next=[...candidate.slice(0,start),...candidate.slice(start+piece)];
        if(!next.length)continue;
        attempts++;
        const result=runWorkshopStressCase(room,next,options,witness.seed);
        if(result.violation?.code===witness.violation.code){
          candidate=next;improved=true;partitions=Math.max(2,partitions-1);break;
        }
      }
      if(!improved){if(partitions>=candidate.length)break;partitions=Math.min(candidate.length,partitions*2);}
    }
    const final=runWorkshopStressCase(room,candidate,options,witness.seed);
    if(!final.witness)throw new Error('Reduced witness lost its failure.');
    const verification=verifyWorkshopStressWitness(room,final.witness,options);
    return {witness:final.witness,attempts,removed:witness.inputs.length-candidate.length,
      verified:verification.verified};
  }
  export class WorkshopStressSuite {
    private readonly authored:Room;
    private readonly options:WorkshopSandboxOptions;
    private readonly config:WorkshopStressPlan;
    private results:WorkshopStressCase[]=[];
    constructor(room:Room,options:WorkshopSandboxOptions,config:WorkshopStressPlan){
      if(!config||!wsInt(config.seed,0,0xffffffff)||!wsInt(config.cases,1,100)||
        !wsInt(config.framesPerCase,1,7200))throw new Error('Invalid stress suite case or frame quota.');
      const probabilities={moveBias:config.moveBias??.8,idleBias:config.idleBias??.1};
      wsConfig({seed:config.seed,frames:config.framesPerCase,
        allowEcho:config.allowEcho!==false,allowJump:config.allowJump!==false,
        allowShift:config.allowShift!==false,...probabilities});
      this.authored=wsCopy(room);this.options=options;this.config={...config,...probabilities};
    }
    get complete(){return this.results.length===this.config.cases;}
    get attempted(){return this.results.length;}
    /** Caller controls workload: no more than 5 cases per synchronous step. */
    advance(count=1):WorkshopStressReport{
      if(!wsInt(count,1,5))throw new Error('Stress advance may process only 1–5 cases.');
      for(let n=0;n<count&&!this.complete;n++){
        const index=this.results.length,seed=(this.config.seed+Math.imul(index,0x9e3779b9))>>>0;
        const generated=generateWorkshopStressInputs({seed,frames:this.config.framesPerCase,
          allowEcho:this.config.allowEcho!==false,allowShift:this.config.allowShift!==false,
          allowJump:this.config.allowJump!==false,moveBias:this.config.moveBias!,idleBias:this.config.idleBias!});
        this.results.push(runWorkshopStressCase(this.authored,generated,this.options,seed));
      }
      return this.report();
    }
    report():WorkshopStressReport{
      const passing=this.results.filter(c=>c.status==='passed').length;
      const failing=this.results.length-passing,violations:Record<string,number>={};
      const phases:[boolean,boolean,boolean]=[false,false,false],events=new Set<string>();
      for(const result of this.results){
        if(result.violation)violations[result.violation.code]=(violations[result.violation.code]??0)+1;
        result.phaseFrames.forEach((n,i)=>{if(n>0)phases[i]=true;});
        Object.keys(result.eventCounts).forEach(e=>events.add(e));
      }
      return {room:this.authored.name,cases:wsCopy(this.results),seed:this.config.seed,
        passing,failing,frames:this.results.reduce((sum,x)=>sum+x.frames,0),violations,
        coverage:{phases,events:[...events].sort()},
        notes:[`${this.results.length}/${this.config.cases} bounded cases executed.`,
          'Only observed invariant violations can be reported as failures.',
          'Uncovered realities or mechanics do not imply that a puzzle is impossible.']};
    }
  }
  export function encodeWorkshopStressWitness(witness:WorkshopStressWitness):string{
    if(!witness||witness.digest!==wsChecksum(witness))throw new Error('Stress witness checksum is invalid.');
    const raw=JSON.stringify({format:WORKSHOP_STRESS_FORMAT,schema:1,witness},null,2)+'\n';
    if(raw.length>1024*1024)throw new Error('Stress witness exceeds 1 MiB.');
    return raw;
  }
  export function decodeWorkshopStressWitness(raw:string):WorkshopStressWitness{
    if(typeof raw!=='string'||raw.length<4||raw.length>1024*1024)throw new Error('Stress witness is empty or too large.');
    let data:unknown;try{data=JSON.parse(raw);}catch{throw new Error('Stress witness JSON is invalid.');}
    const doc=data as {format:string;schema:number;witness:WorkshopStressWitness};
    if(!doc||doc.format!==WORKSHOP_STRESS_FORMAT||doc.schema!==1||!doc.witness||
      doc.witness.digest!==wsChecksum(doc.witness))throw new Error('Unsupported or inconsistent stress witness.');
    wsValidReplay(doc.witness.inputs,7200);
    if(!doc.witness.violation||!wsInt(doc.witness.violation.frame,1,7200)||
      !wsInt(doc.witness.seed,0,0xffffffff))throw new Error('Stress witness contains invalid failure metadata.');
    return wsCopy(doc.witness);
  }
  export function workshopStressText(report:WorkshopStressReport):string{
    return [`Room: ${report.room}`,`${report.cases.length} test cases · ${report.passing} passed · ${report.failing} failed`,
      `${report.frames} deterministic simulation frames`,
      `Observed realities: ${report.coverage.phases.map((b,i)=>b?['Prime','Inverse','Chrono'][i]:'—').join(', ')}`,
      `Events: ${report.coverage.events.join(', ')||'none'}`,
      ...Object.entries(report.violations).map(([id,count])=>`${id}: ${count} occurrence(s)`),
      ...report.notes].join('\n');
  }
}
