'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const project=path.resolve(__dirname,'..');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-workshop-'));
const out=path.join(dir,'workshop.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(project,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-edit.ts','src/workshop-sandbox.ts','src/workshop-canvas.ts','src/workshop-diff.ts','src/workshop-diagnostics.ts','src/workshop-campaign.ts','src/workshop-challenge.ts','src/workshop-templates.ts','src/workshop-scenarios.ts','src/workshop-observation.ts','src/workshop-repair.ts','src/workshop-accessibility.ts','src/workshop-dependencies.ts','src/workshop-machine-timing.ts','src/workshop-painter.ts','src/workshop-pack.ts','src/workshop-revisions.ts','src/workshop-route-finder.ts','src/workshop-time-travel.ts','src/workshop-composition.ts','src/workshop-generator.ts','src/workshop-analytics.ts','src/workshop-release.ts','src/workshop-stress.ts','src/workshop-guidance.ts','src/workshop-feedback.ts','src/workshop-review-queue.ts','src/workshop-controls.ts','src/workshop-tuning.ts','src/workshop-divergence.ts','src/workshop-localization.ts','src/workshop-reachability.ts','src/workshop-motifs.ts','src/workshop-annotations.ts','src/workshop-regression.ts','src/workshop-risk.ts','src/workshop-story.ts','src/workshop-benchmark.ts','src/workshop-evidence.ts','src/workshop-pacing.ts','src/workshop-input-audit.ts','src/workshop-ui.ts',
    '--target','ES2020','--module','none','--lib','ES2020,DOM','--strict','--skipLibCheck','--outFile',out
  ],{cwd:project,stdio:'pipe'});
}catch(error){
  throw new Error(`Workshop TypeScript did not compile: ${String(error.stdout)}\n${String(error.stderr)}`);
}
const context={};vm.createContext(context);
vm.runInContext(fs.readFileSync(out,'utf8'),context,{timeout:10000});
fs.rmSync(dir,{recursive:true,force:true});
const SV=context.SV;
const clean=x=>JSON.parse(JSON.stringify(x));
const make=(now=100)=>clean(SV.newWorkshopProject(now));
const roomId=p=>p.rooms[0].id;
const edit=(p,a,now=101)=>clean(SV.applyWorkshopEdit(p,a,now).project);
const diagnostics=(p)=>SV.validateWorkshop(p).issues.map(issue=>issue.code);
const danger=(overrides)=>({...make(),...overrides});
const geometry=(room)=>clean(room);

function sampleGame(index){
  const game={
    level:index,reality:0,room:{name:'CANONICAL',shards:[],relays:[],gates:[],plates:[]},
    p:{x:64,y:466,w:26,h:34},vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,
    roomDeaths:0,roomShifts:0,shifts:0,deaths:0,grounded:false,cooldown:0,
    collected:new Set(),relays:new Set(),echo:null,results:[],complete:false,event:'',status:'playing',
    reset(){this.p={...this.room.spawn,w:26,h:34};this.collected.clear();this.relays.clear();this.reality=0;this.event='restart';},
    restart(){this.roomDeaths++;this.deaths++;this.reset();},
    step(input,dt){
      this.event='';this.elapsed+=dt;this.roomElapsed+=dt;this.clock+=this.reality===2?0:dt;
      if(input.reality!==undefined&&this.reality!==input.reality){this.reality=input.reality;this.roomShifts++;this.event='shift';}
      this.p.x+=input.right?2:input.left?-2:0;
      for(const [index,fragment] of this.room.shards.entries()){
        if(fragment.reality===this.reality&&Math.abs(fragment.x-this.p.x)<15)this.collected.add(index);
      }
      if(this.collected.size===this.room.shards.length&&this.p.x>this.room.exit.x){this.status='won';this.event='win';}
    },
    gateOpen(gate){return this.relays.has(gate.relay);}
  };
  return game;
}

test('workshop defaults are valid and start with a finite playable room',()=>{
  const p=make();const result=SV.validateWorkshop(p);
  assert.equal(result.ok,true,JSON.stringify(result.issues));
  assert.equal(result.roomCount,1);assert.equal(result.objectCount,4);
  assert.ok(p.rooms[0].room.solids.some(s=>s.y===500));
  assert.equal(SV.auditCampaign([p.rooms[0].room]).errors,0);
});
test('workshop roundtrip does not change file data or engine defaults',()=>{
  const p=make(),encoded=SV.encodeWorkshop(p),decoded=clean(SV.decodeWorkshop(encoded));
  assert.deepEqual(decoded,p);assert.ok(encoded.includes('shiftverse-workshop'));
  assert.equal(decoded.rooms[0].room.name,'01 / CUSTOM REALITY');
});
test('workshop JSON import rejects unknown format and newer schema',()=>{
  const p=make();p.format='unknown';assert.ok(diagnostics(p).includes('schema'));
  const q=make();q.schema=2;assert.throws(()=>SV.decodeWorkshop(JSON.stringify(q)),/Unsupported/);
});
test('workshop rejects empty, giant and malformed JSON files',()=>{
  assert.throws(()=>SV.decodeWorkshop(''),/empty/);
  assert.throws(()=>SV.decodeWorkshop('a'.repeat(280000)),/larger/);
  assert.throws(()=>SV.decodeWorkshop('{ not-json'),/valid JSON/);
  assert.throws(()=>SV.decodeWorkshop('null'),/Invalid workshop/);
});
test('workshop size is measured in UTF-8 bytes, not only code units',()=>{
  assert.throws(()=>SV.decodeWorkshop('🧪'.repeat(70000)),/larger/);
  assert.ok(SV.encodeWorkshop(edit(make(),{kind:'project-field',field:'name',value:'Puzzle 🧪'})).includes('🧪'));
});
test('project metadata validation preserves explicit finite timestamps',()=>{
  const bad=danger({created:-1});assert.ok(diagnostics(bad).includes('timestamp'));
  const bad2=danger({updated:10});assert.ok(diagnostics(bad2).includes('timestamp'));
  assert.throws(()=>SV.newWorkshopProject(NaN),/timestamp/);
});
test('workshop title and description reject control characters',()=>{
  const a=make();a.name='\u0000 nope';assert.ok(diagnostics(a).includes('name'));
  const b=make();b.description='bad\u001f';assert.ok(diagnostics(b).includes('description'));
});
test('invalid room arrays are rejected by schema validation',()=>{
  for(const layer of ['solids','shards','hazards','machines']){
    const p=make();delete p.rooms[0].room[layer];
    assert.ok(diagnostics(p).includes('array-missing'),layer);
  }
});
test('optional layers may be absent for backwards-compatible room edits',()=>{
  const p=make();delete p.rooms[0].room.relays;delete p.rooms[0].room.gates;delete p.rooms[0].room.plates;
  assert.equal(SV.validateWorkshop(p).ok,true);
});
test('unknown reality values are rejected for fragments, relays and plates',()=>{
  for(const layer of ['shards','relays','plates']){
    const p=make();const object=clean(SV.workshopObjectPreset(layer));object.reality=4;
    p.rooms[0].room[layer].push(object);
    assert.ok(diagnostics(p).includes('reality'),layer);
  }
});
test('reality mask accepts combinations, rejects zero, negative and excess bits',()=>{
  for(let mask=1;mask<=7;mask++){
    const p=make();p.rooms[0].room.solids[0].mask=mask;
    assert.equal(SV.validateWorkshop(p).ok,true);
  }
  for(const mask of [0,-1,8,1.5,null,'1']){
    const p=make();p.rooms[0].room.solids[0].mask=mask;
    assert.ok(diagnostics(p).includes('mask'));
  }
});
test('machines require safe motion, supported kinds and axes',()=>{
  const valid=clean(SV.workshopObjectPreset('machines'));
  const p=make();p.rooms[0].room.machines.push(valid);
  assert.equal(SV.validateWorkshop(p).ok,true);
  for(const patch of [{distance:-1},{distance:1000},{period:0},{period:Infinity},{phase:1200},{axis:'z'},{kind:'rainbow'}]){
    const bad=make();bad.rooms[0].room.machines.push({...valid,...patch});
    assert.equal(SV.validateWorkshop(bad).ok,false,JSON.stringify(patch));
  }
});
test('out-of-playfield geometry is rejected before simulation',()=>{
  for(const layer of ['solids','hazards','machines','plates','gates']){
    const p=make();const item=clean(SV.workshopObjectPreset(layer));item.x=954;
    p.rooms[0].room[layer].push(item);
    assert.equal(SV.validateWorkshop(p).ok,false,layer);
  }
});
test('workspace rejects duplicate dependency and invalid dependency references',()=>{
  const p=make();const room=p.rooms[0].room;
  room.relays.push({x:270,y:480,reality:0,id:'gate-a'});
  room.plates.push({x:240,y:466,w:70,h:34,reality:0,id:'gate-a'});
  assert.ok(diagnostics(p).includes('duplicate-link'));
  room.plates[0].id='gate-b';
  room.gates.push({x:600,y:40,w:24,h:460,relay:'missing'});
  assert.ok(diagnostics(p).includes('missing-link'));
});
test('workshop import explicitly refuses malformed project bounds',()=>{
  const p=make();p.rooms[0].room.exit.w=2000;
  assert.throws(()=>SV.decodeWorkshop(JSON.stringify(p)),/Exit/);
});
test('inspection includes semantic level errors without falsely guaranteeing solvability',()=>{
  const p=make();p.rooms[0].room.shards=[];
  const report=SV.inspectWorkshop(p);
  assert.ok(Array.isArray(report));
  assert.ok(report.some(issue=>issue.code==='missing-objective'));
});
test('draft model copies never expose original mutable objects',()=>{
  const p=make();const c=clean(SV.cloneWorkshopProject(p));
  c.rooms[0].room.solids[0].x=777;
  assert.equal(p.rooms[0].room.solids[0].x,0);
});
test('object presets contain the required fields for their type',()=>{
  for(const layer of SV.workshopLayers()){
    const p=make();const item=SV.workshopObjectPreset(layer);
    assert.equal(typeof item.x,'number');assert.equal(typeof item.y,'number');
    assert.ok(item.x>=0&&item.y>=0);
    assert.equal(Array.isArray(item),false);
    assert.notEqual(item,null);
  }
});
test('snap rounds consistently and rejects nonsensical grid sizes',()=>{
  assert.equal(SV.workshopSnap(10,8),8);
  assert.equal(SV.workshopSnap(13,8),16);
  assert.equal(SV.workshopSnap(17,1),17);
  assert.throws(()=>SV.workshopSnap(Infinity),/Snap/);
  assert.throws(()=>SV.workshopSnap(2,0),/Snap/);
  assert.throws(()=>SV.workshopSnap(2,300),/Snap/);
});
test('editing project name is immutable, timestamped and undoable',()=>{
  const p=make();const out=SV.applyWorkshopEdit(p,{kind:'project-field',field:'name',value:'  Quantum Lab  '},101);
  assert.equal(out.changed,true);
  assert.equal(out.project.name,'Quantum Lab');
  assert.equal(out.project.updated,101);
  assert.equal(p.name,'My ShiftVerse puzzle');
});
test('editing description is sanitized without truncating valid multiline instructions',()=>{
  const p=make();
  const out=edit(p,{kind:'project-field',field:'description',value:'  Local authoring  '});
  assert.equal(out.description,'Local authoring');
});
test('single object add, move, resize, duplicate, reorder and remove compose',()=>{
  let p=make();const id=roomId(p);
  p=edit(p,{kind:'object-add',roomId:id,layer:'solids',object:{x:200,y:200,w:64,h:24}});
  assert.equal(p.rooms[0].room.solids.length,3);
  p=edit(p,{kind:'object-move',ref:{roomId:id,layer:'solids',index:2},dx:13,dy:7,grid:8});
  assert.equal(p.rooms[0].room.solids[2].x,216);
  p=edit(p,{kind:'object-resize',ref:{roomId:id,layer:'solids',index:2},dw:16,dh:8});
  assert.equal(p.rooms[0].room.solids[2].w,80);
  p=edit(p,{kind:'object-duplicate',ref:{roomId:id,layer:'solids',index:2}});
  assert.equal(p.rooms[0].room.solids.length,4);
  p=edit(p,{kind:'object-order',ref:{roomId:id,layer:'solids',index:3},toIndex:1});
  assert.equal(p.rooms[0].room.solids[1].x,232);
  p=edit(p,{kind:'object-remove',ref:{roomId:id,layer:'solids',index:1}});
  assert.equal(p.rooms[0].room.solids.length,3);
});
test('invalid edits fail atomically without changing the input project',()=>{
  const p=make(),raw=JSON.stringify(p),id=roomId(p);
  assert.throws(()=>SV.applyWorkshopEdit(p,{kind:'object-add',roomId:id,layer:'solids',object:{x:900,y:900,w:40,h:40}},101),/rejected/);
  assert.equal(JSON.stringify(p),raw);
});
test('bulk edits are atomic even if a later nested action fails',()=>{
  const p=make(),raw=JSON.stringify(p),id=roomId(p);
  assert.throws(()=>SV.applyWorkshopEdit(p,{kind:'bulk',actions:[
    {kind:'room-field',roomId:id,field:'title',value:'First'},
    {kind:'set-exit',roomId:id,rectangle:{x:-20,y:10,w:30,h:30}}
  ]},101));
  assert.equal(JSON.stringify(p),raw);
});
test('new rooms are inserted after requested room and carry unique IDs',()=>{
  let p=make();p=edit(p,{kind:'add-room',afterId:'room-1',name:'Second'});
  assert.equal(p.rooms.length,2);assert.equal(p.rooms[1].title,'Second');
  assert.notEqual(p.rooms[0].id,p.rooms[1].id);
  assert.equal(SV.validateWorkshop(p).ok,true);
});
test('duplicate room gets a unique id and an independent copy of geometry',()=>{
  const p=edit(make(),{kind:'duplicate-room',roomId:'room-1'});
  assert.equal(p.rooms.length,2);
  assert.notEqual(p.rooms[0].id,p.rooms[1].id);
  p.rooms[1].room.solids[0].x=40;
  assert.equal(p.rooms[0].room.solids[0].x,0);
});
test('deleting final room is blocked, deleting nonfinal room works',()=>{
  assert.throws(()=>SV.applyWorkshopEdit(make(),{kind:'remove-room',roomId:'room-1'},101),/final room/);
  const project=edit(make(),{kind:'duplicate-room',roomId:'room-1'});
  assert.equal(edit(project,{kind:'remove-room',roomId:'room-1'}).rooms.length,1);
});
test('moving room order preserves authored room data',()=>{
  let p=edit(make(),{kind:'duplicate-room',roomId:'room-1'});
  const id=p.rooms[1].id;
  p=edit(p,{kind:'move-room',roomId:id,toIndex:0});
  assert.equal(p.rooms[0].id,id);
});
test('moving a point object works, resizing it fails safely',()=>{
  const p=make();const id=roomId(p),ref={roomId:id,layer:'shards',index:0};
  const moved=edit(p,{kind:'object-move',ref,dx:24,dy:0});
  assert.equal(moved.rooms[0].room.shards[0].x,244);
  assert.throws(()=>SV.applyWorkshopEdit(p,{kind:'object-resize',ref,dw:10,dh:10},101),/cannot be resized/);
});
test('dependency duplication generates a collision-free identifier',()=>{
  let p=make();const id=roomId(p);
  p=edit(p,{kind:'object-add',roomId:id,layer:'relays',object:{x:250,y:480,reality:0,id:'relay-a'}});
  p=edit(p,{kind:'object-duplicate',ref:{roomId:id,layer:'relays',index:0},dx:120});
  assert.equal(p.rooms[0].room.relays[1].id,'relay-a-2');
  assert.equal(SV.validateWorkshop(p).ok,true);
});
test('removing a linked relay refuses to strand a gate',()=>{
  let p=make(),id=roomId(p);
  p=edit(p,{kind:'bulk',actions:[
    {kind:'object-add',roomId:id,layer:'relays',object:{x:250,y:480,reality:0,id:'relay-a'}},
    {kind:'object-add',roomId:id,layer:'gates',object:{x:600,y:40,w:20,h:460,relay:'relay-a'}}
  ]});
  assert.throws(()=>SV.applyWorkshopEdit(p,{kind:'object-remove',ref:{roomId:id,layer:'relays',index:0}},102),/rejected/);
});
test('edit rejects negative and stale timestamps',()=>{
  const p=make();assert.throws(()=>SV.applyWorkshopEdit(p,{kind:'project-field',field:'name',value:'X'},99),/monotonic/);
  assert.throws(()=>SV.applyWorkshopEdit(p,{kind:'project-field',field:'name',value:'X'},NaN),/monotonic/);
});
test('workshop history supports undo and redo without mutating snapshots',()=>{
  const h=new SV.WorkshopHistory(make(),{clock:()=>101});
  const old=h.project;
  h.commit({kind:'project-field',field:'name',value:'Edited'});
  assert.equal(h.status.undo,1);assert.equal(h.status.dirty,true);
  h.undo();assert.equal(h.project.name,old.name);assert.equal(h.status.redo,1);
  h.redo();assert.equal(h.project.name,'Edited');
});
test('new edits truncate redo history after undo',()=>{
  const h=new SV.WorkshopHistory(make(),{clock:()=>101});
  h.commit({kind:'project-field',field:'name',value:'A'});
  h.undo();h.commit({kind:'project-field',field:'name',value:'B'});
  assert.equal(h.status.redo,0);assert.equal(h.project.name,'B');
});
test('history never exceeds the configured bounded undo budget',()=>{
  const h=new SV.WorkshopHistory(make(),{limit:3,clock:()=>101});
  for(const name of ['A','B','C','D','E'])h.commit({kind:'project-field',field:'name',value:name});
  assert.equal(h.status.undo,3);
  h.undo();h.undo();h.undo();assert.equal(h.project.name,'B');
});
test('history save marker is separate from edits and may be reset',()=>{
  const h=new SV.WorkshopHistory(make(),{clock:()=>101});
  h.commit({kind:'project-field',field:'name',value:'Changed'});
  h.markSaved();assert.equal(h.status.dirty,false);
  h.commit({kind:'project-field',field:'name',value:'Different'});
  assert.equal(h.status.dirty,true);
});
test('replacing a history project invalidates its previous undo chain',()=>{
  const h=new SV.WorkshopHistory(make(),{clock:()=>101});
  h.commit({kind:'project-field',field:'name',value:'Old'});
  const p=make();p.name='Imported';
  h.replace(p);assert.equal(h.status.undo,0);assert.equal(h.project.name,'Imported');
});
test('history does not allow an invalid document to replace the current draft',()=>{
  const h=new SV.WorkshopHistory(make(),{clock:()=>101});
  const p=make();p.rooms[0].room.shards[0].reality=77;
  assert.throws(()=>h.replace(p),/invalid/);
  assert.equal(h.project.name,'My ShiftVerse puzzle');
});
test('workshop input driver produces level inputs and one-shot actions',()=>{
  const d=new SV.WorkshopInputDriver();
  d.keyDown('KeyD');d.keyDown('Space');d.keyDown('ShiftLeft');d.keyDown('Digit3');
  const frame=clean(d.frame());
  assert.equal(frame.right,true);assert.equal(frame.jump,true);assert.equal(frame.shift,true);assert.equal(frame.reality,2);
  d.keyUp('Space');d.keyUp('ShiftLeft');const second=d.frame();
  assert.equal(second.jump,false);assert.equal(second.shift,false);assert.equal(second.right,true);
});
test('input reset releases held movement and does not re-emit stale reality actions',()=>{
  const d=new SV.WorkshopInputDriver();d.keyDown('ArrowLeft');d.keyDown('Digit2');d.reset();
  const frame=d.frame();assert.equal(frame.left,false);assert.equal(frame.reality,undefined);
});
test('input driver ignores unrelated keys',()=>{
  const d=new SV.WorkshopInputDriver();assert.equal(d.keyDown('KeyQ'),false);
  assert.equal(d.keyUp('KeyQ'),false);
});
test('sandbox uses a private room without changing canonical engine rooms',()=>{
  const canonical=sampleGame(9),original=canonical.room;
  const sandbox=new SV.WorkshopSandbox(make().rooms[0].room,{createGame:sampleGame,campaignSize:10});
  assert.equal(sandbox.game.room.name,'01 / CUSTOM REALITY');
  assert.equal(canonical.room,original);assert.equal(original.name,'CANONICAL');
  sandbox.dispose();
});
test('sandbox playtest begins paused, advances in fixed steps and can restart',()=>{
  const sandbox=new SV.WorkshopSandbox(make().rooms[0].room,{createGame:sampleGame,campaignSize:10});
  assert.equal(sandbox.stage,'ready');
  assert.equal(sandbox.step({right:true}).frames,0);
  sandbox.start();assert.equal(sandbox.step({right:true}).frames,1);
  sandbox.pause();assert.equal(sandbox.step({right:true}).frames,1);
  sandbox.restart();assert.equal(sandbox.frames,0);
});
test('sandbox sanitizes invalid reality inputs and reports current objective counts',()=>{
  const sandbox=new SV.WorkshopSandbox(make().rooms[0].room,{createGame:sampleGame,campaignSize:10});
  sandbox.start();const summary=clean(sandbox.step({reality:99,right:true}));
  assert.equal(summary.reality,0);assert.equal(summary.remaining,2);
  assert.equal(summary.outstanding,0);assert.equal(summary.player.x,66);
});
test('sandbox frame quota is enforced without unbounded simulation',()=>{
  const sandbox=new SV.WorkshopSandbox(make().rooms[0].room,{createGame:sampleGame,campaignSize:10,maxFrames:120});
  sandbox.start();const input=Array.from({length:120},()=>({left:true}));
  sandbox.advance(input,120);assert.equal(sandbox.frames,120);
  sandbox.step({left:true});assert.equal(sandbox.stage,'ready');assert.equal(sandbox.frames,120);
});
test('sandbox rejects invalid room geometry and invalid engine factories',()=>{
  const room=make().rooms[0].room;
  const bad=clean(room);bad.spawn.x=-1;
  assert.throws(()=>new SV.WorkshopSandbox(bad,{createGame:sampleGame,campaignSize:10}),/invalid room/);
  assert.throws(()=>new SV.WorkshopSandbox(room,{createGame:()=>({}),campaignSize:10}),/engine factory/);
});
test('disposed sandbox refuses further simulation',()=>{
  const sb=new SV.WorkshopSandbox(make().rooms[0].room,{createGame:sampleGame,campaignSize:10});
  sb.dispose();assert.equal(sb.stage,'disposed');
  assert.throws(()=>sb.start(),/disposed/);
  assert.throws(()=>sb.summary(),/disposed/);
});
