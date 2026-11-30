'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-dependencies-'));
const target=path.join(tmp,'bundle.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-dependencies.ts','--strict','--module','none','--target','ES2020','--lib','ES2020,DOM','--outFile',target],{cwd:root});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(target,'utf8'),sandbox);
  const S=sandbox.SV;const copy=x=>JSON.parse(JSON.stringify(x));
  const base=()=>copy(S.newWorkshopProject().rooms[0].room);
  const relay=()=>{const r=base();r.relays=[{x:220,y:480,reality:0,id:'relay-a'}];
    r.gates=[{x:440,y:40,w:36,h:460,relay:'relay-a'}];return r;};
  const plate=()=>{const r=base();r.plates=[{x:220,y:466,w:60,h:34,id:'echo-a',reality:0}];
    r.gates=[{x:440,y:40,w:36,h:460,relay:'echo-a'}];return r;};
  const plan=(room=base(),opts={})=>copy(S.analyzeWorkshopDependencies(room,opts));
  test('empty room dependency graph has no stages after baseline',()=>{
    const p=plan();assert.equal(p.nodes.length,0);assert.equal(p.stages.length,1);assert.equal(p.unresolved.length,0);
  });
  test('default room exit is geometrically reachable',()=>assert.equal(plan().exitGeometricallyReachable,true));
  test('relay connects to the correct gate index',()=>{
    const p=plan(relay());assert.deepEqual(p.nodes[0].gates,[0]);assert.equal(p.nodes[0].gateCount,1);
  });
  test('relay stage opens its gate',()=>{
    const p=plan(relay());assert.equal(p.stages.length,2);assert.deepEqual(p.stages[1].opened,['relay-a']);
  });
  test('relay is reachable when located left of the blocked wall',()=>{
    const p=plan(relay());assert.equal(p.allDependenciesGeometricallyReachable,true);
  });
  test('an exit behind a closed gate is not reached in the initial stage',()=>{
    const p=plan(relay());assert.equal(p.stages[0].exitReachable,false);assert.equal(p.stages[1].exitReachable,true);
  });
  test('opening an important gate affects reachable targets',()=>{
    const p=plan(relay());assert.ok(p.influence.some(i=>i.id==='relay-a'&&i.additionalTargets>0));
  });
  test('pressure plates participate in the geometric dependency graph',()=>{
    const p=plan(plate());assert.equal(p.nodes[0].kind,'plate');assert.equal(p.stages.length,2);
  });
  test('pressing a plate is not assumed if the option disables plate activation',()=>{
    const p=plan(plate(),{treatPlatesAsActivatable:false});assert.equal(p.stages.length,1);
    assert.ok(p.unresolved.includes('echo-a'));
  });
  test('a dependency behind its own gate is reported unresolved',()=>{
    const r=relay();r.relays[0].x=710;const p=plan(r);
    assert.ok(p.unresolved.includes('relay-a'));assert.ok(p.loops.some(l=>l.ids.includes('relay-a')));
  });
  test('unresolved chains require real human movement proof',()=>{
    const r=relay();r.relays[0].x=710;const p=plan(r);
    assert.ok(p.loops.every(loop=>loop.requiresManualProof));assert.match(p.analysisCaveat,/not proof/i);
  });
  test('source descriptions report phase names and static position',()=>{
    const r=relay();r.relays[0].reality=2;const p=plan(r);
    assert.equal(p.nodes[0].phase,2);assert.equal(p.nodes[0].x,220);
  });
  test('dependent gate may use multiple rectangles of the same relay',()=>{
    const r=relay();r.gates.push({x:520,y:40,w:32,h:460,relay:'relay-a'});
    const p=plan(r);assert.equal(p.nodes[0].gateCount,2);assert.deepEqual(p.nodes[0].gates,[0,1]);
  });
  test('without gate impact, source is a low-impact design cue',()=>{
    const r=base();r.relays=[{x:180,y:480,reality:0,id:'noop'}];
    const p=plan(r);assert.equal(p.influence[0].benefit,'none');
    assert.ok(p.improvement.some(i=>/no security gate/.test(i)));
  });
  test('invalid grid settings are rejected',()=>{
    for(const x of [0,1,7,65,NaN,Infinity,-1])assert.throws(()=>plan(base(),{cellSize:x}),/settings/);
  });
  test('valid grid settings include minimum and maximum',()=>{
    assert.ok(plan(base(),{cellSize:8}).stages.length);
    assert.ok(plan(base(),{cellSize:64}).stages.length);
  });
  test('limits on dependency counts are checked',()=>{
    assert.throws(()=>plan(relay(),{maxDependencies:0}),/settings/);
    assert.throws(()=>plan(relay(),{maxDependencies:101}),/settings/);
    assert.throws(()=>plan(relay(),{maxDependencies:1.5}),/settings/);
  });
  test('dependency budget rejects excess relays',()=>{
    const r=relay();r.relays.push({x:300,y:480,reality:2,id:'relay-b'});
    assert.throws(()=>plan(r,{maxDependencies:1}),/budget/);
  });
  test('invalid geometry is rejected rather than misreported',()=>{
    const r=relay();r.gates[0].x=1000;assert.throws(()=>plan(r),/structurally valid/);
  });
  test('invalid linked gate dependency fails closed',()=>{
    const r=relay();r.gates[0].relay='missing';assert.throws(()=>plan(r),/structurally valid/);
  });
  test('duplicate source IDs are rejected by schema',()=>{
    const r=relay();r.plates=[{x:120,y:466,w:50,h:34,reality:0,id:'relay-a'}];
    assert.throws(()=>plan(r),/structurally valid|unique/);
  });
  test('a disconnected source remains unresolved regardless of gate activation',()=>{
    const r=relay();r.solids.push({x:590,y:40,w:38,h:460});
    r.relays[0].x=800;const p=plan(r);
    assert.ok(p.unresolved.includes('relay-a'));
  });
  test('stage counts cannot exceed number of sources plus one',()=>{
    const p=plan(relay());assert.ok(p.stages.length<=p.nodes.length+1);
  });
  test('no algorithm result modifies the authored room',()=>{
    const r=relay(),before=JSON.stringify(r);plan(r);assert.equal(JSON.stringify(r),before);
  });
  test('equivalent analysis has deterministic values',()=>{
    const r=relay();assert.deepEqual(plan(r),plan(copy(r)));
  });
  test('dependency text includes exit state and caution',()=>{
    const text=S.workshopDependencyPlanText(S.analyzeWorkshopDependencies(relay()));
    assert.match(text,/exit connected/);assert.match(text,/not proof/i);
  });
  test('linked relay name appears in human-readable graph',()=>{
    const text=S.workshopDependencyPlanText(S.analyzeWorkshopDependencies(relay()));
    assert.match(text,/relay-a/);
  });
  test('multiple sources produce separate stage/influence entries',()=>{
    const r=relay();r.relays.push({x:625,y:480,reality:0,id:'relay-b'});
    r.gates.push({x:790,y:40,w:30,h:460,relay:'relay-b'});
    const p=plan(r);assert.equal(p.nodes.length,2);assert.equal(p.influence.length,2);
  });
  test('works for bundled official rooms without mutating them',()=>{
    for(const r of S.rooms){const original=JSON.stringify(r),p=plan(r,{cellSize:24});
      assert.equal(p.nodes.length,(r.relays??[]).length+(r.plates??[]).length);
      assert.equal(JSON.stringify(r),original);}
  });
  test('project audit includes all rooms',()=>{
    const p=S.newWorkshopProject();p.rooms[0].room=relay();
    const audit=S.workshopProjectGateAudit(p,{cellSize:32});
    assert.equal(audit.plans.length,1);assert.match(audit.summary,/authored rooms/);
  });
  test('project audit rejects invalid project',()=>{
    const p=S.newWorkshopProject();p.rooms[0].room.spawn.x=9999;
    assert.throws(()=>S.workshopProjectGateAudit(p),/invalid workshop/);
  });
  test('frozen Chrono machinery is not modeled as static cover',()=>{
    const r=relay();r.machines=[{x:100,y:80,w:20,h:120,axis:'y',distance:250,period:3,phase:0,kind:'laser'}];
    const p=plan(r);assert.ok(p.analysisCaveat.includes('moving platforms'));
  });
  test('text output is bounded for a normal room',()=>{
    assert.ok(S.workshopDependencyPlanText(S.analyzeWorkshopDependencies(base())).length<3000);
  });
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
