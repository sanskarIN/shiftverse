'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const cwd=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-revisions-'));
try{
  const output=path.join(tmp,'main.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-diff.ts',
    'src/workshop-revisions.ts','--strict','--module','none','--target','ES2020','--lib','ES2020,DOM','--outFile',output],
  {cwd});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(output,'utf8'),sandbox);
  const S=sandbox.SV,copy=x=>JSON.parse(JSON.stringify(x));
  const project=()=>copy(S.newWorkshopProject(0)),clock=()=>{let value=100;return ()=>value++;};
  const history=()=>new S.WorkshopRevisionLibrary(project(),{now:clock()});
  const changed=(p,n)=>{const next=copy(p);next.description='Revision '+n;next.updated=n;return next;};
  test('new archive contains a main branch and initial revision',()=>{
    const h=history();assert.equal(h.currentBranch,'main');assert.equal(h.headId,'r-1');assert.equal(h.revisionCount,1);
  });
  test('constructor rejects invalid project geometry',()=>{
    const p=project();p.rooms[0].room.spawn.x=2000;
    assert.throws(()=>new S.WorkshopRevisionLibrary(p),/invalid workshop/);
  });
  test('storage capacity must be bounded',()=>{
    assert.throws(()=>new S.WorkshopRevisionLibrary(project(),{maxSnapshots:1}),/limits/);
    assert.throws(()=>new S.WorkshopRevisionLibrary(project(),{maxBytes:1}),/limits/);
  });
  test('nonnegative integer clock required',()=>{
    assert.throws(()=>new S.WorkshopRevisionLibrary(project(),{now:()=>-1}),/clock/);
    assert.throws(()=>new S.WorkshopRevisionLibrary(project(),{now:()=>NaN}),/clock/);
  });
  test('new commit creates second revision and advances head',()=>{
    const h=history(),info=h.commit(changed(h.project,1),'Rework geometry');
    assert.equal(info.id,'r-2');assert.equal(h.headId,'r-2');assert.equal(h.revisionCount,2);
  });
  test('head project is copied on retrieval',()=>{
    const h=history(),p=h.project;p.name='Mutation';assert.notEqual(h.project.name,p.name);
  });
  test('commit protects caller-owned project from mutation',()=>{
    const h=history(),p=changed(h.project,2),text=JSON.stringify(p);h.commit(p,'Update');
    assert.equal(JSON.stringify(p),text);
  });
  test('identical project cannot create empty revision',()=>{
    const h=history();assert.throws(()=>h.commit(h.project,'No change'),/No changes/);
  });
  test('commit requires a bounded nonblank message',()=>{
    const h=history(),p=changed(h.project,1);
    assert.throws(()=>h.commit(p,''),/title and message/);
    assert.throws(()=>h.commit(p,'x'.repeat(251)),/title and message/);
  });
  test('commit fails with a stale expected head',()=>{
    const h=history();h.commit(changed(h.project,1),'First');
    assert.throws(()=>h.commit(changed(h.project,2),'Stale','Title','r-1'),/head changed/);
  });
  test('monotonic clock is enforced for later commits',()=>{
    const h=new S.WorkshopRevisionLibrary(project(),{now:()=>1});h.commit(changed(h.project,1),'First');
    assert.equal(h.revisionCount,2);
  });
  test('commit rollback preserves prior graph when time goes backward',()=>{
    let time=100;const h=new S.WorkshopRevisionLibrary(project(),{now:()=>time});
    h.commit(changed(h.project,1),'First');time=99;
    assert.throws(()=>h.commit(changed(h.project,2),'Second'),/monotonic/);assert.equal(h.revisionCount,2);
  });
  test('named branches reference the selected head by default',()=>{
    const h=history();h.branch('experiment');assert.equal(h.branches.experiment,'r-1');
  });
  test('branch naming prevents collisions and unsafe identifiers',()=>{
    const h=history();h.branch('alternative');
    for(const name of ['alternative','constructor','__proto__','A SPACE','Upper',''])
      assert.throws(()=>h.branch(name),/Branch name/);
  });
  test('switch changes selected branch but does not rewrite revisions',()=>{
    const h=history();h.branch('other');h.switch('other');assert.equal(h.currentBranch,'other');
    assert.equal(h.revisionCount,1);
  });
  test('unknown branches cannot be switched to',()=>assert.throws(()=>history().switch('missing'),/Unknown revision branch/));
  test('revisions on an alternate branch do not move main head',()=>{
    const h=history();h.branch('alternate');h.switch('alternate');h.commit(changed(h.project,1),'Alt');
    assert.equal(h.branches.main,'r-1');assert.equal(h.branches.alternate,'r-2');
  });
  test('commit message and room counts are displayed in revision info',()=>{
    const h=history(),info=h.commit(changed(h.project,1),'Fix puzzle');
    assert.equal(info.rooms,1);assert.equal(info.message,'Fix puzzle');assert.ok(info.objects>0);
  });
  test('list filters history by branch ancestry',()=>{
    const h=history();h.branch('sandbox');h.switch('sandbox');h.commit(changed(h.project,1),'Sandbox');
    assert.equal(h.list('main').length,1);assert.equal(h.list('sandbox').length,2);
  });
  test('listing an unknown branch fails closed',()=>assert.throws(()=>history().list('none'),/Unknown revision branch/));
  test('preview restore reports changes without modifying head',()=>{
    const h=history();h.commit(changed(h.project,1),'First');const a=h.headId;
    const preview=h.previewRestore('r-1');assert.equal(h.headId,a);assert.ok(preview.changes.changes.length>0);
  });
  test('preview restore identifies ancestral revisions',()=>{
    const h=history();h.commit(changed(h.project,1),'First');
    assert.equal(h.previewRestore('r-1').isAncestor,true);
  });
  test('restoring creates a new revision rather than destroying history',()=>{
    const h=history();h.commit(changed(h.project,1),'First');h.restore('r-1');
    assert.equal(h.headId,'r-3');assert.equal(h.project.description,project().description);
  });
  test('cannot restore the current head',()=>assert.throws(()=>history().restore('r-1'),/Already at/));
  test('diff reports modified project fields',()=>{
    const h=history();h.commit(changed(h.project,1),'First');const diff=h.compare('r-1','r-2');
    assert.ok(diff.changes.some(x=>x.path==='description'));
  });
  test('revisions on two branches share common ancestor',()=>{
    const h=history();h.branch('other');h.commit(changed(h.project,1),'Main');
    h.switch('other');h.commit(changed(h.project,2),'Other');
    assert.equal(h.commonAncestor('r-2','r-3'),'r-1');
  });
  test('three-way merge preview never moves current head',()=>{
    const h=history();h.branch('other');h.commit(changed(h.project,1),'Main');
    h.switch('other');h.commit(changed(h.project,2),'Other');h.switch('main');
    const before=h.headId,p=h.mergePreview('other');assert.equal(h.headId,before);
    assert.ok(p.merged.conflicts.length>0);
  });
  test('unresolved merge conflicts cannot be accepted',()=>{
    const h=history();h.branch('other');h.commit(changed(h.project,1),'Main');
    h.switch('other');h.commit(changed(h.project,2),'Other');h.switch('main');
    assert.throws(()=>h.acceptMerge(h.mergePreview('other')),/Unresolved/);
  });
  test('nonoverlapping changes can be merged and committed',()=>{
    const h=history();h.branch('other');const main=changed(h.project,1);h.commit(main,'Main');
    h.switch('other');const other=h.project;other.name='New name';h.commit(other,'Other');h.switch('main');
    const preview=h.mergePreview('other');assert.equal(preview.merged.ok,true);
    const info=h.acceptMerge(preview);assert.equal(h.project.name,'New name');assert.equal(info.id,'r-4');
  });
  test('merge preview is invalidated when branch head advances',()=>{
    const h=history();h.branch('other');h.switch('other');const p=h.project;p.name='Revision';h.commit(p,'Alt');
    h.switch('main');const preview=h.mergePreview('other');h.commit(changed(h.project,1),'Main');
    assert.throws(()=>h.acceptMerge(preview),/Head moved/);
  });
  test('cannot delete main or currently selected branch',()=>{
    const h=history();h.branch('other');assert.throws(()=>h.deleteBranch('main'),/Cannot delete/);
    h.switch('other');assert.throws(()=>h.deleteBranch('other'),/Cannot delete/);
  });
  test('deleting independent branch prunes unreachable snapshots',()=>{
    const h=history();h.branch('other');h.switch('other');h.commit(changed(h.project,1),'Alt');
    h.switch('main');assert.equal(h.deleteBranch('other'),1);assert.equal(h.revisionCount,1);
  });
  test('deleting a branch does not delete shared ancestors',()=>{
    const h=history();h.commit(changed(h.project,1),'Main');h.branch('other');
    h.switch('other');h.commit(changed(h.project,2),'Alt');h.switch('main');
    h.deleteBranch('other');assert.equal(h.revisionCount,2);
  });
  test('export then import restores heads and revision content',()=>{
    const h=history();h.commit(changed(h.project,1),'First');h.branch('other');
    const restored=S.WorkshopRevisionLibrary.import(h.export(),{now:clock()});
    assert.equal(restored.headId,h.headId);assert.deepEqual(copy(restored.project),copy(h.project));
  });
  test('archive version mismatch fails import',()=>{
    const g=JSON.parse(history().export());g.schema=99;
    assert.throws(()=>S.WorkshopRevisionLibrary.import(JSON.stringify(g)),/Unrecognized/);
  });
  test('archive checks each revision fingerprint',()=>{
    const g=JSON.parse(history().export());g.revisions[0].project.name='Tampered';
    assert.throws(()=>S.WorkshopRevisionLibrary.import(JSON.stringify(g)),/invalid snapshot/);
  });
  test('archive rejects duplicate revision identifiers',()=>{
    const h=history();h.commit(changed(h.project,1),'First');const g=JSON.parse(h.export());
    g.revisions[1].id='r-1';assert.throws(()=>S.WorkshopRevisionLibrary.import(JSON.stringify(g)),/Duplicate archive/);
  });
  test('archive rejects missing parent references',()=>{
    const h=history();h.commit(changed(h.project,1),'First');const g=JSON.parse(h.export());
    g.revisions[1].parent='r-100';assert.throws(()=>S.WorkshopRevisionLibrary.import(JSON.stringify(g)),/parent is missing/);
  });
  test('archive rejects unknown branch head revision',()=>{
    const g=JSON.parse(history().export());g.heads.main='r-999';
    assert.throws(()=>S.WorkshopRevisionLibrary.import(JSON.stringify(g)),/invalid branch head/);
  });
  test('archive rejects parent cycles rather than recursing forever',()=>{
    const h=history();h.commit(changed(h.project,1),'First');const g=JSON.parse(h.export());
    g.revisions[0].parent='r-2';assert.throws(()=>S.WorkshopRevisionLibrary.import(JSON.stringify(g)),/cycle|initial snapshot/);
  });
  test('import rejects malformed text and oversized archives',()=>{
    assert.throws(()=>S.WorkshopRevisionLibrary.import('{bad enough input'),/not valid JSON/);
    assert.throws(()=>S.WorkshopRevisionLibrary.import('x'.repeat(16*1024*1024+1)),/safe import limit/);
  });
  test('creating too many branch names reaches the cap',()=>{
    const h=history();for(let i=0;i<11;i++)h.branch('b'+i);
    assert.throws(()=>h.branch('too-many'),/At most twelve/);
  });
  test('max snapshot capacity causes safe rollback',()=>{
    const h=new S.WorkshopRevisionLibrary(project(),{maxSnapshots:2,now:clock()});
    h.commit(changed(h.project,1),'First');assert.throws(()=>h.commit(changed(h.project,2),'Second'),/full/);
    assert.equal(h.revisionCount,2);assert.equal(h.headId,'r-2');
  });
  test('both main and alternative branch states stay in local history only',()=>{
    const official=JSON.stringify(S.rooms),h=history();h.branch('other');
    h.switch('other');h.commit(changed(h.project,1),'Alt');h.switch('main');
    assert.equal(JSON.stringify(S.rooms),official);
  });
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
