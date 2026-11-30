'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-story-'));
let S;
try{
 const out=path.join(tmp,'story.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
 'verification/contract.ts','src/validation.ts','src/workshop-model.ts','src/workshop-story.ts',
 '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',out],
 {cwd:root});
 const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(out,'utf8'),c);S=c.SV;
}finally{fs.rmSync(tmp,{force:true,recursive:true});}
const copy=x=>JSON.parse(JSON.stringify(x));
const room=()=>S.makeWorkshopRoom('Story Trial');
const draft=()=>S.generateWorkshopStoryDraft(room(),'Writer',55);
const state=(frame,event='',updates={})=>({frame,reality:0,event,
 fragments:0,relays:0,remaining:2,faults:0,won:false,grounded:true,idleFrames:0,...updates});
test('generated draft validates',()=>assert.equal(S.validateWorkshopStoryDocument(draft()).schema,1));
test('generated draft preserves credited author',()=>assert.equal(draft().author,'Writer'));
test('draft uses entered room name',()=>assert.equal(draft().room,'Story Trial'));
test('draft contains entry transmission',()=>assert.ok(draft().nodes.some(n=>n.trigger==='entry')));
test('draft contains exit transmission',()=>assert.ok(draft().nodes.some(n=>n.trigger==='exit')));
test('draft contains inverse cue for inverse fragment',()=>assert.ok(draft().nodes.some(n=>n.trigger==='inverse')));
test('draft does not create irrelevant relay cue',()=>assert.ok(!draft().nodes.some(n=>n.trigger==='relay')));
test('generator creates relay cue when room has relay',()=>{
 const r=room();r.relays=[{x:330,y:480,reality:2,id:'a'}];
 assert.ok(S.generateWorkshopStoryDraft(r).nodes.some(n=>n.trigger==='relay'));
});
test('generator creates echo cue for pressure plates',()=>{
 const r=room();r.plates=[{x:350,y:466,w:60,h:34,id:'echo',reality:0}];
 assert.ok(S.generateWorkshopStoryDraft(r).nodes.some(n=>n.trigger==='echo'));
});
test('generator creates scanner cue for machines',()=>{
 const r=room();r.machines=[{x:400,y:200,w:20,h:70,axis:'y',kind:'laser',distance:60,period:3,phase:0}];
 assert.ok(S.generateWorkshopStoryDraft(r).nodes.some(n=>n.trigger==='fault'));
});
test('invalid room geometry rejects story generation',()=>{
 const r=room();r.exit.w=-1;assert.throws(()=>S.generateWorkshopStoryDraft(r),/geometry/);
});
test('bad author name rejected',()=>assert.throws(()=>S.generateWorkshopStoryDraft(room(),''),/author/));
test('invalid timestamp rejected',()=>assert.throws(()=>S.generateWorkshopStoryDraft(room(),'A',-1),/timestamp/));
test('wrong format rejected',()=>{
 const s=draft();s.format='fake';assert.throws(()=>S.validateWorkshopStoryDocument(s),/format/);
});
test('unknown language tag rejected',()=>{
 const s=draft();s.language='../../etc';assert.throws(()=>S.validateWorkshopStoryDocument(s),/format/);
});
test('duplicate node ID rejected',()=>{
 const s=draft();s.nodes.push(copy(s.nodes[0]));
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/unique/);
});
test('unknown trigger rejected',()=>{
 const s=draft();s.nodes[0].trigger='trigger-magic';
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/node/);
});
test('unknown role rejected',()=>{
 const s=draft();s.nodes[0].role='narrator-impostor';
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/node/);
});
test('story cannot require its own granted flag',()=>{
 const s=draft();s.nodes[0].requires=['arrived'];
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/own granted/);
});
test('undeliverable dependency rejected',()=>{
 const s=draft();s.nodes[1].requires=['never-issued'];
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/never granted/);
});
test('circular story dependency rejected',()=>{
 const s=draft();s.nodes[0].requires=['ready'];
 s.nodes.find(n=>n.id==='ready').requires=['arrived'];
 s.nodes[0].grants=['arrived'];
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/circular/);
});
test('negative cooldown rejected',()=>{
 const s=draft();s.nodes[0].cooldown=-1;
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/node/);
});
test('invalid maxShows rejected',()=>{
 const s=draft();s.nodes[0].maxShows=0;
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/node/);
});
test('max node limit enforced',()=>{
 const s=draft();s.nodes=Array.from({length:101},(_,i)=>({...copy(s.nodes[0]),id:`node-${i}`}));
 assert.throws(()=>S.validateWorkshopStoryDocument(s),/node count/);
});
test('encode/decode roundtrips',()=>{
 const s=draft();assert.deepEqual(copy(S.decodeWorkshopStoryDocument(S.encodeWorkshopStoryDocument(s))),copy(s));
});
test('empty JSON rejected',()=>assert.throws(()=>S.decodeWorkshopStoryDocument(''),/empty/));
test('malformed JSON rejected',()=>assert.throws(()=>S.decodeWorkshopStoryDocument('{bad'),/JSON/));
test('oversized file rejected',()=>assert.throws(()=>S.decodeWorkshopStoryDocument('z'.repeat(300000)),/256 KiB/));
test('story review contains manual accessibility checks',()=>assert.match(S.workshopStoryReviewText(
 S.workshopStoryReview(room(),draft())),/screen readers/));
test('story review detects room mismatch',()=>{
 const s=draft();s.room='Other';assert.equal(S.workshopStoryReview(room(),s).errors.length,1);
});
test('story review warns about missing mechanism cue',()=>{
 const s=draft();s.nodes=s.nodes.filter(x=>x.trigger!=='inverse');
 assert.ok(S.workshopStoryReview(room(),s).warnings.some(x=>x.includes('inverse')));
});
test('story review warns about color-only cue',()=>{
 const s=draft();s.nodes[0].body='Go to the red side.';
 assert.ok(S.workshopStoryReview(room(),s).warnings.some(x=>x.includes('visual-only')));
});
test('director starts with no shown story',()=>assert.equal(new S.WorkshopStoryDirector(draft()).history.length,0));
test('entry event dispatches the arrival transmission',()=>{
 const d=new S.WorkshopStoryDirector(draft()),first=d.tick(state(0));
 assert.equal(first.nodeId,'entry');assert.equal(first.flagChanges[0],'arrived');
});
test('entry flag enables narrative continuation',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.ok(d.flags.includes('arrived'));
});
test('inverse shift dispatches a different transmission',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.tick(state(1,'shift',{reality:1})).nodeId,'inverse');
});
test('phase without shift does not trigger phase line',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.tick(state(1,'',{reality:1})),null);
});
test('first collectible dispatches fragment story',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.tick(state(1,'collect',{fragments:1})).nodeId,'fragment');
});
test('same frame cannot be delivered twice',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.throws(()=>d.tick(state(0)),/strictly chronological/);
});
test('director does not dispatch a flood of cues at once',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.history.length,1);
});
test('repeated entry does not replay',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.tick(state(1)),null);
});
test('invalid reality rejected by director',()=>{
 const d=new S.WorkshopStoryDirector(draft());
 assert.throws(()=>d.tick(state(1,'',{reality:5})),/valid/);
});
test('backward frame rejected by director',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(10));
 assert.throws(()=>d.tick(state(9)),/chronological/);
});
test('transmissions are defensive copies',()=>{
 const d=new S.WorkshopStoryDirector(draft()),a=d.tick(state(0));a.text='CHANGED';
 assert.notEqual(d.history[0].text,'CHANGED');
});
test('snapshots are defensive copies',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 const s=d.snapshot();s.flags.push('spoofed');assert.ok(!d.flags.includes('spoofed'));
});
test('close prevents further ticks',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));d.close();
 assert.throws(()=>d.tick(state(1)),/closed/);
});
test('once maxShows limits repeat events',()=>{
 const doc=draft(),n=doc.nodes.find(x=>x.id==='fragment');n.maxShows=1;n.cooldown=0;
 const d=new S.WorkshopStoryDirector(doc);d.tick(state(0));
 d.tick(state(1,'collect'));assert.equal(d.tick(state(2,'collect')),null);
});
test('cooldown limits repeated fragment events',()=>{
 const doc=draft(),n=doc.nodes.find(x=>x.id==='fragment');n.maxShows=5;n.cooldown=100;
 const d=new S.WorkshopStoryDirector(doc);d.tick(state(0));
 d.tick(state(1,'collect'));assert.equal(d.tick(state(2,'collect')),null);
 assert.equal(d.tick(state(101,'collect')).nodeId,'fragment');
});
test('objective gate guards narrative placement',()=>{
 const doc=draft(),n=doc.nodes.find(x=>x.id==='fragment');n.objectiveMin=2;
 const d=new S.WorkshopStoryDirector(doc);d.tick(state(0));
 assert.equal(d.tick(state(1,'collect',{fragments:1})),null);
 assert.equal(d.tick(state(2,'collect',{fragments:2})).nodeId,'fragment');
});
test('zero remaining enables exit-ready dialogue',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.tick(state(1,'',{remaining:0})).nodeId,'ready');
});
test('winning ends the story sequence',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.tick(state(1,'win',{won:true,remaining:0})).nodeId,'end');
});
test('manual story line cannot run without manual node',()=>{
 const d=new S.WorkshopStoryDirector(draft());
 assert.throws(()=>d.manual('entry',1),/not available/);
});
test('manual story respects prerequisites',()=>{
 const doc=draft(),n=copy(doc.nodes[0]);n.id='manual';n.trigger='manual';n.requires=['arrived'];n.grants=[];
 doc.nodes.push(n);const d=new S.WorkshopStoryDirector(doc);
 assert.throws(()=>d.manual('manual',0),/not available/);
 d.tick(state(0));assert.equal(d.manual('manual',1).nodeId,'manual');
});
test('manual story respects maxShows',()=>{
 const doc=draft(),n=copy(doc.nodes[0]);n.id='manual';n.trigger='manual';n.requires=[];n.grants=[];
 doc.nodes.push(n);const d=new S.WorkshopStoryDirector(doc);
 d.manual('manual',0);assert.throws(()=>d.manual('manual',1),/not available/);
});
test('director history reports frame references',()=>{
 const d=new S.WorkshopStoryDirector(draft());d.tick(state(0));
 assert.equal(d.snapshot().transmissions[0].frame,0);
});
