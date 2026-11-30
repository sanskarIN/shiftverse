#!/usr/bin/env node
'use strict';
/** Offline, deterministic quality gate for a complete ShiftVerse checkout. */
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');

const root=path.resolve(__dirname,'..');
const numberOption=(flag,fallback,min,max)=>{
  const index=process.argv.indexOf(flag);
  if(index<0)return fallback;
  const value=Number(process.argv[index+1]);
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new Error(`Invalid value for ${flag}; expected ${min}–${max}.`);
  return value;
};
const runs=numberOption('--runs',8,1,100);
const frames=numberOption('--frames',1200,120,20000);
const portfolioRequested=process.argv.includes('--portfolio');
const jsonOption=process.argv.indexOf('--json');
const outputFile=jsonOption<0?null:path.resolve(process.argv[jsonOption+1]||'');
if(jsonOption>=0&&(!process.argv[jsonOption+1]||process.argv[jsonOption+1].startsWith('--'))){
  throw new Error('--json requires an output path.');
}
const sha256=(content)=>crypto.createHash('sha256').update(content).digest('hex');
const sourceFiles=['src/engine.ts','src/replay.ts','src/replay-analysis.ts','src/validation.ts','src/quality.ts','src/qa-matrix.ts','src/replay-corpus.ts','src/coverage.ts','src/playtest-portfolio.ts','src/connectivity.ts'];
const requireFiles=()=>{
  for(const name of sourceFiles){
    if(!fs.existsSync(path.join(root,name)))throw new Error(`Missing ${name}. Run this audit in the integrated repository, not the extension bundle.`);
  }
  if(!fs.existsSync(path.join(root,'index.html'))){
    throw new Error('Missing index.html; this is not a complete browser-game checkout.');
  }
};
function compileEngine(){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-release-audit-'));
  const compiled=path.join(temp,'engine.js');
  try{
    execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
      ...sourceFiles,'--target','ES2020','--module','none','--lib','ES2020,DOM',
      '--strict','--skipLibCheck','--outFile',compiled
    ],{cwd:root,stdio:'pipe'});
    const context={};vm.createContext(context);
    vm.runInContext(fs.readFileSync(compiled,'utf8'),context,{timeout:15000});
    return context.SV;
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
const randomGenerator=(seed)=>{
  let current=seed>>>0;
  return ()=>{
    current=(Math.imul(current,1664525)+1013904223)>>>0;
    return current/4294967296;
  };
};
function mixedInput(random,frame,scenario){
  const r=random();
  if(scenario===0)return {right:frame%440<300,left:frame%440>=300,jump:frame%51<6};
  if(scenario===1)return {left:r<.5,right:r>.6,jump:random()<.1,shift:random()<.04};
  if(scenario===2)return {right:frame%120<60,left:frame%120>=60,reality:frame%100===0?Math.floor(random()*3):undefined};
  if(scenario===3)return {right:r>.2,jump:frame%90===0,echo:frame%210===0,shift:frame%150===0};
  if(scenario===4)return {left:r<.2,right:r>.7,echo:random()<.05,reality:random()<.02?Math.floor(random()*3):undefined};
  if(scenario===5)return {left:random()<.5,right:random()<.5,jump:random()<.3,shift:random()<.1,echo:random()<.1};
  if(scenario===6)return {right:frame%700<400,jump:frame%45===0,shift:frame%360<2};
  return {left:r<.2,right:r>.65,jump:random()<.08,shift:random()<.05,echo:random()<.02};
}
function invariant(game,SV,roomIndex,runIndex,frame){
  const numbers=['vx','vy','clock','elapsed','roomElapsed','cooldown','coyote','buffer','deaths','shifts'];
  for(const key of numbers){
    if(!Number.isFinite(game[key]))throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: nonfinite ${key}`);
  }
  if(![game.p.x,game.p.y,game.p.w,game.p.h].every(Number.isFinite)){
    throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: nonfinite player rectangle`);
  }
  if(game.p.w<=0||game.p.h<=0||game.p.x<-.0001||game.p.x+game.p.w>SV.W+.0001){
    throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: player outside horizontal bounds`);
  }
  if(game.level<0||game.level>=SV.rooms.length||!Number.isInteger(game.level)){
    throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: invalid room index`);
  }
  if(game.reality!==0&&game.reality!==1&&game.reality!==2){
    throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: invalid reality`);
  }
  if(game.status!=='playing'&&game.status!=='won'){
    throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: invalid status`);
  }
  for(const index of game.collected){
    if(!Number.isSafeInteger(index)||index<0||index>=game.room.shards.length){
      throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: invalid fragment index`);
    }
  }
  const legalRelays=new Set((game.room.relays??[]).map(r=>r.id));
  for(const id of game.relays){
    if(!legalRelays.has(id))throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: unknown relay ID`);
  }
  if(game.echo&&(![0,1,2].includes(game.echo.reality)||
    !Object.values(game.echo.body).every(Number.isFinite))){
    throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: corrupt phase echo`);
  }
}
function fuzzCampaign(SV){
  const outcomes=[];
  let totalFrames=0;
  const start=process.hrtime.bigint();
  for(let roomIndex=0;roomIndex<SV.rooms.length;roomIndex++){
    for(let runIndex=0;runIndex<runs;runIndex++){
      const seed=(((roomIndex+1)*2654435761)^(runIndex*2246822519))>>>0;
      const random=randomGenerator(seed);
      const game=new SV.Game(roomIndex);
      let deathEvents=0,shiftEvents=0,collectEvents=0;
      for(let frame=1;frame<=frames;frame++){
        const input=mixedInput(random,frame,runIndex%8);
        game.step(input,SV.STEP);
        if(game.event==='death')deathEvents++;
        else if(game.event==='shift')shiftEvents++;
        else if(game.event==='collect')collectEvents++;
        invariant(game,SV,roomIndex,runIndex,frame);
        const quality=SV.auditGameFrame(game,{roomCount:SV.rooms.length});
        if(!quality.ok){
          const issue=quality.issues.find(issue=>issue.severity==='error');
          throw new Error(`room=${roomIndex+1}, run=${runIndex}, frame=${frame}: ${issue.code}: ${issue.message}`);
        }
        totalFrames++;
        if(game.status==='won')break;
      }
      outcomes.push({room:roomIndex+1,run:runIndex,seed,deaths:game.deaths,
        shifts:game.shifts,deathEvents,shiftEvents,collectEvents,
        roomReached:game.level+1,status:game.status,
        fingerprint:SV.replayHash(game)});
    }
  }
  const elapsedMs=Number(process.hrtime.bigint()-start)/1e6;
  return {totalFrames,elapsedMs:Math.round(elapsedMs),outcomes};
}
function replayCampaign(SV){
  const results=[];
  const examples=[0,Math.floor(SV.rooms.length/2),SV.rooms.length-1];
  for(const level of new Set(examples)){
    const game=new SV.Game(level);
    const recorder=new SV.ReplayRecorder(game);
    const random=randomGenerator(level+0x10293847);
    for(let frame=0;frame<540;frame++){
      recorder.tick(game,mixedInput(random,frame,frame%8));
    }
    const tape=recorder.finish(SV.rooms.length);
    const verified=SV.verifyReplay(JSON.stringify(tape),SV.rooms.length,n=>new SV.Game(n));
    if(!verified.verified||verified.finalHash!==SV.replayHash(game)){
      throw new Error(`Determinism failure at room ${level+1}.`);
    }
    results.push({room:level+1,frames:tape.frameCount,compressedRuns:tape.runs.length,
      checkpoints:tape.checkpoints.length,hash:verified.finalHash});
  }
  return results;
}
function verifyHtml(){
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const required=['id="game"','id="overlay"','id="startBtn"','id="pauseBtn"',
    'id="continueBtn"','id="importFile"','id="objectiveSummary"',
    'id="touchControls"','id="hintBtn"','id="backupStatus"'];
  const missing=required.filter(id=>!html.includes(id));
  if(missing.length)throw new Error(`Required browser controls are missing: ${missing.join(', ')}`);
  const build=fs.readFileSync(path.join(root,'scripts/build.cjs'),'utf8');
  if(!build.includes('dist/index.html'))throw new Error('Build script does not produce dist/index.html.');
  return {checked:required.length,allFound:true};
}
function main(){
  requireFiles();
  const portfolioSource=path.join(root,'tests/fixtures/replay-corpus.json');
  if(portfolioRequested&&!fs.existsSync(portfolioSource)){
    throw new Error('Portfolio audit needs tests/fixtures/replay-corpus.json with reviewed replay samples.');
  }
  const SV=compileEngine();
  const geometry=SV.auditCampaign(SV.rooms);
  console.log(SV.formatCampaignAudit(geometry));
  if(!geometry.ok)throw new Error(`${geometry.errors} critical campaign geometry errors.`);
  const connectivity=SV.rooms.map((room,index)=>{
    const report=SV.exploreRoomConnectivity(room);
    return {room:index+1,explored:report.explored,
      targets:report.targetCount,connected:report.reachableTargets,warnings:report.warnings};
  });
  const browser=verifyHtml();
  const fuzz=fuzzCampaign(SV);
  const replay=replayCampaign(SV);
  const matrixCases=SV.planQAMatrix({roomCount:SV.rooms.length,frames:Math.min(480,frames),seedsPerRoom:2});
  const matrix=SV.runQAMatrix(matrixCases,{createGame:(room)=>new SV.Game(room),roomCount:SV.rooms.length});
  if(matrix.failed||matrix.nondeterministic){
    throw new Error(`Scenario matrix detected ${matrix.failed} failures and ${matrix.nondeterministic} nondeterministic traces.`);
  }
  const corpusRaw=fs.existsSync(portfolioSource)?fs.readFileSync(portfolioSource,'utf8'):null;
  const corpus=corpusRaw?SV.verifyReplayCorpus(
    corpusRaw,SV.rooms.length,room=>new SV.Game(room)):null;
  if(corpus&&corpus.regressions){
    throw new Error(`Golden replay corpus detected ${corpus.regressions} regression(s).`);
  }
  const portfolio=portfolioRequested&&corpusRaw?SV.buildCorpusPlaytestPortfolio(
    corpusRaw,SV.rooms.length,room=>new SV.Game(room)):null;
  const report={format:'shiftverse-release-audit',schema:1,
    roomCount:SV.rooms.length,geometry:{errors:geometry.errors,warnings:geometry.warnings,issues:geometry.issues},
    connectivity,browser,fuzz,replay,matrix,corpus,portfolio};
  const reportText=JSON.stringify(report,null,2)+'\n';
  const digest=sha256(reportText);
  console.log(`Fuzz: ${fuzz.totalFrames} checked simulation frames across ${fuzz.outcomes.length} deterministic runs.`);
  console.log(`Replay: ${replay.length} independent checksum-verified traces.`);
  console.log(`Scenario matrix: ${matrix.passed}/${matrix.cases} cases passed (${matrix.simulatedFrames} simulated frames).`);
  if(portfolio){
    console.log(`Portfolio: ${portfolio.recordings} independently verified recording instances across ${portfolio.perRoom.length} rooms.`);
    console.log(`  ${portfolio.untestedRooms.length} rooms not covered by these recordings; objective gaps are diagnostic.`);
  }
  console.log(corpus?`Golden corpus: ${corpus.passed}/${corpus.cases} verified replays.`:
    'Golden corpus: none installed (optional; no regression baseline assumed).');
  const disconnected=connectivity.reduce((total,room)=>total+room.targets-room.connected,0);
  console.log(`Spatial checks: ${disconnected} potentially disconnected objectives (diagnostic only).`);
  console.log(`Report SHA-256: ${digest}`);
  if(outputFile){fs.mkdirSync(path.dirname(outputFile),{recursive:true});fs.writeFileSync(outputFile,reportText);console.log(`Wrote ${outputFile}`);}
}
try{main();}catch(error){console.error(`RELEASE AUDIT FAILED: ${error.message}`);process.exitCode=1;}
