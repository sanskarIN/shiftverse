'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process'),cwd=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-divergence-'));
try{
 const output=path.join(tmp,'divergence.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
 'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
 'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-campaign.ts','src/workshop-observation.ts','src/workshop-divergence.ts',
 '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output],{cwd});
 const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(output,'utf8'),c);const S=c.SV,copy=v=>JSON.parse(JSON.stringify(v));
 const room=()=>copy(S.makeWorkshopRoom('Comparison Room'));
 const summary=(details={})=>({stage:'playing',elapsed:.1,frames:1,shifts:0,deaths:0,collected:0,remaining:2,synchronized:0,outstanding:0,
 reality:0,event:'',gateStatus:[],player:{x:72,y:466,w:26,h:34},...details});
 const observation=(len=30)=>{const o=new S.WorkshopObservation('Comparison Room');
  const start=summary({frames:0,elapsed:0});o.begin(start);
  for(let i=1;i<=len;i++)o.record({right:true},summary({frames:i,elapsed:i/120,player:{x:72+i*3,y:466,w:26,h:34}}));
  return o.export();};
 const engine=(variant='same')=>level=>({level,room:{},p:{x:72,y:466,w:26,h:34},vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,shifts:0,roomShifts:0,
 deaths:0,roomDeaths:0,reality:0,status:'playing',event:'',collected:new Set(),relays:new Set(),echo:null,results:[],grounded:true,cooldown:0,complete:false,
 reset(){this.p={...this.room.spawn,w:26,h:34};this.event='restart';this.status='playing';},
 restart(){this.deaths++;this.roomDeaths++;this.reset();},
 step(input,dt){this.event='';this.elapsed+=dt;this.roomElapsed+=dt;this.clock+=dt;
  this.p.x=Math.max(0,Math.min(934,this.p.x+(input.right?3:input.left?-3:0)));
  if(variant==='depends-on-shard')this.p.x+=this.room.shards[0].x>220?1:0;
  if(variant==='depends-on-exit'&&this.p.x>this.room.exit.x-100){this.status='won';this.event='win';}
 },gateOpen(){return true;}});
 const options=(variant='same')=>({createGame:engine(variant),campaignSize:10,maxFrames:7200});
 const config=(options={})=>({tolerance:.001,maxFrames:1200,checkpointEvery:5,stopOnFirst:false,...options});
 const run=(a=room(),b=room(),conf=config(),engineMode='same')=>new S.WorkshopDivergenceSession(a,b,observation(),conf,options(engineMode));
 test('compare equal state returns no difference',()=>assert.equal(S.compareWorkshopState(summary(),summary(),1).length,0));
 test('position difference identified',()=>assert.equal(S.compareWorkshopState(summary(),summary({player:{x:90,y:466,w:26,h:34}}),1)[0].field,'position'));
 test('position tolerance suppresses tiny drift',()=>assert.equal(S.compareWorkshopState(summary(),summary({player:{x:72.0002,y:466,w:26,h:34}}),1).length,0));
 test('position NaN is detected',()=>assert.equal(S.compareWorkshopState(summary(),summary({player:{x:NaN,y:466,w:26,h:34}}),1)[0].field,'position'));
 test('phase difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({reality:2}),1).some(x=>x.field==='reality')));
 test('fragment count difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({collected:1}),1).some(x=>x.field==='objectives')));
 test('remaining objectives difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({remaining:1}),1).some(x=>x.field==='objectives')));
 test('relay count difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({synchronized:1}),1).some(x=>x.field==='objectives')));
 test('outstanding relay count difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({outstanding:1}),1).some(x=>x.field==='objectives')));
 test('fault count difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({deaths:1}),1).some(x=>x.field==='faults')));
 test('shift count difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({shifts:1}),1).some(x=>x.field==='shifts')));
 test('gate status difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({gateStatus:[{id:'a',open:false}]}),1).some(x=>x.field==='gates')));
 test('gate ordering does not count as difference',()=>{const a=summary({gateStatus:[{id:'a',open:true},{id:'b',open:false}]}),b=summary({gateStatus:[{id:'b',open:false},{id:'a',open:true}]});assert.equal(S.compareWorkshopState(a,b,1).length,0);});
 test('stage difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({stage:'won'}),1).some(x=>x.field==='stage')));
 test('elapsed time difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({elapsed:.5}),1).some(x=>x.field==='time')));
 test('event difference identified',()=>assert.ok(S.compareWorkshopState(summary(),summary({event:'death'}),1).some(x=>x.field==='event')));
 test('same-stage event difference labeled expected',()=>assert.equal(S.compareWorkshopState(summary(),summary({event:'jump'}),1).find(x=>x.field==='event').severity,'expected'));
 test('different-stage event difference labeled review',()=>assert.equal(S.compareWorkshopState(summary(),summary({stage:'won',event:'win'}),1).find(x=>x.field==='event').severity,'review'));
 test('invalid frame rejected',()=>assert.throws(()=>S.compareWorkshopState(summary(),summary(),-1),/Invalid divergence/));
 test('negative tolerance rejected',()=>assert.throws(()=>S.compareWorkshopState(summary(),summary(),1,-1),/Invalid divergence/));
 test('nonfinite tolerance rejected',()=>assert.throws(()=>S.compareWorkshopState(summary(),summary(),1,NaN),/Invalid divergence/));
 test('tolerance above max rejected',()=>assert.throws(()=>S.compareWorkshopState(summary(),summary(),1,101),/Invalid divergence/));
 test('session starts at frame zero',()=>assert.equal(run().frame,0));
 test('session starts unfinished',()=>assert.equal(run().done,false));
 test('session initial report includes source names',()=>assert.equal(run().report().roomBefore,'Comparison Room'));
 test('session initial checkpoint saved',()=>assert.equal(run().report().checkpoints.length,1));
 test('same rooms with same engine run deterministically',()=>{const r=run();while(!r.done)r.advance(120);assert.equal(r.report().firstDifference,null);});
 test('same rooms reach expected frame count',()=>{const r=run();while(!r.done)r.advance(120);assert.equal(r.report().frames,30);});
 test('same rooms have identical checkpoint hashes',()=>{const r=run();while(!r.done)r.advance(120);assert.ok(r.report().checkpoints.every(x=>x.same));});
 test('same rooms emit zero differences',()=>{const r=run();while(!r.done)r.advance(120);assert.equal(r.report().differences.length,0);});
 test('small work budget advances exactly one',()=>{const r=run();r.advance(1);assert.equal(r.frame,1);});
 test('work budget acts as upper bound',()=>{const r=run();r.advance(5);assert.equal(r.frame,5);});
 test('subsequent advance resumes frame index',()=>{const r=run();r.advance(3);r.advance(2);assert.equal(r.frame,5);});
 test('bad work budget rejected',()=>assert.throws(()=>run().advance(0),/budget/));
 test('work budget above 1200 rejected',()=>assert.throws(()=>run().advance(1201),/budget/));
 test('invalid maxFrames rejected',()=>assert.throws(()=>run(room(),room(),config({maxFrames:0})),/Invalid bounded/));
 test('invalid checkpoint interval rejected',()=>assert.throws(()=>run(room(),room(),config({checkpointEvery:0})),/Invalid bounded/));
 test('invalid stopOnFirst rejected',()=>assert.throws(()=>run(room(),room(),config({stopOnFirst:'yes'})),/Invalid bounded/));
 test('frame cap stops even when input remains',()=>{const r=run(room(),room(),config({maxFrames:4}));r.advance(120);assert.equal(r.frame,4);});
 test('room mutation during simulation does not affect sandbox input',()=>{const a=room(),b=room(),r=run(a,b);b.shards[0].x=300;r.advance(1);assert.equal(r.frame,1);});
 test('source mutation is reported in audit',()=>{const a=room(),b=room(),r=run(a,b);b.shards[0].x=300;assert.equal(r.report().originalRoomUnchanged,false);});
 test('unchanged originals reported correctly',()=>assert.equal(run().report().originalRoomUnchanged,true));
 test('recorded evidence mismatched room rejected',()=>{const a=room();a.name='Other';assert.throws(()=>new S.WorkshopDivergenceSession(a,room(),observation(),config(),options()),/different baseline room/);});
 test('invalid target room rejected',()=>{const b=room();b.exit.w=-1;assert.throws(()=>run(room(),b),/invalid room/);});
 test('intentionally different room geometry can cause divergence',()=>{const a=room(),b=room();b.shards[0].x=250;const r=run(a,b,config(),'depends-on-shard');r.advance(120);assert.equal(r.report().firstDifference,1);});
 test('stopOnFirst terminates on first difference',()=>{const a=room(),b=room();b.shards[0].x=250;const r=run(a,b,config({stopOnFirst:true}),'depends-on-shard');r.advance(120);assert.equal(r.frame,1);});
 test('without stopOnFirst collects multiple comparisons',()=>{const a=room(),b=room();b.shards[0].x=250;const r=run(a,b,config(),'depends-on-shard');r.advance(120);assert.ok(r.report().counts.position>=30);});
 test('periodic checkpoints bounded by interval',()=>{const r=run();r.advance(12);assert.equal(r.report().checkpoints.length,3);});
 test('checkpoint hashes are deterministic for same replay',()=>{const a=run(),b=run();a.advance(5);b.advance(5);assert.deepEqual(copy(a.report().checkpoints),copy(b.report().checkpoints));});
 test('reported first difference remains stable',()=>{const a=room(),b=room();b.shards[0].x=250;const r=run(a,b,config(),'depends-on-shard');r.advance(5);r.advance(5);assert.equal(r.report().firstDifference,1);});
 test('serialized report format roundtrips',()=>{const r=run();r.advance(5);assert.equal(JSON.parse(r.export()).format,S.WORKSHOP_DIVERGENCE_FORMAT);});
 test('report exports complete notes',()=>assert.match(run().export(),/independent, disposable/));
 test('report explicitly avoids solution claims',()=>assert.match(S.workshopDivergenceText(run().report()),/recorded frames/));
 test('report data detached from mutable session',()=>{const r=run(),a=r.report();a.checkpoints[0].left='bad';assert.notEqual(r.report().checkpoints[0].left,'bad');});
 test('dispose terminates session',()=>{const r=run();r.dispose();assert.equal(r.done,true);});
 test('disposed runner does not advance',()=>{const r=run();r.dispose();r.advance(10);assert.equal(r.frame,0);});
 test('does not mutate canonical original rooms',()=>{const a=room(),b=room(),snapshotA=copy(a),snapshotB=copy(b),r=run(a,b);r.advance(20);assert.deepEqual(a,snapshotA);assert.deepEqual(b,snapshotB);});
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
