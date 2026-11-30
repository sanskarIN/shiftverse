'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-pacing-'));
let S;
try{
 const out=path.join(tmp,'pacing.js');
 execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
   'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-sandbox.ts',
   'src/workshop-observation.ts','src/workshop-pacing.ts','--target','ES2020',
   '--module','none','--strict','--lib','ES2020,DOM','--outFile',out],
   {cwd:root});
 const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(out,'utf8'),context);
 S=context.SV;
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
const plain=value=>JSON.parse(JSON.stringify(value));
function observed(events={},n=360,sampling=1){
 const points=[{frame:0,x:64,y:466,reality:0,collected:0,relays:0,deaths:0}],inputs=[];
 let reality=0,collected=0,relays=0,deaths=0;
 for(let frame=1;frame<=n;frame++){
  const event=events[frame];
  if(event==='shift')reality=(reality+1)%3;
  if(event==='collect')collected++;
  if(event==='relay')relays++;
  if(event==='death')deaths++;
  const input={left:false,right:frame<80,jump:frame===15,shift:event==='shift',echo:false};
  inputs.push(input);
  if(frame%sampling===0||event||frame===n){
   points.push({frame,x:64+Math.min(frame,80),y:466,reality,collected,relays,deaths,
    ...(event?{event}:{})});
  }
 }
 const finished=events[n]==='win';
 return {format:S.WORKSHOP_OBSERVATION_FORMAT??'shiftverse-workshop-observation',
   schema:1,room:'Example room',points,inputs,frames:n,sampling,finished,stopped:!finished,
   summary:{room:'Example room',frames:n,seconds:n/120,traveled:80,won:finished,
    eventCounts:Object.fromEntries(Object.values(events).reduce((m,e)=>(m.set(e,(m.get(e)||0)+1),m),new Map()))}};
}
const analyze=(events={},n=360,sampling=1,cfg={})=>
 S.analyzeWorkshopPacing(observed(events,n,sampling),cfg);
const expectFinding=(r,type)=>r.friction.filter(x=>x.type===type);
test('normalization accepts default thresholds',()=>{
 const c=S.workshopPacingConfig();assert.equal(c.blockedThreshold,3);
 assert.equal(c.idleFrames,120);
});
test('normalization merges only specified thresholds',()=>{
 const c=S.workshopPacingConfig({idleFrames:250});assert.equal(c.idleFrames,250);
 assert.equal(c.faultThreshold,2);
});
for(const [config,msg] of [
 [null,/configuration/],[[],/configuration/],[{idleFrames:0},/idleFrames/],
 [{idleFrames:14.5},/idleFrames/],[{blockedWindow:0},/blockedWindow/],
 [{phaseFlipThreshold:1},/phaseFlipThreshold/],[{objectiveGap:NaN},/objectiveGap/],
 [{faultThreshold:Infinity},/faultThreshold/],[{faultWindow:7201},/faultWindow/]
])test('reject invalid pacing configuration '+String(config),()=>
 assert.throws(()=>S.workshopPacingConfig(config),msg));
test('empty observation is valid and explicitly inconclusive',()=>{
 const r=analyze({},0);assert.equal(r.frames,0);assert.equal(r.milestones.length,1);
 assert.equal(r.timeToFirstObjective,null);assert.match(r.warnings.join(' '),/No gameplay/);
});
test('spawn point is always first milestone',()=>{
 const r=analyze();assert.equal(r.milestones[0].kind,'spawn');
 assert.equal(r.milestones[0].frame,0);
});
test('frames convert to simulation seconds, not wall seconds',()=>{
 const r=analyze({},360);assert.equal(r.seconds,3);
});
test('fragment and relay events become objective milestones',()=>{
 const r=analyze({10:'collect',20:'relay',40:'echo-set'},100);
 assert.deepEqual(plain(r.milestones.slice(1).map(m=>m.kind)),['fragment','relay','echo']);
 assert.equal(r.objectiveCount,3);
 assert.equal(r.timeToFirstObjective,10/120===r.timeToFirstObjective?10/120:0.083);
});
test('shift events record phase and are not objectives',()=>{
 const r=analyze({10:'shift',20:'shift',30:'collect'},100);
 assert.equal(r.objectiveCount,1);assert.equal(r.milestones[1].reality,1);
 assert.equal(r.milestones[2].reality,2);
});
test('win event is recorded and completion is not inferred',()=>{
 const r=analyze({360:'win'},360);assert.equal(r.finished,true);
 assert.equal(expectFinding(r,'no-completion').length,0);
 assert.equal(r.milestones[r.milestones.length-1].kind,'win');
});
test('partial observation flags no completion',()=>{
 assert.equal(expectFinding(analyze(), 'no-completion').length,1);
});
test('quiet run tracks longest input idle span',()=>{
 const r=analyze({},500);assert.equal(r.longestIdle,421);
 assert.ok(expectFinding(r,'long-idle').length);
});
test('brief idle segments do not trigger long-idle review',()=>{
 const r=analyze({},90);assert.equal(expectFinding(r,'long-idle').length,0);
});
test('custom idle threshold is respected',()=>{
 const r=analyze({},130,1,{idleFrames:30});assert.equal(expectFinding(r,'long-idle').length,1);
});
test('repeated blocked shifts produce a single grouped finding',()=>{
 const r=analyze({90:'blocked',94:'blocked',98:'blocked',102:'blocked'},150);
 const f=expectFinding(r,'blocked-shifts');assert.equal(f.length,1);
 assert.equal(f[0].type,'blocked-shifts');assert.equal(f[0].observed,3);
});
test('isolated blocked shifts remain below review threshold',()=>{
 assert.equal(expectFinding(analyze({20:'blocked',210:'blocked',330:'blocked'},360),'blocked-shifts').length,0);
});
test('repeated deaths flag concentrated fault pressure',()=>{
 const r=analyze({100:'death',150:'death'},240);
 assert.equal(expectFinding(r,'repeated-faults').length,1);
});
test('phase flip clusters are advisory, not conclusions',()=>{
 const r=analyze({12:'shift',20:'shift',30:'shift',40:'shift',50:'shift'},90);
 assert.equal(expectFinding(r,'rapid-phase-flips').length,1);
 assert.equal(expectFinding(r,'rapid-phase-flips')[0].severity,'notice');
});
test('long gaps are calculated between objective events',()=>{
 const r=analyze({100:'collect',1600:'relay'},2000,1,{objectiveGap:1000});
 assert.equal(r.longestObjectiveGap,1500);
 assert.equal(expectFinding(r,'long-objective-gap').length,1);
});
test('event samples are exact even when periodic samples are sparse',()=>{
 const r=analyze({13:'collect',27:'shift',29:'relay'},100,16);
 assert.deepEqual(plain(r.milestones.slice(1).map(m=>m.frame)),[13,27,29]);
 assert.ok(r.warnings.some(x=>x.includes('approximate')));
});
test('segments cover every frame once without gaps',()=>{
 const r=analyze({15:'shift',200:'collect',215:'blocked'},500,16);
 assert.equal(r.intervals.reduce((s,x)=>s+x.frames,0),500);
 for(let i=1;i<r.intervals.length;i++)
  assert.equal(r.intervals[i-1].end+1,r.intervals[i].start);
});
test('input activity is not equated with verified movement',()=>{
 const r=analyze({},100);assert.ok(r.intervals.some(x=>x.activity==='moving'));
 assert.match(r.intervals.find(x=>x.activity==='moving').reason,/Movement input/);
});
test('no input idles are distinct from blocked shift events',()=>{
 const r=analyze({90:'blocked'},120);
 assert.ok(r.intervals.some(x=>x.activity==='blocked'));
});
test('timeline includes event frames and periodic samples',()=>{
 const r=analyze({13:'collect',251:'relay'},330);
 assert.ok(r.timeline.some(x=>x.frames===13));
 assert.ok(r.timeline.some(x=>x.frames===120));
 assert.ok(r.timeline.some(x=>x.frames===251));
});
test('summary and report can be exported and imported',()=>{
 const r=analyze({30:'collect',240:'win'},240),t=S.encodeWorkshopPacingReport(r);
 assert.deepEqual(plain(S.decodeWorkshopPacingReport(t)),plain(r));
});
test('human readable report contains caveat',()=>{
 const text=S.workshopPacingReportText(analyze());
 assert.match(text,/observational/);assert.match(text,/no observed completion/);
});
test('malformed report format is rejected',()=>{
 const r=analyze();r.schema=2;
 assert.throws(()=>S.validateWorkshopPacingReport(r),/metadata/);
});
test('report with invalid frame ranges is rejected',()=>{
 const r=analyze();r.intervals[0].end=99999;
 assert.throws(()=>S.validateWorkshopPacingReport(r),/interval/);
});
test('report containing invalid review finding is rejected',()=>{
 const r=analyze();r.friction[0].type='invalid';
 assert.throws(()=>S.validateWorkshopPacingReport(r),/finding/);
});
test('invalid event metadata is rejected',()=>{
 const r=analyze({10:'collect'},90);r.milestones[1].reality=9;
 assert.throws(()=>S.validateWorkshopPacingReport(r),/event marker/);
});
test('malformed JSON and oversized input are rejected',()=>{
 assert.throws(()=>S.decodeWorkshopPacingReport('{bad'),/parsed/);
 assert.throws(()=>S.decodeWorkshopPacingReport('a'.repeat(1048577)),/1 MiB/);
});
test('comparison of same room shows delta without causality',()=>{
 const a=analyze({30:'collect'},240),b=analyze({30:'collect',60:'relay',240:'win'},240);
 const r=S.compareWorkshopPacing(a,b);
 assert.equal(r.objectiveDelta,1);assert.equal(r.completionChanged,true);
 assert.match(r.observations.join(' '),/completion differs/);
});
test('comparison rejects unrelated room observations',()=>{
 const a=analyze(),b=analyze();b.room='Another room';
 assert.throws(()=>S.compareWorkshopPacing(a,b),/same room/);
});
test('sampling differences are reported explicitly',()=>{
 const r=S.compareWorkshopPacing(analyze({},360,1),analyze({},360,8));
 assert.equal(r.compatible,false);
 assert.ok(r.observations.some(x=>x.includes('Sampling intervals')));
});
test('negative input observation cannot manufacture report',()=>{
 const r=observed();r.inputs[0].shift='yes';
 assert.throws(()=>S.analyzeWorkshopPacing(r),/boolean/);
});
test('mutating report cannot mutate source observation',()=>{
 const source=observed({10:'collect'}),snapshot=JSON.stringify(source);
 const r=S.analyzeWorkshopPacing(source);r.milestones[0].note='changed';
 assert.equal(JSON.stringify(source),snapshot);
});
