namespace SV {
  /** Repeatable *local* simulation benchmark. CPU timing from one device is
   * never presented as a guarantee for other devices or browser engines. */
  export const WORKSHOP_BENCHMARK_FORMAT='shiftverse-workshop-benchmark';
  export type WorkshopBenchmarkConfig={repetitions:number;maxFrames:number;
    sampleEvery:number;budgetMs:number;compareObserved:boolean;
    positionTolerance:number;includeWarmup:boolean};
  export type WorkshopBenchmarkStats={n:number;min:number;max:number;mean:number;
    median:number;p90:number;p95:number;p99:number;stddev:number;
    overBudget:number;overBudgetPercent:number;total:number};
  export type WorkshopBenchmarkRun={number:number;frames:number;finish:'complete'|'early-win'|'cancelled';
    durationMs:number;cpu:WorkshopBenchmarkStats;reality:[WorkshopBenchmarkStats,
      WorkshopBenchmarkStats,WorkshopBenchmarkStats];events:Record<string,number>;
    observedStateMismatches:number[];lastPosition:{x:number;y:number};
    faults:number;shifts:number;fragments:number;relays:number;won:boolean};
  export type WorkshopBenchmarkReport={format:typeof WORKSHOP_BENCHMARK_FORMAT;schema:1;
    room:string;fingerprint:string;config:WorkshopBenchmarkConfig;
    requestedFrames:number;completedRuns:number;finished:boolean;
    totals:WorkshopBenchmarkStats;runResults:WorkshopBenchmarkRun[];
    mismatchRuns:number;hostLabel:string;notes:string[]};
  export type WorkshopBenchmarkComparison={room:string;compatible:boolean;
    before:WorkshopBenchmarkStats;after:WorkshopBenchmarkStats;
    p95Ratio:number|null;meanRatio:number|null;
    exceededBudgetDelta:number;sampleDifference:number;warnings:string[]};
  const wbClone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wbInt=(value:unknown,a:number,b:number)=>typeof value==='number'&&
    Number.isSafeInteger(value)&&value>=a&&value<=b;
  const wbFinite=(value:unknown)=>typeof value==='number'&&Number.isFinite(value);
  const wbConfig:WorkshopBenchmarkConfig={repetitions:3,maxFrames:3600,
    sampleEvery:1,budgetMs:8.333,compareObserved:true,
    positionTolerance:3,includeWarmup:true};
  export function validateWorkshopBenchmarkConfig(raw:Partial<WorkshopBenchmarkConfig>={}):WorkshopBenchmarkConfig {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Benchmark config must be an object.');
    const c={...wbConfig,...raw};
    if(!wbInt(c.repetitions,1,12)||!wbInt(c.maxFrames,1,7200)||
      !wbInt(c.sampleEvery,1,240)||!wbFinite(c.budgetMs)||c.budgetMs<=0||c.budgetMs>1000||
      !wbFinite(c.positionTolerance)||c.positionTolerance<0||c.positionTolerance>200||
      typeof c.compareObserved!=='boolean'||typeof c.includeWarmup!=='boolean')
      throw new Error('Invalid bounded benchmark settings.');
    return c;
  }
  export function workshopBenchmarkStats(values:readonly number[],budgetMs=8.333):WorkshopBenchmarkStats {
    if(!Array.isArray(values)||values.length>200000||!wbFinite(budgetMs)||budgetMs<=0||
      values.some(v=>!wbFinite(v)||v<0||v>60000))throw new Error('Invalid benchmark timing samples.');
    const n=values.length;if(!n)return {n:0,min:0,max:0,mean:0,median:0,p90:0,p95:0,
      p99:0,stddev:0,overBudget:0,overBudgetPercent:0,total:0};
    const sorted=[...values].sort((a,b)=>a-b);
    const quantile=(p:number)=>{
      const index=(n-1)*p,low=Math.floor(index),high=Math.ceil(index),t=index-low;
      return sorted[low]*(1-t)+sorted[high]*t;
    };
    const sum=values.reduce((n,v)=>n+v,0),mean=sum/n;
    const sd=Math.sqrt(values.reduce((n,v)=>n+(v-mean)**2,0)/n);
    const budget=values.filter(x=>x>budgetMs).length;
    const round=(n:number)=>Math.round(n*1e6)/1e6;
    return {n,min:round(sorted[0]),max:round(sorted[n-1]),mean:round(mean),
      median:round(quantile(.5)),p90:round(quantile(.9)),p95:round(quantile(.95)),
      p99:round(quantile(.99)),stddev:round(sd),overBudget:budget,
      overBudgetPercent:round(budget/n*100),total:round(sum)};
  }
  const wbValidateStats=(s:WorkshopBenchmarkStats)=>{
    if(!s||!wbInt(s.n,0,200000)||!wbInt(s.overBudget,0,s.n)||
      !['min','max','mean','median','p90','p95','p99','stddev','overBudgetPercent','total'].every(
        key=>wbFinite((s as unknown as Record<string,unknown>)[key])&&
        (s as unknown as Record<string,number>)[key]>=0))throw new Error('Invalid benchmark timing statistics.');
  };
  export function validateWorkshopBenchmarkReport(raw:unknown):WorkshopBenchmarkReport {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Benchmark report must be an object.');
    const r=raw as WorkshopBenchmarkReport;
    if(r.format!==WORKSHOP_BENCHMARK_FORMAT||r.schema!==1||
      typeof r.room!=='string'||!r.room.trim()||r.room.length>128||
      !/^room-[0-9a-f]{8}$/.test(r.fingerprint)||
      !wbInt(r.requestedFrames,1,7200)||!wbInt(r.completedRuns,0,12)||
      typeof r.finished!=='boolean'||!wbInt(r.mismatchRuns,0,12)||
      typeof r.hostLabel!=='string'||r.hostLabel.length>80||
      !Array.isArray(r.runResults)||r.runResults.length>12||
      r.completedRuns!==r.runResults.length||!Array.isArray(r.notes)||
      r.notes.some(x=>typeof x!=='string'||x.length>1000))
      throw new Error('Invalid benchmark report metadata.');
    validateWorkshopBenchmarkConfig(r.config);wbValidateStats(r.totals);
    if(r.config.maxFrames<r.requestedFrames)
      throw new Error('Benchmark frame settings mismatch.');
    for(const v of r.runResults){
      if(!wbInt(v.number,1,12)||!wbInt(v.frames,0,r.requestedFrames)||
        !['complete','early-win','cancelled'].includes(v.finish)||
        !wbFinite(v.durationMs)||v.durationMs<0||
        !Array.isArray(v.reality)||v.reality.length!==3||
        !Array.isArray(v.observedStateMismatches)||v.observedStateMismatches.length>500||
        v.observedStateMismatches.some(n=>!wbInt(n,0,r.requestedFrames))||
        !wbFinite(v.lastPosition?.x)||!wbFinite(v.lastPosition?.y)||
        !wbInt(v.faults,0,100000)||!wbInt(v.shifts,0,100000)||
        !wbInt(v.fragments,0,240)||!wbInt(v.relays,0,240)||typeof v.won!=='boolean')
        throw new Error('Invalid benchmark run metrics.');
      wbValidateStats(v.cpu);v.reality.forEach(wbValidateStats);
      if(v.reality.reduce((sum,s)=>sum+s.n,0)!==v.cpu.n)
        throw new Error('Benchmark reality sample totals mismatch.');
    }
    return wbClone(r);
  }
  export function encodeWorkshopBenchmarkReport(report:WorkshopBenchmarkReport):string {
    const text=JSON.stringify(validateWorkshopBenchmarkReport(report),null,2)+'\n';
    if(text.length>1024*1024)throw new Error('Benchmark export exceeds 1 MiB.');
    return text;
  }
  export function decodeWorkshopBenchmarkReport(raw:string):WorkshopBenchmarkReport {
    if(typeof raw!=='string'||!raw.length||raw.length>1024*1024)
      throw new Error('Benchmark JSON is empty or exceeds 1 MiB.');
    let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('Benchmark JSON cannot be parsed.');}
    return validateWorkshopBenchmarkReport(value);
  }
  /** Raw benchmark times are intentionally excluded from comparison unless
   * room fingerprint, replay length and measurement settings agree. */
  export function compareWorkshopBenchmarkReports(a:WorkshopBenchmarkReport,
    b:WorkshopBenchmarkReport):WorkshopBenchmarkComparison {
    const before=validateWorkshopBenchmarkReport(a),after=validateWorkshopBenchmarkReport(b);
    const compatible=before.fingerprint===after.fingerprint&&
      before.requestedFrames===after.requestedFrames&&
      before.config.sampleEvery===after.config.sampleEvery&&
      before.config.includeWarmup===after.config.includeWarmup&&
      before.config.budgetMs===after.config.budgetMs&&
      before.finished&&after.finished;
    const warnings=['Performance numbers depend on the current browser, CPU, tab visibility, and device load.',
      'A faster timing sample cannot establish equivalent game behavior; check observed-state mismatches.'];
    if(!compatible)warnings.push('Incompatible geometry, sampling, budgets, or incomplete reports: numeric ratios suppressed.');
    if(before.mismatchRuns||after.mismatchRuns)
      warnings.push('At least one run diverged from an observed-state checkpoint.');
    if(before.hostLabel!==after.hostLabel)
      warnings.push('Measurements use different user-provided host labels; treat comparisons as provisional.');
    return {room:before.room,compatible,before:before.totals,after:after.totals,
      p95Ratio:compatible&&before.totals.p95>0?after.totals.p95/before.totals.p95:null,
      meanRatio:compatible&&before.totals.mean>0?after.totals.mean/before.totals.mean:null,
      exceededBudgetDelta:after.totals.overBudgetPercent-before.totals.overBudgetPercent,
      sampleDifference:after.totals.n-before.totals.n,warnings};
  }
  export class WorkshopBenchmarkSession {
    private readonly room:Room;private readonly observation:WorkshopObservationRecord;
    private readonly config:WorkshopBenchmarkConfig;private readonly options:WorkshopSandboxOptions;
    private readonly now:()=>number;private readonly host:string;
    private readonly samples:number[]=[];private readonly runs:WorkshopBenchmarkRun[]=[];
    private readonly markerMap=new Map<number,WorkshopObservationPoint>();
    private frameValue=0;private runIndex=0;private sandbox:WorkshopSandbox|null=null;
    private currentSamples:number[]=[];private phaseSamples:[number[],number[],number[]]=[[],[],[]];
    private events:Record<string,number>={};private mismatches:number[]=[];
    private startAt=0;private completed=false;private cancelled=false;
    constructor(room:Room,raw:WorkshopObservationRecord,options:WorkshopSandboxOptions,
      settings:Partial<WorkshopBenchmarkConfig>={},now:()=>number=()=>performance.now(),hostLabel='local browser'){
      this.room=copyWorkshopRoom(room);this.observation=validateWorkshopObservation(raw);
      this.config=validateWorkshopBenchmarkConfig(settings);this.options=options;
      if(this.observation.room!==room.name||this.observation.frames>this.config.maxFrames||
        this.observation.frames<1)throw new Error('Benchmark replay does not match room or frame budget.');
      if(typeof now!=='function'||typeof hostLabel!=='string'||hostLabel.length>80||
        /[\u0000-\u001f\u007f]/.test(hostLabel))throw new Error('Invalid benchmark clock or host label.');
      this.now=now;this.host=hostLabel;
      for(const item of this.observation.points)this.markerMap.set(item.frame,item);
      this.prepare();
    }
    get state(){return this.completed?'complete':this.cancelled?'cancelled':'running';}
    get currentRun(){return this.runIndex+1;}
    get frames(){return this.frameValue;}
    private prepare(){
      this.sandbox?.dispose();
      this.sandbox=new WorkshopSandbox(this.room,{...this.options,
        maxFrames:Math.max(120,this.observation.frames)});
      this.sandbox.start();this.startAt=0;this.frameValue=0;this.currentSamples=[];
      this.phaseSamples=[[],[],[]];this.events={};this.mismatches=[];
    }
    private finish(early:boolean):void {
      const game=this.sandbox!.game!,state=this.sandbox!.summary();
      const duration=this.currentSamples.reduce((sum,n)=>sum+n,0);
      const run:WorkshopBenchmarkRun={number:this.runIndex+1,frames:this.frameValue,
        finish:early?'early-win':'complete',durationMs:duration,
        cpu:workshopBenchmarkStats(this.currentSamples,this.config.budgetMs),
        reality:this.phaseSamples.map(samples=>workshopBenchmarkStats(samples,this.config.budgetMs)) as
          [WorkshopBenchmarkStats,WorkshopBenchmarkStats,WorkshopBenchmarkStats],
        events:wbClone(this.events),observedStateMismatches:[...this.mismatches],
        lastPosition:{x:state.player.x,y:state.player.y},faults:state.deaths,
        shifts:state.shifts,fragments:state.collected,relays:state.synchronized,won:state.stage==='won'};
      this.runs.push(run);this.samples.push(...this.currentSamples);
      this.runIndex++;
      if(this.runIndex===this.config.repetitions){this.completed=true;this.sandbox?.dispose();this.sandbox=null;}
      else this.prepare();
    }
    /** Time only the synchronous fixed simulation step. Does not include UI
     * rendering, uploads, audio, input polling, screen refresh, or scheduling. */
    advance(budget=240):WorkshopBenchmarkReport {
      if(this.completed||this.cancelled)throw new Error('Benchmark is no longer running.');
      if(!wbInt(budget,1,1200))throw new Error('Invalid benchmark work budget.');
      let count=budget;
      while(count>0&&!this.completed){
        if(this.frameValue===this.observation.frames){this.finish(false);continue;}
        const input=this.observation.inputs[this.frameValue];
        const t0=this.now();
        if(!wbFinite(t0))throw new Error('Benchmark clock yielded an invalid start timestamp.');
        const state=this.sandbox!.step({left:input.left,right:input.right,
          jump:input.jump,shift:input.shift,echo:input.echo,
          ...(input.select===undefined?{}:{reality:input.select})});
        const t1=this.now();
        if(!wbFinite(t1)||t1<t0||t1-t0>60000)
          throw new Error('Benchmark clock is non-monotonic or out of range.');
        this.frameValue++;count--;
        const time=t1-t0;
        const sampled=this.frameValue%this.config.sampleEvery===0&&
          (this.config.includeWarmup||this.frameValue>120);
        if(sampled){this.currentSamples.push(time);this.phaseSamples[state.reality].push(time);}
        if(state.event)this.events[state.event]=(this.events[state.event]??0)+1;
        if(this.config.compareObserved){const point=this.markerMap.get(this.frameValue);
          if(point&&(Math.hypot(state.player.x-point.x,state.player.y-point.y)>
            this.config.positionTolerance||state.reality!==point.reality||
            state.collected!==point.collected||state.synchronized!==point.relays||
            state.deaths!==point.deaths)){
            if(this.mismatches.length<500)this.mismatches.push(this.frameValue);
          }
        }
        if(state.stage==='won'&&this.frameValue<this.observation.frames)this.finish(true);
        else if(this.frameValue>=this.observation.frames)this.finish(false);
      }
      return this.report();
    }
    report():WorkshopBenchmarkReport {
      const samples=this.completed?[...this.samples]:[...this.samples,...this.currentSamples];
      const done=this.runs.length===this.config.repetitions;
      const notes=['Measures fixed-step simulation only; not a rendering FPS benchmark.',
        'No system identifiers or private browser details are collected or exported.',
        'Use the same hardware and browser conditions for meaningful local comparisons.',
        'Performance regressions require both timing and deterministic behavior review.'];
      if(!done)notes.push('This report is incomplete and must not be used as a release benchmark.');
      const mismatchRuns=this.runs.filter(x=>x.observedStateMismatches.length>0).length;
      return {format:WORKSHOP_BENCHMARK_FORMAT,schema:1,room:this.room.name,
        fingerprint:workshopRoomFingerprint(this.room),config:wbClone(this.config),
        requestedFrames:this.observation.frames,completedRuns:this.runs.length,finished:done,
        totals:workshopBenchmarkStats(samples,this.config.budgetMs),
        runResults:wbClone(this.runs),mismatchRuns,hostLabel:this.host,notes};
    }
    cancel(){if(this.cancelled||this.completed)return;this.cancelled=true;
      this.sandbox?.dispose();this.sandbox=null;}
  }
  export function workshopBenchmarkReportText(r:WorkshopBenchmarkReport):string {
    const s=r.totals;
    return [`Room benchmark: ${r.room} · ${r.completedRuns}/${r.config.repetitions} runs completed.`,
      `${s.n} fixed simulation steps sampled, median ${s.median.toFixed(3)}ms, `+
        `p95 ${s.p95.toFixed(3)}ms, p99 ${s.p99.toFixed(3)}ms.`,
      `Budget ${r.config.budgetMs.toFixed(2)}ms exceeded on ${s.overBudgetPercent.toFixed(1)}% of sampled steps.`,
      `Observed-state mismatches: ${r.mismatchRuns} completed runs.`,...r.notes].join('\n');
  }
}
