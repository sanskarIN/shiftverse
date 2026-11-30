'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const vm=require('node:vm'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),directory=fs.mkdtempSync(path.join(os.tmpdir(),'sv-regression-'));
let SV;
try {
  const target=path.join(directory,'regression.js');
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts',
    'src/workshop-sandbox.ts','src/workshop-observation.ts','src/workshop-regression.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',target],
  {cwd:root});
  const box={};vm.createContext(box);vm.runInContext(fs.readFileSync(target,'utf8'),box);SV=box.SV;
}finally{fs.rmSync(directory,{force:true,recursive:true});}
const clone=x=>JSON.parse(JSON.stringify(x));
const room=()=>clone(SV.makeWorkshopRoom('Regression example'));
const makeEngine=({winAt=0,unstable=false,throwAt=0}={})=>level=>({
  level,p:{x:72,y:466,w:26,h:34},room:null,vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,
  shifts:0,roomShifts:0,deaths:0,roomDeaths:0,reality:0,status:'playing',event:'',
  collected:new Set(),relays:new Set(),echo:null,results:[],grounded:true,cooldown:0,complete:false,
  reset(){this.p={...this.room.spawn,w:26,h:34};this.status='playing';this.event='restart';
    this.roomElapsed=0;this.elapsed=0;this.roomDeaths=0;this.roomShifts=0;this.shifts=0;
    this.deaths=0;this.clock=0;this.collected.clear();this.relays.clear();this.reality=0;},
  restart(){this.roomDeaths++;this.deaths++;this.reset();},
  gateOpen(gate){return this.relays.has(gate.relay);},
  step(input,dt){this.event='';this.elapsed+=dt;this.roomElapsed+=dt;this.clock+=dt;
    if(throwAt>0&&this.clock>throwAt)throw new Error('Injected engine fault');
    if(input.reality!==undefined&&input.reality!==this.reality){this.reality=input.reality;
      this.shifts++;this.roomShifts++;this.event='shift';}
    else if(input.shift){this.reality=(this.reality+1)%3;this.event='shift';this.shifts++;this.roomShifts++;}
    if(input.left)this.p.x=Math.max(0,this.p.x-3);
    if(input.right)this.p.x=Math.min(934,this.p.x+(unstable?4:3));
    if(input.jump){this.p.y=450;this.event='jump';}else this.p.y=466;
    if(this.p.x>=winAt&&winAt>0){this.status='won';this.event='win';}
  }
});
const options=(params={})=>({createGame:makeEngine(params),campaignSize:10,maxFrames:72000});
const defaultInputs=(n=15)=>Array.from({length:n},(_,i)=>({right:true,...(i===8?{reality:2}:{})}));
function createCase(roomValue=room(),inputs=defaultInputs(),id='case-route'){
 return {id,title:'Regression run',room:roomValue.name,
  fingerprint:SV.workshopRoomFingerprint(roomValue),notes:'',
  segments:SV.workshopRegressionSegments(inputs),markers:[],
  expected:{stage:'playing',faults:0,fragments:0,relays:0,reality:2},totalFrames:inputs.length};
}
const createSuite=(testCase=createCase())=>SV.appendWorkshopRegressionCase(
  SV.newWorkshopRegressionSuite('First suite'),testCase);
function execute(suite=createSuite(),r=room(),engine=options(),chunk=60){
 const runner=new SV.WorkshopRegressionRunner(suite,[r],engine);runner.start();
 while(runner.state==='running')runner.advance(chunk);
 return runner.report();
}
test('suite factory creates an empty valid schema',()=>{
 const suite=SV.newWorkshopRegressionSuite();assert.equal(suite.cases.length,0);
 assert.equal(SV.validateWorkshopRegressionSuite(suite).schema,1);
});
test('suite name required',()=>assert.throws(()=>SV.newWorkshopRegressionSuite(''),/name/));
test('room fingerprint is stable under cloning',()=>{
 const a=room();assert.equal(SV.workshopRoomFingerprint(a),SV.workshopRoomFingerprint(clone(a)));
});
test('fingerprint changes with room objects',()=>{
 const a=room(),b=room();b.shards[0].x+=20;
 assert.notEqual(SV.workshopRoomFingerprint(a),SV.workshopRoomFingerprint(b));
});
test('invalid geometry has no fingerprint',()=>{
 const r=room();r.spawn.x=-500;
 assert.throws(()=>SV.workshopRoomFingerprint(r),/invalid room/);
});
test('plain right inputs compress to one segment',()=>{
 assert.equal(SV.workshopRegressionSegments(Array(100).fill({right:true})).length,1);
});
test('held input changes create new segments',()=>{
 assert.equal(SV.workshopRegressionSegments(defaultInputs()).length,3);
});
test('compressed sequence decompresses exactly',()=>{
 const inputs=defaultInputs();const expanded=SV.workshopRegressionExpand(SV.workshopRegressionSegments(inputs));
 assert.deepEqual(clone(expanded),clone(inputs));
});
test('false button is treated as neutral control',()=>{
 assert.deepEqual(clone(SV.cleanWorkshopRegressionInput({left:false})),{});
});
test('negative frames rejected',()=>assert.throws(()=>SV.workshopRegressionExpand([{frames:-2,input:{}}]),/frame/));
test('oversized expansion rejected',()=>assert.throws(()=>SV.workshopRegressionExpand([{frames:100,input:{}}],50),/frame/));
test('zero-frame sequence rejected',()=>assert.throws(()=>SV.workshopRegressionSegments([]),/frame/));
test('invalid input field is rejected',()=>assert.throws(()=>SV.cleanWorkshopRegressionInput({system:'escape'}),/Unexpected/));
test('unknown reality rejected',()=>assert.throws(()=>SV.cleanWorkshopRegressionInput({reality:9}),/reality/));
test('contradictory directional controls rejected',()=>assert.throws(()=>
 SV.cleanWorkshopRegressionInput({left:true,right:true}),/left and right/));
test('nonboolean input rejected',()=>assert.throws(()=>
 SV.cleanWorkshopRegressionInput({jump:'true'}),/button/));
test('duplicate case ids rejected',()=>{
 const s=createSuite();s.cases.push(clone(s.cases[0]));
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/duplicate/);
});
test('invalid fingerprint rejected',()=>{
 const s=createSuite();s.cases[0].fingerprint='deadbeef';
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/metadata/);
});
test('tampered frame count rejected',()=>{
 const s=createSuite();s.cases[0].totalFrames++;
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/frame count/);
});
test('unexpected marker field validated when declared',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:5,label:'checkpoint',stage:'won'}];
 assert.equal(SV.validateWorkshopRegressionSuite(s).cases[0].markers.length,1);
});
test('markers must be strictly ascending',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:5,label:'a'},{frame:5,label:'b'}];
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/unique ascending/);
});
test('markers cannot exceed total frames',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:999,label:'later'}];
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/marker/);
});
test('invalid gate marker ID is rejected',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:2,label:'gate',gate:{id:'../bad',open:true}}];
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/gate/);
});
test('invalid coordinate tolerance rejected',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:2,label:'pos',position:{x:100,y:466,tolerance:-1}}];
 assert.throws(()=>SV.validateWorkshopRegressionSuite(s),/position/);
});
test('encode/decode roundtrip preserves validated cases',()=>{
 const s=createSuite();assert.deepEqual(clone(SV.decodeWorkshopRegressionSuite(SV.encodeWorkshopRegressionSuite(s))),clone(s));
});
test('unknown schema fails closed',()=>{
 const s=createSuite();s.schema=2;
 assert.throws(()=>SV.decodeWorkshopRegressionSuite(JSON.stringify(s)),/header/);
});
test('bad JSON has explicit message',()=>assert.throws(()=>SV.decodeWorkshopRegressionSuite('{broken'),/malformed/));
test('empty suite input is rejected',()=>assert.throws(()=>SV.decodeWorkshopRegressionSuite(''),/empty/));
test('oversized suite file rejected',()=>assert.throws(()=>SV.decodeWorkshopRegressionSuite('a'.repeat(2*1024*1024+1)),/2 MiB/));
test('baseline deterministic input passes',()=>{
 const r=execute();assert.equal(r.passed,1);assert.equal(r.failed,0);assert.equal(r.checkedFrames,15);
});
test('passing replay has nonempty trace digest',()=>assert.match(execute().cases[0].traceDigest,/^[0-9a-f]{8}$/));
test('identical replay produces same digest',()=>{
 assert.equal(execute().cases[0].traceDigest,execute().cases[0].traceDigest);
});
test('changed engine motion fails position checkpoint',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:5,label:'position',position:{x:79,y:466,tolerance:0}}];
 assert.equal(execute(s,room(),options({unstable:true})).failed,1);
});
test('position checkpoint accepts expected position',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:5,label:'position',position:{x:79,y:466,tolerance:0}}];
 assert.equal(execute(s).passed,1);
});
test('reality marker validates a discrete change',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:9,label:'chrono',reality:2}];
 assert.equal(execute(s).passed,1);
});
test('wrong reality fails marker',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:9,label:'wrong',reality:1}];
 assert.equal(execute(s).cases[0].markerFailures,1);
});
test('bad expected final count fails',()=>{
 const s=createSuite();s.cases[0].expected.fragments=1;
 assert.equal(execute(s).cases[0].status,'failed');
});
test('missing room marks incompatible rather than passed',()=>{
 assert.equal(execute(createSuite(),{...room(),name:'Different'}).incompatible,1);
});
test('changed room marks incompatible',()=>{
 const r=room();r.shards[0].x=222;
 assert.equal(execute(createSuite(),r).cases[0].status,'incompatible');
});
test('suite of zero cases is valid and immediately completes',()=>{
 const runner=new SV.WorkshopRegressionRunner(SV.newWorkshopRegressionSuite(),[room()],options());
 runner.start();assert.equal(runner.state,'complete');assert.equal(runner.report().total,0);
});
test('runner cannot start twice',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());runner.start();
 assert.throws(()=>runner.start(),/once/);
});
test('advance before start rejected',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());
 assert.throws(()=>runner.advance(),/not running/);
});
test('zero budget rejected',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());runner.start();
 assert.throws(()=>runner.advance(0),/budget/);
});
test('oversized budget rejected',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());runner.start();
 assert.throws(()=>runner.advance(1201),/budget/);
});
test('two small batches equal one large batch',()=>{
 const s=createSuite(),a=execute(s,room(),options(),3),b=execute(s,room(),options(),120);
 assert.deepEqual(clone(a),clone(b));
});
test('cancelled runner cannot advance',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());
 runner.start();runner.cancel();assert.equal(runner.state,'cancelled');
 assert.throws(()=>runner.advance(),/not running/);
});
test('completed runner cannot advance again',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());
 runner.start();runner.advance(120);assert.equal(runner.state,'complete');
 assert.throws(()=>runner.advance(),/not running/);
});
test('advance budget does not overrun input frames',()=>{
 const runner=new SV.WorkshopRegressionRunner(createSuite(),[room()],options());runner.start();
 runner.advance(4);assert.equal(runner.report().checkedFrames,4);
});
test('runner does not mutate original room',()=>{
 const r=room(),before=JSON.stringify(r);execute(createSuite(),r);
 assert.equal(JSON.stringify(r),before);
});
test('faulted expectation requires at least one fault',()=>{
 const s=createSuite();s.cases[0].expected.stage='faulted';
 assert.equal(execute(s).failed,1);
});
test('early completion marked incomplete',()=>{
 const s=createSuite();s.cases[0].expected.stage='won';
 const result=execute(s,room(),options({winAt:105}));
 assert.equal(result.incomplete,1);
});
test('completion on final frame accepted',()=>{
 const s=createSuite();s.cases[0].expected.stage='won';
 const result=execute(s,room(),options({winAt:109}));
 assert.equal(result.passed,1);
});
test('completion expected but not witnessed fails',()=>{
 const s=createSuite();s.cases[0].expected.stage='won';
 assert.equal(execute(s).failed,1);
});
test('marker expected event can pass',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:9,label:'phase',event:'shift'}];
 assert.equal(execute(s).passed,1);
});
test('wrong event fails',()=>{
 const s=createSuite();s.cases[0].markers=[{frame:9,label:'event',event:'jump'}];
 assert.equal(execute(s).failed,1);
});
test('event histogram includes shift',()=>assert.equal(execute().cases[0].events.shift,1));
test('text report explains scope',()=>assert.match(SV.workshopRegressionReportText(execute()),/independent fixed-step/));
test('append returns new suite, preserving old',()=>{
 const a=SV.newWorkshopRegressionSuite(),b=SV.appendWorkshopRegressionCase(a,createCase());
 assert.equal(a.cases.length,0);assert.equal(b.cases.length,1);
});
test('cannot append case over suite limit',()=>{
 let s=SV.newWorkshopRegressionSuite();
 for(let i=0;i<48;i++)s=SV.appendWorkshopRegressionCase(s,createCase(room(),defaultInputs(),`case-r${i}`));
 assert.throws(()=>SV.appendWorkshopRegressionCase(s,createCase(room(),defaultInputs(),'case-extra')),/case count/);
});
test('unknown room name in recorded observation rejected',()=>{
 const o=new SV.WorkshopObservation('Different Room');const r=room();
 o.begin({stage:'playing',elapsed:0,frames:0,shifts:0,deaths:0,collected:0,remaining:2,
 synchronized:0,outstanding:0,reality:0,event:'',gateStatus:[],player:{x:72,y:466,w:26,h:34}});
 o.record({right:true},{stage:'playing',elapsed:1/120,frames:1,shifts:0,deaths:0,collected:0,
 remaining:2,synchronized:0,outstanding:0,reality:0,event:'',gateStatus:[],player:{x:75,y:466,w:26,h:34}});
 assert.throws(()=>SV.workshopRegressionFromObservation(r,o.export(),'case-a','Observation'),/room name/);
});
