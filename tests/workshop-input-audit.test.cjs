'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const os=require('node:os'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-input-'));
let S;
try{
 const out=path.join(temp,'input.js');
 execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
  'verification/contract.ts','src/replay.ts','src/validation.ts',
  'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-observation.ts',
  'src/workshop-input-audit.ts','--target','ES2020','--module','none','--strict',
  '--lib','ES2020,DOM','--outFile',out],{cwd:root});
 const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(out,'utf8'),ctx);S=ctx.SV;
}finally{fs.rmSync(temp,{recursive:true,force:true});}
const clone=x=>JSON.parse(JSON.stringify(x));
const room=()=>S.makeWorkshopRoom('Input Probe');
function trace(n=240,commands={},events={},sample=1){
 const points=[{frame:0,x:64,y:466,reality:0,collected:0,relays:0,deaths:0}],inputs=[];
 let reality=0,collected=0,relays=0,deaths=0;
 for(let frame=1;frame<=n;frame++){
  const input={left:false,right:false,jump:false,shift:false,echo:false,...(commands[frame]??{})};
  inputs.push(input);
  const event=events[frame];
  if(event==='shift')reality=(reality+1)%3;
  if(event==='collect')collected++;
  if(event==='relay')relays++;
  if(event==='death')deaths++;
  if(frame%sample===0||event||frame===n){points.push({frame,x:64,y:466,reality,collected,relays,deaths,
   ...(event?{event}:{})});}
 }
 return {format:'shiftverse-workshop-observation',schema:1,room:'Input Probe',
  frames:n,sampling:sample,points,inputs,finished:events[n]==='win',stopped:true,
  summary:{room:'Input Probe',frames:n,seconds:n/120,traveled:0,
   won:events[n]==='win',eventCounts:{}}};
}
const audit=(n,commands={},events={},sample=1,options={})=>
 S.analyzeWorkshopInputTrace(trace(n,commands,events,sample),room(),options);
const findings=(report,type)=>report.issues.filter(i=>i.type===type);
const action=(report,name)=>report.stats.find(s=>s.action===name);
test('standard settings are stable',()=>{
 const c=S.workshopInputAuditConfig();assert.equal(c.windowFrames,600);
 assert.equal(c.limitIssues,100);
});
for(const [bad,pattern] of [[null,/settings/],[[],/settings/],
 [{holdWarning:0},/holdWarning/],[{holdWarning:NaN},/holdWarning/],
 [{inactiveWarning:1.5},/inactiveWarning/],[{windowFrames:-3},/windowFrames/],
 [{sustainedDirection:Infinity},/sustainedDirection/],[{limitIssues:0},/limit/],
 [{limitIssues:501},/limit/]])test('reject invalid settings '+String(bad),()=>
 assert.throws(()=>S.workshopInputAuditConfig(bad),pattern));
test('empty observation reports no device-level evidence',()=>{
 const r=audit(0);assert.equal(r.frames,0);assert.equal(r.inputCoverage,0);
 assert.ok(r.limitations.some(x=>x.includes('physical keyboard')));
});
test('all semantic actions have distinct statistics',()=>{
 const r=audit(5);assert.equal(r.stats.length,8);
 assert.equal(new Set(r.stats.map(x=>x.action)).size,8);
});
test('one frame press creates one edge',()=>{
 const r=audit(10,{3:{jump:true}});
 assert.equal(action(r,'jump').pressEdges,1);
 assert.equal(action(r,'jump').downFrames,1);
 assert.equal(action(r,'jump').firstPress,3);
});
test('held jump does not create repeated edges',()=>{
 const commands={};for(let frame=1;frame<=100;frame++)commands[frame]={jump:true};
 const r=audit(100,commands);assert.equal(action(r,'jump').pressEdges,1);
 assert.equal(action(r,'jump').longestHold,100);
});
test('repeated taps create separate edges',()=>{
 const r=audit(10,{1:{jump:true},3:{jump:true},8:{jump:true}});
 assert.equal(action(r,'jump').pressEdges,3);
});
test('held one-shot is flagged at configurable duration',()=>{
 const commands={};for(let i=1;i<=14;i++)commands[i]={echo:true};
 const r=audit(20,commands,{},1,{holdWarning:10});
 assert.equal(findings(r,'held-one-shot').length,1);
});
test('held left direction is different from held one-shot',()=>{
 const commands={};for(let i=1;i<=50;i++)commands[i]={left:true};
 const r=audit(50,commands,{},1,{holdWarning:10});
 assert.equal(findings(r,'held-one-shot').length,0);
});
test('ambiguous simultaneous directions are reported',()=>{
 const r=audit(8,{2:{left:true,right:true},3:{left:true,right:true}});
 const f=findings(r,'opposite-directions');assert.equal(f.length,1);
 assert.equal(f[0].first,2);assert.equal(f[0].last,3);
});
test('unended simultaneous directions still report',()=>{
 const r=audit(3,{3:{left:true,right:true}});
 assert.equal(findings(r,'opposite-directions')[0].last,3);
});
test('direct select and cycle on one frame are flagged',()=>{
 const r=audit(4,{2:{shift:true,select:1}});
 assert.equal(findings(r,'ambiguous-phase-change').length,1);
});
test('direct reality selection is tracked independently by destination',()=>{
 const r=audit(4,{1:{select:0},2:{select:1},3:{select:2}});
 assert.equal(action(r,'select-prime').pressEdges,1);
 assert.equal(action(r,'select-inverse').pressEdges,1);
 assert.equal(action(r,'select-chrono').pressEdges,1);
});
test('no keyboard devices are inferred from semantic trace',()=>{
 const r=audit(4,{1:{left:true}});
 assert.match(r.sourceDescription,/semantic input/);
 assert.ok(r.limitations.some(x=>x.includes('gamepad')));
});
test('room title mismatch is rejected',()=>{
 const r=room();r.name='Other';
 assert.throws(()=>S.analyzeWorkshopInputTrace(trace(),r),/different room/);
});
test('observed reality comes from samples, not demanded select inputs',()=>{
 const r=audit(8,{2:{select:2}});
 assert.deepEqual(clone(r.observedRealities),[0]);
});
test('reality changes are recognized from observed position samples',()=>{
 const r=audit(12,{}, {10:'shift'});
 assert.deepEqual(clone(r.observedRealities),[0,1]);
});
test('Chrono requirement is conditional on room objectives',()=>{
 const r=room();r.shards=[{x:200,y:480,reality:2}];
 const report=S.analyzeWorkshopInputTrace(trace(),r);
 assert.ok(report.requiredSignals.includes('Chrono reality'));
 assert.equal(findings(report,'unwitnessed-chrono').length,1);
});
test('no manufactured Chrono requirement with empty phases',()=>{
 const r=room();r.shards=[];r.relays=[];r.plates=[];
 assert.equal(S.analyzeWorkshopInputTrace(trace(),r).requiredSignals.includes('Chrono reality'),false);
});
test('echo objective requires a witnessed echo input',()=>{
 const r=room();r.plates=[{x:120,y:470,w:60,h:30,id:'e',reality:0}];
 const result=S.analyzeWorkshopInputTrace(trace(),r);
 assert.equal(findings(result,'unwitnessed-echo').length,1);
});
test('witnessed echo press clears the missing echo-input finding',()=>{
 const r=room();r.plates=[{x:120,y:470,w:60,h:30,id:'e',reality:0}];
 const result=S.analyzeWorkshopInputTrace(trace(5,{2:{echo:true}}),r);
 assert.equal(findings(result,'unwitnessed-echo').length,0);
});
test('relay evidence requires observed event, not just a button press',()=>{
 const r=room();r.relays=[{x:180,y:480,reality:0,id:'a'}];
 const result=S.analyzeWorkshopInputTrace(trace(),r);
 assert.equal(findings(result,'unobserved-activation').length,1);
});
test('relay evidence includes event counters',()=>{
 const r=room();r.relays=[{x:180,y:480,reality:0,id:'a'}];
 const result=S.analyzeWorkshopInputTrace(trace(10,{}, {7:'relay'}),r);
 assert.equal(result.observedEvents.relay,1);
 assert.equal(findings(result,'unobserved-activation').length,0);
});
test('window coverage accounts for all recorded frames',()=>{
 const r=audit(1570,{}, {},3,{windowFrames:600});
 assert.equal(r.windows.length,3);
 assert.equal(r.windows.reduce((a,x)=>a+x.duration,0),1570);
});
test('sampling window tracks press edges and selected reality',()=>{
 const r=audit(12,{2:{left:true},4:{right:true},6:{select:2}}, {10:'shift'},3,
  {windowFrames:10});
 assert.equal(r.windows[0].totalPresses,3);
 assert.equal(r.windows[0].realitySelections,1);
});
test('long inactivity is advisory',()=>{
 const r=audit(300,{}, {},1,{inactiveWarning:120});
 assert.ok(findings(r,'long-no-input').length);
 assert.equal(findings(r,'long-no-input')[0].severity,'info');
});
test('short idle trace below threshold has no warning',()=>{
 assert.equal(findings(audit(15),'long-no-input').length,0);
});
test('very long single direction is advisory',()=>{
 const commands={};for(let i=1;i<=40;i++)commands[i]={right:true};
 assert.equal(findings(audit(40,commands,{},1,{sustainedDirection:20}),
   'sustained-direction').length,1);
});
test('all observations remain local and unmutated',()=>{
 const source=trace(6,{3:{shift:true}}),before=JSON.stringify(source);
 S.analyzeWorkshopInputTrace(source,room());assert.equal(JSON.stringify(source),before);
});
test('input data corruption fails closed',()=>{
 const source=trace(4);source.inputs[0].jump='true';
 assert.throws(()=>S.analyzeWorkshopInputTrace(source,room()),/boolean/);
});
test('JSON export/import preserves action statistics',()=>{
 const r=audit(9,{2:{jump:true}});
 assert.deepEqual(clone(S.decodeWorkshopInputAudit(S.encodeWorkshopInputAudit(r))),clone(r));
});
test('invalid format is rejected',()=>{
 const r=audit(10);r.format='other';
 assert.throws(()=>S.validateWorkshopInputAudit(r),/metadata/);
});
test('invalid action counts are rejected',()=>{
 const r=audit(10);r.stats[0].downFrames=100;
 assert.throws(()=>S.validateWorkshopInputAudit(r),/statistics/);
});
test('out-of-range issue is rejected',()=>{
 const r=audit(120,{}, {},1,{inactiveWarning:20});r.issues[0].last=10000;
 assert.throws(()=>S.validateWorkshopInputAudit(r),/issue/);
});
test('window with impossible duration is rejected',()=>{
 const r=audit(240);r.windows[0].duration=999;
 assert.throws(()=>S.validateWorkshopInputAudit(r),/window/);
});
test('invalid JSON and huge input are rejected',()=>{
 assert.throws(()=>S.decodeWorkshopInputAudit('{broken'),/parsed/);
 assert.throws(()=>S.decodeWorkshopInputAudit('x'.repeat(1048577)),/1 MiB/);
});
test('one-shot report text includes caveats',()=>{
 const text=S.workshopInputAuditText(audit(20));
 assert.match(text,/[Ss]emantic input/);assert.match(text,/real keyboard, touch and controllers/);
});
test('comparison matches room and reports changed presses',()=>{
 const a=audit(10,{1:{jump:true}}),b=audit(10,{1:{jump:true},3:{jump:true}});
 const delta=S.compareWorkshopInputAudits(a,b);
 assert.equal(delta.pressChanges.find(x=>x.action==='jump').delta,1);
});
test('comparison rejects a different authored room',()=>{
 const a=audit(10),b=audit(10);b.room='Another';
 assert.throws(()=>S.compareWorkshopInputAudits(a,b),/same room/);
});
test('comparison notes unequal frame counts',()=>{
 const c=S.compareWorkshopInputAudits(audit(10),audit(20));
 assert.equal(c.frameDelta,10);
 assert.ok(c.notes.some(x=>x.includes('not normalized')));
});
test('issue count is bounded by configuration',()=>{
 const commands={};for(let i=1;i<=50;i++)commands[i]={shift:true,select:1};
 const r=audit(50,commands,{},1,{limitIssues:2});
 assert.ok(r.issues.length<=2);
});
