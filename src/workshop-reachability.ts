namespace SV {
  /** Conservative grid accessibility screen, not a physical solver.
   * Neighbors include unrealistic vertical steps, so reachable is only an
   * optimistic bound and unreachable requires a manual geometry review. */
  export const WORKSHOP_REACHABILITY_FORMAT='shiftverse-reachability-probe';
  export type WorkshopReachabilityOptions={cell:number;maxStates:number;
    treatMovingPlatformsAsSolid:boolean;includeHazards:boolean};
  export type WorkshopReachCell={x:number;y:number;reality:Reality;
    relayMask:number;depth:number};
  export type WorkshopReachTarget={kind:'shard'|'relay'|'exit'|'plate';index:number;
    reality:Reality|null;x:number;y:number;reachable:boolean;
    minSteps:number|null;witness:WorkshopReachCell[]};
  export type WorkshopReachabilityReport={format:typeof WORKSHOP_REACHABILITY_FORMAT;
    schema:1;room:string;cells:number;visited:number;truncated:boolean;
    realityCounts:[number,number,number];reachableCells:WorkshopReachCell[];
    targets:WorkshopReachTarget[];warnings:string[];notes:string[]};
  const wrCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wrValid=(n:unknown,min:number,max:number)=>typeof n==='number'&&
    Number.isSafeInteger(n)&&n>=min&&n<=max;
  const wrActive=(solid:Solid,reality:Reality):boolean=>((solid.mask??7)&(1<<reality))!==0;
  const wrOverlap=(a:Rect,b:Rect):boolean=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const wrMachine=(m:Machine,t:number):Rect=>{
    const delta=m.distance*(.5-.5*Math.cos(2*Math.PI*(t/m.period+m.phase)));
    return {x:m.x+(m.axis==='x'?delta:0),y:m.y+(m.axis==='y'?delta:0),w:m.w,h:m.h};
  };
  const wrNames=['Prime','Inverse','Chrono'];
  const wrRects=(room:Room,phase:Reality,mask:number,options:WorkshopReachabilityOptions):Rect[]=>{
    const obstacles:Rect[]=room.solids.filter(s=>wrActive(s,phase));
    if(options.includeHazards)obstacles.push(...room.hazards.filter(s=>wrActive(s,phase)));
    if(options.treatMovingPlatformsAsSolid)obstacles.push(...room.machines.filter(m=>m.kind==='platform')
      .map(m=>wrMachine(m,0)));
    const relays=room.relays??[];
    for(const gate of room.gates??[]){
      const index=relays.findIndex(r=>r.id===gate.relay);
      if(index<0||(mask&(1<<index))===0)obstacles.push(gate);
    }
    return obstacles;
  };
  const wrTarget=(room:Room):WorkshopReachTarget[]=>[
    ...room.shards.map((p,index)=>({kind:'shard' as const,index,
      reality:p.reality,x:p.x,y:p.y,reachable:false,minSteps:null,witness:[]})),
    ...(room.relays??[]).map((p,index)=>({kind:'relay' as const,index,
      reality:p.reality,x:p.x,y:p.y,reachable:false,minSteps:null,witness:[]})),
    ...(room.plates??[]).map((p,index)=>({kind:'plate' as const,index,
      reality:p.reality,x:p.x+p.w/2,y:p.y+p.h/2,reachable:false,minSteps:null,witness:[]})),
    {kind:'exit' as const,index:0,reality:null,
      x:room.exit.x+room.exit.w/2,y:room.exit.y+room.exit.h/2,reachable:false,minSteps:null,witness:[]}
  ];
  const wrNear=(target:WorkshopReachTarget,x:number,y:number,cell:number)=>
    Math.abs(target.x-x)<Math.max(18,cell/2+6)&&Math.abs(target.y-y)<Math.max(18,cell/2+6);
  const wrEncode=(xi:number,yi:number,r:number,mask:number,nx:number,ny:number)=>
    (((mask*3+r)*ny+yi)*nx+xi);
  const wrDecode=(value:number,nx:number,ny:number):{xi:number;yi:number;r:Reality;mask:number}=>{
    const xi=value%nx;value=Math.floor(value/nx);
    const yi=value%ny;value=Math.floor(value/ny);
    const r=(value%3) as Reality,mask=Math.floor(value/3);
    return {xi,yi,r,mask};
  };
  export function probeWorkshopReachability(room:Room,options:WorkshopReachabilityOptions={
    cell:24,maxStates:50000,treatMovingPlatformsAsSolid:false,includeHazards:true
  }):WorkshopReachabilityReport{
    if(!wrValid(options?.cell,8,96)||!wrValid(options.maxStates,100,100000)||
      typeof options.treatMovingPlatformsAsSolid!=='boolean'||typeof options.includeHazards!=='boolean')
      throw new Error('Invalid optimistic reachability configuration.');
    const sample=newWorkshopProject();sample.rooms[0].room=wrCopy(room);
    if(!validateWorkshop(sample).ok)throw new Error('Cannot probe structurally invalid room geometry.');
    const roomRelays=room.relays??[];
    if(roomRelays.length>9)throw new Error('Grid probe supports at most nine relay bits.');
    const step=options.cell,nx=Math.ceil(W/step),ny=Math.ceil(H/step);
    const cellCenter=(xi:number,yi:number)=>({x:Math.min(W-1,xi*step+step/2),
      y:Math.min(H-1,yi*step+step/2)});
    const player={w:26,h:34};
    const obstaclesByPhase=new Map<string,Rect[]>();
    const obstacles=(reality:Reality,mask:number):Rect[]=>{
      const key=`${reality}/${mask}`;
      let found=obstaclesByPhase.get(key);
      if(!found){found=wrRects(room,reality,mask,options);obstaclesByPhase.set(key,found);}
      return found;
    };
    const clear=(xi:number,yi:number,r:Reality,mask:number):boolean=>{
      if(xi<0||xi>=nx||yi<0||yi>=ny)return false;
      const center=cellCenter(xi,yi);
      const bounds:Rect={x:center.x-player.w/2,y:center.y-player.h/2,...player};
      if(bounds.x<0||bounds.y<0||bounds.x+bounds.w>W||bounds.y+bounds.h>H)return false;
      return !obstacles(r,mask).some(rect=>wrOverlap(bounds,rect));
    };
    const centerSpawn={x:room.spawn.x+player.w/2,y:room.spawn.y+player.h/2};
    const sx=Math.max(0,Math.min(nx-1,Math.floor(centerSpawn.x/step)));
    const sy=Math.max(0,Math.min(ny-1,Math.floor(centerSpawn.y/step)));
    const searchStart=wrEncode(sx,sy,0,0,nx,ny);
    const queue=[searchStart],parents=new Map<number,number>();
    const depths=new Map<number,number>([[searchStart,0]]);
    const visited=new Set<number>([searchStart]);
    const targets=wrTarget(room);
    const warnings:string[]=[];
    if(!clear(sx,sy,0,0))warnings.push('Spawn center overlaps approximate blocking geometry.');
    const maxCells=nx*ny*3;
    const visitedReality:[number,number,number]=[0,0,0];
    const cells:WorkshopReachCell[]=[];
    let truncated=false;
    const mark=(xi:number,yi:number,r:Reality,mask:number,previous:number,depth:number):void=>{
      if(!clear(xi,yi,r,mask))return;
      const id=wrEncode(xi,yi,r,mask,nx,ny);
      if(visited.has(id))return;
      if(visited.size>=options.maxStates){truncated=true;return;}
      visited.add(id);parents.set(id,previous);depths.set(id,depth);queue.push(id);
    };
    const path=(id:number):WorkshopReachCell[]=>{
      const reverse:WorkshopReachCell[]=[];
      let current=id;let guard=0;
      while(guard++<2500){const p=wrDecode(current,nx,ny),at=cellCenter(p.xi,p.yi);
        reverse.push({x:at.x,y:at.y,reality:p.r,relayMask:p.mask,
          depth:depths.get(current)??0});
        if(!parents.has(current))break;
        current=parents.get(current)!;
      }
      // A bounded witness explains topological connectivity, not movement feasibility.
      return reverse.reverse();
    };
    for(let index=0;index<queue.length;index++){
      if(truncated)break;
      const current=queue[index],p=wrDecode(current,nx,ny);
      const at=cellCenter(p.xi,p.yi),depth=depths.get(current)??0;
      visitedReality[p.r]++;
      if(cells.length<Math.min(maxCells,10000))cells.push({
        x:at.x,y:at.y,reality:p.r,relayMask:p.mask,depth});
      for(const target of targets){
        if(target.reachable||target.reality!==null&&target.reality!==p.r||
          !wrNear(target,at.x,at.y,step))continue;
        // A target can be in the same grid cell as a solid; use target center
        // proximity as evidence only and retain a caveat in the report.
        target.reachable=true;target.minSteps=depth;target.witness=path(current);
      }
      const adjacent=[[-1,0],[1,0],[0,-1],[0,1]];
      for(const [dx,dy] of adjacent)mark(p.xi+dx,p.yi+dy,p.r,p.mask,current,depth+1);
      for(let reality=0;reality<3;reality++){
        if(reality!==p.r)mark(p.xi,p.yi,reality as Reality,p.mask,current,depth+1);
      }
      for(let i=0;i<roomRelays.length;i++){
        const relay=roomRelays[i];
        if(relay.reality===p.r&&wrNear({kind:'relay',index:i,reality:p.r,x:relay.x,
          y:relay.y,reachable:false,minSteps:null,witness:[]},at.x,at.y,step)&&
          (p.mask&(1<<i))===0)
          mark(p.xi,p.yi,p.r,p.mask|(1<<i),current,depth+1);
      }
    }
    const unreachable=targets.filter(t=>!t.reachable);
    if(unreachable.length)warnings.push(`${unreachable.length} objectives were not reached by this optimistic grid search.`);
    if(room.plates?.length)warnings.push('Stationary phase echoes and held plate dependencies are not modeled as actions.');
    if(room.machines.length)warnings.push('Machine timing and freeze states are approximated; motion planning is not simulated.');
    if(truncated)warnings.push('State budget exhausted: missing objectives are inconclusive.');
    return {format:WORKSHOP_REACHABILITY_FORMAT,schema:1,room:room.name,
      cells:nx*ny,visited:visited.size,truncated,realityCounts:visitedReality,
      reachableCells:cells,targets,warnings,
      notes:['This optimistic grid permits vertical traversal that real jump physics may forbid.',
        'An apparently reachable target is not a witnessed level completion.',
        'A failed probe is a prompt for manual review, not a proof of impossibility.',
        'Grid witness coordinates are not game inputs and must not be called a solution route.']};
  }
  export function workshopReachabilityText(result:WorkshopReachabilityReport):string{
    const list=result.targets.map(t=>`${t.kind} ${t.index+1} (${t.reality===null?'any':wrNames[t.reality]}): `+
      (t.reachable?`optimistically connected after ${t.minSteps} grid transitions`:'not found'));
    return [`${result.room} · ${result.visited} explored grid states`,
      `Prime ${result.realityCounts[0]} · Inverse ${result.realityCounts[1]} · Chrono ${result.realityCounts[2]}`,
      ...list,...result.warnings,...result.notes].join('\n');
  }
}
