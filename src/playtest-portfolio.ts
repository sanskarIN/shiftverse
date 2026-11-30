namespace SV {
  export type PlaytestSample={id:string;label:string;replay:ReplayTape};
  export type PortfolioCase={
    id:string;label:string;room:number;frames:number;
    observedFrames:number;fingerprint:string;coveredFlags:string[];
    observedTargets:number;definedTargets:number;
  };
  export type PortfolioTarget={
    kind:CoverageLocation['kind'];id:string;reality:Reality|null;
    observedRuns:number;missedRuns:number;firstSeenCase:string|null;
  };
  export type PortfolioEvent={event:CoverageEvent;runs:number;count:number};
  export type PortfolioRoom={
    room:number;attempts:number;frames:number;observedFrames:number;
    phaseFrames:[number,number,number];phaseRuns:[number,number,number];
    transitions:number;faults:number;movementFrames:number;
    eventTotals:PortfolioEvent[];observedFlags:string[];
    objectivesKnown:boolean;targetsTotal:number;targetsEverObserved:number;
    targetsAlwaysMissed:PortfolioTarget[];targets:PortfolioTarget[];
    cases:string[];
  };
  export type PlaytestPortfolio={
    format:'shiftverse-playtest-portfolio';schema:1;
    roomsInCampaign:number;recordings:number;frames:number;
    perRoom:PortfolioRoom[];cases:PortfolioCase[];
    untestedRooms:number[];incompleteObjectives:number[];
    notes:string[];digest:string;
  };
  type PortfolioGame=ReplayState&{readonly room?:Room;readonly event?:string;
    gateOpen?:(gate:Gate)=>boolean;};
  const portfolioId=(id:string)=>
    typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,48}$/.test(id);
  const portfolioLabel=(label:string)=>
    typeof label==='string'&&label.length>0&&label.length<=110&&
    label.trim().length>0&&!/[\u0000-\u001f\u007f]/.test(label);
  const portfolioKey=(target:CoverageLocation)=>`${target.kind}:${target.id}`;
  type PortfolioPrepared={id:string;label:string;replay:ReplayTape};
  function portfolioPrepare(samples:readonly PlaytestSample[],roomCount:number):PortfolioPrepared[]{
    if(!Number.isSafeInteger(roomCount)||roomCount<1||roomCount>100||
       !Array.isArray(samples)||samples.length<1||samples.length>40){
      throw new Error('Playtest portfolio requires 1 to 40 traces and a valid campaign size.');
    }
    const seen=new Set<string>(),prepared:PortfolioPrepared[]=[];
    let totalFrames=0;
    for(const candidate of samples){
      if(!candidate||!portfolioId(candidate.id)||!portfolioLabel(candidate.label)||
         seen.has(candidate.id)){
        throw new Error('Playtest portfolio contains a malformed or duplicate identifier.');
      }
      const replay=parseReplay(JSON.stringify(candidate.replay),roomCount);
      seen.add(candidate.id);
      totalFrames+=replay.frameCount;
      if(totalFrames>REPLAY_MAX_FRAMES*8){
        throw new Error('Playtest portfolio exceeds the maximum combined verification duration.');
      }
      prepared.push({id:candidate.id,label:candidate.label,replay});
    }
    return prepared;
  }
  function portfolioCombine(results:{sample:PortfolioPrepared;report:CoverageReport}[],
    roomCount:number):PlaytestPortfolio {
    const groups=new Map<number,typeof results>();
    for(const result of results){
      const room=result.sample.replay.startLevel;
      if(room!==result.report.startRoom||result.sample.replay.frameCount!==result.report.totalFrames){
        throw new Error('Portfolio replay evidence does not match its source recording.');
      }
      const values=groups.get(room)??[];
      values.push(result);groups.set(room,values);
    }
    const perRoom:PortfolioRoom[]=[];
    for(const [room,values] of [...groups.entries()].sort((a,b)=>a[0]-b[0])){
      const phaseFrames:[number,number,number]=[0,0,0];
      const phaseRuns:[number,number,number]=[0,0,0];
      const targets=new Map<string,PortfolioTarget>();
      const events=new Map<CoverageEvent,PortfolioEvent>();
      const flags=new Set<string>();
      let frames=0,observedFrames=0,transitions=0,faults=0,movementFrames=0;
      let canonicalTargets:readonly CoverageLocation[]|null=null;
      let missingGeometry=false;
      for(const {sample,report} of values){
        frames+=report.totalFrames;
        observedFrames+=report.observedFrames;
        transitions+=report.ignoredFrames>0?1:0;
        movementFrames+=report.movementFrames;
        for(let phase=0;phase<3;phase++){
          phaseFrames[phase]+=report.phaseFrames[phase];
          if(report.phaseFrames[phase]>0)phaseRuns[phase]++;
        }
        for(const entry of report.eventCounts){
          const old=events.get(entry.event)??{event:entry.event,runs:0,count:0};
          old.count+=entry.count;
          if(entry.count>0)old.runs++;
          events.set(entry.event,old);
          if(entry.event==='death')faults+=entry.count;
        }
        report.flags.forEach(flag=>flags.add(flag));
        if(report.geometryKnown){
          if(missingGeometry)throw new Error(`Room ${room+1} geometry is missing from one recording.`);
          const sorted=[...report.locations].sort((a,b)=>portfolioKey(a).localeCompare(portfolioKey(b)));
          if(canonicalTargets){
            if(sorted.length!==canonicalTargets.length||
               sorted.some((target,i)=>portfolioKey(target)!==portfolioKey(canonicalTargets![i])||
                 target.reality!==canonicalTargets![i].reality)){
              throw new Error(`Room ${room+1} geometry changed between portfolio recordings.`);
            }
          }else canonicalTargets=sorted;
        }else {
          if(canonicalTargets!==null)throw new Error(`Room ${room+1} geometry is missing from one recording.`);
          missingGeometry=true;
        }
        for(const target of report.locations){
          const key=portfolioKey(target);
          const previous=targets.get(key)??{
            kind:target.kind,id:target.id,reality:target.reality,
            observedRuns:0,missedRuns:0,firstSeenCase:null
          };
          if(target.firstFrame!==null){
            previous.observedRuns++;
            previous.firstSeenCase??=sample.id;
          }else previous.missedRuns++;
          targets.set(key,previous);
        }
      }
      const targetList=[...targets.values()].sort((a,b)=>
        a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
      const objectiveKnown=canonicalTargets!==null;
      perRoom.push({
        room,attempts:values.length,frames,observedFrames,phaseFrames,phaseRuns,
        transitions,faults,movementFrames,
        eventTotals:[...events.values()],observedFlags:[...flags].sort(),
        objectivesKnown:objectiveKnown,targetsTotal:targetList.length,
        targetsEverObserved:targetList.filter(target=>target.observedRuns>0).length,
        targetsAlwaysMissed:targetList.filter(target=>target.observedRuns===0),
        targets:targetList,cases:values.map(result=>result.sample.id)
      });
    }
    const cases=results.map(({sample,report})=>({
      id:sample.id,label:sample.label,room:sample.replay.startLevel,
      frames:sample.replay.frameCount,observedFrames:report.observedFrames,
      fingerprint:report.fingerprint,coveredFlags:report.flags,
      observedTargets:report.locations.filter(target=>target.firstFrame!==null).length,
      definedTargets:report.locations.length
    }));
    const untestedRooms=Array.from({length:roomCount},(_,i)=>i)
      .filter(room=>!groups.has(room));
    const incompleteObjectives=perRoom.filter(room=>
      room.objectivesKnown&&room.targetsEverObserved<room.targetsTotal).map(room=>room.room);
    const digest=replayHashString(JSON.stringify(cases.map(x=>[x.id,x.fingerprint,x.frames])));
    return {
      format:'shiftverse-playtest-portfolio',schema:1,roomsInCampaign:roomCount,
      recordings:results.length,frames:cases.reduce((sum,item)=>sum+item.frames,0),
      perRoom,cases,untestedRooms,incompleteObjectives,
      notes:[
        'Only source replays that passed deterministic verification are included.',
        'Targets not observed during these traces are playtest gaps, not automatically defects.',
        'A room without exposed geometry has unknown objective coverage, never an assumed 100%.',
        'Multiple recordings from one player do not constitute independent player samples.'
      ],digest
    };
  }
  export function buildPlaytestPortfolio(samples:readonly PlaytestSample[],roomCount:number,
    createGame:(room:number)=>PortfolioGame):PlaytestPortfolio {
    const prepared=portfolioPrepare(samples,roomCount);
    return portfolioCombine(prepared.map(sample=>({
      sample,
      report:buildPlaytestCoverage(JSON.stringify(sample.replay),roomCount,createGame)
    })),roomCount);
  }
  export async function buildPlaytestPortfolioCooperatively(
    samples:readonly PlaytestSample[],roomCount:number,
    createGame:(room:number)=>PortfolioGame,
    progress:(completed:number,total:number)=>void=()=>{},
    cancelled:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
  ):Promise<PlaytestPortfolio> {
    const prepared=portfolioPrepare(samples,roomCount);
    const results:{sample:PortfolioPrepared;report:CoverageReport}[]=[];
    for(const sample of prepared){
      if(cancelled())throw new Error('Playtest portfolio cancelled.');
      const player=new PlaytestCoverageBuilder(sample.replay,createGame(sample.replay.startLevel));
      while(!player.complete){
        if(cancelled())throw new Error('Playtest portfolio cancelled.');
        player.advance(240);
        progress(results.length+player.position/sample.replay.frameCount,prepared.length);
        if(!player.complete)await yieldControl();
      }
      if(cancelled())throw new Error('Playtest portfolio cancelled.');
      results.push({sample,report:player.finish()});
      progress(results.length,prepared.length);
      if(results.length<prepared.length)await yieldControl();
    }
    return portfolioCombine(results,roomCount);
  }
  export function buildCorpusPlaytestPortfolio(raw:string,roomCount:number,
    createGame:(room:number)=>PortfolioGame):PlaytestPortfolio {
    const corpus=parseReplayCorpus(raw,roomCount);
    return buildPlaytestPortfolio(corpus.entries.map(entry=>({
      id:entry.id,label:entry.label,replay:entry.replay
    })),roomCount,createGame);
  }
  export function describePlaytestPortfolio(portfolio:PlaytestPortfolio):string {
    if(portfolio.format!=='shiftverse-playtest-portfolio'||portfolio.schema!==1){
      throw new Error('Not a ShiftVerse playtest portfolio report.');
    }
    const lines=[
      `Verified playtests: ${portfolio.recordings} recordings, ${portfolio.frames} simulated frames`,
      `Rooms exercised: ${portfolio.perRoom.length}/${portfolio.roomsInCampaign}`,
      `Rooms not yet exercised: ${portfolio.untestedRooms.map(i=>i+1).join(', ')||'none'}`
    ];
    for(const room of portfolio.perRoom){
      const phase=room.phaseRuns.map((runs,i)=>`${['Prime','Inverse','Chrono'][i]} ${runs}/${room.attempts}`);
      lines.push(`Room ${room.room+1}: ${room.attempts} trace(s), ${room.frames} frames; phases ${phase.join(', ')}`);
      lines.push(room.objectivesKnown?
        `  Observed targets ${room.targetsEverObserved}/${room.targetsTotal}; never observed: ${
          room.targetsAlwaysMissed.map(target=>`${target.kind} ${target.id}`).join(', ')||'none'}`:
        '  Target coverage unavailable (no room geometry).');
      lines.push(`  Events: ${room.eventTotals.filter(event=>event.count>0)
        .map(event=>`${event.event} ${event.count}`).join(', ')||'none'}`);
    }
    return [...lines,...portfolio.notes].join('\n');
  }
}
