namespace SV {
  export type WorkshopObservationEvent='shift'|'collect'|'relay'|'jump'|'death'|'blocked'|
    'echo-set'|'echo-clear'|'echo-airborne'|'echo-blocked'|'next'|'win'|'restart'|'unknown';
  export type WorkshopObservationPoint={frame:number;x:number;y:number;reality:Reality;
    event?:WorkshopObservationEvent;vx?:number;vy?:number;collected:number;relays:number;deaths:number};
  export type WorkshopObservationInput={left:boolean;right:boolean;jump:boolean;
    shift:boolean;echo:boolean;select?:Reality};
  export type WorkshopObservationRecord={format:'shiftverse-workshop-observation';schema:1;
    room:string;points:WorkshopObservationPoint[];inputs:WorkshopObservationInput[];
    frames:number;sampling:number;finished:boolean;stopped:boolean;
    summary:WorkshopObservationSummary};
  export type WorkshopObservationSummary={room:string;frames:number;seconds:number;
    sampled:number;phaseTime:[number,number,number];phaseFractions:[number,number,number];
    traveled:number;idleFrames:number;idleRatio:number;blockedAttempts:number;
    jumps:number;switches:number;echoSet:number;echoCleared:number;
    fragments:number;relays:number;faults:number;won:boolean;
    eventCounts:Record<string,number>;warnings:string[];hotspots:WorkshopHeatSpot[]};
  export type WorkshopHeatSpot={phase:Reality;x:number;y:number;frames:number;share:number};
  export type WorkshopObservationDifference={room:string;aFrames:number;bFrames:number;
    elapsedDifference:number;faultDifference:number;shiftDifference:number;
    idleDifference:number;travelDifference:number;phaseShift:[number,number,number];
    hotspotOverlap:number;eventDifferences:{kind:string;delta:number}[];
    description:string};
  const WO_LIMIT=200000;
  const WO_BYTES=2*1024*1024;
  const WO_SAMPLE=8;
  const WO_HEAT_CELL=40;
  const woCopy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const woFinite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
  const woInt=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
  const woPhase=(v:unknown):v is Reality=>v===0||v===1||v===2;
  const woSafeText=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&
    !/[\u0000-\u001f\u007f]/.test(v);
  const woClamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
  const woIndex=(x:number,y:number)=>`${Math.floor(woClamp(x,0,W-1)/WO_HEAT_CELL)}/${Math.floor(woClamp(y,0,H-1)/WO_HEAT_CELL)}`;
  function woTextBytes(value:string):number {
    let size=0;for(const symbol of value){const cp=symbol.codePointAt(0)!;size+=cp<128?1:cp<2048?2:cp<65536?3:4;}
    return size;
  }
  function woInput(input:Input):WorkshopObservationInput {
    return {left:input.left===true,right:input.right===true,jump:input.jump===true,
      shift:input.shift===true,echo:input.echo===true,
      ...((input.reality===0||input.reality===1||input.reality===2)?{select:input.reality}:{})};
  }
  function woEvent(value:string):WorkshopObservationEvent|undefined {
    const events=['shift','collect','relay','jump','death','blocked','echo-set',
      'echo-clear','echo-airborne','echo-blocked','next','win','restart'];
    if(!value)return undefined;
    return events.includes(value)?value as WorkshopObservationEvent:'unknown';
  }
  /**
   * Takes sparse position samples with event-preserving frames. This is an
   * opt-in memory-only observer and never reports analytics to a server.
   */
  export class WorkshopObservation {
    private readonly roomName:string;
    private readonly sampleEvery:number;
    private pointsValue:WorkshopObservationPoint[]=[];
    private inputsValue:WorkshopObservationInput[]=[];
    private count=0;
    private idle=0;
    private distance=0;
    private phaseFrames:[number,number,number]=[0,0,0];
    private lastX=0;
    private lastY=0;
    private started=false;
    private finished=false;
    private stopped=false;
    private eventCountsValue:Record<string,number>={};
    private touches=0;
    private latest:WorkshopSandboxSummary|null=null;
    private heat=new Map<string,number>();
    private perSampleHeat=new Map<string,{phase:Reality;x:number;y:number;frames:number}>();
    constructor(room:string,options:{sampleEvery?:number}={}){
      if(!woSafeText(room,128))throw new Error('Observation requires a room title.');
      this.roomName=room;
      this.sampleEvery=options.sampleEvery??WO_SAMPLE;
      if(!woInt(this.sampleEvery,1,120))throw new Error('Observation sampling must be 1–120 frames.');
    }
    get frames():number{return this.count;}
    get active():boolean{return !this.stopped&&!this.finished;}
    get samples():number{return this.pointsValue.length;}
    get points():WorkshopObservationPoint[]{return this.pointsValue.map(p=>({...p}));}
    get inputs():WorkshopObservationInput[]{return this.inputsValue.map(i=>({...i}));}
    begin(state:WorkshopSandboxSummary):void {
      if(this.started)throw new Error('Observation has already started.');
      this.started=true;this.latest=woCopy(state);
      this.lastX=state.player.x;this.lastY=state.player.y;
      this.pointsValue.push({frame:0,x:state.player.x,y:state.player.y,reality:state.reality,
        collected:state.collected,relays:state.synchronized,deaths:state.deaths});
    }
    record(input:Input,state:WorkshopSandboxSummary):void {
      if(!this.started)throw new Error('Call begin before observing gameplay.');
      if(!this.active)return;
      if(this.count>=WO_LIMIT){this.stopped=true;return;}
      if(!woPhase(state.reality)||!woFinite(state.player.x)||!woFinite(state.player.y)||
        !woFinite(state.elapsed)||!woInt(state.frames,0,WO_LIMIT))throw new Error('Observed simulator state is invalid.');
      if(state.frames<this.count)throw new Error('Observed simulator went backward; begin a new recording.');
      // One record per simulation frame. Reject accidental duplicate HUD frames.
      if(state.frames!==this.count+1)throw new Error('Observations must advance one fixed step at a time.');
      this.count++;
      const dx=state.player.x-this.lastX,dy=state.player.y-this.lastY;
      const moved=Math.hypot(dx,dy);
      this.distance+=moved;
      if(moved<.2)this.idle++;
      this.lastX=state.player.x;this.lastY=state.player.y;
      this.phaseFrames[state.reality]++;
      const event=woEvent(state.event);
      if(event)this.eventCountsValue[event]=(this.eventCountsValue[event]??0)+1;
      const position=woIndex(state.player.x,state.player.y);
      const key=`${state.reality}/${position}`;
      this.heat.set(key,(this.heat.get(key)??0)+1);
      const coords=position.split('/').map(Number);
      const previous=this.perSampleHeat.get(key);
      if(previous)previous.frames++;
      else this.perSampleHeat.set(key,{phase:state.reality,x:coords[0]*WO_HEAT_CELL,
        y:coords[1]*WO_HEAT_CELL,frames:1});
      this.inputsValue.push(woInput(input));
      if(this.count%this.sampleEvery===0||event||state.stage==='won'){
        this.pointsValue.push({frame:this.count,x:state.player.x,y:state.player.y,
          reality:state.reality,...(event?{event}:{}),
          collected:state.collected,relays:state.synchronized,deaths:state.deaths});
        this.touches++;
      }
      this.latest=woCopy(state);
      if(state.stage==='won')this.finished=true;
    }
    stop():void {this.stopped=true;}
    summary():WorkshopObservationSummary {
      const count=this.count;
      const fractions:[number,number,number]=count?this.phaseFrames.map(n=>Math.round(n/count*10000)/10000) as [number,number,number]:[0,0,0];
      const spots=Array.from(this.perSampleHeat.values()).sort((a,b)=>b.frames-a.frames).slice(0,12).map(entry=>({
        ...entry,share:count?Math.round(entry.frames/count*10000)/10000:0
      }));
      const warnings:string[]=[];
      if(count>1200&&this.idle/count>.55)warnings.push('Most observed time was spent stationary; consider a clearer clue or objective cue.');
      if((this.eventCountsValue.blocked??0)>5)warnings.push('Repeated blocked shifts may indicate a confusing phase barrier.');
      if((this.eventCountsValue.death??0)>4)warnings.push('Frequent faults warrant manual hazard placement review.');
      if(count>0&&this.phaseFrames[2]===0&&this.latest?.gateStatus.length){
        warnings.push('Chrono was never used in this gated run. Check whether this is intended.');
      }
      if(this.finished)warnings.push('Observed a sandbox win; this is not an independently verified solution for every possible route.');
      return {room:this.roomName,frames:count,seconds:Math.round(count*STEP*1000)/1000,
        sampled:this.pointsValue.length,phaseTime:[...this.phaseFrames],phaseFractions:fractions,
        traveled:Math.round(this.distance*100)/100,idleFrames:this.idle,
        idleRatio:count?Math.round(this.idle/count*10000)/10000:0,
        blockedAttempts:this.eventCountsValue.blocked??0,
        jumps:this.eventCountsValue.jump??0,switches:this.eventCountsValue.shift??0,
        echoSet:this.eventCountsValue['echo-set']??0,echoCleared:this.eventCountsValue['echo-clear']??0,
        fragments:this.latest?.collected??0,relays:this.latest?.synchronized??0,
        faults:this.latest?.deaths??0,won:this.finished,
        eventCounts:{...this.eventCountsValue},warnings,hotspots:spots};
    }
    export():WorkshopObservationRecord {
      if(!this.started)throw new Error('Cannot export observation before recording begins.');
      const summary=this.summary();
      const record:WorkshopObservationRecord={format:'shiftverse-workshop-observation',schema:1,
        room:this.roomName,points:this.points,inputs:this.inputs,frames:this.count,
        sampling:this.sampleEvery,finished:this.finished,stopped:this.stopped,summary};
      if(woTextBytes(JSON.stringify(record))>WO_BYTES)throw new Error('Observation export exceeds the 2 MiB limit.');
      return record;
    }
  }
  export function validateWorkshopObservation(raw:unknown):WorkshopObservationRecord {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Observation must be an object.');
    const source=raw as WorkshopObservationRecord;
    if(source.format!=='shiftverse-workshop-observation'||source.schema!==1){
      throw new Error('Unsupported observation format.');
    }
    if(!woSafeText(source.room,128)||!woInt(source.frames,0,WO_LIMIT)||
      !woInt(source.sampling,1,120)||typeof source.finished!=='boolean'||typeof source.stopped!=='boolean'){
      throw new Error('Observation metadata is invalid.');
    }
    if(!Array.isArray(source.points)||!Array.isArray(source.inputs)||
      source.inputs.length!==source.frames||source.points.length>source.frames+1||!source.points.length){
      throw new Error('Observation frame arrays are inconsistent.');
    }
    let prior=-1;
    for(const p of source.points){
      if(!p||!woInt(p.frame,0,source.frames)||p.frame<=prior||!woPhase(p.reality)||
        !woFinite(p.x)||!woFinite(p.y)||p.x<-100||p.x>W+100||p.y<-100||p.y>H+100||
        !woInt(p.collected,0,240)||!woInt(p.relays,0,240)||!woInt(p.deaths,0,WO_LIMIT)){
        throw new Error('Observation contains invalid coordinate samples.');
      }
      if(p.event!==undefined&&woEvent(p.event)!==p.event)throw new Error('Observation event code is invalid.');
      prior=p.frame;
    }
    if(source.points[0].frame!==0)throw new Error('Observation must include the initial spawn sample.');
    for(const input of source.inputs){
      if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Observation input frame is invalid.');
      for(const key of ['left','right','jump','shift','echo'] as const){
        if(typeof input[key]!=='boolean')throw new Error('Observation input buttons must be boolean.');
      }
      if(input.select!==undefined&&!woPhase(input.select))throw new Error('Observation reality selection is invalid.');
    }
    if(!source.summary||source.summary.room!==source.room||
      source.summary.frames!==source.frames||source.summary.won!==source.finished||
      !woFinite(source.summary.seconds)||!woFinite(source.summary.traveled)){
      throw new Error('Observation summary does not match metadata.');
    }
    return woCopy(source);
  }
  export function encodeWorkshopObservation(observation:WorkshopObservationRecord):string {
    const record=validateWorkshopObservation(observation);
    const json=JSON.stringify(record,null,2)+'\n';
    if(woTextBytes(json)>WO_BYTES)throw new Error('Observation exceeds the 2 MiB export limit.');
    return json;
  }
  export function decodeWorkshopObservation(raw:string):WorkshopObservationRecord {
    if(typeof raw!=='string'||!raw.length||woTextBytes(raw)>WO_BYTES)throw new Error('Observation file exceeds the 2 MiB limit.');
    let value:unknown;
    try{value=JSON.parse(raw);}catch{throw new Error('Observation JSON is invalid.');}
    return validateWorkshopObservation(value);
  }
  export function workshopObservationText(summary:WorkshopObservationSummary):string {
    const lines=[`Room: ${summary.room}`,
      `Frames: ${summary.frames} (${summary.seconds.toFixed(2)}s simulation).`,
      `Reality share: Prime ${(summary.phaseFractions[0]*100).toFixed(1)}%, `+
        `Inverse ${(summary.phaseFractions[1]*100).toFixed(1)}%, Chrono ${(summary.phaseFractions[2]*100).toFixed(1)}%.`,
      `Movement: ${summary.traveled.toFixed(1)} px; idle ${(summary.idleRatio*100).toFixed(1)}%.`,
      `Jumps ${summary.jumps}; shifts ${summary.switches}; echoes ${summary.echoSet}; faults ${summary.faults}.`,
      `Fragments ${summary.fragments}; relays ${summary.relays}; sandbox win observed: ${summary.won}.`];
    if(summary.hotspots.length){
      lines.push('Most visited tiles:');
      for(const spot of summary.hotspots.slice(0,5))lines.push(`  ${['Prime','Inverse','Chrono'][spot.phase]} ${spot.x},${spot.y}: ${spot.frames} frames`);
    }
    lines.push(...summary.warnings.map(w=>'Review: '+w));
    lines.push('Private local diagnostics; no network telemetry.');
    return lines.join('\n');
  }
  export function compareWorkshopObservations(a:WorkshopObservationRecord,b:WorkshopObservationRecord):WorkshopObservationDifference {
    const first=validateWorkshopObservation(a),second=validateWorkshopObservation(b);
    if(first.room!==second.room)throw new Error('Playtests must use the same authored room.');
    const x=first.summary,y=second.summary;
    const hot=(r:WorkshopObservationSummary)=>new Set(r.hotspots.map(p=>`${p.phase}/${p.x}/${p.y}`));
    const ah=hot(x),bh=hot(y);
    const intersection=[...ah].filter(key=>bh.has(key)).length;
    const union=new Set([...ah,...bh]).size;
    const eventNames=new Set([...Object.keys(x.eventCounts),...Object.keys(y.eventCounts)]);
    const eventDifferences=[...eventNames].map(kind=>({kind,delta:(y.eventCounts[kind]??0)-(x.eventCounts[kind]??0)}))
      .filter(d=>d.delta!==0).sort((u,v)=>u.kind.localeCompare(v.kind));
    const phaseShift=x.phaseFractions.map((n,i)=>Math.round((y.phaseFractions[i]-n)*10000)/10000) as [number,number,number];
    const hotspotOverlap=union?Math.round(intersection/union*10000)/10000:1;
    return {room:first.room,aFrames:first.frames,bFrames:second.frames,
      elapsedDifference:Math.round((y.seconds-x.seconds)*1000)/1000,
      faultDifference:y.faults-x.faults,shiftDifference:y.switches-x.switches,
      idleDifference:Math.round((y.idleRatio-x.idleRatio)*10000)/10000,
      travelDifference:Math.round((y.traveled-x.traveled)*100)/100,
      phaseShift,hotspotOverlap,eventDifferences,
      description:`B minus A: ${(y.seconds-x.seconds).toFixed(2)}s, ${y.faults-x.faults} faults, `+
        `${y.switches-x.switches} shifts, ${(hotspotOverlap*100).toFixed(0)}% overlap among top sampled tiles.`};
  }
}
