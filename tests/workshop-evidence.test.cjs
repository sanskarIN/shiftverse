'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-evidence-'));
let S;
try{
 const out=path.join(tmp,'evidence.js');const sources=[
 'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts',
 'src/workshop-diff.ts','src/workshop-sandbox.ts','src/workshop-observation.ts',
 'src/workshop-regression.ts','src/workshop-risk.ts','src/workshop-story.ts',
 'src/workshop-benchmark.ts','src/workshop-evidence.ts'];
 execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),...sources,'--target','ES2020',
 '--module','none','--strict','--lib','ES2020,DOM','--outFile',out],
 {cwd:root});
 const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(out,'utf8'),ctx);S=ctx.SV;
}finally{fs.rmSync(tmp,{force:true,recursive:true});}
const copy=x=>JSON.parse(JSON.stringify(x));
const project=()=>S.newWorkshopProject(0);
const empty=()=>S.newWorkshopEvidenceBundle(project(),'Playtest author',0);
const story=()=>S.generateWorkshopStoryDraft(project().rooms[0].room,'Author');
const observation=()=>{
 const room=project().rooms[0].room;
 const observed=new S.WorkshopObservation(room.name),start={stage:'playing',elapsed:0,frames:0,
 shifts:0,deaths:0,collected:0,remaining:2,synchronized:0,outstanding:0,
 reality:0,event:'',gateStatus:[],player:{x:64,y:466,w:26,h:34}};
 observed.begin(start);observed.record({right:true},{...start,elapsed:1/120,frames:1,
 player:{x:67,y:466,w:26,h:34}});return observed.export();
};
const typed=(type,id='evidence-a')=>{
 const p=project(),room=p.rooms[0].room;
 const content=type==='story'?story():type==='regressions'?S.newWorkshopRegressionSuite():
 type==='observation'?observation():type==='risk'?{
 format:S.WORKSHOP_RISK_FORMAT,schema:1,room:room.name,
 fingerprint:S.workshopRoomFingerprint(room),frames:0,finished:false,
 verifiedAgainstObservation:false,stage:'ready',phaseStats:[0,1,2].map(phase=>({
 phase,frames:0,exposed:0,critical:0,near:0,caution:0,faults:0,shortestDistance:null})),
 intervals:[],moments:[],eventCounts:{},mismatchFrames:[],notes:[],overall:'incomplete'
 }:{format:S.WORKSHOP_BENCHMARK_FORMAT,schema:1,room:room.name,
 fingerprint:S.workshopRoomFingerprint(room),
 config:S.validateWorkshopBenchmarkConfig({maxFrames:1,repetitions:1}),requestedFrames:1,
 completedRuns:0,finished:false,totals:S.workshopBenchmarkStats([]),runResults:[],
 mismatchRuns:0,hostLabel:'test',notes:[]};
 return {id,type,label:`Artifact ${type}`,room:room.name,content,author:'QA author',source:'captured'};
};
test('empty evidence bundle validates',()=>assert.equal(S.validateWorkshopEvidenceBundle(empty()).schema,1));
test('empty evidence bundle remains unpublished',()=>assert.equal(S.auditWorkshopEvidenceBundle(empty(),project()).publishReady,false));
test('bundle captures exact project fingerprint',()=>assert.equal(empty().projectFingerprint,S.workshopFingerprint(project())));
test('creator field is retained',()=>assert.equal(empty().creator,'Playtest author'));
test('missing author rejected at creation',()=>assert.throws(()=>S.newWorkshopEvidenceBundle(project(),''),/invalid/));
test('invalid creation timestamp rejected',()=>assert.throws(()=>S.newWorkshopEvidenceBundle(project(),'Author',-1),/timestamp|invalid project/));
test('invalid bundle schema rejected',()=>{
 const b=empty();b.schema=5;assert.throws(()=>S.validateWorkshopEvidenceBundle(b),/metadata/);
});
test('bundles disallow excessive items',()=>{
 const b=empty();b.items=Array(61).fill({});
 assert.throws(()=>S.validateWorkshopEvidenceBundle(b),/count/);
});
test('story evidence attaches immutably',()=>{
 const b=empty(),r=S.attachWorkshopEvidence(b,typed('story'),1);
 assert.equal(b.items.length,0);assert.equal(r.items.length,1);
});
test('regression suite evidence attaches',()=>assert.equal(S.attachWorkshopEvidence(
 empty(),typed('regressions'),1).items[0].type,'regressions'));
test('observation evidence attaches',()=>assert.equal(S.attachWorkshopEvidence(
 empty(),typed('observation'),1).items[0].type,'observation'));
test('risk evidence attaches',()=>assert.equal(S.attachWorkshopEvidence(
 empty(),typed('risk'),1).items[0].type,'risk'));
test('benchmark evidence attaches',()=>assert.equal(S.attachWorkshopEvidence(
 empty(),typed('benchmark'),1).items[0].type,'benchmark'));
test('risk fingerprints recorded from report',()=>{
 const r=S.attachWorkshopEvidence(empty(),typed('risk'),1);
 assert.equal(r.items[0].fingerprint,S.workshopRoomFingerprint(project().rooms[0].room));
});
test('bogus risk fingerprint is rejected',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('risk'),1);b.items[0].fingerprint='room-deadbeef';
 assert.throws(()=>S.validateWorkshopEvidenceBundle(b),/fingerprint/);
});
test('duplicate evidence id is rejected',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 assert.throws(()=>S.attachWorkshopEvidence(b,typed('story'),2),/metadata/);
});
test('unknown evidence type rejected',()=>{
 const b=empty(),d=typed('story');d.type='run-code';
 assert.throws(()=>S.attachWorkshopEvidence(b,d,1),/metadata|Invalid/);
});
test('evidence content must match its declared type',()=>{
 const b=empty(),d=typed('story');d.type='benchmark';
 assert.throws(()=>S.attachWorkshopEvidence(b,d,1),/benchmark report/);
});
test('evidence room must match attached story',()=>{
 const d=typed('story');d.room='Another';
 assert.throws(()=>S.attachWorkshopEvidence(empty(),d,1),/room reference/);
});
test('evidence timestamps cannot move backwards',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),10);
 assert.throws(()=>S.attachWorkshopEvidence(b,typed('observation','evidence-b'),9),/timestamp/);
});
test('malformed assist disclosure rejected',()=>{
 const b=empty();b.assistanceDisclosure='bad\u0000';
 assert.throws(()=>S.validateWorkshopEvidenceBundle(b),/metadata/);
});
test('unreviewed evidence is explicitly marked',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 assert.equal(b.items[0].reviewed,false);
});
test('review requires explanation',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 assert.throws(()=>S.reviewWorkshopEvidence(b,'evidence-a','',2),/explanation/);
});
test('review cannot reference nonexistent item',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 assert.throws(()=>S.reviewWorkshopEvidence(b,'evidence-no','okay',2),/known item/);
});
test('documented review marks only selected evidence',()=>{
 let b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 b=S.attachWorkshopEvidence(b,typed('regressions','evidence-b'),2);
 b=S.reviewWorkshopEvidence(b,'evidence-a','Inspected human-authored text.',3);
 assert.equal(b.items[0].reviewed,true);assert.equal(b.items[1].reviewed,false);
});
test('discard requires known item',()=>assert.throws(()=>S.discardWorkshopEvidence(empty(),'evidence-no',1),/does not exist/));
test('discard does not mutate original bundle',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 const c=S.discardWorkshopEvidence(b,'evidence-a',2);
 assert.equal(c.items.length,0);assert.equal(b.items.length,1);
});
test('JSON roundtrip preserves reviewed item',()=>{
 let b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 b=S.reviewWorkshopEvidence(b,'evidence-a','Check narration for clarity.',2);
 assert.deepEqual(copy(S.decodeWorkshopEvidenceBundle(S.encodeWorkshopEvidenceBundle(b))),copy(b));
});
test('invalid archive JSON rejected',()=>assert.throws(()=>S.decodeWorkshopEvidenceBundle('{bad'),/parsed/));
test('oversized archive rejected before parsing',()=>assert.throws(()=>
 S.decodeWorkshopEvidenceBundle('x'.repeat(6*1024*1024+1)),/6 MiB/));
test('project changes invalidate previous evidence',()=>{
 const b=empty(),p=project();p.rooms[0].room.shards[0].x+=5;
 assert.ok(S.auditWorkshopEvidenceBundle(b,p).issues.some(x=>x.id==='stale-project'));
});
test('stale room evidence blocked',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('story'),1),p=project();
 p.rooms[0].room.name='Renamed room';
 assert.ok(S.auditWorkshopEvidenceBundle(b,p).issues.some(x=>x.id==='stale-room'));
});
test('unreviewed items prevent clean audit',()=>{
 const r=S.auditWorkshopEvidenceBundle(S.attachWorkshopEvidence(empty(),typed('story'),1),project());
 assert.ok(r.issues.some(x=>x.id==='unreviewed'));
});
test('reviewed artifact clears its unreviewed warning',()=>{
 let b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 b=S.reviewWorkshopEvidence(b,'evidence-a','Reviewed narration.',2);
 assert.ok(!S.auditWorkshopEvidenceBundle(b,project()).issues.some(x=>x.id==='unreviewed'));
});
test('an empty regression suite is explicitly flagged',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('regressions'),1);
 assert.ok(S.auditWorkshopEvidenceBundle(b,project()).issues.some(x=>x.id==='no-cases'));
});
test('unfinished benchmark gets review warning',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('benchmark'),1);
 assert.ok(S.auditWorkshopEvidenceBundle(b,project()).issues.some(x=>x.id==='benchmark-incomplete'));
});
test('unverified risk report gets review warning',()=>{
 const b=S.attachWorkshopEvidence(empty(),typed('risk'),1);
 assert.ok(S.auditWorkshopEvidenceBundle(b,project()).issues.some(x=>x.id==='risk-unverified'));
});
test('cross-artifact audit counts each type correctly',()=>{
 let b=empty();const types=['regressions','benchmark','risk','story','observation'];
 for(let i=0;i<types.length;i++)b=S.attachWorkshopEvidence(b,typed(types[i],`evidence-${i}`),i+1);
 const r=S.auditWorkshopEvidenceBundle(b,project());
 assert.equal(r.regressions,1);assert.equal(r.hazardReviews,1);assert.equal(r.observedRuns,1);
});
test('bundle review never asserts publication readiness',()=>{
 let b=S.attachWorkshopEvidence(empty(),typed('story'),1);
 b=S.reviewWorkshopEvidence(b,'evidence-a','Reviewed by author.',2);
 assert.equal(S.auditWorkshopEvidenceBundle(b,project()).publishReady,false);
});
test('review includes accurate disclosure reminder',()=>assert.match(S.workshopEvidenceAuditText(
 S.auditWorkshopEvidenceBundle(empty(),project())),/assistance disclosure/));
test('review includes actual progress summary',()=>assert.match(S.workshopEvidenceAuditText(
 S.auditWorkshopEvidenceBundle(empty(),project())),/0\/0 artifacts/));
