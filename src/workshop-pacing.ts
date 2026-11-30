namespace SV {
  /** Offline, evidence-based pacing inspection of an observed sandbox attempt.
   * Pacing has no authority over physics and never asserts puzzle solvability. */
  export const WORKSHOP_PACING_FORMAT='shiftverse-workshop-pacing';
  export type WorkshopPacingMilestone={kind:'spawn'|'fragment'|'relay'|'echo'|'shift'|'death'|'win';
    frame:number;seconds:number;reality:Reality;fragments:number;relays:number;faults:number;
    note:string};
  export type WorkshopPacingInterval={start:number;end:number;frames:number;seconds:number;
    dominantReality:Reality;activity:'idle'|'moving'|'blocked'|'transition';
    inputs:number;shifts:number;collisions:number;faults:number;reason:string};
  export type WorkshopPacingFriction={type:'blocked-shifts'|'repeated-faults'|
    'long-idle'|'rapid-phase-flips'|'long-objective-gap'|'no-completion';
    from:number;to:number;severity:'notice'|'review';observed:number;
    explanation:string};
  export type WorkshopPacingConfig={idleFrames:number;objectiveGap:number;
    blockedWindow:number;blockedThreshold:number;faultWindow:number;
    faultThreshold:number;phaseFlipWindow:number;phaseFlipThreshold:number};
  export type WorkshopPacingReport={format:typeof WORKSHOP_PACING_FORMAT;schema:1;
    room:string;frames:number;seconds:number;sampleEvery:number;finished:boolean;
    milestones:WorkshopPacingMilestone[];intervals:WorkshopPacingInterval[];
    friction:WorkshopPacingFriction[];timeline:{frames:number;reality:Reality;activity:string}[];
    timeToFirstObjective:number|null;longestObjectiveGap:number;
    longestIdle:number;objectiveCount:number;warnings:string[]};
  export type WorkshopPacingComparison={room:string;compatible:boolean;
    aFrames:number;bFrames:number;objectiveDelta:number;idleDelta:number;
    frictionDelta:number;completionChanged:boolean;observations:string[]};
  const wpCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wpInt=(x:unknown,min:number,max:number)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
  const wpNum=(x:unknown)=>typeof x==='number'&&Number.isFinite(x);
  const wpRound=(n:number)=>Math.round(n*1000)/1000;
  const wpBytes=1048576;
  const wpDefaults:WorkshopPacingConfig={idleFrames:120,objectiveGap:1440,blockedWindow:180,
    blockedThreshold:3,faultWindow:600,faultThreshold:2,phaseFlipWindow:180,phaseFlipThreshold:5};
  export function workshopPacingConfig(raw:Partial<WorkshopPacingConfig>={}):WorkshopPacingConfig {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Pacing configuration must be an object.');
    const result={...wpDefaults,...raw};
    const bounds:Record<keyof WorkshopPacingConfig,[number,number]>={
      idleFrames:[30,7200],objectiveGap:[60,100000],blockedWindow:[1,7200],
      blockedThreshold:[1,100],faultWindow:[1,7200],faultThreshold:[1,100],
      phaseFlipWindow:[1,7200],phaseFlipThreshold:[2,100]};
    for(const key of Object.keys(bounds) as (keyof WorkshopPacingConfig)[]){
      const [lo,hi]=bounds[key];if(!wpInt(result[key],lo,hi))
        throw new Error(`Pacing ${key} must be an integer in ${lo}–${hi}.`);
    }
    return result;
  }
  function wpEventKind(value:string|undefined):WorkshopPacingMilestone['kind']|null {
    if(value==='collect')return 'fragment';
    if(value==='relay')return 'relay';
    if(value==='echo-set')return 'echo';
    if(value==='shift')return 'shift';
    if(value==='death')return 'death';
    if(value==='win'||value==='next')return 'win';
    return null;
  }
  const wpObjective=(kind:WorkshopPacingMilestone['kind'])=>kind==='fragment'||kind==='relay'||kind==='echo';
  const wpActivity=(input:WorkshopObservationInput)=>
    input.left||input.right||input.jump?'moving':input.shift||input.echo||input.select!==undefined?'transition':'idle';
  function wpQuantize(frame:number,points:WorkshopObservationPoint[]):WorkshopObservationPoint {
    let lo=0,hi=points.length-1;
    while(lo<hi){const mid=(lo+hi+1)>>>1;if(points[mid].frame<=frame)lo=mid;else hi=mid-1;}
    return points[lo];
  }
  function wpNearbyEvents(events:number[],at:number,window:number):number[] {
    const lower=at-window+1;return events.filter(f=>f>=lower&&f<=at);
  }
  /** Derive activity from every recorded input, not just sparse sampled coordinates.
   * Event milestones come only from captured event frames. Never interpolate them. */
  export function analyzeWorkshopPacing(raw:WorkshopObservationRecord,
    config:Partial<WorkshopPacingConfig>={}):WorkshopPacingReport {
    const obs=validateWorkshopObservation(raw),cfg=workshopPacingConfig(config);
    const points=obs.points,inputs=obs.inputs,friction:WorkshopPacingFriction[]=[],warnings:string[]=[];
    const markers:WorkshopPacingMilestone[]=[{kind:'spawn',frame:0,seconds:0,
      reality:points[0].reality,fragments:0,relays:0,faults:0,note:'Observed spawn sample'}];
    const eventFrames:{shift:number[];blocked:number[];death:number[]}={shift:[],blocked:[],death:[]};
    const framesWithEvents=new Map<number,string>();
    for(const point of points){
      if(!point.event)continue;
      framesWithEvents.set(point.frame,point.event);
      if(point.event==='shift')eventFrames.shift.push(point.frame);
      if(point.event==='blocked')eventFrames.blocked.push(point.frame);
      if(point.event==='death')eventFrames.death.push(point.frame);
      const kind=wpEventKind(point.event);
      if(kind)markers.push({kind,frame:point.frame,seconds:wpRound(point.frame*STEP),
        reality:point.reality,fragments:point.collected,relays:point.relays,faults:point.deaths,
        note:`Observed event ${point.event}`});
    }
    const addFriction=(type:WorkshopPacingFriction['type'],from:number,to:number,
      severity:WorkshopPacingFriction['severity'],observed:number,explanation:string)=>{
      if(friction.some(x=>x.type===type&&from<=x.to&&to>=x.from))return;
      friction.push({type,from,to,severity,observed,explanation});
    };
    // Store bounded, semantically meaningful segments. Repeated identical input
    // patterns are aggregated, avoiding one object per simulation frame in exports.
    const intervals:WorkshopPacingInterval[]=[];
    const timeline:WorkshopPacingReport['timeline']=[];
    let start=1,lastActivity:'idle'|'moving'|'blocked'|'transition'='idle';
    let priorReality=points[0].reality,segmentInputs=0,segmentShifts=0,segmentBlocked=0,segmentFaults=0;
    let idleStart=0,longestIdle=0,continuousIdle=0;
    const flush=(end:number)=>{
      if(end<start)return;
      const frames=end-start+1;
      intervals.push({start,end,frames,seconds:wpRound(frames*STEP),
        dominantReality:priorReality,activity:lastActivity,inputs:segmentInputs,
        shifts:segmentShifts,collisions:segmentBlocked,faults:segmentFaults,
        reason:lastActivity==='blocked'?'Observed blocked shift':lastActivity==='transition'?
          'Input or phase transition':lastActivity==='moving'?'Movement input':'No movement input'});
    };
    for(let f=1;f<=obs.frames;f++){
      const input=inputs[f-1],point=wpQuantize(f,points),event=framesWithEvents.get(f);
      const reality=point.reality;
      const activity=event==='blocked'?'blocked':wpActivity(input);
      if(f===1){start=1;lastActivity=activity;priorReality=reality;}
      else if(activity!==lastActivity||reality!==priorReality||
        f-start>=600){flush(f-1);start=f;lastActivity=activity;priorReality=reality;
        segmentInputs=0;segmentShifts=0;segmentBlocked=0;segmentFaults=0;}
      if(activity==='moving')segmentInputs++;
      if(event==='shift')segmentShifts++;
      if(event==='blocked')segmentBlocked++;
      if(event==='death')segmentFaults++;
      if(activity==='idle'){
        if(!continuousIdle)idleStart=f;
        continuousIdle++;longestIdle=Math.max(longestIdle,continuousIdle);
      }else if(continuousIdle){
        if(continuousIdle>=cfg.idleFrames)addFriction('long-idle',idleStart,f-1,'notice',continuousIdle,
          `No movement or action input was observed for ${continuousIdle} fixed steps.`);
        continuousIdle=0;
      }
      if(event==='blocked'){
        const recent=wpNearbyEvents(eventFrames.blocked,f,cfg.blockedWindow);
        if(recent.length>=cfg.blockedThreshold)addFriction('blocked-shifts',recent[0],f,'review',recent.length,
          'Multiple destination-phase overlaps were observed in a short window.');
      }
      if(event==='death'){
        const recent=wpNearbyEvents(eventFrames.death,f,cfg.faultWindow);
        if(recent.length>=cfg.faultThreshold)addFriction('repeated-faults',recent[0],f,'review',recent.length,
          'Repeated faults occurred close together; inspect nearby geometry.');
      }
      if(event==='shift'){
        const recent=wpNearbyEvents(eventFrames.shift,f,cfg.phaseFlipWindow);
        if(recent.length>=cfg.phaseFlipThreshold)addFriction('rapid-phase-flips',recent[0],f,'notice',recent.length,
          'Several phase changes occurred within a short interval.');
      }
      if(f===1||f%120===0||event)timeline.push({frames:f,reality,activity:event||activity});
    }
    if(obs.frames)flush(obs.frames);
    if(continuousIdle>=cfg.idleFrames)addFriction('long-idle',idleStart,obs.frames,'notice',continuousIdle,
      `No input observed for ${continuousIdle} ending fixed steps.`);
    const objectiveMarkers=markers.filter(m=>wpObjective(m.kind));
    const objectiveFrames=objectiveMarkers.map(m=>m.frame);
    const boundaries=[0,...objectiveFrames,obs.frames];
    let longestObjectiveGap=0;
    for(let i=1;i<boundaries.length;i++){
      const gap=boundaries[i]-boundaries[i-1];
      longestObjectiveGap=Math.max(gap,longestObjectiveGap);
      if(gap>=cfg.objectiveGap&&obs.frames>0)addFriction('long-objective-gap',boundaries[i-1],boundaries[i],
        'review',gap,'A long interval occurred without a recorded objective milestone.');
    }
    if(!obs.finished&&obs.frames)addFriction('no-completion',0,obs.frames,'notice',obs.frames,
      'This observation has no witnessed sandbox completion. It may be a partial playtest.');
    if(obs.sampling>1)warnings.push('Positions and reality between samples are approximate; event frames are exact.');
    if(!obs.frames)warnings.push('No gameplay frames were recorded.');
    if(!obs.finished)warnings.push('No complete room solution is evidenced by this observation.');
    if(obs.points[obs.points.length-1].frame<obs.frames)
      warnings.push('The final location was not sampled; do not infer the end position.');
    if(obs.summary.eventCounts.collect!==undefined&&
      obs.summary.eventCounts.collect!==markers.filter(m=>m.kind==='fragment').length)
      warnings.push('Declared collection count and sparse event samples differ; investigate capture settings.');
    return {format:WORKSHOP_PACING_FORMAT,schema:1,room:obs.room,frames:obs.frames,
      seconds:wpRound(obs.frames*STEP),sampleEvery:obs.sampling,finished:obs.finished,
      milestones:markers,intervals,friction,timeline,
      timeToFirstObjective:objectiveFrames.length?wpRound(objectiveFrames[0]*STEP):null,
      longestObjectiveGap,longestIdle,objectiveCount:objectiveMarkers.length,warnings};
  }
  export function validateWorkshopPacingReport(raw:unknown):WorkshopPacingReport {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Pacing report must be an object.');
    const r=raw as WorkshopPacingReport;
    if(r.format!==WORKSHOP_PACING_FORMAT||r.schema!==1||typeof r.room!=='string'||
      !r.room.trim()||r.room.length>128||!wpInt(r.frames,0,200000)||
      !wpNum(r.seconds)||r.seconds<0||!wpInt(r.sampleEvery,1,120)||
      typeof r.finished!=='boolean'||!Array.isArray(r.milestones)||
      !Array.isArray(r.intervals)||!Array.isArray(r.friction)||!Array.isArray(r.timeline)||
      !wpInt(r.longestIdle,0,r.frames)||!wpInt(r.longestObjectiveGap,0,r.frames)||
      !wpInt(r.objectiveCount,0,r.frames+1)||!Array.isArray(r.warnings))
      throw new Error('Pacing report metadata is invalid.');
    let prior=-1;
    for(const m of r.milestones){
      if(!m||!['spawn','fragment','relay','echo','shift','death','win'].includes(m.kind)||
        !wpInt(m.frame,0,r.frames)||m.frame<prior||!wpNum(m.seconds)||
        ![0,1,2].includes(m.reality)||!wpInt(m.fragments,0,240)||
        !wpInt(m.relays,0,240)||!wpInt(m.faults,0,200000)||
        typeof m.note!=='string'||m.note.length>200)
        throw new Error('Pacing report contains an invalid event marker.');
      prior=m.frame;
    }
    for(const interval of r.intervals){
      if(!interval||!wpInt(interval.start,1,r.frames)||!wpInt(interval.end,interval.start,r.frames)||
        interval.frames!==interval.end-interval.start+1||
        ![0,1,2].includes(interval.dominantReality)||
        !['idle','moving','blocked','transition'].includes(interval.activity)||
        !wpInt(interval.inputs,0,interval.frames)||
        !wpInt(interval.shifts,0,interval.frames)||
        !wpInt(interval.collisions,0,interval.frames)||!wpInt(interval.faults,0,interval.frames))
        throw new Error('Invalid pacing interval.');
    }
    for(const f of r.friction){
      if(!f||!wpInt(f.from,0,r.frames)||!wpInt(f.to,f.from,r.frames)||
        !['blocked-shifts','repeated-faults','long-idle','rapid-phase-flips',
          'long-objective-gap','no-completion'].includes(f.type)||
        !['notice','review'].includes(f.severity)||!wpInt(f.observed,0,200000)||
        typeof f.explanation!=='string'||f.explanation.length>300)
        throw new Error('Invalid pacing review finding.');
    }
    if(r.timeToFirstObjective!==null&&(!wpNum(r.timeToFirstObjective)||
      r.timeToFirstObjective<0))throw new Error('Invalid time to first objective.');
    return wpCopy(r);
  }
  export function encodeWorkshopPacingReport(report:WorkshopPacingReport):string {
    const json=JSON.stringify(validateWorkshopPacingReport(report),null,2)+'\n';
    if(json.length>wpBytes)throw new Error('Pacing report exceeds 1 MiB.');
    return json;
  }
  export function decodeWorkshopPacingReport(text:string):WorkshopPacingReport {
    if(typeof text!=='string'||!text||text.length>wpBytes)throw new Error('Pacing report exceeds 1 MiB.');
    let raw:unknown;try{raw=JSON.parse(text);}catch{throw new Error('Pacing report JSON cannot be parsed.');}
    return validateWorkshopPacingReport(raw);
  }
  export function compareWorkshopPacing(a:WorkshopPacingReport,b:WorkshopPacingReport):WorkshopPacingComparison {
    const x=validateWorkshopPacingReport(a),y=validateWorkshopPacingReport(b);
    if(x.room!==y.room)throw new Error('Only observations of the same room may be compared.');
    const objectiveDelta=y.objectiveCount-x.objectiveCount;
    const idleDelta=y.longestIdle-x.longestIdle;
    const frictionDelta=y.friction.length-x.friction.length;
    const observations=[`B minus A: ${y.frames-x.frames} fixed steps, ${objectiveDelta} observed objectives, `+
      `${idleDelta} steps longest idle, ${frictionDelta} review findings.`];
    if(x.finished!==y.finished)observations.push('Sandbox completion differs between attempts; inspect both recordings.');
    if(x.sampleEvery!==y.sampleEvery)observations.push('Sampling intervals differ, so intermediate positions cannot be compared precisely.');
    if(x.objectiveCount!==y.objectiveCount)observations.push('Different objective counts make timing comparisons contextual rather than causal.');
    return {room:x.room,compatible:x.sampleEvery===y.sampleEvery,
      aFrames:x.frames,bFrames:y.frames,objectiveDelta,idleDelta,frictionDelta,
      completionChanged:x.finished!==y.finished,observations};
  }
  export function workshopPacingReportText(report:WorkshopPacingReport):string {
    const r=validateWorkshopPacingReport(report);
    const lines=[`Pacing review · ${r.room}`,`${r.frames} fixed steps · ${r.seconds.toFixed(2)}s · `+
      `${r.finished?'observed sandbox completion':'no observed completion'}`,
      `Objective milestones ${r.objectiveCount}; first ${r.timeToFirstObjective===null?'none':r.timeToFirstObjective.toFixed(2)+'s'}.`,
      `Longest objective gap ${r.longestObjectiveGap} steps; longest input idle ${r.longestIdle} steps.`,
      `${r.friction.length} advisory observations:`];
    lines.push(...r.friction.map(f=>`[${f.severity}] ${f.type} ${f.from}–${f.to}: ${f.explanation}`));
    lines.push(...r.warnings.map(w=>'Caution: '+w));
    lines.push('Pacing is observational; input inactivity is not proof of player confusion.');
    return lines.join('\n');
  }
}
