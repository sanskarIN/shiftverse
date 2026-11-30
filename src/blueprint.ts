namespace SV {
  /** A schematic is a supplemental visual aid, not a pathfinding guarantee. */
  export type BlueprintKind='solid'|'ghost-solid'|'hazard'|'gate'|'open-gate'
    |'machine'|'machine-path'|'fragment'|'ghost-fragment'|'relay'|'plate'
    |'player'|'ghost-player'|'exit'|'locked-exit';
  export type BlueprintMark={
    kind:BlueprintKind;
    rect:Rect;
    reality?:Reality;
    label?:string;
  };
  export type BlueprintReport={
    room:number;
    name:string;
    reality:Reality;
    marks:BlueprintMark[];
    remainingFragments:number;
    outstandingRelays:number;
    openGates:number;
    totalGates:number;
    playerReality:Reality;
  };
  export interface BlueprintGame {
    level:number;
    room:Room;
    p:Rect;
    reality:Reality;
    clock:number;
    complete:boolean;
    collected:Set<number>;
    relays:Set<string>;
    echo:Echo|null;
    gateOpen(g:Gate):boolean;
  }
  const blueprintRect=(r:Rect):Rect=>({x:r.x,y:r.y,w:r.w,h:r.h});
  const blueprintPoint=(x:number,y:number,r:number):Rect=>({x:x-r,y:y-r,w:r*2,h:r*2});
  const blueprintValid=(r:Rect):boolean=>
    [r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.w>0&&r.h>0;
  const blueprintMask=(mask:number|undefined,phase:Reality)=>( ((mask??7)&(1<<phase))!==0);
  const blueprintBound=(rect:Rect):Rect=>{
    // Draw may receive authored out-of-bounds geometry. Clip only for display;
    // campaign integrity validation reports the underlying defect separately.
    const x=Math.max(0,Math.min(W,rect.x)),y=Math.max(0,Math.min(H,rect.y));
    return {x,y,w:Math.max(0,Math.min(W,rect.x+rect.w)-x),
      h:Math.max(0,Math.min(H,rect.y+rect.h)-y)};
  };

  /** Extract only drawable, bounded geometry from the current campaign state. */
  export function buildBlueprint(game:BlueprintGame,phase:Reality):BlueprintReport {
    if(phase!==0&&phase!==1&&phase!==2)throw new Error('Invalid blueprint reality.');
    const room=game.room;
    const marks:BlueprintMark[]=[];
    const append=(kind:BlueprintKind,rect:Rect,reality?:Reality,label?:string)=>{
      if(!blueprintValid(rect))return;
      const clipped=blueprintBound(rect);
      if(clipped.w<=0||clipped.h<=0)return;
      marks.push({kind,rect:clipped,...(reality!==undefined?{reality}:{}),...(label?{label}:{})});
    };
    for(const solid of room.solids){
      const active=blueprintMask(solid.mask,phase);
      append(active?'solid':'ghost-solid',solid);
    }
    for(const hazard of room.hazards){
      if(blueprintMask(hazard.mask,phase))append('hazard',hazard);
    }
    for(const machine of room.machines){
      const sweep:Rect={x:machine.x,y:machine.y,w:machine.w,h:machine.h};
      if(machine.axis==='x')sweep.w+=Math.max(0,machine.distance);
      else sweep.h+=Math.max(0,machine.distance);
      append('machine-path',sweep);
      const offset=Number.isFinite(machine.period)&&machine.period>0
        ?machine.distance*(.5-.5*Math.cos(2*Math.PI*(game.clock/machine.period+machine.phase))):0;
      append('machine',{x:machine.x+(machine.axis==='x'?offset:0),
        y:machine.y+(machine.axis==='y'?offset:0),w:machine.w,h:machine.h},undefined,machine.kind);
    }
    let openGates=0;
    for(const gate of room.gates??[]){
      const open=game.gateOpen(gate);
      if(open)openGates++;
      append(open?'open-gate':'gate',gate,undefined,gate.relay);
    }
    for(const plate of room.plates??[]){
      append('plate',plate,plate.reality,plate.id);
    }
    let outstandingRelays=0;
    for(const relay of room.relays??[]){
      if(game.relays.has(relay.id))continue;
      outstandingRelays++;
      append('relay',blueprintPoint(relay.x,relay.y,10),relay.reality,relay.id);
    }
    let remainingFragments=0;
    room.shards.forEach((fragment,index)=>{
      if(game.collected.has(index))return;
      remainingFragments++;
      append(fragment.reality===phase?'fragment':'ghost-fragment',
        blueprintPoint(fragment.x,fragment.y,9),fragment.reality);
    });
    append(game.complete?'exit':'locked-exit',room.exit);
    append(game.reality===phase?'player':'ghost-player',game.p,game.reality);
    return {room:game.level,name:room.name,reality:phase,marks,
      remainingFragments,outstandingRelays,openGates,totalGates:room.gates?.length??0,
      playerReality:game.reality};
  }

  export function formatBlueprint(report:BlueprintReport):string {
    const label=['Prime','Inverse','Chrono'][report.reality];
    const other=report.reality!==report.playerReality?' The player is currently in another reality.':'';
    return `${report.name} / ${label}. ${report.remainingFragments} fragments remaining. `+
      `${report.outstandingRelays} relays inactive. ${report.openGates}/${report.totalGates} gates open. `+
      `Solid structures, hazards, pickups, machinery and the portal are shown schematically.${other}`;
  }

  export type BlueprintRenderOptions={width?:number;height?:number;highContrast?:boolean};
  const blueprintPalette={
    solid:'#29485e',ghost:'#243040',hazard:'#ff556a',gate:'#c79eff',
    open:'#5de8ce',machine:'#e85d74',fragment:'#e9f7ff',relay:'#f4c674',
    plate:'#95c8eb',player:'#ffffff',exit:'#67f5c7'
  };

  export function renderBlueprint(
    context:CanvasRenderingContext2D,report:BlueprintReport,options:BlueprintRenderOptions={}
  ):void {
    const width=options.width??720,height=options.height??405;
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<100||height<60){
      throw new Error('Blueprint canvas needs valid dimensions.');
    }
    const sx=width/W,sy=height/H;
    const high=options.highContrast===true;
    context.save();
    try{
      context.clearRect(0,0,width,height);
      context.fillStyle=high?'#000':'#091526';
      context.fillRect(0,0,width,height);
      context.strokeStyle=high?'#444':'#ffffff15';context.lineWidth=.8;
      for(let x=0;x<=W;x+=80){
        context.beginPath();context.moveTo(x*sx,0);context.lineTo(x*sx,height);context.stroke();
      }
      for(let y=0;y<=H;y+=60){
        context.beginPath();context.moveTo(0,y*sy);context.lineTo(width,y*sy);context.stroke();
      }
      const rectangle=(r:Rect,color:string,fill=true,alpha=1)=>{
        context.globalAlpha=alpha;
        if(fill){context.fillStyle=color;context.fillRect(r.x*sx,r.y*sy,r.w*sx,r.h*sy);}
        context.strokeStyle=color;context.lineWidth=1.5;
        context.strokeRect(r.x*sx,r.y*sy,r.w*sx,r.h*sy);
        context.globalAlpha=1;
      };
      for(const mark of report.marks){
        if(mark.kind==='solid')rectangle(mark.rect,high?'#eee':blueprintPalette.solid);
        else if(mark.kind==='ghost-solid')rectangle(mark.rect,high?'#aaa':blueprintPalette.ghost,false,.65);
        else if(mark.kind==='hazard')rectangle(mark.rect,blueprintPalette.hazard);
        else if(mark.kind==='gate')rectangle(mark.rect,blueprintPalette.gate);
        else if(mark.kind==='open-gate')rectangle(mark.rect,blueprintPalette.open,false,.7);
        else if(mark.kind==='machine-path')rectangle(mark.rect,high?'#fff':blueprintPalette.machine,false,.35);
        else if(mark.kind==='machine')rectangle(mark.rect,blueprintPalette.machine,true,.9);
        else if(mark.kind==='plate')rectangle(mark.rect,blueprintPalette.plate,false);
        else if(mark.kind==='locked-exit')rectangle(mark.rect,'#7a8393',false);
        else if(mark.kind==='exit')rectangle(mark.rect,blueprintPalette.exit,false);
        else if(mark.kind==='player'||mark.kind==='ghost-player'){
          rectangle(mark.rect,blueprintPalette.player,mark.kind==='player',mark.kind==='player'?1:.4);
        }else if(mark.kind==='relay'||mark.kind==='fragment'||mark.kind==='ghost-fragment'){
          const cx=(mark.rect.x+mark.rect.w/2)*sx,cy=(mark.rect.y+mark.rect.h/2)*sy;
          const color=mark.kind==='relay'?blueprintPalette.relay:blueprintPalette.fragment;
          context.globalAlpha=mark.kind==='ghost-fragment'?.4:1;
          context.beginPath();context.arc(cx,cy,Math.max(3,mark.rect.w*sx*.48),0,Math.PI*2);
          context.strokeStyle=color;context.lineWidth=2;context.stroke();
          if(mark.kind!=='ghost-fragment'){context.fillStyle=color;context.fill();}
          context.globalAlpha=1;
        }
      }
      const names=['PRIME','INVERSE','CHRONO'];
      context.fillStyle=high?'#fff':'#c9e9f5';
      context.font='bold 12px system-ui';
      context.fillText(`BLUEPRINT · ${names[report.reality]}`,12,17);
    }finally{context.restore();}
  }

  export type BlueprintControl={refresh():void;dispose():void};
  export function installBlueprint(
    getGame:()=>BlueprintGame,getMode:()=>string,target:ParentNode=document
  ):BlueprintControl {
    const anchor=target.querySelector('#sceneGuide')??target.querySelector('.hintRow');
    if(!anchor||!anchor.parentNode||target.querySelector('#blueprintTool')){
      return {refresh(){},dispose(){}};
    }
    const root=document.createElement('details');root.id='blueprintTool';
    root.className='blueprint-tool';
    const summary=document.createElement('summary');summary.textContent='Room blueprint (optional)';
    const intro=document.createElement('p');
    intro.textContent='Inspect wall and objective positions in each reality. This schematic is not a solution route, and changing its view does not shift the player.';
    const controls=document.createElement('div');controls.className='blueprint-controls';
    const buttons:HTMLButtonElement[]=[];
    for(const [index,label] of ['Prime','Inverse','Chrono'].entries()){
      const button=document.createElement('button');
      button.textContent=label;button.type='button';
      button.dataset.blueprintReality=String(index);
      button.setAttribute('aria-pressed',String(index===0));
      buttons.push(button);controls.append(button);
    }
    const canvas=document.createElement('canvas');
    canvas.width=720;canvas.height=405;canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label','Schematic of walls, hazards, relays, gates, fragments and current player position');
    const explanation=document.createElement('p');
    explanation.className='blueprint-explanation';
    const style=document.createElement('style');
    style.textContent=[
      '.blueprint-tool{border:1px solid #2b5261;border-radius:9px;margin:8px 0;padding:9px 12px}',
      '.blueprint-tool summary{font-size:12px;font-weight:700;cursor:pointer}',
      '.blueprint-tool p{font-size:12px;color:#bacee2;line-height:1.55}',
      '.blueprint-tool canvas{width:100%;max-width:720px;height:auto;display:block;border-radius:6px;border:1px solid #3a6479}',
      '.blueprint-controls{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}',
      '.blueprint-controls button{font-size:12px;min-height:36px}',
      '.blueprint-controls button[aria-pressed=true]{border-color:#a6ffdb;color:#cffff2}',
      '.high-contrast .blueprint-tool{border-color:white}',
      '.high-contrast .blueprint-tool p{color:white}'
    ].join('');
    root.append(summary,intro,controls,canvas,explanation,style);
    anchor.parentNode.insertBefore(root,anchor.nextSibling);
    let chosen:Reality=0,disposed=false,previous='';
    const refresh=()=>{
      if(disposed)return;
      const playable=getMode()==='play';
      buttons.forEach(button=>button.disabled=!playable);
      if(!root.open||!playable)return;
      const game=getGame();
      const current=buildBlueprint(game,chosen);
      const fingerprint=[game.level,game.reality,chosen,game.clock.toFixed(1),
        game.p.x.toFixed(0),game.p.y.toFixed(0),game.collected.size,game.relays.size,
        !!game.echo].join('/');
      if(fingerprint===previous)return;
      previous=fingerprint;
      const context=canvas.getContext('2d');
      if(context){renderBlueprint(context,current,{highContrast:document.documentElement.classList.contains('high-contrast')});}
      explanation.textContent=formatBlueprint(current);
    };
    buttons.forEach(button=>button.onclick=()=>{
      if(getMode()!=='play')return;
      chosen=Number(button.dataset.blueprintReality) as Reality;
      buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      previous='';refresh();
    });
    const timer=window.setInterval(refresh,350);
    refresh();
    return {refresh,dispose(){
      if(disposed)return;
      disposed=true;window.clearInterval(timer);
      buttons.forEach(b=>b.onclick=null);root.remove();
    }};
  }
}
