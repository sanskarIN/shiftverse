namespace SV {
  /** Reviews a *semantic* input trace, not physical keyboard/gamepad hardware.
   * The recorder has already combined input sources; their identity is unknown. */
  export const WORKSHOP_INPUT_AUDIT_FORMAT='shiftverse-workshop-input-audit';
  export type WorkshopInputAction='left'|'right'|'jump'|'shift'|'echo'|'select-prime'|
    'select-inverse'|'select-chrono';
  export type WorkshopInputIssueType='opposite-directions'|'ambiguous-phase-change'|
    'held-one-shot'|'unwitnessed-reality'|'unwitnessed-echo'|'unwitnessed-chrono'|
    'missing-jump'|'unobserved-activation'|'long-no-input'|'sustained-direction';
  export type WorkshopInputIssue={type:WorkshopInputIssueType;first:number;last:number;
    frames:number;severity:'info'|'review';explanation:string};
  export type WorkshopInputActionStat={action:WorkshopInputAction;downFrames:number;
    pressEdges:number;longestHold:number;firstPress:number|null};
  export type WorkshopInputWindow={from:number;to:number;duration:number;
    actionFrames:number;totalPresses:number;oppositeFrames:number;realitySelections:number;
    observedReality:Reality|null};
  export type WorkshopInputAuditConfig={holdWarning:number;inactiveWarning:number;
    sustainedDirection:number;windowFrames:number;limitIssues:number};
  export type WorkshopInputAudit={format:typeof WORKSHOP_INPUT_AUDIT_FORMAT;schema:1;
    room:string;frames:number;seconds:number;sampleEvery:number;
    stats:WorkshopInputActionStat[];windows:WorkshopInputWindow[];
    issues:WorkshopInputIssue[];observedRealities:Reality[];
    observedEvents:Record<string,number>;requiredSignals:string[];
    inputCoverage:number;sourceDescription:string;limitations:string[]};
  export type WorkshopInputComparison={room:string;frameDelta:number;
    coverageDelta:number;pressChanges:{action:WorkshopInputAction;delta:number}[];
    issuesAdded:string[];issuesRemoved:string[];notes:string[]};
  const wiActions:WorkshopInputAction[]=['left','right','jump','shift','echo',
    'select-prime','select-inverse','select-chrono'];
  const wiCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wiInt=(n:unknown,min:number,max:number)=>typeof n==='number'&&
    Number.isSafeInteger(n)&&n>=min&&n<=max;
  const wiFinite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
  const wiConfigDefault:WorkshopInputAuditConfig={holdWarning:120,inactiveWarning:900,
    sustainedDirection:1440,windowFrames:600,limitIssues:100};
  export function workshopInputAuditConfig(value:Partial<WorkshopInputAuditConfig>={}):WorkshopInputAuditConfig {
    if(!value||typeof value!=='object'||Array.isArray(value))
      throw new Error('Input audit settings must be an object.');
    const c={...wiConfigDefault,...value};
    for(const key of ['holdWarning','inactiveWarning','sustainedDirection','windowFrames'] as const){
      if(!wiInt(c[key],10,200000))throw new Error(`Input audit ${key} must be a positive step count.`);
    }
    if(!wiInt(c.limitIssues,1,500))throw new Error('Input audit issue limit must be 1–500.');
    return c;
  }
  function wiHeld(input:WorkshopObservationInput,action:WorkshopInputAction):boolean {
    switch(action){
      case 'left':return input.left;
      case 'right':return input.right;
      case 'jump':return input.jump;
      case 'shift':return input.shift;
      case 'echo':return input.echo;
      case 'select-prime':return input.select===0;
      case 'select-inverse':return input.select===1;
      case 'select-chrono':return input.select===2;
    }
  }
  function wiSignals(room:Room):string[]{
    const required=['movement','reality switching'];
    if(room.solids.some(s=>s.y>40&&s.y<500)||room.hazards.length||
      room.machines.some(m=>m.kind==='platform'))required.push('jump movement');
    if(room.shards.some(s=>s.reality===1)||room.relays?.some(r=>r.reality===1)||
      room.plates?.some(p=>p.reality===1))required.push('Inverse reality');
    if(room.shards.some(s=>s.reality===2)||room.relays?.some(r=>r.reality===2)||
      room.plates?.some(p=>p.reality===2))required.push('Chrono reality');
    if((room.machines??[]).length)required.push('machinery timing');
    if((room.plates??[]).length)required.push('phase echo');
    if((room.relays??[]).length)required.push('relay activation');
    return required;
  }
  /** Treat observations as evidence only for the recorded attempt. A missing key
   * press is not automatically a missing feature or a broken input device. */
  export function analyzeWorkshopInputTrace(observation:WorkshopObservationRecord,room:Room,
    options:Partial<WorkshopInputAuditConfig>={}):WorkshopInputAudit {
    const record=validateWorkshopObservation(observation),cfg=workshopInputAuditConfig(options);
    if(record.room!==room.name)throw new Error('Input trace belongs to a different room.');
    const stats=wiActions.map(action=>({action,downFrames:0,pressEdges:0,
      longestHold:0,firstPress:null as number|null}));
    const currentHold=wiActions.map(()=>0),active=wiActions.map(()=>false);
    const issues:WorkshopInputIssue[]=[];
    const add=(type:WorkshopInputIssueType,from:number,to:number,
      severity:WorkshopInputIssue['severity'],explanation:string)=>{
      if(issues.length>=cfg.limitIssues)return;
      const prior=issues[issues.length-1];
      if(prior?.type===type&&from<=prior.last+1){
        prior.last=Math.max(prior.last,to);prior.frames=prior.last-prior.first+1;return;
      }
      issues.push({type,first:from,last:to,frames:to-from+1,severity,explanation});
    };
    const windows:WorkshopInputWindow[]=[];
    let windowStart=1,windowActions=0,windowPresses=0,windowOpposite=0,windowSelect=0;
    let activeFrames=0,lastAny=0,idleLength=0,oppositeSince=0;
    let leftHold=0,rightHold=0;
    const flush=(last:number)=>{
      if(last<windowStart)return;
      const sampled=record.points.filter(p=>p.frame>=windowStart&&p.frame<=last);
      const phase=sampled.length?sampled[sampled.length-1].reality:null;
      windows.push({from:windowStart,to:last,duration:last-windowStart+1,
        actionFrames:windowActions,totalPresses:windowPresses,
        oppositeFrames:windowOpposite,realitySelections:windowSelect,observedReality:phase});
      windowStart=last+1;windowActions=0;windowPresses=0;windowOpposite=0;windowSelect=0;
    };
    for(let frame=1;frame<=record.frames;frame++){
      const input=record.inputs[frame-1];
      const any=wiActions.some(action=>wiHeld(input,action));
      if(any){lastAny=frame;activeFrames++;windowActions++;idleLength=0;}
      else{
        idleLength++;
        if(idleLength===cfg.inactiveWarning)add('long-no-input',frame-cfg.inactiveWarning+1,
          frame,'info','The recorded attempt contains a long interval without semantic input.');
      }
      for(let idx=0;idx<wiActions.length;idx++){
        const held=wiHeld(input,wiActions[idx]);
        if(held){
          stats[idx].downFrames++;
          currentHold[idx]++;
          stats[idx].longestHold=Math.max(stats[idx].longestHold,currentHold[idx]);
          if(!active[idx]){
            stats[idx].pressEdges++;windowPresses++;
            stats[idx].firstPress??=frame;
            if(idx>=5)windowSelect++;
          }
          if((idx===2||idx===3||idx===4)&&currentHold[idx]===cfg.holdWarning){
            add('held-one-shot',frame-cfg.holdWarning+1,frame,'info',
              `${wiActions[idx]} was continuously held; only the initial edge may activate.`);
          }
        }else currentHold[idx]=0;
        active[idx]=held;
      }
      if(input.left&&input.right){
        windowOpposite++;
        if(!oppositeSince)oppositeSince=frame;
      }else if(oppositeSince){
        add('opposite-directions',oppositeSince,frame-1,'review',
          'Left and right were held simultaneously; resulting movement is ambiguous.');
        oppositeSince=0;
      }
      if(input.shift&&input.select!==undefined)add('ambiguous-phase-change',frame,frame,
        'review','Cycle and direct reality selection were requested in the same simulation step.');
      leftHold=input.left?leftHold+1:0;
      rightHold=input.right?rightHold+1:0;
      if(leftHold===cfg.sustainedDirection||rightHold===cfg.sustainedDirection)
        add('sustained-direction',frame-cfg.sustainedDirection+1,frame,'info',
          'One direction was held for a long period; verify whether the player was stuck.');
      if(frame%cfg.windowFrames===0)flush(frame);
    }
    flush(record.frames);
    if(oppositeSince)add('opposite-directions',oppositeSince,record.frames,'review',
      'Left and right remained held together at the end of recording.');
    if(idleLength>=cfg.inactiveWarning&&lastAny<record.frames-cfg.inactiveWarning)
      add('long-no-input',lastAny+1,record.frames,'info',
        'The observation ended with a long period without semantic input.');
    const observedRealities=[...new Set(record.points.map(p=>p.reality))].sort() as Reality[];
    const events:Record<string,number>={};
    for(const p of record.points){if(p.event)events[p.event]=(events[p.event]??0)+1;}
    const action=(name:WorkshopInputAction)=>stats[wiActions.indexOf(name)];
    const requirements=wiSignals(room);
    const used=(name:string):boolean=>{
      switch(name){
        case 'movement':return action('left').pressEdges+action('right').pressEdges>0;
        case 'reality switching':return action('shift').pressEdges+
          action('select-prime').pressEdges+action('select-inverse').pressEdges+
          action('select-chrono').pressEdges>0;
        case 'jump movement':return action('jump').pressEdges>0;
        case 'Inverse reality':return observedRealities.includes(1);
        case 'Chrono reality':return observedRealities.includes(2);
        case 'machinery timing':return true; // Environmental mechanics are observed, not keyboard actions.
        case 'phase echo':return action('echo').pressEdges>0;
        case 'relay activation':return (events.relay??0)>0;
        default:return false;
      }
    };
    for(const signal of requirements.filter(x=>!used(x))){
      const type:WorkshopInputIssueType=signal==='phase echo'?'unwitnessed-echo':
        signal==='Chrono reality'?'unwitnessed-chrono':signal==='jump movement'?'missing-jump':
        signal==='relay activation'?'unobserved-activation':'unwitnessed-reality';
      add(type,0,record.frames,'info',
        `${signal} was not witnessed in this one recording; this does not show the control is unavailable.`);
    }
    const coverage=requirements.length?Math.round(requirements.filter(used).length/
      requirements.length*10000)/10000:1;
    const limitations=['Semantic input has no physical keyboard, gamepad, touch, latency or keycode information.',
      'Event flags are available only at captured sampling frames.',
      'Unwitnessed controls may work correctly; inspect on real keyboard, touch and controllers.',
      'Recorded input is not evidence that a level is generally solvable.'];
    return {format:WORKSHOP_INPUT_AUDIT_FORMAT,schema:1,room:record.room,
      frames:record.frames,seconds:Math.round(record.frames*STEP*1000)/1000,
      sampleEvery:record.sampling,stats,windows,issues,observedRealities,
      observedEvents:events,requiredSignals:requirements,inputCoverage:coverage,
      sourceDescription:`${record.frames} semantic input frames from one local Workshop observation`,limitations};
  }
  export function validateWorkshopInputAudit(raw:unknown):WorkshopInputAudit {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Input audit must be an object.');
    const r=raw as WorkshopInputAudit;
    if(r.format!==WORKSHOP_INPUT_AUDIT_FORMAT||r.schema!==1||typeof r.room!=='string'||
      !r.room.trim()||r.room.length>128||!wiInt(r.frames,0,200000)||
      !wiFinite(r.seconds)||r.seconds<0||!wiInt(r.sampleEvery,1,120)||
      !Array.isArray(r.stats)||r.stats.length!==wiActions.length||
      !Array.isArray(r.issues)||r.issues.length>500||
      !Array.isArray(r.windows)||!Array.isArray(r.observedRealities)||
      !Array.isArray(r.requiredSignals)||!Array.isArray(r.limitations)||
      !wiFinite(r.inputCoverage)||r.inputCoverage<0||r.inputCoverage>1)
      throw new Error('Input audit metadata is invalid.');
    for(let i=0;i<r.stats.length;i++){
      const s=r.stats[i];
      if(!s||s.action!==wiActions[i]||!wiInt(s.downFrames,0,r.frames)||
        !wiInt(s.pressEdges,0,r.frames)||!wiInt(s.longestHold,0,r.frames)||
        (s.firstPress!==null&&!wiInt(s.firstPress,1,r.frames)))
        throw new Error('Input audit action statistics are invalid.');
    }
    for(const issue of r.issues){
      if(!issue||!wiInt(issue.first,0,r.frames)||!wiInt(issue.last,issue.first,r.frames)||
        !['info','review'].includes(issue.severity)||
        !['opposite-directions','ambiguous-phase-change','held-one-shot',
          'unwitnessed-reality','unwitnessed-echo','unwitnessed-chrono',
          'missing-jump','unobserved-activation','long-no-input','sustained-direction'].includes(issue.type)||
        typeof issue.explanation!=='string'||issue.explanation.length>300)
        throw new Error('Input audit contains an invalid issue.');
    }
    for(const w of r.windows){
      if(!w||!wiInt(w.from,1,r.frames)||!wiInt(w.to,w.from,r.frames)||
        w.duration!==w.to-w.from+1||!wiInt(w.actionFrames,0,w.duration)||
        !wiInt(w.totalPresses,0,w.duration*wiActions.length)||
        !wiInt(w.oppositeFrames,0,w.duration)||!wiInt(w.realitySelections,0,w.duration)||
        (w.observedReality!==null&&![0,1,2].includes(w.observedReality)))
        throw new Error('Input audit contains an invalid sampling window.');
    }
    return wiCopy(r);
  }
  export function encodeWorkshopInputAudit(report:WorkshopInputAudit):string {
    const json=JSON.stringify(validateWorkshopInputAudit(report),null,2)+'\n';
    if(json.length>1048576)throw new Error('Input audit exceeds 1 MiB.');
    return json;
  }
  export function decodeWorkshopInputAudit(text:string):WorkshopInputAudit {
    if(typeof text!=='string'||!text||text.length>1048576)throw new Error('Input audit exceeds 1 MiB.');
    let raw:unknown;try{raw=JSON.parse(text);}catch{throw new Error('Input audit JSON cannot be parsed.');}
    return validateWorkshopInputAudit(raw);
  }
  export function compareWorkshopInputAudits(a:WorkshopInputAudit,b:WorkshopInputAudit):WorkshopInputComparison {
    const x=validateWorkshopInputAudit(a),y=validateWorkshopInputAudit(b);
    if(x.room!==y.room)throw new Error('Only traces for the same room may be compared.');
    const left=new Set(x.issues.map(i=>i.type));
    const right=new Set(y.issues.map(i=>i.type));
    return {room:x.room,frameDelta:y.frames-x.frames,
      coverageDelta:Math.round((y.inputCoverage-x.inputCoverage)*10000)/10000,
      pressChanges:wiActions.map((action,i)=>({action,
        delta:y.stats[i].pressEdges-x.stats[i].pressEdges})).filter(x=>x.delta!==0),
      issuesAdded:[...right].filter(v=>!left.has(v)).sort(),
      issuesRemoved:[...left].filter(v=>!right.has(v)).sort(),
      notes:['Action counts are not normalized for playtest duration.',
        'Differences do not establish cause, accessibility or input latency.',
        'Cross-device parity requires actual device-specific testing.']};
  }
  export function workshopInputAuditText(report:WorkshopInputAudit):string {
    const r=validateWorkshopInputAudit(report);
    const lines=[`Recorded input review · ${r.room}`,
      `${r.frames} fixed steps · ${(r.inputCoverage*100).toFixed(1)}% observed required signals.`,
      'Press edges / held frames:'];
    lines.push(...r.stats.map(s=>`- ${s.action}: ${s.pressEdges} edges, ${s.downFrames} held frames`));
    lines.push(`${r.issues.length} observations requiring contextual review:`);
    lines.push(...r.issues.slice(0,50).map(i=>`[${i.severity}] ${i.type} ${i.first}–${i.last}: ${i.explanation}`));
    lines.push(...r.limitations.map(line=>`Limitation: ${line}`));
    return lines.join('\n');
  }
}
