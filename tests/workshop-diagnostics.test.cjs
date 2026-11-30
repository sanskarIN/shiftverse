'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-workshop-analysis-'));
const output=path.join(temp,'module.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/connectivity.ts','src/workshop-model.ts',
    'src/workshop-diagnostics.ts','--target','ES2020','--module','none',
    '--lib','ES2020,DOM','--strict','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(output,'utf8'),context);
  globalThis.SV=context.SV;
}finally{fs.rmSync(temp,{recursive:true,force:true});}
const copy=obj=>JSON.parse(JSON.stringify(obj));
const room=()=>copy(SV.makeWorkshopRoom());
const issues=r=>r.findings.map(x=>x.code);
const sampleRelay=(id='a',x=300)=>({x,y:480,reality:0,id});
const samplePlate=(id='echo-a',x=300)=>({x,y:466,w:60,h:34,reality:0,id});
const sampleGate=(id='a',x=400)=>({x,y:40,w:36,h:460,relay:id});
const laser=()=>({x:480,y:160,w:25,h:90,axis:'y',distance:150,period:3,phase:0,kind:'laser'});

test('valid first room produces bounded diagnostics without critical errors',()=>{
  const output=SV.analyzeWorkshopRoom(room());
  assert.equal(output.geometry.errors,0);
  assert.equal(output.connections.targetCount,3);
  assert.equal(output.complexity.collectibles,2);
  assert.equal(output.dependencies.length,0);
  assert.equal(output.ok,true,output.description);
});
test('diagnostic description explicitly disclaims puzzle solvability',()=>{
  const report=SV.analyzeWorkshopRoom(room());
  assert.ok(report.description.includes('does not prove playability'));
  assert.ok(report.description.includes('geometrically connected'));
});
test('complexity recognizes both required realities and one lower-bound transition',()=>{
  const summary=SV.analyzeWorkshopRoom(room()).complexity;
  assert.equal(summary.realityCoverage,2);
  assert.equal(summary.realityTransitionsLowerBound,1);
});
test('room with Chrono objectives exercises three-phase coverage',()=>{
  const r=room();r.shards.push({x:720,y:480,reality:2});
  const report=SV.analyzeWorkshopRoom(r);
  assert.equal(report.complexity.realityCoverage,3);
  assert.equal(report.complexity.realityTransitionsLowerBound,2);
});
test('analysis avoids direct mutation of authored geometry',()=>{
  const r=room(),serialized=JSON.stringify(r);
  SV.analyzeWorkshopRoom(r);
  assert.equal(JSON.stringify(r),serialized);
});
test('static geometry errors stop further analysis safely',()=>{
  const r=room();r.spawn.x=-80;
  const report=SV.analyzeWorkshopRoom(r);
  assert.equal(report.ok,false);
  assert.ok(issues(report).includes('static-geometry-error'));
  assert.equal(report.connections.explored,0);
});
test('invalid graph resolution is refused instead of creating huge arrays',()=>{
  assert.throws(()=>SV.analyzeWorkshopRoom(room(),{grid:1}),/grid/);
  assert.throws(()=>SV.analyzeWorkshopRoom(room(),{grid:100}),/grid/);
});
test('risk grid uses a finite raster size for all valid cell sizes',()=>{
  for(const cell of [8,12,20,40,80]){
    const map=SV.workshopRiskMap(room(),{cell});
    assert.equal(map.values.length,map.columns*map.rows);
    assert.ok(map.values.every(Number.isFinite));
  }
});
test('empty room threat map has no exposure',()=>{
  const risk=SV.workshopRiskMap(room());
  assert.equal(risk.max,0);assert.equal(risk.min,0);
  assert.equal(risk.mean,0);
});
test('a static hazard contributes to risk only when its reality mask is active',()=>{
  const r=room();r.hazards=[{x:400,y:400,w:60,h:60,mask:4}];
  const risk=SV.workshopRiskMap(r);
  assert.equal(risk.byPhase[0],0);
  assert.equal(risk.byPhase[1],0);
  assert.ok(risk.byPhase[2]>0);
});
test('a moving laser sweep contributes a bounded risk footprint',()=>{
  const r=room();r.machines.push(laser());
  const risk=SV.workshopRiskMap(r);
  assert.ok(risk.max>0&&risk.max<=4);
  assert.ok(risk.mean>0);
  assert.ok(risk.byPhase.every(n=>n>0));
});
test('risk mapping can be switched off without skipping structural analysis',()=>{
  const report=SV.analyzeWorkshopRoom(room(),{includeRisk:false});
  assert.equal(report.risk.values.length,0);
  assert.equal(report.connections.targetCount,3);
});
test('hazard overlapping the spawn reports a critical finding',()=>{
  const r=room();r.hazards.push({x:64,y:466,w:25,h:34});
  const report=SV.analyzeWorkshopRoom(r);
  assert.equal(report.ok,false);
  assert.ok(issues(report).includes('hazard-at-spawn')||issues(report).includes('static-geometry-error'));
});
test('hazard near an objective is flagged for playtesting',()=>{
  const r=room();r.hazards.push({x:210,y:470,w:25,h:25});
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('hazard-on-objective')||issues(report).includes('static-geometry-error'));
});
test('laser and platform annotations are distinguishable',()=>{
  const r=room();r.machines=[laser(),{x:330,y:380,w:70,h:14,axis:'x',distance:90,period:2.4,phase:0,kind:'platform'}];
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('moving-platform'));
  assert.ok(issues(report).includes('moving-laser-sweep'));
  assert.equal(report.complexity.movingThreats,1);
  assert.equal(report.complexity.movingPlatforms,1);
});
test('relay without a linked gate is identified as unused',()=>{
  const r=room();r.relays=[sampleRelay()];
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('relay-unlinked'));
});
test('pressure plate without a linked gate produces an authoring warning',()=>{
  const r=room();r.plates=[samplePlate()];
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('plate-unlinked'));
});
test('linked pressure plate is identified as a phase echo mechanic',()=>{
  const r=room();r.plates=[samplePlate()];r.gates=[sampleGate('echo-a',700)];
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('phase-echo-necessary'));
});
test('relay behind its own full-height gate triggers conservative self-lock warning',()=>{
  const r=room();r.relays=[sampleRelay('a',550)];r.gates=[sampleGate('a',400)];
  const report=SV.analyzeWorkshopRoom(r,{grid:16});
  assert.ok(report.dependencies.find(d=>d.id==='a').possibleSelfLock);
  assert.ok(issues(report).includes('gate-self-lock'));
});
test('relay before its gate is not misreported as a self-lock',()=>{
  const r=room();r.relays=[sampleRelay('a',270)];r.gates=[sampleGate('a',400)];
  const report=SV.analyzeWorkshopRoom(r,{grid:16});
  assert.equal(report.dependencies.find(d=>d.id==='a').possibleSelfLock,false);
});
test('many phase-only walls create a readability warning',()=>{
  const r=room();for(let i=0;i<7;i++)r.solids.push({x:120+i*100,y:200,w:12,h:80,mask:2});
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('many-phase-walls'));
});
test('many collectibles in one reality create a cluster warning',()=>{
  const r=room();r.shards=[...Array.from({length:6},(_,i)=>({x:170+i*90,y:480,reality:0})),
    {x:580,y:58,reality:1}];
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('fragment-cluster'));
});
test('portal close to start triggers an intentional route prompt',()=>{
  const r=room();r.exit.x=165;r.exit.y=438;
  const report=SV.analyzeWorkshopRoom(r);
  assert.ok(issues(report).includes('portal-proximity'));
});
test('a canonical project aggregates diagnostics across its authored rooms',()=>{
  const project=copy(SV.newWorkshopProject(100));
  const result=SV.analyzeWorkshopProject(project);
  assert.equal(result.rooms.length,1);
  assert.equal(result.project,project.name);
  assert.ok(Number.isFinite(result.indicativeComplexity));
});
test('invalid workshop documents are refused by project analysis',()=>{
  const p=copy(SV.newWorkshopProject(100));p.rooms[0].room.shards[0].reality=4;
  assert.throws(()=>SV.analyzeWorkshopProject(p),/invalid/);
});
test('analysis text includes each room and no guarantee of solved geometry',()=>{
  const report=SV.analyzeWorkshopProject(copy(SV.newWorkshopProject(100)));
  const text=SV.describeWorkshopAnalysis(report);
  assert.ok(text.includes('Room 1'));
  assert.ok(text.includes('not a difficulty rating'));
});
test('random seeded hazards produce finite exposure and diagnostic counts',()=>{
  let seed=890321;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let trial=0;trial<20;trial++){
    const r=room();
    r.hazards=Array.from({length:4},()=>({x:Math.floor(next()*800+50),y:Math.floor(next()*400+40),w:20,h:12}));
    const report=SV.analyzeWorkshopRoom(r,{grid:32});
    assert.ok(Number.isFinite(report.complexity.estimatedInteractionUnits));
    assert.ok(report.risk.values.every(Number.isFinite));
    assert.ok(Array.isArray(report.findings));
  }
});
