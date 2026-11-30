'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const vm=require('node:vm'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-bench-'));
let S;
try{
 const out=path.join(tmp,'bench.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
  'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts',
  'src/workshop-sandbox.ts','src/workshop-observation.ts','src/workshop-regression.ts',
  'src/workshop-benchmark.ts','--target','ES2020','--module','none','--strict',
  '--lib','ES2020,DOM','--outFile',out],{cwd:root});
 const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(out,'utf8'),c);S=c.SV;
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
const copy=x=>JSON.parse(JSON.stringify(x));
const room=()=>S.makeWorkshopRoom('Timing Probe');
const factory=level=>({level,room:null,p:{x:0,y:0,w:26,h:34},vx:0,vy:0,clock:0,
 elapsed:0,roomElapsed:0,shifts:0,roomShifts:0,deaths:0,roomDeaths:0,reality:0,
 status:'playing',event:'',collected:new Set(),relays:new Set(),echo:null,results:[],grounded:true,
 cooldown:0,complete:false,
 reset(){this.p={...this.room.spawn,w:26,h:34};this.elapsed=0;this.roomElapsed=0;
 this.clock=0;this.reality=0;this.status='playing';this.shifts=0;this.roomShifts=0;},
 restart(){this.deaths++;this.roomDeaths++;},gateOpen(){return false;},
 step(input,dt){this.event='';this.elapsed+=dt;this.roomElapsed+=dt;
 if(input.reality!==undefined&&this.reality!==input.reality){this.reality=input.reality;
 this.shifts++;this.roomShifts++;this.event='shift';}
 if(this.reality!==2)this.clock+=dt;
 this.p.x+=input.right?3:input.left?-3:0;
 this.p.x=Math.min(934,Math.max(0,this.p.x));}
});
const options=()=>({createGame:factory,campaignSize:10});
const sample=(n=24)=>{
 const r=room(),obs=new S.WorkshopObservation(r.name),sandbox=new S.WorkshopSandbox(r,options());
 sandbox.start();obs.begin(sandbox.summary());
 for(let i=0;i<n;i++){const input={right:true,...(i===8?{reality:2}:{})};
  obs.record(input,sandbox.step(input));}
 return obs.export();
};
const clock=(delta=.2)=>{let time=0;return ()=>{const t=time;time+=delta;return t;};};
const build=(opts={})=>new S.WorkshopBenchmarkSession(room(),sample(24),options(),
 {repetitions:2,maxFrames:24,...opts},clock(.2),'fixture');
function finished(opts={}){const s=build(opts);while(s.state==='running')s.advance(17);return s.report();}
test('quantiles handle empty list',()=>assert.equal(S.workshopBenchmarkStats([]).n,0));
test('single sample has identical quantiles',()=>{
 const s=S.workshopBenchmarkStats([2]);assert.equal(s.p95,2);assert.equal(s.min,2);
});
test('median of even list uses interpolation',()=>assert.equal(S.workshopBenchmarkStats([1,3,2,4]).median,2.5));
test('known p95 interpolates correctly',()=>assert.equal(S.workshopBenchmarkStats([0,10]).p95,9.5));
test('mean is arithmetic average',()=>assert.equal(S.workshopBenchmarkStats([0,2,4,6]).mean,3));
test('sample total is accurate',()=>assert.equal(S.workshopBenchmarkStats([1,2,3]).total,6));
test('population stddev of constant series is zero',()=>assert.equal(S.workshopBenchmarkStats([2,2,2]).stddev,0));
test('budget exceeding samples are counted',()=>assert.equal(S.workshopBenchmarkStats([1,2,3],2).overBudget,1));
test('budget equality does not count as exceed',()=>assert.equal(S.workshopBenchmarkStats([2,2],2).overBudget,0));
test('negative timings rejected',()=>assert.throws(()=>S.workshopBenchmarkStats([-1]),/timing/));
test('NaN timing rejected',()=>assert.throws(()=>S.workshopBenchmarkStats([NaN]),/timing/));
test('huge timing rejected',()=>assert.throws(()=>S.workshopBenchmarkStats([70000]),/timing/));
test('unknown benchmark settings rejected',()=>assert.throws(()=>S.validateWorkshopBenchmarkConfig({repetitions:0}),/settings/));
test('sample stride must be positive',()=>assert.throws(()=>S.validateWorkshopBenchmarkConfig({sampleEvery:0}),/settings/));
test('benchmark budget must be finite positive',()=>assert.throws(()=>S.validateWorkshopBenchmarkConfig({budgetMs:NaN}),/settings/));
test('benchmark must use finite tolerance',()=>assert.throws(()=>S.validateWorkshopBenchmarkConfig({positionTolerance:Infinity}),/settings/));
test('warmup must be boolean',()=>assert.throws(()=>S.validateWorkshopBenchmarkConfig({includeWarmup:1}),/settings/));
test('session begins running',()=>assert.equal(build().state,'running'));
test('benchmark accepts valid local observation',()=>assert.equal(build().frames,0));
test('invalid test work budget rejected',()=>assert.throws(()=>build().advance(0),/budget/));
test('oversized per-call batch rejected',()=>assert.throws(()=>build().advance(1300),/budget/));
test('small batch advances exactly requested frames',()=>{
 const s=build();s.advance(7);assert.equal(s.frames,7);
});
test('session repeats in fresh sandbox',()=>{
 const s=build();s.advance(24);assert.equal(s.currentRun,2);assert.equal(s.frames,0);
});
test('session finishes after requested repetitions',()=>{
 const r=finished();assert.equal(r.completedRuns,2);assert.equal(r.finished,true);
});
test('sample count is frames times repetitions',()=>assert.equal(finished().totals.n,48));
test('fixed clock produces expected per-step duration',()=>assert.equal(finished().totals.median,.2));
test('observations validate without changed engine behavior',()=>assert.equal(finished().mismatchRuns,0));
test('per-reality sample counts sum to run samples',()=>{
 const r=finished();assert.ok(r.runResults.every(x=>x.reality.reduce((sum,s)=>sum+s.n,0)===x.cpu.n));
});
test('Chrono captures samples after shift',()=>{
 const r=finished();assert.ok(r.runResults[0].reality[2].n>0);
});
test('benchmark does not modify authored room',()=>{
 const r=room(),before=JSON.stringify(r),s=new S.WorkshopBenchmarkSession(r,sample(),options(),
 {repetitions:1,maxFrames:24},clock());s.advance(50);
 assert.equal(JSON.stringify(r),before);
});
test('zero warmup samples are handled',()=>assert.equal(finished({includeWarmup:false}).totals.n,0));
test('large sample stride produces fewer samples',()=>assert.equal(finished({sampleEvery:4}).totals.n,12));
test('different frame budgets cannot exceed recording',()=>assert.throws(()=>
 new S.WorkshopBenchmarkSession(room(),sample(),options(),{maxFrames:5},clock()),/budget/));
test('mismatched room name rejected',()=>{
 const r=room();r.name='Other';assert.throws(()=>new S.WorkshopBenchmarkSession(r,sample(),options(),{},clock()),/match/);
});
test('untrusted host label cannot contain control characters',()=>assert.throws(()=>
 new S.WorkshopBenchmarkSession(room(),sample(),options(),{},clock(),'a\nb'),/host label/));
test('non-monotonic clock fails benchmark',()=>{
 let n=0;const s=new S.WorkshopBenchmarkSession(room(),sample(),options(),{},()=>--n);
 assert.throws(()=>s.advance(1),/non-monotonic/);
});
test('nonfinite clock fails benchmark',()=>{
 const s=new S.WorkshopBenchmarkSession(room(),sample(),options(),{},()=>NaN);
 assert.throws(()=>s.advance(1),/start timestamp/);
});
test('cancel prevents additional work',()=>{
 const s=build();s.cancel();assert.equal(s.state,'cancelled');
 assert.throws(()=>s.advance(),/no longer running/);
});
test('complete prevents additional work',()=>{
 const s=build();s.advance(50);assert.equal(s.state,'complete');
 assert.throws(()=>s.advance(),/no longer running/);
});
test('reports can be inspected mid-run',()=>{
 const s=build();s.advance(4);assert.equal(s.report().finished,false);
});
test('same fixture yields deterministic report',()=>assert.deepEqual(copy(finished()),copy(finished())));
test('JSON export and import roundtrip',()=>{
 const r=finished();assert.deepEqual(copy(S.decodeWorkshopBenchmarkReport(S.encodeWorkshopBenchmarkReport(r))),copy(r));
});
test('unexpected report schema rejected',()=>{
 const r=finished();r.schema=2;assert.throws(()=>S.validateWorkshopBenchmarkReport(r),/metadata/);
});
test('fabricated phase sample count rejected',()=>{
 const r=finished();r.runResults[0].reality[0].n=99;
 assert.throws(()=>S.validateWorkshopBenchmarkReport(r),/totals mismatch/);
});
test('malformed report JSON rejected',()=>assert.throws(()=>S.decodeWorkshopBenchmarkReport('{bad'),/parsed/));
test('oversized report rejected',()=>assert.throws(()=>S.decodeWorkshopBenchmarkReport('a'.repeat(1024*1024+1)),/1 MiB/));
test('matching reports produce compatible comparison',()=>{
 const a=finished(),b=finished(),c=S.compareWorkshopBenchmarkReports(a,b);
 assert.equal(c.compatible,true);assert.equal(c.p95Ratio,1);
});
test('different fingerprint suppresses speed ratios',()=>{
 const a=finished(),b=finished();b.fingerprint='room-aaaaaaaa';
 const c=S.compareWorkshopBenchmarkReports(a,b);assert.equal(c.compatible,false);
 assert.equal(c.meanRatio,null);
});
test('different host label is warned',()=>{
 const a=finished(),b=finished();b.hostLabel='another computer';
 assert.ok(S.compareWorkshopBenchmarkReports(a,b).warnings.some(x=>x.includes('host labels')));
});
test('incomplete report cannot claim comparable benchmark',()=>{
 const a=finished(),session=build();session.advance(5);
 assert.equal(S.compareWorkshopBenchmarkReports(a,session.report()).compatible,false);
});
test('report text documents renderer exclusion',()=>assert.match(S.workshopBenchmarkReportText(finished()),/not a rendering FPS/));
