namespace SV {
  export type WorkshopDependencyNode={id:string;kind:'relay'|'plate';phase:Reality;
    x:number;y:number;gateCount:number;gates:number[];targetIndex:number};
  export type WorkshopDependencyStage={stage:number;opened:string[];newlyReachable:string[];
    targets:number;reachable:number;exitReachable:boolean;exploredCells:number};
  export type WorkshopDependencyInfluence={id:string;blockedBefore:string[];
    newlyReachable:string[];additionalTargets:number;exitImpact:boolean;
    geometryRoutes:number;benefit:'none'|'minor'|'major'};
  export type WorkshopDependencyLoop={ids:string[];cycle:'mutual-lock'|'unresolved-chain';
    evidence:string;requiresManualProof:boolean};
  export type WorkshopDependencyPlan={room:string;nodes:WorkshopDependencyNode[];
    stages:WorkshopDependencyStage[];influence:WorkshopDependencyInfluence[];
    unresolved:string[];loops:WorkshopDependencyLoop[];
    allDependenciesGeometricallyReachable:boolean;exitGeometricallyReachable:boolean;
    improvement:string[];description:string;analysisCaveat:string};
  export type WorkshopDependencyOptions={cellSize?:number;maxDependencies?:number;
    treatPlatesAsActivatable?:boolean};
  const wdCopy=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
  const wdPhase=(reality:Reality)=>['Prime','Inverse','Chrono'][reality];
  const wdValid=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
  const wdPosition=(a:{x:number;y:number})=>({x:a.x,y:a.y});
  function wdNodes(room:Room):WorkshopDependencyNode[] {
    const result:WorkshopDependencyNode[]=[];
    for(const [index,item] of (room.relays??[]).entries()){
      result.push({id:item.id,kind:'relay',phase:item.reality,...wdPosition(item),targetIndex:index,
        gates:(room.gates??[]).flatMap((g,i)=>g.relay===item.id?[i]:[]),
        gateCount:(room.gates??[]).filter(g=>g.relay===item.id).length});
    }
    for(const [index,item] of (room.plates??[]).entries()){
      result.push({id:item.id,kind:'plate',phase:item.reality,...wdPosition(item),targetIndex:index,
        gates:(room.gates??[]).flatMap((g,i)=>g.relay===item.id?[i]:[]),
        gateCount:(room.gates??[]).filter(g=>g.relay===item.id).length});
    }
    return result;
  }
  function wdRoomCheck(room:Room,nodes:WorkshopDependencyNode[]):void {
    const example={format:WORKSHOP_FORMAT,schema:1,name:'Dependency inspection',
      description:'Temporary in-memory geometry checks.',created:0,updated:0,
      rooms:[{id:'room-1',title:'Room',updated:0,room}]};
    const report=validateWorkshop(example);
    if(!report.ok)throw new Error('Dependency analysis needs a structurally valid authored room.');
    if(new Set(nodes.map(n=>n.id)).size!==nodes.length){
      throw new Error('Dependency identifiers must be unique.');
    }
  }
  /** Returns the set of reachable dependency sources while some gates remain closed. */
  function wdReachable(room:Room,open:Set<string>,grid:number){
    const report=exploreRoomConnectivity(room,{cellSize:grid,ignoreGates:false,
      openedGateIds:[...open]});
    const ready=report.targets.filter(t=>t.reachable&&
      (t.kind==='relay'||t.kind==='plate')).map(t=>`${t.kind}/${t.index}`);
    return {report,ready:new Set(ready)};
  }
  /**
   * This is a phase-aware, gravity-free geometry model. It models relay/plate
   * activation as a monotonic gate release and makes NO claim about grounded
   * plate placement, scanner timing, jumping ability or actual playability.
   */
  export function analyzeWorkshopDependencies(room:Room,
    options:WorkshopDependencyOptions={}):WorkshopDependencyPlan {
    const cell=options.cellSize??24,max=options.maxDependencies??30;
    if(!wdValid(cell,8,64)||!wdValid(max,1,100))throw new Error('Dependency graph settings are invalid.');
    const nodes=wdNodes(room);
    wdRoomCheck(room,nodes);
    if(nodes.length>max)throw new Error('Room dependency count exceeds graph budget.');
    const byKey=new Map<string,WorkshopDependencyNode>(nodes.map(n=>[`${n.kind}/${n.targetIndex}`,n]));
    const open=new Set<string>();
    const stageList:WorkshopDependencyStage[]=[];
    let phase=0;
    let nextStage=wdReachable(room,open,cell);
    while(phase<=nodes.length){
      const newly=Array.from(nextStage.ready).map(key=>byKey.get(key))
        .filter((node):node is WorkshopDependencyNode=>!!node&&!open.has(node.id));
      stageList.push({stage:phase,opened:[...open].sort(),
        newlyReachable:newly.map(node=>node.id).sort(),targets:nextStage.report.targetCount,
        reachable:nextStage.report.reachableTargets,
        exitReachable:nextStage.report.targets.some(target=>target.kind==='exit'&&target.reachable),
        exploredCells:nextStage.report.explored});
      if(!newly.length)break;
      for(const source of newly){
        if(source.kind==='plate'&&options.treatPlatesAsActivatable===false)continue;
        open.add(source.id);
      }
      if(options.treatPlatesAsActivatable===false&&newly.every(n=>n.kind==='plate'))break;
      phase++;
      nextStage=wdReachable(room,open,cell);
    }
    const final=wdReachable(room,open,cell);
    const unresolved=nodes.filter(n=>!open.has(n.id)).map(n=>n.id);
    const influence:WorkshopDependencyInfluence[]=[];
    for(const node of nodes){
      const beforeOpen=new Set(open);beforeOpen.delete(node.id);
      const before=wdReachable(room,beforeOpen,cell);
      const afterOpen=new Set(beforeOpen);afterOpen.add(node.id);
      const after=wdReachable(room,afterOpen,cell);
      const beforeKeys=new Set(before.ready),afterKeys=new Set(after.ready);
      const impacted=[...afterKeys].filter(key=>!beforeKeys.has(key)).map(key=>byKey.get(key)?.id??key);
      const additional=Math.max(0,after.report.reachableTargets-before.report.reachableTargets);
      influence.push({id:node.id,blockedBefore:[...beforeKeys].map(k=>byKey.get(k)?.id??k),
        newlyReachable:impacted.sort(),additionalTargets:additional,
        exitImpact:after.report.targets.some(t=>t.kind==='exit'&&t.reachable)&&
          !before.report.targets.some(t=>t.kind==='exit'&&t.reachable),
        geometryRoutes:Math.max(0,after.report.explored-before.report.explored),
        benefit:additional>3||impacted.length>1?'major':additional>0?'minor':'none'});
    }
    const loops:WorkshopDependencyLoop[]=[];
    const unresolvedSet=new Set(unresolved);
    const blockers=new Map<string,string[]>();
    for(const node of nodes.filter(n=>unresolvedSet.has(n.id))){
      const release=[];
      for(const other of nodes.filter(n=>n.id!==node.id&&unresolvedSet.has(n.id))){
        const available=wdReachable(room,new Set([...open,other.id]),cell);
        const target=available.report.targets.find(t=>t.kind===node.kind&&t.index===node.targetIndex);
        if(target?.reachable)release.push(other.id);
      }
      blockers.set(node.id,release);
    }
    const counted=new Set<string>();
    for(const [left,releases] of blockers){
      for(const right of releases){
        if(!(blockers.get(right)??[]).includes(left))continue;
        const signature=[left,right].sort().join(' / ');
        if(counted.has(signature))continue;counted.add(signature);
        loops.push({ids:[left,right].sort(),cycle:'mutual-lock',requiresManualProof:true,
          evidence:`Opening ${right} permits geometric access to ${left}, while opening ${left} permits access to ${right}.`});
      }
    }
    for(const node of unresolved){
      if(loops.some(loop=>loop.ids.includes(node)))continue;
      loops.push({ids:[node],cycle:'unresolved-chain',requiresManualProof:true,
        evidence:`The permissive graph did not reach dependency '${node}' from the currently available source set.`});
    }
    const exit=final.report.targets.find(t=>t.kind==='exit')?.reachable??false;
    const issues:string[]=[];
    for(const node of nodes){
      if(node.gateCount===0)issues.push(`${node.id} is mandatory but controls no security gate.`);
      if(influence.find(x=>x.id===node.id)?.benefit==='none'&&node.gateCount>0){
        issues.push(`${node.id} controls a gate without measurable impact on objective connectivity at ${cell}px grid.`);
      }
    }
    if(unresolved.length)issues.push(`Review inaccessible dependencies: ${unresolved.join(', ')}.`);
    if(loops.length)issues.push('Inspect circular-looking gates; this analysis does not account for movement physics.');
    if(!exit)issues.push('Exit is geometrically disconnected even after the reachable gate set opens.');
    if(!issues.length)issues.push('Geometric gate ordering has no detected issues; verify with real movement and echo timing.');
    const caveat='Permissive geometry ignores gravity, jump timing, lasers, moving platforms and grounded echoes; `reachable` is not proof of solvability.';
    return {room:room.name,nodes:wdCopy(nodes),stages:stageList,influence,unresolved,
      loops,allDependenciesGeometricallyReachable:unresolved.length===0,
      exitGeometricallyReachable:exit,improvement:issues,
      description:`${room.name}: ${nodes.length} dependencies, ${stageList.length} gate stages, `+
        `${unresolved.length} unresolved sources, ${loops.length} possible lock patterns.`,
      analysisCaveat:caveat};
  }
  export function workshopDependencyPlanText(plan:WorkshopDependencyPlan):string {
    const lines=[plan.description,plan.analysisCaveat];
    for(const stage of plan.stages){
      lines.push(`Stage ${stage.stage}: already opened [${stage.opened.join(', ')||'none'}], `+
        `newly accessible [${stage.newlyReachable.join(', ')||'none'}], `+
        `targets ${stage.reachable}/${stage.targets}, exit connected: ${stage.exitReachable}.`);
    }
    for(const influence of plan.influence){
      lines.push(`Dependency ${influence.id}: ${influence.benefit} effect; `+
        `+${influence.additionalTargets} targets after opening.`);
    }
    lines.push(...plan.loops.map(loop=>`Review ${loop.cycle}: ${loop.ids.join(' ↔ ')}. ${loop.evidence}`));
    lines.push(...plan.improvement.map(s=>'Suggestion: '+s));
    return lines.join('\n');
  }
  export function workshopProjectGateAudit(project:WorkshopProject,
    options:WorkshopDependencyOptions={}):{project:string;plans:WorkshopDependencyPlan[];
      unresolved:number;loops:number;summary:string} {
    if(!validateWorkshop(project).ok)throw new Error('Cannot audit an invalid workshop campaign.');
    const plans=project.rooms.map(r=>analyzeWorkshopDependencies(r.room,options));
    const unresolved=plans.reduce((n,p)=>n+p.unresolved.length,0);
    const loops=plans.reduce((n,p)=>n+p.loops.length,0);
    return {project:project.name,plans,unresolved,loops,
      summary:`${project.name}: ${plans.length} authored rooms; ${unresolved} geometric dependency access concerns; `+
        `${loops} potential loops. Human playtesting remains required.`};
  }
}
