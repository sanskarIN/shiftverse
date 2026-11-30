namespace SV {
  export type CoverageEvent='jump'|'shift'|'blocked-shift'|'death'|'restart'|
    'fragment'|'relay'|'echo-set'|'echo-recall'|'gate-open'|'phase-plate'|'freeze';
  export type CoverageEventCount={event:CoverageEvent;count:number;firstFrame:number|null};
  export type CoverageLocation={kind:'fragment'|'relay'|'gate'|'plate';id:string;reality:Reality|null;firstFrame:number|null};
  export type CoverageReport={
    format:'shiftverse-playtest-coverage';schema:1;startRoom:number;
    totalFrames:number;observedFrames:number;ignoredFrames:number;geometryKnown:boolean;
    phaseFrames:[number,number,number];phaseChanges:number;
    movementFrames:number;idleFrames:number;groundedFrames:number;airborneFrames:number;
    simultaneousDirections:number;chronoFrozenFrames:number;
    jumpPresses:number;shiftPresses:number;echoPresses:number;directSelectPresses:number;
    eventCounts:CoverageEventCount[];
    locations:CoverageLocation[];
    observedPhases:Reality[];
    flags:string[];
    notes:string[];
    fingerprint:string;
  };
  export type CoverageComparison={
    format:'shiftverse-playtest-coverage-comparison';schema:1;
    room:number;beforeFrames:number;afterFrames:number;
    addedFlags:string[];removedFlags:string[];
    newlyObservedLocations:string[];noLongerObservedLocations:string[];
    phaseShareChange:[number,number,number];
    eventChanges:{event:CoverageEvent;before:number;after:number;change:number}[];
    notes:string[];
  };
  type CoverageGame=ReplayState&{
    readonly room?:Room;
    readonly event?:string;
    gateOpen?:(gate:Gate)=>boolean;
  };
  const coverageEvents:CoverageEvent[]=[
    'jump','shift','blocked-shift','death','restart','fragment','relay',
    'echo-set','echo-recall','gate-open','phase-plate','freeze'
  ];
  const coverageOverlap=(a:Rect,b:Rect)=>
    a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const coveragePercent=(number:number)=>Math.round(number*10000)/10000;
  const coverageEventMap=()=>new Map<CoverageEvent,{count:number;firstFrame:number|null}>(
    coverageEvents.map(event=>[event,{count:0,firstFrame:null}]));
  const coverageInputPressed=(current:boolean,previous:boolean)=>current&&!previous;
  const coveragePositionValid=(g:CoverageGame)=>
    Number.isFinite(g.p.x)&&Number.isFinite(g.p.y)&&
    Number.isFinite(g.p.w)&&Number.isFinite(g.p.h)&&g.p.w>0&&g.p.h>0&&
    g.p.x>=-.01&&g.p.x+g.p.w<=W+.01;

  /**
   * The observer advances a fresh game instance through a verified input tape.
   * It never writes saves or interacts with the active browser Game instance.
   * These are observed mechanics, not proof that every edge case is covered.
   */
  export class PlaytestCoverageBuilder {
    private readonly player:ReplayPlayer;
    private readonly sourceRoom:Room|null;
    private readonly roomIndex:number;
    private readonly counters=coverageEventMap();
    private readonly observed=new Map<string,CoverageLocation>();
    private readonly phase:[number,number,number]=[0,0,0];
    private readonly flags=new Set<string>();
    private observedFrames=0;
    private ignoredFrames=0;
    private changes=0;
    private movements=0;
    private idles=0;
    private grounded=0;
    private airborne=0;
    private simultaneousDirections=0;
    private chronoFrozen=0;
    private jumpPresses=0;
    private shiftPresses=0;
    private echoPresses=0;
    private directSelectPresses=0;
    private priorInput:Input={};
    constructor(tape:ReplayTape,game:CoverageGame){
      this.player=new ReplayPlayer(tape,game);
      this.roomIndex=tape.startLevel;
      this.sourceRoom=game.room??null;
      if(this.sourceRoom)this.seedTargets(this.sourceRoom);
    }
    get totalFrames(){return this.player.tape.frameCount;}
    get position(){return this.player.position;}
    get complete(){return this.player.complete;}
    private seedTargets(room:Room):void {
      room.shards.forEach((shard,index)=>this.observed.set(`fragment:${index}`,
        {kind:'fragment',id:String(index),reality:shard.reality,firstFrame:null}));
      for(const relay of room.relays??[]){
        this.observed.set(`relay:${relay.id}`,
          {kind:'relay',id:relay.id,reality:relay.reality,firstFrame:null});
      }
      for(const gate of room.gates??[]){
        this.observed.set(`gate:${gate.relay}`,
          {kind:'gate',id:gate.relay,reality:null,firstFrame:null});
      }
      for(const plate of room.plates??[]){
        this.observed.set(`plate:${plate.id}`,
          {kind:'plate',id:plate.id,reality:plate.reality,firstFrame:null});
      }
    }
    private note(event:CoverageEvent,frame:number,count=1):void {
      if(count<=0)return;
      const entry=this.counters.get(event)!;
      entry.count+=count;
      if(entry.firstFrame===null)entry.firstFrame=frame;
      this.flags.add(event);
    }
    private visit(kind:CoverageLocation['kind'],id:string,frame:number):void {
      const location=this.observed.get(`${kind}:${id}`);
      if(location&&location.firstFrame===null)location.firstFrame=frame;
    }
    private openGate(gate:Gate,game:CoverageGame):boolean {
      if(game.gateOpen)return game.gateOpen(gate);
      if(game.relays.has(gate.relay))return true;
      return (this.sourceRoom?.plates??[]).some(plate=>
        plate.id===gate.relay&&game.echo?.reality===plate.reality&&
        !!game.echo&&coverageOverlap(game.echo.body,plate));
    }
    advance(frames:number):number {
      if(!Number.isSafeInteger(frames)||frames<0||frames>24000){
        throw new Error('Invalid playtest coverage batch.');
      }
      let moved=0;
      while(moved<frames&&!this.player.complete){
        const game=this.player.game as CoverageGame;
        const oldLevel=game.level,oldReality=game.reality,oldClock=game.clock;
        const oldDeaths=game.deaths,oldEcho=game.echo;
        const oldCollected=new Set(game.collected),oldRelays=new Set(game.relays);
        const oldGates=this.sourceRoom?.gates?.map(g=>this.openGate(g,game))??[];
        // Recorder inputs are canonical; retrieve the exact next input without
        // speculatively consuming the replay player's internal cursor.
        const input=this.player.peekInput()!;
        this.player.next();moved++;
        const frame=this.player.position;
        const next=this.player.game as CoverageGame;
        if(!coveragePositionValid(next)||![0,1,2].includes(next.reality)||
           !Number.isFinite(next.clock)||next.deaths<oldDeaths){
          throw new Error(`Corrupt gameplay state observed at coverage frame ${frame}.`);
        }
        const changedRoom=oldLevel!==next.level;
        if(changedRoom)this.flags.add('room-transition');
        if(oldLevel!==this.roomIndex||changedRoom){
          this.ignoredFrames++;
          this.priorInput=input;
          continue;
        }
        this.observedFrames++;
        const reality=next.reality as Reality;
        this.phase[reality]++;
        if(reality!==oldReality){this.changes++;this.note('shift',frame);}
        const left=!!input.left,right=!!input.right;
        if(left||right)this.movements++;else this.idles++;
        if(left&&right)this.simultaneousDirections++;
        if(next.grounded)this.grounded++;else this.airborne++;
        if(coverageInputPressed(!!input.jump,!!this.priorInput.jump))this.jumpPresses++;
        if(coverageInputPressed(!!input.shift,!!this.priorInput.shift))this.shiftPresses++;
        if(coverageInputPressed(!!input.echo,!!this.priorInput.echo))this.echoPresses++;
        if(input.reality!==undefined&&input.reality!==this.priorInput.reality)this.directSelectPresses++;
        this.priorInput=input;
        if(reality===2&&next.clock===oldClock){
          this.chronoFrozen++;this.note('freeze',frame);
        }
        if(next.event==='jump')this.note('jump',frame);
        if(next.event==='blocked')this.note('blocked-shift',frame);
        if(next.event==='restart')this.note('restart',frame);
        if(next.event==='death')this.note('death',frame);
        if(next.deaths>oldDeaths&&next.event!=='death')this.note('death',frame,next.deaths-oldDeaths);
        if(oldEcho===null&&next.echo!==null)this.note('echo-set',frame);
        if(oldEcho!==null&&next.echo===null)this.note('echo-recall',frame);
        for(const index of next.collected){
          if(oldCollected.has(index))continue;
          this.note('fragment',frame);
          this.visit('fragment',String(index),frame);
        }
        for(const id of next.relays){
          if(oldRelays.has(id))continue;
          this.note('relay',frame);
          this.visit('relay',id,frame);
        }
        if(this.sourceRoom){
          for(const [index,gate] of (this.sourceRoom.gates??[]).entries()){
            const isOpen=this.openGate(gate,next);
            if(isOpen)this.visit('gate',gate.relay,frame);
            if(isOpen&&!oldGates[index])this.note('gate-open',frame);
          }
          for(const plate of this.sourceRoom.plates??[]){
            if(next.echo?.reality!==plate.reality||!next.echo)continue;
            if(coverageOverlap(next.echo.body,plate)){
              const target=this.observed.get(`plate:${plate.id}`);
              if(target?.firstFrame===null){
                this.visit('plate',plate.id,frame);
                this.note('phase-plate',frame);
              }
            }
          }
        }
      }
      return moved;
    }
    finish():CoverageReport {
      if(!this.complete)throw new Error('Playtest coverage needs the complete verified replay.');
      this.player.verify();
      const tape=this.player.tape;
      if(this.observedFrames+this.ignoredFrames!==tape.frameCount){
        throw new Error('Playtest coverage frame accounting failed.');
      }
      if(this.phase.reduce((a,b)=>a+b,0)!==this.observedFrames){
        throw new Error('Playtest coverage reality counters are inconsistent.');
      }
      const locations=[...this.observed.values()].map(location=>({...location}));
      const uncovered=locations.filter(x=>x.firstFrame===null);
      const notes:string[]=[];
      if(!this.sourceRoom){
        notes.push('The engine did not expose room geometry; objective coverage is unavailable.');
      }
      if(uncovered.length){
        notes.push(`${uncovered.length} room objects were not observed activating or being collected in this recording.`);
      }
      if(this.ignoredFrames){
        notes.push(`${this.ignoredFrames} frame(s) after a room transition were excluded from room observations.`);
      }
      notes.push('Observed behavior coverage does not establish puzzle solvability, fairness or accessibility.');
      return {
        format:'shiftverse-playtest-coverage',schema:1,startRoom:this.roomIndex,
        totalFrames:tape.frameCount,observedFrames:this.observedFrames,ignoredFrames:this.ignoredFrames,
        geometryKnown:this.sourceRoom!==null,
        phaseFrames:[...this.phase],phaseChanges:this.changes,
        movementFrames:this.movements,idleFrames:this.idles,groundedFrames:this.grounded,
        airborneFrames:this.airborne,simultaneousDirections:this.simultaneousDirections,
        chronoFrozenFrames:this.chronoFrozen,jumpPresses:this.jumpPresses,
        shiftPresses:this.shiftPresses,echoPresses:this.echoPresses,
        directSelectPresses:this.directSelectPresses,
        eventCounts:coverageEvents.map(event=>({event,...this.counters.get(event)!})),
        locations,observedPhases:this.phase.map((frames,i)=>frames?i:-1)
          .filter(index=>index>=0) as Reality[],
        flags:[...this.flags].sort(),notes,fingerprint:replayHash(this.player.game)
      };
    }
  }
  export function buildPlaytestCoverage(raw:string,roomCount:number,
    createGame:(room:number)=>CoverageGame):CoverageReport {
    const tape=parseReplay(raw,roomCount);
    const observer=new PlaytestCoverageBuilder(tape,createGame(tape.startLevel));
    while(!observer.complete)observer.advance(1200);
    return observer.finish();
  }
  export async function buildPlaytestCoverageCooperatively(
    raw:string,roomCount:number,createGame:(room:number)=>CoverageGame,
    progress:(done:number,total:number)=>void=()=>{},
    cancelled:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
  ):Promise<CoverageReport> {
    const tape=parseReplay(raw,roomCount);
    const observer=new PlaytestCoverageBuilder(tape,createGame(tape.startLevel));
    while(!observer.complete){
      if(cancelled())throw new Error('Playtest coverage cancelled.');
      observer.advance(240);
      progress(observer.position,observer.totalFrames);
      if(!observer.complete)await yieldControl();
    }
    if(cancelled())throw new Error('Playtest coverage cancelled.');
    return observer.finish();
  }
  function checkedCoverage(report:CoverageReport):void {
    if(!report||report.format!=='shiftverse-playtest-coverage'||report.schema!==1||
       !Number.isSafeInteger(report.startRoom)||report.startRoom<0||
       !Number.isSafeInteger(report.totalFrames)||report.totalFrames<1||
       !Number.isSafeInteger(report.observedFrames)||report.observedFrames<0||
       !Number.isSafeInteger(report.ignoredFrames)||report.ignoredFrames<0||
       typeof report.geometryKnown!=='boolean'||
       report.totalFrames!==report.observedFrames+report.ignoredFrames||
       !Array.isArray(report.phaseFrames)||report.phaseFrames.length!==3||
       report.phaseFrames.some(x=>!Number.isSafeInteger(x)||x<0)||
       report.phaseFrames.reduce((sum,x)=>sum+x,0)!==report.observedFrames||
       !Array.isArray(report.flags)||!report.flags.every(x=>typeof x==='string')||
       !Array.isArray(report.locations)||report.locations.length>15000||
       !Array.isArray(report.eventCounts)||report.eventCounts.length!==coverageEvents.length){
      throw new Error('Invalid playtest coverage report.');
    }
    for(let i=0;i<coverageEvents.length;i++){
      const entry=report.eventCounts[i];
      if(entry.event!==coverageEvents[i]||!Number.isSafeInteger(entry.count)||entry.count<0||
         !(entry.firstFrame===null||Number.isSafeInteger(entry.firstFrame)&&entry.firstFrame>=1&&entry.firstFrame<=report.totalFrames)||
         (entry.count===0)!==(entry.firstFrame===null)){
        throw new Error('Invalid playtest event counters.');
      }
    }
    for(const location of report.locations){
      if(!location||!['fragment','relay','gate','plate'].includes(location.kind)||
         typeof location.id!=='string'||location.id.length>128||
         !(location.reality===null||[0,1,2].includes(location.reality))||
         !(location.firstFrame===null||Number.isSafeInteger(location.firstFrame)&&
           location.firstFrame>=1&&location.firstFrame<=report.totalFrames)){
        throw new Error('Invalid playtest coverage locations.');
      }
    }
  }
  export function comparePlaytestCoverage(before:CoverageReport,after:CoverageReport):CoverageComparison {
    checkedCoverage(before);checkedCoverage(after);
    if(before.startRoom!==after.startRoom){
      throw new Error('Playtest coverage comparisons require the same starting room.');
    }
    const previous=new Set(before.flags),latest=new Set(after.flags);
    const locations=(report:CoverageReport)=>new Set(report.locations
      .filter(target=>target.firstFrame!==null).map(target=>`${target.kind}:${target.id}`));
    const a=locations(before),b=locations(after);
    return {
      format:'shiftverse-playtest-coverage-comparison',schema:1,room:before.startRoom,
      beforeFrames:before.totalFrames,afterFrames:after.totalFrames,
      addedFlags:[...latest].filter(x=>!previous.has(x)).sort(),
      removedFlags:[...previous].filter(x=>!latest.has(x)).sort(),
      newlyObservedLocations:[...b].filter(x=>!a.has(x)).sort(),
      noLongerObservedLocations:[...a].filter(x=>!b.has(x)).sort(),
      phaseShareChange:before.phaseFrames.map((n,i)=>coveragePercent(
        after.phaseFrames[i]/Math.max(1,after.observedFrames)-
        n/Math.max(1,before.observedFrames))) as [number,number,number],
      eventChanges:coverageEvents.map((event,i)=>({event,
        before:before.eventCounts[i].count,after:after.eventCounts[i].count,
        change:after.eventCounts[i].count-before.eventCounts[i].count})),
      notes:[
        'Counts describe recorded behavior, not the quality or difficulty of a room.',
        'Input counters count press edges; event counters represent observed engine events.'
      ]
    };
  }
  export function describePlaytestCoverage(report:CoverageReport):string {
    checkedCoverage(report);
    const activity=report.eventCounts.filter(e=>e.count>0).map(e=>
      `${e.event}: ${e.count} (first at frame ${e.firstFrame})`);
    const misses=report.locations.filter(x=>x.firstFrame===null);
    return [
      `Room ${report.startRoom+1} · verified replay coverage`,
      `${report.observedFrames}/${report.totalFrames} frames observed in the starting room`,
      `Time by reality: ${report.phaseFrames.map((n,i)=>`${['PRIME','INVERSE','CHRONO'][i]} ${n}`).join(' · ')}`,
      `Moving ${report.movementFrames} frames · idle ${report.idleFrames}`,
      `Grounded ${report.groundedFrames} frames · airborne ${report.airborneFrames}`,
      `Jump presses ${report.jumpPresses} · shift presses ${report.shiftPresses} · direct reality selections ${report.directSelectPresses}`,
      `Chrono stopped machine-time during ${report.chronoFrozenFrames} frames`,
      ...activity,
      misses.length?`Not yet observed: ${misses.map(x=>`${x.kind} ${x.id}`).join(', ')}`:
        'Every defined room object was observed at least once.',
      ...report.notes
    ].join('\n');
  }
  export function describeCoverageComparison(report:CoverageComparison):string {
    return [
      `Room ${report.room+1} · coverage comparison`,
      `Before ${report.beforeFrames} frames · after ${report.afterFrames} frames`,
      `Newly observed behaviors: ${report.addedFlags.join(', ')||'none'}`,
      `No longer observed: ${report.removedFlags.join(', ')||'none'}`,
      `Newly observed objectives: ${report.newlyObservedLocations.join(', ')||'none'}`,
      `No longer observed objectives: ${report.noLongerObservedLocations.join(', ')||'none'}`,
      ...report.notes
    ].join('\n');
  }
}
