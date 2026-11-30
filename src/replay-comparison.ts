namespace SV {
  /**
   * Relative timings in two independently verified deterministic room replays.
   * The comparison is a diagnostic aid, not a proof of superior puzzle solving.
   */
  export type ReplayComparisonDelta={
    first:number;
    second:number;
    change:number;
    changePercent:number|null;
    unit:'frames'|'count'|'pixels';
  };
  export type ReplayPathDifference={
    samples:number;
    usableSamples:number;
    meanDistance:number;
    medianDistance:number;
    percentile95:number;
    maximumDistance:number;
    sameRealityFrames:number;
    differentRealityFrames:number;
    discontinuitySamples:number;
  };
  export type ReplayComparison={
    format:'shiftverse-replay-comparison';
    schema:1;
    startRoom:number;
    frames:ReplayComparisonDelta;
    deaths:ReplayComparisonDelta;
    shifts:ReplayComparisonDelta;
    fragments:ReplayComparisonDelta;
    jumps:ReplayComparisonDelta;
    movement:ReplayComparisonDelta;
    travel:ReplayComparisonDelta;
    phaseFrames:ReplayComparisonDelta[];
    inputs:ReplayDifference;
    paths:ReplayPathDifference;
    firstResult:ReplayVerification;
    secondResult:ReplayVerification;
    firstFingerprint:string;
    secondFingerprint:string;
    notes:string[];
  };
  export type ReplayComparisonOptions={
    samples?:number;
    onProgress?:(label:'first'|'second',frame:number,total:number)=>void;
    shouldCancel?:()=>boolean;
    yieldControl?:()=>Promise<void>;
  };
  const comparisonInt=(n:unknown,min:number,max:number):n is number=>
    typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
  const comparisonDigest=(value:unknown)=>typeof value==='string'&&/^[a-f0-9]{8}$/.test(value);
  const comparisonFinite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
  const comparisonRound=(n:number)=>Math.round(n*1000)/1000;
  const comparisonDelta=(a:number,b:number,unit:ReplayComparisonDelta['unit']):ReplayComparisonDelta=>({
    first:a,second:b,change:comparisonRound(b-a),
    changePercent:a===0?null:comparisonRound((b-a)*100/a),unit
  });
  function comparisonTimelineValid(t:ReplayTimeline):void {
    if(!t||!comparisonInt(t.startRoom,0,99)||!comparisonInt(t.endRoom,0,99)||
       !comparisonInt(t.frames,1,REPLAY_MAX_FRAMES)||
       !comparisonFinite(t.duration)||t.duration<=0||
       !comparisonFinite(t.playerTravel)||t.playerTravel<0||
       !Array.isArray(t.samples)||t.samples.length<2||t.samples.length>20000||
       !Array.isArray(t.events)||t.events.length>20000||
       !Array.isArray(t.phaseFrames)||t.phaseFrames.length!==3||
       t.phaseFrames.some(value=>!comparisonInt(value,0,t.frames))||
       t.phaseFrames.reduce((a,b)=>a+b,0)!==t.frames||
       !comparisonDigest(t.fingerprint)){
      throw new Error('Replay comparison received an invalid timeline.');
    }
    let frame=-1;
    for(const sample of t.samples){
      if(!sample||!comparisonInt(sample.frame,0,t.frames)||sample.frame<=frame||
         !comparisonInt(sample.room,0,99)||!comparisonInt(sample.reality,0,2)||
         !comparisonInt(sample.segment,0,REPLAY_MAX_FRAMES)||
         !comparisonFinite(sample.x)||!comparisonFinite(sample.y)||
         Math.abs(sample.x)>100000||Math.abs(sample.y)>100000){
        throw new Error('Replay comparison contains invalid route sample data.');
      }
      frame=sample.frame;
    }
    if(t.samples[0].frame!==0||frame!==t.frames){
      throw new Error('Replay comparison requires route endpoints.');
    }
    const counts=t.counters;
    if(!counts||Object.values(counts).some(value=>!comparisonInt(value,0,t.frames))){
      throw new Error('Replay comparison contains invalid event totals.');
    }
  }
  /**
   * Interpolate path by *normalized elapsed progress*, not pixel distance.
   * Do not fabricate a continuous movement when a player has respawned.
   */
  function comparisonPose(t:ReplayTimeline,progress:number):TimelineMoment{
    const target=progress*t.frames,points=t.samples;
    let low=0,high=points.length-1;
    while(low<high){
      const mid=(low+high)>>>1;
      if(points[mid].frame<target)low=mid+1;
      else high=mid;
    }
    const after=points[low],before=points[Math.max(0,low-1)];
    if(after.frame===target)return after;
    if(before.frame===target)return before;
    if(before.room!==after.room||before.segment!==after.segment)return before;
    const weight=(target-before.frame)/(after.frame-before.frame);
    return {...before,
      frame:Math.floor(target),
      reality:weight>=.5?after.reality:before.reality,
      x:before.x+(after.x-before.x)*weight,
      y:before.y+(after.y-before.y)*weight};
  }
  export function compareReplayTimelines(first:ReplayTimeline,second:ReplayTimeline,sampleCount=96):ReplayPathDifference {
    comparisonTimelineValid(first);comparisonTimelineValid(second);
    if(first.startRoom!==second.startRoom)throw new Error('Cannot compare paths from different starting rooms.');
    if(!comparisonInt(sampleCount,8,2048))throw new Error('Route comparison sample count must be between 8 and 2048.');
    const distances:number[]=[];
    let sameRealityFrames=0,differentRealityFrames=0,discontinuitySamples=0;
    for(let i=0;i<sampleCount;i++){
      const progress=i/(sampleCount-1),a=comparisonPose(first,progress),b=comparisonPose(second,progress);
      if(a.reality===b.reality)sameRealityFrames++;
      else differentRealityFrames++;
      if(a.room!==b.room){discontinuitySamples++;continue;}
      const d=Math.hypot(a.x-b.x,a.y-b.y);
      if(!Number.isFinite(d))throw new Error('Replay route comparison produced non-finite distance.');
      distances.push(d);
    }
    distances.sort((a,b)=>a-b);
    const index=(pct:number)=>distances.length?distances[Math.min(distances.length-1,Math.floor((distances.length-1)*pct))]:0;
    return {
      samples:sampleCount,usableSamples:distances.length,
      meanDistance:comparisonRound(distances.reduce((sum,d)=>sum+d,0)/Math.max(1,distances.length)),
      medianDistance:comparisonRound(index(.5)),
      percentile95:comparisonRound(index(.95)),
      maximumDistance:comparisonRound(index(1)),
      sameRealityFrames,differentRealityFrames,discontinuitySamples
    };
  }
  function comparisonCore(a:ReplayTape,b:ReplayTape,
    first:ReplayTimeline,second:ReplayTimeline,
    firstResult:ReplayVerification,secondResult:ReplayVerification,
    sampleCount:number):ReplayComparison {
    if(a.startLevel!==b.startLevel)throw new Error('Room replay comparison requires the same starting room.');
    const inputA=analyzeReplay(a),inputB=analyzeReplay(b);
    const notes:string[]=[];
    if(first.endRoom!==second.endRoom)notes.push('The replays ended in different rooms; route distance is only descriptive.');
    if(first.counters.death!==second.counters.death)notes.push('Different death counts may introduce respawn discontinuities.');
    if(firstResult.outcome!==secondResult.outcome)notes.push('These runs have different completion outcomes.');
    const paths=compareReplayTimelines(first,second,sampleCount);
    if(paths.discontinuitySamples)notes.push('Some normalized-progress samples were in different rooms and excluded from path distances.');
    if(paths.differentRealityFrames)notes.push('Some positions were observed in different realities; pixel distance alone is not an efficiency measure.');
    if(inputA.opposedFrames||inputB.opposedFrames)notes.push('One or both traces include simultaneous left and right input.');
    return {
      format:'shiftverse-replay-comparison',schema:1,startRoom:a.startLevel,
      frames:comparisonDelta(a.frameCount,b.frameCount,'frames'),
      deaths:comparisonDelta(first.counters.death,second.counters.death,'count'),
      shifts:comparisonDelta(first.counters.shift,second.counters.shift,'count'),
      fragments:comparisonDelta(first.counters.collect,second.counters.collect,'count'),
      jumps:comparisonDelta(first.counters.jump,second.counters.jump,'count'),
      movement:comparisonDelta(inputA.movingFrames,inputB.movingFrames,'frames'),
      travel:comparisonDelta(first.playerTravel,second.playerTravel,'pixels'),
      phaseFrames:[0,1,2].map(i=>comparisonDelta(first.phaseFrames[i],second.phaseFrames[i],'frames')),
      inputs:compareReplayInputs(a,b),paths,
      firstResult,secondResult,firstFingerprint:first.fingerprint,secondFingerprint:second.fingerprint,
      notes
    };
  }
  /** Verify both tapes from the same unchanged factory before reporting metrics. */
  export function compareVerifiedReplays(firstRaw:string,secondRaw:string,roomCount:number,
    createGame:(room:number)=>TimelineGame,options:ReplayComparisonOptions={}):ReplayComparison {
    const a=parseReplay(firstRaw,roomCount),b=parseReplay(secondRaw,roomCount);
    if(a.startLevel!==b.startLevel)throw new Error('Replay comparison requires recordings of the same starting room.');
    const samples=options.samples??96;
    if(!comparisonInt(samples,8,2048))throw new Error('Invalid replay comparison sample count.');
    const one=makeReplayTimeline(firstRaw,roomCount,createGame,{maxSamples:800});
    const two=makeReplayTimeline(secondRaw,roomCount,createGame,{maxSamples:800});
    const firstResult=verifyReplay(firstRaw,roomCount,createGame);
    const secondResult=verifyReplay(secondRaw,roomCount,createGame);
    return comparisonCore(a,b,one,two,firstResult,secondResult,samples);
  }
  /**
   * UI-safe cooperative variant; each replay is verified on a separate game.
   * Cancellation never mutates current player progress or a save file.
   */
  export async function compareVerifiedReplaysCooperatively(
    firstRaw:string,secondRaw:string,roomCount:number,
    createGame:(room:number)=>TimelineGame,options:ReplayComparisonOptions={}
  ):Promise<ReplayComparison>{
    const a=parseReplay(firstRaw,roomCount),b=parseReplay(secondRaw,roomCount);
    if(a.startLevel!==b.startLevel)throw new Error('Replay comparison requires recordings of the same starting room.');
    const samples=options.samples??96;
    if(!comparisonInt(samples,8,2048))throw new Error('Invalid replay comparison sample count.');
    const cancelled=options.shouldCancel??(()=>false);
    const yieldControl=options.yieldControl;
    const first=await makeReplayTimelineCooperatively(firstRaw,roomCount,createGame,
      (frame,total)=>options.onProgress?.('first',frame,total),cancelled,yieldControl);
    const second=await makeReplayTimelineCooperatively(secondRaw,roomCount,createGame,
      (frame,total)=>options.onProgress?.('second',frame,total),cancelled,yieldControl);
    // Verification hashes are already checked by timeline construction; collect
    // final game state diagnostics by running the independent bounded verifiers.
    if(cancelled())throw new Error('Replay comparison cancelled.');
    const resultA=await verifyReplayCooperatively(firstRaw,roomCount,createGame,()=>{},cancelled,
      yieldControl?{yieldControl}:undefined);
    const resultB=await verifyReplayCooperatively(secondRaw,roomCount,createGame,()=>{},cancelled,
      yieldControl?{yieldControl}:undefined);
    return comparisonCore(a,b,first,second,resultA,resultB,samples);
  }
  export function formatReplayComparison(comparison:ReplayComparison):string {
    const diff=(d:ReplayComparisonDelta)=>{
      const change=d.change>0?`+${d.change}`:String(d.change);
      const suffix=d.changePercent===null?'':` (${d.changePercent>0?'+':''}${d.changePercent}%)`;
      return `${d.first} → ${d.second}; change ${change}${suffix} ${d.unit}`;
    };
    return [
      `Verified room ${comparison.startRoom+1} replay comparison`,
      `Duration: ${diff(comparison.frames)}`,
      `Deaths: ${diff(comparison.deaths)}`,
      `Shifts: ${diff(comparison.shifts)}`,
      `Jumps: ${diff(comparison.jumps)}`,
      `Collected fragments: ${diff(comparison.fragments)}`,
      `Moving frames: ${diff(comparison.movement)}`,
      `Travel distance: ${diff(comparison.travel)}`,
      `Reality frame totals (Prime / Inverse / Chrono): ${comparison.phaseFrames.map(d=>`${d.first}→${d.second}`).join(' / ')}`,
      `Input sequences: ${comparison.inputs.identical?'identical':`first differ at frame ${comparison.inputs.firstDifferentFrame}`}`,
      `Route displacement by normalized progress: mean ${comparison.paths.meanDistance} px, 95th percentile ${comparison.paths.percentile95} px, maximum ${comparison.paths.maximumDistance} px`,
      `Reality mismatch at ${comparison.paths.differentRealityFrames}/${comparison.paths.samples} comparison samples`,
      ...comparison.notes.map(note=>`Note: ${note}`)
    ].join('\n');
  }
}
