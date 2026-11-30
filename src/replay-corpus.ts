namespace SV {
  export const REPLAY_CORPUS_FORMAT='shiftverse-replay-corpus';
  export const REPLAY_CORPUS_SCHEMA=1;
  export const REPLAY_CORPUS_MAX_BYTES=16*1024*1024;
  export type ReplayCorpusEntry={
    id:string;
    label:string;
    replay:ReplayTape;
    expected:ReplayVerification;
  };
  export type ReplayCorpus={
    format:typeof REPLAY_CORPUS_FORMAT;
    schema:typeof REPLAY_CORPUS_SCHEMA;
    rooms:number;
    entries:ReplayCorpusEntry[];
    digest:string;
  };
  export type ReplayCorpusCase={
    id:string;
    label:string;
    room:number;
    frames:number;
    status:'pass'|'regression';
    finalHash:string|null;
    reason?:string;
  };
  export type ReplayCorpusReport={
    format:'shiftverse-replay-corpus-report';
    schema:1;
    cases:number;
    passed:number;
    regressions:number;
    checkedFrames:number;
    results:ReplayCorpusCase[];
  };
  export type CorpusCandidate={id:string;label:string;replay:ReplayTape};
  const corpusObject=(value:unknown):value is Record<string,unknown>=>
    !!value&&typeof value==='object'&&!Array.isArray(value);
  const corpusInt=(value:unknown,min:number,max:number)=>
    typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
  const corpusHash=(value:unknown)=>typeof value==='string'&&/^[0-9a-f]{8}$/.test(value);
  function validateCorpusExpected(value:unknown,replay:ReplayTape):ReplayVerification {
    if(!corpusObject(value)||value.verified!==true||value.frames!==replay.frameCount||
       !corpusHash(value.finalHash)||value.finalHash!==replay.finalHash||
       !corpusInt(value.level,0,99)||!corpusInt(value.reality,0,2)||
       !corpusInt(value.deaths,0,Number.MAX_SAFE_INTEGER)||
       !corpusInt(value.shifts,0,Number.MAX_SAFE_INTEGER)||value.outcome!==replay.outcome){
      throw new Error('Replay corpus contains invalid expected result metadata.');
    }
    return {
      verified:true,frames:value.frames as number,finalHash:value.finalHash as string,
      level:value.level as number,reality:value.reality as number,
      deaths:value.deaths as number,shifts:value.shifts as number,
      outcome:value.outcome as 'playing'|'won'
    };
  }
  function corpusId(id:unknown):id is string {
    return typeof id==='string'&&/^[a-z0-9][a-z0-9-]{0,48}$/.test(id);
  }
  function corpusLabel(label:unknown):label is string {
    return typeof label==='string'&&label.trim().length>0&&label.length<=110&&
      !/[\u0000-\u001f\u007f]/.test(label);
  }
  /** Validate all stored golden inputs without mutating any game. */
  export function parseReplayCorpus(raw:string,roomCount:number):ReplayCorpus {
    if(typeof raw!=='string'||!raw.length||raw.length>REPLAY_CORPUS_MAX_BYTES){
      throw new Error('Replay regression corpus is empty or too large.');
    }
    let value:unknown;
    try{value=JSON.parse(raw);}catch{throw new Error('Replay regression corpus is not valid JSON.');}
    if(!corpusObject(value)||value.format!==REPLAY_CORPUS_FORMAT||value.schema!==REPLAY_CORPUS_SCHEMA||
       value.rooms!==roomCount||!corpusInt(roomCount,1,100)||
       !Array.isArray(value.entries)||value.entries.length<1||value.entries.length>40||
       !corpusHash(value.digest)){
      throw new Error('Replay corpus schema, version, room count or entry count is incompatible.');
    }
    const digest=replayHashString(JSON.stringify(value.entries));
    if(digest!==value.digest)throw new Error('Replay corpus content checksum does not match.');
    const entries:ReplayCorpusEntry[]=[];
    const ids=new Set<string>();
    for(const item of value.entries){
      if(!corpusObject(item)||!corpusId(item.id)||!corpusLabel(item.label)||ids.has(item.id)){
        throw new Error('Replay corpus contains a malformed or duplicate case ID.');
      }
      const replay=parseReplay(JSON.stringify(item.replay),roomCount);
      const expected=validateCorpusExpected(item.expected,replay);
      ids.add(item.id);
      entries.push({id:item.id,label:item.label,replay,expected});
    }
    return {format:REPLAY_CORPUS_FORMAT,schema:REPLAY_CORPUS_SCHEMA,rooms:roomCount,entries,digest};
  }
  /**
   * Seed a future baseline only after manual review against a known-good build.
   * Never automatically regenerate goldens as part of a passing release check.
   */
  export function createReplayCorpus(candidates:readonly CorpusCandidate[],roomCount:number,
    createGame:(room:number)=>ReplayState):ReplayCorpus {
    if(!Array.isArray(candidates)||candidates.length<1||candidates.length>40){
      throw new Error('A regression corpus requires between 1 and 40 manually selected cases.');
    }
    const entries=candidates.map(candidate=>{
      if(!candidate||!corpusId(candidate.id)||!corpusLabel(candidate.label)){
        throw new Error('Replay corpus candidate has an invalid label or ID.');
      }
      const replay=parseReplay(JSON.stringify(candidate.replay),roomCount);
      const expected=verifyReplay(JSON.stringify(replay),roomCount,createGame);
      return {id:candidate.id,label:candidate.label,replay,expected};
    });
    const value={format:REPLAY_CORPUS_FORMAT,schema:REPLAY_CORPUS_SCHEMA,rooms:roomCount,
      entries,digest:replayHashString(JSON.stringify(entries))};
    return parseReplayCorpus(JSON.stringify(value),roomCount);
  }
  function corpusResult(entry:ReplayCorpusEntry,
    verification:ReplayVerification|null,error?:unknown):ReplayCorpusCase {
    const expected=entry.expected;
    const matching=verification!==null&&verification.verified&&
      verification.frames===expected.frames&&verification.finalHash===expected.finalHash&&
      verification.level===expected.level&&verification.reality===expected.reality&&
      verification.deaths===expected.deaths&&verification.shifts===expected.shifts&&
      verification.outcome===expected.outcome;
    return {
      id:entry.id,label:entry.label,room:entry.replay.startLevel,
      frames:entry.replay.frameCount,status:matching?'pass':'regression',
      finalHash:verification?.finalHash??null,
      ...(!matching?{reason:error instanceof Error?error.message.slice(0,400):
        'Verified outcome differs from the stored expected result.'}:{})
    };
  }
  function corpusReport(results:ReplayCorpusCase[]):ReplayCorpusReport {
    const passed=results.filter(result=>result.status==='pass').length;
    return {format:'shiftverse-replay-corpus-report',schema:1,
      cases:results.length,passed,regressions:results.length-passed,
      checkedFrames:results.reduce((sum,result)=>sum+result.frames,0),
      results:results.map(result=>({...result}))};
  }
  /** A failed game trace is reported, never silently accepted as a new golden. */
  export function verifyReplayCorpus(raw:string,roomCount:number,
    createGame:(room:number)=>ReplayState):ReplayCorpusReport {
    const corpus=parseReplayCorpus(raw,roomCount),results:ReplayCorpusCase[]=[];
    for(const entry of corpus.entries){
      try{
        const verified=verifyReplay(JSON.stringify(entry.replay),roomCount,createGame);
        results.push(corpusResult(entry,verified));
      }catch(error){results.push(corpusResult(entry,null,error));}
    }
    return corpusReport(results);
  }
  export async function verifyReplayCorpusCooperatively(raw:string,roomCount:number,
    createGame:(room:number)=>ReplayState,
    progress:(done:number,total:number)=>void=()=>{},
    cancelled:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
  ):Promise<ReplayCorpusReport>{
    const corpus=parseReplayCorpus(raw,roomCount),results:ReplayCorpusCase[]=[];
    for(const entry of corpus.entries){
      if(cancelled())throw new Error('Replay regression verification cancelled.');
      try{
        const player=new ReplayPlayer(entry.replay,createGame(entry.replay.startLevel));
        while(!player.complete){
          if(cancelled())throw new Error('Replay regression verification cancelled.');
          player.advance(Math.min(240,entry.replay.frameCount-player.position));
          if(!player.complete)await yieldControl();
        }
        results.push(corpusResult(entry,player.verify()));
      }catch(error){
        if(cancelled())throw new Error('Replay regression verification cancelled.');
        results.push(corpusResult(entry,null,error));
      }
      progress(results.length,corpus.entries.length);
      if(results.length<corpus.entries.length)await yieldControl();
    }
    return corpusReport(results);
  }
  export function describeReplayCorpusReport(report:ReplayCorpusReport):string {
    const regressions=report.results.filter(result=>result.status==='regression');
    return [
      `Golden replay corpus: ${report.passed}/${report.cases} verified cases passed`,
      `${report.checkedFrames} recorded simulation frames, ${report.regressions} regressions`,
      ...regressions.map(result=>`Room ${result.room+1} · ${result.id}: ${result.reason??'final state mismatch'}`),
      'Golden replays must be reviewed and updated manually after intentional changes to simulation behavior.'
    ].join('\n');
  }
}
