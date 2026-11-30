namespace SV {
  /** Repeatable, sampled diagnostics for animated machines in player-created rooms. */
  export type WorkshopTimingWindow={start:number;end:number;duration:number;
    status:'blocked'|'clear';machineIndices:number[]};
  export type WorkshopMachineSample={time:number;x:number;y:number;
    vx:number;vy:number;displacement:number;blocked:boolean};
  export type WorkshopMachineInspection={index:number;kind:Machine['kind'];axis:Machine['axis'];
    range:Rect;period:number;start:Rect;end:Rect;peakSpeed:number;meanSpeed:number;
    timeToMaximum:number;timeToMinimum:number;stationaryTime:number;
    closeToRegion:boolean;regionBlockFraction:number;samples:WorkshopMachineSample[];
    issues:string[]};
  export type WorkshopTimingInspection={room:string;region:Rect;horizon:number;
    timestep:number;samples:number;blockedFraction:number;clearFraction:number;
    longestClear:number;longestBlocked:number;windows:WorkshopTimingWindow[];
    machines:WorkshopMachineInspection[];valid:boolean;warnings:string[];
    explanation:string};
  export type WorkshopTimingOptions={horizon?:number;timestep?:number;maxSamples?:number;
    includePlatforms?:boolean;phase?:Reality};
  const wtimeValid=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
  const wtimeRect=(r:Rect)=>[r.x,r.y,r.w,r.h].every(wtimeValid)&&r.w>0&&r.h>0;
  const wtimeCopy=<T>(r:T):T=>JSON.parse(JSON.stringify(r)) as T;
  const wtimeActive=(s:Solid,phase:Reality)=>((s.mask??7)&(1<<phase))!==0;
  const wtimeRectAt=(m:Machine,t:number):Rect=>{const at=workshopMachineAt(m,t);return {x:at.x,y:at.y,w:m.w,h:m.h};};
  const wtimeOverlap=(a:Rect,b:Rect)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const wtimeMachine=(m:Machine):boolean=>wtimeRect(m)&&(m.axis==='x'||m.axis==='y')&&
    (m.kind==='laser'||m.kind==='platform')&&wtimeValid(m.distance)&&m.distance>=0&&m.distance<=960&&
    wtimeValid(m.period)&&m.period>=.1&&m.period<=120&&wtimeValid(m.phase)&&Math.abs(m.phase)<=1000;
  const wtimeStep=(m:Machine,time:number)=>{
    const angle=2*Math.PI*(time/m.period+m.phase);
    const d=m.distance*(.5-.5*Math.cos(angle));
    const speed=m.distance*Math.PI/m.period*Math.sin(angle);
    return {angle,d,speed};
  };
  export function workshopMachineAt(machine:Machine,time:number):WorkshopMachineSample {
    if(!wtimeMachine(machine)||!wtimeValid(time)||time<0||time>86400)
      throw new Error('Machine and sample time must be finite and within playtest limits.');
    const position=wtimeStep(machine,time);
    return {time,x:machine.x+(machine.axis==='x'?position.d:0),
      y:machine.y+(machine.axis==='y'?position.d:0),
      vx:machine.axis==='x'?position.speed:0,
      vy:machine.axis==='y'?position.speed:0,
      displacement:position.d,blocked:false};
  }
  /** Exact sweep rectangle. Unlike sampled positions, this is a safe bound. */
  export function workshopMachineEnvelope(machine:Machine):Rect {
    if(!wtimeMachine(machine))throw new Error('Invalid animated machine.');
    return {x:machine.x,y:machine.y,
      w:machine.w+(machine.axis==='x'?machine.distance:0),
      h:machine.h+(machine.axis==='y'?machine.distance:0)};
  }
  /** Sample count is explicit, preventing accidentally unbounded analysis. */
  function wtimeOptions(options:WorkshopTimingOptions={}){
    const horizon=options.horizon??12,timestep=options.timestep??(1/60),maxSamples=options.maxSamples??1500;
    if(!wtimeValid(horizon)||horizon<=0||horizon>120||!wtimeValid(timestep)||timestep<=0||timestep>2||
      !Number.isSafeInteger(maxSamples)||maxSamples<2||maxSamples>20000||
      (options.phase!==undefined&&![0,1,2].includes(options.phase)))
      throw new Error('Timing analysis settings are invalid or exceed the sampling budget.');
    const count=Math.ceil(horizon/timestep);
    if(count>maxSamples)throw new Error('Requested timing resolution exceeds the sample budget.');
    return {horizon,timestep,count,phase:options.phase??0,includePlatforms:options.includePlatforms??false};
  }
  export function inspectWorkshopMachine(machine:Machine,index:number,region:Rect,
    options:WorkshopTimingOptions={}):WorkshopMachineInspection {
    if(!wtimeRect(region))throw new Error('Target region must have finite positive bounds.');
    if(!wtimeMachine(machine)||!Number.isSafeInteger(index)||index<0)
      throw new Error('Invalid machine selection.');
    const settings=wtimeOptions(options);
    const range=workshopMachineEnvelope(machine),start=wtimeRectAt(machine,0);
    const end=wtimeRectAt(machine,machine.period);
    const samples:WorkshopMachineSample[]=[];
    let blocked=0,totalSpeed=0,stationary=0;
    let peakSpeed=0,tMax=0,tMin=0,bestMax=-Infinity,bestMin=Infinity;
    for(let index=0;index<=settings.count;index++){
      const time=Math.min(index*settings.timestep,settings.horizon),value=workshopMachineAt(machine,time);
      const body={x:value.x,y:value.y,w:machine.w,h:machine.h};
      value.blocked=wtimeOverlap(region,body);
      const speed=Math.hypot(value.vx,value.vy);
      totalSpeed+=speed;peakSpeed=Math.max(peakSpeed,speed);
      if(speed<=.01)stationary++;
      if(value.displacement>bestMax){bestMax=value.displacement;tMax=time;}
      if(value.displacement<bestMin){bestMin=value.displacement;tMin=time;}
      if(value.blocked)blocked++;
      samples.push(value);
    }
    const warnings:string[]=[];
    if(machine.distance===0)warnings.push('Machine is stationary despite having a motion definition.');
    if(!wtimeOverlap(region,range))warnings.push('Swept machine envelope does not intersect the inspected corridor.');
    if(machine.kind==='platform')warnings.push('Platform movement affects support and carrying; this static scan only measures shape overlap.');
    if(machine.period<settings.timestep*2)warnings.push('Sampling is too coarse to characterize this machine period.');
    return {index,kind:machine.kind,axis:machine.axis,range,start,end,period:machine.period,
      peakSpeed,meanSpeed:totalSpeed/samples.length,timeToMaximum:tMax,timeToMinimum:tMin,
      stationaryTime:stationary*settings.horizon/samples.length,
      closeToRegion:wtimeOverlap(region,range),regionBlockFraction:blocked/samples.length,
      samples,issues:warnings};
  }
  function wtimeWindows(blocked:boolean[],machines:number[][],horizon:number,step:number):WorkshopTimingWindow[] {
    if(!blocked.length)return [];
    const out:WorkshopTimingWindow[]=[];
    let state=blocked[0],start=0,ids=new Set(machines[0]);
    const append=(end:number)=>{
      out.push({start,end,duration:Math.max(0,end-start),status:state?'blocked':'clear',
        machineIndices:[...ids].sort((a,b)=>a-b)});
    };
    for(let i=1;i<blocked.length;i++){
      if(state!==blocked[i]){
        append(Math.min(i*step,horizon));start=Math.min(i*step,horizon);
        state=blocked[i];ids=new Set(machines[i]);
      }else for(const id of machines[i])ids.add(id);
    }
    append(horizon);
    return out.filter(x=>x.duration>0);
  }
  export function inspectWorkshopTiming(room:Room,region:Rect,
    options:WorkshopTimingOptions={}):WorkshopTimingInspection {
    const settings=wtimeOptions(options);
    if(!wtimeRect(region)||region.x<0||region.y<0||region.x+region.w>W||region.y+region.h>H)
      throw new Error('Analysis corridor must fit within the game field.');
    if(!Array.isArray(room.machines)||room.machines.length>240||room.machines.some(m=>!wtimeMachine(m)))
      throw new Error('Room machine list is malformed or too large.');
    const included=room.machines.map((m,index)=>({m,index})).filter(({m})=>
      settings.includePlatforms||m.kind==='laser');
    const machines=included.map(({m,index})=>inspectWorkshopMachine(m,index,region,settings));
    const flags:boolean[]=[],ids:number[][]=[];
    for(let i=0;i<settings.count;i++){
      const t=(i+.5)*settings.horizon/settings.count;
      const active:number[]=[];
      for(const {m,index} of included){
        const body=wtimeRectAt(m,t);
        if(wtimeOverlap(body,region))active.push(index);
      }
      ids.push(active);flags.push(active.length>0);
    }
    const windows=wtimeWindows(flags,ids,settings.horizon,settings.horizon/settings.count);
    const blocked=flags.filter(Boolean).length;
    const warnings:string[]=[];
    if(settings.phase===2)warnings.push('In Chrono, machine movement freezes at its current phase; this chart assumes unfrozen progression.');
    if(included.length===0)warnings.push('No laser scanners in this room or platform inspection is disabled.');
    if(settings.timestep>1/30)warnings.push('Coarse sampling can miss short unsafe intervals.');
    if(included.length>20)warnings.push('Many simultaneous machines make safe intervals sensitive to timing.');
    if(region.y>H-45)warnings.push('This corridor is near the floor; validate against actual player standing height.');
    if(room.hazards?.some(h=>wtimeOverlap(h,region)))warnings.push('The inspected corridor overlaps a static hazard omitted from machine timing.');
    if(room.solids?.some(s=>wtimeActive(s,settings.phase)&&wtimeOverlap(s,region)))
      warnings.push('The inspected corridor overlaps an active solid; machine safety alone does not imply traversability.');
    const clear=windows.filter(x=>x.status==='clear').reduce((m,w)=>Math.max(m,w.duration),0);
    const unsafe=windows.filter(x=>x.status==='blocked').reduce((m,w)=>Math.max(m,w.duration),0);
    const fraction=blocked/settings.count;
    return {room:room.name,region:wtimeCopy(region),horizon:settings.horizon,
      timestep:settings.horizon/settings.count,samples:settings.count,
      blockedFraction:fraction,clearFraction:1-fraction,longestClear:clear,longestBlocked:unsafe,
      windows,machines,valid:warnings.every(w=>!w.includes('malformed')),
      warnings,explanation:'This is sampled geometry, not a collision-free trajectory or a puzzle solution. '+
        'Player acceleration, input, gravity, moving-platform support and real shift timing remain unmodeled.'};
  }
  export function workshopTimingText(inspection:WorkshopTimingInspection):string {
    const lines=[`${inspection.room}: ${inspection.machines.length} inspected machines over `+
      `${inspection.horizon.toFixed(2)} seconds at ${inspection.samples} samples.`,
      `Corridor blocked in ${(100*inspection.blockedFraction).toFixed(1)}% of snapshots. `+
      `Longest sampled clear interval: ${inspection.longestClear.toFixed(2)} seconds.`,inspection.explanation];
    for(const win of inspection.windows.slice(0,40))lines.push(
      `${win.start.toFixed(2)}–${win.end.toFixed(2)}s: ${win.status} `+
      `${win.machineIndices.length?'by '+win.machineIndices.map(i=>'machine '+(i+1)).join(', '):''}`);
    if(inspection.windows.length>40)lines.push(`... ${inspection.windows.length-40} further timing segments omitted.`);
    for(const m of inspection.machines)lines.push(`Machine ${m.index+1} (${m.kind}): `+
      `${m.axis==='x'?'horizontal':'vertical'} sweep, ${m.period.toFixed(2)}s period, `+
      `maximum speed ${m.peakSpeed.toFixed(1)}px/s, overlaps corridor in `+
      `${(100*m.regionBlockFraction).toFixed(1)}% of snapshots.`);
    for(const warning of inspection.warnings)lines.push('Review: '+warning);
    return lines.join('\n');
  }
  /** Tiny timeline cells for accessible text and machine-safety snapshots. */
  export function workshopTimingStrip(inspection:WorkshopTimingInspection,width=64):string {
    if(!Number.isSafeInteger(width)||width<4||width>240)throw new Error('Strip width must be 4–240 columns.');
    const parts:string[]=[];
    for(let column=0;column<width;column++){
      const begin=column/width*inspection.horizon,end=(column+1)/width*inspection.horizon;
      const overlapping=inspection.windows.filter(w=>w.start<end&&w.end>begin);
      const danger=overlapping.reduce((sum,w)=>sum+(w.status==='blocked'?Math.max(0,Math.min(end,w.end)-Math.max(begin,w.start)):0),0);
      const amount=danger/(end-begin);
      parts.push(amount>.75?'█':amount>.25?'▒':amount>0?'░':'·');
    }
    return parts.join('');
  }
  export function workshopTimingCompare(a:WorkshopTimingInspection,b:WorkshopTimingInspection){
    if(a.room!==b.room||a.horizon!==b.horizon||a.samples!==b.samples)
      throw new Error('Timing inspections must use the same room and sampling configuration.');
    return {changeInBlockedFraction:b.blockedFraction-a.blockedFraction,
      changeInLongestClear:b.longestClear-a.longestClear,
      gainedClearIntervals:b.windows.filter(w=>w.status==='clear').length-a.windows.filter(w=>w.status==='clear').length,
      note:'Sampled timing difference only. Compare with real playtest evidence.'};
  }
}
