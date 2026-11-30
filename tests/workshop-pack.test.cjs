'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const cwd=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-pack-'));
try{
  const output=path.join(tmp,'pack.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts',
    'src/workshop-sandbox.ts','src/workshop-challenge.ts','src/workshop-scenarios.ts','src/workshop-pack.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output],{cwd});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(output,'utf8'),sandbox);
  const S=sandbox.SV,copy=x=>JSON.parse(JSON.stringify(x)),project=()=>copy(S.newWorkshopProject(1234));
  const metadata={author:'Workshop creator',credits:[{name:'Workshop creator',role:'creator'}],
    disclosure:'AI assisted the implementation and automated tests.',assisted:true};
  const pack=(p=project(),opt={})=>S.createWorkshopPack(p,{metadata,...opt});
  const roundtrip=(p)=>S.decodeWorkshopPack(S.encodeWorkshopPack(p));
  const script=()=>({format:'shiftverse-workshop-script',schema:1,name:'Walking route',description:'Verify movement',actions:[
    {kind:'move',direction:'right',frames:90},{kind:'assert',predicate:{kind:'x-at-least',value:100}}]});
  test('minimal pack preserves original room data',()=>{
    const p=project(),out=pack(p);assert.deepEqual(copy(out.project),p);
  });
  test('pack schema and format are versioned',()=>{
    const p=pack();assert.equal(p.format,'shiftverse-workshop-pack');assert.equal(p.schema,1);
  });
  test('pack defaults expose provisional authorship and disclosure',()=>{
    const p=S.createWorkshopPack(project());assert.match(p.metadata.disclosure,/Review and disclose/);
    assert.equal(p.metadata.author,'Unspecified author');
  });
  test('explicit creator metadata is retained',()=>{
    const p=pack();assert.equal(p.metadata.author,'Workshop creator');assert.equal(p.metadata.credits[0].role,'creator');
  });
  test('pack round trips with the same nested project',()=>{
    const original=pack(),restored=roundtrip(original);
    assert.deepEqual(copy(restored),copy(original));
  });
  test('pack serialization is stable for same input',()=>{
    assert.equal(S.encodeWorkshopPack(pack()),S.encodeWorkshopPack(pack()));
  });
  test('pack encoding ends with newline for text tools',()=>assert.ok(S.encodeWorkshopPack(pack()).endsWith('\n')));
  test('workspace original remains unchanged when building a pack',()=>{
    const p=project(),before=JSON.stringify(p);pack(p);assert.equal(JSON.stringify(p),before);
  });
  test('invalid room geometry cannot be packaged',()=>{
    const p=project();p.rooms[0].room.spawn.x=2000;assert.throws(()=>pack(p),/invalid room geometry/);
  });
  test('invalid metadata title is rejected',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,title:''}}),/identity metadata/);
  });
  test('unknown credit roles are rejected',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,credits:[{name:'Someone',role:'thief'}]}}),/Contributor credit/);
  });
  test('creator credit is required',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,credits:[{name:'Tester',role:'testing'}]}}),/creator/);
  });
  test('assisted packs require a nonempty disclosure statement',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,disclosure:''}}),/disclosure/);
  });
  test('unassisted packs may carry empty disclosure',()=>{
    assert.equal(pack(project(),{metadata:{...metadata,assisted:false,disclosure:''}}).metadata.disclosure,'');
  });
  test('credit controls reject embedded control characters',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,credits:[{name:'Bad\u0000',role:'creator'}]}}),/Contributor credit/);
  });
  test('invalid source URLs are rejected',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,sourceUrl:'javascript:alert(1)'}}),/Source URL/);
  });
  test('bounded HTTPS source URLs can be preserved',()=>{
    const p=pack(project(),{metadata:{...metadata,sourceUrl:'https://github.com/example/repo'}});
    assert.equal(p.metadata.sourceUrl,'https://github.com/example/repo');
  });
  test('unsupported version identifiers are rejected',()=>{
    assert.throws(()=>pack(project(),{metadata:{...metadata,version:'a b'}}),/version/);
  });
  test('external-asset flag creates a license-review reminder',()=>{
    const p=pack(project(),{metadata:{...metadata,externalAssets:true}});
    assert.ok(S.reviewWorkshopPack(p).warnings.some(s=>/External assets/.test(s)));
  });
  test('assisted work creates a provenance reminder',()=>{
    assert.ok(S.reviewWorkshopPack(pack()).warnings.some(s=>/assistance/.test(s)));
  });
  test('review count reports real room geometry',()=>{
    const p=pack();const r=S.reviewWorkshopPack(p);
    assert.equal(r.objects,S.validateWorkshop(p.project).objectCount);assert.equal(r.rooms,1);
  });
  test('review explicitly distinguishes integrity from authorship',()=>{
    assert.match(S.reviewWorkshopPack(pack()).summary,/not authorship or solvability/);
  });
  test('review text lists contributor credits',()=>{
    const report=S.workshopPackReviewText(S.reviewWorkshopPack(pack()));assert.match(report,/Workshop creator/);
  });
  test('single custom challenge remains linked to room',()=>{
    const p=project(),rule=S.workshopRule('precision');
    const output=pack(p,{challenges:[{roomId:p.rooms[0].id,rule}]});
    assert.equal(output.challenges[0].rule.maxDeaths,0);assert.equal(roundtrip(output).challenges.length,1);
  });
  test('unknown challenge room IDs are refused',()=>{
    const p=project();assert.throws(()=>pack(p,{challenges:[{roomId:'missing',rule:S.workshopRule('free')}]}),/unknown room/);
  });
  test('duplicate challenge ID in a room is refused',()=>{
    const p=project(),item={roomId:p.rooms[0].id,rule:S.workshopRule('free')};
    assert.throws(()=>pack(p,{challenges:[item,item]}),/duplicate room challenge/);
  });
  test('challenges requiring an echo fail on rooms without plates',()=>{
    const p=project();assert.throws(()=>pack(p,{challenges:[{roomId:'room-1',rule:S.workshopRule('echo-discipline')}]}),/without an echo plate/);
  });
  test('valid playtest script is embedded and compiled',()=>{
    const p=project(),output=pack(p,{scripts:[{roomId:'room-1',script:script()}]});
    const review=S.reviewWorkshopPack(output);assert.equal(review.scriptCount,1);assert.ok(review.scriptFrames>=90);
  });
  test('invalid playtest scripts are rejected',()=>{
    const p=project(),invalid={...script(),actions:[{kind:'teleport'}]};
    assert.throws(()=>pack(p,{scripts:[{roomId:'room-1',script:invalid}]}),/Unknown workshop script/);
  });
  test('script targeting a different game room name is rejected',()=>{
    const p=project(),wrong={...script(),roomName:'OTHER ROOM'};
    assert.throws(()=>pack(p,{scripts:[{roomId:'room-1',script:wrong}]}),/different room name/);
  });
  test('duplicate script name in a room is rejected',()=>{
    const p=project(),item={roomId:'room-1',script:script()};
    assert.throws(()=>pack(p,{scripts:[item,item]}),/duplicate script names/);
  });
  test('single script and a challenge can coexist for one room',()=>{
    const p=project(),output=pack(p,{scripts:[{roomId:'room-1',script:script()}],
      challenges:[{roomId:'room-1',rule:S.workshopRule('free')}]});
    assert.equal(output.scripts.length,1);assert.equal(output.challenges.length,1);
  });
  test('tampering with room coordinates fails consistency check',()=>{
    const p=pack(),raw=JSON.parse(S.encodeWorkshopPack(p));
    raw.project.rooms[0].room.spawn.x=95;
    assert.throws(()=>S.decodeWorkshopPack(JSON.stringify(raw)),/checksum differs/);
  });
  test('tampering with credits fails consistency check',()=>{
    const raw=JSON.parse(S.encodeWorkshopPack(pack()));raw.metadata.credits[0].name='Impostor';
    assert.throws(()=>S.decodeWorkshopPack(JSON.stringify(raw)),/checksum differs/);
  });
  test('truncated JSON is rejected',()=>assert.throws(()=>S.decodeWorkshopPack('{broken pack content'),/not valid JSON/));
  test('oversize pack is rejected before JSON parse',()=>{
    assert.throws(()=>S.decodeWorkshopPack('x'.repeat(1024*1024+1)),/exceeds/);
  });
  test('unsupported pack schema is rejected',()=>{
    const raw=JSON.parse(S.encodeWorkshopPack(pack()));raw.schema=99;
    assert.throws(()=>S.decodeWorkshopPack(JSON.stringify(raw)),/Unrecognized/);
  });
  test('unknown pack integrity algorithm is rejected',()=>{
    const raw=JSON.parse(S.encodeWorkshopPack(pack()));raw.integrity.algorithm='sha512';
    assert.throws(()=>S.decodeWorkshopPack(JSON.stringify(raw)),/Unrecognized/);
  });
  test('empty pack string fails without side effects',()=>assert.throws(()=>S.decodeWorkshopPack(''),/empty/));
  test('replace import strategy returns an independent project',()=>{
    const old=project(),incoming=project();incoming.name='Imported';
    const next=S.planWorkshopPackMerge(old,pack(incoming),'replace');
    assert.equal(next.merged.name,'Imported');assert.equal(old.name,'My ShiftVerse puzzle');
  });
  test('append import strategy adds a room',()=>{
    const old=project(),incoming=project();const next=S.planWorkshopPackMerge(old,pack(incoming),'append');
    assert.equal(next.merged.rooms.length,2);assert.equal(next.importedRooms,1);
  });
  test('append assigns unique IDs when source and target collide',()=>{
    const old=project(),incoming=project();const next=S.planWorkshopPackMerge(old,pack(incoming),'append');
    assert.notEqual(next.merged.rooms[0].id,next.merged.rooms[1].id);
    assert.ok(next.conflicts.length>=1);
  });
  test('append assigns a distinct room name on collision',()=>{
    const old=project(),incoming=project();const next=S.planWorkshopPackMerge(old,pack(incoming),'append');
    assert.notEqual(next.merged.rooms[0].room.name,next.merged.rooms[1].room.name);
  });
  test('append remaps imported challenges to new room ID',()=>{
    const old=project(),incoming=project();const output=pack(incoming,{challenges:[{roomId:'room-1',rule:S.workshopRule('free')}]});
    const merged=S.planWorkshopPackMerge(old,output,'append');
    assert.equal(merged.challenges[0].roomId,merged.merged.rooms[1].id);
  });
  test('append remaps imported scripts to renamed room',()=>{
    const old=project(),incoming=project();const s={...script(),roomName:incoming.rooms[0].room.name};
    const output=pack(incoming,{scripts:[{roomId:'room-1',script:s}]});
    const merged=S.planWorkshopPackMerge(old,output,'append');
    assert.equal(merged.scripts[0].script.roomName,merged.merged.rooms[1].room.name);
  });
  test('append fails when reaching the workshop room limit',()=>{
    const old=project(),incoming=project();
    for(let i=1;i<12;i++){const room=copy(old.rooms[0]);room.id='room-'+(i+1);room.title='Room '+i;room.room.name='CUSTOM '+i;old.rooms.push(room);}
    assert.throws(()=>S.planWorkshopPackMerge(old,pack(incoming),'append'),/capacity/);
  });
  test('unknown merge strategies are rejected',()=>{
    assert.throws(()=>S.planWorkshopPackMerge(project(),pack(),'force'),/Unknown pack import strategy/);
  });
  test('merge does not alter existing project or pack',()=>{
    const old=project(),next=pack(),a=JSON.stringify(old),b=JSON.stringify(next);
    S.planWorkshopPackMerge(old,next);assert.equal(JSON.stringify(old),a);assert.equal(JSON.stringify(next),b);
  });
  test('no pack operation changes official levels',()=>{
    const before=JSON.stringify(S.rooms);const p=pack();
    S.planWorkshopPackMerge(project(),p);S.reviewWorkshopPack(p);S.encodeWorkshopPack(p);
    assert.equal(JSON.stringify(S.rooms),before);
  });
}finally{fs.rmSync(tmp,{force:true,recursive:true});}
