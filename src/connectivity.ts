namespace SV {
  /**
   * A permissive static spatial graph. It ignores gravity, momentum, hazards,
   * moving platforms and locks; it must never be described as a solution proof.
   * A target unreachable even in this model deserves closer level inspection.
   */
  export type ConnectivityOptions={
    width?:number;height?:number;
    playerWidth?:number;playerHeight?:number;
    cellSize?:number;ignoreGates?:boolean;
    openedGateIds?:readonly string[];
    maxCells?:number;
  };
  export type ConnectivityTargetKind='fragment'|'relay'|'plate'|'exit';
  export type ConnectivityTarget={
    kind:ConnectivityTargetKind;
    index:number;
    reality:Reality|null;
    x:number;
    y:number;
    reachable:boolean;
    distance:number|null;
    closestReality:Reality|null;
  };
  export type ConnectivityVisit={x:number;y:number;reality:Reality;steps:number};
  export type ConnectivityReport={
    room:string;
    grid:{columns:number;rows:number;cellSize:number;playerWidth:number;playerHeight:number};
    reachablePositions:[number,number,number];
    explored:number;
    targetCount:number;
    reachableTargets:number;
    targets:ConnectivityTarget[];
    warnings:string[];
    pathTo(kind:ConnectivityTargetKind,index:number):ConnectivityVisit[]|null;
  };
  type ConnectivityGrid={
    columns:number;rows:number;size:number;count:number;
    width:number;height:number;pw:number;ph:number;
    blocked:Uint8Array;
    steps:Int32Array;
    parents:Int32Array;
  };
  const connectivityOverlap=(a:Rect,b:Rect)=>
    a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const connectivityFinite=(value:unknown):value is number=>
    typeof value==='number'&&Number.isFinite(value);
  const connectivityPhase=(n:unknown):n is Reality=>n===0||n===1||n===2;
  const connectivityActive=(mask:number|undefined,phase:Reality)=>((mask??7)&(1<<phase))!==0;
  const connectivityCentre=(rect:Rect)=>({x:rect.x+rect.w/2,y:rect.y+rect.h/2});
  function connectivityOptions(options:ConnectivityOptions){
    const width=options.width??W,height=options.height??H;
    const pw=options.playerWidth??26,ph=options.playerHeight??34;
    const size=options.cellSize??16,max=options.maxCells??120000;
    if(![width,height,pw,ph,size,max].every(connectivityFinite)||
       width<=pw||height<=ph||pw<=0||ph<=0||size<4||size>96||
       !Number.isSafeInteger(max)||max<100||max>500000){
      throw new Error('Invalid spatial graph dimensions or capacity.');
    }
    const columns=Math.ceil((width-pw)/size)+1,rows=Math.ceil((height-ph)/size)+1;
    if(columns*rows*3>max)throw new Error('Spatial graph exceeds its cell capacity.');
    return {width,height,pw,ph,size,columns,rows,max};
  }
  /** Use the exact domain edge in the last column, not a point beyond bounds. */
  function gridPoint(grid:ConnectivityGrid,x:number,y:number):Rect {
    return {x:Math.min(x*grid.size,grid.width-grid.pw),
      y:Math.min(y*grid.size,grid.height-grid.ph),w:grid.pw,h:grid.ph};
  }
  const gridId=(g:ConnectivityGrid,x:number,y:number,p:Reality)=>
    p*g.count+y*g.columns+x;
  function decodeId(g:ConnectivityGrid,id:number):{x:number;y:number;phase:Reality} {
    const phase=Math.floor(id/g.count) as Reality;
    const offset=id%g.count;
    return {x:offset%g.columns,y:Math.floor(offset/g.columns),phase};
  }

  function makeGrid(room:Room,options:ConnectivityOptions):ConnectivityGrid {
    const config=connectivityOptions(options);
    const count=config.columns*config.rows;
    const blocked=new Uint8Array(count*3);
    const steps=new Int32Array(count*3);steps.fill(-1);
    const parents=new Int32Array(count*3);parents.fill(-1);
    const graph:ConnectivityGrid={columns:config.columns,rows:config.rows,
      size:config.size,count,width:config.width,height:config.height,
      pw:config.pw,ph:config.ph,blocked,steps,parents};
    const opened=new Set(options.openedGateIds??[]);
    const relevantGates=options.ignoreGates===false?(room.gates??[]).filter(g=>!opened.has(g.relay)):[];
    for(let phase=0;phase<3;phase++){
      const reality=phase as Reality;
      const solids=room.solids.filter(s=>connectivityActive(s.mask,reality));
      const barriers=[...solids,...relevantGates];
      for(let y=0;y<graph.rows;y++){
        for(let x=0;x<graph.columns;x++){
          const rect=gridPoint(graph,x,y),id=gridId(graph,x,y,reality);
          if(barriers.some(s=>connectivityOverlap(s,rect)))blocked[id]=1;
        }
      }
    }
    return graph;
  }

  function nearestSpawn(g:ConnectivityGrid,room:Room):number {
    if(!room.spawn||!connectivityFinite(room.spawn.x)||!connectivityFinite(room.spawn.y)){
      return -1;
    }
    const sx=Math.round(room.spawn.x/g.size),sy=Math.round(room.spawn.y/g.size);
    const candidates:number[]=[];
    const xMin=Math.max(0,sx-2),xMax=Math.min(g.columns-1,sx+2);
    const yMin=Math.max(0,sy-2),yMax=Math.min(g.rows-1,sy+2);
    for(let y=yMin;y<=yMax;y++)for(let x=xMin;x<=xMax;x++){
      const id=gridId(g,x,y,0);
      if(!g.blocked[id])candidates.push(id);
    }
    candidates.sort((a,b)=>{
      const aa=gridPoint(g,a%g.columns,Math.floor(a/g.columns));
      const bb=gridPoint(g,b%g.columns,Math.floor(b/g.columns));
      const dx=aa.x-room.spawn.x,dy=aa.y-room.spawn.y;
      const ex=bb.x-room.spawn.x,ey=bb.y-room.spawn.y;
      return dx*dx+dy*dy-ex*ex-ey*ey;
    });
    return candidates[0]??-1;
  }

  /** Breadth-first search allows any geometric movement including gravity defiance. */
  function exploreGraph(g:ConnectivityGrid,source:number):number {
    if(source<0)return 0;
    const queue=new Int32Array(g.steps.length),last=g.steps.length;
    let head=0,tail=0;g.steps[source]=0;queue[tail++]=source;
    while(head<tail){
      const id=queue[head++],{x,y,phase}=decodeId(g,id);
      const neighbors:number[]=[];
      if(x>0)neighbors.push(gridId(g,x-1,y,phase));
      if(x+1<g.columns)neighbors.push(gridId(g,x+1,y,phase));
      if(y>0)neighbors.push(gridId(g,x,y-1,phase));
      if(y+1<g.rows)neighbors.push(gridId(g,x,y+1,phase));
      for(let other=0;other<3;other++){
        if(other!==phase)neighbors.push(gridId(g,x,y,other as Reality));
      }
      for(const neighbor of neighbors){
        if(g.blocked[neighbor]||g.steps[neighbor]!==-1)continue;
        g.steps[neighbor]=g.steps[id]+1;
        g.parents[neighbor]=id;
        if(tail>=last)throw new Error('Spatial graph queue exceeds allocated capacity.');
        queue[tail++]=neighbor;
      }
    }
    return tail;
  }

  function targetBox(x:number,y:number,kind:ConnectivityTargetKind,room:Room,index:number):Rect {
    if(kind==='fragment')return {x:x-15,y:y-15,w:30,h:30};
    if(kind==='relay')return {x:x-17,y:y-17,w:34,h:34};
    if(kind==='plate')return room.plates![index];
    return room.exit;
  }
  function matchingNode(g:ConnectivityGrid,box:Rect,reality:Reality|null):number {
    let best=-1,steps=Infinity;
    const phases:Reality[]=reality===null?[0,1,2]:[reality];
    for(const phase of phases){
      for(let y=0;y<g.rows;y++)for(let x=0;x<g.columns;x++){
        const id=gridId(g,x,y,phase),distance=g.steps[id];
        if(distance<0||distance>=steps)continue;
        if(connectivityOverlap(gridPoint(g,x,y),box)){best=id;steps=distance;}
      }
    }
    return best;
  }

  /**
   * Returns a highly permissive graph and optional shortest *geometric* path.
   * It is not a player autopilot, a puzzle solver, or evidence of playability.
   */
  export function exploreRoomConnectivity(room:Room,options:ConnectivityOptions={}):ConnectivityReport {
    if(!room||!Array.isArray(room.solids)||!Array.isArray(room.shards)||
       !Array.isArray(room.machines)||!Array.isArray(room.hazards)){
      throw new Error('Spatial graph needs a structurally valid room.');
    }
    const grid=makeGrid(room,options);
    const explored=exploreGraph(grid,nearestSpawn(grid,room));
    const descriptions:Array<{kind:ConnectivityTargetKind;index:number;reality:Reality|null;x:number;y:number}> = [];
    room.shards.forEach((item,index)=>descriptions.push({kind:'fragment',index,reality:item.reality,x:item.x,y:item.y}));
    (room.relays??[]).forEach((item,index)=>descriptions.push({kind:'relay',index,reality:item.reality,x:item.x,y:item.y}));
    (room.plates??[]).forEach((item,index)=>{
      const mid=connectivityCentre(item);
      descriptions.push({kind:'plate',index,reality:item.reality,x:mid.x,y:mid.y});
    });
    const portal=connectivityCentre(room.exit);
    descriptions.push({kind:'exit',index:0,reality:null,x:portal.x,y:portal.y});
    const paths=new Map<string,number>();
    const targets:ConnectivityTarget[]=descriptions.map(description=>{
      const box=targetBox(description.x,description.y,description.kind,room,description.index);
      const id=matchingNode(grid,box,description.reality);
      if(id>=0)paths.set(`${description.kind}:${description.index}`,id);
      return {...description,reachable:id>=0,
        distance:id<0?null:grid.steps[id],closestReality:id<0?null:decodeId(grid,id).phase};
    });
    const reachablePositions:[number,number,number]=[0,0,0];
    for(let id=0;id<grid.steps.length;id++)if(grid.steps[id]>=0){
      reachablePositions[Math.floor(id/grid.count)]++;
    }
    const warnings=targets.filter(target=>!target.reachable).map(target=>
      `${target.kind} ${target.index+1} in ${target.reality===null?'any reality':
        ['Prime','Inverse','Chrono'][target.reality]} is disconnected even when physics and gates are ignored.`);
    if(explored===0)warnings.unshift('No valid Prime spawn cell was found in the spatial graph.');
    return {room:room.name,grid:{columns:grid.columns,rows:grid.rows,
      cellSize:grid.size,playerWidth:grid.pw,playerHeight:grid.ph},
      reachablePositions,explored,targetCount:targets.length,
      reachableTargets:targets.filter(target=>target.reachable).length,targets,warnings,
      pathTo(kind,index){
        const target=paths.get(`${kind}:${index}`);
        if(target===undefined)return null;
        const route:ConnectivityVisit[]=[];
        let id=target,guard=0;
        while(id>=0){
          const {x,y,phase}=decodeId(grid,id),point=gridPoint(grid,x,y);
          route.push({x:point.x,y:point.y,reality:phase,steps:grid.steps[id]});
          id=grid.parents[id];
          if(++guard>grid.steps.length)throw new Error('Spatial graph path contains a cycle.');
        }
        return route.reverse();
      }
    };
  }

  export function summarizeConnectivity(report:ConnectivityReport):string {
    const label=`${report.room}: ${report.reachableTargets}/${report.targetCount} targets geometrically connected.`;
    const phases=`Reachable free positions: Prime ${report.reachablePositions[0]}, `+
      `Inverse ${report.reachablePositions[1]}, Chrono ${report.reachablePositions[2]}.`;
    return [label,phases,'Graph ignores gravity, time, hazards and gate locks.',...report.warnings].join('\n');
  }
}
