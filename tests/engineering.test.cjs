'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const project=path.join(__dirname,'..');
const useRealEngine=fs.existsSync(path.join(project,'src/engine.ts'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-engineering-'));
const compiled=path.join(temp,'engineering.js');
const sources=[useRealEngine?'src/engine.ts':'verification/contract.ts',
  'src/replay.ts','src/replay-analysis.ts','src/replay-comparison.ts','src/playback.ts','src/save-diff.ts','src/heatmap.ts','src/coach.ts','src/qa-matrix.ts','src/replay-corpus.ts','src/heatmap-comparison.ts','src/coverage.ts','src/playtest-portfolio.ts','src/playtest-portfolio-ui.ts',
  'src/campaign-replay.ts','src/campaign-analysis.ts','src/issue-report.ts','src/ghost.ts','src/replay-timeline.ts','src/replay-lab.ts','src/validation.ts','src/quality.ts','src/connectivity.ts','src/blueprint.ts','src/performance.ts','src/keybind.ts','src/guide.ts'];
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    ...sources,'--target','ES2020','--module','none','--lib','ES2020,DOM',
    '--strict','--skipLibCheck','--outFile',compiled
  ],{cwd:project,stdio:'pipe'});
}catch(error){
  const stderr=String(error.stderr??'');
  const stdout=String(error.stdout??'');
  throw new Error(`Engineering extension compilation failed:\n${stdout}\n${stderr}`);
}
const context={};vm.createContext(context);
vm.runInContext(fs.readFileSync(compiled,'utf8'),context);
fs.rmSync(temp,{recursive:true,force:true});
const SV=context.SV;
const ROOM={
  name:'TEST ROOM',hint:'Collect and proceed',spawn:{x:40,y:466},
  exit:{x:880,y:438,w:50,h:62},
  solids:[{x:0,y:500,w:960,h:40},{x:0,y:0,w:960,h:40}],
  shards:[{x:200,y:480,reality:0},{x:500,y:58,reality:1}],
  machines:[],hazards:[]
};
const copy=value=>JSON.parse(JSON.stringify(value));
const fixture=()=>copy(ROOM);
function miniGame(level=0){
  const state={
    level,reality:0,p:{x:40,y:466,w:26,h:34},vx:0,vy:0,clock:0,elapsed:0,
    roomElapsed:0,deaths:0,roomDeaths:0,shifts:0,roomShifts:0,cooldown:0,
    grounded:true,coyote:0,buffer:0,carrier:-1,status:'playing',
    collected:new Set(),relays:new Set(),echo:null,results:[],lastInput:{},
    step(input={},dt=SV.STEP){
      const changedReality=input.reality!==undefined&&input.reality!==this.lastInput.reality;
      if(changedReality&&input.reality!==this.reality){this.reality=input.reality;this.shifts++;this.roomShifts++;}
      if(input.shift&&!this.lastInput.shift){this.reality=(this.reality+1)%3;this.shifts++;this.roomShifts++;}
      this.vx=(Number(!!input.right)-Number(!!input.left))*180;
      this.p.x=Math.max(0,Math.min(934,this.p.x+this.vx*dt));
      this.vy+=(input.jump&&!this.lastInput.jump?-1:0);
      this.p.y=Math.max(40,Math.min(466,this.p.y+this.vy*dt));
      this.clock+=this.reality===2?0:dt;
      this.elapsed+=dt;this.roomElapsed+=dt;
      if(input.echo&&!this.lastInput.echo)this.echo=this.echo?null:{body:{...this.p},reality:this.reality};
      if(this.p.x>150)this.collected.add(0);
      this.lastInput={...input};
    }
  };
  return state;
}
function sceneGame(){
  const room=fixture();
  room.relays=[{x:400,y:480,reality:2,id:'a'}];
  room.gates=[{x:600,y:40,w:30,h:460,relay:'a'}];
  room.plates=[{x:300,y:466,w:40,h:34,id:'echo-a',reality:0}];
  room.gates.push({x:700,y:40,w:30,h:460,relay:'echo-a'});
  return {level:0,room,reality:0,p:{x:40,y:466,w:26,h:34},complete:false,
    collected:new Set(),relays:new Set(),echo:null,clock:0,
    gateOpen(gate){return this.relays.has(gate.relay)||
      !!(this.echo&&this.echo.reality===0&&this.echo.body.x>290&&gate.relay==='echo-a');}};
}

test('source extensions compile with strict TypeScript',()=>{
  assert.equal(typeof SV.ReplayRecorder,'function');
  assert.equal(typeof SV.auditCampaign,'function');
  assert.equal(typeof SV.describeScene,'function');
});

test('audit accepts the basic valid level geometry',()=>{
  const result=SV.auditCampaign([fixture()]);
  assert.equal(result.errors,0,SV.formatCampaignAudit(result));
  assert.equal(result.checkedRooms,1);
  assert.equal(result.ok,true);
});

test('audit rejects an empty campaign',()=>{
  const result=SV.auditCampaign([]);
  assert.equal(result.errors,1);
  assert.equal(result.issues[0].code,'empty-campaign');
});

test('audit rejects duplicate room names regardless of case',()=>{
  const a=fixture(),b=fixture();b.name='test room';
  assert.equal(SV.auditCampaign([a,b]).issues.some(x=>x.code==='duplicate-room-name'),true);
});

test('audit validates room title and hint independently',()=>{
  const a=fixture();a.name='';a.hint='';
  const result=SV.auditCampaign([a]);
  assert.ok(result.issues.some(x=>x.code==='room-name'&&x.severity==='error'));
  assert.ok(result.issues.some(x=>x.code==='room-hint'&&x.severity==='warning'));
});

test('audit rejects invalid solids and reality masks',()=>{
  const a=fixture();a.solids.push({x:5,y:5,w:0,h:20});a.solids.push({x:10,y:10,w:10,h:10,mask:9});
  const result=SV.auditCampaign([a]);
  assert.ok(result.issues.some(x=>x.code==='geometry'));
  assert.ok(result.issues.some(x=>x.code==='bad-mask'));
});

test('audit identifies spawn overlap in initial reality',()=>{
  const a=fixture();a.solids.push({x:30,y:455,w:100,h:45});
  assert.ok(SV.auditCampaign([a]).issues.some(x=>x.code==='spawn-obstructed'));
});

test('audit detects initial active hazard at spawn',()=>{
  const a=fixture();a.hazards.push({x:35,y:464,w:30,h:20});
  assert.ok(SV.auditCampaign([a]).issues.some(x=>x.code==='spawn-hazard'));
});

test('audit treats out of bounds machines as warning by default',()=>{
  const a=fixture();a.machines.push({x:900,y:100,w:30,h:12,axis:'x',distance:90,period:1,phase:0,kind:'platform'});
  const result=SV.auditCampaign([a]);
  assert.equal(result.errors,0);
  assert.ok(result.issues.some(x=>x.code==='machine-sweep'&&x.severity==='warning'));
  assert.ok(SV.auditCampaign([a],{strictBounds:true}).errors>0);
});

test('audit rejects invalid machine time and machine axis',()=>{
  const a=fixture();a.machines=[{x:100,y:120,w:20,h:20,axis:'z',distance:40,period:0,phase:NaN,kind:'laser'}];
  const codes=SV.auditCampaign([a]).issues.map(x=>x.code);
  assert.ok(codes.includes('machine-axis'));
  assert.ok(codes.includes('machine-period'));
  assert.ok(codes.includes('machine-phase'));
});

test('audit flags duplicate and unreachable fragments',()=>{
  const a=fixture();a.shards.push({...a.shards[0]});a.solids.push({x:185,y:468,w:30,h:30,mask:1});
  const codes=SV.auditCampaign([a]).issues.map(x=>x.code);
  assert.ok(codes.includes('duplicate-shard'));
  assert.ok(codes.includes('shard-obstructed'));
});

test('audit validates missing gate dependencies',()=>{
  const a=fixture();a.gates=[{x:500,y:40,w:30,h:460,relay:'nope'}];
  assert.ok(SV.auditCampaign([a]).issues.some(x=>x.code==='gate-unbound'&&x.severity==='error'));
});

test('audit validates duplicate relay and plate IDs',()=>{
  const a=fixture();a.relays=[{x:100,y:480,reality:2,id:'a'}];
  a.plates=[{x:300,y:466,w:40,h:34,reality:0,id:'a'}];
  assert.ok(SV.auditCampaign([a]).issues.some(x=>x.code==='duplicate-dependency'));
});

test('audit emits deterministic sorted diagnostics',()=>{
  const a=fixture();a.name='';a.exit.x=-30;a.shards[0].reality=9;
  const left=SV.formatCampaignAudit(SV.auditCampaign([a]));
  const right=SV.formatCampaignAudit(SV.auditCampaign([copy(a)]));
  assert.equal(left,right);
});

test('audit rejects negative dimensions in options',()=>{
  assert.throws(()=>SV.auditCampaign([fixture()],{width:NaN}),/dimensions/);
});

test('encoding all button combinations round trips correctly',()=>{
  for(let bits=0;bits<256;bits++){
    try{
      const input=SV.replayInput(bits);
      assert.equal(SV.replayInputBits(input),bits);
    }catch(error){
      assert.match(error.message,/Invalid replay/);
    }
  }
});

test('replay rejects invalid requested reality',()=>{
  assert.throws(()=>SV.replayInputBits({reality:4}),/reality/);
});

test('hash is deterministic and order independent for collected sets',()=>{
  const a=miniGame(),b=miniGame();
  a.collected=new Set([5,2,1]);b.collected=new Set([2,1,5]);
  a.relays=new Set(['z','a']);b.relays=new Set(['a','z']);
  assert.equal(SV.replayHash(a),SV.replayHash(b));
  b.p.x++;
  assert.notEqual(SV.replayHash(a),SV.replayHash(b));
});

test('recorder compresses long held inputs',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<450;i++)record.tick(g,{right:true});
  const tape=record.finish(10);
  assert.equal(tape.runs.length,1);
  assert.equal(tape.runs[0][1],450);
  assert.equal(tape.checkpoints.length,3);
  assert.equal(tape.frameCount,450);
});

test('deterministic replay matches independently reconstructed game',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<420;i++){
    record.tick(g,{
      left:i%40<5,right:i%40>=5,jump:i%30===0,
      shift:i===60||i===210,echo:i===100,reality:i===275?0:undefined
    });
  }
  const raw=JSON.stringify(record.finish(10));
  const result=SV.verifyReplay(raw,10,level=>miniGame(level));
  assert.equal(result.verified,true);
  assert.equal(result.frames,420);
  assert.equal(result.finalHash,SV.replayHash(g));
});

test('replay detects divergence at a checkpoint',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<240;i++)record.tick(g,{right:true});
  const tape=record.finish(10),reader=new SV.ReplayPlayer(tape,miniGame());
  reader.advance(105);
  reader.game.p.x+=1;
  assert.throws(()=>reader.advance(15),err=>err.name==='ReplayMismatch'&&err.frame===120);
});

test('replay detects divergence shorter than one checkpoint interval',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<32;i++)record.tick(g,{right:true});
  const tape=record.finish(10),other=miniGame();other.p.x+=10;
  assert.throws(()=>new SV.ReplayPlayer(tape,other).verify(),/Replay diverged/);
});

test('replay parsing rejects oversized input',()=>{
  assert.throws(()=>SV.parseReplay('x'.repeat(SV.REPLAY_MAX_BYTES+1),10),/too large/);
});

test('replay parsing rejects run length mismatch and adjacent equal runs',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<20;i++)record.tick(g,{left:true});
  const tape=record.finish(10);
  assert.throws(()=>SV.parseReplay(JSON.stringify({...tape,frameCount:21}),10),/duration/);
  assert.throws(()=>SV.parseReplay(JSON.stringify({...tape,runs:[[1,10],[1,10]]}),10),/Non-canonical/);
});

test('replay parsing rejects malformed checkpoint hashes',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<121;i++)record.tick(g,{});
  const tape=record.finish(10);
  tape.checkpoints[0].hash='bad';
  assert.throws(()=>SV.parseReplay(JSON.stringify(tape),10),/checkpoint/);
});

test('replay cannot be finalized twice with new frames appended',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  record.tick(g,{jump:true});record.finish(10);
  assert.throws(()=>record.tick(g,{}),/finalized/);
});

test('replay rejects empty recordings',()=>{
  const record=new SV.ReplayRecorder(miniGame());
  assert.throws(()=>record.finish(10),/empty/);
});

test('scene guide chooses a nearby same-reality fragment',()=>{
  const game=sceneGame(),report=SV.describeScene(game);
  assert.equal(report.focus.kind,'fragment');
  assert.equal(report.focus.reality,0);
  assert.match(report.goal,/right/);
});

test('scene guide switches target after collecting fragment',()=>{
  const game=sceneGame();game.collected.add(0);
  const report=SV.describeScene(game);
  assert.equal(report.focus.kind,'plate');
  assert.match(report.warning,/anchor an echo/i);
});

test('scene guide explicitly explains different-reality targets',()=>{
  const game=sceneGame();game.collected.add(0);game.echo={body:{x:300,y:466,w:26,h:34},reality:0};
  const report=SV.describeScene(game);
  assert.ok(report.focus.reality!==0);
  assert.match(report.warning,/Shift realities/);
});

test('scene guide states that machinery freezes only in Chrono',()=>{
  const game=sceneGame();game.reality=2;
  game.room.machines=[{x:500,y:120,w:20,h:90,axis:'y',distance:100,period:3,phase:0,kind:'laser'}];
  const report=SV.describeScene(game);
  assert.match(report.summary,/frozen in Chrono/);
});

test('scene guide announces an unlocked exit',()=>{
  const game=sceneGame();game.complete=true;
  const report=SV.describeScene(game);
  assert.equal(report.focus.kind,'exit');
  assert.match(report.goal,/Exit is unlocked/);
});

test('scene guide never modifies gameplay state',()=>{
  const game=sceneGame();const previous=JSON.stringify(game.room);
  SV.describeScene(game);SV.describeScene(game);
  assert.equal(JSON.stringify(game.room),previous);
  assert.equal(game.collected.size,0);
});

test('scene guide format retains all critical context in plain text',()=>{
  const report=SV.describeScene(sceneGame());
  const text=SV.formatSceneReport(report);
  assert.match(text,/Reality:/);
  assert.match(text,/Remaining:/);
  assert.match(text,/Nearest objective/);
});

if(useRealEngine){
  test('the actual ten-room campaign passes static integrity checks',()=>{
    const result=SV.auditCampaign(SV.rooms);
    assert.equal(result.errors,0,SV.formatCampaignAudit(result));
  });
  test('real game recordings match deterministic replay',()=>{
    const original=new SV.Game(0),rec=new SV.ReplayRecorder(original);
    for(let frame=0;frame<600;frame++){
      rec.tick(original,{right:frame<300,jump:frame===120,shift:frame===250});
    }
    const result=SV.verifyReplay(JSON.stringify(rec.finish(SV.rooms.length)),
      SV.rooms.length,level=>new SV.Game(level));
    assert.equal(result.finalHash,SV.replayHash(original));
  });
}


test('replay analytics count input edges rather than held frames',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<200;i++)record.tick(g,{
    right:i<100,
    left:i>=100&&i<150,
    jump:i>=20&&i<50,
    shift:i>=60&&i<80,
    echo:i===100||i===102
  });
  const metrics=SV.analyzeReplay(record.finish(10));
  assert.equal(metrics.frames,200);
  assert.equal(metrics.jumpHeldFrames,30);
  assert.equal(metrics.jumpPresses,1);
  assert.equal(metrics.shiftHeldFrames,20);
  assert.equal(metrics.shiftPresses,1);
  assert.equal(metrics.echoPresses,2);
  assert.equal(metrics.directionReversals,1);
  assert.equal(metrics.movingFrames,150);
});

test('replay analyzer accounts for simultaneous conflicting directions',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<50;i++)record.tick(g,{left:true,right:true});
  const metrics=SV.analyzeReplay(record.finish(10));
  assert.equal(metrics.opposedFrames,50);
  assert.equal(metrics.movingFrames,0);
  assert.equal(metrics.neutralFrames,50);
});

test('replay analyzer reports a long idle hold',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<100;i++)record.tick(g,{});
  const metrics=SV.analyzeReplay(record.finish(10));
  assert.equal(metrics.longestNeutralFrames,100);
  assert.match(SV.formatReplayMetrics(metrics),/Longest neutral interval/);
});

test('identical replay inputs compare equal across different checksum metadata',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<130;i++)record.tick(g,{right:i<50});
  const tape=record.finish(10),copyTape=copy(tape);copyTape.finalHash='00000000';
  const result=SV.compareReplayInputs(tape,copyTape);
  assert.equal(result.identical,true);
  assert.equal(result.firstDifferentFrame,null);
});

test('input comparison identifies first differing frame across RLE boundaries',()=>{
  const a=miniGame(),b=miniGame(),left=new SV.ReplayRecorder(a),right=new SV.ReplayRecorder(b);
  for(let i=0;i<300;i++){
    left.tick(a,{right:i<140});
    right.tick(b,{right:i<141});
  }
  const difference=SV.compareReplayInputs(left.finish(10),right.finish(10));
  assert.equal(difference.reason,'input');
  assert.equal(difference.firstDifferentFrame,141);
});

test('input comparison distinguishes duration-only differences',()=>{
  const a=miniGame(),b=miniGame(),left=new SV.ReplayRecorder(a),right=new SV.ReplayRecorder(b);
  for(let i=0;i<201;i++){
    left.tick(a,{right:true});
    if(i<200)right.tick(b,{right:true});
  }
  const diff=SV.compareReplayInputs(left.finish(10),right.finish(10));
  assert.equal(diff.reason,'duration');
  assert.equal(diff.firstDifferentFrame,201);
});

test('clipped replay remains independently verifiable',()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<400;i++)record.tick(g,{right:i<140,jump:i%90===0,shift:i===170});
  const tape=record.finish(10),clipped=SV.clipReplay(tape,183,10,miniGame);
  assert.equal(clipped.frameCount,183);
  assert.equal(clipped.checkpoints.length,1);
  assert.equal(SV.verifyReplay(JSON.stringify(clipped),10,miniGame).verified,true);
  const diff=SV.compareReplayInputs(tape,clipped);
  assert.equal(diff.reason,'duration');
});

test('clipping rejects invalid frame ranges before simulation',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);rec.tick(g,{});
  const tape=rec.finish(10);
  for(const n of [0,2,NaN,-1,1.1])assert.throws(()=>SV.clipReplay(tape,n,10,miniGame),/Clip length/);
});


test('live capture steps the game normally when not recording',()=>{
  const game=miniGame(),capture=new SV.ReplayCapture(10);
  const before=game.p.x;
  capture.step(game,{right:true});
  assert.ok(game.p.x>before);
  assert.equal(capture.status,'idle');
});

test('live capture saves an independently verifiable recording',()=>{
  const game=miniGame(),capture=new SV.ReplayCapture(10);
  capture.begin(game);
  for(let i=0;i<300;i++)capture.step(game,{right:i<100,left:i>=100});
  const tape=capture.stop();
  assert.equal(capture.status,'ready');
  assert.equal(tape.frameCount,300);
  assert.equal(SV.verifyReplay(JSON.stringify(tape),10,miniGame).verified,true);
});

test('live capture reset on replacement prevents mixing timelines',()=>{
  const first=miniGame(),second=miniGame(),capture=new SV.ReplayCapture(10);
  capture.begin(first);
  capture.step(first,{right:true});
  capture.step(second,{left:true});
  assert.equal(capture.status,'idle');
  assert.equal(capture.latest,null);
  assert.ok(second.p.x<40);
});

test('live capture refuses to start two simultaneous recordings',()=>{
  const game=miniGame(),capture=new SV.ReplayCapture(10);
  capture.begin(game);
  assert.throws(()=>capture.begin(game),/Stop the previous recording/);
  capture.abandon();
  assert.equal(capture.status,'idle');
});

test('live capture stops empty recording without emitting invalid files',()=>{
  const game=miniGame(),capture=new SV.ReplayCapture(10);
  capture.begin(game);
  assert.equal(capture.stop(),null);
  assert.equal(capture.status,'idle');
});

test('live capture makes latest tape immutable to callers',()=>{
  const game=miniGame(),capture=new SV.ReplayCapture(10);
  capture.begin(game);capture.step(game,{});capture.stop();
  const tape=capture.latest;tape.runs[0][0]=255;
  assert.notEqual(capture.latest.runs[0][0],255);
});

test('live capture validates campaign length',()=>{
  assert.throws(()=>new SV.ReplayCapture(0),/room count/);
  assert.throws(()=>new SV.ReplayCapture(101),/room count/);
});

test('cooperative verifier yields between batches and reports progress',async()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<800;i++)record.tick(g,{right:i%20<10});
  let yields=0;const progress=[];
  const result=await SV.verifyReplayCooperatively(JSON.stringify(record.finish(10)),10,miniGame,
    value=>progress.push(value),()=>false,{yieldControl:async()=>{yields++;}});
  assert.equal(result.verified,true);
  assert.ok(yields>=3);
  assert.equal(progress.at(-1).percent,100);
});

test('cooperative verifier can be cancelled at a safe batch boundary',async()=>{
  const g=miniGame(),record=new SV.ReplayRecorder(g);
  for(let i=0;i<500;i++)record.tick(g,{});
  let cancel=false;
  await assert.rejects(()=>SV.verifyReplayCooperatively(JSON.stringify(record.finish(10)),10,miniGame,
    ()=>{},()=>cancel,{yieldControl:async()=>{cancel=true;}}),/cancelled/);
});

test('cooperative verifier rejects bad files before running a simulation',async()=>{
  let called=false;
  await assert.rejects(()=>SV.verifyReplayCooperatively('not json',10,()=>{called=true;return miniGame();},
    ()=>{},()=>false,{yieldControl:async()=>{}}),/valid JSON/);
  assert.equal(called,false);
});


test('recordings contain a checksum of the initial game state',()=>{
  const game=miniGame(),rec=new SV.ReplayRecorder(game);
  const initial=SV.replayHash(game);
  rec.tick(game,{});
  const tape=rec.finish(10);
  assert.equal(tape.initialHash,initial);
  assert.throws(()=>SV.parseReplay(JSON.stringify({...tape,initialHash:'fake'}),10),/initial replay checksum/);
});

test('replayer fails immediately when the wrong initial state is supplied',()=>{
  const game=miniGame(),rec=new SV.ReplayRecorder(game);
  rec.tick(game,{});const tape=rec.finish(10);
  const wrong=miniGame();wrong.reality=2;
  assert.throws(()=>new SV.ReplayPlayer(tape,wrong),err=>err.name==='ReplayMismatch'&&err.frame===0);
});

test('capture closes as soon as a new room is reached',()=>{
  const game=miniGame(),capture=new SV.ReplayCapture(10);
  capture.begin(game);
  capture.step(game,{right:true});
  game.level=1;
  capture.step(game,{});
  assert.equal(capture.status,'ready');
  assert.equal(capture.latest.frameCount,2);
});

function qaMini(){
  const game=miniGame();
  game.room=fixture();
  game.collected=vm.runInContext('new Set()',context);
  game.relays=vm.runInContext('new Set()',context);
  Object.defineProperty(game,'complete',{get(){return this.collected.size===this.room.shards.length;}});
  game.gateOpen=()=>false;
  return game;
}

test('QA reports valid initial simulation state without mutations',()=>{
  const game=qaMini(),before=SV.replayHash(game);
  const report=SV.auditGameFrame(game,{roomCount:10});
  assert.equal(report.ok,true,JSON.stringify(report.issues));
  assert.equal(SV.replayHash(game),before);
  assert.doesNotThrow(()=>SV.assertGameFrame(game,{roomCount:10}));
});

test('QA detects player bounds and non-finite velocities',()=>{
  const game=qaMini();game.p.x=-1;game.vx=NaN;
  const codes=SV.auditGameFrame(game,{roomCount:10}).issues.map(issue=>issue.code);
  assert.ok(codes.includes('horizontal-bound'));
  assert.ok(codes.includes('finite'));
});

test('QA catches negative counters and inconsistent room counters',()=>{
  const game=qaMini();game.deaths=-1;game.roomShifts=6;game.shifts=2;
  const issues=SV.auditGameFrame(game,{roomCount:10}).issues;
  assert.ok(issues.some(issue=>issue.code==='counter'&&issue.path==='deaths'));
  assert.ok(issues.some(issue=>issue.code==='counter'&&issue.path==='roomShifts'));
});

test('QA detects corrupted collected fragments and extra relays',()=>{
  const game=qaMini();game.collected.add(123);game.relays.add('not-a-relay');
  const codes=SV.auditGameFrame(game,{roomCount:10}).issues.map(issue=>issue.code);
  assert.ok(codes.includes('collected'));
  assert.ok(codes.includes('relay'));
});

test('QA catches impossible machine carrier and echo placement',()=>{
  const game=qaMini();game.carrier=1;
  game.echo={body:{x:40,y:466,w:26,h:34},reality:0};
  const codes=SV.auditGameFrame(game,{roomCount:10}).issues.map(issue=>issue.code);
  assert.ok(codes.includes('carrier'));
  assert.ok(codes.includes('echo'));
});

test('QA gate check detects a false open barrier',()=>{
  const game=qaMini();game.room.gates=[{x:200,y:40,w:30,h:460,relay:'a'}];
  game.gateOpen=()=>true;
  assert.ok(SV.auditGameFrame(game,{roomCount:10}).issues.some(issue=>issue.code==='gate'));
});

test('QA catches excess velocity and invalid cooldown in strict mode',()=>{
  const game=qaMini();game.vx=400;game.cooldown=.3;
  const errors=SV.auditGameFrame(game,{roomCount:10}).issues;
  assert.ok(errors.some(issue=>issue.code==='physics-speed'));
  assert.ok(errors.some(issue=>issue.code==='cooldown'));
  const tolerant=SV.auditGameFrame(game,{roomCount:10,strictPhysics:false});
  assert.ok(!tolerant.issues.some(issue=>issue.code==='physics-speed'));
});

test('QA rejects invalid room configuration and impossible results',()=>{
  const game=qaMini();game.level=50;
  game.results=[{level:2,seconds:-1,deaths:0,shifts:0}];
  const codes=SV.auditGameFrame(game,{roomCount:10}).issues.map(issue=>issue.code);
  assert.ok(codes.includes('level'));
  assert.ok(codes.includes('result'));
  assert.throws(()=>SV.auditGameFrame(game,{width:-3}),/positive integers/);
});

test('QA asserts the first stable error code',()=>{
  const game=qaMini();game.vx=Infinity;
  assert.throws(()=>SV.assertGameFrame(game,{roomCount:10}),/QA finite/);
});

test('QA seeded random streams match across independent generators',()=>{
  const a=new SV.QARandom(1712),b=new SV.QARandom(1712);
  for(let i=0;i<1000;i++)assert.equal(a.next(),b.next());
});

test('QA input scenarios stay encodable and deterministic',()=>{
  for(const strategy of ['traversal','phase','hazards','echo','stochastic']){
    const a=new SV.QARandom(2026),b=new SV.QARandom(2026);
    for(let frame=0;frame<250;frame++){
      const left=SV.generateQAInput({strategy,frame,random:a});
      const right=SV.generateQAInput({strategy,frame,random:b});
      assert.equal(SV.replayInputBits(left),SV.replayInputBits(right));
    }
  }
});

test('QA rejects noninteger seed, oversized scenarios, and invalid choice',()=>{
  assert.throws(()=>new SV.QARandom(1.5),/safe integer/);
  assert.throws(()=>new SV.QARandom(5).choose(0),/choice size/);
  assert.throws(()=>SV.generateQAInput({strategy:'traversal',frame:-1,random:new SV.QARandom(1)}),/frame/);
});

test('QA run is reproducible with identical seed and execution strategy',()=>{
  const options={room:0,seed:997,frames:300,strategy:'phase',createGame:qaMini,roomCount:10};
  const a=SV.runQASequence(options),b=SV.runQASequence(options);
  assert.equal(a.finalHash,b.finalHash);
  assert.equal(a.checkedFrames,300);
  assert.equal(a.failure,undefined,JSON.stringify(a.failure));
});

test('QA scenario recognizes a seeded injected simulation error',()=>{
  const createGame=()=>{
    const game=qaMini(),original=game.step;
    game.step=function(input,dt){original.call(this,input,dt);if(this.elapsed>SV.STEP*20)this.vy=Infinity;};
    return game;
  };
  const result=SV.runQASequence({room:0,seed:6,frames:100,strategy:'traversal',createGame,roomCount:10});
  assert.ok(result.failure);
  assert.equal(result.failure.issue.code,'finite');
  assert.equal(result.failure.frame,21);
  assert.equal(result.finalHash,'unverified');
});

test('QA input minimization suppresses irrelevant actions without shifting frame timing',()=>{
  const original=Array.from({length:32},(_,i)=>({right:true,jump:i===7,echo:i===17}));
  const failure=candidate=>!!candidate[7].jump&&!!candidate[17].echo;
  const result=SV.minimizeQAInputs(original,failure,150);
  assert.equal(result.stillFails,true);
  assert.equal(result.inputs.length,32);
  assert.ok(result.suppressedFrames>=28);
  assert.equal(result.inputs[7].jump,true);
  assert.equal(result.inputs[17].echo,true);
});

test('QA minimization does not claim success when failure cannot be reproduced',()=>{
  const original=Array.from({length:10},()=>({right:true}));
  const result=SV.minimizeQAInputs(original,()=>false);
  assert.equal(result.stillFails,false);
  assert.equal(result.suppressedFrames,0);
});

test('QA minimization honors its test budget and input safety limits',()=>{
  const original=Array.from({length:512},()=>({left:true}));
  const result=SV.minimizeQAInputs(original,()=>true,3);
  assert.ok(result.trials<=3);
  assert.throws(()=>SV.minimizeQAInputs([],()=>true),/minimization/);
  assert.throws(()=>SV.minimizeQAInputs(original,()=>true,1001),/minimization/);
});

test('replay analytics count consecutive direct reality selection changes',()=>{
  const g=miniGame(),recorder=new SV.ReplayRecorder(g);
  recorder.tick(g,{reality:0});
  recorder.tick(g,{reality:0});
  recorder.tick(g,{reality:1});
  recorder.tick(g,{reality:1});
  recorder.tick(g,{});
  recorder.tick(g,{reality:2});
  assert.equal(SV.analyzeReplay(recorder.finish(10)).directRealityRequests,3);
});

test('extra shortcut preferences default to a valid empty map',()=>{
  const fresh=SV.parseShortcutConfig(null);
  assert.equal(fresh.schema,1);
  assert.equal(fresh.format,'shiftverse-shortcuts');
  assert.equal(Object.keys(fresh.bindings).length,0);
});

test('extra shortcut translation keeps built-in keys unchanged',()=>{
  const model=new SV.ShortcutSettings(null);
  assert.equal(model.translate('Space'),'Space');
  assert.equal(model.translate('KeyA'),'KeyA');
  assert.equal(model.persistent,false);
  model.bind('jump','KeyJ');
  assert.equal(model.translate('KeyJ'),'Space');
  assert.equal(model.translate('Space'),'Space');
});

test('extra shortcuts support each gameplay and navigation action',()=>{
  const model=new SV.ShortcutSettings(null);
  const codes=['KeyJ','KeyK','KeyL','KeyB','KeyT','KeyY','KeyU','KeyI','KeyO','KeyH','KeyN'];
  SV.shortcutActions.forEach((action,index)=>model.bind(action,codes[index]));
  for(let index=0;index<codes.length;index++){
    assert.equal(model.translate(codes[index]),SV.shortcutCanonical[SV.shortcutActions[index]]);
  }
});

test('shortcut maps reject collisions with the original control scheme',()=>{
  const model=new SV.ShortcutSettings(null);
  for(const reserved of ['KeyF','KeyR','KeyW','ShiftLeft','Digit1','Escape','Space']){
    assert.throws(()=>model.bind('jump',reserved),/built-in|Choose/);
  }
});

test('shortcut maps reject ambiguous physical key assignment',()=>{
  const model=new SV.ShortcutSettings(null);
  model.bind('jump','KeyJ');
  assert.throws(()=>model.bind('echo','KeyJ'),/already been assigned/);
  assert.equal(model.translate('KeyJ'),'Space');
});

test('shortcut maps accept a revised shortcut and clearing a single action',()=>{
  const model=new SV.ShortcutSettings(null);
  model.bind('jump','KeyJ');model.bind('jump','KeyL');
  assert.equal(model.translate('KeyJ'),'KeyJ');
  assert.equal(model.translate('KeyL'),'Space');
  model.unbind('jump');
  assert.equal(model.translate('KeyL'),'KeyL');
  assert.equal(model.get('jump'),null);
});

test('shortcut reset restores original behavior for all actions',()=>{
  const model=new SV.ShortcutSettings(null);
  model.bind('jump','KeyJ');model.bind('shift','KeyL');model.reset();
  assert.equal(model.translate('KeyJ'),'KeyJ');
  assert.equal(model.translate('KeyL'),'KeyL');
});

test('shortcut parsing rejects unknown format, versions, and actions',()=>{
  const valid=SV.parseShortcutConfig(null);
  assert.throws(()=>SV.parseShortcutConfig(JSON.stringify({...valid,schema:9})),/format/);
  assert.throws(()=>SV.parseShortcutConfig(JSON.stringify({...valid,bindings:{__proto__:'KeyJ',invalid:'KeyX'}})),/Unknown/);
  assert.throws(()=>SV.parseShortcutConfig('{'),/JSON/);
});

test('shortcut parsing rejects duplicate or reserved physical keys',()=>{
  const valid=SV.parseShortcutConfig(null);
  assert.throws(()=>SV.parseShortcutConfig(JSON.stringify({...valid,bindings:{jump:'KeyJ',echo:'KeyJ'}})),/invalid|duplicate/);
  assert.throws(()=>SV.parseShortcutConfig(JSON.stringify({...valid,bindings:{jump:'Space'}})),/invalid|reserved/);
});

test('shortcut settings load a safe persisted key map',()=>{
  const storage=new Map();const adapter={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  const model=new SV.ShortcutSettings(adapter);
  model.bind('jump','KeyJ');
  const loaded=new SV.ShortcutSettings(adapter);
  assert.equal(loaded.get('jump'),'KeyJ');
  assert.equal(loaded.persistent,true);
  const json=JSON.parse(storage.get('shiftverse-shortcuts-v1'));
  assert.equal(json.format,'shiftverse-shortcuts');
});

test('shortcut storage write failure does not mutate in-memory preferences',()=>{
  const store={getItem:()=>null,setItem:()=>{throw new Error('Quota exceeded');}};
  const model=new SV.ShortcutSettings(store);
  assert.throws(()=>model.bind('jump','KeyJ'),/Quota exceeded/);
  assert.equal(model.get('jump'),null);
});

test('corrupted shortcut settings are ignored rather than injected',()=>{
  const store={getItem:()=>'{"format":"old","schema":1}',setItem:()=>{}};
  const model=new SV.ShortcutSettings(store);
  assert.equal(model.get('jump'),null);
  assert.equal(model.translate('KeyJ'),'KeyJ');
});

test('shortcut key names are readable to players',()=>{
  assert.equal(SV.shortcutKeyName('KeyJ'),'J');
  assert.equal(SV.shortcutKeyName('Digit7'),'7');
  assert.equal(SV.shortcutKeyName('ArrowRight'),'Right arrow');
  assert.equal(SV.shortcutKeyName('Numpad3'),'Numpad 3');
});

test('shortcut decode rejects overlarge untrusted blobs',()=>{
  assert.throws(()=>SV.parseShortcutConfig('x'.repeat(8193)),/too large/);
});

test('replay timeline captures phase occupancy and path samples',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<300;i++)rec.tick(g,{right:i<200,shift:i===70||i===220});
  const timeline=SV.makeReplayTimeline(JSON.stringify(rec.finish(10)),10,miniGame,{maxSamples:30});
  assert.equal(timeline.frames,300);
  assert.equal(timeline.phaseFrames.reduce((a,b)=>a+b,0),300);
  assert.ok(timeline.playerTravel>100);
  assert.ok(timeline.samples.length<=33);
  assert.match(SV.describeReplayTimeline(timeline),/Time in phases/);
});

test('replay timeline event markers include important simulation events',()=>{
  const maker=()=>{
    const game=miniGame(),step=game.step;
    game.event='';
    game.step=function(input,dt){step.call(this,input,dt);this.event=input.shift?'shift':'';};
    return game;
  };
  const g=maker(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<240;i++)rec.tick(g,{right:i<200,shift:i===40||i===110});
  const timeline=SV.makeReplayTimeline(JSON.stringify(rec.finish(10)),10,maker);
  assert.equal(timeline.counters.shift,2);
  assert.equal(timeline.events.length,2);
  assert.deepEqual(Array.from(timeline.events,event=>event.frame),[41,111]);
});

test('replay timeline filters events from unknown engine strings',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<100;i++)rec.tick(g,{right:true});
  const tape=rec.finish(10);
  const original=miniGame;
  const make=level=>{const game=original(level),step=game.step;
    game.step=function(input,dt){step.call(this,input,dt);this.event='unknown-debug-event';};
    return game;
  };
  const timeline=SV.makeReplayTimeline(JSON.stringify(tape),10,make);
  assert.equal(timeline.events.length,0);
});

test('replay timeline reconstructs the verified end checksum',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<240;i++)rec.tick(g,{left:i>100,jump:i===30});
  const tape=rec.finish(10);
  const result=SV.makeReplayTimeline(JSON.stringify(tape),10,miniGame);
  assert.equal(result.fingerprint,tape.finalHash);
  assert.equal(result.startRoom,0);
  assert.equal(result.endRoom,0);
});

test('timeline sampling options enforce bounded memory usage',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<60;i++)rec.tick(g,{});
  const raw=JSON.stringify(rec.finish(10));
  assert.throws(()=>SV.makeReplayTimeline(raw,10,miniGame,{maxSamples:2}),/limits/);
  assert.throws(()=>SV.makeReplayTimeline(raw,10,miniGame,{maxEvents:9000}),/limits/);
});

test('timeline step budget refuses invalid or overly large single increments',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  rec.tick(g,{});
  const tape=rec.finish(10),builder=new SV.TimelineBuilder(tape,miniGame());
  assert.throws(()=>builder.advance(-1),/advance count/);
  assert.throws(()=>builder.advance(24001),/advance count/);
  assert.equal(builder.advance(1),1);
  assert.equal(builder.advance(1),0);
});

test('timeline fails closed when a replay checksum is altered',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<300;i++)rec.tick(g,{right:true});
  const tape=rec.finish(10);tape.finalHash='ffffffff';
  assert.throws(()=>SV.makeReplayTimeline(JSON.stringify(tape),10,miniGame),/Replay diverged/);
});

test('timeline diagram refuses unusable drawing dimensions',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);rec.tick(g,{});
  const timeline=SV.makeReplayTimeline(JSON.stringify(rec.finish(10)),10,miniGame);
  assert.throws(()=>SV.drawReplayTimeline({},timeline,{width:10,height:200}),/dimensions/);
});

test('replay timeline can be rendered in a minimal Canvas 2D shim',()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<90;i++)rec.tick(g,{right:true});
  const timeline=SV.makeReplayTimeline(JSON.stringify(rec.finish(10)),10,miniGame);
  let lines=0,saves=0,restores=0;
  const drawing={
    save(){saves++;},restore(){restores++;},clearRect(){},fillRect(){},
    beginPath(){},moveTo(){},lineTo(){},stroke(){lines++;},
    fillText(){},arc(){},fill(){},set fillStyle(_value){},set strokeStyle(_value){},
    set lineWidth(_value){},set font(_value){}
  };
  SV.drawReplayTimeline(drawing,timeline);
  assert.ok(lines>10);
  assert.equal(saves,restores);
});

test('cooperative replay timeline reports accurate monotonic progress',async()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);
  for(let i=0;i<600;i++)rec.tick(g,{right:i<300});
  const raw=JSON.stringify(rec.finish(10));
  const progress=[];let yielded=0;
  const result=await SV.makeReplayTimelineCooperatively(raw,10,miniGame,
    (frame,total)=>progress.push([frame,total]),()=>false,async()=>{yielded++;});
  assert.equal(result.frames,600);
  assert.ok(yielded>=2);
  assert.deepEqual(progress.map(x=>x[0]),[240,480,600]);
});

test('cooperative replay timeline honors early cancellation before mutation',async()=>{
  const g=miniGame(),rec=new SV.ReplayRecorder(g);rec.tick(g,{});
  const raw=JSON.stringify(rec.finish(10));
  await assert.rejects(()=>SV.makeReplayTimelineCooperatively(raw,10,miniGame,()=>{},()=>true),/cancelled/);
});

test('performance tracker starts with a safe warming-up snapshot',()=>{
  const tracker=new SV.FrameBudgetTracker(),stats=tracker.snapshot();
  assert.equal(stats.samples,0);
  assert.equal(stats.quality,'warming-up');
  assert.equal(stats.fps,0);
});

test('performance tracker recognizes stable 60Hz pacing',()=>{
  const tracker=new SV.FrameBudgetTracker();
  for(let i=0;i<240;i++)tracker.sample(i*1000/60,3.2);
  const summary=tracker.snapshot();
  assert.equal(summary.samples,239);
  assert.equal(summary.quality,'steady');
  assert.ok(Math.abs(summary.fps-60)<1e-8);
  assert.ok(summary.workloadPercent>15&&summary.workloadPercent<21);
  assert.equal(summary.slowFrames,0);
});

test('performance tracker detects severely lagging frames',()=>{
  const tracker=new SV.FrameBudgetTracker();
  for(let i=0;i<120;i++)tracker.sample(i*48,20);
  const stats=tracker.snapshot();
  assert.equal(stats.quality,'critical');
  assert.ok(stats.droppedFramesEstimate>stats.samples);
  assert.ok(stats.fps<25);
});

test('performance tracker identifies a moderate pacing decline',()=>{
  const tracker=new SV.FrameBudgetTracker();
  for(let i=0;i<120;i++)tracker.sample(i*24,8);
  assert.equal(tracker.snapshot().quality,'degraded');
});

test('performance tracker ignores long browser tab suspensions',()=>{
  const tracker=new SV.FrameBudgetTracker();
  tracker.sample(0);tracker.sample(16);tracker.sample(3000);tracker.sample(3016);
  const stats=tracker.snapshot();
  assert.equal(stats.samples,2);
  assert.equal(stats.ignoredBreaks,1);
  assert.ok(stats.worstFrameMs<20);
});

test('performance tracker suspend separates play sessions',()=>{
  const tracker=new SV.FrameBudgetTracker();
  tracker.sample(0);tracker.sample(16);tracker.suspend();tracker.sample(100000);tracker.sample(100016);
  assert.equal(tracker.snapshot().samples,2);
  assert.equal(tracker.snapshot().ignoredBreaks,0);
});

test('performance tracker suppresses reversed and duplicate timestamps',()=>{
  const tracker=new SV.FrameBudgetTracker();
  tracker.sample(100);assert.equal(tracker.sample(100),false);
  assert.equal(tracker.sample(95),false);
  tracker.sample(111);
  assert.equal(tracker.snapshot().samples,1);
});

test('performance tracker rejects invalid numeric inputs without state mutation',()=>{
  const tracker=new SV.FrameBudgetTracker();
  tracker.sample(10);tracker.sample(30);
  const count=tracker.count;
  for(const [timestamp,work] of [[NaN,1],[Infinity,1],[50,-1],[55,Infinity]]){
    assert.equal(tracker.sample(timestamp,work),false);
  }
  assert.equal(tracker.count,count);
});

test('performance ring buffer retains the newest samples chronologically',()=>{
  const tracker=new SV.FrameBudgetTracker({capacity:30});
  for(let i=0;i<100;i++)tracker.sample(i*16,2);
  assert.equal(tracker.count,30);
  const values=tracker.values(30);
  assert.equal(values[0].timestampMs,1120);
  assert.equal(values.at(-1).timestampMs,1584);
});

test('performance ring buffer exports detached immutable copies',()=>{
  const tracker=new SV.FrameBudgetTracker({capacity:30});
  for(let i=0;i<60;i++)tracker.sample(i*16,2);
  const first=tracker.values(10);first[0].durationMs=2000;
  assert.ok(tracker.values(10)[0].durationMs<50);
});

test('performance quantile interpolation handles small datasets',()=>{
  assert.equal(SV.performancePercentile([10,20],.5),15);
  assert.equal(SV.performancePercentile([10,20,30],.95),29);
  assert.throws(()=>SV.performancePercentile([],.5),/nonempty/);
  assert.throws(()=>SV.performancePercentile([1],1.2),/probability/);
});

test('performance tracker validates bounded sample size and frame budget',()=>{
  assert.throws(()=>new SV.FrameBudgetTracker({capacity:0}),/bounds/);
  assert.throws(()=>new SV.FrameBudgetTracker({frameBudgetMs:0}),/bounds/);
  assert.throws(()=>new SV.FrameBudgetTracker({breakThresholdMs:100}),/bounds/);
  assert.throws(()=>new SV.FrameBudgetTracker().values(4000),/export limit/);
});

test('performance stats can be formatted without exposing player progress',()=>{
  const tracker=new SV.FrameBudgetTracker();
  for(let i=0;i<40;i++)tracker.sample(i*20,5);
  const formatted=SV.formatPerformanceSnapshot(tracker.snapshot());
  assert.match(formatted,/FPS estimated/);
  assert.match(formatted,/Render work/);
  assert.doesNotMatch(formatted,/fragment|room record|save/);
});

test('performance tracker reset clears the ring and old interruption count',()=>{
  const tracker=new SV.FrameBudgetTracker();
  tracker.sample(0);tracker.sample(15);tracker.sample(8000);
  assert.ok(tracker.ignoredBreaks>0);
  tracker.reset();
  assert.equal(tracker.snapshot().samples,0);
  assert.equal(tracker.ignoredBreaks,0);
});

test('geometric connectivity finds all simple room objectives',()=>{
  const graph=SV.exploreRoomConnectivity(fixture(),{cellSize:12});
  assert.equal(graph.targetCount,3);
  assert.equal(graph.reachableTargets,3,graph.warnings.join('\n'));
  assert.equal(graph.reachablePositions.length,3);
  assert.ok(graph.explored>100);
});

test('spatial graph includes a path from spawn to the target',()=>{
  const graph=SV.exploreRoomConnectivity(fixture());
  const route=graph.pathTo('fragment',0);
  assert.ok(route&&route.length>1);
  assert.equal(route[0].reality,0);
  assert.ok(route.at(-1).steps>0);
});

test('unreachable target produces a diagnostic instead of fake solution',()=>{
  const room=fixture();
  room.solids.push({x:100,y:0,w:40,h:540});
  room.shards=[{x:350,y:480,reality:0}];
  const graph=SV.exploreRoomConnectivity(room);
  assert.equal(graph.targets[0].reachable,false);
  assert.equal(graph.pathTo('fragment',0),null);
  assert.match(graph.warnings[0],/fragment 1/);
});

test('phase-exclusive wall can be bypassed in another reality',()=>{
  const room=fixture();
  room.solids.push({x:100,y:0,w:40,h:540,mask:1});
  room.shards=[{x:350,y:480,reality:0}];
  const graph=SV.exploreRoomConnectivity(room);
  assert.equal(graph.targets[0].reachable,true);
  const route=graph.pathTo('fragment',0);
  assert.ok(route.some(point=>point.reality!==0));
});

test('spatial graph does not confuse gate reachability with puzzle solutions',()=>{
  const room=fixture();
  room.gates=[{x:100,y:0,w:40,h:540,relay:'a'}];
  room.shards=[{x:350,y:480,reality:0}];
  const permissive=SV.exploreRoomConnectivity(room);
  assert.equal(permissive.targets[0].reachable,true);
  const blocked=SV.exploreRoomConnectivity(room,{ignoreGates:false});
  assert.equal(blocked.targets[0].reachable,false);
  const opened=SV.exploreRoomConnectivity(room,{ignoreGates:false,openedGateIds:['a']});
  assert.equal(opened.targets[0].reachable,true);
});

test('spatial connectivity is deterministic under identical room data',()=>{
  const a=SV.exploreRoomConnectivity(fixture()),b=SV.exploreRoomConnectivity(fixture());
  assert.equal(a.explored,b.explored);
  assert.equal(a.targets[0].distance,b.targets[0].distance);
  assert.equal(a.pathTo('fragment',0).length,b.pathTo('fragment',0).length);
});

test('spatial graph rejects impossible cell capacities',()=>{
  const room=fixture();
  assert.throws(()=>SV.exploreRoomConnectivity(room,{cellSize:1}),/dimensions/);
  assert.throws(()=>SV.exploreRoomConnectivity(room,{cellSize:4,maxCells:100}),/capacity/);
});

test('spatial connectivity records phase-specific objective reality',()=>{
  const room=fixture();room.shards=[{x:500,y:58,reality:1}];
  const graph=SV.exploreRoomConnectivity(room);
  assert.equal(graph.targets[0].reality,1);
  assert.equal(graph.targets[0].closestReality,1);
  assert.ok(graph.pathTo('fragment',0).some(point=>point.reality===1));
});

test('spatial graph handles relays, plates and exits as distinct objectives',()=>{
  const room=fixture();
  room.relays=[{x:200,y:480,reality:2,id:'r'}];
  room.plates=[{x:320,y:466,w:40,h:34,reality:0,id:'p'}];
  const report=SV.exploreRoomConnectivity(room);
  assert.equal(report.targetCount,5);
  assert.ok(report.targets.some(t=>t.kind==='relay'));
  assert.ok(report.targets.some(t=>t.kind==='plate'));
  assert.ok(report.targets.some(t=>t.kind==='exit'));
});

test('spatial graph overview reports limitations explicitly',()=>{
  const report=SV.exploreRoomConnectivity(fixture());
  const text=SV.summarizeConnectivity(report);
  assert.match(text,/ignores gravity, time, hazards and gate locks/);
  assert.match(text,/targets geometrically connected/);
});

function miniCampaignGame(roomCount=3){
  const game=miniGame(0),original=game.step;
  game.step=function(input={},dt=SV.STEP){
    if(this.status==='won')return;
    original.call(this,input,dt);
    if(this.roomElapsed+1e-9>=12*SV.STEP){
      this.results.push({level:this.level,seconds:this.roomElapsed,deaths:0,shifts:0});
      if(this.level===roomCount-1)this.status='won';
      else{this.level++;this.p.x=40;this.p.y=466;this.roomElapsed=0;this.reality=0;}
    }
  };
  return game;
}
function makeTestCampaign(roomCount=3){
  const game=miniCampaignGame(roomCount),recorder=new SV.CampaignRecorder(roomCount);
  recorder.begin(game);
  for(let i=0;i<roomCount*12;i++)recorder.step(game,{right:i%15<10});
  return {game,recorder,tape:recorder.latest};
}

test('campaign recorder tracks cumulative state across room boundaries',()=>{
  const {recorder,tape}=makeTestCampaign();
  assert.equal(recorder.status,'ready');
  assert.equal(tape.mode,'complete');
  assert.equal(tape.frameCount,36);
  assert.equal(tape.segments.length,3);
  assert.deepEqual(Array.from(tape.segments,segment=>segment.startLevel),[0,1,2]);
});

test('full campaign tape verifies from a fresh single game instance',()=>{
  const {tape}=makeTestCampaign();
  const result=SV.verifyCampaignReplay(JSON.stringify(tape),3,()=>miniCampaignGame(3));
  assert.equal(result.verified,true);
  assert.equal(result.victory,true);
  assert.equal(result.verifiedRooms,3);
  assert.equal(result.frames,36);
});

test('partial campaign traces preserve a stopped current room',()=>{
  const game=miniCampaignGame(3),recorder=new SV.CampaignRecorder(3);
  recorder.begin(game);
  for(let i=0;i<18;i++)recorder.step(game,{right:true});
  const tape=recorder.stop();
  assert.equal(tape.mode,'partial');
  assert.equal(tape.segments.length,2);
  assert.equal(SV.verifyCampaignReplay(JSON.stringify(tape),3,()=>miniCampaignGame(3)).victory,false);
});

test('zero-frame partial campaign is safely discarded',()=>{
  const recorder=new SV.CampaignRecorder(3);
  recorder.begin(miniCampaignGame(3));
  assert.equal(recorder.stop(),null);
  assert.equal(recorder.status,'idle');
});

test('campaign recorder cannot begin from an advanced or non-fresh game',()=>{
  const recorder=new SV.CampaignRecorder(3),old=miniCampaignGame(3);old.level=2;
  assert.throws(()=>recorder.begin(old),/fresh room-one/);
  old.level=0;old.elapsed=2;
  assert.throws(()=>recorder.begin(old),/fresh room-one/);
});

test('campaign recorder cancels if gameplay swaps the active instance',()=>{
  const recorder=new SV.CampaignRecorder(3);recorder.begin(miniCampaignGame(3));
  assert.throws(()=>recorder.step(miniCampaignGame(3),{}),/instance changed/);
  assert.equal(recorder.status,'idle');
});

test('campaign recorder protects against reentrant recording',()=>{
  const game=miniCampaignGame(3),recorder=new SV.CampaignRecorder(3);
  recorder.begin(game);
  assert.throws(()=>recorder.begin(game),/Stop the active/);
  recorder.abandon();
  assert.equal(recorder.status,'idle');
});

test('campaign tape rejects a forged summary checksum',()=>{
  const {tape}=makeTestCampaign();
  tape.finalHash='cccccccc';
  assert.throws(()=>SV.parseCampaignReplay(JSON.stringify(tape),3),/summary/);
});

test('campaign tape rejects missing rooms and falsely claimed victory',()=>{
  const {tape}=makeTestCampaign();
  tape.segments.pop();tape.frameCount-=12;
  tape.finalHash=tape.segments.at(-1).finalHash;
  assert.throws(()=>SV.parseCampaignReplay(JSON.stringify(tape),3),/include every room/);
});

test('campaign tape rejects reordered room segments',()=>{
  const {tape}=makeTestCampaign();
  [tape.segments[0],tape.segments[1]]=[tape.segments[1],tape.segments[0]];
  assert.throws(()=>SV.parseCampaignReplay(JSON.stringify(tape),3),/start at room/);
});

test('campaign tape rejects an incompatible game version count',()=>{
  const {tape}=makeTestCampaign();
  assert.throws(()=>SV.parseCampaignReplay(JSON.stringify(tape),4),/Incompatible/);
});

test('campaign tape rejects unknown schema, invalid JSON and oversized input',()=>{
  const {tape}=makeTestCampaign();
  assert.throws(()=>SV.parseCampaignReplay('{',3),/not valid JSON/);
  assert.throws(()=>SV.parseCampaignReplay('x'.repeat(SV.CAMPAIGN_REPLAY_MAX_BYTES+1),3),/size limit/);
  assert.throws(()=>SV.parseCampaignReplay(JSON.stringify({...tape,schema:99}),3),/Incompatible/);
});

test('campaign recorder emits an immutable validated snapshot',()=>{
  const {recorder,tape}=makeTestCampaign();
  tape.segments[0].runs[0][0]=255;
  const next=recorder.latest;
  assert.notEqual(next.segments[0].runs[0][0],255);
});

test('campaign tape formatted summary retains human-checkable run details',()=>{
  const {tape}=makeTestCampaign();
  const text=SV.formatCampaignReplay(tape);
  assert.match(text,/Complete campaign recording/);
  assert.match(text,/3\/3 rooms represented/);
  assert.match(text,/36 frames/);
});

test('cooperative full-campaign verification matches synchronous verification',async()=>{
  const {tape}=makeTestCampaign();
  const steps=[];
  const result=await SV.verifyCampaignReplayCooperatively(JSON.stringify(tape),3,
    ()=>miniCampaignGame(3),(frame,total)=>steps.push([frame,total]),()=>false,async()=>{});
  assert.equal(result.victory,true);
  assert.equal(result.frames,36);
  assert.ok(steps.length>=3);
  assert.equal(steps.at(-1)[0],36);
});

test('cooperative campaign verifier supports cancellation',async()=>{
  const {tape}=makeTestCampaign();
  await assert.rejects(()=>SV.verifyCampaignReplayCooperatively(JSON.stringify(tape),3,
    ()=>miniCampaignGame(3),()=>{},()=>true),/cancelled/);
});

test('campaign verifier catches divergence even with forged segment checksums',()=>{
  const {tape}=makeTestCampaign();
  const clone=copy(tape);
  clone.segments[0].runs[0][0]=1;
  assert.throws(()=>SV.verifyCampaignReplay(JSON.stringify(clone),3,()=>miniCampaignGame(3)),/input checksum/);
});

const issueFields=()=>({title:'Gate stays closed after relay activation',
  category:'gameplay',severity:'major',observed:'Gate does not open.',
  expected:'Gate should open after activating the relay.',
  reproduction:'1. Shift into Chrono\n2. Activate relay\n3. Approach gate'});

test('issue report contains only bounded gameplay state and authored fields',()=>{
  const game=qaMini(),report=SV.createIssueReport(game,issueFields(),{roomCount:10});
  assert.equal(report.format,'shiftverse-playtest-report');
  assert.equal(report.schema,1);
  assert.equal(report.snapshot.room,0);
  assert.equal(report.snapshot.reality,0);
  assert.equal(report.replay,undefined);
  assert.equal(report.fields.severity,'major');
});

test('playtest report JSON passes strict parse and deterministic checksum',()=>{
  const game=qaMini(),report=SV.createIssueReport(game,issueFields(),{roomCount:10});
  const raw=SV.issueReportJson(report);
  const decoded=SV.parseIssueReport(raw,10);
  assert.equal(decoded.checksum,report.checksum);
  assert.equal(decoded.fields.title,issueFields().title);
});

test('playtest reports reject title and observed text with no meaningful content',()=>{
  const game=qaMini();
  assert.throws(()=>SV.createIssueReport(game,{...issueFields(),title:'   '},{roomCount:10}),/Title/);
  assert.throws(()=>SV.createIssueReport(game,{...issueFields(),observed:' '},{roomCount:10}),/Observed/);
});

test('playtest reports reject overly long descriptions and titles',()=>{
  const game=qaMini();
  assert.throws(()=>SV.createIssueReport(game,{...issueFields(),title:'x'.repeat(121)},{roomCount:10}),/Title/);
  assert.throws(()=>SV.createIssueReport(game,{...issueFields(),reproduction:'x'.repeat(4001)},{roomCount:10}),/Reproduction/);
});

test('playtest reports validate declared severity and category',()=>{
  const game=qaMini();
  assert.throws(()=>SV.createIssueReport(game,{...issueFields(),category:'arbitrary'},{roomCount:10}),/category/);
  assert.throws(()=>SV.createIssueReport(game,{...issueFields(),severity:'urgent-plus'},{roomCount:10}),/severity/);
});

test('playtest reports normalize line endings and strip unsafe control characters',()=>{
  const fields={...issueFields(),observed:'First\r\nSecond\u0001 line'};
  const report=SV.createIssueReport(qaMini(),fields,{roomCount:10});
  assert.equal(report.fields.observed,'First\nSecond line');
});

test('playtest reports escape HTML-like input in GitHub Markdown drafts',()=>{
  const fields={...issueFields(),observed:'<script>alert(1)</script> & test'};
  const report=SV.createIssueReport(qaMini(),fields,{roomCount:10});
  const markdown=SV.issueReportMarkdown(report);
  assert.doesNotMatch(markdown,/<script>/);
  assert.match(markdown,/&lt;script&gt;/);
  assert.match(markdown,/&amp; test/);
});

test('playtest Markdown includes replay disclosure and manual publication requirement',()=>{
  const report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:10});
  const markdown=SV.issueReportMarkdown(report);
  assert.match(markdown,/Replay attached in JSON/);
  assert.match(markdown,/Publication and attachment are manual/);
  assert.match(markdown,/Room 1, Prime reality/);
});

test('playtest reports detect modified game position',()=>{
  const report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:10});
  const forged=copy(report);forged.snapshot.x=999;
  assert.throws(()=>SV.parseIssueReport(JSON.stringify(forged),10),/checksum/);
});

test('playtest reports reject stale format and invalid JSON',()=>{
  const report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:10});
  assert.throws(()=>SV.parseIssueReport('{',10),/valid JSON/);
  assert.throws(()=>SV.parseIssueReport(JSON.stringify({...report,schema:3}),10),/version/);
});

test('playtest reports reject corrupted or out-of-range game state',()=>{
  const game=qaMini();game.level=999;
  assert.throws(()=>SV.createIssueReport(game,issueFields(),{roomCount:10}),/corrupted game state/);
  game.level=0;game.p.x=Infinity;
  assert.throws(()=>SV.createIssueReport(game,issueFields(),{roomCount:10}),/corrupted game state/);
});

test('playtest reports can attach a separately validated room replay',()=>{
  const game=miniGame(),record=new SV.ReplayRecorder(game);
  for(let i=0;i<20;i++)record.tick(game,{right:true});
  const tape=record.finish(10),report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:10,replay:tape});
  assert.equal(report.replay.format,SV.REPLAY_FORMAT);
  const parsed=SV.parseIssueReport(JSON.stringify(report),10);
  assert.equal(parsed.replay.frameCount,20);
});

test('playtest reports can attach a complete campaign replay',()=>{
  const {tape}=makeTestCampaign();
  const report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:3,replay:tape});
  assert.equal(report.replay.mode,'complete');
  assert.equal(SV.parseIssueReport(JSON.stringify(report),3).replay.segments.length,3);
});

test('playtest reports reject replay attachments with altered controls',()=>{
  const game=miniGame(),record=new SV.ReplayRecorder(game);record.tick(game,{right:true});
  const tape=record.finish(10);tape.runs[0][0]=1;
  assert.throws(()=>SV.createIssueReport(qaMini(),issueFields(),{roomCount:10,replay:tape}),/checksum/);
});

test('playtest reports parse missing optional steps and expectations',()=>{
  const fields={...issueFields(),expected:' ',reproduction:'  '};
  const report=SV.createIssueReport(qaMini(),fields,{roomCount:10});
  assert.equal(report.fields.expected,'');
  assert.match(SV.issueReportMarkdown(report),/Not specified/);
});

test('playtest reports reject snapshots with inconsistent room count',()=>{
  const report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:10});
  assert.throws(()=>SV.parseIssueReport(JSON.stringify(report),0),/snapshot/);
});

test('playtest reports refuse unsupported external attachments',()=>{
  assert.throws(()=>SV.createIssueReport(qaMini(),issueFields(),{
    roomCount:10,replay:{format:'http-download',url:'https://example.com'}}),/Unsupported/);
});

test('playtest issue drafts do not include browser identity or network requests',()=>{
  const report=SV.createIssueReport(qaMini(),issueFields(),{roomCount:10});
  const json=SV.issueReportJson(report);
  assert.doesNotMatch(json,/userAgent|navigator|ipAddress|email|fetch\(/);
});

function ghostFixture(frames=180){
  const game=miniGame(),recorder=new SV.ReplayRecorder(game);
  for(let i=0;i<frames;i++)recorder.tick(game,{right:i<60});
  const tape=recorder.finish(10);
  const timeline=SV.makeReplayTimeline(JSON.stringify(tape),10,()=>miniGame());
  return {tape,timeline};
}
function ghostCanvas(){
  const calls=[];
  const context={calls,globalAlpha:1,lineWidth:1,textAlign:'left',font:'normal 12px serif',
    fillStyle:'',strokeStyle:'',save(){calls.push(['save']);},restore(){calls.push(['restore']);},
    strokeRect(...args){calls.push(['strokeRect',...args]);},fillRect(...args){calls.push(['fillRect',...args]);},
    fillText(...args){calls.push(['fillText',...args]);},
    setLineDash(dashes){calls.push(['dash',...dashes]);}};
  return context;
}
test('ghost reconstructs exact first and last frames of a verified timeline',()=>{
  const {timeline}=ghostFixture(180),ghost=new SV.GhostTrack(timeline);
  assert.equal(ghost.durationFrames,180);
  assert.equal(ghost.startLevel,0);
  assert.equal(ghost.atFrame(0).frame,0);
  assert.equal(ghost.atFrame(180).frame,180);
  assert.equal(ghost.atFrame(180).x,timeline.samples.at(-1).x);
});
test('ghost linearly interpolates between equally segmented samples',()=>{
  const {timeline}=ghostFixture(181);
  const compressed={...timeline,samples:[timeline.samples[0],timeline.samples[90],timeline.samples.at(-1)]};
  const ghost=new SV.GhostTrack(compressed);
  const a=ghost.atFrame(5),b=ghost.atFrame(25);
  assert.ok(a.x<b.x,'moving right during the first sixty frames');
  assert.ok(a.interpolated||b.interpolated);
});
test('ghost rejects times outside its duration and non-finite times',()=>{
  const ghost=new SV.GhostTrack(ghostFixture().timeline);
  for(const frame of [-1,181,NaN,Infinity,-Infinity])assert.equal(ghost.atFrame(frame),null);
});
test('ghost rejects unordered or duplicate sample frames',()=>{
  const {timeline}=ghostFixture(),modified=copy(timeline);
  modified.samples.splice(1,0,copy(modified.samples[0]));
  assert.throws(()=>new SV.GhostTrack(modified),/invalid or unordered/);
});
test('ghost rejects samples outside the recorded duration',()=>{
  const {timeline}=ghostFixture(),modified=copy(timeline);
  modified.samples.at(-1).frame=timeline.frames+1;
  assert.throws(()=>new SV.GhostTrack(modified),/invalid or unordered/);
});
test('ghost rejects malformed reality and coordinates',()=>{
  const {timeline}=ghostFixture();
  const invalidPhase=copy(timeline);invalidPhase.samples[0].reality=7;
  assert.throws(()=>new SV.GhostTrack(invalidPhase),/invalid or unordered/);
  const invalidX=copy(timeline);invalidX.samples[0].x=Infinity;
  assert.throws(()=>new SV.GhostTrack(invalidX),/invalid or unordered/);
});
test('ghost refuses a single-point or uncovered timeline',()=>{
  const {timeline}=ghostFixture();
  assert.throws(()=>new SV.GhostTrack({...timeline,samples:[]}),/verified, nonempty/);
  assert.throws(()=>new SV.GhostTrack({...timeline,samples:[timeline.samples[0]]}),/verified, nonempty/);
  const short=copy(timeline);short.samples.pop();
  assert.throws(()=>new SV.GhostTrack(short),/cover the entire/);
});
test('ghost pose never interpolates across a respawn segment',()=>{
  const {timeline}=ghostFixture();
  const custom={...timeline,samples:[
    {frame:0,room:0,reality:0,x:80,y:470,segment:0},
    {frame:90,room:0,reality:0,x:700,y:470,segment:0},
    {frame:91,room:0,reality:0,x:42,y:470,segment:1},
    {frame:180,room:0,reality:0,x:90,y:470,segment:1}
  ]};
  const ghost=new SV.GhostTrack(custom);
  assert.equal(ghost.atFrame(90).x,700);
  assert.equal(ghost.atFrame(90).segment,0);
  assert.equal(ghost.atFrame(91).x,42);
  assert.equal(ghost.atFrame(45).interpolated,true);
});
test('ghost returns the prior position when sampling crosses a segment break',()=>{
  const {timeline}=ghostFixture();
  const custom={...timeline,samples:[
    {frame:0,room:0,reality:0,x:80,y:470,segment:0},
    {frame:120,room:0,reality:1,x:90,y:55,segment:1},
    {frame:180,room:0,reality:1,x:100,y:60,segment:1}
  ]};
  const ghost=new SV.GhostTrack(custom);
  const mid=ghost.atFrame(60);
  assert.equal(mid.x,80);
  assert.equal(mid.segment,0);
  assert.equal(mid.interpolated,false);
});
test('ghost rendering draws a translucent shape only in matching room',()=>{
  const context=ghostCanvas();
  const pose={frame:10,room:0,reality:0,x:120,y:240,segment:0,interpolated:false};
  assert.equal(SV.renderGhost(context,pose,0,0),true);
  assert.ok(context.calls.some(c=>c[0]==='strokeRect'));
  assert.ok(context.calls.some(c=>c[0]==='fillText'&&c[1]==='GHOST'));
  assert.equal(context.calls[0][0],'save');
  assert.equal(context.calls.at(-1)[0],'restore');
  context.calls.length=0;
  assert.equal(SV.renderGhost(context,pose,1,0),false);
  assert.equal(context.calls.length,0);
});
test('ghost visual options validate opacity and size independently',()=>{
  const context=ghostCanvas(),pose={frame:1,room:0,reality:0,x:20,y:30,segment:0,interpolated:false};
  assert.throws(()=>SV.renderGhost(context,pose,0,0,{size:7}),/outside safe limits/);
  assert.throws(()=>SV.renderGhost(context,pose,0,0,{opacity:Infinity}),/outside safe limits/);
  assert.equal(SV.renderGhost(context,pose,0,0,{opacity:.2,showLabel:false}),true);
  assert.equal(context.calls.some(c=>c[0]==='fillText'),false);
});
test('ghost overlay remains dormant until verified timeline is attached',()=>{
  const game=miniGame(),context=ghostCanvas();let mode='play';
  const overlay=new SV.GhostOverlay({getGame:()=>game,getMode:()=>mode});
  assert.equal(overlay.draw(context),false);
  assert.equal(overlay.toggle(),false);
  overlay.attach(ghostFixture().timeline);
  assert.equal(overlay.active,true);
  assert.equal(overlay.draw(context),true);
  mode='pause';
  assert.equal(overlay.draw(context),false);
  mode='play';game.level=1;
  assert.equal(overlay.draw(context),false);
  game.level=0;
  assert.equal(overlay.toggle(),false);
  assert.equal(overlay.draw(context),false);
  assert.equal(overlay.toggle(),true);
  overlay.detach();
  assert.equal(overlay.active,false);
  assert.equal(overlay.draw(context),false);
});
test('ghost exposes defensive copies of recorded progress',()=>{
  const ghost=new SV.GhostTrack(ghostFixture().timeline);
  const samples=ghost.progress;
  samples[0].x=-800;
  assert.notEqual(ghost.atFrame(0).x,-800);
});

function comparisonTape(frames=220,variant=0,level=0){
  const game=miniGame(level),recorder=new SV.ReplayRecorder(game);
  for(let frame=0;frame<frames;frame++){
    const input=variant===0?{right:frame<80}:
      variant===1?{right:frame<120,jump:frame%50===0}:
      variant===2?{left:frame>30&&frame<100,shift:frame===20}:
      {right:frame%90<45,left:frame%90>=45,reality:frame===70?2:undefined};
    recorder.tick(game,input);
  }
  return recorder.finish(10);
}
const compareTapes=(a,b,options={})=>SV.compareVerifiedReplays(
  JSON.stringify(a),JSON.stringify(b),10,room=>miniGame(room),options);
test('replay comparison verifies two identical traces and reports zero differences',()=>{
  const tape=comparisonTape();
  const report=compareTapes(tape,tape);
  assert.equal(report.format,'shiftverse-replay-comparison');
  assert.equal(report.schema,1);
  assert.equal(report.frames.change,0);
  assert.equal(report.inputs.identical,true);
  assert.equal(report.paths.meanDistance,0);
  assert.equal(report.paths.maximumDistance,0);
  assert.equal(report.paths.sameRealityFrames,96);
  assert.equal(report.firstFingerprint,report.secondFingerprint);
  assert.equal(report.firstResult.verified,true);
  assert.equal(report.secondResult.verified,true);
});
test('replay comparison exposes frame differences and correct signs',()=>{
  const shorter=comparisonTape(180),longer=comparisonTape(360);
  const report=compareTapes(shorter,longer);
  assert.equal(report.frames.change,180);
  assert.equal(report.frames.changePercent,100);
  assert.equal(report.frames.unit,'frames');
  assert.equal(report.inputs.reason,'duration');
  assert.equal(report.inputs.firstDifferentFrame,181);
});
test('comparison movement metrics count directional inputs, not displacement',()=>{
  const a=comparisonTape(220,0),b=comparisonTape(220,1),report=compareTapes(a,b);
  assert.equal(report.movement.change,40);
  assert.equal(report.jumps.change,0); // Mock game emits no jump event; this is not a count of pressed buttons.
  assert.ok(report.paths.meanDistance>0);
  assert.equal(report.frames.change,0);
  assert.equal(report.inputs.reason,'input');
  assert.ok(report.inputs.firstDifferentFrame>0);
});
test('comparison detects different phase usage without relying on colors',()=>{
  const a=comparisonTape(220,0),b=comparisonTape(220,2),report=compareTapes(a,b);
  assert.notEqual(report.phaseFrames[0].change,0);
  assert.ok(report.paths.differentRealityFrames>0);
  assert.ok(report.notes.some(note=>note.includes('different realities')));
});
test('comparison never treats different starting rooms as comparable',()=>{
  const a=comparisonTape(120,0,0),b=comparisonTape(120,0,1);
  assert.throws(()=>compareTapes(a,b),/same starting room/);
});
test('comparison refuses tampered input bytes before simulation',()=>{
  const a=comparisonTape(120),b=copy(a);
  b.runs[0][0]^=4;
  assert.throws(()=>compareTapes(a,b),/input checksum/);
});
test('comparison refuses impossible fake final checksum',()=>{
  const a=comparisonTape(120),b=copy(a);
  b.finalHash='12345678';
  assert.throws(()=>compareTapes(a,b),/diverged|mismatch|checksum|hash/i);
});
test('comparison can sample 8 or 2048 route positions without gaps',()=>{
  const a=comparisonTape(130),b=comparisonTape(200,1);
  assert.equal(compareTapes(a,b,{samples:8}).paths.samples,8);
  assert.equal(compareTapes(a,b,{samples:2048}).paths.samples,2048);
  assert.throws(()=>compareTapes(a,b,{samples:7}),/sample count/);
  assert.throws(()=>compareTapes(a,b,{samples:2049}),/sample count/);
});
test('comparison rejects forged timeline phase counts',()=>{
  const tape=comparisonTape(140),timeline=SV.makeReplayTimeline(JSON.stringify(tape),10,()=>miniGame());
  const bad=copy(timeline);bad.phaseFrames=[0,0,0];
  assert.throws(()=>SV.compareReplayTimelines(timeline,bad),/invalid timeline/);
});
test('comparison rejects unsorted timeline coordinates and malformed frames',()=>{
  const tape=comparisonTape(140),timeline=SV.makeReplayTimeline(JSON.stringify(tape),10,()=>miniGame());
  const bad=copy(timeline);bad.samples[1].frame=0;
  assert.throws(()=>SV.compareReplayTimelines(timeline,bad),/invalid route sample/);
  const notCovered=copy(timeline);notCovered.samples.pop();
  assert.throws(()=>SV.compareReplayTimelines(timeline,notCovered),/route endpoints/);
});
test('comparison formats independent event and path metrics for player reports',()=>{
  const report=compareTapes(comparisonTape(170),comparisonTape(170,2));
  const text=SV.formatReplayComparison(report);
  assert.match(text,/Verified room 1 replay comparison/);
  assert.match(text,/Input sequences: first differ at frame/);
  assert.match(text,/Route displacement/);
  assert.match(text,/Prime \/ Inverse \/ Chrono/);
});
test('comparison is stable across repeated independent simulations',()=>{
  const a=comparisonTape(300,1),b=comparisonTape(300,2);
  const first=compareTapes(a,b),second=compareTapes(a,b);
  assert.deepEqual(copy(first),copy(second));
});
test('comparison does not mutate input tapes',()=>{
  const a=comparisonTape(200,1),b=comparisonTape(200,2);
  const snapshot=JSON.stringify({a,b});
  compareTapes(a,b);
  assert.equal(JSON.stringify({a,b}),snapshot);
});
test('cooperative comparison of two replays yields progress for both',async()=>{
  const a=comparisonTape(540,0),b=comparisonTape(540,1),progress=[];
  const report=await SV.compareVerifiedReplaysCooperatively(JSON.stringify(a),JSON.stringify(b),10,
    room=>miniGame(room),{onProgress:(kind,frame,total)=>progress.push([kind,frame,total]),yieldControl:async()=>{}});
  assert.equal(report.frames.change,0);
  assert.ok(progress.some(point=>point[0]==='first'&&point[1]===540));
  assert.ok(progress.some(point=>point[0]==='second'&&point[1]===540));
});
test('cooperative comparison honors early cancellation',async()=>{
  const a=comparisonTape(270),b=comparisonTape(270,1);
  await assert.rejects(()=>SV.compareVerifiedReplaysCooperatively(JSON.stringify(a),JSON.stringify(b),10,
    room=>miniGame(room),{shouldCancel:()=>true,yieldControl:async()=>{}}),/cancelled/);
});
test('cooperative and synchronous comparisons agree on their metrics',async()=>{
  const a=comparisonTape(310,0),b=comparisonTape(310,1);
  const synchronous=compareTapes(a,b);
  const asynchronous=await SV.compareVerifiedReplaysCooperatively(JSON.stringify(a),JSON.stringify(b),10,
    room=>miniGame(room),{yieldControl:async()=>{}});
  assert.deepEqual(copy(asynchronous),copy(synchronous));
});
test('replay comparison tolerates unchanged zero event counts',()=>{
  const tape=comparisonTape(100),report=compareTapes(tape,tape);
  assert.equal(report.deaths.changePercent,null);
  assert.equal(report.shifts.changePercent,null);
  assert.equal(report.fragments.changePercent,null);
});
test('comparison acknowledges simultaneous contradictory directions',()=>{
  const game=miniGame(),r=new SV.ReplayRecorder(game);
  for(let frame=0;frame<160;frame++)r.tick(game,{left:true,right:true});
  const both=r.finish(10),normal=comparisonTape(160);
  const report=compareTapes(both,normal);
  assert.ok(report.notes.some(note=>note.includes('simultaneous left and right')));
});

const analyzeCampaignTest=()=>{
  const {tape}=makeTestCampaign();
  return SV.analyzeCampaignReplay(JSON.stringify(tape),3,()=>miniCampaignGame(3));
};
test('campaign analysis verifies a complete ordered sequence and every room',()=>{
  const result=analyzeCampaignTest();
  assert.equal(result.format,'shiftverse-campaign-analysis');
  assert.equal(result.schema,1);
  assert.equal(result.mode,'complete');
  assert.equal(result.frames,36);
  assert.equal(result.rooms.length,3);
  assert.equal(result.completedRooms,3);
  assert.equal(result.verification.victory,true);
  assert.equal(result.verification.verified,true);
});
test('campaign analysis reports exact per-room durations and ordering',()=>{
  const result=analyzeCampaignTest();
  for(let i=0;i<3;i++){
    const room=result.rooms[i];
    assert.equal(room.room,i);
    assert.equal(room.frames,12);
    assert.equal(room.seconds,.1);
    assert.equal(room.resultSeconds,.1);
    assert.equal(room.completed,true);
    assert.equal(room.phaseFrames.reduce((a,b)=>a+b,0),12);
  }
});
test('campaign analysis retains input metrics for each room separately',()=>{
  const result=analyzeCampaignTest();
  assert.equal(result.rooms[0].inputs.frames,12);
  assert.equal(result.rooms[1].inputs.frames,12);
  assert.equal(result.rooms[2].inputs.frames,12);
  assert.equal(result.rooms.reduce((n,r)=>n+r.inputs.frames,0),36);
});
test('campaign analysis partial recording does not claim a full win',()=>{
  const game=miniCampaignGame(3),recorder=new SV.CampaignRecorder(3);
  recorder.begin(game);
  for(let i=0;i<18;i++)recorder.step(game,{right:true});
  const tape=recorder.stop(),result=SV.analyzeCampaignReplay(JSON.stringify(tape),3,()=>miniCampaignGame(3));
  assert.equal(result.mode,'partial');
  assert.equal(result.completedRooms,1);
  assert.equal(result.roomsRecorded,2);
  assert.equal(result.rooms[0].completed,true);
  assert.equal(result.rooms[1].completed,false);
  assert.equal(result.rooms[1].resultSeconds,null);
  assert.ok(result.suggestions.some(x=>x.includes('partial recording')));
});
test('campaign analysis captures room-local phase use on partial recording',()=>{
  const game=miniCampaignGame(3),r=new SV.CampaignRecorder(3);r.begin(game);
  for(let frame=0;frame<6;frame++)r.step(game,{reality:frame===1?2:undefined});
  const tape=r.stop(),summary=SV.analyzeCampaignReplay(JSON.stringify(tape),3,()=>miniCampaignGame(3));
  assert.ok(summary.rooms[0].phaseFrames[2]>0);
  assert.equal(summary.rooms[0].shifts,1);
  assert.equal(summary.shifts,1);
});
test('campaign analysis suggests the room consuming the most time',()=>{
  const result=analyzeCampaignTest();
  assert.ok(result.suggestions.some(note=>note.includes('Room 1 consumed')));
});
test('campaign analysis exposes a readable player report',()=>{
  const report=SV.describeCampaignAnalysis(analyzeCampaignTest());
  assert.match(report,/Complete verified campaign/);
  assert.match(report,/Room 01:/);
  assert.match(report,/Room 03:/);
  assert.match(report,/Prime\/Inverse\/Chrono/);
});
test('campaign analysis produces deterministic results across repeated runs',()=>{
  const first=analyzeCampaignTest(),second=analyzeCampaignTest();
  assert.deepEqual(copy(first),copy(second));
});
test('campaign analysis cannot finish before all frames are processed',()=>{
  const {tape}=makeTestCampaign(),builder=new SV.CampaignAnalyzer(JSON.stringify(tape),3,()=>miniCampaignGame(3));
  assert.throws(()=>builder.finish(),/unfinished/);
  assert.equal(builder.advance(1),1);
  assert.throws(()=>builder.finish(),/unfinished/);
  assert.equal(builder.advance(100),35);
  assert.equal(builder.complete,true);
  assert.equal(builder.finish().frames,36);
});
test('campaign analysis rejects invalid input batch requests',()=>{
  const {tape}=makeTestCampaign(),builder=new SV.CampaignAnalyzer(JSON.stringify(tape),3,()=>miniCampaignGame(3));
  for(const count of [-1,1.5,24001,Infinity,NaN]){
    assert.throws(()=>builder.advance(count),/Invalid campaign analysis frame batch/);
  }
});
test('campaign analysis rejects a non-fresh room-one game instance',()=>{
  const {tape}=makeTestCampaign();
  assert.throws(()=>new SV.CampaignAnalyzer(JSON.stringify(tape),3,()=>miniGame(1)),/fresh room-one/);
});
test('campaign analysis detects tampered segment checksums before execution',()=>{
  const {tape}=makeTestCampaign(),forged=copy(tape);
  forged.segments[2].finalHash='11111111';forged.finalHash='11111111';
  assert.throws(()=>SV.analyzeCampaignReplay(JSON.stringify(forged),3,()=>miniCampaignGame(3)),/diverged|checksum|mismatch/i);
});
test('campaign analysis fails if the game does not advance at recorded boundary',()=>{
  const {tape}=makeTestCampaign();
  assert.throws(()=>SV.analyzeCampaignReplay(JSON.stringify(tape),3,()=>miniGame(0)),/diverged|room|hash/i);
});
test('cooperative campaign analysis reports progress and agrees with sync',async()=>{
  const {tape}=makeTestCampaign(),steps=[];
  const result=await SV.analyzeCampaignReplayCooperatively(JSON.stringify(tape),3,()=>miniCampaignGame(3),{
    onProgress:(frame,total)=>steps.push([frame,total]),yieldControl:async()=>{}
  });
  assert.deepEqual(copy(result),copy(SV.analyzeCampaignReplay(JSON.stringify(tape),3,()=>miniCampaignGame(3))));
  assert.equal(steps.at(-1)[0],36);
});
test('cooperative campaign analysis can cancel without committing results',async()=>{
  const {tape}=makeTestCampaign();
  await assert.rejects(()=>SV.analyzeCampaignReplayCooperatively(JSON.stringify(tape),3,()=>miniCampaignGame(3),{
    shouldCancel:()=>true,yieldControl:async()=>{}
  }),/cancelled/);
});

function playbackFixture(frames=240){
  const game=miniGame(),r=new SV.ReplayRecorder(game);
  for(let i=0;i<frames;i++)r.tick(game,{right:i<120,shift:i===40});
  const tape=r.finish(10);
  return {tape,session:new SV.PlaybackSession(tape,room=>miniGame(room))};
}
test('playback starts on an independent fresh simulation frame',()=>{
  const {tape,session}=playbackFixture();
  const state=session.snapshot();
  assert.equal(state.frame,0);
  assert.equal(state.total,240);
  assert.equal(state.percent,0);
  assert.equal(state.room,tape.startLevel);
  assert.equal(state.complete,false);
});
test('playback stepping advances a valid deterministic trace',()=>{
  const {tape,session}=playbackFixture();
  assert.equal(session.stepFrames(1),1);
  assert.equal(session.position,1);
  assert.equal(session.stepFrames(50),50);
  assert.equal(session.position,51);
  assert.equal(session.snapshot().checksum.length,8);
  assert.equal(session.stepFrames(300),189);
  assert.equal(session.snapshot().complete,true);
  assert.equal(session.snapshot().checksum,tape.finalHash);
});
test('playback stepping never changes an original recording',()=>{
  const {tape,session}=playbackFixture(),original=JSON.stringify(tape);
  session.stepFrames(120);session.reset();session.stepFrames(60);
  assert.equal(JSON.stringify(tape),original);
});
test('playback playback clock respects speed and fixed-step accumulation',()=>{
  const {session}=playbackFixture();session.play();
  assert.equal(session.update(.01),1);
  assert.ok(session.snapshot().playing);
  session.setSpeed(2);
  assert.equal(session.update(.05),12);
  assert.equal(session.position,13);
  session.pause();
  assert.equal(session.update(1),0);
  assert.equal(session.snapshot().playing,false);
});
test('playback refuses unsupported variable speeds',()=>{
  const {session}=playbackFixture();
  for(const speed of [0,-1,.3,3,6,NaN,Infinity]){
    assert.throws(()=>session.setSpeed(speed),/Unsupported playback speed/);
  }
  for(const speed of [.25,.5,1,2,4]){
    session.setSpeed(speed);assert.equal(session.speed,speed);
  }
});
test('playback validates nonfinite and negative clock deltas',()=>{
  const {session}=playbackFixture();session.play();
  for(const dt of [-.01,Infinity,NaN,-Infinity])assert.throws(()=>session.update(dt),/finite and non-negative/);
  assert.equal(session.position,0);
});
test('playback throttles very long foreground frame gaps',()=>{
  const {session}=playbackFixture(2000);session.setSpeed(4);session.play();
  assert.equal(session.update(100),48);
  assert.equal(session.position,48);
});
test('playback seek within room moves both forwards and backwards',()=>{
  const {session}=playbackFixture();
  session.seek(100);assert.equal(session.position,100);
  const expected=session.snapshot().checksum;
  session.seek(20);assert.equal(session.position,20);
  session.seek(100);assert.equal(session.snapshot().checksum,expected);
});
test('playback seek validates requested frame boundaries',()=>{
  const {session}=playbackFixture();
  for(const frame of [-1,241,1.5,NaN,Infinity]){
    assert.throws(()=>session.seek(frame),/out of bounds/);
  }
});
test('playback reset returns to original checksum and room',()=>{
  const {session,tape}=playbackFixture();session.seek(170);session.play();session.reset();
  assert.equal(session.position,0);
  assert.equal(session.snapshot().checksum,tape.initialHash);
  assert.equal(session.playing,false);
});
test('playback sees identical terminal hash after rewinding and replaying',()=>{
  const {session,tape}=playbackFixture();
  session.stepFrames(240);const final=session.snapshot().checksum;
  session.seek(0);session.stepFrames(240);
  assert.equal(session.snapshot().checksum,final);
  assert.equal(final,tape.finalHash);
});
test('playback never plays past a finished recording',()=>{
  const {session}=playbackFixture();session.stepFrames(240);
  assert.equal(session.snapshot().complete,true);
  session.play();assert.equal(session.playing,false);
  assert.equal(session.update(.05),0);
});
test('playback state changes on a fresh object, not the live campaign object',()=>{
  const live=miniGame(),hash=SV.replayHash(live),{tape}=playbackFixture();
  const session=new SV.PlaybackSession(tape,()=>miniGame());
  session.stepFrames(120);
  assert.equal(SV.replayHash(live),hash);
});
test('playback refuses a game factory with incompatible opening state',()=>{
  const {tape}=playbackFixture();
  assert.throws(()=>new SV.PlaybackSession(tape,room=>{const g=miniGame(room);g.p.x=700;return g;}),/Replay diverged/);
});
test('cooperative playback seek is atomic on cancellation',async()=>{
  const {session}=playbackFixture(1200);session.seek(60);
  const checksum=session.snapshot().checksum;
  let calls=0;
  await assert.rejects(()=>session.seekCooperatively(1100,()=>{},()=>++calls>1,async()=>{}),/cancelled/);
  assert.equal(session.position,60);
  assert.equal(session.snapshot().checksum,checksum);
});
test('cooperative playback seek reaches distant frame with progress',async()=>{
  const {session}=playbackFixture(1750);const progress=[];
  await session.seekCooperatively(1500,(position,total)=>progress.push([position,total]),()=>false,async()=>{});
  assert.equal(session.position,1500);
  assert.equal(progress.at(-1)[0],1500);
  assert.equal(progress.at(-1)[1],1500);
});
test('cooperative playback seek backwards reconstructs initial frame',async()=>{
  const {session,tape}=playbackFixture(1750);
  await session.seekCooperatively(1400,()=>{},()=>false,async()=>{});
  await session.seekCooperatively(0,()=>{},()=>false,async()=>{});
  assert.equal(session.position,0);
  assert.equal(session.snapshot().checksum,tape.initialHash);
});
test('cooperative playback seek rejects out-of-range and nonfinite targets',async()=>{
  const {session}=playbackFixture(500);
  for(const target of [-1,501,Infinity,NaN,1.1]){
    await assert.rejects(()=>session.seekCooperatively(target,()=>{},()=>false,async()=>{}),/out of bounds/);
  }
});
test('playback painting refuses a roomless game',()=>{
  const {session}=playbackFixture();
  const canvas=ghostCanvas();
  assert.throws(()=>SV.paintPlaybackScene(canvas,session.game),/requires room geometry/);
});
test('playback painting restores graphics state even when rendering fails',()=>{
  const {session}=playbackFixture();session.game.room=fixture();
  const canvas=ghostCanvas();
  canvas.fillRect=()=>{throw new Error('canvas context broken');};
  assert.throws(()=>SV.paintPlaybackScene(canvas,session.game),/context broken/);
  assert.equal(canvas.calls.at(-1)[0],'restore');
});
test('playback UI scene exposes gate and stage geometry without game mutations',()=>{
  const {session}=playbackFixture();session.game.room=fixture();
  const before=SV.replayHash(session.game);
  const calls=[];const canvas={...ghostCanvas(),beginPath(){calls.push('beginPath');},
    arc(){calls.push('arc');},fill(){calls.push('fill');},stroke(){calls.push('stroke');}};
  SV.paintPlaybackScene(canvas,session.game);
  assert.ok(canvas.calls.some(call=>call[0]==='fillRect'));
  assert.ok(canvas.calls.some(call=>call[0]==='fillText'));
  assert.equal(SV.replayHash(session.game),before);
});

function saveFixture(){return {
  unlocked:3,muted:false,reduced:false,music:true,contrast:false,
  records:{0:{seconds:21,deaths:1,shifts:4},1:{seconds:35,deaths:0,shifts:7},
    3:{seconds:68,deaths:2,shifts:11}},
  campaign:undefined
};}
test('save comparison reports an identical backup without false warnings',()=>{
  const before=saveFixture(),after=copy(before),delta=SV.compareSaves(before,after,10);
  assert.equal(delta.unlockDifference,0);
  assert.equal(delta.losesProgress,false);
  assert.equal(delta.gainsProgress,false);
  assert.equal(delta.unchangedRecords,10);
  assert.equal(delta.records.length,0);
});
test('save comparison interprets unlocked index as number of playable rooms',()=>{
  const before=saveFixture(),after=copy(before);after.unlocked=5;
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.currentUnlockedRooms,4);
  assert.equal(delta.incomingUnlockedRooms,6);
  assert.equal(delta.unlockDifference,2);
  assert.equal(delta.gainsProgress,true);
});
test('save comparison warns about room unlock regressions',()=>{
  const before=saveFixture(),after=copy(before);after.unlocked=0;
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.unlockDifference,-3);
  assert.equal(delta.losesProgress,true);
  assert.match(SV.formatSaveImportConfirmation(before,after,10),/WARNING/);
});
test('save comparison sees additional personal bests as a gain',()=>{
  const before=saveFixture(),after=copy(before);after.records[4]={seconds:20,deaths:0,shifts:2};
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.gainedRecords,1);
  assert.equal(delta.records[0].room,4);
  assert.equal(delta.records[0].kind,'added');
  assert.equal(delta.gainsProgress,true);
});
test('save comparison sees missing personal bests as a loss',()=>{
  const before=saveFixture(),after=copy(before);delete after.records[0];
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.lostRecords,1);
  assert.equal(delta.records[0].kind,'removed');
  assert.equal(delta.losesProgress,true);
});
test('save comparison prioritizes lower fault counts over faster times',()=>{
  const before=saveFixture(),after=copy(before);
  after.records[0]={seconds:120,deaths:0,shifts:22};
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.improvedRecords,1);
  assert.equal(delta.worsenedRecords,0);
});
test('save comparison marks faster runs with more deaths as worse',()=>{
  const before=saveFixture(),after=copy(before);
  after.records[1]={seconds:1,deaths:1,shifts:1};
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.worsenedRecords,1);
  assert.equal(delta.losesProgress,true);
});
test('save comparison ignores shift count as a personal best tiebreaker',()=>{
  const before=saveFixture(),after=copy(before);
  after.records[1].shifts=2;
  const delta=SV.compareSaves(before,after,10);
  assert.equal(delta.unchangedRecords,10);
  assert.equal(delta.improvedRecords,0);
});
test('save comparison compares full campaign records separately',()=>{
  const before=saveFixture(),after=copy(before);
  after.campaign={seconds:120,deaths:1,shifts:20,rooms:10};
  assert.equal(SV.compareSaves(before,after,10).campaign,'added');
  before.campaign={seconds:180,deaths:0,shifts:30,rooms:10};
  assert.equal(SV.compareSaves(before,after,10).campaign,'worsened');
  assert.equal(SV.compareSaves(after,before,10).campaign,'improved');
  delete after.campaign;
  assert.equal(SV.compareSaves(before,after,10).campaign,'removed');
});
test('save comparison enumerates changed settings without changing a save',()=>{
  const before=saveFixture(),after=copy(before);
  after.muted=true;after.music=false;after.contrast=true;
  const delta=SV.compareSaves(before,after,10);
  assert.deepEqual(copy(delta.toggledPreferences),['muted','music','contrast']);
  assert.equal(delta.losesProgress,false);
  assert.equal(delta.gainsProgress,false);
});
test('save comparison produces a readable decision prompt with rollback risk',()=>{
  const before=saveFixture(),after=copy(before);after.unlocked=1;delete after.records[1];
  const prompt=SV.formatSaveImportConfirmation(before,after,10);
  assert.match(prompt,/Rooms unlocked: 4 → 2/);
  assert.match(prompt,/1 lost/);
  assert.match(prompt,/WARNING: This import would lose/);
  assert.match(prompt,/Export your current progress first/);
});
test('save comparison labels unchanged backups to prevent unnecessary importing',()=>{
  const before=saveFixture(),after=copy(before);
  assert.match(SV.formatSaveImportConfirmation(before,after,10),/same progression and preferences/);
});
test('save comparison does not mutate either progress object',()=>{
  const before=saveFixture(),after=copy(before);after.unlocked=5;
  const data=JSON.stringify([before,after]);
  SV.compareSaves(before,after,10);
  assert.equal(JSON.stringify([before,after]),data);
});
test('save comparison copies changed record objects defensively',()=>{
  const before=saveFixture(),after=copy(before);after.records[0].seconds=12;
  const delta=SV.compareSaves(before,after,10);
  delta.records[0].incoming.seconds=-999;
  assert.equal(after.records[0].seconds,12);
});
test('save comparison refuses malformed record times and counters',()=>{
  const before=saveFixture(),after=copy(before);
  after.records[0].seconds=-1;
  assert.throws(()=>SV.compareSaves(before,after,10),/malformed/);
  after.records[0].seconds=10;after.records[0].deaths=1.5;
  assert.throws(()=>SV.compareSaves(before,after,10),/malformed/);
});
test('save comparison refuses invented room keys and unlocked indices',()=>{
  const before=saveFixture(),after=copy(before);
  after.records[99]={seconds:5,deaths:0,shifts:0};
  assert.throws(()=>SV.compareSaves(before,after,10),/malformed/);
  delete after.records[99];after.unlocked=10;
  assert.throws(()=>SV.compareSaves(before,after,10),/malformed/);
});
test('save comparison refuses malformed preferences and campaign room counts',()=>{
  const before=saveFixture(),after=copy(before);
  after.music='maybe';assert.throws(()=>SV.compareSaves(before,after,10),/malformed/);
  after.music=true;after.campaign={seconds:100,deaths:0,shifts:0,rooms:8};
  assert.throws(()=>SV.compareSaves(before,after,10),/malformed/);
});
test('save comparison rejects invalid room count and null progress',()=>{
  const before=saveFixture();
  for(const count of [0,-1,101,1.5])assert.throws(()=>SV.compareSaves(before,before,count),/malformed/);
  assert.throws(()=>SV.compareSaves(before,null,10),/malformed/);
});

const makeHeatmapTest=(frames=240,variant=0)=>SV.buildReplayHeatmap(
  JSON.stringify(comparisonTape(frames,variant)),10,level=>miniGame(level));
test('replay occupancy heatmap verifies all simulation frames',()=>{
  const report=makeHeatmapTest();
  assert.equal(report.format,'shiftverse-replay-heatmap');
  assert.equal(report.schema,1);
  assert.equal(report.frames,240);
  assert.equal(report.phaseFrames.reduce((a,b)=>a+b,0),240);
  assert.equal(report.ignoredTransitionFrames,0);
  assert.equal(report.cellSize,24);
  assert.equal(report.gridColumns,40);
  assert.equal(report.gridRows,23);
  assert.ok(report.occupiedCells>0);
  assert.equal(report.cells.length,report.occupiedCells);
});
test('heatmap density sums exactly to observed frames',()=>{
  const report=makeHeatmapTest(300,1);
  const total=report.cells.reduce((n,c)=>n+c.frames,0);
  assert.equal(total,300);
  assert.ok(report.peakFrames>0);
});
test('heatmap phase counts reveal actual shifts rather than requested controls',()=>{
  const report=makeHeatmapTest(240,2);
  assert.ok(report.phaseFrames[1]>0);
  assert.ok(report.phaseFrames[0]>0);
  assert.equal(report.phaseFrames[2],0);
});
test('heatmap rejects invalid cell size and event buffer limits',()=>{
  const tape=comparisonTape(120),game=miniGame();
  for(const cellSize of [0,11,97,25,Infinity,1.5]){
    assert.throws(()=>new SV.HeatmapBuilder(tape,game,{cellSize}),/Invalid heatmap/);
  }
  for(const maxEvents of [-1,12001,1.2,NaN]){
    assert.throws(()=>new SV.HeatmapBuilder(tape,game,{maxEvents}),/Invalid heatmap/);
  }
});
test('heatmap permits a zero event budget without corrupting occupancy',()=>{
  const tape=comparisonTape(250),report=SV.buildReplayHeatmap(JSON.stringify(tape),10,room=>miniGame(room),{maxEvents:0});
  assert.equal(report.events.length,0);
  assert.equal(report.cells.reduce((a,b)=>a+b.frames,0),250);
});
test('heatmap never reports negative or out-of-range visited cells',()=>{
  const report=makeHeatmapTest(750,3);
  for(const cell of report.cells){
    assert.ok(cell.column>=0&&cell.column<report.gridColumns);
    assert.ok(cell.row>=0&&cell.row<report.gridRows);
    assert.ok([0,1,2].includes(cell.reality));
    assert.ok(cell.frames>0&&cell.frames<=report.frames);
    assert.ok(cell.share>=0&&cell.share<=100);
  }
});
test('heatmap can analyze a smaller 12 pixel grid without memory runaway',()=>{
  const tape=comparisonTape(120),report=SV.buildReplayHeatmap(JSON.stringify(tape),10,()=>miniGame(),{cellSize:12});
  assert.equal(report.gridColumns,80);
  assert.equal(report.gridRows,45);
  assert.equal(report.cells.reduce((a,b)=>a+b.frames,0),120);
});
test('heatmap can analyze a coarse 96 pixel grid',()=>{
  const tape=comparisonTape(120),report=SV.buildReplayHeatmap(JSON.stringify(tape),10,()=>miniGame(),{cellSize:96});
  assert.equal(report.gridColumns,10);
  assert.equal(report.gridRows,6);
});
test('heatmap builder refuses to finalize partial work',()=>{
  const tape=comparisonTape(180),builder=new SV.HeatmapBuilder(tape,miniGame());
  assert.throws(()=>builder.finish(),/before replay verification/);
  assert.equal(builder.advance(90),90);
  assert.throws(()=>builder.finish(),/before replay verification/);
  assert.equal(builder.advance(90),90);
  assert.equal(builder.complete,true);
  assert.equal(builder.finish().frames,180);
});
test('heatmap builder validates requested frame batches',()=>{
  const tape=comparisonTape(120),builder=new SV.HeatmapBuilder(tape,miniGame());
  for(const amount of [-1,24001,NaN,Infinity,1.5]){
    assert.throws(()=>builder.advance(amount),/Invalid heatmap analysis batch/);
  }
});
test('heatmap refuses tampered replay input checksums',()=>{
  const tape=copy(comparisonTape(120));tape.inputHash='deadbeef';
  assert.throws(()=>SV.buildReplayHeatmap(JSON.stringify(tape),10,()=>miniGame()),/input checksum/);
});
test('heatmap output is deterministic across independent simulations',()=>{
  const a=makeHeatmapTest(240,1),b=makeHeatmapTest(240,1);
  assert.deepEqual(copy(a),copy(b));
});
test('heatmap offers a textual explanation without claiming path safety',()=>{
  const text=SV.describeReplayHeatmap(makeHeatmapTest());
  assert.match(text,/Replay occupancy map/);
  assert.match(text,/Hotspot 1/);
  assert.match(text,/not a route recommendation or safe path/);
});
test('heatmap drawing draws selected reality without changing recorded data',()=>{
  const heatmap=makeHeatmapTest(200,2),before=JSON.stringify(heatmap);
  const context=ghostCanvas();context.canvas={width:480,height:270};
  context.beginPath=()=>{};context.arc=()=>{};context.stroke=()=>{};
  SV.drawReplayHeatmap(context,heatmap,1);
  assert.ok(context.calls.some(call=>call[0]==='fillRect'));
  assert.ok(context.calls.some(call=>call[0]==='fillText'));
  assert.equal(JSON.stringify(heatmap),before);
  assert.equal(context.calls[0][0],'save');
  assert.equal(context.calls.at(-1)[0],'restore');
});
test('heatmap rendering rejects invented reality and invalid summary',()=>{
  const heatmap=makeHeatmapTest(),context=ghostCanvas();context.canvas={width:600,height:340};
  assert.throws(()=>SV.drawReplayHeatmap(context,heatmap,7),/Invalid selected/);
  assert.throws(()=>SV.drawReplayHeatmap(context,{...heatmap,occupiedCells:3},0),/malformed/);
});
test('cooperative heatmap reports bounded progress and equals synchronous result',async()=>{
  const tape=comparisonTape(720,1),raw=JSON.stringify(tape),frames=[];
  const result=await SV.buildReplayHeatmapCooperatively(raw,10,room=>miniGame(room),{},
    (position,total)=>frames.push([position,total]),()=>false,async()=>{});
  assert.deepEqual(copy(result),copy(SV.buildReplayHeatmap(raw,10,room=>miniGame(room))));
  assert.equal(frames.at(-1)[0],720);
  assert.ok(frames.length>1);
});
test('cooperative heatmap supports cancellation without a partial report',async()=>{
  const tape=comparisonTape(720,1);
  await assert.rejects(()=>SV.buildReplayHeatmapCooperatively(JSON.stringify(tape),10,
    room=>miniGame(room),{},()=>{},()=>true,async()=>{}),/cancelled/);
});
test('heatmap records death at last position before a simulated respawn',()=>{
  const gameFactory=()=>{
    const g=miniGame(),original=g.step;
    g.event='';
    g.step=function(input={},dt=SV.STEP){
      const before=this.roomElapsed;
      original.call(this,input,dt);
      this.event='';
      if(before<5*SV.STEP&&this.roomElapsed>=5*SV.STEP){
        this.deaths++;this.p.x=40;this.event='death';
      }
    };
    return g;
  };
  const game=gameFactory(),r=new SV.ReplayRecorder(game);
  for(let i=0;i<15;i++)r.tick(game,{right:true});
  const tape=r.finish(10),map=SV.buildReplayHeatmap(JSON.stringify(tape),10,gameFactory);
  const deaths=map.events.filter(e=>e.kind==='death');
  assert.equal(deaths.length,1);
  assert.ok(deaths[0].x>53,'death marker is drawn at the pre-respawn position');
});
test('heatmap excludes post-transition coordinates from previous room summary',()=>{
  const g=miniCampaignGame(2),r=new SV.ReplayRecorder(g);
  for(let i=0;i<12;i++)r.tick(g,{right:true});
  const tape=r.finish(2),map=SV.buildReplayHeatmap(JSON.stringify(tape),2,()=>miniCampaignGame(2));
  assert.equal(map.ignoredTransitionFrames,1);
  assert.equal(map.phaseFrames.reduce((a,b)=>a+b,0),11);
});

function coachFixture(){
  const g=miniGame();g.room=fixture();g.complete=false;g.event='';
  return g;
}
test('optional coach teaches core mechanics without requiring optional relay technology',()=>{
  const tasks=SV.coachTasksForRoom(fixture());
  assert.deepEqual(Array.from(tasks,x=>x.id),['move','jump','shift','chrono','fragment','exit']);
  assert.ok(tasks.every(task=>task.complete===false));
});
test('optional coach includes relay and echo training when room needs them',()=>{
  const room=sceneGame().room,tasks=SV.coachTasksForRoom(room);
  assert.deepEqual(Array.from(tasks,x=>x.id),['move','jump','shift','chrono','fragment','relay','echo','exit']);
});
test('coach begins with a readable task but does not write to game',()=>{
  const g=coachFixture(),hash=SV.replayHash(g),coach=new SV.CoachSession();
  const state=coach.observe(g);
  assert.equal(state.room,0);
  assert.equal(state.total,6);
  assert.equal(state.complete,0);
  assert.equal(state.percent,0);
  assert.equal(state.currentTask.id,'move');
  assert.equal(SV.replayHash(g),hash);
});
test('coach accumulates movement distance across fixed steps',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  for(let i=0;i<40;i++){g.step({right:true});coach.observe(g);}
  assert.equal(coach.snapshot().tasks[0].complete,true);
  assert.equal(coach.snapshot().currentTask.id,'jump');
});
test('coach cannot accidentally finish travel from a large teleport',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.p.x=880;coach.observe(g);
  assert.equal(coach.snapshot().tasks[0].complete,false);
  g.p.x=40;coach.observe(g);
  assert.equal(coach.snapshot().tasks[0].complete,false);
});
test('coach sees a jump event without controlling movement',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.event='jump';coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='jump').complete,true);
});
test('coach recognizes gravity-adjusted jump velocity',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.reality=1;g.vy=280;coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='jump').complete,true);
});
test('coach tracks reality switching using room-specific counters',()=>{
  const g=coachFixture();g.roomShifts=4;
  const coach=new SV.CoachSession();coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='shift').complete,false);
  g.reality=1;g.roomShifts=5;coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='shift').complete,true);
});
test('coach recognizes Chrono reality independently of switch progress',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.reality=2;coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='chrono').complete,true);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='shift').complete,false);
});
test('coach recognizes collected fragment without removing it',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.collected.add(0);coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='fragment').complete,true);
  assert.equal(g.collected.has(0),true);
});
test('coach recognizes synchronized relay and anchored echo independently',()=>{
  const g=coachFixture();g.room=sceneGame().room;
  const coach=new SV.CoachSession();coach.observe(g);
  g.relays.add('a');coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='relay').complete,true);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='echo').complete,false);
  g.echo={reality:0,body:{...g.p}};coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='echo').complete,true);
});
test('coach marks a complete room exit objective ready without unlocking it',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.complete=true;coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='exit').complete,true);
  assert.equal(coach.snapshot().status,'room-ready');
});
test('coach treats final campaign win as a finished training state',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.status='won';coach.observe(g);
  assert.equal(coach.snapshot().status,'finished');
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='exit').complete,true);
});
test('coach starts fresh on next room and records visited rooms',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.level=1;g.roomElapsed=0;g.p.x=40;
  const state=coach.observe(g);
  assert.equal(state.room,1);
  assert.equal(state.complete,0);
  assert.deepEqual(copy(coach.visitedRooms),[0]);
});
test('coach restarts checklist when room clock is reset backwards',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  for(let i=0;i<45;i++){g.step({right:true});coach.observe(g);}
  assert.equal(coach.snapshot().tasks[0].complete,true);
  g.roomElapsed=0;g.p.x=40;coach.observe(g);
  assert.equal(coach.snapshot().tasks[0].complete,false);
});
test('coach returns defensive task copies so the UI cannot alter progress',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  const tasks=coach.snapshot().tasks;tasks[0].complete=true;
  assert.equal(coach.snapshot().tasks[0].complete,false);
});
test('coach handles explicit reset without touching simulation state',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  const before=SV.replayHash(g);coach.reset();
  assert.equal(coach.snapshot().total,0);
  assert.equal(coach.snapshot().room,-1);
  assert.equal(SV.replayHash(g),before);
});
test('coach refuses nonfinite coordinates and invalid reality state',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();
  g.p.x=Infinity;assert.throws(()=>coach.observe(g),/invalid game state/);
  g.p.x=40;g.reality=4;assert.throws(()=>coach.observe(g),/invalid game state/);
  g.reality=0;g.level=-1;assert.throws(()=>coach.observe(g),/invalid game state/);
});
test('coach milestones remain complete while player explores the same room',()=>{
  const g=coachFixture(),coach=new SV.CoachSession();coach.observe(g);
  g.event='jump';coach.observe(g);g.event='';g.vy=0;
  coach.observe(g);
  assert.equal(coach.snapshot().tasks.find(task=>task.id==='jump').complete,true);
});

const matrixCases=(options={})=>SV.planQAMatrix({roomCount:2,frames:120,seedsPerRoom:2,
  strategies:['traversal','phase','hazards'],...options});
const matrixExecute=(cases=matrixCases(),extra={})=>SV.runQAMatrix(cases,{createGame:()=>qaMini(),roomCount:2,...extra});
test('scenario matrix covers every requested room, strategy and seed round',()=>{
  const cases=matrixCases();
  assert.equal(cases.length,12);
  assert.deepEqual([...new Set(cases.map(c=>c.room))],[0,1]);
  assert.deepEqual([...new Set(cases.map(c=>c.strategy))],['traversal','phase','hazards']);
  assert.equal(new Set(cases.map(c=>c.seed)).size,12);
});
test('scenario plan is identical across independent deterministic invocations',()=>{
  assert.deepEqual(copy(matrixCases()),copy(matrixCases()));
});
test('scenario seeds change when the requested base seed changes',()=>{
  const a=matrixCases({seed:1}),b=matrixCases({seed:2});
  assert.notDeepEqual(copy(a.map(x=>x.seed)),copy(b.map(x=>x.seed)));
});
test('scenario plan rejects unknown, duplicate or empty strategies',()=>{
  for(const strategies of [[],['unknown'],['traversal','traversal']]){
    assert.throws(()=>matrixCases({strategies}),/Invalid or excessive/);
  }
});
test('scenario matrix constrains total size and per-case frame budgets',()=>{
  for(const config of [{roomCount:0},{roomCount:101},{frames:29},{frames:10001},
    {seedsPerRoom:13},{seedsPerRoom:0},{seed:-1},{seed:2**33},
    {roomCount:100,seedsPerRoom:12}]){
    assert.throws(()=>matrixCases(config),/Invalid or excessive/);
  }
});
test('scenario matrix emits only bounded seed values',()=>{
  const cases=SV.planQAMatrix({roomCount:20,frames:100,seedsPerRoom:3});
  for(const entry of cases){
    assert.ok(Number.isSafeInteger(entry.seed)&&entry.seed>=0&&entry.seed<=0xffffffff);
    assert.ok(entry.room>=0&&entry.room<20);
  }
});
test('scenario runner reports deterministic passing simulations',()=>{
  const result=matrixExecute();
  assert.equal(result.format,'shiftverse-qa-matrix');
  assert.equal(result.schema,1);
  assert.equal(result.cases,12);
  assert.equal(result.passed,12);
  assert.equal(result.failed,0);
  assert.equal(result.nondeterministic,0);
  assert.equal(result.simulatedFrames,12*120*2);
});
test('scenario runner includes reproducible room, seed and strategy information',()=>{
  const result=matrixExecute();
  assert.equal(result.results.length,12);
  for(const row of result.results){
    assert.equal(row.state,'pass');
    assert.equal(row.firstHash,row.secondHash);
    assert.equal(row.checkedFrames,120);
    assert.equal(row.case.frames,120);
    assert.equal(row.firstHash.length,8);
  }
});
test('scenario runner catches injected invariant errors at the first frame',()=>{
  const report=matrixExecute(matrixCases({strategies:['traversal'],seedsPerRoom:1}),{
    inspect:()=>[{code:'finite',severity:'error',path:'vx',message:'Injected engine failure.'}]
  });
  assert.equal(report.failed,2);
  assert.equal(report.passed,0);
  assert.equal(report.simulatedFrames,2);
  assert.equal(report.results[0].failureFrame,1);
  assert.match(report.results[0].issue.message,/Injected engine failure/);
});
test('scenario runner identifies nondeterminism from alternating initial states',()=>{
  let calls=0;
  const report=matrixExecute(matrixCases({strategies:['traversal'],seedsPerRoom:1}),{
    createGame:()=>{const g=qaMini();if(++calls%2===0)g.p.x+=20;return g;}
  });
  assert.equal(report.passed,0);
  assert.equal(report.nondeterministic,2);
  assert.equal(report.failed,0);
  assert.notEqual(report.results[0].firstHash,report.results[0].secondHash);
});
test('scenario runner can execute once when double verification is explicitly disabled',()=>{
  const result=matrixExecute(matrixCases({strategies:['phase'],seedsPerRoom:1}),{verifyTwice:false});
  assert.equal(result.passed,2);
  assert.equal(result.simulatedFrames,2*120);
  assert.equal(result.results[0].secondHash,null);
});
test('scenario runner never mutates the planned input scenarios',()=>{
  const cases=matrixCases(),snapshot=JSON.stringify(cases);
  matrixExecute(cases);
  assert.equal(JSON.stringify(cases),snapshot);
});
test('scenario runner rejects duplicate or malformed cases before simulation',()=>{
  const cases=matrixCases();
  assert.throws(()=>matrixExecute([cases[0],cases[0]]),/duplicate or malformed/);
  assert.throws(()=>matrixExecute([{...cases[0],seed:-10}]),/duplicate or malformed/);
  assert.throws(()=>matrixExecute([]),/valid scenarios/);
});
test('scenario runner advances in bounded batches and cannot finish prematurely',()=>{
  const cases=matrixCases(),runner=new SV.QAMatrixRunner(cases,{createGame:()=>qaMini(),roomCount:2});
  assert.throws(()=>runner.finish(),/before all cases run/);
  assert.equal(runner.advance(5),5);
  assert.equal(runner.position,5);
  assert.equal(runner.advance(100),7);
  assert.equal(runner.complete,true);
  assert.equal(runner.finish().passed,12);
});
test('scenario runner refuses negative and oversized batches',()=>{
  const cases=matrixCases(),runner=new SV.QAMatrixRunner(cases,{createGame:()=>qaMini(),roomCount:2});
  for(const count of [-1,1201,1.5,NaN])assert.throws(()=>runner.advance(count),/Invalid QA matrix batch/);
});
test('scenario reports compare identical scenarios without spurious regressions',()=>{
  const baseline=matrixExecute(),current=matrixExecute();
  const diff=SV.compareQAMatrices(baseline,current);
  assert.equal(diff.comparable,true);
  assert.equal(diff.unchanged,12);
  assert.equal(diff.regressed,0);
  assert.equal(diff.improved,0);
});
test('scenario report comparison identifies newly failing cases',()=>{
  const baseline=matrixExecute(),current=copy(baseline);
  current.results[4].state='failure';current.results[4].issue={code:'finite',severity:'error',path:'vx',message:'test'};
  const diff=SV.compareQAMatrices(baseline,current);
  assert.equal(diff.comparable,true);
  assert.equal(diff.regressed,1);
  assert.equal(diff.firstRegressions.length,1);
  assert.equal(diff.firstRegressions[0].case.seed,baseline.results[4].case.seed);
});
test('scenario report comparison identifies resolved failures',()=>{
  const baseline=copy(matrixExecute()),current=copy(baseline);
  baseline.results[1].state='failure';
  assert.equal(SV.compareQAMatrices(baseline,current).improved,1);
});
test('scenario matrix comparison refuses different scenario identities',()=>{
  const baseline=matrixExecute(),current=copy(baseline);
  current.results[0].case.seed=50;
  const diff=SV.compareQAMatrices(baseline,current);
  assert.equal(diff.comparable,false);
  assert.match(diff.reason,/Different QA scenario/);
});
test('scenario matrix comparison refuses changed campaign counts or schemas',()=>{
  const baseline=matrixExecute(),current=copy(baseline);
  current.roomCount=10;
  assert.equal(SV.compareQAMatrices(baseline,current).comparable,false);
  current.roomCount=baseline.roomCount;current.schema=3;
  assert.equal(SV.compareQAMatrices(baseline,current).comparable,false);
});
test('scenario matrix produces an understandable operator report',()=>{
  const report=matrixExecute();
  const summary=SV.describeQAMatrix(report);
  assert.match(summary,/Deterministic simulation QA matrix/);
  assert.match(summary,/12 passed/);
  assert.match(summary,/physics frames simulated/);
});
test('cooperative scenario matrix yields progress for every case',async()=>{
  const cases=matrixCases({strategies:['traversal','echo']}),steps=[];
  const result=await SV.runQAMatrixCooperatively(cases,
    {createGame:()=>qaMini(),roomCount:2},
    (done,total)=>steps.push([done,total]),()=>false,async()=>{});
  assert.equal(result.cases,8);
  // The simple mock cannot reject echo outside plate rooms, so echo cases
  // correctly fail the engine invariant instead of being marked as passes.
  assert.equal(result.passed,4);
  assert.equal(result.failed,4);
  assert.equal(steps.length,8);
  assert.equal(steps.at(-1)[0],8);
});
test('cooperative scenario matrix honors cancellation',async()=>{
  const cases=matrixCases();
  await assert.rejects(()=>SV.runQAMatrixCooperatively(cases,
    {createGame:()=>qaMini(),roomCount:2},()=>{},()=>true,async()=>{}),/cancelled/);
});
test('scenario matrix sync and cooperative results agree exactly',async()=>{
  const cases=matrixCases({strategies:['phase'],seedsPerRoom:2});
  const sync=matrixExecute(cases);
  const asyncResult=await SV.runQAMatrixCooperatively(cases,
    {createGame:()=>qaMini(),roomCount:2},()=>{},()=>false,async()=>{});
  assert.deepEqual(copy(sync),copy(asyncResult));
});

function makeCorpusTest(){
  const tapes=[comparisonTape(120,0),comparisonTape(180,1),comparisonTape(240,2)];
  return SV.createReplayCorpus(tapes.map((replay,i)=>({
    id:`room-one-${i}`,label:`Room one variation ${i+1}`,replay
  })),10,room=>miniGame(room));
}
test('golden replay corpus stores independently verified expected outcomes',()=>{
  const corpus=makeCorpusTest();
  assert.equal(corpus.format,'shiftverse-replay-corpus');
  assert.equal(corpus.schema,1);
  assert.equal(corpus.rooms,10);
  assert.equal(corpus.entries.length,3);
  assert.match(corpus.digest,/^[0-9a-f]{8}$/);
  assert.ok(corpus.entries.every(x=>x.expected.verified===true));
});
test('golden replay corpus round-trips safely through JSON',()=>{
  const corpus=makeCorpusTest(),roundTrip=SV.parseReplayCorpus(JSON.stringify(corpus),10);
  assert.deepEqual(copy(roundTrip),copy(corpus));
});
test('golden replay corpus checks all recorded input sequences',()=>{
  const corpus=makeCorpusTest(),result=SV.verifyReplayCorpus(JSON.stringify(corpus),10,room=>miniGame(room));
  assert.equal(result.format,'shiftverse-replay-corpus-report');
  assert.equal(result.cases,3);
  assert.equal(result.passed,3);
  assert.equal(result.regressions,0);
  assert.equal(result.checkedFrames,540);
  assert.ok(result.results.every(x=>x.status==='pass'));
});
test('golden replay corpus detects physics changes by mismatched initial state',()=>{
  const corpus=makeCorpusTest();
  const result=SV.verifyReplayCorpus(JSON.stringify(corpus),10,room=>{
    const state=miniGame(room);state.p.x+=8;return state;
  });
  assert.equal(result.regressions,3);
  assert.equal(result.passed,0);
  assert.ok(result.results.every(x=>x.finalHash===null));
  assert.match(result.results[0].reason,/Replay diverged/);
});
test('golden replay corpus refuses to import a stale campaign count',()=>{
  const corpus=makeCorpusTest();
  assert.throws(()=>SV.parseReplayCorpus(JSON.stringify(corpus),11),/schema|room count/);
});
test('golden replay corpus rejects tampered case metadata with stale digest',()=>{
  const corpus=makeCorpusTest();corpus.entries[0].label='Changed after signing';
  assert.throws(()=>SV.parseReplayCorpus(JSON.stringify(corpus),10),/checksum/);
});
test('golden replay corpus rejects forged expectations even with a matching digest',()=>{
  const corpus=makeCorpusTest();
  corpus.entries[0].expected.finalHash='00000000';
  corpus.digest=SV.replayHashString(JSON.stringify(corpus.entries));
  assert.throws(()=>SV.parseReplayCorpus(JSON.stringify(corpus),10),/expected result/);
});
test('golden replay corpus enforces unique, safe reproduction identifiers',()=>{
  const tape=comparisonTape(120);
  assert.throws(()=>SV.createReplayCorpus([{id:'same',label:'A',replay:tape},
    {id:'same',label:'B',replay:tape}],10,()=>miniGame()),/duplicate/);
  for(const id of ['', 'UPPER', '../unsafe', 'space separated', 'a'.repeat(70)]){
    assert.throws(()=>SV.createReplayCorpus([{id,label:'Safe',replay:tape}],10,()=>miniGame()),/invalid label or ID/);
  }
});
test('golden replay corpus rejects unreasonably large labels and empty cases',()=>{
  const tape=comparisonTape(120);
  assert.throws(()=>SV.createReplayCorpus([],10,()=>miniGame()),/between 1 and 40/);
  assert.throws(()=>SV.createReplayCorpus([{id:'demo',label:'x'.repeat(111),replay:tape}],10,()=>miniGame()),/invalid label or ID/);
});
test('golden replay corpus imports only strict valid input recordings',()=>{
  const corpus=makeCorpusTest(),bad=copy(corpus);
  bad.entries[1].replay.runs[0][0]^=4;
  bad.digest=SV.replayHashString(JSON.stringify(bad.entries));
  assert.throws(()=>SV.parseReplayCorpus(JSON.stringify(bad),10),/input checksum|Non-canonical/);
});
test('golden replay corpus declines malformed and oversized payloads',()=>{
  assert.throws(()=>SV.parseReplayCorpus('not-json',10),/not valid JSON/);
  assert.throws(()=>SV.parseReplayCorpus('',10),/empty or too large/);
  assert.throws(()=>SV.parseReplayCorpus('x'.repeat(16*1024*1024+1),10),/empty or too large/);
});
test('golden replay corpus reports a helpful operator checklist',()=>{
  const corpus=makeCorpusTest();
  const report=SV.verifyReplayCorpus(JSON.stringify(corpus),10,room=>miniGame(room));
  const text=SV.describeReplayCorpusReport(report);
  assert.match(text,/3\/3 verified cases passed/);
  assert.match(text,/Golden replays must be reviewed and updated manually/);
});
test('golden replay corpus never mutates its input recordings',()=>{
  const tape=comparisonTape(120),raw=JSON.stringify(tape);
  const corpus=SV.createReplayCorpus([{id:'test-a',label:'Test A',replay:tape}],10,()=>miniGame());
  SV.verifyReplayCorpus(JSON.stringify(corpus),10,()=>miniGame());
  assert.equal(JSON.stringify(tape),raw);
});
test('cooperative golden replay corpus verifier matches sync report',async()=>{
  const corpus=makeCorpusTest(),raw=JSON.stringify(corpus),progress=[];
  const result=await SV.verifyReplayCorpusCooperatively(raw,10,
    room=>miniGame(room),(done,total)=>progress.push([done,total]),()=>false,async()=>{});
  assert.deepEqual(copy(result),copy(SV.verifyReplayCorpus(raw,10,room=>miniGame(room))));
  assert.equal(progress.length,3);
  assert.equal(progress.at(-1)[0],3);
});
test('cooperative golden corpus verifier supports cancellation',async()=>{
  const corpus=makeCorpusTest();
  await assert.rejects(()=>SV.verifyReplayCorpusCooperatively(JSON.stringify(corpus),10,
    room=>miniGame(room),()=>{},()=>true,async()=>{}),/cancelled/);
});

// Compare independently verified playtest density maps; normalizing by all
// observed positions avoids making a longer attempt look artificially busier.
test('identical replay heatmaps produce zero distribution change',()=>{
  const a=makeHeatmapTest(240,1),b=makeHeatmapTest(240,1);
  const r=SV.compareHeatmaps(a,b);
  assert.equal(r.format,'shiftverse-heatmap-comparison');
  assert.equal(r.room,0);
  assert.equal(r.variation,0);
  assert.equal(r.jaccardOverlap,1);
  assert.equal(r.sharedOccupied,a.occupiedCells);
  assert.deepEqual(copy(r.phaseVariation),[0,0,0]);
  assert.equal(r.noteworthyChanges,0);
  assert.equal(r.biggestIncreases.length,0);
  assert.equal(r.biggestDecreases.length,0);
});
test('different routes expose occupancy and phase differences',()=>{
  const a=makeHeatmapTest(360,0),b=makeHeatmapTest(360,2);
  const r=SV.compareHeatmaps(a,b);
  assert.ok(r.variation>0);
  assert.ok(r.jaccardOverlap<1);
  assert.ok(r.phaseVariation[1]>0);
  assert.ok(r.noteworthyChanges>0);
  assert.ok(r.biggestIncreases.length>0);
  assert.ok(r.biggestDecreases.length>0);
});
test('heatmap descriptions distinguish comparison metrics from safety claims',()=>{
  const diff=SV.compareHeatmaps(makeHeatmapTest(120,0),makeHeatmapTest(240,1));
  const text=SV.describeHeatmapDifference(diff);
  assert.match(text,/Shared visited cells/);
  assert.match(text,/variation distance/);
  assert.match(text,/Run lengths differ/);
  assert.match(text,/not an objectively optimal route/);
});
test('comparison uses identical metrics through verified replay wrapper',()=>{
  const a=JSON.stringify(comparisonTape(360,0)),b=JSON.stringify(comparisonTape(360,3));
  const direct=SV.compareHeatmaps(
    SV.buildReplayHeatmap(a,10,n=>miniGame(n)),
    SV.buildReplayHeatmap(b,10,n=>miniGame(n)));
  const wrapper=SV.compareReplayHeatmaps(a,b,10,n=>miniGame(n));
  assert.deepEqual(copy(wrapper),copy(direct));
});
test('replay heatmap comparison detects tampered input before computing change',()=>{
  const original=comparisonTape(180,0),tampered=copy(comparisonTape(180,1));
  tampered.inputHash='00000000';
  assert.throws(()=>SV.compareReplayHeatmaps(JSON.stringify(original),JSON.stringify(tampered),10,
    n=>miniGame(n)),/checksum/);
});
test('heatmap comparison does not mutate either input summary',()=>{
  const a=makeHeatmapTest(180),b=makeHeatmapTest(220,3);
  const before=JSON.stringify([a,b]);
  SV.compareHeatmaps(a,b,{minimumShareChange:0,topN:4});
  assert.equal(JSON.stringify([a,b]),before);
});
test('comparison truncates increases and decreases independently',()=>{
  const r=SV.compareHeatmaps(makeHeatmapTest(500,0),makeHeatmapTest(500,2),{topN:1,minimumShareChange:0});
  assert.ok(r.biggestIncreases.length<=1);
  assert.ok(r.biggestDecreases.length<=1);
  assert.ok(r.noteworthyChanges>=r.biggestIncreases.length+r.biggestDecreases.length);
});
test('heatmap comparison rejects incompatible room IDs and cell dimensions',()=>{
  const a=makeHeatmapTest(120),b=makeHeatmapTest(120);
  assert.throws(()=>SV.compareHeatmaps(a,{...b,room:2}),/same room/);
  assert.throws(()=>SV.compareHeatmaps(a,{...b,cellSize:12}),/same room/);
  assert.throws(()=>SV.compareHeatmaps(a,{...b,gridRows:25}),/same room/);
});
test('heatmap comparison validates its own thresholds and ranked result limits',()=>{
  const a=makeHeatmapTest(120);
  for(const minimumShareChange of [-1,2,NaN,Infinity]){
    assert.throws(()=>SV.compareHeatmaps(a,a,{minimumShareChange}),/sensitivity/);
  }
  for(const topN of [0,-1,101,NaN,1.2]){
    assert.throws(()=>SV.compareHeatmaps(a,a,{topN}),/sensitivity/);
  }
});
test('heatmap comparison refuses invalid formats and forged occupancy counts',()=>{
  const a=makeHeatmapTest(120);
  assert.throws(()=>SV.compareHeatmaps({...a,format:'nope'},a),/invalid source/);
  assert.throws(()=>SV.compareHeatmaps({...a,occupiedCells:999},a),/invalid source/);
  assert.throws(()=>SV.compareHeatmaps({...a,phaseFrames:[0,0,0]},a),/inconsistent/);
});
test('heatmap comparison detects duplicate or out of bounds cells',()=>{
  const a=makeHeatmapTest(120),dup=copy(a);
  dup.cells.push({...dup.cells[0],frames:1});dup.occupiedCells++;
  dup.cells[0].frames--; 
  assert.throws(()=>SV.compareHeatmaps(dup,a),/duplicate/);
  const out=copy(a);out.cells[0].column=out.gridColumns;
  assert.throws(()=>SV.compareHeatmaps(out,a),/invalid cell coordinates/);
});
test('comparison rejects cell occupancy values inconsistent with phase counts',()=>{
  const a=makeHeatmapTest(120),bad=copy(a);
  bad.cells[0].frames++;
  assert.throws(()=>SV.compareHeatmaps(bad,a),/inconsistent/);
});
test('comparison maps independent phases instead of mixing identical locations',()=>{
  const a=makeHeatmapTest(360,0),b=makeHeatmapTest(360,2);
  const report=SV.compareHeatmaps(a,b,{minimumShareChange:0});
  assert.ok(report.biggestIncreases.some(x=>x.reality===1));
  assert.equal(report.phaseVariation.reduce((n,x)=>n+x,0).toFixed(3),report.variation.toFixed(3));
});
test('heatmap comparison produces reproducible ranked hotspot results',()=>{
  const a=makeHeatmapTest(600,1),b=makeHeatmapTest(600,3);
  assert.deepEqual(copy(SV.compareHeatmaps(a,b)),copy(SV.compareHeatmaps(a,b)));
});

// Coverage is measured by replaying inputs into a new, detached game state.
// An observed event is evidence from one trace, not a claim about every route.
const coverageFrom=(frames=240,variant=0,factory=room=>miniGame(room))=>
  SV.buildPlaytestCoverage(JSON.stringify(comparisonTape(frames,variant)),10,factory);
test('coverage report counts all verified frames by reality',()=>{
  const report=coverageFrom();
  assert.equal(report.format,'shiftverse-playtest-coverage');
  assert.equal(report.schema,1);
  assert.equal(report.totalFrames,240);
  assert.equal(report.observedFrames,240);
  assert.equal(report.ignoredFrames,0);
  assert.equal(report.phaseFrames.reduce((sum,n)=>sum+n,0),240);
  assert.equal(report.phaseFrames[0],240);
  assert.equal(report.startRoom,0);
  assert.match(report.fingerprint,/^[0-9a-f]{8}$/);
});
test('coverage reports movement and neutral frames, never double-counting',()=>{
  const report=coverageFrom(300);
  assert.equal(report.movementFrames,80);
  assert.equal(report.idleFrames,220);
  assert.equal(report.simultaneousDirections,0);
  assert.equal(report.movementFrames+report.idleFrames,300);
});
test('coverage detects reality switches from resulting state, not just input',()=>{
  const report=coverageFrom(240,2);
  assert.ok(report.phaseFrames[1]>0);
  assert.ok(report.phaseChanges>0);
  assert.ok(report.flags.includes('shift'));
  assert.ok(report.eventCounts.find(x=>x.event==='shift').count>0);
  assert.equal(report.shiftPresses,1);
});
test('coverage recognizes Chrono as frozen machine time',()=>{
  const report=coverageFrom(240,3);
  assert.ok(report.phaseFrames[2]>0);
  assert.equal(report.phaseFrames[2],report.chronoFrozenFrames);
  assert.ok(report.flags.includes('freeze'));
});
test('coverage counts pressed jump edges rather than each held frame',()=>{
  const report=coverageFrom(260,1);
  assert.equal(report.jumpPresses,6);
  assert.equal(report.echoPresses,0);
  assert.equal(report.directSelectPresses,0);
});
test('coverage can describe a detached simulation without room metadata',()=>{
  const report=coverageFrom(120);
  assert.equal(report.locations.length,0);
  assert.match(report.notes.join(' '),/geometry/);
  assert.match(SV.describePlaytestCoverage(report),/verified replay coverage/);
});
test('coverage finds verified fragment pickup and unobserved targets',()=>{
  const room=fixture();
  const report=coverageFrom(220,0,level=>Object.assign(miniGame(level),{room}));
  const first=report.locations.find(x=>x.kind==='fragment'&&x.id==='0');
  const second=report.locations.find(x=>x.kind==='fragment'&&x.id==='1');
  assert.ok(first.firstFrame>0);
  assert.equal(second.firstFrame,null);
  assert.ok(report.flags.includes('fragment'));
  assert.ok(report.notes.some(x=>x.includes('not observed')));
});
test('coverage exposes gate, relay and plate evidence without changing game',()=>{
  const room=fixture();
  room.relays=[{x:65,y:480,reality:0,id:'alpha'}];
  room.gates=[{x:380,y:40,w:25,h:460,relay:'alpha'}];
  room.plates=[{x:37,y:466,w:45,h:34,id:'echo-plate',reality:0}];
  const make=level=>{
    const g=miniGame(level),step=g.step;
    g.room=room;
    g.step=function(input,dt){
      step.call(this,input,dt);
      if(this.p.x>65)this.relays.add('alpha');
    };
    return g;
  };
  const game=make(),recorder=new SV.ReplayRecorder(game);
  for(let frame=0;frame<220;frame++){
    recorder.tick(game,{right:frame<60,echo:frame===0});
  }
  const report=SV.buildPlaytestCoverage(JSON.stringify(recorder.finish(10)),10,make);
  assert.ok(report.locations.find(x=>x.kind==='relay'&&x.id==='alpha').firstFrame>0);
  assert.ok(report.locations.find(x=>x.kind==='gate'&&x.id==='alpha').firstFrame>0);
  assert.ok(report.locations.find(x=>x.kind==='plate'&&x.id==='echo-plate').firstFrame>0);
  assert.ok(report.flags.includes('gate-open'));
  assert.ok(report.flags.includes('phase-plate'));
  assert.ok(report.flags.includes('echo-set'));
  assert.equal(report.locations.find(x=>x.kind==='fragment'&&x.id==='1').firstFrame,null);
});
test('coverage records reality-selection presses independently of actual shift',()=>{
  const report=coverageFrom(240,3);
  assert.equal(report.directSelectPresses,1);
  assert.equal(report.shiftPresses,0);
  assert.equal(report.phaseChanges,1);
});
test('coverage builder validates frame batches and refuses early finalization',()=>{
  const tape=comparisonTape(120),builder=new SV.PlaytestCoverageBuilder(tape,miniGame());
  assert.throws(()=>builder.finish(),/complete verified replay/);
  for(const batch of [-1,NaN,1.5,24001,Infinity]){
    assert.throws(()=>builder.advance(batch),/Invalid playtest coverage batch/);
  }
  assert.equal(builder.advance(70),70);
  assert.equal(builder.position,70);
  assert.equal(builder.advance(50),50);
  assert.equal(builder.finish().totalFrames,120);
});
test('coverage report and flags are deterministic across separate simulations',()=>{
  const a=coverageFrom(340,3),b=coverageFrom(340,3);
  assert.deepEqual(copy(a),copy(b));
});
test('coverage never edits the source replay or the active game instance',()=>{
  const tape=comparisonTape(180,2),raw=JSON.stringify(tape),active=miniGame();
  const before=SV.replayHash(active);
  const report=SV.buildPlaytestCoverage(raw,10,level=>miniGame(level));
  assert.equal(JSON.stringify(tape),raw);
  assert.equal(SV.replayHash(active),before);
  assert.ok(report.totalFrames>0);
});
test('coverage rejects replay corruption before analysis can report success',()=>{
  const tape=copy(comparisonTape(180,0));tape.inputHash='00000000';
  assert.throws(()=>SV.buildPlaytestCoverage(JSON.stringify(tape),10,level=>miniGame(level)),/checksum/);
});
test('coverage comparison has no false positives for identical traces',()=>{
  const a=coverageFrom(240,2),b=coverageFrom(240,2);
  const diff=SV.comparePlaytestCoverage(a,b);
  assert.equal(diff.format,'shiftverse-playtest-coverage-comparison');
  assert.deepEqual(copy(diff.addedFlags),[]);
  assert.deepEqual(copy(diff.removedFlags),[]);
  assert.deepEqual(copy(diff.newlyObservedLocations),[]);
  assert.deepEqual(copy(diff.noLongerObservedLocations),[]);
  assert.deepEqual(copy(diff.phaseShareChange),[0,0,0]);
  assert.ok(diff.eventChanges.every(x=>x.change===0));
});
test('coverage comparison identifies newly exercised Chrono mechanics',()=>{
  const a=coverageFrom(240,0),b=coverageFrom(240,3);
  const report=SV.comparePlaytestCoverage(a,b);
  assert.ok(report.addedFlags.includes('freeze'));
  assert.ok(report.addedFlags.includes('shift'));
  assert.ok(report.phaseShareChange[2]>0);
  assert.ok(report.eventChanges.find(x=>x.event==='freeze').change>0);
  assert.match(SV.describeCoverageComparison(report),/Newly observed behaviors/);
});
test('coverage comparison identifies behaviors no longer exercised',()=>{
  const a=coverageFrom(240,3),b=coverageFrom(240,0);
  const report=SV.comparePlaytestCoverage(a,b);
  assert.ok(report.removedFlags.includes('freeze'));
  assert.ok(report.phaseShareChange[2]<0);
});
test('coverage refuses cross-room reports even when durations match',()=>{
  const a=coverageFrom(120,0,level=>miniGame(level));
  const b=copy(a);b.startRoom=1;
  assert.throws(()=>SV.comparePlaytestCoverage(a,b),/same starting room/);
});
test('coverage report parser rejects inconsistent frame totals',()=>{
  const a=coverageFrom(120);
  const b=copy(a);b.observedFrames--;
  assert.throws(()=>SV.comparePlaytestCoverage(a,b),/Invalid playtest coverage/);
});
test('coverage report parser rejects event count tampering',()=>{
  const a=coverageFrom(120),b=copy(a);
  b.eventCounts[0].count=5;b.eventCounts[0].firstFrame=null;
  assert.throws(()=>SV.comparePlaytestCoverage(a,b),/Invalid playtest event/);
});
test('coverage report parser rejects invalid first-frame locations',()=>{
  const a=coverageFrom(120,0,level=>Object.assign(miniGame(level),{room:fixture()}));
  const b=copy(a);b.locations[0].firstFrame=1000;
  assert.throws(()=>SV.comparePlaytestCoverage(a,b),/Invalid playtest coverage locations/);
});
test('coverage formatting does not claim a puzzle was solved',()=>{
  const a=coverageFrom(120),text=SV.describePlaytestCoverage(a);
  assert.match(text,/does not establish puzzle solvability/);
  assert.match(text,/Chrono stopped machine-time/);
});
test('replay player input peek returns a defensive decoding without stepping',()=>{
  const tape=comparisonTape(180,1),game=miniGame(),player=new SV.ReplayPlayer(tape,game);
  const before=SV.replayHash(game);
  const input=player.peekInput();assert.equal(input.right,true);
  input.left=true;
  assert.equal(player.peekInput().left,false);
  assert.equal(player.position,0);
  assert.equal(SV.replayHash(game),before);
  player.advance(180);
  assert.equal(player.peekInput(),null);
});
test('cooperative coverage yields progress and matches exact synchronous results',async()=>{
  const tape=comparisonTape(720,3),raw=JSON.stringify(tape),progress=[];
  const report=await SV.buildPlaytestCoverageCooperatively(raw,10,n=>miniGame(n),
    (done,total)=>progress.push([done,total]),()=>false,async()=>{});
  assert.deepEqual(copy(report),copy(SV.buildPlaytestCoverage(raw,10,n=>miniGame(n))));
  assert.ok(progress.length>1);
  assert.equal(progress.at(-1)[0],720);
});
test('cooperative coverage supports cancellation',async()=>{
  const raw=JSON.stringify(comparisonTape(500,0));
  await assert.rejects(()=>SV.buildPlaytestCoverageCooperatively(raw,10,n=>miniGame(n),
    ()=>{},()=>true,async()=>{}),/cancelled/);
});

// Aggregating verified traces supports a practical manual playtest plan.
// Repeated recordings are not treated as different human testers.
const portfolioCases=(levels=[0,0,0])=>levels.map((room,i)=>({
  id:`trial-${i+1}`,label:`Playtest ${i+1}`,
  replay:comparisonTape(180+i*30,i%4,room)
}));
const portfolioBuild=(cases=portfolioCases(),factory=room=>miniGame(room),rooms=10)=>
  SV.buildPlaytestPortfolio(cases,rooms,factory);
test('playtest portfolio summarizes verified recordings and frames',()=>{
  const report=portfolioBuild();
  assert.equal(report.format,'shiftverse-playtest-portfolio');
  assert.equal(report.schema,1);
  assert.equal(report.recordings,3);
  assert.equal(report.frames,630);
  assert.equal(report.cases.length,3);
  assert.equal(report.perRoom.length,1);
  assert.equal(report.perRoom[0].room,0);
  assert.equal(report.perRoom[0].attempts,3);
  assert.equal(report.perRoom[0].frames,630);
  assert.equal(report.untestedRooms.length,9);
  assert.match(report.digest,/^[0-9a-f]{8}$/);
});
test('playtest portfolio orders room records and separately reports untested rooms',()=>{
  const report=portfolioBuild(portfolioCases([5,0,3,0]));
  assert.deepEqual(copy(report.perRoom.map(x=>x.room)),[0,3,5]);
  assert.equal(report.perRoom.find(x=>x.room===0).attempts,2);
  assert.ok(report.untestedRooms.includes(2));
  assert.ok(!report.untestedRooms.includes(0));
  assert.ok(!report.untestedRooms.includes(5));
});
test('playtest portfolio computes phase-run counts across independent traces',()=>{
  const report=portfolioBuild();
  const room=report.perRoom[0];
  assert.deepEqual(copy(room.phaseRuns),[3,1,0]);
  assert.equal(room.phaseFrames.reduce((a,b)=>a+b,0),room.observedFrames);
  assert.equal(room.frames,room.observedFrames);
});
test('playtest portfolio preserves per-trace IDs and fingerprints',()=>{
  const report=portfolioBuild();
  assert.deepEqual(copy(report.cases.map(x=>x.id)),['trial-1','trial-2','trial-3']);
  assert.ok(report.cases.every(x=>/^[0-9a-f]{8}$/.test(x.fingerprint)));
  assert.ok(report.cases.every(x=>x.frames===x.observedFrames));
  assert.deepEqual(copy(report.perRoom[0].cases),['trial-1','trial-2','trial-3']);
});
test('playtest portfolio does not claim objective coverage without geometry',()=>{
  const report=portfolioBuild();
  const room=report.perRoom[0];
  assert.equal(room.objectivesKnown,false);
  assert.equal(room.targetsTotal,0);
  assert.equal(room.targetsEverObserved,0);
  assert.deepEqual(copy(report.incompleteObjectives),[]);
  assert.match(SV.describePlaytestPortfolio(report),/Target coverage unavailable/);
});
test('playtest portfolio tracks observed targets and gaps with room geometry',()=>{
  const factory=room=>Object.assign(miniGame(room),{room:fixture()});
  const report=portfolioBuild(portfolioCases(),factory);
  const room=report.perRoom[0];
  assert.equal(room.objectivesKnown,true);
  assert.equal(room.targetsTotal,2);
  assert.equal(room.targetsEverObserved,1);
  assert.equal(room.targetsAlwaysMissed.length,1);
  assert.equal(room.targetsAlwaysMissed[0].id,'1');
  assert.deepEqual(copy(report.incompleteObjectives),[0]);
  const observed=room.targets.find(x=>x.id==='0');
  assert.equal(observed.observedRuns,2);
  assert.equal(observed.missedRuns,1);
  assert.equal(observed.firstSeenCase,'trial-1');
});
test('playtest portfolio sums event counts without equating them to number of runs',()=>{
  const report=portfolioBuild();
  const room=report.perRoom[0];
  const shift=room.eventTotals.find(x=>x.event==='shift');
  assert.equal(shift.runs,1);
  assert.equal(shift.count,1);
  assert.ok(room.observedFlags.includes('shift'));
  assert.equal(room.eventTotals.length,12);
});
test('playtest portfolio assigns different room groups without merging objects',()=>{
  const factory=room=>Object.assign(miniGame(room),{room:{...fixture(),name:`Test ${room}`}});
  const report=portfolioBuild(portfolioCases([0,1,0]),factory);
  assert.equal(report.perRoom.length,2);
  assert.equal(report.perRoom[0].attempts,2);
  assert.equal(report.perRoom[1].attempts,1);
  assert.equal(report.perRoom[0].targetsTotal,2);
  assert.equal(report.perRoom[1].targetsTotal,2);
  assert.ok(report.perRoom.every(x=>x.objectivesKnown));
});
test('playtest portfolio refuses to merge inconsistent room geometry snapshots',()=>{
  let called=0;
  const factory=room=>{
    const scene=fixture();if(++called%2===0)scene.shards[0].reality=1;
    return Object.assign(miniGame(room),{room:scene});
  };
  assert.throws(()=>portfolioBuild(portfolioCases([0,0]),factory),/geometry changed/);
});
test('playtest portfolio permits repeated identical traces under distinct IDs',()=>{
  const same=comparisonTape(180,0);
  const cases=[{id:'run-a',label:'One',replay:same},{id:'run-b',label:'Two',replay:copy(same)}];
  const result=portfolioBuild(cases);
  assert.equal(result.recordings,2);
  assert.equal(result.cases[0].fingerprint,result.cases[1].fingerprint);
  assert.equal(result.perRoom[0].attempts,2);
});
test('playtest portfolio rejects missing or repeated IDs',()=>{
  const cases=portfolioCases([0,1]);
  cases[1].id=cases[0].id;
  assert.throws(()=>portfolioBuild(cases),/duplicate identifier/);
  cases[1].id='';
  assert.throws(()=>portfolioBuild(cases),/duplicate identifier/);
});
test('playtest portfolio rejects unsafe labels and IDs',()=>{
  const tape=comparisonTape(120);
  for(const id of ['../escape','ContainsCaps','a b','x'.repeat(55)]){
    assert.throws(()=>portfolioBuild([{id,label:'Safe',replay:tape}]),/malformed or duplicate/);
  }
  for(const label of ['', '\nBad', 'y'.repeat(120)]){
    assert.throws(()=>portfolioBuild([{id:'safe',label,replay:tape}]),/malformed or duplicate/);
  }
});
test('playtest portfolio rejects invalid campaign count and empty selections',()=>{
  for(const rooms of [-1,0,NaN,101,3.2]){
    assert.throws(()=>portfolioBuild(portfolioCases(),n=>miniGame(n),rooms),/valid campaign size/);
  }
  assert.throws(()=>portfolioBuild([]),/1 to 40/);
  assert.throws(()=>portfolioBuild(Array.from({length:41},(_,i)=>({
    id:`run-${i}`,label:'Test',replay:comparisonTape(120)
  }))),/1 to 40/);
});
test('playtest portfolio rejects tampered replay inputs without partial results',()=>{
  const cases=portfolioCases([0,0]),tampered=copy(cases);
  tampered[1].replay.inputHash='ffffffff';
  assert.throws(()=>portfolioBuild(tampered),/checksum/);
});
test('playtest portfolio is deterministic and does not modify its input cases',()=>{
  const cases=portfolioCases([2,0,1,0]),raw=JSON.stringify(cases);
  const first=portfolioBuild(cases),second=portfolioBuild(cases);
  assert.equal(JSON.stringify(cases),raw);
  assert.deepEqual(copy(first),copy(second));
});
test('playtest portfolio supports curated replay corpus inputs',()=>{
  const corpus=makeCorpusTest();
  const a=SV.buildCorpusPlaytestPortfolio(JSON.stringify(corpus),10,n=>miniGame(n));
  const b=portfolioBuild(corpus.entries.map(x=>({id:x.id,label:x.label,replay:x.replay})));
  assert.deepEqual(copy(a),copy(b));
});
test('portfolio corpus adapter rejects altered golden corpus metadata',()=>{
  const corpus=makeCorpusTest();
  corpus.digest='00000000';
  assert.throws(()=>SV.buildCorpusPlaytestPortfolio(JSON.stringify(corpus),10,n=>miniGame(n)),/checksum/);
});
test('playtest portfolio human summary reports rooms and missing coverage',()=>{
  const report=portfolioBuild(portfolioCases(),n=>Object.assign(miniGame(n),{room:fixture()}));
  const text=SV.describePlaytestPortfolio(report);
  assert.match(text,/Verified playtests: 3 recordings/);
  assert.match(text,/Rooms exercised: 1\/10/);
  assert.match(text,/never observed: fragment 1/);
  assert.match(text,/not automatically defects/);
});
test('playtest portfolio rejects non-matching report identity',()=>{
  const report=portfolioBuild();
  assert.throws(()=>SV.describePlaytestPortfolio({...report,format:'wrong'}),/Not a ShiftVerse/);
});
test('cooperative portfolio validation matches synchronous aggregation',async()=>{
  const samples=portfolioCases([0,1,1,0]),progress=[];
  const result=await SV.buildPlaytestPortfolioCooperatively(samples,10,n=>miniGame(n),
    (completed,total)=>progress.push([completed,total]),()=>false,async()=>{});
  const expected=portfolioBuild(samples);
  assert.deepEqual(copy(result),copy(expected));
  assert.ok(progress.length>=samples.length);
  assert.equal(progress.at(-1)[0],samples.length);
  assert.equal(progress.at(-1)[1],samples.length);
});
test('cooperative portfolio cancels between simulations',async()=>{
  const samples=portfolioCases([0,1,2]);
  let finished=0;
  await assert.rejects(()=>SV.buildPlaytestPortfolioCooperatively(samples,10,n=>miniGame(n),
    (done)=>{if(done>=1)finished=1;},()=>finished>0,async()=>{}),/cancelled/);
});
test('cooperative portfolio cancels before any simulation',async()=>{
  await assert.rejects(()=>SV.buildPlaytestPortfolioCooperatively(portfolioCases(),10,n=>miniGame(n),
    ()=>{},()=>true,async()=>{}),/cancelled/);
});

// Distinguish a genuinely empty room from a trace that omitted room geometry.
test('coverage distinguishes observed empty room geometry from unavailable geometry',()=>{
  const empty=fixture();empty.shards=[];
  const known=coverageFrom(120,0,n=>Object.assign(miniGame(n),{room:empty}));
  const unknown=coverageFrom(120);
  assert.equal(known.geometryKnown,true);
  assert.equal(known.locations.length,0);
  assert.equal(unknown.geometryKnown,false);
  assert.equal(unknown.locations.length,0);
  assert.ok(!known.notes.some(x=>x.includes('unavailable')));
  assert.ok(unknown.notes.some(x=>x.includes('unavailable')));
});
test('portfolio reports explicitly empty objective geometry as known',()=>{
  const empty=fixture();empty.shards=[];empty.relays=[];empty.plates=[];empty.gates=[];
  const report=portfolioBuild(portfolioCases([0,0]),
    level=>Object.assign(miniGame(level),{room:empty}));
  assert.equal(report.perRoom[0].objectivesKnown,true);
  assert.equal(report.perRoom[0].targetsTotal,0);
  assert.equal(report.perRoom[0].targetsEverObserved,0);
  assert.equal(report.perRoom[0].targetsAlwaysMissed.length,0);
  assert.deepEqual(copy(report.incompleteObjectives),[]);
});
test('portfolio refuses to equate unavailable room geometry with valid empty geometry',()=>{
  let withGeometry=false;
  const factory=level=>{
    withGeometry=!withGeometry;
    const g=miniGame(level);
    if(withGeometry)g.room={...fixture(),shards:[]};
    return g;
  };
  assert.throws(()=>portfolioBuild(portfolioCases([0,0]),factory),/geometry is missing/);
});
test('coverage comparison rejects tampered geometry flag',()=>{
  const before=coverageFrom(120),after=copy(before);
  after.geometryKnown='yes';
  assert.throws(()=>SV.comparePlaytestCoverage(before,after),/Invalid playtest coverage/);
});
test('coverage builder ignores frames that occur after a room transition',()=>{
  const make=level=>{
    const game=miniGame(level),step=game.step;
    game.step=function(input,dt){
      step.call(this,input,dt);
      if(this.p.x>=84&&this.level===level)this.level=level+1;
    };
    return game;
  };
  const source=make(0),rec=new SV.ReplayRecorder(source);
  for(let i=0;i<180;i++)rec.tick(source,{right:true});
  const tape=rec.finish(10);
  const observed=SV.buildPlaytestCoverage(JSON.stringify(tape),10,make);
  assert.ok(observed.observedFrames>0&&observed.observedFrames<180);
  assert.equal(observed.ignoredFrames+observed.observedFrames,180);
  assert.ok(observed.flags.includes('room-transition'));
  assert.match(observed.notes.join(' '),/transition/);
});
test('coverage builder records death counter increases even without event string',()=>{
  const make=level=>{
    const game=miniGame(level),step=game.step;
    let ticks=0;
    game.step=function(input,dt){
      step.call(this,input,dt);
      if(++ticks===60){this.deaths++;this.roomDeaths++;this.p.x=40;}
    };
    return game;
  };
  const source=make(0),rec=new SV.ReplayRecorder(source);
  for(let i=0;i<150;i++)rec.tick(source,{right:true});
  const report=SV.buildPlaytestCoverage(JSON.stringify(rec.finish(10)),10,make);
  assert.equal(report.eventCounts.find(x=>x.event==='death').count,1);
  assert.ok(report.flags.includes('death'));
  assert.equal(report.eventCounts.find(x=>x.event==='death').firstFrame,60);
});
test('coverage builder refuses nonfinite coordinate readings',()=>{
  const source=miniGame(0),rec=new SV.ReplayRecorder(source);
  for(let i=0;i<120;i++)rec.tick(source,{right:true});
  const tape=rec.finish(10);
  const make=level=>{
    const game=miniGame(level),step=game.step;
    game.step=function(input,dt){step.call(this,input,dt);if(this.roomElapsed>0)this.p.x=Infinity;};
    return game;
  };
  assert.throws(()=>SV.buildPlaytestCoverage(JSON.stringify(tape),10,make),
    /Corrupt gameplay state observed/);
});
test('the portfolio preserves explicitly omitted mechanics rather than inventing success',()=>{
  const a=portfolioBuild(portfolioCases([0,0]),
    n=>Object.assign(miniGame(n),{room:fixture()}));
  const room=a.perRoom[0];
  assert.equal(room.eventTotals.find(x=>x.event==='gate-open').count,0);
  assert.equal(room.eventTotals.find(x=>x.event==='relay').runs,0);
  assert.ok(room.targetsAlwaysMissed.some(x=>x.kind==='fragment'&&x.id==='1'));
  assert.match(SV.describePlaytestPortfolio(a),/not automatically defects/);
});

test('portfolio can aggregate the maximum supported forty small recordings',()=>{
  const original=comparisonTape(120,0);
  const cases=Array.from({length:40},(_,index)=>({
    id:`recording-${index+1}`,label:`Trace ${index+1}`,replay:copy(original)
  }));
  const report=portfolioBuild(cases);
  assert.equal(report.recordings,40);
  assert.equal(report.perRoom[0].attempts,40);
  assert.equal(report.frames,4800);
  assert.equal(report.perRoom[0].phaseRuns[0],40);
  assert.equal(report.cases.length,40);
});
test('portfolio rejects malformed replay format before attempting to run a game',()=>{
  const cases=portfolioCases([0]);
  cases[0].replay.schema=99;
  let called=false;
  assert.throws(()=>portfolioBuild(cases,()=>{called=true;return miniGame();}),/format or version/);
  assert.equal(called,false);
});
test('portfolio rejects a wrong initial state rather than trusting a replay checksum',()=>{
  const cases=portfolioCases([0]);
  assert.throws(()=>portfolioBuild(cases,room=>{
    const game=miniGame(room);game.p.x+=3;return game;
  }),/Replay diverged on frame 0/);
});
test('portfolio preserves independent chronological case order when room grouping changes',()=>{
  const cases=portfolioCases([2,0,2,1,0,1]);
  const report=portfolioBuild(cases);
  assert.deepEqual(copy(report.cases.map(x=>x.room)),[2,0,2,1,0,1]);
  assert.deepEqual(copy(report.perRoom.map(x=>x.room)),[0,1,2]);
  assert.deepEqual(copy(report.perRoom[0].cases),['trial-2','trial-5']);
  assert.deepEqual(copy(report.perRoom[1].cases),['trial-4','trial-6']);
  assert.deepEqual(copy(report.perRoom[2].cases),['trial-1','trial-3']);
});
test('portfolio sample names are for reporting; they do not change the physics digest',()=>{
  const cases=portfolioCases([0,0]);
  const a=portfolioBuild(cases);
  cases[0].label='Different human label';
  const b=portfolioBuild(cases);
  assert.equal(a.digest,b.digest);
  assert.notEqual(a.cases[0].label,b.cases[0].label);
  assert.deepEqual(copy(a.perRoom),copy(b.perRoom));
});
test('coverage observation counters exclude opposing directions from idle time',()=>{
  const state=miniGame(),rec=new SV.ReplayRecorder(state);
  for(let i=0;i<180;i++)rec.tick(state,{left:i<100,right:i<100});
  const report=SV.buildPlaytestCoverage(JSON.stringify(rec.finish(10)),10,n=>miniGame(n));
  assert.equal(report.simultaneousDirections,100);
  assert.equal(report.movementFrames,100);
  assert.equal(report.idleFrames,80);
  assert.equal(report.phaseFrames[0],180);
});
test('coverage counts echoed action edges even when the engine does not support the mechanic',()=>{
  const state=miniGame(),rec=new SV.ReplayRecorder(state);
  for(let i=0;i<150;i++)rec.tick(state,{echo:i<15||i>=40&&i<60});
  const report=SV.buildPlaytestCoverage(JSON.stringify(rec.finish(10)),10,n=>miniGame(n));
  assert.equal(report.echoPresses,2);
  assert.equal(report.eventCounts.find(x=>x.event==='echo-set').count,1);
  assert.equal(report.eventCounts.find(x=>x.event==='echo-recall').count,1);
});
test('coverage comparisons are independent of phase percentages when one sample has no movement',()=>{
  const fast=coverageFrom(360,0),still=coverageFrom(360,2);
  const change=SV.comparePlaytestCoverage(still,fast);
  assert.equal(change.beforeFrames,360);
  assert.equal(change.afterFrames,360);
  assert.ok(change.phaseShareChange[1]<0);
  assert.ok(change.phaseShareChange[0]>0);
  assert.equal(change.phaseShareChange.reduce((a,b)=>a+b,0),0);
});
test('portfolio report contains a non-cryptographic reproducibility fingerprint',()=>{
  const a=portfolioBuild(portfolioCases([0,1,0]));
  const b=portfolioBuild(portfolioCases([0,1,0]));
  assert.match(a.digest,/^[0-9a-f]{8}$/);
  assert.equal(a.digest,b.digest);
  assert.ok(a.notes.some(x=>x.includes('Multiple recordings from one player')));
});
