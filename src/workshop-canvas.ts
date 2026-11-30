namespace SV {
  export type WorkshopVisualKind='solid'|'inactive-solid'|'hazard'|'fragment'|'inactive-fragment'|
    'machine'|'sweep'|'relay'|'inactive-relay'|'gate'|'open-gate'|'plate'|'inactive-plate'|
    'spawn'|'exit'|'player'|'echo'|'grid'|'selected';
  export type WorkshopVisual={kind:WorkshopVisualKind;bounds:Rect;layer?:WorkshopLayer;index?:number;
    phase?:Reality;label?:string;priority:number;interactive:boolean};
  export type WorkshopScene={roomName:string;phase:Reality;marks:WorkshopVisual[];description:string;
    count:number;selected:WorkshopObjectRef|null;drawBounds:Rect};
  export type WorkshopRenderStyle={contrast?:boolean;motion?:boolean;grid?:number;
    time?:number;showInactive?:boolean;showLabels?:boolean;showSpans?:boolean};
  export type WorkshopHit={ref:WorkshopObjectRef;mark:WorkshopVisual;distance:number};
  export type WorkshopCanvasPos={x:number;y:number;inside:boolean};
  export type WorkshopView={width:number;height:number;dpr?:number;sourceWidth?:number;sourceHeight?:number};
  const WORKSHOP_TONES=['#51deed','#c9a1ff','#ffd080'];
  const WORKSHOP_LABELS=['PRIME','INVERSE','CHRONO'];
  const workshopVisualRect=(x:number,y:number,w:number,h:number):Rect=>({x,y,w,h});
  const workshopContain=(rect:Rect,x:number,y:number,margin=0):boolean=>x>=rect.x-margin&&x<=rect.x+rect.w+margin&&y>=rect.y-margin&&y<=rect.y+rect.h+margin;
  const workshopBounded=(r:Rect):Rect=>{
    const x=Math.max(0,Math.min(W,r.x)),y=Math.max(0,Math.min(H,r.y));
    return {x,y,w:Math.max(0,Math.min(W,r.x+r.w)-x),h:Math.max(0,Math.min(H,r.y+r.h)-y)};
  };
  const workshopVisible=(mask:number|undefined,phase:Reality):boolean=>(((mask??7)&(1<<phase))!==0);
  const workshopPickPoint=(p:WorkshopPoint,radius=11)=>workshopVisualRect(p.x-radius,p.y-radius,radius*2,radius*2);
  const workshopVisibleMachine=(machine:Machine,time:number):Rect=>{
    const t=Number.isFinite(time)?time:0;
    const ratio=.5-.5*Math.cos(2*Math.PI*(t/machine.period+machine.phase));
    return {x:machine.x+(machine.axis==='x'?machine.distance*ratio:0),
      y:machine.y+(machine.axis==='y'?machine.distance*ratio:0),w:machine.w,h:machine.h};
  };
  const workshopMachineSweep=(m:Machine):Rect=>({x:m.x,y:m.y,
    w:m.w+(m.axis==='x'?m.distance:0),h:m.h+(m.axis==='y'?m.distance:0)});
  /**
   * Converts level geometry into a stable, display-only scene. Every render
   * must be derived from the room, never modifying the source level or game.
   */
  export function buildWorkshopScene(room:Room,phase:Reality,options:{
    roomId?:string;showInactive?:boolean;selected?:WorkshopObjectRef|null;
    time?:number;game?:WorkshopSimulationState|null;
  }={}):WorkshopScene {
    if(![0,1,2].includes(phase))throw new Error('Workshop view requires a valid reality.');
    const marks:WorkshopVisual[]=[];
    const showInactive=options.showInactive??true;
    const append=(kind:WorkshopVisualKind,bounds:Rect,priority:number,
      layer?:WorkshopLayer,index?:number,label?:string,phaseValue?:Reality)=>{
      if(![bounds.x,bounds.y,bounds.w,bounds.h].every(Number.isFinite)||bounds.w<=0||bounds.h<=0)return;
      const clipped=workshopBounded(bounds);
      if(!clipped.w||!clipped.h)return;
      marks.push({kind,bounds:clipped,priority,interactive:layer!==undefined&&index!==undefined,
        ...(layer!==undefined?{layer}:{}),...(index!==undefined?{index}:{}),
        ...(label?{label}:{}),...(phaseValue!==undefined?{phase:phaseValue}:{})});
    };
    room.solids.forEach((solid,index)=>{
      const visible=workshopVisible(solid.mask,phase);
      if(visible||showInactive)append(visible?'solid':'inactive-solid',solid,20,'solids',index,
        solid.mask===undefined?'COMMON':`MASK ${solid.mask}`);
    });
    room.hazards.forEach((hazard,index)=>{
      if(workshopVisible(hazard.mask,phase)||showInactive){
        append(workshopVisible(hazard.mask,phase)?'hazard':'inactive-solid',hazard,55,'hazards',index,'HAZARD');
      }
    });
    room.machines.forEach((machine,index)=>{
      const sweep=workshopMachineSweep(machine);
      append('sweep',sweep,15,undefined,undefined,`${machine.kind.toUpperCase()} RANGE`);
      append('machine',workshopVisibleMachine(machine,options.time??options.game?.clock??0),65,'machines',index,machine.kind.toUpperCase());
    });
    const relays=options.game?.relays??new Set<string>();
    const echo=options.game?.echo??null;
    const gateOpen=(gate:Gate)=>{
      if(options.game)return options.game.gateOpen(gate);
      return false;
    };
    (room.gates??[]).forEach((gate,index)=>{
      append(gateOpen(gate)?'open-gate':'gate',gate,57,'gates',index,gate.relay);
    });
    (room.plates??[]).forEach((plate,index)=>{
      const visible=plate.reality===phase;
      if(visible||showInactive)append(visible?'plate':'inactive-plate',plate,45,'plates',index,plate.id,plate.reality);
    });
    (room.relays??[]).forEach((relay,index)=>{
      const visible=relay.reality===phase;
      if(!relays.has(relay.id)&&(visible||showInactive)){
        append(visible?'relay':'inactive-relay',workshopPickPoint(relay,13),70,'relays',index,relay.id,relay.reality);
      }
    });
    const collected=options.game?.collected??new Set<number>();
    room.shards.forEach((shard,index)=>{
      const visible=shard.reality===phase;
      if(!collected.has(index)&&(visible||showInactive)){
        append(visible?'fragment':'inactive-fragment',workshopPickPoint(shard,13),75,'shards',index,'FRAGMENT',shard.reality);
      }
    });
    append('exit',room.exit,35,undefined,undefined,'EXIT');
    append('spawn',workshopVisualRect(room.spawn.x,room.spawn.y,26,34),88,undefined,undefined,'START');
    if(echo&&echo.reality===phase)append('echo',echo.body,90,undefined,undefined,'ECHO',echo.reality);
    if(options.game){append('player',options.game.p,95,undefined,undefined,'PLAYER',options.game.reality as Reality);}
    const selected=options.selected??null;
    if(selected){
      const target=marks.find(mark=>mark.layer===selected.layer&&mark.index===selected.index);
      if(target)append('selected',target.bounds,99,undefined,undefined,'SELECTED');
    }
    const objects=marks.filter(mark=>mark.interactive).length;
    const description=`${room.name}. ${WORKSHOP_LABELS[phase]} reality. ${objects} visible objects. `+
      `${room.shards.length-(options.game?.collected.size??0)} fragments remain, `+
      `${(room.relays?.length??0)-(options.game?.relays.size??0)} relays remain. `+
      `Player spawn is (${room.spawn.x}, ${room.spawn.y}); portal at (${room.exit.x}, ${room.exit.y}).`;
    return {roomName:room.name,phase,marks,description,count:objects,selected,drawBounds:{x:0,y:0,w:W,h:H}};
  }
  export function workshopHitTest(scene:WorkshopScene,x:number,y:number,roomId:string,radius=8):WorkshopHit|null {
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(radius)||radius<0||radius>30)return null;
    const candidates=scene.marks.filter(mark=>mark.interactive&&workshopContain(mark.bounds,x,y,radius));
    const distance=(mark:WorkshopVisual)=>{
      const centerX=mark.bounds.x+mark.bounds.w/2,centerY=mark.bounds.y+mark.bounds.h/2;
      return Math.hypot(centerX-x,centerY-y);
    };
    candidates.sort((a,b)=>b.priority-a.priority||distance(a)-distance(b));
    const winner=candidates[0];
    return winner&&winner.layer!==undefined&&winner.index!==undefined?
      {ref:{roomId,layer:winner.layer,index:winner.index},mark:winner,distance:distance(winner)}:null;
  }
  export function workshopCanvasCoords(clientX:number,clientY:number,rect:{left:number;top:number;width:number;height:number},view:WorkshopView):WorkshopCanvasPos {
    if(![clientX,clientY,rect.left,rect.top,rect.width,rect.height,view.width,view.height].every(Number.isFinite)||
      rect.width<=0||rect.height<=0||view.width<=0||view.height<=0){
      return {x:0,y:0,inside:false};
    }
    const scale=Math.min(rect.width/view.width,rect.height/view.height);
    const usedWidth=view.width*scale,usedHeight=view.height*scale;
    const left=rect.left+(rect.width-usedWidth)/2,top=rect.top+(rect.height-usedHeight)/2;
    const x=(clientX-left)/scale,y=(clientY-top)/scale;
    return {x,y,inside:x>=0&&x<=view.width&&y>=0&&y<=view.height};
  }
  export function workshopViewFit(containerWidth:number,containerHeight:number,logicWidth=W,logicHeight=H):{width:number;height:number;scale:number} {
    if(![containerWidth,containerHeight,logicWidth,logicHeight].every(n=>Number.isFinite(n)&&n>0))throw new Error('Invalid workshop view dimensions.');
    const scale=Math.min(containerWidth/logicWidth,containerHeight/logicHeight);
    return {width:logicWidth*scale,height:logicHeight*scale,scale};
  }
  const workshopDrawRound=(ctx:CanvasRenderingContext2D,rect:Rect,radius:number,color:string,stroke?:string)=>{
    const r=Math.min(radius,rect.w/2,rect.h/2);
    ctx.beginPath();ctx.moveTo(rect.x+r,rect.y);ctx.lineTo(rect.x+rect.w-r,rect.y);
    ctx.quadraticCurveTo(rect.x+rect.w,rect.y,rect.x+rect.w,rect.y+r);
    ctx.lineTo(rect.x+rect.w,rect.y+rect.h-r);
    ctx.quadraticCurveTo(rect.x+rect.w,rect.y+rect.h,rect.x+rect.w-r,rect.y+rect.h);
    ctx.lineTo(rect.x+r,rect.y+rect.h);
    ctx.quadraticCurveTo(rect.x,rect.y+rect.h,rect.x,rect.y+rect.h-r);
    ctx.lineTo(rect.x,rect.y+r);
    ctx.quadraticCurveTo(rect.x,rect.y,rect.x+r,rect.y);ctx.closePath();
    ctx.fillStyle=color;ctx.fill();
    if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
  };
  const workshopDrawDiamond=(ctx:CanvasRenderingContext2D,cx:number,cy:number,r:number,color:string)=>{
    ctx.beginPath();ctx.moveTo(cx,cy-r);ctx.lineTo(cx+r,cy);
    ctx.lineTo(cx,cy+r);ctx.lineTo(cx-r,cy);ctx.closePath();ctx.fillStyle=color;ctx.fill();
  };
  const workshopImageText=(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,color:string)=>{
    ctx.save();ctx.font='bold 11px ui-monospace,monospace';ctx.textAlign='center';
    ctx.fillStyle='#020b13b9';const w=ctx.measureText(text).width;
    ctx.fillRect(x-w/2-5,y-12,w+10,16);
    ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore();
  };
  /** High-DPI safe, responsive editor drawing with no mutation of game state. */
  export function renderWorkshopScene(context:CanvasRenderingContext2D,scene:WorkshopScene,style:WorkshopRenderStyle={}):void {
    const contrast=style.contrast??false;
    const phase=scene.phase;
    const tone=contrast?'#ffffff':WORKSHOP_TONES[phase];
    context.save();
    context.clearRect(0,0,W,H);
    const gradient=context.createLinearGradient(0,0,W,H);
    gradient.addColorStop(0,contrast?'#000000':['#092e41','#24143c','#3d2b16'][phase]);
    gradient.addColorStop(1,contrast?'#111111':'#040813');
    context.fillStyle=gradient;context.fillRect(0,0,W,H);
    const grid=style.grid??16;
    if(!contrast&&grid>=4&&grid<=128){
      context.beginPath();context.strokeStyle='#ffffff0d';context.lineWidth=1;
      for(let x=0;x<=W;x+=grid){context.moveTo(x+.5,0);context.lineTo(x+.5,H);}
      for(let y=0;y<=H;y+=grid){context.moveTo(0,y+.5);context.lineTo(W,y+.5);}
      context.stroke();
    }
    for(const mark of scene.marks){
      const r=mark.bounds,cx=r.x+r.w/2,cy=r.y+r.h/2;
      context.save();
      switch(mark.kind){
        case 'solid':
          workshopDrawRound(context,r,2,contrast?'#777':'#29445c',tone);
          context.fillStyle=tone;context.globalAlpha=.45;context.fillRect(r.x+2,r.y+2,r.w-4,3);break;
        case 'inactive-solid':
          context.globalAlpha=contrast?.55:.24;
          context.strokeStyle=tone;context.lineWidth=1;context.setLineDash([6,6]);context.strokeRect(r.x,r.y,r.w,r.h);break;
        case 'hazard':
          context.fillStyle=contrast?'#fff':'#fa5268';context.fillRect(r.x,r.y,r.w,r.h);
          context.fillStyle=contrast?'#000':'#720f27';
          for(let x=r.x;x<r.x+r.w;x+=12){context.fillRect(x,r.y,5,r.h);}break;
        case 'gate':
          context.fillStyle=contrast?'#eee':'#9c4f85';context.globalAlpha=.7;context.fillRect(r.x,r.y,r.w,r.h);
          context.strokeStyle='#ffffff';context.lineWidth=2;context.strokeRect(r.x,r.y,r.w,r.h);break;
        case 'open-gate':
          context.strokeStyle='#71edb5';context.lineWidth=2;context.setLineDash([3,7]);context.strokeRect(r.x,r.y,r.w,r.h);break;
        case 'sweep':
          if(style.showSpans!==false){context.fillStyle=contrast?'#5b5b5b2d':'#fa40551d';context.fillRect(r.x,r.y,r.w,r.h);
          context.strokeStyle='#fa40558a';context.setLineDash([6,4]);context.strokeRect(r.x,r.y,r.w,r.h);}break;
        case 'machine':
          context.fillStyle=contrast?'#fff':'#e64a60';context.fillRect(r.x,r.y,r.w,r.h);
          context.fillStyle=contrast?'#000':'#ffe1cb';
          if(r.w>10)context.fillRect(r.x+r.w/2-2,r.y,4,r.h);break;
        case 'fragment':
          workshopDrawDiamond(context,cx,cy,Math.min(r.w,r.h)*.45,WORKSHOP_TONES[mark.phase??phase]);break;
        case 'inactive-fragment':
          context.globalAlpha=.24;
          workshopDrawDiamond(context,cx,cy,Math.min(r.w,r.h)*.45,WORKSHOP_TONES[mark.phase??phase]);break;
        case 'relay':case 'inactive-relay':
          context.globalAlpha=mark.kind==='inactive-relay'?.24:1;
          context.strokeStyle=WORKSHOP_TONES[mark.phase??phase];context.lineWidth=2;
          context.beginPath();context.arc(cx,cy,Math.max(5,r.w*.45),0,Math.PI*2);context.stroke();
          workshopDrawDiamond(context,cx,cy,6,context.strokeStyle as string);break;
        case 'plate':case 'inactive-plate':
          context.globalAlpha=mark.kind==='inactive-plate'?.3:1;
          context.fillStyle=WORKSHOP_TONES[mark.phase??phase];
          context.fillRect(r.x,r.y+r.h-7,r.w,7);
          context.strokeStyle=context.fillStyle as string;context.setLineDash([3,5]);context.strokeRect(r.x,r.y,r.w,r.h);break;
        case 'spawn':
          context.strokeStyle='#95eaff';context.setLineDash([3,4]);context.strokeRect(r.x,r.y,r.w,r.h);
          if(style.showLabels!==false)workshopImageText(context,'SPAWN',cx,r.y-8,'#c7fff8');break;
        case 'exit':
          context.strokeStyle='#80ffa6';context.lineWidth=3;context.strokeRect(r.x,r.y,r.w,r.h);
          context.fillStyle='#67e7a522';context.fillRect(r.x+3,r.y+3,r.w-6,r.h-6);
          if(style.showLabels!==false)workshopImageText(context,'EXIT',cx,r.y-8,'#91ffb8');break;
        case 'echo':
          context.globalAlpha=.55;workshopDrawRound(context,r,5,'#bc96ff','#fff');break;
        case 'player':
          workshopDrawRound(context,r,6,'#d9f7ff',tone);context.fillStyle='#194052';
          context.fillRect(r.x+4,r.y+7,r.w-8,10);break;
        case 'selected':
          context.strokeStyle='#ffffff';context.lineWidth=3;
          context.setLineDash([9,5]);context.strokeRect(r.x-5,r.y-5,r.w+10,r.h+10);break;
        case 'grid':break;
      }
      if(style.showLabels!==false&&mark.label&&mark.kind!=='spawn'&&mark.kind!=='exit'&&mark.kind!=='selected'&&
        mark.kind!=='inactive-solid'&&mark.kind!=='inactive-fragment'&&mark.kind!=='inactive-relay'&&mark.kind!=='inactive-plate'&&
        (mark.layer==='gates'||mark.layer==='relays'||mark.layer==='plates')){
        workshopImageText(context,mark.label,cx,r.y-9,contrast?'#fff':tone);
      }
      context.restore();
    }
    context.fillStyle=contrast?'#fff':tone;
    context.font='bold 15px ui-monospace,monospace';
    context.fillText(`WORKSHOP // ${WORKSHOP_LABELS[phase]}`,20,70);
    context.fillStyle='#ffffffb7';context.font='12px ui-monospace,monospace';
    context.fillText(scene.roomName,20,88);
    context.restore();
  }
  export function workshopCanvasAlt(scene:WorkshopScene):string {
    const groups=new Map<string,number>();
    for(const mark of scene.marks){
      if(mark.kind==='selected'||mark.kind==='sweep'||mark.kind==='inactive-solid')continue;
      groups.set(mark.kind,(groups.get(mark.kind)??0)+1);
    }
    const types=[...groups.entries()].map(([type,n])=>`${n} ${type.split('-').join(' ')}${n===1?'':'s'}`).join(', ');
    return `${scene.description} Map contains ${types||'no objects'}. Use the textual object list to inspect precise positions.`;
  }
  export function workshopObjectGeometry(obj:WorkshopObject,layer:WorkshopLayer):Rect {
    if(layer==='shards'||layer==='relays')return workshopPickPoint(obj,12);
    return {x:obj.x,y:obj.y,w:(obj as Rect).w,h:(obj as Rect).h};
  }
  export function workshopSelectionDescription(ref:WorkshopObjectRef,project:WorkshopProject):string {
    const obj=workshopObjectAt(project,ref);
    const type=ref.layer.slice(0,-1);
    const pieces=[`${type} ${ref.index+1}`,`x ${obj.x}`,`y ${obj.y}`];
    const rect=obj as Rect;
    if(rect.w!==undefined)pieces.push(`width ${rect.w}`,`height ${rect.h}`);
    if('reality'in obj)pieces.push(`reality ${WORKSHOP_LABELS[obj.reality]}`);
    if('mask'in obj&&obj.mask!==undefined)pieces.push(`mask ${obj.mask}`);
    if('id'in obj)pieces.push(`id ${obj.id}`);
    if('relay'in obj)pieces.push(`linked to ${obj.relay}`);
    if('kind'in obj)pieces.push(`kind ${obj.kind}`);
    return pieces.join('; ')+'.';
  }
}
