'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process'),cwd=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-tuning-'));
try{
 const output=path.join(tmp,'tuning.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
 'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
 'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-campaign.ts',
 'src/workshop-observation.ts','src/workshop-tuning.ts','--target','ES2020','--module','none','--strict',
 '--lib','ES2020,DOM','--outFile',output],{cwd});
 const c={};vm.createContext(c);vm.runInContext(fs.readFileSync(output,'utf8'),c);const S=c.SV,copy=x=>JSON.parse(JSON.stringify(x));
 const room=()=>{const r=copy(S.makeWorkshopRoom('Tuning Lab'));r.machines=[{x:450,y:90,w:20,h:110,kind:'laser',axis:'y',distance:180,period:3,phase:0},{x:350,y:450,w:80,h:14,kind:'platform',axis:'x',distance:55,period:3.5,phase:0}];r.hazards=[{x:700,y:490,w:20,h:10}];return r;};
 const config=(parameter='laser-period',steps=[.75,1,1.25],options={})=>({parameter,steps,objectIndex:0,maxFrames:500,allowWarnings:true,...options});
 const initial=(frame=0,extra={})=>({stage:'playing',elapsed:frame/120,frames:frame,shifts:0,deaths:0,collected:0,remaining:2,synchronized:0,outstanding:0,reality:0,event:'',gateStatus:[],player:{x:72+frame*4,y:466,w:26,h:34},...extra});
 const observation=(count=30,win=false)=>{const o=new S.WorkshopObservation('Tuning Lab');o.begin(initial());
  for(let i=1;i<=count;i++)o.record({right:true},initial(i,i===count&&win?{stage:'won',event:'win'}:{}));return o.export();};
 const engine=(winAt=140)=>level=>({level,room:{},p:{x:72,y:466,w:26,h:34},vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,shifts:0,roomShifts:0,deaths:0,roomDeaths:0,
 reality:0,status:'playing',event:'',collected:new Set(),relays:new Set(),echo:null,results:[],grounded:true,cooldown:0,complete:false,
 reset(){this.p={...this.room.spawn,w:26,h:34};this.event='restart';this.status='playing';},restart(){this.deaths++;this.roomDeaths++;this.reset();},
 step(input,dt){this.event='';this.elapsed+=dt;this.roomElapsed+=dt;this.clock+=dt;
  this.p.x=Math.min(934,this.p.x+(input.right?5:input.left?-5:0));
  if(input.jump){this.p.y=Math.max(40,this.p.y-2);this.event='jump';}
  if(this.p.x>=winAt){this.status='won';this.event='win';}
 },gateOpen(){return true;}});
 const opts=(winAt=140)=>({createGame:engine(winAt),campaignSize:10,maxFrames:7200});
 const runner=(winAt=140)=>new S.WorkshopTuningSession(room(),observation(30),config(),opts(winAt));
 test('generates requested number of candidates',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config()).length,3));
 test('candidate IDs deterministic',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config())[1].id,'variant-2'));
 test('original room is unchanged',()=>{const r=room(),a=copy(r);S.generateWorkshopTuningCandidates(r,config());assert.deepEqual(r,a);});
 test('period multiplier of one preserves motion period',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config())[1].room.machines[0].period,3));
 test('period multiplier of 1.25 increases motion period',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config())[2].room.machines[0].period,3.75));
 test('laser distance multiplier changes only laser',()=>{const c=S.generateWorkshopTuningCandidates(room(),config('laser-distance',[.5]));assert.equal(c[0].room.machines[0].distance,90);});
 test('platform period changes matching platform',()=>{const c=S.generateWorkshopTuningCandidates(room(),config('platform-period',[2]));assert.equal(c[0].room.machines[1].period,7);});
 test('platform distance changes matching platform',()=>{const c=S.generateWorkshopTuningCandidates(room(),config('platform-distance',[.5]));assert.equal(c[0].room.machines[1].distance,27.5);});
 test('hazard offset moves hazard',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config('hazard-offset',[20]))[0].room.hazards[0].x,720));
 test('shard offset moves shard',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config('shard-offset',[15]))[0].room.shards[0].x,235));
 test('invalid period variant is flagged',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config('laser-period',[0]))[0].valid,false));
 test('hazard outside room is flagged invalid',()=>assert.equal(S.generateWorkshopTuningCandidates(room(),config('hazard-offset',[500]))[0].valid,false));
 test('unlisted parameter rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('noise')),/Invalid bounded/));
 test('empty candidate list rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[])),/Invalid bounded/));
 test('more than 16 candidates rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',Array.from({length:17},(_,i)=>i+.1))),/Invalid bounded/));
 test('duplicate candidate factor rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1,1])),/Invalid bounded/));
 test('NaN candidate factor rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[NaN])),/Invalid bounded/));
 test('infinite candidate factor rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[Infinity])),/Invalid bounded/));
 test('extreme candidate factor rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1000])),/Invalid bounded/));
 test('negative object index rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1],{objectIndex:-1})),/Invalid bounded/));
 test('out of range object index rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1],{objectIndex:240})),/Invalid bounded/));
 test('missing indexed machine rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1],{objectIndex:2})),/No laser/));
 test('missing indexed hazard rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('hazard-offset',[1],{objectIndex:1})),/No hazard/));
 test('missing indexed shard rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('shard-offset',[1],{objectIndex:5})),/No shard/));
 test('invalid frame cap rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1],{maxFrames:0})),/Invalid bounded/));
 test('frame cap above 7200 rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1],{maxFrames:7201})),/Invalid bounded/));
 test('invalid warning option rejected',()=>assert.throws(()=>S.generateWorkshopTuningCandidates(room(),config('laser-period',[1],{allowWarnings:'yes'})),/Invalid bounded/));
 test('invalid base room rejected',()=>{const r=room();r.exit.w=-1;assert.throws(()=>S.generateWorkshopTuningCandidates(r,config()),/structural/);});
 test('runner begins with no completed candidates',()=>assert.equal(runner().report().processed,0));
 test('runner preserves candidate count',()=>assert.equal(runner().report().candidateCount,3));
 test('runner initial state incomplete',()=>assert.equal(runner().done,false));
 test('runner has no witnessed winner initially',()=>assert.equal(runner().report().bestId,null));
 test('partial work consumes only budgeted steps',()=>{const r=runner();r.advance(2);assert.equal(r.progress.frame,2);});
 test('multiple advance calls resume without replaying frames',()=>{const r=runner();r.advance(3);r.advance(4);assert.equal(r.progress.frame,7);});
 test('finish records witnessed sandbox win',()=>{const r=runner();while(!r.done)r.advance(120);assert.equal(r.report().results[0].won,true);});
 test('finish marks report complete',()=>{const r=runner();while(!r.done)r.advance(120);assert.equal(r.report().complete,true);});
 test('three candidates all processed',()=>{const r=runner();while(!r.done)r.advance(120);assert.equal(r.report().processed,3);});
 test('winner ranking returns observed successful variant',()=>{const r=runner();while(!r.done)r.advance(120);assert.equal(r.report().bestId,'variant-1');});
 test('replay does not guarantee solve when engine unreachable',()=>{const r=runner(900);while(!r.done)r.advance(120);assert.equal(r.report().bestId,null);});
 test('no-win candidates labelled partial, not impossible',()=>{const r=runner(900);while(!r.done)r.advance(120);assert.ok(r.report().results.every(x=>x.status==='partial'));});
 test('invalid candidate recorded without simulation',()=>{const r=new S.WorkshopTuningSession(room(),observation(),config('laser-period',[0]),opts());r.advance(1);assert.equal(r.report().results[0].status,'invalid');});
 test('invalid candidate frame count is zero',()=>{const r=new S.WorkshopTuningSession(room(),observation(),config('laser-period',[0]),opts());r.advance(1);assert.equal(r.report().results[0].frames,0);});
 test('maxFrames stops before recording ends',()=>{const r=new S.WorkshopTuningSession(room(),observation(),config('laser-period',[1],{maxFrames:4}),opts(900));r.advance(120);assert.equal(r.report().results[0].frames,4);});
 test('advance invalid budget zero rejected',()=>assert.throws(()=>runner().advance(0),/work budget/));
 test('advance invalid budget above 1200 rejected',()=>assert.throws(()=>runner().advance(1201),/work budget/));
 test('advance negative budget rejected',()=>assert.throws(()=>runner().advance(-5),/work budget/));
 test('different room evidence rejected',()=>{const r=room();r.name='Other';assert.throws(()=>new S.WorkshopTuningSession(r,observation(),config(),opts()),/different room/);});
 test('disposed runner marks completion',()=>{const r=runner();r.dispose();assert.equal(r.done,true);});
 test('running a disposed session does not create results',()=>{const r=runner();r.dispose();r.advance(10);assert.equal(r.report().processed,0);});
 test('candidate preview returns deep copy',()=>{const r=runner(),a=r.candidatesPreview();a[0].room.name='Changed';assert.equal(r.candidatesPreview()[0].room.name,'Tuning Lab');});
 test('report includes disclaimer about witnessing',()=>assert.match(runner().report().warnings.join(' '),/witnessed/));
 test('report text does not claim optimal solved route',()=>assert.match(S.workshopTuningText(runner().report()),/No witnessed win/));
 test('export report has expected format',()=>assert.equal(JSON.parse(runner().export()).format,S.WORKSHOP_TUNING_FORMAT));
 test('session does not change source room',()=>{const r=room(),original=copy(r),s=new S.WorkshopTuningSession(r,observation(),config(),opts());s.advance(100);assert.deepEqual(r,original);});
 test('report snapshots resist mutation',()=>{const r=runner();while(!r.done)r.advance(120);const out=r.report();out.results[0].status='failed';assert.equal(r.report().results[0].status,'complete');});
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
