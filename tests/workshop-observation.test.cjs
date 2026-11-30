'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-observer-'));
const output=path.join(dir,'observation.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-sandbox.ts',
    'src/workshop-observation.ts','--target','ES2020','--module','none','--strict',
    '--lib','ES2020,DOM','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(output,'utf8'),context);
  const S=context.SV,copy=x=>JSON.parse(JSON.stringify(x));
  const state=(frame=0,overrides={})=>({
    stage:'playing',elapsed:frame*S.STEP,frames:frame,shifts:0,deaths:0,
    collected:0,remaining:2,synchronized:0,outstanding:0,reality:0,event:'',
    gateStatus:[],player:{x:60,y:466,w:26,h:34},...overrides
  });
  const record=(instructions=[],options={})=>{
    const observer=new S.WorkshopObservation('TEST / ROOM',options);
    observer.begin(state());
    let index=0;
    for(const [input,overrides] of instructions){index++;observer.record(input,state(index,overrides));}
    return observer;
  };
  const simple=()=>record([[{right:true},{player:{x:70,y:466,w:26,h:34}}],
    [{jump:true},{player:{x:75,y:460,w:26,h:34},event:'jump'}],
    [{reality:1},{reality:1,event:'shift'}]]);
  test('observer starts empty and requires a room name',()=>{
    assert.throws(()=>new S.WorkshopObservation(''),/room title/);
    const obs=new S.WorkshopObservation('ROOM');
    assert.equal(obs.frames,0);assert.equal(obs.samples,0);
  });
  test('sampling interval is strictly bounded',()=>{
    for(const x of [0,-1,1.5,121,NaN,Infinity]){
      assert.throws(()=>new S.WorkshopObservation('ROOM',{sampleEvery:x}),/sampling/);
    }
  });
  test('must begin before recording a simulator frame',()=>{
    const obs=new S.WorkshopObservation('ROOM');
    assert.throws(()=>obs.record({},state(1)),/begin/);
  });
  test('begin must not be called twice',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    assert.throws(()=>obs.begin(state()),/already started/);
  });
  test('initial spawn is recorded at frame zero',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    assert.equal(obs.points[0].frame,0);assert.equal(obs.points[0].x,60);
  });
  test('recording is deterministic and counts every simulation frame',()=>{
    const a=simple(),b=simple();
    assert.deepEqual(copy(a.export()),copy(b.export()));
    assert.equal(a.frames,3);
  });
  test('phase time count belongs to post-step reality',()=>{
    const obs=simple(),summary=obs.summary();
    assert.deepEqual(copy(summary.phaseTime),[2,1,0]);
  });
  test('phase fractions sum to 1 for nonempty recordings',()=>{
    const f=simple().summary().phaseFractions;
    assert.ok(Math.abs(f.reduce((a,b)=>a+b,0)-1)<.001);
  });
  test('observation idle frame counter detects stillness',()=>{
    const obs=record(Array.from({length:10},()=>[{},{}]));
    assert.equal(obs.summary().idleFrames,10);
    assert.equal(obs.summary().idleRatio,1);
  });
  test('movement is measured by Euclidean distance between successive frames',()=>{
    const obs=record([[{}, {player:{x:63,y:470,w:26,h:34}}]]);
    assert.equal(obs.summary().traveled,5);
  });
  test('non-finite coordinates are rejected without changing count',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    assert.throws(()=>obs.record({},state(1,{player:{x:NaN,y:0,w:26,h:34}})),/invalid/);
    assert.equal(obs.frames,0);
  });
  test('unexpected skipped and duplicated frames cannot distort analytics',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    assert.throws(()=>obs.record({},state(2)),/one fixed step/);
    obs.record({},state(1));assert.throws(()=>obs.record({},state(1)),/one fixed step/);
  });
  test('a simulator stepping backwards is rejected',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    obs.record({},state(1));assert.throws(()=>obs.record({},state(0)),/backward/);
  });
  test('event frames are retained even outside the normal sample interval',()=>{
    const obs=record([[{},{}],[{shift:true},{event:'shift',reality:1}]],{sampleEvery:30});
    assert.equal(obs.points.length,2);
    assert.equal(obs.points[1].frame,2);
  });
  test('event names contribute to jump and shift counts',()=>{
    const obs=simple();assert.equal(obs.summary().jumps,1);
    assert.equal(obs.summary().switches,1);
  });
  test('blocked shifts and echo anchors appear in report',()=>{
    const obs=record([[{shift:true},{event:'blocked'}],[{echo:true},{event:'echo-set'}],
      [{echo:false},{event:'echo-clear'}]]);
    assert.equal(obs.summary().blockedAttempts,1);
    assert.equal(obs.summary().echoSet,1);
    assert.equal(obs.summary().echoCleared,1);
  });
  test('unknown simulator events are grouped safely',()=>{
    const obs=record([[{}, {event:'unrecognized'}]]);
    assert.equal(obs.summary().eventCounts.unknown,1);
  });
  test('observer never changes the recorded input object',()=>{
    const input={right:true,echo:true},before=copy(input);
    record([[input,{}]]);assert.deepEqual(input,before);
  });
  test('only allowed player controls are exported',()=>{
    const obs=record([[{right:true,custom:'private'},{event:''}]]);
    assert.equal(obs.inputs[0].custom,undefined);
    assert.equal(obs.inputs[0].right,true);
  });
  test('observation samples are defensive copies',()=>{
    const obs=simple(),copyOfPoints=obs.points;copyOfPoints[0].x=900;
    assert.equal(obs.points[0].x,60);
  });
  test('sampling records exact win frame and stops accepting later frames',()=>{
    const obs=record([[{right:true},{stage:'won',event:'win',collected:2}]]);
    assert.equal(obs.summary().won,true);assert.equal(obs.active,false);
    obs.record({},state(2));assert.equal(obs.frames,1);
  });
  test('stop marks partial run but does not fabricate a win',()=>{
    const obs=simple();obs.stop();
    assert.equal(obs.export().stopped,true);assert.equal(obs.summary().won,false);
  });
  test('record serializes as a versioned local-only JSON artifact',()=>{
    const obs=simple();const doc=S.encodeWorkshopObservation(obs.export());
    assert.ok(doc.includes('shiftverse-workshop-observation'));
    assert.deepEqual(copy(S.decodeWorkshopObservation(doc)),copy(obs.export()));
  });
  test('corrupted JSON and unknown schema are rejected',()=>{
    assert.throws(()=>S.decodeWorkshopObservation('{bad'),/JSON/);
    const r=simple().export();r.schema=2;
    assert.throws(()=>S.validateWorkshopObservation(r),/Unsupported/);
  });
  test('observation validates exact input frame count',()=>{
    const r=simple().export();r.inputs.pop();
    assert.throws(()=>S.validateWorkshopObservation(r),/inconsistent/);
  });
  test('non-monotonic position sample frame indices are rejected',()=>{
    const r=simple().export();r.points[1].frame=0;
    assert.throws(()=>S.validateWorkshopObservation(r),/invalid coordinate/);
  });
  test('sampled reality values must be valid',()=>{
    const r=simple().export();r.points[1].reality=5;
    assert.throws(()=>S.validateWorkshopObservation(r),/invalid coordinate/);
  });
  test('observation validation rejects impossible frame input types',()=>{
    const r=simple().export();r.inputs[0].jump='yes';
    assert.throws(()=>S.validateWorkshopObservation(r),/boolean/);
  });
  test('summary and raw frames must agree',()=>{
    const r=simple().export();r.summary.frames=123;
    assert.throws(()=>S.validateWorkshopObservation(r),/summary/);
  });
  test('empty observation export is allowed after begin',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    const doc=obs.export();assert.equal(doc.frames,0);
    assert.equal(S.validateWorkshopObservation(doc).frames,0);
  });
  test('UTF8 sizing counts emoji as four bytes',()=>{
    const text=S.encodeWorkshopObservation(simple().export());
    assert.ok(text.length>0);
    assert.throws(()=>S.decodeWorkshopObservation('😀'.repeat(600000)),/2 MiB/);
  });
  test('summary lists hottest visited tiles',()=>{
    const obs=record(Array.from({length:20},()=>[{},{}]));
    assert.ok(obs.summary().hotspots.length>0);
    assert.equal(obs.summary().hotspots[0].frames,20);
  });
  test('hotspots remain within room boundaries',()=>{
    const obs=simple();for(const item of obs.summary().hotspots){
      assert.ok(item.x>=0&&item.x<960&&item.y>=0&&item.y<540);
    }
  });
  test('text report includes phase share, travel and privacy statement',()=>{
    const text=S.workshopObservationText(simple().summary());
    assert.match(text,/Reality share/);
    assert.match(text,/Movement/);
    assert.match(text,/no network telemetry/);
  });
  test('two identical playtests compare without differences',()=>{
    const a=simple().export();const diff=S.compareWorkshopObservations(a,copy(a));
    assert.equal(diff.elapsedDifference,0);assert.equal(diff.shiftDifference,0);
    assert.equal(diff.hotspotOverlap,1);
  });
  test('comparison reports frame, phase and route changes',()=>{
    const a=simple().export();
    const b=record([[{},{}],[{reality:2},{reality:2,event:'shift'}]]).export();
    const diff=S.compareWorkshopObservations(a,b);
    assert.equal(diff.elapsedDifference<0,true);
    assert.ok(diff.phaseShift[1]<0);
  });
  test('comparison rejects observations from different rooms',()=>{
    const a=simple().export(),b=simple().export();b.room='OTHER';b.summary.room='OTHER';
    assert.throws(()=>S.compareWorkshopObservations(a,b),/same authored room/);
  });
  test('comparison does not mutate either input',()=>{
    const a=simple().export(),b=simple().export();const copyA=copy(a),copyB=copy(b);
    S.compareWorkshopObservations(a,b);
    assert.deepEqual(copy(a),copyA);assert.deepEqual(copy(b),copyB);
  });
  test('per-frame observations are bounded by the format cap',()=>{
    const obs=new S.WorkshopObservation('ROOM');obs.begin(state());
    const sample=obs.export();sample.frames=200001;
    assert.throws(()=>S.validateWorkshopObservation(sample),/metadata/);
  });
}finally{fs.rmSync(dir,{recursive:true,force:true});}
