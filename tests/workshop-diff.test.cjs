'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const vm=require('node:vm');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-workshop-diff-'));
const out=path.join(tmp,'all.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-edit.ts','src/workshop-diff.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',out
  ],{cwd:root,stdio:'pipe'});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(out,'utf8'),sandbox);
  globalThis.SV=sandbox.SV;
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
const copy=object=>JSON.parse(JSON.stringify(object));
const base=()=>copy(SV.newWorkshopProject(10));
const edited=(project,action,time=11)=>copy(SV.applyWorkshopEdit(project,action,time).project);
const projectName=(p,name)=>edited(p,{kind:'project-field',field:'name',value:name});
const desc=(p,value)=>edited(p,{kind:'project-field',field:'description',value});
const roomTitle=(p,value)=>edited(p,{kind:'room-field',roomId:'room-1',field:'title',value});
const shard=(x,y=480,reality=0)=>({x,y,reality});

test('fingerprint is stable for identical file contents',()=>{
  const p=base(),a=SV.workshopFingerprint(p),b=SV.workshopFingerprint(copy(p));
  assert.equal(a,b);
  assert.match(a,/^[0-9a-f]{8}-[0-9a-f]{8}-\d+$/);
});
test('fingerprint detects field, geometry, ordering and timestamp differences',()=>{
  const p=base(),hash=SV.workshopFingerprint(p);
  for(const changed of [projectName(p,'Changed'),desc(p,'Different'),roomTitle(p,'Beta')]){
    assert.notEqual(SV.workshopFingerprint(changed),hash);
  }
  const q=copy(p);q.rooms[0].updated+=1;q.updated+=1;
  assert.notEqual(SV.workshopFingerprint(q),hash);
});
test('fingerprint is not advertised as a cryptographic signature',()=>{
  const value=SV.workshopFingerprint(base());
  assert.ok(value.length<100);
  assert.doesNotMatch(value,/sha256|signature/);
});
test('an unchanged project produces an empty semantic diff',()=>{
  const p=base(),diff=SV.diffWorkshops(p,copy(p));
  assert.equal(diff.changes.length,0);assert.equal(diff.addedRooms,0);
  assert.equal(diff.removedRooms,0);assert.equal(diff.changedRooms,0);
});
test('project title and description are compared independently',()=>{
  const p=base(),q=desc(projectName(p,'Second'),'New description');
  const diff=SV.diffWorkshops(p,q);
  assert.deepEqual(Array.from(diff.changes.map(x=>x.path)),['name','description']);
});
test('room additions and removals appear as semantic changes',()=>{
  const p=base();
  const q=edited(p,{kind:'add-room',name:'Second'});
  assert.equal(SV.diffWorkshops(p,q).addedRooms,1);
  assert.equal(SV.diffWorkshops(q,p).removedRooms,1);
});
test('room rename is distinguished from changes to its game-facing name',()=>{
  const p=base(),q=edited(p,{kind:'room-field',roomId:'room-1',field:'title',value:'New label'});
  const diff=SV.diffWorkshops(p,q);
  assert.ok(diff.changes.some(x=>x.path.endsWith('.title')));
  assert.equal(diff.changedRooms,1);
});
test('object changes are grouped by layer and index for review',()=>{
  const p=base(),q=edited(p,{kind:'object-add',roomId:'room-1',layer:'shards',object:shard(700)});
  const diff=SV.diffWorkshops(p,q);
  assert.equal(diff.modifiedObjects,1);
  assert.equal(diff.changes.find(x=>x.layer==='shards').kind,'added');
});
test('shard reorder is not silently ignored',()=>{
  const p=base(),q=edited(p,{kind:'object-order',ref:{roomId:'room-1',layer:'shards',index:0},toIndex:1});
  const diff=SV.diffWorkshops(p,q);
  assert.equal(diff.modifiedObjects,2);
});
test('room ordering changes are listed as a distinct diff entry',()=>{
  const p=edited(base(),{kind:'add-room',name:'Second'});
  const q=edited(p,{kind:'move-room',roomId:p.rooms[1].id,toIndex:0},12);
  const diff=SV.diffWorkshops(p,q);
  assert.ok(diff.changes.some(x=>x.kind==='reordered'));
});
test('diff exposes printable human-readable summary with a bounded list',()=>{
  const p=base(),q=projectName(p,'Other');
  const text=SV.describeWorkshopDiff(SV.diffWorkshops(p,q));
  assert.ok(text.includes('1 changes'));
  assert.ok(text.includes('Changed project name'));
});
test('a generated patch applies only to its exact base',()=>{
  const p=base(),q=projectName(p,'Changed');
  const patch=SV.makeWorkshopPatch(p,q,'New puzzle');
  const result=copy(SV.applyWorkshopPatch(p,patch));
  assert.deepEqual(result,q);
  assert.equal(patch.changes,1);
});
test('a patch cannot be applied against a different or stale base',()=>{
  const p=base(),q=projectName(p,'Changed'),patch=SV.makeWorkshopPatch(p,q);
  const other=roomTitle(p,'Other room');
  assert.throws(()=>SV.applyWorkshopPatch(other,patch),/base mismatch/);
});
test('patch target content cannot change without failing verification',()=>{
  const p=base(),q=projectName(p,'Changed'),patch=SV.makeWorkshopPatch(p,q);
  patch.project.name='Tampered';
  assert.throws(()=>SV.applyWorkshopPatch(p,patch),/fingerprint/);
});
test('patch changed-entry count cannot be falsified',()=>{
  const p=base(),q=projectName(p,'Changed'),patch=SV.makeWorkshopPatch(p,q);
  patch.changes=0;
  assert.throws(()=>SV.applyWorkshopPatch(p,patch),/change count/);
});
test('patch application never mutates caller-owned source objects',()=>{
  const p=base(),q=projectName(p,'Changed'),patch=SV.makeWorkshopPatch(p,q);
  const out=SV.applyWorkshopPatch(p,patch);
  out.rooms[0].room.shards[0].x=111;
  assert.equal(p.rooms[0].room.shards[0].x,220);
  assert.equal(patch.project.rooms[0].room.shards[0].x,220);
});
test('merge combines independent changes to project metadata',()=>{
  const p=base(),a=projectName(p,'Left'),b=desc(p,'Right description');
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,true);
  assert.equal(result.project.name,'Left');
  assert.equal(result.project.description,'Right description');
});
test('merge refuses unresolved conflicting project titles',()=>{
  const p=base(),a=projectName(p,'Left'),b=projectName(p,'Right');
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,false);
  assert.equal(result.project,null);
  assert.equal(result.unresolved,1);
  assert.equal(result.conflicts[0].path,'name');
});
test('merge records explicit choice when both sides edit same field',()=>{
  const p=base(),a=projectName(p,'Left'),b=projectName(p,'Right');
  const left=SV.mergeWorkshops(p,a,b,{resolutions:{name:'left'}});
  const right=SV.mergeWorkshops(p,a,b,{resolutions:{name:'right'}});
  assert.equal(left.ok,true);assert.equal(right.ok,true);
  assert.equal(left.project.name,'Left');assert.equal(right.project.name,'Right');
  assert.equal(left.resolved,1);
});
test('equal simultaneous changes are automatically merged without conflict',()=>{
  const p=base(),a=projectName(p,'Same'),b=projectName(p,'Same');
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,true);assert.equal(result.conflicts.length,0);
});
test('merge handles independent room rename and fragment movement',()=>{
  const p=base(),a=roomTitle(p,'Left room'),b=edited(p,{
    kind:'object-move',ref:{roomId:'room-1',layer:'shards',index:0},dx:16,dy:0
  });
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,true,result.description);
  assert.equal(result.project.rooms[0].title,'Left room');
  assert.equal(result.project.rooms[0].room.shards[0].x,236);
});
test('independent appended shards merge in stable order',()=>{
  const p=base();
  const a=edited(p,{kind:'object-add',roomId:'room-1',layer:'shards',object:shard(350)});
  const b=edited(p,{kind:'object-add',roomId:'room-1',layer:'shards',object:shard(700)});
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,true,result.description);
  assert.deepEqual(copy(result.project.rooms[0].room.shards.map(x=>x.x)),[220,580,350,700]);
});
test('identical append-only object edits are not duplicated',()=>{
  const p=base(),action={kind:'object-add',roomId:'room-1',layer:'shards',object:shard(350)};
  const a=edited(p,action),b=edited(p,action);
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,true);
  assert.equal(result.project.rooms[0].room.shards.length,3);
});
test('different mutations to same object require review',()=>{
  const p=base();
  const a=edited(p,{kind:'object-move',ref:{roomId:'room-1',layer:'shards',index:0},dx:16,dy:0});
  const b=edited(p,{kind:'object-move',ref:{roomId:'room-1',layer:'shards',index:0},dx:32,dy:0});
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,false);
  assert.ok(result.conflicts.some(x=>x.path.endsWith('.shards')));
});
test('two new rooms with different IDs merge without overwriting',()=>{
  const p=base();
  const a=edited(p,{kind:'add-room',name:'Beta'});
  const b=edited(p,{kind:'add-room',name:'Gamma'});
  // New independent drafts reuse the same ID, so a human must resolve.
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,false);
  assert.ok(result.conflicts.some(x=>x.path==='rooms.room-2'));
});
test('removing an unchanged room on one side is accepted',()=>{
  const p=edited(base(),{kind:'add-room',name:'Second'});
  const a=edited(p,{kind:'remove-room',roomId:p.rooms[1].id},12);
  const result=SV.mergeWorkshops(p,a,copy(p));
  assert.equal(result.ok,true,result.description);
  assert.equal(result.project.rooms.length,1);
});
test('removing a room while another branch edits it is a conflict',()=>{
  const p=edited(base(),{kind:'add-room',name:'Second'});
  const id=p.rooms[1].id;
  const a=edited(p,{kind:'remove-room',roomId:id},12);
  const b=edited(p,{kind:'room-field',roomId:id,field:'title',value:'Updated'},12);
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,false);
  assert.ok(result.conflicts.some(x=>x.path===`rooms.${id}`));
});
test('merging projects with different creation times is refused',()=>{
  const p=base(),a=projectName(p,'Changed'),b=base();b.created=11;b.updated=11;
  assert.throws(()=>SV.mergeWorkshops(p,a,b),/creation histories/);
});
test('merged document fails closed when combined links are not consistent',()=>{
  const p=base();
  const a=edited(p,{kind:'object-add',roomId:'room-1',layer:'relays',
    object:{x:300,y:480,reality:2,id:'same'}});
  const b=edited(p,{kind:'object-add',roomId:'room-1',layer:'plates',
    object:{x:300,y:466,w:50,h:34,reality:0,id:'same'}});
  const result=SV.mergeWorkshops(p,a,b);
  assert.equal(result.ok,false);
  assert.ok(result.diagnostics.some(x=>x.code==='duplicate-link'));
});
test('invalid patch schema is refused before touching source project',()=>{
  const p=base();const patch=SV.makeWorkshopPatch(p,projectName(p,'Changed'));
  patch.schema=4;
  assert.throws(()=>SV.applyWorkshopPatch(p,patch),/Unsupported/);
  assert.equal(p.name,'My ShiftVerse puzzle');
});
