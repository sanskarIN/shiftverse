namespace SV {
  /** Physics-backed, bounded candidate search. It can prove a found route by replaying
   * the actual engine, but cannot prove that a level has no solution. */
  export type WorkshopRouteMacro={kind:'move'|'jump'|'shift'|'echo'|'wait';
    frames?:number;direction?:'left'|'right';reality?:Reality};
  export type WorkshopRouteWitness={status:'won'|'partial';room:string;frames:number;
    macros:WorkshopRouteMacro[];final:WorkshopSandboxSummary;
    score:number;checksum:string;events:{frame:number;event:string;position:Rect;phase:Reality}[]};
  export type WorkshopRouteSearchReport={state:'ready'|'running'|'solved'|'exhausted'|'stopped';
    room:string;seed:number;attempted:number;duplicatePlans:number;candidateLimit:number;
    best:WorkshopRouteWitness|null;witness:WorkshopRouteWitness|null;
    coverage:{phases:[number,number,number];maxFragments:number;maxRelays:number;furthestX:number};
    warning:string};
  export type WorkshopRouteFinderOptions=WorkshopSandboxOptions & {seed?:number;
    maxCandidates?:number;beamWidth?:number;maxMacros?:number;maxFrames?:number;
    starterPlans?:WorkshopRouteMacro[][]};
  const wfCopy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const wfInt=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
  const wfHash=(text:string)=>{let n=2166136261;for(let i=0;i<text.length;i++)n=Math.imul(n^text.charCodeAt(i),16777619)>>>0;
    return n.toString(16).padStart(8,'0');};
  const wfMacro=(raw:WorkshopRouteMacro):WorkshopRouteMacro=>{
    if(!raw||!['move','jump','shift','echo','wait'].includes(raw.kind))throw new Error('Unknown route search action.');
    if(raw.kind==='move'||raw.kind==='jump'){
      const direction=raw.direction??'right';
      if(direction!=='left'&&direction!=='right')throw new Error('Route movement direction is invalid.');
      const frames=raw.frames??(raw.kind==='move'?90:10);
      if(!wfInt(frames,1,600))throw new Error('Route movement exceeds frame budget.');
      return {kind:raw.kind,frames,direction};
    }
    if(raw.kind==='wait'){
      const frames=raw.frames??30;
      if(!wfInt(frames,1,600))throw new Error('Wait macro frames are invalid.');
      return {kind:'wait',frames};
    }
    if(raw.kind==='shift'){
      if(raw.reality!==undefined&&raw.reality!==0&&raw.reality!==1&&raw.reality!==2)
        throw new Error('Route shift reality is invalid.');
      return {kind:'shift',...(raw.reality===undefined?{}:{reality:raw.reality})};
    }
    return {kind:'echo'};
  };
  export function validateWorkshopRouteMacros(plan:readonly WorkshopRouteMacro[],maxMacros=24):WorkshopRouteMacro[] {
    if(!Array.isArray(plan)||plan.length<1||!wfInt(maxMacros,1,50)||plan.length>maxMacros)
      throw new Error('Route plan must have 1–50 bounded actions.');
    return plan.map(m=>wfMacro(m));
  }
  export function workshopRouteMacroInputs(plan:readonly WorkshopRouteMacro[],limit=7200):Input[] {
    if(!wfInt(limit,1,120*60*20))throw new Error('Route input budget is invalid.');
    const actions=validateWorkshopRouteMacros(plan,50),inputs:Input[]=[];
    const emit=(value:Input)=>{if(inputs.length>=limit)throw new Error('Route plan exceeds simulation frame budget.');
      inputs.push({...value});};
    for(const macro of actions){
      if(macro.kind==='move'||macro.kind==='jump'){
        const direction=macro.direction==='left'?'left':'right';
        for(let i=0;i<macro.frames!;i++)emit({[direction]:true,...(macro.kind==='jump'&&i===0?{jump:true}:{})});
      }else if(macro.kind==='shift'){
        emit(macro.reality===undefined?{shift:true}:{reality:macro.reality});
      }else if(macro.kind==='echo'){
        emit({echo:true});
      }else if(macro.kind==='wait')for(let i=0;i<macro.frames!;i++)emit({});
      // Every edge-triggered event is separated by at least one neutral frame.
      if(macro.kind==='shift'||macro.kind==='echo'||macro.kind==='jump')emit({});
    }
    return inputs;
  }
  /** Evaluate a route on a disposable real Game; official rooms and save are never changed. */
  export function evaluateWorkshopRoute(room:Room,plan:readonly WorkshopRouteMacro[],
    options:WorkshopSandboxOptions & {maxFrames?:number}):WorkshopRouteWitness {
    const inputs=workshopRouteMacroInputs(plan,options.maxFrames??7200),sandbox=new WorkshopSandbox(room,{
      createGame:options.createGame,campaignSize:options.campaignSize,
      maxFrames:Math.max(120,options.maxFrames??7200)
    });
    const events:WorkshopRouteWitness['events']=[];
    try{
      sandbox.start();
      for(const input of inputs){
        const state=sandbox.step(input);
        if(state.event&&['shift','collect','relay','death','echo-set','blocked','win'].includes(state.event)&&events.length<512)
          events.push({frame:sandbox.frames,event:state.event,position:{...state.player},phase:state.reality});
        if(state.stage==='won')break;
      }
      const final=sandbox.summary();
      const weighted=final.collected*1000+final.synchronized*1200+
        (final.stage==='won'?100000:0)+Math.max(0,final.player.x)*.2+
        Math.min(final.player.y,500)*.001-final.deaths*300-
        final.shifts*2-final.frames*.03;
      const clean=validateWorkshopRouteMacros(plan,50);
      return {room:room.name,status:final.stage==='won'?'won':'partial',frames:sandbox.frames,
        macros:clean,final:wfCopy(final),score:weighted,events,
        checksum:wfHash(JSON.stringify({room:room.name,plan:clean,frames:sandbox.frames,
          p:final.player,collected:final.collected,relays:final.synchronized,won:final.stage==='won'}))};
    }finally{sandbox.dispose();}
  }
  const wfRng=(seed:number)=>{
    let state=seed>>>0;
    return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  };
  const wfRandomMacro=(next:()=>number,room:Room):WorkshopRouteMacro=>{
    const value=next();
    if(value<.38)return {kind:'move',direction:next()<.20?'left':'right',frames:30+Math.floor(next()*260)};
    if(value<.55)return {kind:'jump',direction:next()<.15?'left':'right',frames:4+Math.floor(next()*35)};
    if(value<.80)return {kind:'shift',reality:Math.floor(next()*3) as Reality};
    if(value<.92)return {kind:'wait',frames:20+Math.floor(next()*130)};
    return room.plates?.length?{kind:'echo'}:{kind:'move',direction:'right',frames:60};
  };
  export class WorkshopRouteFinder {
    private stateValue:WorkshopRouteSearchReport['state']='ready';
    private readonly room:Room;
    private readonly engine:WorkshopSandboxOptions;
    private readonly random:()=>number;
    private readonly seedValue:number;
    private readonly limit:number;
    private readonly width:number;
    private readonly maxMacros:number;
    private readonly maxFrames:number;
    private candidates:WorkshopRouteMacro[][]=[];
    private seen=new Set<string>();
    private beam:WorkshopRouteWitness[]=[];
    private bestValue:WorkshopRouteWitness|null=null;
    private witnessValue:WorkshopRouteWitness|null=null;
    private attempts=0;
    private duplicates=0;
    private phases:[number,number,number]=[0,0,0];
    private maximumFragments=0;
    private maximumRelays=0;
    private furthestX=0;
    constructor(room:Room,options:WorkshopRouteFinderOptions){
      if(!room||!Array.isArray(room.shards)||!Array.isArray(room.machines)||
        !validateWorkshop({format:WORKSHOP_FORMAT,schema:1,name:'Route search',
          description:'Local bounded search',created:0,updated:0,
          rooms:[{id:'room-1',title:'Search room',updated:0,room}]}).ok)
        throw new Error('Route search requires valid authored room geometry.');
      this.limit=options.maxCandidates??250;
      this.width=options.beamWidth??12;
      this.maxMacros=options.maxMacros??12;
      this.maxFrames=options.maxFrames??1440;
      this.seedValue=options.seed??1701;
      if(!wfInt(this.limit,1,20000)||!wfInt(this.width,1,80)||
        !wfInt(this.maxMacros,1,50)||!wfInt(this.maxFrames,120,14400)||
        !wfInt(this.seedValue,0,2**32-1))throw new Error('Route search budgets or seed are invalid.');
      this.room=wfCopy(room);this.engine={createGame:options.createGame,campaignSize:options.campaignSize,
        maxFrames:this.maxFrames};
      this.random=wfRng(this.seedValue);
      this.candidates=[...options.starterPlans??[[{kind:'move',frames:250,direction:'right'}],
        [{kind:'shift',reality:1},{kind:'move',frames:240,direction:'right'}],
        [{kind:'shift',reality:2},{kind:'move',frames:240,direction:'right'}]]].map(plan=>
        validateWorkshopRouteMacros(plan,this.maxMacros));
      for(const plan of this.candidates)workshopRouteMacroInputs(plan,this.maxFrames);
    }
    get state(){return this.stateValue;}
    get result(){return this.report();}
    start(){if(this.stateValue!=='ready')throw new Error('Route search has already started.');this.stateValue='running';}
    stop(){if(this.stateValue==='running'||this.stateValue==='ready')this.stateValue='stopped';}
    private key(plan:WorkshopRouteMacro[]){return JSON.stringify(plan);}
    private propose():WorkshopRouteMacro[]{
      if(this.candidates.length)return this.candidates.shift()!;
      if(!this.beam.length){
        const count=1+Math.floor(this.random()*Math.min(this.maxMacros,5));
        return Array.from({length:count},()=>wfRandomMacro(this.random,this.room));
      }
      const parent=this.beam[Math.floor(this.random()*this.beam.length)].macros.map(m=>({...m}));
      const mode=this.random();
      if(mode<.20&&parent.length>1)parent.splice(Math.floor(this.random()*parent.length),1);
      else if(mode<.43&&parent.length<this.maxMacros)
        parent.splice(Math.floor(this.random()*(parent.length+1)),0,wfRandomMacro(this.random,this.room));
      else if(mode<.70)parent[Math.floor(this.random()*parent.length)]=wfRandomMacro(this.random,this.room);
      else{
        const index=Math.floor(this.random()*parent.length),macro=parent[index];
        if(macro.kind==='move'||macro.kind==='jump'||macro.kind==='wait'){
          macro.frames=Math.min(600,Math.max(1,(macro.frames??90)+Math.floor((this.random()-.5)*150)));
        }else parent[index]=wfRandomMacro(this.random,this.room);
      }
      // Keep generated candidates within the precise simulation budget. Original
      // user-provided starters are validated rather than silently modified.
      while(parent.length>1){
        try{workshopRouteMacroInputs(parent,this.maxFrames);break;}
        catch{parent.pop();}
      }
      if(parent.length===1){
        try{workshopRouteMacroInputs(parent,this.maxFrames);}
        catch{if(parent[0].frames!==undefined)parent[0].frames=Math.min(parent[0].frames,Math.max(1,this.maxFrames-1));}
      }
      return parent;
    }
    /** One cooperative batch. Call in small chunks to avoid blocking the browser. */
    advance(evaluations=4):WorkshopRouteSearchReport{
      if(this.stateValue==='ready')throw new Error('Start route search before advancing.');
      if(this.stateValue!=='running')return this.report();
      if(!wfInt(evaluations,1,100))throw new Error('Search batch must contain 1–100 candidates.');
      let done=0,guard=0;
      while(done<evaluations&&this.attempts<this.limit&&guard++<evaluations*100){
        const plan=this.propose(),key=this.key(plan);
        if(this.seen.has(key)){this.duplicates++;continue;}
        this.seen.add(key);done++;this.attempts++;
        const result=evaluateWorkshopRoute(this.room,plan,this.engine);
        this.maximumFragments=Math.max(this.maximumFragments,result.final.collected);
        this.maximumRelays=Math.max(this.maximumRelays,result.final.synchronized);
        this.furthestX=Math.max(this.furthestX,result.final.player.x);
        this.phases[result.final.reality]++;
        for(const event of result.events)if(event.event==='shift')this.phases[event.phase]++;
        if(!this.bestValue||result.score>this.bestValue.score)this.bestValue=result;
        if(result.status==='won'){
          this.witnessValue=result;this.stateValue='solved';break;
        }
        this.beam.push(result);this.beam.sort((a,b)=>b.score-a.score||a.frames-b.frames||
          JSON.stringify(a.macros).localeCompare(JSON.stringify(b.macros)));
        if(this.beam.length>this.width)this.beam.length=this.width;
      }
      if(this.attempts>=this.limit&&this.stateValue==='running')this.stateValue='exhausted';
      if(guard>=evaluations*100&&this.stateValue==='running')this.stateValue='exhausted';
      return this.report();
    }
    report():WorkshopRouteSearchReport{
      const state=this.stateValue;
      return {state,room:this.room.name,seed:this.seedValue,attempted:this.attempts,
        duplicatePlans:this.duplicates,candidateLimit:this.limit,
        best:this.bestValue?wfCopy(this.bestValue):null,
        witness:this.witnessValue?wfCopy(this.witnessValue):null,
        coverage:{phases:[...this.phases],maxFragments:this.maximumFragments,
          maxRelays:this.maximumRelays,furthestX:this.furthestX},
        warning:state==='solved'?'A witnessed win was observed in the sandbox. Replay it to verify reproducibility.':
          'No witnessed win so far. This bounded, heuristic search CANNOT prove the room is unsolvable.'};
    }
  }
  export function verifyWorkshopRoute(room:Room,witness:WorkshopRouteWitness,
    options:WorkshopSandboxOptions & {maxFrames?:number}){
    const result=evaluateWorkshopRoute(room,witness.macros,options);
    const matched=result.checksum===witness.checksum&&result.status===witness.status&&
      result.frames===witness.frames;
    return {matched,won:matched&&result.status==='won',replayed:result,
      summary:matched?'Exact route replay agrees with its fingerprint.':
        'Route replay differed. Check room geometry and engine version before sharing.'};
  }
  export function workshopRouteToScript(witness:WorkshopRouteWitness):WorkshopScript {
    if(!witness||witness.macros.length<1||witness.macros.length>50)
      throw new Error('Cannot convert an invalid search witness.');
    const actions:WorkshopScriptAction[]=[];
    for(const macro of validateWorkshopRouteMacros(witness.macros,50)){
      if(macro.kind==='move')actions.push({kind:'move',direction:macro.direction!,frames:macro.frames!});
      else if(macro.kind==='jump')actions.push({kind:'jump',direction:macro.direction!,frames:macro.frames!});
      else if(macro.kind==='shift')actions.push({kind:'shift',...macro.reality===undefined?{}:{reality:macro.reality}});
      else if(macro.kind==='echo')actions.push({kind:'echo'});
      else actions.push({kind:'wait',frames:macro.frames!});
      // The macro engine inserts a neutral latch-release frame after one-shot actions.
      if(['jump','shift','echo'].includes(macro.kind))actions.push({kind:'wait',frames:1});
    }
    actions.push({kind:'assert',predicate:{kind:'completed'},
      message:'Route should reach the actual exit; only a sandbox win counts.'});
    const script:WorkshopScript={format:'shiftverse-workshop-script',schema:1,
      name:`Route witness ${witness.checksum}`,
      description:'Deterministic macro candidate exported for manual physics verification.',
      roomName:witness.room,actions};
    return validateWorkshopScript(script);
  }
  export function workshopRouteText(report:WorkshopRouteSearchReport):string {
    const lines=[`${report.room}: ${report.state}, ${report.attempted}/${report.candidateLimit} evaluated, `+
      `${report.duplicatePlans} duplicate proposals skipped.`,report.warning];
    if(report.best){const best=report.best;
      lines.push(`Best candidate: ${best.final.collected} fragments, ${best.final.synchronized} relays, `+
        `${best.final.deaths} faults, ${best.frames} frames, phase ${best.final.reality}.`);
      lines.push(...best.macros.map((m,i)=>`${i+1}. ${m.kind} ${m.direction??''} ${m.reality??''} ${m.frames??''}`.trim()));
    }
    if(report.witness)lines.push('Witnessed room completion. Verify deterministic replay before publishing this route.');
    return lines.join('\n');
  }
}
