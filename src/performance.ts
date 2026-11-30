namespace SV {
  /** Rendering diagnostics do not change the fixed-step game simulation. */
  export type PerformanceQuality='warming-up'|'steady'|'degraded'|'critical';
  export type FrameSample={durationMs:number;workMs:number;timestampMs:number};
  export type PerformanceSnapshot={
    quality:PerformanceQuality;
    samples:number;
    fps:number;
    frameMeanMs:number;
    frameP50Ms:number;
    frameP95Ms:number;
    frameP99Ms:number;
    worstFrameMs:number;
    workMeanMs:number;
    workloadPercent:number;
    slowFrames:number;
    droppedFramesEstimate:number;
    ignoredBreaks:number;
    observedSeconds:number;
  };
  export type PerformanceOptions={
    capacity?:number;
    frameBudgetMs?:number;
    breakThresholdMs?:number;
  };
  export function performancePercentile(sorted:readonly number[],p:number):number {
    if(!Array.isArray(sorted)||!sorted.length||!Number.isFinite(p)||p<0||p>1){
      throw new Error('Percentile requires a sorted nonempty array and probability 0–1.');
    }
    const rank=(sorted.length-1)*p,base=Math.floor(rank),fraction=rank-base;
    return sorted[base]+((sorted[Math.min(base+1,sorted.length-1)]-sorted[base])*fraction);
  }
  export class FrameBudgetTracker {
    private readonly capacity:number;
    private readonly frameBudget:number;
    private readonly breakThreshold:number;
    private readings:FrameSample[]=[];
    private cursor=0;
    private previous:number|null=null;
    private breaks=0;
    constructor(options:PerformanceOptions={}){
      const capacity=options.capacity??480,frameBudget=options.frameBudgetMs??(1000/60),
        breakThreshold=options.breakThresholdMs??1000;
      if(!Number.isSafeInteger(capacity)||capacity<30||capacity>3600||
        !Number.isFinite(frameBudget)||frameBudget<4||frameBudget>100||
        !Number.isFinite(breakThreshold)||breakThreshold<200||breakThreshold>10000){
        throw new Error('Invalid performance tracking bounds.');
      }
      this.capacity=capacity;this.frameBudget=frameBudget;this.breakThreshold=breakThreshold;
    }
    get count(){return this.readings.length;}
    get ignoredBreaks(){return this.breaks;}
    /** Recording a game pause/suspended tab must not skew frame-rate estimates. */
    suspend():void {this.previous=null;}
    reset():void {this.readings=[];this.previous=null;this.cursor=0;this.breaks=0;}
    sample(timestampMs:number,workMs=0):boolean {
      if(!Number.isFinite(timestampMs)||!Number.isFinite(workMs)||workMs<0){
        return false;
      }
      if(this.previous===null){this.previous=timestampMs;return false;}
      const elapsed=timestampMs-this.previous;
      this.previous=timestampMs;
      if(elapsed<=0)return false;
      if(elapsed>=this.breakThreshold){
        this.breaks++;
        return false;
      }
      const sample:FrameSample={durationMs:elapsed,workMs:Math.min(workMs,elapsed),timestampMs};
      if(this.readings.length<this.capacity)this.readings.push(sample);
      else{
        this.readings[this.cursor]=sample;
        this.cursor=(this.cursor+1)%this.capacity;
      }
      return true;
    }
    /** Snapshot only when requested; avoid sorting values on every animation frame. */
    snapshot():PerformanceSnapshot {
      const read=this.readings;
      const values=read.map(value=>value.durationMs).sort((a,b)=>a-b);
      if(!values.length){
        return {quality:'warming-up',samples:0,fps:0,frameMeanMs:0,
          frameP50Ms:0,frameP95Ms:0,frameP99Ms:0,worstFrameMs:0,
          workMeanMs:0,workloadPercent:0,slowFrames:0,droppedFramesEstimate:0,
          ignoredBreaks:this.breaks,observedSeconds:0};
      }
      const total=values.reduce((sum,value)=>sum+value,0);
      const mean=total/read.length;
      const work=read.reduce((sum,value)=>sum+value.workMs,0)/read.length;
      const p50=performancePercentile(values,.5),p95=performancePercentile(values,.95),
        p99=performancePercentile(values,.99);
      const slowFrames=values.filter(value=>value>this.frameBudget*1.5).length;
      const droppedFramesEstimate=values.reduce((count,value)=>
        count+Math.max(0,Math.round(value/this.frameBudget)-1),0);
      let quality:PerformanceQuality='warming-up';
      if(read.length>=30){
        if(p95>this.frameBudget*2.5||slowFrames/read.length>.28)quality='critical';
        else if(p95>this.frameBudget*1.4||slowFrames/read.length>.09)quality='degraded';
        else quality='steady';
      }
      return {quality,samples:read.length,fps:1000/mean,frameMeanMs:mean,
        frameP50Ms:p50,frameP95Ms:p95,frameP99Ms:p99,worstFrameMs:values[values.length-1],
        workMeanMs:work,workloadPercent:Math.min(100,work/mean*100),
        slowFrames,droppedFramesEstimate,ignoredBreaks:this.breaks,observedSeconds:total/1000};
    }
    /** Oldest first, even after the ring buffer rolls over. */
    values(limit=120):FrameSample[] {
      if(!Number.isSafeInteger(limit)||limit<1||limit>3600){
        throw new Error('Invalid performance sample export limit.');
      }
      const ordered=this.readings.length<this.capacity?this.readings:[
        ...this.readings.slice(this.cursor),...this.readings.slice(0,this.cursor)];
      return ordered.slice(Math.max(0,ordered.length-limit)).map(entry=>({...entry}));
    }
  }

  export function formatPerformanceSnapshot(stats:PerformanceSnapshot):string {
    if(stats.samples===0)return 'Start playing to collect local performance measurements.';
    const n=(value:number)=>value.toFixed(1);
    const advisory=stats.quality==='critical'
      ?'Significant frame delays detected. Consider Reduced motion in the settings.'
      :stats.quality==='degraded'
        ?'Some frame delays detected. Test on the target device and consider Reduced motion.'
        :stats.quality==='warming-up'
          ?'Collecting more samples before assigning a stability rating.'
          :'Frame timing is steady within this observation window.';
    return [
      `${n(stats.fps)} FPS estimated · ${stats.quality} · ${n(stats.observedSeconds)}s observed`,
      `Frame pacing: median ${n(stats.frameP50Ms)} ms · 95th ${n(stats.frameP95Ms)} ms · worst ${n(stats.worstFrameMs)} ms`,
      `Render work: ${n(stats.workMeanMs)} ms/frame (${n(stats.workloadPercent)}% of frame interval)`,
      `Slow frames: ${stats.slowFrames}/${stats.samples} · estimated missed refreshes: ${stats.droppedFramesEstimate}`,
      `Ignored long tab/browser interruptions: ${stats.ignoredBreaks}`,
      advisory
    ].join('\n');
  }

  export type PerformancePanel={frame(timestampMs:number,workMs:number):void;dispose():void;reset():void};
  export function installPerformancePanel(getMode:()=>string,target:ParentNode=document):PerformancePanel {
    const tracker=new FrameBudgetTracker();
    const anchor=target.querySelector('.backup');
    if(!anchor||!anchor.parentNode||target.querySelector('#performancePanel')){
      return {frame(timestampMs,workMs){if(getMode()==='play')tracker.sample(timestampMs,workMs);},
        dispose(){},reset(){tracker.reset();}};
    }
    const root=document.createElement('details');root.id='performancePanel';
    const summary=document.createElement('summary');summary.textContent='Performance diagnostics';
    const intro=document.createElement('p');
    intro.textContent='A local estimate of frame pacing for playtesting. No telemetry is sent, and these measurements do not alter gameplay.';
    const report=document.createElement('pre');report.className='performance-report';
    report.textContent='Start playing to collect measurements.';
    const actions=document.createElement('div');actions.className='actions';
    const clear=document.createElement('button');clear.textContent='Clear measurements';clear.type='button';
    const exportButton=document.createElement('button');exportButton.textContent='Export measurements';exportButton.type='button';
    const style=document.createElement('style');style.textContent=[
      '.performance-report{white-space:pre-wrap;font:12px/1.6 ui-monospace,monospace;color:#d8eaf6}',
      '#performancePanel{border:1px solid #2e4b65;border-radius:9px;padding:9px 12px;margin:8px 0}',
      '#performancePanel summary{font-size:12px;font-weight:700;cursor:pointer}',
      '#performancePanel button{font-size:12px;min-height:36px}',
      '.high-contrast #performancePanel{border-color:#fff}'
    ].join('');
    actions.append(clear,exportButton);root.append(summary,intro,report,actions,style);
    anchor.parentNode.insertBefore(root,anchor.nextSibling);
    let disposed=false,wasPlaying=false;
    const update=()=>{
      if(disposed)return;
      const stats=tracker.snapshot();
      report.textContent=formatPerformanceSnapshot(stats);
      exportButton.disabled=stats.samples===0;
    };
    clear.onclick=()=>{tracker.reset();update();};
    exportButton.onclick=()=>{
      const data={format:'shiftverse-performance',schema:1,
        summary:tracker.snapshot(),samples:tracker.values(480)};
      const blob=new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'});
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.download='shiftverse-performance.json';link.href=url;
      document.body.append(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    const timer=window.setInterval(()=>{if(root.open)update();},1000);
    update();
    return {
      frame(timestampMs,workMs){
        if(disposed)return;
        const play=getMode()==='play';
        if(!play){if(wasPlaying)tracker.suspend();wasPlaying=false;return;}
        wasPlaying=true;tracker.sample(timestampMs,workMs);
      },
      reset(){tracker.reset();update();},
      dispose(){
        if(disposed)return;
        disposed=true;window.clearInterval(timer);
        clear.onclick=null;exportButton.onclick=null;root.remove();
      }
    };
  }
}
