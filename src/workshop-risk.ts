namespace SV {
  /** Frame-by-frame hazard proximity review. This tool replays observed inputs
   * against real room geometry instead of inferring collisions from sparse path
   * samples. Near misses are descriptive; they cannot prove a puzzle is safe. */
  export const WORKSHOP_RISK_FORMAT='shiftverse-workshop-risk-review';
  export type WorkshopRiskClass='critical'|'near'|'caution';
  export type WorkshopRiskKind='static-hazard'|'moving-laser'|'closed-gate'|'void'|'surface';
  export type WorkshopRiskInterval={kind:WorkshopRiskKind;object:number;reality:Reality;
    classification:WorkshopRiskClass;from:number;to:number;minDistance:number;
    player:{x:number;y:number};objectPosition:{x:number;y:number}};
  export type WorkshopRiskMoment={frame:number;kind:WorkshopRiskKind;object:number;
    class:WorkshopRiskClass;distance:number;reality:Reality;player:{x:number;y:number};
    region:string};
  export type WorkshopRiskPhaseStats={phase:Reality;frames:number;exposed:number;
    critical:number;near:number;caution:number;faults:number;shortestDistance:number|null};
  export type WorkshopRiskReport={format:typeof WORKSHOP_RISK_FORMAT;schema:1;room:string;
    fingerprint:string;frames:number;finished:boolean;verifiedAgainstObservation:boolean;
    stage:WorkshopSandboxStage;phaseStats:WorkshopRiskPhaseStats[];
    intervals:WorkshopRiskInterval[];moments:WorkshopRiskMoment[];
    eventCounts:Record<string,number>;mismatchFrames:number[];
    notes:string[];overall:'no-observed-exposure'|'exposure-observed'|'diverged'|'incomplete'};
  export type WorkshopRiskConfig={critical:number;near:number;caution:number;
    sampleStride:number;includeClosedGates:boolean;includePlatformGaps:boolean;
    mismatchTolerance:number;maxFrames:number};
  const riskDefault:WorkshopRiskConfig={critical:10,near:30,caution:68,sampleStride:20,
    includeClosedGates:true,includePlatformGaps:false,mismatchTolerance:3,maxFrames:72000};
  const riskInt=(n:unknown,a:number,b:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=a&&n<=b;
  const riskFinite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
  const riskClone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const riskOverlap=(a:Rect,b:Rect)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const riskAabbDistance=(a:Rect,b:Rect)=>{
    const dx=Math.max(b.x-a.x-a.w,a.x-b.x-b.w,0);
    const dy=Math.max(b.y-a.y-a.h,a.y-b.y-b.h,0);
    return Math.hypot(dx,dy);
  };
  const riskMachine=(m:Machine,t:number):Rect=>{
    const cycle=.5-.5*Math.cos(2*Math.PI*(t/m.period+m.phase));
    const d=m.distance*cycle;
    return {x:m.x+(m.axis==='x'?d:0),y:m.y+(m.axis==='y'?d:0),w:m.w,h:m.h};
  };
  const riskPhase=(mask:number|undefined,reality:Reality)=>((mask??7)&(1<<reality))!==0;
  const riskRegion=(x:number,y:number)=>`${x<320?'west':x>640?'east':'center'}-${y<180?'upper':y>360?'lower':'middle'}`;
  export function validateWorkshopRiskConfig(raw:Partial<WorkshopRiskConfig>={}):WorkshopRiskConfig {
    if(raw===null||typeof raw!=='object'||Array.isArray(raw))
      throw new Error('Hazard review configuration must be an object.');
    const c={...riskDefault,...raw};
    if(!riskFinite(c.critical)||!riskFinite(c.near)||!riskFinite(c.caution)||
      c.critical<0||c.critical>c.near||c.near>c.caution||c.caution>300||
      !riskInt(c.sampleStride,1,240)||!riskInt(c.maxFrames,1,72000)||
      !riskFinite(c.mismatchTolerance)||c.mismatchTolerance<0||c.mismatchTolerance>200||
      typeof c.includeClosedGates!=='boolean'||typeof c.includePlatformGaps!=='boolean')
      throw new Error('Invalid hazard distance thresholds or bounded work limits.');
    return c;
  }
  export function workshopRiskDistance(a:Rect,b:Rect):number {
    if(![a.x,a.y,a.w,a.h,b.x,b.y,b.w,b.h].every(Number.isFinite)||
      a.w<=0||a.h<=0||b.w<=0||b.h<=0)throw new Error('Invalid hazard bounds.');
    return riskAabbDistance(a,b);
  }
  export function workshopRiskObjects(room:Room,state:WorkshopSimulationState,
    configuration:WorkshopRiskConfig):Array<{kind:WorkshopRiskKind;index:number;body:Rect}> {
    const phase=state.reality as Reality;
    const out:Array<{kind:WorkshopRiskKind;index:number;body:Rect}>=[];
    room.hazards.forEach((h,index)=>{
      if(riskPhase(h.mask,phase))out.push({kind:'static-hazard',index,body:h});
    });
    room.machines.forEach((m,index)=>{
      if(m.kind==='laser')out.push({kind:'moving-laser',index,body:riskMachine(m,state.clock)});
    });
    if(configuration.includeClosedGates)room.gates?.forEach((g,index)=>{
      if(!state.gateOpen(g))out.push({kind:'closed-gate',index,body:g});
    });
    // Missing-floor risk is deliberately opt-in: absence of support is not
    // equivalent to imminent failure in inverse gravity or during jumps.
    if(configuration.includePlatformGaps&&phase!==1){
      const support=room.solids.filter(s=>riskPhase(s.mask,phase)&&s.y>=490);
      for(let x=24,i=0;x<W-24;x+=48,i++){
        const tile:Rect={x,y:500,w:48,h:40};
        if(!support.some(s=>riskOverlap(tile,s)))
          out.push({kind:'void',index:i,body:{x,y:502,w:48,h:38}});
      }
    }
    return out;
  }
  export function validateWorkshopRiskReport(raw:unknown):WorkshopRiskReport {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Risk report must be an object.');
    const r=raw as WorkshopRiskReport;
    if(r.format!==WORKSHOP_RISK_FORMAT||r.schema!==1||typeof r.room!=='string'||
      !r.room.trim()||r.room.length>128||!/^room-[0-9a-f]{8}$/.test(r.fingerprint)||
      !riskInt(r.frames,0,72000)||typeof r.finished!=='boolean'||
      typeof r.verifiedAgainstObservation!=='boolean'||
      !['ready','playing','won','disposed'].includes(r.stage)||
      !Array.isArray(r.phaseStats)||r.phaseStats.length!==3||
      !Array.isArray(r.intervals)||r.intervals.length>4000||
      !Array.isArray(r.moments)||r.moments.length>4000||
      !Array.isArray(r.mismatchFrames)||r.mismatchFrames.length>200||
      !Array.isArray(r.notes)||r.notes.some(x=>typeof x!=='string'||x.length>1000)||
      !['no-observed-exposure','exposure-observed','diverged','incomplete'].includes(r.overall))
      throw new Error('Invalid risk report format or size.');
    for(const s of r.phaseStats){
      if(![0,1,2].includes(s.phase)||!riskInt(s.frames,0,r.frames)||
        !riskInt(s.exposed,0,r.frames)||!riskInt(s.critical,0,r.frames)||
        !riskInt(s.near,0,r.frames)||!riskInt(s.caution,0,r.frames)||
        !riskInt(s.faults,0,r.frames)||
        (s.shortestDistance!==null&&(!riskFinite(s.shortestDistance)||s.shortestDistance<0)))
        throw new Error('Risk phase summary has invalid counters.');
    }
    if(r.phaseStats.reduce((sum,s)=>sum+s.frames,0)!==r.frames)
      throw new Error('Risk review phase totals do not match replay frames.');
    const kinds:WorkshopRiskKind[]=['static-hazard','moving-laser','closed-gate','void','surface'];
    const levels:WorkshopRiskClass[]=['critical','near','caution'];
    for(const item of r.intervals){
      if(!kinds.includes(item.kind)||!levels.includes(item.classification)||
        !riskInt(item.object,0,10000)||![0,1,2].includes(item.reality)||
        !riskInt(item.from,1,r.frames)||!riskInt(item.to,item.from,r.frames)||
        !riskFinite(item.minDistance)||item.minDistance<0||
        !riskFinite(item.player.x)||!riskFinite(item.player.y)||
        !riskFinite(item.objectPosition.x)||!riskFinite(item.objectPosition.y))
        throw new Error('Risk exposure interval is malformed.');
    }
    for(const m of r.moments){
      if(!riskInt(m.frame,1,r.frames)||!kinds.includes(m.kind)||
        !levels.includes(m.class)||!riskInt(m.object,0,10000)||
        !riskFinite(m.distance)||m.distance<0||![0,1,2].includes(m.reality)||
        !riskFinite(m.player.x)||!riskFinite(m.player.y)||
        typeof m.region!=='string'||m.region.length>40)
        throw new Error('Risk moment is malformed.');
    }
    if(r.mismatchFrames.some(n=>!riskInt(n,0,r.frames)))
      throw new Error('Risk observation mismatch frame is invalid.');
    return riskClone(r);
  }
  export function encodeWorkshopRiskReport(report:WorkshopRiskReport):string {
    const text=JSON.stringify(validateWorkshopRiskReport(report),null,2)+'\n';
    if(text.length>1024*1024)throw new Error('Risk export exceeds 1 MiB.');
    return text;
  }
  export function decodeWorkshopRiskReport(text:string):WorkshopRiskReport {
    if(typeof text!=='string'||!text.length||text.length>1024*1024)
      throw new Error('Risk report input exceeds 1 MiB.');
    let value:unknown;try{value=JSON.parse(text);}catch{throw new Error('Risk JSON is invalid.');}
    return validateWorkshopRiskReport(value);
  }
  export class WorkshopRiskScanner {
    private readonly room:Room;private readonly observed:WorkshopObservationRecord;
    private readonly config:WorkshopRiskConfig;private readonly sandbox:WorkshopSandbox;
    private readonly markerMap=new Map<number,WorkshopObservationPoint>();
    private cursor=0;private done=false;private mismatchFrames:number[]=[];
    private counts:WorkshopRiskPhaseStats[]=[0,1,2].map(n=>({phase:n as Reality,
      frames:0,exposed:0,critical:0,near:0,caution:0,faults:0,shortestDistance:null}));
    private events:Record<string,number>={};
    private open=new Map<string,WorkshopRiskInterval>();
    private closed:WorkshopRiskInterval[]=[];
    private peaks:WorkshopRiskMoment[]=[];
    private lastDeaths=0;
    constructor(room:Room,observation:WorkshopObservationRecord,
      options:WorkshopSandboxOptions,config:Partial<WorkshopRiskConfig>={}){
      this.room=copyWorkshopRoom(room);
      this.observed=validateWorkshopObservation(observation);
      this.config=validateWorkshopRiskConfig(config);
      if(this.observed.room!==room.name||this.observed.frames>this.config.maxFrames)
        throw new Error('Risk review observation does not match this room or frame budget.');
      this.sandbox=new WorkshopSandbox(this.room,{...options,
        maxFrames:Math.max(120,this.observed.frames)});
      this.sandbox.start();
      for(const point of this.observed.points)this.markerMap.set(point.frame,point);
    }
    get state(){return this.done?'complete':'running';}
    get frames(){return this.cursor;}
    private close(key:string){
      const interval=this.open.get(key);if(!interval)return;
      if(this.closed.length<4000)this.closed.push(interval);
      this.open.delete(key);
    }
    private observe(frame:number,kind:WorkshopRiskKind,index:number,
      body:Rect,player:Rect,phase:Reality,distance:number):void {
      const label:WorkshopRiskClass=distance<=this.config.critical?'critical':
        distance<=this.config.near?'near':'caution';
      const key=`${kind}/${index}/${phase}`;
      const existing=this.open.get(key);
      if(existing&&existing.classification!==label)this.close(key);
      const active=this.open.get(key);
      if(active){active.to=frame;active.minDistance=Math.min(active.minDistance,distance);}
      else this.open.set(key,{kind,object:index,reality:phase,classification:label,
        from:frame,to:frame,minDistance:distance,player:{x:player.x,y:player.y},
        objectPosition:{x:body.x,y:body.y}});
      if(frame%this.config.sampleStride===0&&this.peaks.length<4000){
        this.peaks.push({frame,kind,object:index,class:label,distance,reality:phase,
          player:{x:player.x,y:player.y},region:riskRegion(player.x,player.y)});
      }
    }
    advance(budget=240):WorkshopRiskReport {
      if(this.done)throw new Error('Hazard review has already completed.');
      if(!riskInt(budget,1,1200))throw new Error('Invalid hazard review batch size.');
      let remaining=budget;
      while(remaining>0&&this.cursor<this.observed.frames){
        const input=this.observed.inputs[this.cursor];
        const summary=this.sandbox.step({left:input.left,right:input.right,jump:input.jump,
          shift:input.shift,echo:input.echo,...(input.select===undefined?{}:{reality:input.select})});
        this.cursor++;remaining--;
        const g=this.sandbox.game!;
        const phase=g.reality as Reality,stat=this.counts[phase];stat.frames++;
        if(summary.deaths>this.lastDeaths){stat.faults+=summary.deaths-this.lastDeaths;}
        this.lastDeaths=summary.deaths;
        if(summary.event)this.events[summary.event]=(this.events[summary.event]??0)+1;
        const checkpoint=this.markerMap.get(this.cursor);
        if(checkpoint){
          const diff=Math.hypot(checkpoint.x-summary.player.x,checkpoint.y-summary.player.y);
          if(diff>this.config.mismatchTolerance||checkpoint.reality!==phase||
            checkpoint.collected!==summary.collected||checkpoint.relays!==summary.synchronized||
            checkpoint.deaths!==summary.deaths){
            if(this.mismatchFrames.length<200)this.mismatchFrames.push(this.cursor);
          }
        }
        const activeKeys=new Set<string>();let shortest=Infinity;let exposure:'critical'|'near'|'caution'|null=null;
        for(const object of workshopRiskObjects(this.room,g,this.config)){
          const distance=riskAabbDistance(g.p,object.body);
          if(distance>this.config.caution)continue;
          const key=`${object.kind}/${object.index}/${phase}`;activeKeys.add(key);
          if(distance<shortest){shortest=distance;exposure=distance<=this.config.critical?'critical':
            distance<=this.config.near?'near':'caution';}
          this.observe(this.cursor,object.kind,object.index,object.body,g.p,phase,distance);
        }
        for(const key of [...this.open.keys()])if(!activeKeys.has(key))this.close(key);
        if(exposure){stat.exposed++;stat[exposure]++;}
        if(shortest!==Infinity)stat.shortestDistance=Math.min(stat.shortestDistance??Infinity,shortest);
      }
      if(this.cursor>=this.observed.frames||this.sandbox.stage==='won'){
        this.done=true;for(const key of [...this.open.keys()])this.close(key);
      }
      return this.report();
    }
    report():WorkshopRiskReport {
      const intervals=[...this.closed,...this.open.values()].sort((a,b)=>a.from-b.from);
      const moments=[...this.peaks].sort((a,b)=>a.frame-b.frame).slice(0,4000);
      const finished=this.done&&this.cursor===this.observed.frames;
      const divergence=this.mismatchFrames.length>0;
      const exposure=this.counts.some(s=>s.exposed>0);
      const notes=['This review reflects one captured control sequence, not all possible room routes.',
        'Hazard proximity is an AABB estimate and is not evidence of a guaranteed collision.',
        'Moving lasers use the isolated simulation clock; Chrono freezes their motion.',
        'Closed gates are included as navigation friction, not lethal danger.'];
      if(this.config.includePlatformGaps)notes.push('Floor gaps are indicative only: jumping, platforms and inverse gravity change the hazard.');
      if(divergence)notes.push('Replayed state differs from observed checkpoints; review engine and geometry versions.');
      return {format:WORKSHOP_RISK_FORMAT,schema:1,room:this.room.name,
        fingerprint:workshopRoomFingerprint(this.room),frames:this.cursor,finished,
        verifiedAgainstObservation:finished&&!divergence,
        stage:this.sandbox.stage,phaseStats:riskClone(this.counts),intervals:riskClone(intervals),
        moments:riskClone(moments),eventCounts:riskClone(this.events),
        mismatchFrames:[...this.mismatchFrames],notes,
        overall:!finished?'incomplete':divergence?'diverged':exposure?'exposure-observed':'no-observed-exposure'};
    }
    dispose(){this.done=true;this.sandbox.dispose();}
  }
  export function workshopRiskReportText(r:WorkshopRiskReport):string {
    const lines=[`Hazard review · ${r.room}: ${r.overall}.`,
      `${r.frames} frames replayed; observed-state consistency ${r.verifiedAgainstObservation?'confirmed':'unconfirmed'}.`];
    for(const p of r.phaseStats)lines.push(`${['Prime','Inverse','Chrono'][p.phase]}: ${p.frames} frames, `+
      `${p.exposed} exposed, ${p.critical} critical, ${p.near} near, ${p.caution} caution; `+
      `faults ${p.faults}.`);
    for(const i of r.intervals.slice(0,10))lines.push(`  ${i.kind} #${i.object} · ${i.classification} · `+
      `frames ${i.from}–${i.to} · nearest ${i.minDistance.toFixed(1)}px.`);
    if(r.mismatchFrames.length)lines.push(`Replayed state mismatches near frames ${r.mismatchFrames.slice(0,8).join(', ')}.`);
    lines.push(...r.notes);return lines.join('\n');
  }
}
