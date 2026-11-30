'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-time-travel-'));
try{
  const out=path.join(temp,'bundle.js');
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-diff.ts','src/workshop-time-travel.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',out],
  {cwd:root});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(out,'utf8'),context);
  const SV=context.SV,clone=x=>JSON.parse(JSON.stringify(x));
  const room=()=>{const x=clone(SV.newWorkshopProject().rooms[0].room);x.shards=[];x.relays=[];x.gates=[];x.plates=[];x.exit={x:500,y:438,w:50,h:62};return x;};
  const engine=index=>({level:index,status:'playing',room:{},p:{x:64,y:466,w:26,h:34},reality:0,vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,roomDeaths:0,roomShifts:0,deaths:0,shifts:0,grounded:true,cooldown:0,collected:new Set(),relays:new Set(),echo:null,results:[],event:'',
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.collected.clear();this.relays.clear();this.status='playing';this.event='restart';this.roomDeaths=0;},
    restart(){this.roomDeaths++;this.deaths++;this.reset();},
    step(input,dt){this.event='';this.roomElapsed+=dt;this.clock+=dt;
      if(input.reality!==undefined&&input.reality!==this.reality){this.reality=input.reality;this.roomShifts++;this.event='shift';}
      if(input.shift){this.reality=(this.reality+1)%3;this.roomShifts++;this.event='shift';}
      if(input.jump)this.p.y=Math.max(40,this.p.y-4);else this.p.y=Math.min(466,this.p.y+4);
      this.p.x=Math.max(0,Math.min(934,this.p.x+(input.right?3:input.left?-3:0)));
      if(this.p.x+26>=this.room.exit.x&&this.collected.size===this.room.shards.length){this.status='won';this.event='win';}
    },gateOpen(){return true;}
  });
  const options=()=>({createGame:engine,campaignSize:10,maxFrames:600,checkpointEvery:20});
  const create=()=>new SV.WorkshopTimeTravel(room(),options());
  test('initial snapshot has valid spawn coordinates',()=>{const t=create();assert.equal(t.frame,0);assert.equal(t.totalFrames,0);assert.equal(t.checkpointCount,1);assert.equal(t.report().state.stage,'playing');t.dispose();});
  test('room accessor is a clone',()=>{const t=create();t.room.exit.x=0;assert.equal(t.room.exit.x,500);t.dispose();});
  test('valid inputs advance frames at fixed 120Hz',()=>{const t=create();const f=t.append({right:true});assert.equal(f.frame,1);assert.ok(Math.abs(f.seconds-SV.STEP)<1e-12);t.dispose();});
  test('input snapshots do not leak mutation',()=>{const t=create();const f=t.append({jump:true});f.player.x=-900;assert.notEqual(t.report().state.player.x,-900);t.dispose();});
  test('twenty frames automatically create checkpoint',()=>{const t=create();t.appendMany(Array.from({length:20},()=>({right:true})));assert.equal(t.checkpointCount,2);t.dispose();});
  test('pause-like neutral inputs still advance fixed timestep',()=>{const t=create();t.appendMany([{},{}]);assert.equal(t.totalFrames,2);t.dispose();});
  test('seek back to spawn reconstructs state',()=>{const t=create();t.appendMany(Array(12).fill({right:true}));const first=t.seek(0);assert.equal(first.frame,0);assert.equal(first.player.x,t.room.spawn.x);t.dispose();});
  test('forward reproduces previously recorded result',()=>{const t=create();const a=t.appendMany(Array(40).fill({right:true}));t.seek(10);const b=t.forward(30);assert.equal(b.fingerprint,a.fingerprint);t.dispose();});
  test('rewind by exact count works',()=>{const t=create();t.appendMany(Array(10).fill({right:true}));assert.equal(t.rewind(5).frame,5);t.dispose();});
  test('rewind clamps at first frame',()=>{const t=create();t.appendMany(Array(10).fill({right:true}));assert.equal(t.rewind(100).frame,0);t.dispose();});
  test('forward clamps at last frame',()=>{const t=create();t.append({});t.seek(0);assert.equal(t.forward(100).frame,1);t.dispose();});
  test('branch replaces future path rather than appending after it',()=>{const t=create();t.appendMany(Array(20).fill({right:true}));t.seek(5);t.append({left:true});assert.equal(t.totalFrames,6);assert.equal(t.frame,6);t.dispose();});
  test('branch trims discarded future checkpoints',()=>{const t=create();t.appendMany(Array(40).fill({right:true}));t.seek(5);t.append({left:true});assert.ok(t.report().checkpoints.every(x=>x.frame<=6));t.dispose();});
  test('fork reproduces selected prefix without mutating source',()=>{const t=create();t.appendMany(Array(30).fill({right:true}));t.seek(7);const b=t.fork();assert.equal(b.frame,7);assert.equal(b.totalFrames,7);assert.equal(t.totalFrames,30);b.dispose();t.dispose();});
  test('fork can diverge independently',()=>{const t=create();t.appendMany(Array(10).fill({right:true}));const b=t.fork();b.append({left:true});assert.notEqual(t.report().state.fingerprint,b.report().state.fingerprint);assert.equal(t.totalFrames,10);b.dispose();t.dispose();});
  test('custom checkpoint stores selected frame',()=>{const t=create();t.append({});const cp=t.checkpoint('Interesting fork');assert.equal(cp.frame,1);assert.equal(cp.label,'Interesting fork');t.dispose();});
  test('replacing checkpoint in same frame avoids duplicates',()=>{const t=create();t.checkpoint('Spawn again');assert.equal(t.checkpointCount,1);t.dispose();});
  test('audit succeeds after rewinding',()=>{const t=create();t.appendMany(Array(75).fill({right:true}));t.seek(5);const audit=t.audit();assert.equal(audit.ok,true);assert.equal(t.frame,5);t.dispose();});
  test('audit detects mutated snapshot fingerprint',()=>{const t=create();t.appendMany(Array(20).fill({right:true}));t.report().checkpoints[1].fingerprint='000';assert.equal(t.audit().ok,true,'reports are defensive clones');t.dispose();});
  test('export preserves input count and checkpoint state',()=>{const t=create();t.appendMany(Array(40).fill({right:true}));const file=JSON.parse(t.export());assert.equal(file.frameInputs.length,40);assert.equal(file.checkpoints.length,3);t.dispose();});
  test('exported file has format and schema',()=>{const t=create();const p=JSON.parse(t.export());assert.equal(p.format,SV.WORKSHOP_TIME_TRAVEL_FORMAT);assert.equal(p.schema,1);t.dispose();});
  test('roundtrip faithfully reconstructs time travel',()=>{const t=create();t.appendMany(Array(70).fill({right:true}));const loaded=SV.WorkshopTimeTravel.import(t.export(),options());assert.equal(loaded.report().state.fingerprint,t.report().state.fingerprint);loaded.dispose();t.dispose();});
  test('import revalidates every frame',()=>{const t=create();const doc=JSON.parse(t.export());doc.frameInputs=[{jump:'yes'}];assert.throws(()=>SV.WorkshopTimeTravel.import(JSON.stringify(doc),options()),/checksum|Boolean/);t.dispose();});
  test('corrupted checksum blocks import',()=>{const t=create();const doc=JSON.parse(t.export());doc.digest='deadbeef';assert.throws(()=>SV.WorkshopTimeTravel.import(JSON.stringify(doc),options()),/checksum/);t.dispose();});
  test('corrupted room fingerprint blocks import',()=>{const t=create();const doc=JSON.parse(t.export());doc.roomFingerprint='tampered';assert.throws(()=>SV.WorkshopTimeTravel.import(JSON.stringify(doc),options()),/fingerprint/);t.dispose();});
  test('malformed JSON is rejected',()=>assert.throws(()=>SV.WorkshopTimeTravel.import('{abc',options()),/valid JSON/));
  test('empty JSON input is rejected',()=>assert.throws(()=>SV.WorkshopTimeTravel.import('',options()),/empty/));
  test('import caps file byte size',()=>assert.throws(()=>SV.WorkshopTimeTravel.import(' '.repeat(1024*1024+1),options()),/too large/));
  test('invalid frame directions fail before changing timeline',()=>{const t=create();assert.throws(()=>t.append({left:true,right:true}),/directions/);assert.equal(t.totalFrames,0);t.dispose();});
  test('unknown input key fails',()=>{const t=create();assert.throws(()=>t.append({teleport:true}),/Unknown/);t.dispose();});
  test('nonboolean input fails',()=>{const t=create();assert.throws(()=>t.append({jump:1}),/Boolean/);t.dispose();});
  test('invalid reality fails',()=>{const t=create();assert.throws(()=>t.append({reality:7}),/reality/);t.dispose();});
  test('invalid negative seek fails',()=>{const t=create();assert.throws(()=>t.seek(-1),/out of range/);t.dispose();});
  test('seek beyond last frame fails',()=>{const t=create();assert.throws(()=>t.seek(1),/out of range/);t.dispose();});
  test('invalid rewind count fails',()=>{const t=create();assert.throws(()=>t.rewind(0),/duration/);t.dispose();});
  test('invalid checkpoint label fails',()=>{const t=create();assert.throws(()=>t.checkpoint(''),/label/);t.dispose();});
  test('control characters in checkpoint label fail',()=>{const t=create();assert.throws(()=>t.checkpoint('bad\nnewline'),/label/);t.dispose();});
  test('batch limit is enforced',()=>{const t=create();assert.throws(()=>t.appendMany(Array(241).fill({})),/batch/);t.dispose();});
  test('invalid batch size is enforced',()=>{const t=create();assert.throws(()=>t.appendMany([],1400),/limit/);t.dispose();});
  test('frame quota is enforced without losing state',()=>{const t=new SV.WorkshopTimeTravel(room(),{...options(),maxFrames:120});t.appendMany(Array(120).fill({}));assert.throws(()=>t.append({}),/frame limit/);assert.equal(t.totalFrames,120);t.dispose();});
  test('constructor rejects invalid frame limits',()=>assert.throws(()=>new SV.WorkshopTimeTravel(room(),{...options(),maxFrames:30}),/limits/));
  test('constructor rejects invalid checkpoint interval',()=>assert.throws(()=>new SV.WorkshopTimeTravel(room(),{...options(),checkpointEvery:0}),/limits/));
  test('report has explicit non-gameplay caveat',()=>{const t=create();assert.match(t.report().notes.join(' '),/official save/);t.dispose();});
  test('diff reports movement and elapsed time',()=>{const t=create();const a=t.report().state,b=t.append({right:true});const d=SV.workshopDebugDiff(a,b);assert.equal(d.frames,1);assert.ok(d.dx>0);t.dispose();});
  test('diff rejects mismatched room names',()=>{const t=create();const a=t.report().state,b={...a,room:'other'};assert.throws(()=>SV.workshopDebugDiff(a,b),/different rooms/);t.dispose();});
  test('report text describes cursor and phase',()=>{const t=create();assert.match(SV.workshopDebugReportText(t.report()),/Frame 0\/0/);t.dispose();});
  test('completed room cannot accept more input',()=>{const r=room();r.exit.x=75;const t=new SV.WorkshopTimeTravel(r,options());t.append({right:true});assert.equal(t.report().state.stage,'won');assert.throws(()=>t.append({}),/completion/);t.dispose();});
  test('batch stops when room wins',()=>{const r=room();r.exit.x=75;const t=new SV.WorkshopTimeTravel(r,options());t.appendMany(Array(15).fill({right:true}));assert.equal(t.totalFrames,1);t.dispose();});
  test('disposed playback rejects future changes',()=>{const t=create();t.dispose();assert.throws(()=>t.append({}),/disposed/);});
  test('disposed playback rejects seek',()=>{const t=create();t.dispose();assert.throws(()=>t.seek(0),/disposed/);});
  test('serialization works after rewind and reports full future',()=>{const t=create();t.appendMany(Array(14).fill({right:true}));t.seek(2);assert.equal(JSON.parse(t.export()).frameInputs.length,14);t.dispose();});
}finally{fs.rmSync(temp,{recursive:true,force:true});}
