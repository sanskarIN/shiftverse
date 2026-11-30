'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-stress-'));
try{
  const js=path.join(tmp,'stress.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-stress.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',js],{cwd:root});
  const scope={};vm.createContext(scope);vm.runInContext(fs.readFileSync(js,'utf8'),scope);const S=scope.SV,cp=v=>JSON.parse(JSON.stringify(v));
  const room=()=>{const r=cp(S.newWorkshopProject().rooms[0].room);r.shards=[];r.relays=[];r.gates=[];r.plates=[];r.exit={x:850,y:438,w:52,h:62};return r;};
  const engine=(mode='healthy')=>(index)=>({level:index,status:'playing',room:{},p:{x:64,y:466,w:26,h:34},reality:0,
    vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,roomDeaths:0,roomShifts:0,deaths:0,shifts:0,
    grounded:true,cooldown:0,collected:new Set(),relays:new Set(),echo:null,results:[],event:'',
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.status='playing';this.event='restart';},
    restart(){this.deaths++;this.roomDeaths++;this.reset();},
    step(input,dt){this.event='';this.elapsed+=dt;this.roomElapsed+=dt;this.clock+=dt;
      this.p.x=Math.max(0,Math.min(934,this.p.x+(input.right?4:input.left?-4:0)));
      if(input.jump){this.event='jump';this.p.y=Math.max(40,this.p.y-2);}else this.p.y=Math.min(466,this.p.y+2);
      if(input.reality!==undefined){this.reality=input.reality;this.shifts++;this.roomShifts++;this.event='shift';}
      if(input.shift){this.reality=(this.reality+1)%3;this.shifts++;this.roomShifts++;this.event='shift';}
      if(mode==='negative-x'&&input.jump)this.p.x=-3;
      if(mode==='nonfinite'&&input.jump)this.p.y=NaN;
      if(mode==='bad-reality'&&input.jump)this.reality=17;
      if(mode==='bad-counter'&&input.jump)this.deaths=-1;
      if(mode==='reverse-time'&&input.jump)this.clock=-1;
      if(mode==='unexpected-relay'&&input.jump)this.relays.add('missing');
      if(mode==='invalid-fragment'&&input.jump)this.collected.add(999);
      if(mode==='invalid-echo'&&input.echo)this.echo={body:{x:NaN,y:0,w:26,h:34},reality:0};
      if(mode==='throw'&&input.jump)throw new Error('engine explosion');
      if(mode==='win-early'&&this.p.x>100){this.status='won';this.event='win';}
    },gateOpen(){return true;}
  });
  const options=(mode='healthy')=>({createGame:engine(mode),campaignSize:10,maxFrames:7200});
  const config=(seed=42,frames=120,extra={})=>({seed,frames,allowEcho:true,allowShift:true,
    allowJump:true,moveBias:.7,idleBias:.2,...extra});
  const cases=(mode='healthy',inputs=[{jump:true}])=>S.runWorkshopStressCase(room(),inputs,options(mode),22);
  test('input grammar returns exactly requested deterministic count',()=>{const a=S.generateWorkshopStressInputs(config());assert.equal(a.length,120);});
  test('same seed creates exact same input frames',()=>assert.deepEqual(cp(S.generateWorkshopStressInputs(config())),cp(S.generateWorkshopStressInputs(config()))));
  test('different seed changes input sequence',()=>assert.notDeepEqual(cp(S.generateWorkshopStressInputs(config(42))),cp(S.generateWorkshopStressInputs(config(43)))));
  test('generated input set avoids contradictory directions',()=>assert.ok(S.generateWorkshopStressInputs(config()).every(x=>!(x.left&&x.right))));
  test('disabled jumps generate no jump inputs',()=>assert.ok(S.generateWorkshopStressInputs(config(20,500,{allowJump:false})).every(x=>!x.jump)));
  test('disabled shifting generates no phase input',()=>assert.ok(S.generateWorkshopStressInputs(config(20,500,{allowShift:false})).every(x=>x.reality===undefined&&!x.shift)));
  test('disabled echo generates no echo inputs',()=>assert.ok(S.generateWorkshopStressInputs(config(20,500,{allowEcho:false})).every(x=>!x.echo)));
  test('idle only generated frames have no horizontal movement',()=>assert.ok(S.generateWorkshopStressInputs(config(12,80,{moveBias:0,idleBias:1})).every(x=>!x.left&&!x.right)));
  test('seed zero is supported',()=>assert.equal(S.generateWorkshopStressInputs(config(0,3)).length,3));
  test('maximum unsigned seed is supported',()=>assert.equal(S.generateWorkshopStressInputs(config(0xffffffff,3)).length,3));
  test('negative seed rejected',()=>assert.throws(()=>S.generateWorkshopStressInputs(config(-1)),/Invalid/));
  test('invalid frame count rejected',()=>assert.throws(()=>S.generateWorkshopStressInputs(config(0,0)),/Invalid/));
  test('invalid frame quota rejected',()=>assert.throws(()=>S.generateWorkshopStressInputs(config(0,7201)),/Invalid/));
  test('nonboolean echo mode rejected',()=>assert.throws(()=>S.generateWorkshopStressInputs(config(0,12,{allowEcho:'yes'})),/Invalid/));
  test('invalid probability rejected',()=>assert.throws(()=>S.generateWorkshopStressInputs(config(0,12,{moveBias:1.5})),/Invalid/));
  test('probabilities exceeding one rejected',()=>assert.throws(()=>S.generateWorkshopStressInputs(config(0,12,{moveBias:.8,idleBias:.5})),/Invalid/));
  test('healthy case passes invariant checks',()=>{const result=cases();assert.equal(result.status,'passed');assert.equal(result.violation,null);});
  test('valid movement advances fixed timestep count',()=>{const result=cases('healthy',Array(30).fill({right:true}));assert.equal(result.frames,30);});
  test('healthy runner reports bounded horizontal position',()=>{const result=cases('healthy',Array(300).fill({right:true}));assert.ok(result.maxX<=934);});
  test('healthy run without winning is not proof of impossibility',()=>assert.match(cases().notes.join(' '),/does not prove/));
  test('unexpected player x below zero caught',()=>{const r=cases('negative-x');assert.equal(r.violation.code,'horizontal-bounds');});
  test('NaN player coordinate caught and serialized as text',()=>{const r=cases('nonfinite');assert.equal(r.violation.code,'nonfinite-player');
    assert.equal(r.violation.player.y,'NaN');});
  test('invalid reality caught',()=>assert.equal(cases('bad-reality').violation.code,'reality-range'));
  test('negative counter caught',()=>assert.equal(cases('bad-counter').violation.code,'negative-counter'));
  test('invalid fragment index caught',()=>assert.equal(cases('invalid-fragment').violation.code,'invalid-fragment-index'));
  test('unknown relay caught',()=>assert.equal(cases('unexpected-relay').violation.code,'unknown-relay'));
  test('invalid echo geometry caught',()=>assert.equal(cases('invalid-echo',[{echo:true}]).violation.code,'invalid-echo'));
  test('reverse machine clock caught as invalid numeric state',()=>{const r=cases('reverse-time');assert.equal(r.violation.code,'state-inconsistency');});
  test('engine exception converted into a reproducible violation',()=>{const r=cases('throw');assert.equal(r.violation.code,'simulation-exception');});
  test('engine exception report includes a short error description',()=>assert.match(cases('throw').violation.message,/engine explosion/));
  test('witness always starts with current room name',()=>{const r=cases('negative-x');assert.equal(r.witness.room,room().name);});
  test('invariant violation witness contains all frames until failure',()=>{const r=cases('negative-x',[{}, {},{jump:true},{}]);assert.equal(r.witness.inputs.length,3);});
  test('failure witness checksum is stable across repetitions',()=>{const a=cases('negative-x'),b=cases('negative-x');assert.equal(a.witness.digest,b.witness.digest);});
  test('failure witness verifies under same engine',()=>{const r=cases('negative-x');
    assert.equal(S.verifyWorkshopStressWitness(room(),r.witness,options('negative-x')).verified,true);});
  test('failure witness fails to reproduce under fixed engine',()=>{const r=cases('negative-x');
    assert.equal(S.verifyWorkshopStressWitness(room(),r.witness,options('healthy')).verified,false);});
  test('witness from another room cannot be verified',()=>{const r=cases('negative-x');const other=room();other.name='Other';
    assert.throws(()=>S.verifyWorkshopStressWitness(other,r.witness,options('negative-x')),/metadata/);});
  test('tampered input digest cannot pass verification',()=>{const r=cases('negative-x');r.witness.inputs[0]={};
    assert.throws(()=>S.verifyWorkshopStressWitness(room(),r.witness,options('negative-x')),/checksum/);});
  test('witness exports as versioned JSON',()=>{const r=cases('negative-x');const d=JSON.parse(S.encodeWorkshopStressWitness(r.witness));
    assert.equal(d.format,S.WORKSHOP_STRESS_FORMAT);assert.equal(d.schema,1);});
  test('witness export and import preserve checksums',()=>{const r=cases('negative-x'),s=S.decodeWorkshopStressWitness(S.encodeWorkshopStressWitness(r.witness));
    assert.deepEqual(cp(s),cp(r.witness));});
  test('nonfinite failure survives JSON roundtrip',()=>{const r=cases('nonfinite');
    const file=S.encodeWorkshopStressWitness(r.witness),loaded=S.decodeWorkshopStressWitness(file);
    assert.equal(loaded.violation.player.y,'NaN');});
  test('malformed witness JSON rejected',()=>assert.throws(()=>S.decodeWorkshopStressWitness('{bad'),/JSON/));
  test('empty witness file rejected',()=>assert.throws(()=>S.decodeWorkshopStressWitness(''),/empty/));
  test('oversize witness file rejected',()=>assert.throws(()=>S.decodeWorkshopStressWitness(' '.repeat(1024*1024+1)),/too large/));
  test('witness checksum tampering rejected',()=>{const r=cases('negative-x');r.witness.digest='BAD';assert.throws(()=>S.encodeWorkshopStressWitness(r.witness),/checksum/);});
  test('invalid injected input control type rejected',()=>assert.throws(()=>cases('healthy',[{jump:'yes'}]),/control/));
  test('unexpected input field rejected',()=>assert.throws(()=>cases('healthy',[{teleport:true}]),/Unexpected/));
  test('contradictory directions rejected',()=>assert.throws(()=>cases('healthy',[{left:true,right:true}]),/conflicting/));
  test('empty input test rejected',()=>assert.throws(()=>cases('healthy',[]),/bounded/));
  test('minimizer verifies initial failure',()=>{const r=cases('negative-x',[{},{jump:true}]);
    const m=S.minimizeWorkshopStressWitness(room(),r.witness,options('negative-x'),10);assert.equal(m.verified,true);});
  test('minimizer removes irrelevant prefix frames',()=>{const r=cases('negative-x',[{},{},{jump:true},{}]);
    const m=S.minimizeWorkshopStressWitness(room(),r.witness,options('negative-x'),30);
    assert.ok(m.removed>=1);assert.equal(m.witness.violation.code,'horizontal-bounds');});
  test('minimizer rejects nonreproducing failure',()=>{const r=cases('negative-x');
    assert.throws(()=>S.minimizeWorkshopStressWitness(room(),r.witness,options('healthy'),10),/nonreproducing/);});
  test('minimizer rejects invalid rerun budget',()=>{const r=cases('negative-x');
    assert.throws(()=>S.minimizeWorkshopStressWitness(room(),r.witness,options('negative-x'),0),/budget/);});
  test('suite starts without attempting any test',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:3,framesPerCase:40});assert.equal(r.attempted,0);});
  test('suite advance executes one bounded case',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:3,framesPerCase:40});
    r.advance();assert.equal(r.attempted,1);});
  test('suite advances no more than remaining case quota',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:2,framesPerCase:40});
    r.advance(5);assert.equal(r.attempted,2);assert.equal(r.complete,true);});
  test('suite rejects more than five synchronous cases',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:8,framesPerCase:40});
    assert.throws(()=>r.advance(6),/1–5/);});
  test('suite summary aggregates count of completed runs',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:3,framesPerCase:40});
    const report=r.advance(3);assert.equal(report.passing+report.failing,3);});
  test('suite reports seeded cases deterministically',()=>{const one=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:4,framesPerCase:50});
    const two=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:4,framesPerCase:50});
    assert.deepEqual(cp(one.advance(4)),cp(two.advance(4)));});
  test('suite never mutates room geometry',()=>{const authored=room(),raw=JSON.stringify(authored),r=new S.WorkshopStressSuite(authored,options(),{seed:11,cases:3,framesPerCase:40});
    r.advance(3);assert.equal(JSON.stringify(authored),raw);});
  test('suite rejects negative seed',()=>assert.throws(()=>new S.WorkshopStressSuite(room(),options(),{seed:-1,cases:2,framesPerCase:40}),/Invalid/));
  test('suite rejects zero cases',()=>assert.throws(()=>new S.WorkshopStressSuite(room(),options(),{seed:10,cases:0,framesPerCase:40}),/Invalid/));
  test('suite rejects zero frames',()=>assert.throws(()=>new S.WorkshopStressSuite(room(),options(),{seed:10,cases:2,framesPerCase:0}),/Invalid/));
  test('suite reports observed failures by code',()=>{const r=new S.WorkshopStressSuite(room(),options('negative-x'),{
    seed:42,cases:15,framesPerCase:200,allowJump:true});r.advance(5);r.advance(5);r.advance(5);
    assert.ok(r.report().failing>0);assert.ok(r.report().violations['horizontal-bounds']>0);});
  test('suite text describes test count and limits',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:2,framesPerCase:40});
    assert.match(S.workshopStressText(r.advance(2)),/Only observed invariant/);});
  test('stress report includes no user identifiers',()=>{const r=new S.WorkshopStressSuite(room(),options(),{seed:42,cases:1,framesPerCase:40});
    assert.doesNotMatch(JSON.stringify(r.advance(1)),/email|username|ip-address/i);});
  for(const mode of ['negative-x','nonfinite','bad-reality','bad-counter','unexpected-relay','invalid-fragment'])
    test(`verified ${mode} repro is deterministic`,()=>{const r=cases(mode);
      assert.equal(S.verifyWorkshopStressWitness(room(),r.witness,options(mode)).verified,true);});
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
