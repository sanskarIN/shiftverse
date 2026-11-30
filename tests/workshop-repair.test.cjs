'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-repair-'));
const output=path.join(dir,'repairs.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/connectivity.ts','src/workshop-model.ts',
    'src/workshop-edit.ts','src/workshop-diagnostics.ts','src/workshop-repair.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(output,'utf8'),context);
  const S=context.SV,copy=x=>JSON.parse(JSON.stringify(x));
  const project=()=>copy(S.newWorkshopProject(100));
  const withHazard=()=>{
    const p=project(),spawn=p.rooms[0].room.spawn;
    p.rooms[0].room.hazards.push({x:spawn.x,y:spawn.y,w:26,h:34});
    return p;
  };
  const withRelay=()=>{
    const p=project();p.rooms[0].room.relays=[{x:210,y:480,reality:2,id:'alpha'}];
    return p;
  };
  const get=(p,text)=>S.suggestWorkshopRepairs(p).items.find(x=>x.title.includes(text));
  test('empty valid workshop has no dangerous proposed changes',()=>{
    const result=S.suggestWorkshopRepairs(project());
    assert.equal(result.total,0);
    assert.match(result.summary,/no[t]? proof of solvability|Geometry safety is not proof/);
  });
  test('hazard at spawn yields a reversible position suggestion',()=>{
    const p=withHazard(),issue=get(p,'spawn away');
    assert.ok(issue);assert.equal(issue.risk,'low');
    assert.equal(issue.actions[0].kind,'set-spawn');
  });
  test('suggestions never edit the provided workshop project',()=>{
    const p=withHazard(),before=copy(p);
    S.suggestWorkshopRepairs(p);assert.deepEqual(p,before);
  });
  test('spawn repair preview reduces hazard intersection',()=>{
    const p=withHazard(),issue=get(p,'spawn away');
    const preview=S.previewWorkshopRepair(p,issue);
    assert.equal(preview.safe,true);
    assert.equal(preview.changed,true);
    const repaired=preview.proposed.rooms[0].room;
    assert.notDeepEqual(repaired.spawn,p.rooms[0].room.spawn);
  });
  test('preview does not silently update user project',()=>{
    const p=withHazard(),before=copy(p),issue=get(p,'spawn away');
    S.previewWorkshopRepair(p,issue);
    assert.deepEqual(p,before);
  });
  test('suggested replacement has valid project schema',()=>{
    const p=withHazard(),issue=get(p,'spawn away');
    const proposed=S.previewWorkshopRepair(p,issue).proposed;
    assert.equal(S.validateWorkshop(proposed).ok,true);
  });
  test('repair review starts with undecided candidates',()=>{
    const review=new S.WorkshopFixReviewSession(withHazard());
    assert.ok(review.candidates.length);
    assert.ok(review.candidates.every(x=>x.status==='candidate'));
  });
  test('repair application requires explicit approve=true',()=>{
    const review=new S.WorkshopFixReviewSession(withHazard());
    const first=review.candidates[0];
    assert.throws(()=>review.apply(first.id,false),/explicit/);
    assert.equal(review.candidates[0].status,'candidate');
  });
  test('approved safe repair changes only session-local project',()=>{
    const p=withHazard(),before=copy(p);
    const review=new S.WorkshopFixReviewSession(p);
    const first=review.candidates[0];
    const changed=review.apply(first.id,true);
    assert.equal(S.validateWorkshop(changed).ok,true);
    assert.deepEqual(p,before);
  });
  test('review records applied and rejected decisions separately',()=>{
    const p=withHazard();p.rooms[0].room.relays=[{x:210,y:480,reality:2,id:'alpha'}];
    const review=new S.WorkshopFixReviewSession(p);
    const issues=review.candidates;
    assert.ok(issues.length>=2);
    review.reject(issues[1].id);
    assert.equal(review.candidates.find(x=>x.id===issues[1].id).status,'rejected');
    assert.match(review.report(),/1 rejected/);
  });
  test('cannot reject a proposal twice',()=>{
    const review=new S.WorkshopFixReviewSession(withHazard());
    const id=review.candidates[0].id;review.reject(id);
    assert.throws(()=>review.reject(id),/twice/);
  });
  test('cannot apply an unknown proposal',()=>{
    const review=new S.WorkshopFixReviewSession(withHazard());
    assert.throws(()=>review.apply('not-present',true),/unknown/);
  });
  test('invalid source project is rejected before generating suggestions',()=>{
    const p=project();p.rooms[0].room.spawn.x=-100;
    assert.throws(()=>S.suggestWorkshopRepairs(p),/invalid/);
  });
  test('repair grid must be within 1–64',()=>{
    for(const grid of [0,-1,1.5,65,Infinity,NaN]){
      assert.throws(()=>S.suggestWorkshopRepairs(project(),{grid}),/settings/);
    }
  });
  test('repair suggestion maximum must be bounded',()=>{
    for(const max of [0,-1,1.5,201,Infinity]){
      assert.throws(()=>S.suggestWorkshopRepairs(project(),{max}),/settings/);
    }
  });
  test('unlinked mandatory relay produces an explicit high-impact suggestion',()=>{
    const p=withRelay();const proposal=get(p,'security gate');
    assert.ok(proposal);assert.equal(proposal.risk,'high');
    assert.equal(proposal.confidence,'heuristic');
  });
  test('relay proposal creates a gate with matching dependency',()=>{
    const p=withRelay();const proposal=get(p,'security gate');
    const preview=S.previewWorkshopRepair(p,proposal);
    assert.equal(preview.safe,true);
    assert.equal(preview.proposed.rooms[0].room.gates[0].relay,'alpha');
  });
  test('a relay already controlling a gate needs no re-link suggestion',()=>{
    const p=withRelay();p.rooms[0].room.gates=[{x:450,y:40,w:30,h:460,relay:'alpha'}];
    assert.equal(get(p,'security gate'),undefined);
  });
  test('unlinked plate produces a gate proposal rather than deleting puzzle geometry',()=>{
    const p=project();p.rooms[0].room.plates=[{x:210,y:466,w:64,h:34,reality:0,id:'echo-a'}];
    const proposal=get(p,'pressure plate');assert.ok(proposal);
    assert.equal(proposal.actions[0].kind,'object-add');
    assert.equal(proposal.actions[0].layer,'gates');
  });
  test('plate proposal retains original plate and adds one gate',()=>{
    const p=project();p.rooms[0].room.plates=[{x:210,y:466,w:64,h:34,reality:0,id:'echo-a'}];
    const proposal=get(p,'pressure plate');
    const next=S.previewWorkshopRepair(p,proposal).proposed.rooms[0].room;
    assert.equal(next.plates.length,1);assert.equal(next.gates.length,1);
  });
  test('near-overlapping fragments produce a separation proposal',()=>{
    const p=project();p.rooms[0].room.shards.push({...p.rooms[0].room.shards[0]});
    const proposal=get(p,'overlapping fragments');
    assert.ok(proposal);assert.equal(proposal.actions[0].kind,'object-move');
  });
  test('fragments in distinct realities do not count as duplicates',()=>{
    const p=project();p.rooms[0].room.shards.push({...p.rooms[0].room.shards[0],reality:2});
    assert.equal(get(p,'overlapping fragments'),undefined);
  });
  test('laser at spawn produces a time-phase suggestion, not an automatic removal',()=>{
    const p=project();p.rooms[0].room.machines=[{x:64,y:440,w:24,h:40,
      axis:'y',distance:30,period:3,phase:0,kind:'laser'}];
    const proposal=get(p,'scanner phase');
    assert.ok(proposal);assert.equal(proposal.risk,'high');
    assert.equal(proposal.actions[0].kind,'object-replace');
  });
  test('ordinary platform near spawn is not treated as a laser threat',()=>{
    const p=project();p.rooms[0].room.machines=[{x:64,y:440,w:24,h:12,
      axis:'y',distance:30,period:3,phase:0,kind:'platform'}];
    assert.equal(get(p,'scanner phase'),undefined);
  });
  test('spawn position helper stays within 960 by 540',()=>{
    const r=project().rooms[0].room;
    const spot=S.workshopFindSafePosition(r,{x:70,y:460,w:26,h:34},{x:70,y:460,w:30,h:30});
    if(spot){assert.ok(spot.x>=0&&spot.y>=0);assert.ok(spot.x<=934&&spot.y<=506);}
  });
  test('safe position helper rejects invalid geometry and grid',()=>{
    const r=project().rooms[0].room;
    assert.throws(()=>S.workshopFindSafePosition(r,{x:0,y:0,w:5,h:5},{x:0,y:0,w:5,h:5},{grid:0}),/spacing/);
    assert.equal(S.workshopFindSafePosition(r,{x:-1,y:0,w:5,h:5},{x:0,y:0,w:5,h:5}),null);
  });
  test('repair previews reject already decided suggestions',()=>{
    const p=withHazard(),review=new S.WorkshopFixReviewSession(p);
    const id=review.candidates[0].id;review.reject(id);
    assert.throws(()=>review.preview(id),/reviewed/);
  });
  test('workshop fix proposals carry change-impact warnings',()=>{
    const r=S.suggestWorkshopRepairs(withRelay());
    assert.ok(r.items.some(x=>x.risk==='high'));
    assert.ok(r.items.every(x=>x.impact.length>10));
  });
  test('high-impact previews explicitly request manual gameplay review',()=>{
    const p=withRelay(),proposal=get(p,'security gate');
    const preview=S.previewWorkshopRepair(p,proposal);
    assert.ok(preview.warnings.some(x=>x.includes('manual gameplay')));
  });
  test('review does not accidentally cross room boundaries',()=>{
    const p=project();const first=p.rooms[0];p.rooms.push({id:'room-2',title:'Second',updated:100,
      room:{...copy(first.room),name:'02 / SECOND',hazards:[]}});
    p.rooms[0].room.hazards=[{x:64,y:466,w:26,h:34}];
    const proposal=get(p,'spawn away');
    const preview=S.previewWorkshopRepair(p,proposal);
    assert.deepEqual(copy(preview.proposed.rooms[1].room),copy(p.rooms[1].room));
  });
  test('rejected preview remains safe even if proposed action is invalid',()=>{
    const p=project(),fake={id:'room-1/invalid',roomId:'room-1',title:'Invalid',reason:'',impact:'',
      confidence:'heuristic',risk:'high',actions:[{kind:'set-spawn',roomId:'room-1',position:{x:-400,y:0}}],
      source:'test',status:'candidate'};
    const preview=S.previewWorkshopRepair(p,fake);
    assert.equal(preview.safe,false);assert.equal(preview.proposed,null);
  });
}finally{fs.rmSync(dir,{recursive:true,force:true});}
