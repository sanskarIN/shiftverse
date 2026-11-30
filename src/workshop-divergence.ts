namespace SV {
  /** Deterministic A/B execution for authored rooms. It compares two copies
   * of the same engine with identical input, but does not certify gameplay
   * quality or imply that two intentionally different rooms should match. */
  export const WORKSHOP_DIVERGENCE_FORMAT='shiftverse-workshop-divergence';
  export type WorkshopDivergenceField='position'|'reality'|'objectives'|'faults'|
    'shifts'|'gates'|'stage'|'time'|'event';
  export type WorkshopDivergenceOptions={tolerance:number;maxFrames:number;
    checkpointEvery:number;stopOnFirst:boolean};
  export type WorkshopDivergenceDifference={frame:number;field:WorkshopDivergenceField;
    before:string;after:string;severity:'expected'|'review';description:string};
  export type WorkshopDivergenceCheckpoint={frame:number;left:string;right:string;
    same:boolean;leftX:number;rightX:number;leftReality:Reality;rightReality:Reality};
  export type WorkshopDivergenceReport={format:typeof WORKSHOP_DIVERGENCE_FORMAT;
    schema:1;roomBefore:string;roomAfter:string;inputFrames:number;frames:number;
    terminated:boolean;firstDifference:number|null;differences:WorkshopDivergenceDifference[];
    counts:Record<WorkshopDivergenceField,number>;checkpoints:WorkshopDivergenceCheckpoint[];
    originalRoomUnchanged:boolean;notes:string[]};
  const wdCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wdInt=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
  const wdFinite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
  const wdFields:readonly WorkshopDivergenceField[]=['position','reality','objectives',
    'faults','shifts','gates','stage','time','event'];
  const wdHash=(value:string):string=>{let hash=2166136261>>>0;
    for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619)>>>0;
    return hash.toString(16).padStart(8,'0');};
  const wdState=(s:WorkshopSandboxSummary):string=>JSON.stringify({
    stage:s.stage,frames:s.frames,elapsed:Math.round(s.elapsed*100000)/100000,
    player:{x:Math.round(s.player.x*1000)/1000,y:Math.round(s.player.y*1000)/1000},
    reality:s.reality,shifts:s.shifts,deaths:s.deaths,collected:s.collected,remaining:s.remaining,
    synchronized:s.synchronized,outstanding:s.outstanding,
    gates:s.gateStatus.map(g=>`${g.id}:${Number(g.open)}`),event:s.event});
  export function compareWorkshopState(a:WorkshopSandboxSummary,b:WorkshopSandboxSummary,
    frame:number,tolerance=1e-3):WorkshopDivergenceDifference[]{
    if(!wdInt(frame,0,120*60*60)||!wdFinite(tolerance)||tolerance<0||tolerance>100)
      throw new Error('Invalid divergence frame or tolerance.');
    const diff:WorkshopDivergenceDifference[]=[];
    const add=(field:WorkshopDivergenceField,before:unknown,after:unknown,description:string,
      severity:'expected'|'review'='review')=>diff.push({frame,field,
      before:JSON.stringify(before),after:JSON.stringify(after),description,severity});
    if(!wdFinite(a.player.x)||!wdFinite(a.player.y)||!wdFinite(b.player.x)||
      !wdFinite(b.player.y)||Math.abs(a.player.x-b.player.x)>tolerance||
      Math.abs(a.player.y-b.player.y)>tolerance)
      add('position',[a.player.x,a.player.y],[b.player.x,b.player.y],'The same input reached different positions.');
    if(a.reality!==b.reality)add('reality',a.reality,b.reality,'Reality selection differs.');
    if(a.collected!==b.collected||a.remaining!==b.remaining||
      a.synchronized!==b.synchronized||a.outstanding!==b.outstanding)
      add('objectives',[a.collected,a.remaining,a.synchronized,a.outstanding],
        [b.collected,b.remaining,b.synchronized,b.outstanding],
        'Objective progression or requirements differ.');
    if(a.deaths!==b.deaths)add('faults',a.deaths,b.deaths,'Observed fault counters diverged.');
    if(a.shifts!==b.shifts)add('shifts',a.shifts,b.shifts,'Observed reality-change totals diverged.');
    const gateA=a.gateStatus.map(g=>`${g.id}:${Number(g.open)}`).sort();
    const gateB=b.gateStatus.map(g=>`${g.id}:${Number(g.open)}`).sort();
    if(JSON.stringify(gateA)!==JSON.stringify(gateB))
      add('gates',gateA,gateB,'Gate status or gate identity differs.');
    if(a.stage!==b.stage)add('stage',a.stage,b.stage,'One candidate reached a different stage.');
    if(Math.abs(a.elapsed-b.elapsed)>tolerance)
      add('time',a.elapsed,b.elapsed,'Active simulation times differ.');
    if(a.event!==b.event)add('event',a.event,b.event,'The game emitted different events.',
      a.stage===b.stage?'expected':'review');
    return diff;
  }
  export class WorkshopDivergenceSession{
    private left:WorkshopSandbox;
    private right:WorkshopSandbox;
    private originalBefore:string;
    private originalAfter:string;
    private readonly inputs:WorkshopObservationInput[];
    private readonly config:WorkshopDivergenceOptions;
    private count=0;
    private finished=false;
    private first:number|null=null;
    private differences:WorkshopDivergenceDifference[]=[];
    private checkpoints:WorkshopDivergenceCheckpoint[]=[];
    private counts=Object.fromEntries(wdFields.map(f=>[f,0])) as Record<WorkshopDivergenceField,number>;
    private leftName:string;
    private rightName:string;
    private readonly beforeSource:Room;
    private readonly afterSource:Room;
    constructor(before:Room,after:Room,record:WorkshopObservationRecord,
      config:WorkshopDivergenceOptions,options:WorkshopSandboxOptions){
      if(!config||!wdFinite(config.tolerance)||config.tolerance<0||config.tolerance>100||
        !wdInt(config.maxFrames,1,7200)||!wdInt(config.checkpointEvery,1,1200)||
        typeof config.stopOnFirst!=='boolean')throw new Error('Invalid bounded divergence options.');
      const evidence=validateWorkshopObservation(record);
      if(evidence.room!==before.name)throw new Error('Recorded input refers to a different baseline room.');
      if(!evidence.inputs.length)throw new Error('Cannot compare without recorded input frames.');
      this.beforeSource=before;this.afterSource=after;
      this.originalBefore=JSON.stringify(before);this.originalAfter=JSON.stringify(after);
      this.inputs=wdCopy(evidence.inputs);this.config={...config};
      this.leftName=before.name;this.rightName=after.name;
      this.left=new WorkshopSandbox(before,options);
      try{this.right=new WorkshopSandbox(after,options);}
      catch(e){this.left.dispose();throw e;}
      this.left.start();this.right.start();
      const l=this.left.summary(),r=this.right.summary();
      this.checkpoints.push(this.makeCheckpoint(0,l,r));
    }
    get done(){return this.finished;}
    get frame(){return this.count;}
    private makeCheckpoint(frame:number,a:WorkshopSandboxSummary,b:WorkshopSandboxSummary):WorkshopDivergenceCheckpoint{
      const la=wdHash(wdState(a)),rb=wdHash(wdState(b));
      return {frame,left:la,right:rb,same:la===rb,leftX:a.player.x,rightX:b.player.x,
        leftReality:a.reality,rightReality:b.reality};
    }
    private record(a:WorkshopSandboxSummary,b:WorkshopSandboxSummary){
      const changes=compareWorkshopState(a,b,this.count,this.config.tolerance);
      if(changes.length&&this.first===null)this.first=this.count;
      for(const change of changes){this.counts[change.field]++;
        if(this.differences.length<240)this.differences.push(change);
      }
      if(this.count%this.config.checkpointEvery===0||a.stage==='won'||b.stage==='won'){
        if(this.checkpoints.length<500)this.checkpoints.push(this.makeCheckpoint(this.count,a,b));
      }
      if((changes.length&&this.config.stopOnFirst)||a.stage==='won'||b.stage==='won')this.finished=true;
    }
    advance(budget=240):WorkshopDivergenceReport{
      if(!wdInt(budget,1,1200))throw new Error('Divergence advance budget must be 1–1200 frames.');
      if(this.finished)return this.report();
      for(let k=0;k<budget;k++){
        if(this.count>=this.inputs.length||this.count>=this.config.maxFrames){this.finished=true;break;}
        const item=this.inputs[this.count];
        const input:Input={left:item.left,right:item.right,jump:item.jump,
          shift:item.shift,echo:item.echo,
          ...(item.select===undefined?{}:{reality:item.select})};
        let a:WorkshopSandboxSummary,b:WorkshopSandboxSummary;
        try{a=this.left.step(input);b=this.right.step(input);}
        catch(e){this.finished=true;throw new Error(`Divergence sandbox execution failed at frame ${this.count+1}: ${String(e)}`);}
        this.count++;this.record(a,b);
        if(this.finished)break;
      }
      if(this.count>=this.inputs.length||this.count>=this.config.maxFrames)this.finished=true;
      return this.report();
    }
    report():WorkshopDivergenceReport{
      const untouched=JSON.stringify(this.beforeSource)===this.originalBefore&&
        JSON.stringify(this.afterSource)===this.originalAfter;
      return {format:WORKSHOP_DIVERGENCE_FORMAT,schema:1,
        roomBefore:this.leftName,roomAfter:this.rightName,inputFrames:this.inputs.length,
        frames:this.count,terminated:this.finished,firstDifference:this.first,
        differences:wdCopy(this.differences),counts:{...this.counts},
        checkpoints:wdCopy(this.checkpoints),originalRoomUnchanged:untouched,
        notes:['A first difference identifies a symptom, not necessarily the cause.',
          'Two deliberately different rooms are expected to diverge.',
          'The same input replay is not an exhaustive puzzle solution.',
          'All simulations use independent, disposable game states.']};
    }
    export():string{return JSON.stringify(this.report(),null,2)+'\n';}
    dispose(){if(!this.finished)this.finished=true;this.left.dispose();this.right.dispose();}
  }
  export function workshopDivergenceText(r:WorkshopDivergenceReport):string{
    return [`A/B simulation · ${r.roomBefore} vs ${r.roomAfter}`,`${r.frames}/${r.inputFrames} recorded frames`,
      r.firstDifference===null?'No state difference observed within this run.':
        `First difference observed at frame ${r.firstDifference}`,
      ...wdFields.filter(k=>r.counts[k]>0).map(k=>`${k}: ${r.counts[k]} observed differences`),
      ...r.differences.slice(0,10).map(d=>`Frame ${d.frame} · ${d.field}: ${d.description}`),
      ...r.notes].join('\n');
  }
}
