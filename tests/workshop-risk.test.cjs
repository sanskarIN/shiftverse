'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-risk-'));
let S;
try{
 const out=path.join(temp,'risk.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
  'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts',
  'src/workshop-sandbox.ts','src/workshop-observation.ts','src/workshop-regression.ts','src/workshop-risk.ts',
  '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',out],
  {cwd:root});
 const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(out,'utf8'),context);S=context.SV;
}finally{fs.rmSync(temp,{force:true,recursive:true});}
const copy=v=>JSON.parse(JSON.stringify(v));
const room=()=>{const r=S.makeWorkshopRoom('Risk Lab');r.hazards=[{x:200,y:455,w:18,h:38}];
 r.machines=[{x:350,y:300,w:20,h:90,axis:'y',distance:100,period:2.5,phase:0,kind:'laser'}];
 return r;};
const factory=level=>({level,room:null,p:{x:0,y:0,w:26,h:34},vx:0,vy:0,clock:0,
 elapsed:0,roomElapsed:0,shifts:0,roomShifts:0,deaths:0,roomDeaths:0,reality:0,status:'playing',
 event:'',collected:new Set(),relays:new Set(),echo:null,results:[],grounded:true,cooldown:0,complete:false,
 reset(){this.p={...this.room.spawn,w:26,h:34};this.clock=0;this.elapsed=0;
  this.roomElapsed=0;this.deaths=0;this.roomDeaths=0;this.reality=0;this.status='playing';},
 restart(){this.deaths++;this.roomDeaths++;},gateOpen(){return false;},
 step(input,dt){this.event='';this.elapsed+=dt;this.roomElapsed+=dt;
  if(input.reality!==undefined)this.reality=input.reality;
  if(this.reality!==2)this.clock+=dt;
  this.p.x=Math.max(0,Math.min(934,this.p.x+(input.right?3:input.left?-3:0)));
  if(input.jump)this.p.y=420;else this.p.y=466;
  if(this.room.hazards.some(h=>this.p.x+h.w>h.x&&this.p.x<h.x+h.w&&
    this.p.y+34>h.y&&this.p.y<h.y+h.h)){this.deaths++;this.roomDeaths++;this.event='death';}
 }});
const options=()=>({createGame:factory,campaignSize:10,maxFrames:72000});
function recorded(r=room(),inputs=Array(45).fill({right:true})){
 const observable=new S.WorkshopSandbox(r,options());observable.start();
 const initial=observable.summary(),ob=new S.WorkshopObservation(r.name);ob.begin(initial);
 for(const input of inputs)ob.record(input,observable.step(input));
 return ob.export();
}
const run=(r=room(),o=recorded(r),config={})=>{
 const task=new S.WorkshopRiskScanner(r,o,options(),config);
 while(task.state==='running')task.advance(120);
 return task.report();
};
test('hazard bounds require positive rectangle dimensions',()=>{
 assert.throws(()=>S.workshopRiskDistance({x:0,y:0,w:-1,h:3},{x:0,y:0,w:2,h:3}),/bounds/);
});
test('overlapping AABB distance is zero',()=>assert.equal(S.workshopRiskDistance(
 {x:0,y:0,w:5,h:5},{x:2,y:2,w:5,h:5}),0));
test('adjacent AABBs have zero distance',()=>assert.equal(S.workshopRiskDistance(
 {x:0,y:0,w:5,h:5},{x:5,y:0,w:5,h:5}),0));
test('horizontal gap measures exactly',()=>assert.equal(S.workshopRiskDistance(
 {x:0,y:0,w:5,h:5},{x:10,y:0,w:5,h:5}),5));
test('vertical gap measures exactly',()=>assert.equal(S.workshopRiskDistance(
 {x:0,y:0,w:5,h:5},{x:0,y:12,w:5,h:5}),7));
test('diagonal distance uses Euclidean geometry',()=>assert.equal(S.workshopRiskDistance(
 {x:0,y:0,w:5,h:5},{x:8,y:9,w:5,h:5}),5));
test('NaN geometry rejected',()=>assert.throws(()=>S.workshopRiskDistance(
 {x:NaN,y:0,w:1,h:1},{x:3,y:3,w:2,h:2}),/bounds/));
test('review config accepts defaults',()=>assert.equal(S.validateWorkshopRiskConfig().maxFrames,72000));
test('negative critical distance invalid',()=>assert.throws(()=>S.validateWorkshopRiskConfig({critical:-1}),/threshold/));
test('critical greater than near invalid',()=>assert.throws(()=>S.validateWorkshopRiskConfig({critical:50,near:20}),/threshold/));
test('near greater than caution invalid',()=>assert.throws(()=>S.validateWorkshopRiskConfig({near:90,caution:50}),/threshold/));
test('zero sampling stride invalid',()=>assert.throws(()=>S.validateWorkshopRiskConfig({sampleStride:0}),/threshold/));
test('invalid includeGates flag rejected',()=>assert.throws(()=>S.validateWorkshopRiskConfig({includeClosedGates:'no'}),/threshold/));
test('invalid frame limit rejected',()=>assert.throws(()=>S.validateWorkshopRiskConfig({maxFrames:72001}),/threshold/));
test('closed gates included by default',()=>{
 const r=room();r.gates=[{x:130,y:40,w:22,h:460,relay:'a'}];r.relays=[{x:110,y:480,reality:1,id:'a'}];
 const scanner=new S.WorkshopSandbox(r,options());
 const found=S.workshopRiskObjects(r,scanner.game,S.validateWorkshopRiskConfig());
 assert.ok(found.some(s=>s.kind==='closed-gate'));
});
test('open gates excluded',()=>{
 const r=room();r.gates=[{x:130,y:40,w:22,h:460,relay:'a'}];
 const state={reality:0,clock:0,gateOpen:()=>true};
 assert.ok(!S.workshopRiskObjects(r,state,S.validateWorkshopRiskConfig()).some(s=>s.kind==='closed-gate'));
});
test('hazard mask filters by reality',()=>{
 const r=room();r.hazards[0].mask=1;
 const state={reality:1,clock:0,gateOpen:()=>false};
 assert.equal(S.workshopRiskObjects(r,state,S.validateWorkshopRiskConfig()).filter(s=>s.kind==='static-hazard').length,0);
});
test('Chrono laser still returned in frozen location',()=>{
 const r=room(),state={reality:2,clock:0,gateOpen:()=>false};
 assert.ok(S.workshopRiskObjects(r,state,S.validateWorkshopRiskConfig()).some(s=>s.kind==='moving-laser'));
});
test('floor-gap detection disabled by default',()=>{
 const r=room(),state={reality:0,clock:0,gateOpen:()=>false};
 assert.ok(!S.workshopRiskObjects(r,state,S.validateWorkshopRiskConfig()).some(s=>s.kind==='void'));
});
test('floor-gap detection opt-in identifies missing support',()=>{
 const r=room();r.solids=[];const state={reality:0,clock:0,gateOpen:()=>false};
 assert.ok(S.workshopRiskObjects(r,state,S.validateWorkshopRiskConfig({includePlatformGaps:true})).some(s=>s.kind==='void'));
});
test('inverse gravity does not add floor-gap heuristics',()=>{
 const r=room();r.solids=[];const state={reality:1,clock:0,gateOpen:()=>false};
 assert.ok(!S.workshopRiskObjects(r,state,S.validateWorkshopRiskConfig({includePlatformGaps:true})).some(s=>s.kind==='void'));
});
test('reports observed hazard exposure',()=>{
 const r=run();assert.equal(r.overall,'exposure-observed');assert.ok(r.intervals.length>0);
});
test('report includes matching room geometry fingerprint',()=>{
 const r=room(),a=run(r);assert.equal(a.fingerprint,S.workshopRoomFingerprint(r));
});
test('observations agree when replay engine unchanged',()=>assert.equal(run().verifiedAgainstObservation,true));
test('replay reports actual completed frame count',()=>assert.equal(run().frames,45));
test('phase counts sum exactly to frames',()=>{
 const r=run();assert.equal(r.phaseStats.reduce((n,s)=>n+s.frames,0),45);
});
test('risk never modifies room',()=>{
 const r=room(),before=JSON.stringify(r);run(r);assert.equal(JSON.stringify(r),before);
});
test('hazard exposure intervals include frame ranges',()=>{
 const r=run();assert.ok(r.intervals.every(x=>x.from<=x.to&&x.from>=1));
});
test('hazard exposure moments use sampled frames',()=>{
 const r=run();assert.ok(r.moments.every(m=>m.frame%20===0));
});
test('zero exposure is possible in an empty room',()=>{
 const r=room();r.hazards=[];r.machines=[];
 const o=recorded(r,Array(10).fill({}));
 assert.equal(run(r,o).overall,'no-observed-exposure');
});
test('frame limit enforced when constructing scanner',()=>{
 const r=room();assert.throws(()=>new S.WorkshopRiskScanner(r,recorded(r),options(),{maxFrames:10}),/budget/);
});
test('wrong room name rejected',()=>{
 const r=room();r.name='Other';assert.throws(()=>new S.WorkshopRiskScanner(r,recorded(),options()),/match/);
});
test('same replay deterministic report',()=>assert.deepEqual(copy(run()),copy(run())));
test('work budget does not overrun frame count',()=>{
 const r=room(),scanner=new S.WorkshopRiskScanner(r,recorded(r),options());
 scanner.advance(3);assert.equal(scanner.frames,3);
});
test('invalid work budget rejected',()=>{
 const r=room(),scanner=new S.WorkshopRiskScanner(r,recorded(r),options());
 assert.throws(()=>scanner.advance(0),/batch/);
});
test('completed run cannot advance again',()=>{
 const r=room(),scanner=new S.WorkshopRiskScanner(r,recorded(r),options());
 scanner.advance(100);assert.throws(()=>scanner.advance(1),/completed/);
});
test('report text mentions engine evidence caveat',()=>assert.match(S.workshopRiskReportText(run()),/not all possible/));
test('report JSON roundtrips',()=>{
 const r=run();assert.deepEqual(copy(S.decodeWorkshopRiskReport(S.encodeWorkshopRiskReport(r))),copy(r));
});
test('unknown report schema rejected',()=>{
 const r=run();r.schema=2;assert.throws(()=>S.validateWorkshopRiskReport(r),/format/);
});
test('report cannot claim inconsistent phase counts',()=>{
 const r=run();r.phaseStats[0].frames++;
 assert.throws(()=>S.validateWorkshopRiskReport(r),/phase totals|phase summary/);
});
test('malformed interval rejected',()=>{
 const r=run();r.intervals[0].minDistance=-5;
 assert.throws(()=>S.validateWorkshopRiskReport(r),/interval/);
});
test('bogus mismatch frame rejected',()=>{
 const r=run();r.mismatchFrames=[-1];
 assert.throws(()=>S.validateWorkshopRiskReport(r),/mismatch/);
});
test('invalid JSON is not accepted',()=>assert.throws(()=>S.decodeWorkshopRiskReport('{bad'),/JSON/));
test('oversized risk JSON rejected before parsing',()=>assert.throws(()=>S.decodeWorkshopRiskReport('x'.repeat(1024*1024+1)),/1 MiB/));
test('risk report can be inspected before task finishes',()=>{
 const r=room(),scan=new S.WorkshopRiskScanner(r,recorded(r),options());scan.advance(5);
 assert.equal(scan.report().overall,'incomplete');
});
test('reported events are counted independently',()=>{
 const r=room(),o=recorded(r,[{right:true},{right:true},{reality:2},{right:true}]);
 assert.equal(run(r,o).eventCounts[''],undefined);
});
test('risk task with custom stride uses exact sampling',()=>{
 const r=room(),o=recorded(r),a=run(r,o,{sampleStride:5});
 assert.ok(a.moments.every(m=>m.frame%5===0));
});
