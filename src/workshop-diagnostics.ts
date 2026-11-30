namespace SV {
  export type WorkshopRiskLevel='info'|'warning'|'critical';
  export type WorkshopFindingCode=
    |'collectible-missing'|'unused-reality'|'short-circuit'|'fragment-cluster'
    |'relay-unlinked'|'gate-locked'|'gate-self-lock'|'gate-dependency-cycle'
    |'plate-unlinked'|'hazard-at-spawn'|'hazard-at-exit'|'hazard-on-objective'
    |'moving-laser-sweep'|'moving-platform'|'excessive-threat-density'
    |'insufficient-safe-space'|'machine-chrono'|'portal-proximity'
    |'target-geometrically-disconnected'|'gravity-transition'|'unnecessary-phase'
    |'too-many-simultaneous-goals'|'static-geometry-error'|'phase-echo-necessary'
    |'phase-echo-optional'|'unbalanced-objectives'|'many-phase-walls';
  export type WorkshopFinding={code:WorkshopFindingCode;risk:WorkshopRiskLevel;
    subject:string;message:string;improvement:string;data?:Record<string,number|string|boolean>};
  export type WorkshopDependency={id:string;kind:'relay'|'plate';phase:Reality;
    gateCount:number;reachableBeforeOpen:boolean;possibleSelfLock:boolean;
    blockedTargets:number[]};
  export type WorkshopRiskMap={width:number;height:number;cell:number;columns:number;rows:number;
    values:number[];min:number;max:number;mean:number;byPhase:[number,number,number]};
  export type WorkshopComplexity={
    realityCoverage:number;realityTransitionsLowerBound:number;
    geometryCount:number;collectibles:number;dependencies:number;
    movingThreats:number;movingPlatforms:number;activeHazards:number;
    estimatedInteractionUnits:number;possibleHazardExposure:number;
    geometricTargetReachability:number;geometricTargetCount:number;
    indicativeBand:'introductory'|'intermediate'|'advanced'|'dense';
  };
  export type WorkshopRoomDiagnostic={room:string;ok:boolean;
    geometry:CampaignAudit;connections:ConnectivityReport;
    dependencies:WorkshopDependency[];complexity:WorkshopComplexity;
    findings:WorkshopFinding[];risk:WorkshopRiskMap;description:string};
  export type WorkshopProjectDiagnostic={project:string;
    rooms:WorkshopRoomDiagnostic[];critical:number;warnings:number;
    indicativeComplexity:number;recommendations:string[];ok:boolean};
  export type WorkshopDiagnosticOptions={grid?:number;maxTargets?:number;includeRisk?:boolean};
  const WS_RISK_SIZE=20;
  const wsBox=(p:{x:number;y:number},radius=14):Rect=>({x:p.x-radius,y:p.y-radius,w:radius*2,h:radius*2});
  const wsCenter=(rect:Rect):WorkshopPoint=>({x:rect.x+rect.w/2,y:rect.y+rect.h/2});
  const wsHit=(a:Rect,b:Rect):boolean=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const wsBounds=(rect:Rect):boolean=>[rect.x,rect.y,rect.w,rect.h].every(Number.isFinite)&&rect.w>0&&rect.h>0;
  const wsActive=(mask:number|undefined,p:Reality)=>(((mask??7)&(1<<p))!==0);
  const wsSweep=(m:Machine):Rect=>({x:m.x,y:m.y,
    w:m.w+(m.axis==='x'?m.distance:0),h:m.h+(m.axis==='y'?m.distance:0)});
  const wsArea=(rect:Rect)=>Math.max(0,rect.w)*Math.max(0,rect.h);
  const wsSafeName=(name:string)=>name.trim().slice(0,128);
  const wsRange=(value:number,a:number,b:number)=>Math.max(a,Math.min(value,b));
  const wsPhaseName=(phase:Reality)=>['Prime','Inverse','Chrono'][phase];
  const wsTarget=(p:WorkshopPoint,area:Rect)=>({x:p.x-area.w/2,y:p.y-area.h/2,w:area.w,h:area.h});
  const wsPerReality=(shards:readonly Shard[]):[number,number,number]=>{
    const values:[number,number,number]=[0,0,0];
    for(const s of shards)if(s.reality===0||s.reality===1||s.reality===2)values[s.reality]++;
    return values;
  };
  function wsComplexity(room:Room,connections:ConnectivityReport):WorkshopComplexity {
    const phases=new Set<Reality>([0]);
    const byPhase=wsPerReality(room.shards);
    for(const shard of room.shards)phases.add(shard.reality);
    for(const relay of room.relays??[])phases.add(relay.reality);
    for(const plate of room.plates??[])phases.add(plate.reality);
    const dependencies=(room.relays?.length??0)+(room.plates?.length??0);
    const geometry=room.solids.length+room.hazards.length+room.machines.length+
      (room.gates?.length??0)+(room.plates?.length??0);
    const staticRisk=room.hazards.reduce((sum,hazard)=>sum+wsArea(hazard),0);
    const laserRisk=room.machines.filter(m=>m.kind==='laser').reduce((sum,m)=>sum+wsArea(wsSweep(m)),0);
    const risk=wsRange((staticRisk+laserRisk)/(W*H),0,1);
    const machineThreats=room.machines.filter(m=>m.kind==='laser').length;
    const platformCount=room.machines.length-machineThreats;
    const intensity=room.shards.length*1.4+dependencies*2+geometry*.45+
      machineThreats*2+Math.max(0,phases.size-1)*2+risk*20;
    const indicativeBand=intensity<8?'introductory':intensity<15?'intermediate':
      intensity<23?'advanced':'dense';
    return {
      realityCoverage:phases.size,
      realityTransitionsLowerBound:Math.max(0,phases.size-1),
      geometryCount:geometry,collectibles:room.shards.length,
      dependencies,movingThreats:machineThreats,movingPlatforms:platformCount,
      activeHazards:room.hazards.length,estimatedInteractionUnits:Math.round(intensity*10)/10,
      possibleHazardExposure:Math.round(risk*1000)/1000,
      geometricTargetReachability:connections.reachableTargets,
      geometricTargetCount:connections.targetCount,indicativeBand
    };
  }
  /**
   * Build a bounded risk visualization from static hazards and machine sweeps.
   * A sweep contributes exposure, not guaranteed damage. Chrono stops motion,
   * but does not disable a laser; do not erase its current collision risk.
   */
  export function workshopRiskMap(room:Room,options:{cell?:number}={}):WorkshopRiskMap {
    const cell=options.cell??WS_RISK_SIZE;
    if(!Number.isSafeInteger(cell)||cell<8||cell>80)throw new Error('Risk grid cell must be 8–80 pixels.');
    const columns=Math.ceil(W/cell),rows=Math.ceil(H/cell);
    const length=columns*rows;
    const data=new Float64Array(length);
    const byPhase:[number,number,number]=[0,0,0];
    for(let phase=0;phase<3;phase++){
      let weighted=0;
      const rects=room.hazards.filter(h=>wsBounds(h)&&wsActive(h.mask,phase as Reality));
      for(let y=0;y<rows;y++)for(let x=0;x<columns;x++){
        const index=y*columns+x;
        const rect={x:x*cell,y:y*cell,w:Math.min(cell,W-x*cell),h:Math.min(cell,H-y*cell)};
        let contribution=0;
        for(const hazard of rects){
          if(wsHit(rect,hazard))contribution+=1;
        }
        for(const machine of room.machines){
          if(machine.kind==='laser'&&wsBounds(machine)&&wsHit(rect,wsSweep(machine)))contribution+=.6;
        }
        contribution=Math.min(4,contribution);
        data[index]+=contribution/3;
        weighted+=contribution;
      }
      byPhase[phase]=Math.round(weighted/length*1000)/1000;
    }
    const values=Array.from(data,v=>Math.round(v*1000)/1000);
    const total=values.reduce((sum,v)=>sum+v,0);
    return {width:W,height:H,cell,columns,rows,values,
      min:Math.min(...values),max:Math.max(...values),mean:Math.round(total/values.length*1000)/1000,
      byPhase};
  }
  function wsTargetRisk(room:Room,target:Rect,phase:Reality):string[] {
    const reasons:string[]=[];
    if(room.hazards.some(h=>wsActive(h.mask,phase)&&wsHit(h,target)))reasons.push('static hazard');
    if(room.machines.some(m=>m.kind==='laser'&&wsHit(wsSweep(m),target)))reasons.push('laser sweep');
    return reasons;
  }
  function wsGateDependency(room:Room,dependency:Relay|Plate,kind:'relay'|'plate',grid:number):WorkshopDependency {
    const gates=(room.gates??[]).filter(g=>g.relay===dependency.id);
    const impossible=0;
    const original=exploreRoomConnectivity(room,{cellSize:grid,ignoreGates:false,
      openedGateIds:(room.gates??[]).filter(g=>g.relay!==dependency.id).map(g=>g.relay)});
    const index=(kind==='relay'?(room.relays??[]):(room.plates??[])).findIndex(d=>d.id===dependency.id);
    const source=original.targets.find(t=>t.kind===kind&&t.index===index);
    const reachable=source?.reachable??false;
    const blockedTargets=original.targets.filter(t=>!t.reachable).map(t=>t.index);
    return {id:dependency.id,kind,phase:dependency.reality,gateCount:gates.length,
      reachableBeforeOpen:reachable,possibleSelfLock:!!gates.length&&!reachable,
      blockedTargets:blockedTargets.slice(0,20)};
  }
  export function analyzeWorkshopRoom(room:Room,options:WorkshopDiagnosticOptions={}):WorkshopRoomDiagnostic {
    const grid=options.grid??24;
    if(!Number.isSafeInteger(grid)||grid<8||grid>64)throw new Error('Workshop analysis grid must be 8–64.');
    const geometry=auditCampaign([room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
    if(geometry.errors){
      // Untrusted malformed geometry must never reach path/risk calculations.
      const emptyConnectivity:ConnectivityReport={room:room.name??'Invalid room',
        grid:{columns:0,rows:0,cellSize:grid,playerWidth:26,playerHeight:34},
        reachablePositions:[0,0,0],explored:0,targetCount:0,reachableTargets:0,targets:[],
        warnings:['Repair geometry errors before running connectivity analysis.'],pathTo:()=>null};
      const none:WorkshopRiskMap={width:W,height:H,cell:20,columns:0,rows:0,
        values:[],min:0,max:0,mean:0,byPhase:[0,0,0]};
      return {room:room.name??'Invalid room',ok:false,geometry,connections:emptyConnectivity,
        dependencies:[],complexity:wsComplexity({...makeWorkshopRoom(),shards:[]},emptyConnectivity),
        findings:geometry.issues.filter(x=>x.severity==='error').map(issue=>({
          code:'static-geometry-error',risk:'critical',subject:issue.path,
          message:issue.message,improvement:'Repair this error before sharing the room.'})),
        risk:none,description:'Room analysis stopped because authored geometry is invalid.'};
    }
    const connections=exploreRoomConnectivity(room,{cellSize:grid});
    const complexity=wsComplexity(room,connections);
    const findings:WorkshopFinding[]=[];
    const report=(code:WorkshopFindingCode,risk:WorkshopRiskLevel,subject:string,message:string,
      improvement:string,data?:Record<string,number|string|boolean>)=>{
      findings.push({code,risk,subject,message,improvement,...(data?{data}:{})});
    };
    if(!room.shards.length)report('collectible-missing','critical','objectives',
      'Room contains no fragments.','Add at least one phase-matched collectible.');
    const byPhase=wsPerReality(room.shards);
    const used=new Set<Reality>(room.shards.map(s=>s.reality));
    for(const relay of room.relays??[])used.add(relay.reality);
    for(const plate of room.plates??[])used.add(plate.reality);
    if(used.size===1&&used.has(0)&&!room.machines.length){
      report('unused-reality','info','reality phases','This puzzle never asks players to use Inverse or Chrono.',
        'Consider using one additional reality for a distinctive shift mechanic.');
    }
    if(!used.has(1)&&room.solids.every(s=>s.mask===undefined||s.mask===7)){
      report('unnecessary-phase','info','inverse gravity','No objective requires ceiling gravity.',
        'Keep as an introductory room or add an intentional ceiling route.');
    }
    if(byPhase.some(n=>n>5))report('fragment-cluster','warning','fragments',
      'One reality contains many collectibles.','Spread key objectives across meaningful positions.');
    if(room.shards.length+(room.relays?.length??0)>14)report('too-many-simultaneous-goals','warning','objectives',
      'Many independent objectives may overwhelm first-time players.','Introduce mechanics in smaller stages or clarify progression.');
    if(byPhase[0]>=4&&byPhase[1]===0&&byPhase[2]===0){
      report('unbalanced-objectives','info','phase distribution','Prime carries almost all fragment objectives.',
        'Consider distributing collection over other realities or consolidating redundant fragments.');
    }
    const targetAt=(area:Rect,phase:Reality,subject:string)=>{
      const threat=wsTargetRisk(room,area,phase);
      if(threat.length){report('hazard-on-objective','warning',subject,
        `An objective intersects ${threat.join(' and ')} geometry.`,
        'Inspect movement and timing; ensure at least one safe recovery route.');}
    };
    room.shards.forEach((shard,index)=>targetAt(wsBox(shard),shard.reality,`fragment ${index+1}`));
    (room.relays??[]).forEach((relay,index)=>targetAt(wsBox(relay,17),relay.reality,`relay ${index+1}`));
    const spawn={...room.spawn,w:26,h:34};
    if(wsTargetRisk(room,spawn,0).length)report('hazard-at-spawn','critical','player spawn',
      'A hazard intersects the Prime spawn position or a scanner passes through it.',
      'Move the spawn out of the hazard region.');
    if(wsTargetRisk(room,room.exit,0).length)report('hazard-at-exit','warning','exit portal',
      'The exit overlaps hazard geometry.','Ensure a clear exit approach in at least one reality.');
    if(Math.hypot(room.spawn.x-room.exit.x,room.spawn.y-room.exit.y)<140){
      report('portal-proximity','info','room pacing','The exit is near the spawn.',
        'Ensure opening objectives create an intentional route rather than a trivial sprint.');
    }
    const totalWalls=room.solids.filter(s=>s.mask!==undefined&&s.mask!==7).length;
    if(totalWalls>6)report('many-phase-walls','warning','phase walls',
      'Many phase-exclusive walls may make the map difficult to read.',
      'Group barriers by a visual language and add a clue for each important transition.');
    for(const [index,machine] of room.machines.entries()){
      if(machine.kind==='platform')report('moving-platform','info',`platform ${index+1}`,
        'A moving platform creates timing and attachment decisions.',
        'Playtest both gravity orientations and Chrono-frozen platform positions.');
      else report('moving-laser-sweep','info',`laser ${index+1}`,
        'A moving scanner sweeps a potentially dangerous area.',
        'Playtest its range at extreme and intermediate clock phases.');
    }
    if(room.machines.length&&!used.has(2))report('machine-chrono','info','Chrono mechanic',
      'Moving machinery appears without Chrono-specific objectives.',
      'Test whether freezing machinery adds useful decisions or unintended shortcuts.');
    const deps:WorkshopDependency[]=[];
    for(const relay of room.relays??[]){
      const analysis=wsGateDependency(room,relay,'relay',grid);
      deps.push(analysis);
      if(!analysis.gateCount)report('relay-unlinked','warning',`relay ${relay.id}`,
        'This relay is mandatory but does not control a gate.',
        'Connect it to a meaningful gate or explain its role to players.');
      if(analysis.possibleSelfLock)report('gate-self-lock','critical',`relay ${relay.id}`,
        'Even a permissive geometric search cannot reach this relay while its own gate is closed.',
        'Move the dependency before its gate, or provide a phase route around the barrier.');
    }
    for(const plate of room.plates??[]){
      const analysis=wsGateDependency(room,plate,'plate',grid);
      deps.push(analysis);
      if(!analysis.gateCount)report('plate-unlinked','warning',`plate ${plate.id}`,
        'The pressure plate does not control a gate.',
        'Connect the plate to a meaningful gate or remove it.');
      else report('phase-echo-necessary','info',`plate ${plate.id}`,
        'A matching phase echo can hold this gate open after the player leaves.',
        'Verify the player can stand grounded at the plate and leave safely.');
      if(analysis.possibleSelfLock)report('gate-self-lock','critical',`plate ${plate.id}`,
        'The matching plate is disconnected while its linked gate remains closed.',
        'Place the pressure plate on the accessible side of the gate.');
    }
    for(const target of connections.targets){
      if(!target.reachable){
        report('target-geometrically-disconnected','critical',`${target.kind} ${target.index+1}`,
          'This target is disconnected even in a permissive graph that ignores physics, hazards and gates.',
          'Check blocked corridors, reality masks and the player collision envelope.');
      }
    }
    const risk=options.includeRisk===false?{width:W,height:H,cell:WS_RISK_SIZE,columns:0,rows:0,
      values:[],min:0,max:0,mean:0,byPhase:[0,0,0] as [number,number,number]}:
      workshopRiskMap(room);
    if(risk.mean>.25)report('excessive-threat-density','warning','hazards',
      'Hazard footprints and scanner sweeps cover a large portion of the playfield.',
      'Check whether enough safe waiting space exists for timing challenges.');
    const critical=findings.filter(f=>f.risk==='critical').length;
    const description=`${room.name}: ${complexity.indicativeBand} authoring complexity `+
      `(heuristic ${complexity.estimatedInteractionUnits} units), ${connections.reachableTargets}/${connections.targetCount} `+
      `geometrically connected objectives, ${findings.length} findings (${critical} critical). `+
      'This diagnostic does not prove playability or puzzle solvability.';
    return {room:room.name,ok:critical===0&&geometry.errors===0,geometry,connections,
      dependencies:deps,complexity,findings,risk,description};
  }
  export function analyzeWorkshopProject(project:WorkshopProject,
    options:WorkshopDiagnosticOptions={}):WorkshopProjectDiagnostic {
    const review=validateWorkshop(project);
    if(!review.ok)throw new Error('Cannot analyze an invalid workshop project.');
    const rooms=project.rooms.map(entry=>analyzeWorkshopRoom(entry.room,options));
    const critical=rooms.reduce((sum,r)=>sum+r.findings.filter(f=>f.risk==='critical').length,0);
    const warnings=rooms.reduce((sum,r)=>sum+r.findings.filter(f=>f.risk==='warning').length,0);
    const total=rooms.reduce((sum,r)=>sum+r.complexity.estimatedInteractionUnits,0);
    const recommendations=rooms.flatMap((r,index)=>r.findings.filter(f=>f.risk!=='info').map(f=>
      `Room ${index+1} (${r.room}): ${f.improvement}`)).slice(0,30);
    return {project:project.name,rooms,critical,warnings,
      indicativeComplexity:Math.round(total*10)/10,recommendations,ok:critical===0};
  }
  export function describeWorkshopAnalysis(analysis:WorkshopProjectDiagnostic):string {
    const lines=[`${analysis.project}: ${analysis.rooms.length} rooms; `+
      `${analysis.critical} critical findings; ${analysis.warnings} warnings.`,
      'Complexity is an authoring heuristic, not a difficulty rating or a solvability guarantee.'];
    for(const [index,room] of analysis.rooms.entries()){
      lines.push(`Room ${index+1}: ${room.description}`);
      for(const finding of room.findings.slice(0,8))lines.push(`  [${finding.risk}] ${finding.message}`);
      if(room.findings.length>8)lines.push(`  … ${room.findings.length-8} additional findings.`);
    }
    return lines.join('\n');
  }
}
