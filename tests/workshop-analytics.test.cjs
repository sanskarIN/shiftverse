'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-analytics-'));
try{
  const js=path.join(tmp,'ana.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-observation.ts','src/workshop-analytics.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',js],{cwd:root});
  const scope={};vm.createContext(scope);vm.runInContext(fs.readFileSync(js,'utf8'),scope);const S=scope.SV,cp=v=>JSON.parse(JSON.stringify(v));
  const state=(frame,options={})=>({stage:options.won?'won':'playing',elapsed:frame*S.STEP,frames:frame,
    shifts:options.shifts??0,deaths:options.deaths??0,collected:options.collected??0,remaining:0,
    synchronized:0,outstanding:0,reality:options.reality??0,event:options.event??'',
    gateStatus:[],player:{x:64+(options.idle?0:frame*2),y:466,w:26,h:34}});
  const observation=(frames=80,won=false,options={})=>{
    const r=new S.WorkshopObservation(options.room??'01 / ANALYSIS',{sampleEvery:4});r.begin(state(0));
    for(let i=1;i<=frames;i++){
      const event=i===4?'shift':i===8?'jump':options.faults&&i===12?'death':options.blocked&&i===20?'blocked':'';
      r.record({right:!options.idle},state(i,{won:won&&i===frames,event,
        idle:options.idle,...options,movement:0,reality:options.reality??(i>frames/2?2:0),
        deaths:options.faults??0}));
    }
    if(!won)r.stop();return cp(r.export());
  };
  // Keep the fixture close to the real fixed-step observer. A non-game-physics
  // fixture is sufficient for descriptive analytics and never claims solvability.
  function create(frames=60,won=false,options={}){
    const r=new S.WorkshopObservation(options.room??'01 / ANALYSIS',{sampleEvery:3});r.begin(state(0));
    for(let i=1;i<=frames;i++){
      const event=i===4?'shift':i===8?'jump':options.faults&&i===12?'death':options.blocked&&i===20?'blocked':'';
      r.record({right:!options.idle},state(i,{won:won&&i===frames,event,
        idle:options.idle,reality:options.reality??(i>frames/2?2:0),deaths:options.faults??0}));
    }
    if(!won)r.stop();return cp(r.export());
  }
  const book=(options={})=>new S.WorkshopAnalyticsNotebook('Local review',options.room??'01 / ANALYSIS',100);
  const added=(bookRef,record=create(),group='before',note='test')=>bookRef.add(record,group,note,101);
  test('percentiles null for empty array',()=>assert.equal(S.workshopPercentiles([]),null));
  test('single-value percentiles coincide',()=>{const p=S.workshopPercentiles([10]);assert.equal(p.min,10);assert.equal(p.max,10);assert.equal(p.median,10);});
  test('median interpolates even-sized array',()=>assert.equal(S.workshopPercentiles([1,7]).median,4));
  test('quartiles use linear interpolation',()=>{const p=S.workshopPercentiles([0,10,20,30]);assert.equal(p.p25,7.5);assert.equal(p.p75,22.5);});
  test('percentiles do not mutate input',()=>{const a=[3,1,2];S.workshopPercentiles(a);assert.deepEqual(a,[3,1,2]);});
  test('non-finite percentile entries rejected',()=>assert.throws(()=>S.workshopPercentiles([1,NaN]),/finite/));
  test('mean overflow is rejected',()=>assert.throws(()=>S.workshopPercentiles([1e308,1e308]),/overflowed/));
  test('empty summary has zero observations',()=>{const s=S.summarizeWorkshopRuns([]);assert.equal(s.runs,0);assert.equal(s.wins,0);});
  test('empty summary text offers actionable next step',()=>assert.match(S.workshopAnalyticsText(S.summarizeWorkshopRuns([])),/Add recordings/));
  test('single incomplete run reports no witnessed win',()=>{const b=book();added(b);const s=b.summary();assert.equal(s.wins,0);
    assert.equal(s.partial,1);assert.ok(s.anomalies.some(x=>x.code==='no-witnessed-win'));});
  test('complete run contributes to success fraction',()=>{const b=book();added(b,create(40,true));assert.equal(b.summary().wins,1);assert.equal(b.summary().successRate,1);});
  test('two wins and one partial yield 2/3 fraction',()=>{const b=book();added(b,create(40,true));added(b,create(30,false));added(b,create(70,true));
    assert.ok(Math.abs(b.summary().successRate-2/3)<1e-4);});
  test('completed run time computed only from observed wins',()=>{const b=book();added(b,create(40,true));added(b,create(200,false));
    assert.ok(b.summary().completionTime.median<.5);});
  test('no wins yield unavailable successful median',()=>{const b=book();added(b,create());assert.equal(b.summary().completionTime,null);});
  test('phase shares are bounded and sum approximately one',()=>{const b=book();added(b,create());const stats=b.summary();
    assert.ok(stats.phases.every(p=>p.share>=0&&p.share<=1));assert.ok(Math.abs(stats.phases.reduce((a,p)=>a+p.share,0)-1)<.001);});
  test('coverage cells have in-bounds coordinates',()=>{const b=book();added(b,create());for(const cell of b.summary().coverage){
    assert.ok(cell.x>=0&&cell.x<960);assert.ok(cell.y>=0&&cell.y<540);}});
  test('coverage cells preserve reality metadata',()=>{const b=book();added(b,create());assert.ok(b.summary().coverage.some(c=>c.reality===2));});
  test('large idle fractions generate review alert',()=>{const b=book();added(b,create(150,false,{idle:true}));
    assert.ok(b.summary().anomalies.some(x=>x.code==='high-idle'));});
  test('recurring faults generate hazard review',()=>{const b=book();added(b,create(90,false,{faults:6}));
    assert.ok(b.summary().anomalies.some(x=>x.code==='repeat-faults'));});
  test('small cohorts receive confidence warning',()=>{const b=book();added(b);assert.ok(b.summary().anomalies.some(x=>x.code==='small-cohort'));});
  test('five runs avoid small cohort warning',()=>{const b=book();for(let i=0;i<5;i++)added(b,create(20+i));
    assert.ok(!b.summary().anomalies.some(x=>x.code==='small-cohort'));});
  test('mixed room aggregation is rejected',()=>{const a={id:'a',group:'before',note:'',added:0,record:create()};
    const b={...a,id:'b',record:create(20,false,{room:'ANOTHER'})};
    assert.throws(()=>S.summarizeWorkshopRuns([a,b]),/different room/);});
  test('invalid record is rejected before aggregation',()=>{const a={id:'a',group:'before',note:'',added:0,record:{format:'bad'}};
    assert.throws(()=>S.summarizeWorkshopRuns([a]),/Unsupported/);});
  test('book rejects title with control codes',()=>assert.throws(()=>new S.WorkshopAnalyticsNotebook('oops\n','room'),/Invalid/));
  test('book rejects empty room',()=>assert.throws(()=>new S.WorkshopAnalyticsNotebook('good',''),/Invalid/));
  test('book rejects negative timestamp',()=>assert.throws(()=>new S.WorkshopAnalyticsNotebook('good','room',-1),/timestamp/));
  test('book rejects observation from another room',()=>{const b=book();assert.throws(()=>b.add(create(20,false,{room:'other'}),'before'),/different room/);});
  test('book accepts a valid before recording',()=>{const b=book();const e=added(b);assert.equal(e.group,'before');assert.equal(b.size,1);});
  test('book IDs increase monotonically while runs present',()=>{const b=book();const x=added(b),y=added(b);assert.notEqual(x.id,y.id);});
  test('book returns defensive copies',()=>{const b=book();const e=added(b);e.record.room='tampered';assert.equal(b.archive.runs[0].record.room,'01 / ANALYSIS');});
  test('book disallows invalid group names',()=>{const b=book();assert.throws(()=>b.add(create(),'experimental'),/group/);});
  test('book disallows excessively long note',()=>{const b=book();assert.throws(()=>b.add(create(),'before','x'.repeat(201)),/note/);});
  test('book requires monotonic add timestamp',()=>{const b=book();assert.throws(()=>b.add(create(),'before','',99),/timestamp/);});
  test('book removes an existing run',()=>{const b=book(),e=added(b);assert.equal(b.remove(e.id),true);assert.equal(b.size,0);});
  test('book returns false for unknown removal',()=>{const b=book();assert.equal(b.remove('missing'),false);});
  test('book update changes group and note',()=>{const b=book(),e=added(b);b.update(e.id,'after','reviewed',102);
    assert.equal(b.archive.runs[0].group,'after');assert.equal(b.archive.runs[0].note,'reviewed');});
  test('book update rejects unknown ID',()=>{const b=book();assert.throws(()=>b.update('missing','before',''),/Unknown/);});
  test('book summary filters by group',()=>{const b=book();added(b,create(10,true),'before');added(b,create(20,false),'after');
    assert.equal(b.summary('before').wins,1);assert.equal(b.summary('after').wins,0);});
  test('book summary rejects unsupported group',()=>{const b=book();assert.throws(()=>b.summary('unknown'),/group/);});
  test('book export includes versioned envelope',()=>{const b=book();const d=JSON.parse(b.export());assert.equal(d.format,S.WORKSHOP_ANALYTICS_FORMAT);assert.equal(d.schema,1);});
  test('book roundtrip preserves recorded data',()=>{const b=book();added(b,create(20,true),'before');added(b,create(40,false),'after');
    const loaded=S.WorkshopAnalyticsNotebook.import(b.export());assert.deepEqual(cp(loaded.archive),cp(b.archive));});
  test('import rejects empty file',()=>assert.throws(()=>S.WorkshopAnalyticsNotebook.import(''),/empty/));
  test('import rejects malformed JSON',()=>assert.throws(()=>S.WorkshopAnalyticsNotebook.import('{bad'),/JSON/));
  test('import rejects unsupported schema',()=>{const b=book(),d=JSON.parse(b.export());d.schema=2;
    assert.throws(()=>S.WorkshopAnalyticsNotebook.import(JSON.stringify(d)),/metadata/);});
  test('import rejects duplicate IDs',()=>{const b=book();added(b);added(b);const d=JSON.parse(b.export());d.runs[1].id=d.runs[0].id;
    assert.throws(()=>S.WorkshopAnalyticsNotebook.import(JSON.stringify(d)),/metadata/);});
  test('import rejects different room record',()=>{const b=book();added(b);const d=JSON.parse(b.export());d.runs[0].record.room='OTHER';
    assert.throws(()=>S.WorkshopAnalyticsNotebook.import(JSON.stringify(d)),/room|summary/);});
  test('import rejects future timestamps',()=>{const b=book();added(b);const d=JSON.parse(b.export());d.runs[0].added=d.updated+1;
    assert.throws(()=>S.WorkshopAnalyticsNotebook.import(JSON.stringify(d)),/metadata/);});
  test('group comparison fails without both groups',()=>{const b=book();added(b);assert.throws(()=>b.comparison(),/Both/);});
  test('group comparison rejects comparing same group',()=>{const b=book();added(b);assert.throws(()=>b.comparison('before','before'),/differ/);});
  test('group comparison reports independent fractions',()=>{const b=book();added(b,create(40,false),'before');added(b,create(40,true),'after');
    assert.equal(b.comparison().deltaWinRate,1);});
  test('group comparison omits successful-duration delta without win in each',()=>{const b=book();added(b,create(40,false),'before');added(b,create(30,true),'after');
    assert.equal(b.comparison().deltaMedianTime,null);});
  test('group comparison calculates duration difference for winners',()=>{const b=book();added(b,create(120,true),'before');added(b,create(60,true),'after');
    assert.ok(b.comparison().deltaMedianTime<0);});
  test('comparison text warns against inferential claims',()=>{const b=book();added(b,create(30,true),'before');added(b,create(40,true),'after');
    assert.match(S.workshopGroupComparisonText(b.comparison()),/descriptive/);});
  test('analytics text includes privacy and sample limits',()=>{const b=book();added(b);assert.match(S.workshopAnalyticsText(b.summary()),/Private local/);});
  test('more than 50 records rejected by aggregator',()=>{const r={id:'a',group:'before',note:'',added:0,record:create(2)};
    assert.throws(()=>S.summarizeWorkshopRuns(Array(51).fill(r)),/at most 50/);});
  test('notebook enforces 50-run cap',()=>{const b=book();const r=create(1);for(let i=0;i<50;i++)added(b,r);
    assert.throws(()=>added(b,r),/capacity/);});
  test('invalid run summary metrics fail closed',()=>{const b=book(),r=create();r.summary.idleRatio=2;
    assert.throws(()=>b.add(r,'before'),/analysis metrics/);});
  test('cohort never mutates input recording',()=>{const b=book(),r=create(),raw=JSON.stringify(r);added(b,r);assert.equal(JSON.stringify(r),raw);});
  test('anomaly output uses explicit review severity',()=>{const b=book();added(b,create(80,false));
    assert.ok(b.summary().anomalies.every(x=>x.severity==='review'||x.severity==='info'));});
  test('sampled coverage shares are finite and normalized',()=>{const b=book();added(b,create(60));
    assert.ok(b.summary().coverage.every(x=>Number.isFinite(x.share)&&x.share>=0&&x.share<=1));});
  for(const n of [1,2,3,4,5,8,12,20])test(`${n} runs aggregate consistently`,()=>{
    const b=book();for(let i=0;i<n;i++)added(b,create(10+i,i%2===0));
    assert.equal(b.summary().runs,n);assert.equal(b.summary().wins,Math.ceil(n/2));
    assert.equal(b.summary().partial,Math.floor(n/2));
  });
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
