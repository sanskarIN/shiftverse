namespace SV {
  export type WorkshopSemanticKind='spawn'|'exit'|'solid'|'hazard'|'fragment'|
    'relay'|'gate'|'plate'|'machine'|'echo'|'player';
  export type WorkshopSemanticItem={id:string;kind:WorkshopSemanticKind;
    bounds:Rect;center:{x:number;y:number};phase:Reality|null;
    visible:boolean;interactive:boolean;required:boolean;active:boolean;
    name:string;detail:string;spatialHint:string};
  export type WorkshopSemanticScene={name:string;reality:Reality;
    objects:WorkshopSemanticItem[];activeCount:number;inactiveCount:number;
    objectivesRemaining:number;description:string;readingOrder:string[]};
  export type WorkshopA11yFinding={id:string;level:'info'|'review'|'important';
    target:string;message:string;suggestion:string};
  export type WorkshopA11yReport={room:string;findings:WorkshopA11yFinding[];
    objectCount:number;phaseSpecific:number;movingCount:number;
    textNavigationReady:boolean;manualChecks:string[];summary:string};
  export type WorkshopNavDirection='left'|'right'|'up'|'down';
  export type WorkshopNavSnapshot={current:WorkshopSemanticItem|null;
    index:number;total:number;label:string;overview:string};
  const waPoint=(x:number,y:number)=>({x,y});
  const waRect=(x:number,y:number,w:number,h:number):Rect=>({x,y,w,h});
  const waCenter=(rect:Rect)=>waPoint(rect.x+rect.w/2,rect.y+rect.h/2);
  const waMask=(mask:number|undefined,phase:Reality)=>(((mask??7)&(1<<phase))!==0);
  const waOverlap=(a:Rect,b:Rect)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const waNames=['Prime','Inverse','Chrono'];
  const waMachineRect=(m:Machine,t:number):Rect=>{
    const offset=m.distance*(.5-.5*Math.cos(2*Math.PI*(t/m.period+m.phase)));
    return {x:m.x+(m.axis==='x'?offset:0),y:m.y+(m.axis==='y'?offset:0),w:m.w,h:m.h};
  };
  const waRegion=(x:number,y:number):string=>{
    const horizontal=x<320?'left':x>=640?'right':'center';
    const vertical=y<180?'ceiling':y>=370?'floor':'mid-height';
    return `${horizontal} ${vertical} region`;
  };
  const waCopy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const waWithin=(item:Rect)=>[item.x,item.y,item.w,item.h].every(Number.isFinite)&&item.w>0&&item.h>0;
  const waSpatial=(rect:Rect)=>waRegion(rect.x+rect.w/2,rect.y+rect.h/2);
  export function workshopSpatialLanguage(rect:Rect,relative?:Rect):string {
    if(!waWithin(rect))throw new Error('Spatial description requires finite positive geometry.');
    const center=waCenter(rect);
    if(!relative)return waRegion(center.x,center.y);
    const anchor=waCenter(relative),dx=center.x-anchor.x,dy=center.y-anchor.y;
    const h=Math.abs(dx)<35?'aligned horizontally':dx>0?'to the right':'to the left';
    const v=Math.abs(dy)<35?'at similar height':dy>0?'below':'above';
    return `${h} and ${v}, approximately ${Math.round(Math.hypot(dx,dy))} pixels away`;
  }
  function waAppend(items:WorkshopSemanticItem[],kind:WorkshopSemanticKind,id:string,
    rect:Rect,phase:Reality|null,visible:boolean,active:boolean,required:boolean,
    name:string,detail:string,interactive=true):void {
    if(!waWithin(rect))return;
    items.push({kind,id,bounds:{...rect},center:waCenter(rect),phase,visible,active,
      interactive,required,name,detail,spatialHint:waSpatial(rect)});
  }
  /**
   * A screen-reader-friendly object inventory generated directly from engine
   * geometry. This supplements Canvas, not a replacement for full accessible
   * puzzle navigation or human assistive-technology testing.
   */
  export function workshopSemanticScene(room:Room,reality:Reality,options:{
    game?:WorkshopSimulationState|null;includeInactive?:boolean;
  }={}):WorkshopSemanticScene {
    if(reality!==0&&reality!==1&&reality!==2)throw new Error('Scene needs a valid reality.');
    const game=options.game??null;
    const includeInactive=options.includeInactive??true;
    const items:WorkshopSemanticItem[]=[];
    const wanted=(visible:boolean)=>visible||includeInactive;
    waAppend(items,'spawn','spawn',waRect(room.spawn.x,room.spawn.y,26,34),0,true,true,false,
      'Start location','Player enters here in Prime.');
    const exitOpen=game?.complete??false;
    waAppend(items,'exit','exit',room.exit,null,true,exitOpen,true,
      exitOpen?'Open exit portal':'Sealed exit portal',
      exitOpen?'Mandatory objectives collected, reach the portal.':'All fragments and relays must be completed.');
    room.solids.forEach((solid,index)=>{
      const visible=waMask(solid.mask,reality);
      if(wanted(visible))waAppend(items,'solid',`solid-${index}`,solid,null,visible,visible,false,
        visible?'Solid wall':'Inactive phase wall',
        solid.mask===undefined?'Common geometry in all realities.':
          `Solid in: ${waNames.filter((_,i)=>(solid.mask!&(1<<i))!==0).join(', ')}.`);
    });
    room.hazards.forEach((hazard,index)=>{
      const visible=waMask(hazard.mask,reality);
      if(wanted(visible))waAppend(items,'hazard',`hazard-${index}`,hazard,null,visible,visible,false,
        visible?'Danger zone':'Inactive danger zone',
        visible?'Avoid contact with this static hazard.':'This hazard belongs to another reality.');
    });
    room.shards.forEach((shard,index)=>{
      const visible=shard.reality===reality,active=!!game?.collected.has(index);
      if(wanted(visible)&&!active)waAppend(items,'fragment',`fragment-${index}`,
        waRect(shard.x-12,shard.y-12,24,24),shard.reality,visible,false,true,
        `${waNames[shard.reality]} fragment ${index+1}`,visible?
          'Collectible is tangible in the active reality.':'Collectible exists in another reality.');
    });
    for(const [index,relay] of (room.relays??[]).entries()){
      const visible=relay.reality===reality,active=!!game?.relays.has(relay.id);
      if(wanted(visible))waAppend(items,'relay',`relay-${index}`,
        waRect(relay.x-15,relay.y-15,30,30),relay.reality,visible,active,!active,
        `Relay ${relay.id}`,active?'Already activated.':
          `Enter ${waNames[relay.reality]} and contact relay to unlock its gate.`);
    }
    for(const [index,gate] of (room.gates??[]).entries()){
      const active=game?.gateOpen(gate)??false;
      waAppend(items,'gate',`gate-${index}`,gate,null,true,active,false,
        active?'Open security gate':'Closed security gate',
        `Dependency: ${gate.relay}; ${active?'not blocking':'blocks movement'}.`);
    }
    for(const [index,plate] of (room.plates??[]).entries()){
      const visible=plate.reality===reality;
      const held=!!game?.echo&&game.echo.reality===plate.reality&&waOverlap(game.echo.body,plate);
      if(wanted(visible))waAppend(items,'plate',`plate-${index}`,plate,plate.reality,visible,held,!held,
        `${waNames[plate.reality]} pressure plate ${plate.id}`,
        held?'A phase echo currently holds this plate.':
          'Stand grounded in the matching reality and anchor a phase echo.');
    }
    room.machines.forEach((machine,index)=>{
      const rect=game?waMachineRect(machine,game.clock):machine;
      waAppend(items,'machine',`machine-${index}`,rect,null,true,false,false,
        machine.kind==='laser'?'Moving laser scanner':'Moving platform',
        `Travel axis: ${machine.axis==='x'?'horizontal':'vertical'}; `+
          `range ${machine.distance} px; period ${machine.period} sec. `+
          (reality===2?'Frozen by Chrono.':'Currently time-dependent.'));
    });
    if(game){
      waAppend(items,'player','player',{...game.p},game.reality as Reality,true,true,false,
        'Player position',`Currently in ${waNames[game.reality]}.`);
      if(game.echo)waAppend(items,'echo','echo',{...game.echo.body},game.echo.reality,
        reality===game.echo.reality,true,false,'Anchored echo','Stationary snapshot of an earlier player position.');
    }
    const sorted=[...items].sort((a,b)=>{
      const priority=(kind:WorkshopSemanticKind)=>kind==='player'?0:kind==='spawn'?1:
        kind==='fragment'?2:kind==='relay'?3:kind==='plate'?4:kind==='gate'?5:
          kind==='exit'?6:kind==='hazard'?7:kind==='machine'?8:9;
      return priority(a.kind)-priority(b.kind)||a.center.x-b.center.x||a.center.y-b.center.y;
    });
    const active=items.filter(item=>item.visible).length;
    const inactive=items.length-active;
    const remaining=items.filter(item=>item.required&&!item.active).length;
    const description=`${room.name}, ${waNames[reality]} reality. ${active} visible objects, `+
      `${inactive} inactive objects shown, ${remaining} remaining objective markers. `+
      'Use the text object list to inspect each item; a playable spatial alternative is not yet available.';
    return {name:room.name,reality,objects:sorted,activeCount:active,inactiveCount:inactive,
      objectivesRemaining:remaining,description,readingOrder:sorted.map(i=>i.id)};
  }
  export function workshopAccessibilityReview(room:Room):WorkshopA11yReport {
    const findings:WorkshopA11yFinding[]=[];
    const report=(id:string,level:WorkshopA11yFinding['level'],target:string,
      message:string,suggestion:string)=>findings.push({id,level,target,message,suggestion});
    if(room.hint.trim().length<35)report('short-hint','review','clue text',
      'The room clue is very short for a multi-reality puzzle.',
      'Mention the intended mechanic without giving away every movement.');
    const phases=new Set<Reality>(room.shards.map(s=>s.reality));
    (room.relays??[]).forEach(r=>phases.add(r.reality));
    (room.plates??[]).forEach(p=>phases.add(p.reality));
    if(phases.size>1&&!/prime|inverse|chrono|reality|shift|world|phase|ceiling/i.test(room.hint)){
      report('missing-phase-cue','important','clue text',
        'Multiple realities contain objectives but the clue gives no phase-switching cue.',
        'Describe which reality mechanic or transition to explore.');
    }
    if(room.machines.some(m=>m.kind==='laser')&&
      !/laser|scanner|chrono|freeze|time|danger|timing|machine/i.test(room.hint)){
      report('missing-machine-cue','important','clue text',
        'Moving scanners appear without a textual cue about machinery or timing.',
        'Mention machine movement and the Chrono freeze ability.');
    }
    if((room.plates??[]).length&&!/echo|plate|anchor|hold|pressure/i.test(room.hint)){
      report('missing-echo-cue','important','clue text',
        'Echo plates appear without a textual instruction for anchoring.',
        'Mention grounding on a pressure plate and pressing the echo control.');
    }
    if((room.relays??[]).length&&!/relay|gate|seal|switch|signal/i.test(room.hint)){
      report('missing-relay-cue','review','clue text',
        'Relay-gated objectives have no explicit clue.',
        'Describe how matching-reality relays control security gates.');
    }
    if(room.hazards.length>3||room.machines.filter(m=>m.kind==='laser').length>2){
      report('high-hazard-density','review','hazards',
        'The room contains several separate danger regions.',
        'Test high-contrast mode and ensure hazard shape, position and explanation are clear.');
    }
    if(room.solids.filter(s=>s.mask!==undefined&&s.mask!==7).length>4){
      report('many-phase-barriers','review','phase walls',
        'Many phase-only barriers may be hard to distinguish when colors are limited.',
        'Use different patterns or text labels for each reality mask.');
    }
    if(room.shards.length===0)report('no-fragments','review','objectives',
      'No fragments are present in this custom room.',
      'Check whether the exit is intentionally accessible without collection.');
    for(const [index,plate] of (room.plates??[]).entries()){
      if(plate.w<40||plate.h<24)report(`small-plate-${index}`,'review',`plate ${index+1}`,
        'The pressure plate has a small visual footprint.',
        'Enlarge it or add an unmistakable text label; test with reduced vision.');
    }
    const manualChecks=[
      'Play the room using keyboard alone, with focus indicators visible.',
      'Test on a touch device at 200% page zoom.',
      'Verify hazards, fragments and gates are recognizable with high contrast enabled.',
      'Confirm every puzzle is understandable without sound.',
      'Verify a screen-reader user can inspect the textual scene; the Canvas route itself is not fully accessible.',
      'Try reduced motion to ensure scanner and portal state remains legible.',
      'Run all reality transitions, particularly where player geometry overlaps a phase wall.'
    ];
    return {room:room.name,findings,objectCount:
      room.solids.length+room.shards.length+room.machines.length+room.hazards.length+
      (room.relays?.length??0)+(room.gates?.length??0)+(room.plates?.length??0),
      phaseSpecific:phases.size,movingCount:room.machines.length,
      textNavigationReady:true,manualChecks,
      summary:`${room.name}: ${findings.length} heuristic accessibility review findings; `+
        'the scene inventory offers an alternative description but not full accessible gameplay.'};
  }
  /** Keeps object reading order, current focus and directional navigation separate from the game. */
  export class WorkshopTextNavigator {
    private scene:WorkshopSemanticScene;
    private selected:string|null=null;
    private restrictActive=false;
    private categories:Set<WorkshopSemanticKind>|null=null;
    constructor(scene:WorkshopSemanticScene){this.scene=waCopy(scene);}
    private filtered():WorkshopSemanticItem[]{
      return this.scene.objects.filter(item=>(!this.restrictActive||item.visible)&&
        (!this.categories||this.categories.has(item.kind)));
    }
    get current():WorkshopSemanticItem|null {
      const selected=this.filtered().find(item=>item.id===this.selected);
      return selected?waCopy(selected):null;
    }
    get options():WorkshopSemanticItem[]{return waCopy(this.filtered());}
    setScene(scene:WorkshopSemanticScene):void {
      this.scene=waCopy(scene);
      if(!this.filtered().some(item=>item.id===this.selected))this.selected=null;
    }
    filter(options:{visibleOnly?:boolean;kinds?:WorkshopSemanticKind[]|null}):void {
      this.restrictActive=options.visibleOnly??false;
      this.categories=options.kinds?new Set(options.kinds):null;
      if(!this.filtered().some(item=>item.id===this.selected))this.selected=null;
    }
    focus(id:string):WorkshopNavSnapshot {
      if(!this.filtered().some(item=>item.id===id))throw new Error('Requested scene item is not available.');
      this.selected=id;return this.snapshot();
    }
    next():WorkshopNavSnapshot {
      const list=this.filtered();if(!list.length)return this.snapshot();
      const index=list.findIndex(item=>item.id===this.selected);
      this.selected=list[(index+1)%list.length].id;return this.snapshot();
    }
    previous():WorkshopNavSnapshot {
      const list=this.filtered();if(!list.length)return this.snapshot();
      const index=list.findIndex(item=>item.id===this.selected);
      this.selected=list[index<0?list.length-1:(index+list.length-1)%list.length].id;return this.snapshot();
    }
    direction(orientation:WorkshopNavDirection):WorkshopNavSnapshot {
      const items=this.filtered();if(!items.length)return this.snapshot();
      const current=this.current??items[0];
      const valid=items.filter(item=>item.id!==current.id).map(item=>{
        const dx=item.center.x-current.center.x,dy=item.center.y-current.center.y;
        const forward=orientation==='left'?-dx:orientation==='right'?dx:orientation==='up'?-dy:dy;
        const offAxis=orientation==='left'||orientation==='right'?Math.abs(dy):Math.abs(dx);
        return {item,forward,score:forward+offAxis*.25};
      }).filter(item=>item.forward>5).sort((a,b)=>a.score-b.score);
      if(valid.length)this.selected=valid[0].item.id;
      else this.selected=current.id;
      return this.snapshot();
    }
    snapshot():WorkshopNavSnapshot {
      const list=this.filtered(),index=list.findIndex(item=>item.id===this.selected);
      const current=index>=0?list[index]:null;
      const label=current?`${current.name}, ${current.spatialHint}. ${current.detail} `+
        `${current.visible?'Visible':'Inactive in this reality'}. `+
        `Object ${index+1} of ${list.length}.`:'No scene object selected.';
      return {current:current?waCopy(current):null,index,total:list.length,label,overview:this.scene.description};
    }
  }
  export function workshopSemanticText(scene:WorkshopSemanticScene,options:{visibleOnly?:boolean}={}):string {
    const lines=[scene.description];
    for(const item of scene.objects){
      if(options.visibleOnly&&!item.visible)continue;
      lines.push(`${item.kind.toUpperCase()}: ${item.name} at ${item.spatialHint}. `+
        `${item.detail} ${item.visible?'Visible':'Not in current phase'}.`);
    }
    lines.push('This inventory is informational. It does not provide full nonvisual puzzle controls.');
    return lines.join('\n');
  }
}
