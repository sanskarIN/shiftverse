'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-workshop-campaign-'));
const output=path.join(temp,'campaign.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-edit.ts','src/workshop-sandbox.ts',
    'src/workshop-campaign.ts','--target','ES2020','--module','none',
    '--lib','ES2020,DOM','--strict','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const ctx={};vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(output,'utf8'),ctx);
  const {newWorkshopProject,WorkshopCampaign,applyWorkshopEdit,STEP,cloneWorkshopProject}=ctx.SV;
  const clean=value=>JSON.parse(JSON.stringify(value));
  const project=()=>clean(newWorkshopProject(100));
  const two=()=>{
    let p=project();p=clean(applyWorkshopEdit(p,{kind:'add-room',afterId:p.rooms[0].id,name:'Second Room'},101).project);
    return p;
  };
  const gameFactory=(level)=>({
    level,p:{x:72,y:466,w:26,h:34},reality:0,room:{spawn:{x:72,y:466}},
    status:'playing',event:'',grounded:true,cooldown:0,roomElapsed:0,
    clock:0,elapsed:0,roomDeaths:0,roomShifts:0,deaths:0,shifts:0,
    vx:0,vy:0,results:[],collected:new Set(),relays:new Set(),echo:null,
    get complete(){return this.collected.size>=this.room.shards.length;},
    step(input,dt){
      this.event='';this.roomElapsed+=dt;this.elapsed+=dt;
      if(input.reality!==undefined&&input.reality!==this.reality){
        this.reality=input.reality;this.roomShifts++;this.shifts++;this.event='shift';
      }
      if(input.right){this.p.x+=120;}
      if(input.jump){this.p.y-=1;}
      for(const [i,q] of this.room.shards.entries())if(this.reality===q.reality&&Math.abs(this.p.x-q.x)<30&&Math.abs(this.p.y-q.y)<60)this.collected.add(i);
      if(this.p.x>790){this.collected=new Set(this.room.shards.map((_,i)=>i));this.status='won';this.event='win';}
    },
    reset(){this.p={...this.room.spawn,w:26,h:34};this.status='playing';this.event='restart';this.collected.clear();this.relays.clear();this.roomElapsed=0;this.roomDeaths=0;this.roomShifts=0;},
    restart(){this.roomDeaths++;this.deaths++;this.reset();},
    gateOpen(){return false;}
  });
  const newCampaign=(p=project(),options={})=>new WorkshopCampaign(p,{createGame:gameFactory,campaignSize:10,...options});
  const win=(c)=>{for(let i=0;i<30&&c.stage==='playing';i++)c.step({right:true});};
  test('new workshop campaign begins ready, without mutating source',()=>{
    const p=project(),copy=clean(p),c=newCampaign(p);
    assert.equal(c.stage,'ready');assert.equal(c.currentIndex,0);
    assert.equal(c.summary().remaining,1);assert.equal(c.summary().current,null);
    assert.deepEqual(p,copy);
  });
  test('start allocates a detached simulation',()=>{
    const c=newCampaign();c.start();assert.equal(c.stage,'playing');
    assert.equal(c.summary().attempts,1);assert.ok(c.sandbox);
  });
  test('fixed-step progress and wall-independent sandbox completion',()=>{
    const c=newCampaign();c.start();c.step({right:true});
    assert.equal(c.summary().frames,1);assert.equal(c.summary().seconds,STEP);
    win(c);assert.equal(c.stage,'completed');assert.equal(c.summary().completedRooms,1);
    assert.equal(c.summary().finished[0].success,true);
  });
  test('cannot start a completed campaign again',()=>{
    const c=newCampaign();c.start();win(c);assert.throws(()=>c.start(),/closed/);
  });
  test('between-room state does not automatically start the next room',()=>{
    const c=newCampaign(two());c.start();win(c);
    assert.equal(c.stage,'between');assert.equal(c.currentIndex,0);
    assert.equal(c.summary().completedRooms,1);
  });
  test('nextRoom starts second room only after first win',()=>{
    const c=newCampaign(two());assert.throws(()=>c.nextRoom(),/completed/);
    c.start();win(c);c.nextRoom();assert.equal(c.currentIndex,1);
    assert.equal(c.stage,'playing');win(c);assert.equal(c.stage,'completed');
    assert.equal(c.summary().completedRooms,2);
  });
  test('three authored rooms can be completed without changing official saves',()=>{
    let p=two();p=clean(applyWorkshopEdit(p,{kind:'add-room',name:'Third'},102).project);
    const c=newCampaign(p);c.start();for(let i=0;i<3;i++){
      win(c);if(i<2)c.nextRoom();
    }
    assert.equal(c.summary().finished.length,3);assert.equal(c.summary().remaining,0);
    assert.match(c.report(),/Completed: 3\/3/);
  });
  test('campaign paused state cannot advance physics',()=>{
    const c=newCampaign();c.start();c.pause();assert.equal(c.stage,'paused');
    c.step({right:true});assert.equal(c.summary().frames,0);
    c.resume();assert.equal(c.stage,'playing');c.step({right:true});
    assert.equal(c.summary().frames,1);
  });
  test('pause and resume from ready states are idempotent',()=>{
    const c=newCampaign();c.pause();c.resume();assert.equal(c.stage,'ready');
    c.start();c.start();assert.equal(c.summary().attempts,1);
  });
  test('manual restart increments attempts and faults',()=>{
    const c=newCampaign();c.start();c.step({right:true});c.restartRoom();
    assert.equal(c.summary().attempts,2);assert.equal(c.summary().deaths,1);
    win(c);assert.equal(c.summary().finished[0].deaths,1);
  });
  test('manual restarts preserve total frames and clear local progress',()=>{
    const c=newCampaign();c.start();c.advance([{right:true},{right:true}]);
    assert.equal(c.summary().frames,2);c.restartRoom();
    assert.equal(c.summary().frames,2);assert.equal(c.summary().current.frames,0);
    assert.equal(c.summary().current.player.x,c.project.rooms[0].room.spawn.x);
  });
  test('campaign totals combine finished and current room counters',()=>{
    const c=newCampaign(two());c.start();c.step({reality:1});win(c);
    assert.equal(c.summary().shifts,1);c.nextRoom();c.step({reality:2});
    assert.equal(c.summary().shifts,2);
  });
  test('a stopped campaign refuses restart and disposes sandbox',()=>{
    const c=newCampaign();c.start();const active=c.sandbox;c.stop();c.stop();
    assert.equal(c.stage,'stopped');assert.equal(active.stage,'disposed');
    assert.throws(()=>c.start(),/closed/);
  });
  test('a stopped campaign retains partial results without claiming completion',()=>{
    const c=newCampaign(two());c.start();win(c);c.stop();
    assert.equal(c.summary().completedRooms,1);
    assert.match(c.report(),/Incomplete sessions/);
  });
  test('a campaign cannot restart a completed room',()=>{
    const c=newCampaign(two());c.start();win(c);
    assert.throws(()=>c.restartRoom(),/completed/);
  });
  test('campaign step ignores invalid modes and does not add frames',()=>{
    const c=newCampaign();c.step({right:true});
    assert.equal(c.summary().frames,0);c.stop();c.step({right:true});
    assert.equal(c.summary().frames,0);
  });
  test('campaign validates source project before making any simulation',()=>{
    const p=project();p.rooms[0].room.spawn.x=-99;
    assert.throws(()=>newCampaign(p),/invalid authored/);
  });
  test('campaign checks options frame limits and campaign size',()=>{
    for(const n of [-1,0,101,Infinity,NaN,1.5])assert.throws(()=>newCampaign(project(),{campaignSize:n}),/size|length/);
    for(const n of [0,119,Infinity,NaN,1.5,120*60*60+1])assert.throws(()=>newCampaign(project(),{maxFramesPerRoom:n}),/budget/);
    for(const n of [10,NaN,Infinity,1.5,120*60*120+1])assert.throws(()=>newCampaign(project(),{maxFramesTotal:n}),/budget/);
  });
  test('time budget stops without fabricating room completion',()=>{
    const c=newCampaign(project(),{maxFramesPerRoom:120,maxFramesTotal:120});
    c.start();for(let i=0;i<120;i++)c.step({});
    c.step({});assert.equal(c.stage,'paused');assert.equal(c.summary().finished.length,0);
  });
  test('batch stepping never exceeds per-call guard',()=>{
    const c=newCampaign();c.start();assert.throws(()=>c.advance(Array.from({length:1201},()=>({}))),/bounded/);
    assert.throws(()=>c.advance([],0),/bounded/);
    c.advance([{right:true},{right:true}],2);assert.equal(c.summary().frames,2);
  });
  test('campaign event history includes starts, wins, advances and ends',()=>{
    const c=newCampaign(two());c.start();win(c);c.nextRoom();c.pause();c.resume();win(c);
    assert.equal(c.log.some(x=>x.kind==='campaign-completed'),true);
    assert.equal(c.log.some(x=>x.kind==='room-advanced'),true);
    assert.equal(c.log.some(x=>x.kind==='paused'),true);
  });
  test('event log is detached from internal data',()=>{
    const c=newCampaign();c.start();const events=c.log;events[0].description='tampered';
    assert.notEqual(c.log[0].description,'tampered');
  });
  test('report never labels a paused run as completed',()=>{
    const c=newCampaign();c.start();c.pause();
    assert.match(c.report(),/Incomplete sessions/);
    assert.match(c.report(),/separate local playtest/);
  });
  test('created campaign does not re-use a caller-mutated project',()=>{
    const p=project(),c=newCampaign(p);p.rooms[0].room.name='CORRUPTED';
    assert.notEqual(c.project.rooms[0].room.name,'CORRUPTED');
  });
  test('campaign results and summary are read-only copies',()=>{
    const c=newCampaign();c.start();win(c);
    const x=c.summary();x.finished[0].roomName='tampered';
    assert.notEqual(c.summary().finished[0].roomName,'tampered');
  });
  test('start after ready pause preserves simulation and attempts',()=>{
    const c=newCampaign();c.start();c.step({right:true});c.pause();c.start();
    assert.equal(c.summary().attempts,1);assert.equal(c.summary().current.frames,1);
  });
}finally{fs.rmSync(temp,{recursive:true,force:true});}
