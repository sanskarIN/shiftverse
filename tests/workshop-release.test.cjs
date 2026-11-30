'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-release-'));
try{
  const js=path.join(tmp,'rel.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-diagnostics.ts','src/workshop-accessibility.ts',
    'src/workshop-scenarios.ts','src/workshop-route-finder.ts','src/workshop-diff.ts','src/workshop-release.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',js],{cwd:root});
  const scope={};vm.createContext(scope);vm.runInContext(fs.readFileSync(js,'utf8'),scope);const S=scope.SV,cp=v=>JSON.parse(JSON.stringify(v));
  const project=()=>{const p=cp(S.newWorkshopProject(100));p.rooms[0].room.shards=[];p.rooms[0].room.exit.x=290;return p;};
  const evidence=(p=project())=>cp(S.newWorkshopReleaseEvidence(p,100));
  const game=index=>({level:index,status:'playing',room:{},p:{x:72,y:466,w:26,h:34},reality:0,
    vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,roomDeaths:0,roomShifts:0,deaths:0,shifts:0,
    grounded:true,cooldown:0,collected:new Set(),relays:new Set(),echo:null,results:[],event:'',
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.status='playing';this.event='restart';},
    restart(){this.deaths++;this.reset();},
    step(input,dt){this.event='';this.roomElapsed+=dt;this.p.x+=input.right?2:input.left?-2:0;
      if(this.p.x+26>this.room.exit.x){this.status='won';this.event='win';}},gateOpen(){return true;}});
  const options=()=>({createGame:game,campaignSize:10});
  const witnessed=p=>cp(S.evaluateWorkshopRoute(p.rooms[0].room,[{kind:'move',direction:'right',frames:140}],{...options(),maxFrames:600}));
  const info=()=>({creator:'Project maintainer',license:'MIT',source:'https://github.com/sanskarIN/shiftverse',
    assistanceUsed:true,assistanceDisclosure:'Tool-assisted code and review; human design decisions and approval.',
    humanReview:'Reviewed locally, pending final publishing decision.',assets:[]});
  test('fresh evidence references exact source project',()=>{const p=project(),e=evidence(p);assert.equal(e.projectFingerprint,S.workshopFingerprint(p));});
  test('fresh evidence includes every required manual check',()=>{const e=evidence();assert.equal(e.checks.length,S.WORKSHOP_RELEASE_CHECKS.length);});
  test('fresh manual checks all start untested',()=>assert.ok(evidence().checks.every(c=>c.status==='not-run')));
  test('fresh evidence does not invent an author',()=>assert.equal(evidence().info.creator,'Unspecified author'));
  test('fresh evidence does not invent a human review',()=>assert.equal(evidence().info.humanReview,''));
  test('release report starts blocked when wins not witnessed',()=>{const p=project();assert.equal(S.auditWorkshopRelease(p,evidence(p)).status,'blocked');});
  test('report lists missing-win blocker',()=>{const p=project();assert.ok(S.auditWorkshopRelease(p,evidence(p)).findings.some(x=>x.id==='missing-win'));});
  test('report lists outstanding manual checks explicitly',()=>{const p=project();assert.equal(S.auditWorkshopRelease(p,evidence(p)).untested,S.WORKSHOP_RELEASE_CHECKS.length);});
  test('report cannot claim published release',()=>{const p=project();assert.match(S.auditWorkshopRelease(p,evidence(p)).summary,/No publication/);});
  test('report text includes manual action warning',()=>{const p=project();assert.match(S.workshopReleaseReportText(S.auditWorkshopRelease(p,evidence(p))),/human gameplay/);});
  test('manual check pass requires nonempty note',()=>assert.throws(()=>S.recordWorkshopReleaseCheck(evidence(),'keyboard','pass','',101),/Invalid/));
  test('manual check pass updates timestamp',()=>{const e=S.recordWorkshopReleaseCheck(evidence(),'keyboard','pass','Keyboard completed',101);
    const c=e.checks.find(x=>x.id==='keyboard');assert.equal(c.status,'pass');assert.equal(c.checkedAt,101);});
  test('manual check failure records blocker',()=>{const p=project(),e=S.recordWorkshopReleaseCheck(evidence(p),'touch','fail','Touch overlaps exit',101);
    assert.ok(S.auditWorkshopRelease(p,e).findings.some(x=>x.id==='failed-touch'));});
  test('marking check as not-run clears timestamp',()=>{let e=S.recordWorkshopReleaseCheck(evidence(),'touch','pass','Done',101);
    e=S.recordWorkshopReleaseCheck(e,'touch','not-run','',102);assert.equal(e.checks.find(x=>x.id==='touch').checkedAt,0);});
  test('manual check update rejects unknown check',()=>assert.throws(()=>S.recordWorkshopReleaseCheck(evidence(),'secret','pass','Done',101),/Invalid/));
  test('manual check update rejects invalid status',()=>assert.throws(()=>S.recordWorkshopReleaseCheck(evidence(),'touch','passed','Done',101),/Invalid/));
  test('manual check update enforces monotonic timestamps',()=>assert.throws(()=>S.recordWorkshopReleaseCheck(evidence(),'touch','pass','Done',99),/Invalid/));
  test('manual check update does not mutate original evidence',()=>{const e=evidence(),raw=JSON.stringify(e);
    S.recordWorkshopReleaseCheck(e,'touch','pass','Done',101);assert.equal(JSON.stringify(e),raw);});
  test('credits metadata can be explicitly set',()=>{const e=S.setWorkshopReleaseInfo(evidence(),info(),101);
    assert.equal(e.info.creator,'Project maintainer');assert.equal(e.info.assistanceUsed,true);});
  test('credits update rejects missing author',()=>{const i=info();i.creator='';assert.throws(()=>S.setWorkshopReleaseInfo(evidence(),i,101),/credits/);});
  test('credits update rejects invalid license',()=>{const i=info();i.license='';assert.throws(()=>S.setWorkshopReleaseInfo(evidence(),i,101),/credits/);});
  test('credits update rejects invalid assistance flag',()=>{const i=info();i.assistanceUsed='yes';assert.throws(()=>S.setWorkshopReleaseInfo(evidence(),i,101),/credits/);});
  test('credits update allows credited assets',()=>{const i=info();i.assets=[{name:'Original art',author:'Project maintainer',license:'MIT',source:'local',generated:false,assistance:''}];
    const e=S.setWorkshopReleaseInfo(evidence(),i,101);assert.equal(e.info.assets.length,1);});
  test('credits update rejects assets without an author',()=>{const i=info();i.assets=[{name:'Original art',author:'',license:'MIT',source:'local',generated:false,assistance:''}];
    assert.throws(()=>S.setWorkshopReleaseInfo(evidence(),i,101),/asset attribution/);});
  test('assisted assets without explanation create review cue',()=>{const p=project(),i=info();i.assets=[{name:'Pictogram',author:'Designer',license:'MIT',source:'local',generated:true,assistance:''}];
    const e=S.setWorkshopReleaseInfo(evidence(p),i,101);assert.ok(S.auditWorkshopRelease(p,e).findings.some(x=>x.id==='asset-provenance'));});
  test('missing assistance disclosure blocks release',()=>{const p=project(),i=info();i.assistanceDisclosure='';
    const e=S.setWorkshopReleaseInfo(evidence(p),i,101);assert.ok(S.auditWorkshopRelease(p,e).findings.some(x=>x.id==='missing-assistance-disclosure'));});
  test('unmentioned public source is explicitly flagged',()=>{const p=project(),i=info();i.source='';
    const e=S.setWorkshopReleaseInfo(evidence(p),i,101);assert.ok(S.auditWorkshopRelease(p,e).findings.some(x=>x.id==='missing-source'));});
  test('missing human review is not treated as automatic success',()=>{const p=project();const i=info();i.humanReview='';
    const e=S.setWorkshopReleaseInfo(evidence(p),i,101);assert.ok(S.auditWorkshopRelease(p,e).findings.some(x=>x.id==='missing-human-review'));});
  test('witnessed route is genuinely won in a detached engine',()=>{const p=project(),route=witnessed(p);
    assert.equal(route.status,'won');assert.ok(route.frames>0);});
  test('partial route is rejected as release proof',()=>{const p=project(),route=S.evaluateWorkshopRoute(p.rooms[0].room,[{kind:'move',direction:'right',frames:2}],{...options(),maxFrames:600});
    assert.equal(route.status,'partial');assert.throws(()=>S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101),/witnessed win/);});
  test('valid witnessed route can be stored',()=>{const p=project(),route=witnessed(p);
    const e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);assert.equal(e.witnesses.length,1);});
  test('duplicating room witness replaces it',()=>{const p=project(),route=witnessed(p);
    let e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    e=S.setWorkshopReleaseWitness(e,'room-1',route,102);assert.equal(e.witnesses.length,1);});
  test('witness with missing engine remains not verified',()=>{const p=project(),route=witnessed(p);
    const e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    const report=S.auditWorkshopRelease(p,e);assert.equal(report.rooms[0].routeStatus,'not-run');
    assert.ok(report.findings.some(x=>x.id==='unverified-win'));});
  test('witnessed route verified independently with physics factory',()=>{const p=project(),route=witnessed(p);
    const e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    const report=S.auditWorkshopRelease(p,e,options());assert.equal(report.rooms[0].routeStatus,'verified-win');});
  test('tampered witness checksum fails verification',()=>{const p=project(),route=witnessed(p);route.checksum='tampered';
    const e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    const report=S.auditWorkshopRelease(p,e,options());assert.equal(report.rooms[0].routeStatus,'failed');});
  test('witness naming a different room fails verification',()=>{const p=project(),route=witnessed(p);route.room='OTHER';
    const e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    assert.equal(S.auditWorkshopRelease(p,e,options()).rooms[0].routeStatus,'mismatch');});
  test('evidence fingerprint detects revised room geometry',()=>{const p=project(),e=evidence(p);p.rooms[0].room.shards.push({x:100,y:480,reality:0});
    assert.ok(S.auditWorkshopRelease(p,e).findings.some(x=>x.id==='stale-evidence'));});
  test('tampered evidence version rejected',()=>{const e=evidence();e.schema=2;assert.throws(()=>S.validateWorkshopReleaseEvidence(e),/metadata/);});
  test('unknown check ID rejected',()=>{const e=evidence();e.checks[0].id='unknown';assert.throws(()=>S.validateWorkshopReleaseEvidence(e),/check entry/);});
  test('duplicate check ID rejected',()=>{const e=evidence();e.checks[1].id=e.checks[0].id;
    assert.throws(()=>S.validateWorkshopReleaseEvidence(e),/duplicated/);});
  test('invalid check timestamp rejected',()=>{const e=evidence();e.checks[0].checkedAt=101;
    assert.throws(()=>S.validateWorkshopReleaseEvidence(e),/check entry/);});
  test('unknown witness room entry cannot be verified',()=>{const p=project(),route=witnessed(p);
    const e=S.setWorkshopReleaseWitness(evidence(p),'unknown-room',route,101);
    assert.equal(S.auditWorkshopRelease(p,e).rooms[0].routeStatus,'not-run');});
  test('release evidence JSON roundtrip preserves checks',()=>{const e=S.recordWorkshopReleaseCheck(evidence(),'keyboard','pass','Validated',101);
    assert.deepEqual(cp(S.decodeWorkshopReleaseEvidence(S.encodeWorkshopReleaseEvidence(e))),cp(e));});
  test('release evidence JSON rejects invalid JSON',()=>assert.throws(()=>S.decodeWorkshopReleaseEvidence('{bad'),/JSON/));
  test('release evidence JSON rejects empty file',()=>assert.throws(()=>S.decodeWorkshopReleaseEvidence(''),/empty/));
  test('release evidence JSON rejects large file',()=>assert.throws(()=>S.decodeWorkshopReleaseEvidence(' '.repeat(3*1024*1024)),/too large/));
  test('release evidence ignores prohibited hidden external activity',()=>{const report=S.auditWorkshopRelease(project(),evidence());
    assert.doesNotMatch(S.workshopReleaseReportText(report),/posted|published automatically|created pull request/i);});
  test('failed checks cause blocked status even with verified witness',()=>{const p=project(),route=witnessed(p);
    let e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    e=S.recordWorkshopReleaseCheck(e,'touch','fail','Touch overlap',102);
    assert.equal(S.auditWorkshopRelease(p,e,options()).status,'blocked');});
  test('all passes do not automatically imply publication',()=>{const p=project(),route=witnessed(p);
    let e=S.setWorkshopReleaseWitness(evidence(p),'room-1',route,101);
    e=S.setWorkshopReleaseInfo(e,info(),102);
    let i=103;for(const id of S.WORKSHOP_RELEASE_CHECKS)e=S.recordWorkshopReleaseCheck(e,id,'pass','Manually checked',i++);
    const report=S.auditWorkshopRelease(p,e,options());assert.equal(report.untested,0);assert.equal(report.failed,0);
    assert.match(report.summary,/No publication/);});
  test('geometry diagnostics influence release room review',()=>{const p=project();p.rooms[0].room.hint='Short';const e=evidence(p);
    const report=S.auditWorkshopRelease(p,e);assert.ok(report.rooms[0].accessibilityFindings>0);});
  test('release report returns a next-action list',()=>{const report=S.auditWorkshopRelease(project(),evidence());assert.ok(report.nextActions.length>0);});
  test('check identifiers are unique',()=>assert.equal(new Set(S.WORKSHOP_RELEASE_CHECKS).size,S.WORKSHOP_RELEASE_CHECKS.length));
  test('release text includes room name and route status',()=>{const p=project(),report=S.auditWorkshopRelease(p,evidence(p));
    assert.match(S.workshopReleaseReportText(report),/First experiment|01 \/ CUSTOM/);});
  test('human review is a recorded statement, not a connected API mutation',()=>{const e=S.setWorkshopReleaseInfo(evidence(),info(),101);
    assert.match(e.info.humanReview,/Reviewed locally/);});
  for(const id of ['keyboard','touch','gamepad','contrast','reduced-motion','audio-muted','screen-reader-menu','zoom-200'])
    test(`manual check ${id} can be explicitly marked`,()=>{const e=S.recordWorkshopReleaseCheck(evidence(),id,'pass','Manual evidence',101);
      assert.equal(e.checks.find(c=>c.id===id).status,'pass');});
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
