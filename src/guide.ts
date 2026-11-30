namespace SV {
  export type SceneFocusKind = 'fragment'|'relay'|'plate'|'exit';
  export type SceneFocus = {
    kind:SceneFocusKind;
    label:string;
    reality:Reality;
    x:number;
    y:number;
    distance:number;
    direction:string;
  };
  export type SceneReport = {
    room:string;
    reality:string;
    gravity:string;
    goal:string;
    focus:SceneFocus;
    fragments:number;
    relays:number;
    blockedGates:number;
    machines:number;
    warning:string;
    summary:string;
  };
  export interface SceneGame {
    level:number;
    room:Room;
    reality:Reality;
    p:Rect;
    complete:boolean;
    collected:Set<number>;
    relays:Set<string>;
    echo:Echo|null;
    clock:number;
    gateOpen(gate:Gate):boolean;
  }

  const guideSquare=(r:Rect)=>({x:r.x+r.w/2,y:r.y+r.h/2});
  const guideClean=(value:number)=>Number.isFinite(value)?value:0;
  const guideAxis=(delta:number,negative:string,positive:string,threshold:number)=>
    delta < -threshold?negative:delta>threshold?positive:'';
  function guideDirection(dx:number,dy:number):string {
    const horizontal=guideAxis(dx,'left','right',42),vertical=guideAxis(dy,'above','below',46);
    if(horizontal&&vertical)return `${horizontal} and ${vertical}`;
    return horizontal||vertical||'at your position';
  }
  function guideDistance(dx:number,dy:number):number {
    return Math.round(Math.sqrt(dx*dx+dy*dy));
  }
  function guideFocus(kind:SceneFocusKind,label:string,reality:Reality,x:number,y:number,player:{x:number;y:number}):SceneFocus {
    const dx=x-player.x,dy=y-player.y;
    return {kind,label,reality,x,y,distance:guideDistance(dx,dy),direction:guideDirection(dx,dy)};
  }
  function guideName(reality:Reality):string {
    return ['Prime','Inverse','Chrono'][reality];
  }
  const GUIDE_MAX_OBJECTIVES=128;

  /** Optional, non-spoiler spatial summary. Never claims a straight-line target is reachable. */
  export function describeScene(game:SceneGame):SceneReport {
    const room=game.room;
    const player=guideSquare(game.p);
    const candidates:SceneFocus[]=[];
    let remaining=0;
    const shards=Array.isArray(room.shards)?room.shards:[];
    for(let i=0;i<Math.min(shards.length,GUIDE_MAX_OBJECTIVES);i++){
      const shard=shards[i];
      if(game.collected.has(i))continue;
      remaining++;
      candidates.push(guideFocus('fragment',`${guideName(shard.reality)} fragment`,shard.reality,
        guideClean(shard.x),guideClean(shard.y),player));
    }
    const relays=Array.isArray(room.relays)?room.relays:[];
    let outstandingRelays=0;
    for(const relay of relays.slice(0,GUIDE_MAX_OBJECTIVES)){
      if(game.relays.has(relay.id))continue;
      outstandingRelays++;
      candidates.push(guideFocus('relay',`${guideName(relay.reality)} relay`,relay.reality,
        guideClean(relay.x),guideClean(relay.y),player));
    }
    const gates=Array.isArray(room.gates)?room.gates:[];
    const plates=Array.isArray(room.plates)?room.plates:[];
    let needsEcho=false;
    for(const plate of plates.slice(0,GUIDE_MAX_OBJECTIVES)){
      const linkedGates=gates.filter(g=>g.relay===plate.id);
      const held=linkedGates.length>0&&linkedGates.every(g=>game.gateOpen(g));
      if(!held){
        needsEcho=true;
        const center=guideSquare(plate);
        candidates.push(guideFocus('plate',`${guideName(plate.reality)} echo plate`,plate.reality,center.x,center.y,player));
      }
    }
    const exit=guideSquare(room.exit);
    if(candidates.length===0 || game.complete){
      candidates.length=0;
      candidates.push(guideFocus('exit','active exit portal',game.reality,exit.x,exit.y,player));
    }
    // Current-reality objects take priority, followed by minimal geometric
    // distance. The guide describes directions, not a complete puzzle route.
    candidates.sort((a,b)=>
      Number(a.reality!==game.reality)-Number(b.reality!==game.reality)
      || a.distance-b.distance
      || (a.kind<b.kind?-1:a.kind>b.kind?1:0)
      || a.x-b.x || a.y-b.y
    );
    const focus=candidates[0];
    const blockedGates=gates.filter(g=>!game.gateOpen(g)).length;
    const machineCount=(room.machines??[]).length;
    const hazards=(room.hazards??[]).length;
    const gravity=game.reality===1?'upward toward ceiling':'downward toward floor';
    const reality=guideName(game.reality);
    const goal=focus.kind==='exit'?'Exit is unlocked; reach the portal.':
      `Nearest objective to consider: ${focus.label}, ${focus.direction} (${focus.distance} game units away).`;
    const phaseMismatch=focus.reality!==game.reality;
    const warning=phaseMismatch
      ?`Target belongs to ${guideName(focus.reality)}. Shift realities when you are clear of solid walls.`
      :focus.kind==='plate'?'Stand on the plate and anchor an echo with E while grounded.':
        blockedGates>0?`${blockedGates} security gate${blockedGates===1?' remains':'s remain'} closed. A relay or anchored echo may open them.`:
          machineCount>0?'Moving machinery is active outside Chrono. Chrono pauses machinery only.':'Check your footing before jumping or shifting.';
    const hazardsLine=hazards?`${hazards} fixed hazard${hazards===1?'':'s'} in the room.`:'';
    const machineLine=machineCount?`${machineCount} moving machine${machineCount===1?'':'s'}; ${game.reality===2?'frozen in Chrono':'currently active'}.`:'';
    const echoLine=needsEcho?'At least one pressure plate needs a held echo.':
      game.echo?'A phase echo is anchored.':'';
    const summary=[
      `${room.name}. ${reality} reality, gravity ${gravity}.`,
      `${remaining} fragments and ${outstandingRelays} relays remaining.`,
      goal,warning,hazardsLine,machineLine,echoLine
    ].filter(Boolean).join(' ');
    return {room:room.name,reality,gravity,goal,focus,fragments:remaining,
      relays:outstandingRelays,blockedGates,machines:machineCount,warning,summary};
  }

  /** Plain text for keyboard users, assistive tech, and issue reports. */
  export function formatSceneReport(report:SceneReport):string {
    const parts=[
      report.room,
      `Reality: ${report.reality}. Gravity: ${report.gravity}.`,
      `Remaining: ${report.fragments} fragments, ${report.relays} relays, ${report.blockedGates} closed gates.`,
      report.goal,report.warning
    ];
    return parts.join('\n');
  }

  export type SceneGuideControl={update():void;dispose():void;readonly open:boolean};

  /** Accessible, optional hint panel mounted beside the existing clue control. */
  export function installSceneGuide(
    getGame:()=>SceneGame,
    getMode:()=>string,
    target:ParentNode=document
  ):SceneGuideControl {
    const parent=target.querySelector('.hintRow');
    if(!parent||!parent.parentNode){
      return {update(){},dispose(){},get open(){return false;}};
    }
    // Avoid creating duplicate timers or DOM IDs during browser hot reinitialization.
    const existing=target.querySelector('#sceneGuide');
    if(existing){
      return {update(){},dispose(){},get open(){return false;}};
    }
    const root=document.createElement('section');
    root.id='sceneGuide';
    root.className='scene-guide';
    const button=document.createElement('button');
    button.id='sceneGuideBtn';
    button.type='button';
    button.textContent='Describe scene';
    button.setAttribute('aria-controls','sceneGuideText');
    button.setAttribute('aria-expanded','false');
    const text=document.createElement('p');
    text.id='sceneGuideText';
    text.className='scene-guide-text';
    text.hidden=true;
    text.setAttribute('role','region');
    text.setAttribute('aria-label','Current puzzle scene');
    const refreshButton=document.createElement('button');
    refreshButton.id='sceneGuideRefresh';
    refreshButton.type='button';
    refreshButton.textContent='Refresh position';
    refreshButton.hidden=true;
    const style=document.createElement('style');
    style.textContent=[
      '.scene-guide{margin:5px 0 9px;font-size:12px;line-height:1.5}',
      '.scene-guide button{min-height:34px;font-size:12px}',
      '.scene-guide-text{margin:8px 0 0;padding:10px 12px;background:#111f32;border-left:3px solid var(--accent);color:#dbe7f6;white-space:pre-line}',
      '.high-contrast .scene-guide-text{background:#000;color:#fff;border-color:#fff}',
      '@media(max-width:550px){.scene-guide button{min-height:40px}.scene-guide-text{font-size:12px}}'
    ].join('');
    root.append(button,refreshButton,text);
    parent.parentNode.insertBefore(root,parent.nextSibling);
    root.append(style);
    let open=false, previous='',signature='';
    // Positional narration is explicit, not continuous: otherwise screen readers
    // repeat a new paragraph whenever the player moves a few pixels.
    const update=(force=false)=>{
      const playable=getMode()==='play';
      button.disabled=!playable;
      refreshButton.disabled=!playable;
      if(!playable){
        if(open){open=false;button.setAttribute('aria-expanded','false');text.hidden=true;refreshButton.hidden=true;}
        previous='';signature='';
        return;
      }
      if(!open)return;
      const game=getGame();
      const semantic=[game.level,game.reality,[...game.collected].sort((a,b)=>a-b).join(','),
        [...game.relays].sort().join(','),game.echo?.reality??-1,
        game.echo?`${Math.round(game.echo.body.x)},${Math.round(game.echo.body.y)}`:'none',
        game.complete].join('|');
      if(!force&&semantic===signature)return;
      const next=formatSceneReport(describeScene(game));
      if(next!==previous){text.textContent=next;previous=next;}
      signature=semantic;
    };
    button.onclick=()=>{
      if(getMode()!=='play')return;
      open=!open;
      button.setAttribute('aria-expanded',String(open));
      text.hidden=!open;
      refreshButton.hidden=!open;
      previous='';signature='';
      update(true);
    };
    refreshButton.onclick=()=>update(true);
    // Poll only for room/phase/objective changes; users request positional detail manually.
    const timer=window.setInterval(update,350);
    update();
    return {
      get open(){return open;},
      update,
      dispose(){window.clearInterval(timer);button.onclick=null;refreshButton.onclick=null;root.remove();}
    };
  }
}
