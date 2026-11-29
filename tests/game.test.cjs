const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');const {execFileSync}=require('node:child_process');const os=require('node:os');const path=require('node:path');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-'));const out=path.join(tmp,'engine.js');execFileSync(process.platform==='win32'?'tsc.cmd':'tsc',['src/engine.ts','--target','ES2020','--module','none','--strict','--outFile',out],{shell:process.platform==='win32'});const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(out,'utf8'),sandbox);fs.rmSync(tmp,{recursive:true});const {Game,STEP,rooms,machineRect,parseSave,overlap,recordResult}=sandbox.SV;
const ticks=(g,n,input={})=>{for(let i=0;i<n;i++)g.step(input);};const wait=(g,n=120)=>ticks(g,n);const shift=(g,r)=>{ticks(g,1);ticks(g,1,{reality:r});assert.equal(g.reality,r,'reality change');};const center=g=>g.p.x+g.p.w/2;
function go(g,x){for(let i=0;i<600;i++){const delta=x-center(g);if(Math.abs(delta)<8){ticks(g,20);return;}g.step(delta>0?{right:true}:{left:true});}assert.fail(`Could not reach ${x}: ${JSON.stringify(g.p)} reality=${g.reality}`);}
function safeFreeze(g){for(let i=0;i<500;i++){const laser=g.room.machines.find(m=>m.kind==='laser');if(machineRect(laser,g.clock).y+laser.h<410){shift(g,2);return;}g.step({});}assert.fail('No safe laser phase');}
function jumpGo(g,x){g.step({});g.step({jump:true,right:true});for(let i=0;i<120;i++){if(center(g)>=x-8){ticks(g,25);return;}g.step({right:true});}assert.fail('Jump route failed');}
function finish(g){const level=g.level;for(let i=0;i<600;i++){if(g.level!==level||g.status==='won')return;g.step({right:true});}assert.fail(`Exit not reached: collected ${[...g.collected]} position ${JSON.stringify(g.p)}`);}
function route(g){switch(g.level){case 0:go(g,248);shift(g,1);wait(g);go(g,555);shift(g,0);wait(g);finish(g);break;case 1:go(g,210);go(g,260);jumpGo(g,370);safeFreeze(g);go(g,620);shift(g,1);wait(g);go(g,810);shift(g,0);wait(g);finish(g);break;case 2:go(g,210);shift(g,1);wait(g);go(g,480);shift(g,2);wait(g);shift(g,1);wait(g);go(g,785);shift(g,0);wait(g);finish(g);break;case 3:go(g,205);shift(g,1);wait(g);go(g,475);shift(g,2);wait(g);go(g,710);shift(g,0);wait(g);safeFreeze(g);go(g,720);shift(g,0);wait(g,25);jumpGo(g,810);safeFreeze(g);finish(g);break;case 4:go(g,180);shift(g,1);wait(g);go(g,415);shift(g,0);wait(g);safeFreeze(g);go(g,635);shift(g,0);wait(g);go(g,735);jumpGo(g,815);wait(g);go(g,805);finish(g);break;
case 5:go(g,160);shift(g,2);go(g,230);shift(g,1);wait(g);go(g,575);go(g,615);shift(g,2);wait(g);go(g,740);finish(g);break;
case 6:go(g,200);shift(g,1);wait(g);go(g,450);shift(g,2);wait(g);go(g,510);shift(g,1);wait(g);go(g,770);shift(g,0);wait(g);finish(g);break;
case 7:go(g,160);shift(g,1);wait(g);go(g,450);go(g,480);shift(g,0);wait(g);safeFreeze(g);go(g,670);go(g,690);shift(g,0);wait(g,25);jumpGo(g,775);wait(g);go(g,850);finish(g);break;
case 8:go(g,160);go(g,270);wait(g,20);g.step({echo:true});assert.ok(g.echo);shift(g,1);wait(g);go(g,490);shift(g,2);wait(g);go(g,790);finish(g);break;
case 9:go(g,160);shift(g,1);wait(g);go(g,220);go(g,267);wait(g,20);g.step({echo:true});assert.ok(g.echo);go(g,490);shift(g,0);wait(g);safeFreeze(g);go(g,565);go(g,580);shift(g,0);wait(g,25);go(g,705);jumpGo(g,785);wait(g);go(g,850);finish(g);break;}}
for(let level=0;level<rooms.length;level++)test(`room ${level+1} has a zero-death route`,()=>{const g=new Game(level);route(g);assert.equal(g.deaths,0);if(level===rooms.length-1)assert.equal(g.status,'won');else assert.equal(g.level,level+1);});
test('fixed-step gravity, jump, ceiling and horizontal bounds',()=>{const g=new Game();wait(g);assert.equal(g.p.y,466);assert.equal(g.grounded,true);ticks(g,20,{jump:true});assert.ok(g.p.y<420);wait(g);shift(g,1);wait(g);assert.equal(g.p.y,40);assert.equal(g.grounded,true);ticks(g,200,{left:true});assert.equal(g.p.x,0);});
test('chronological freezing and resumption preserve machine position',()=>{const g=new Game(1);wait(g,30);shift(g,2);const t=g.clock;wait(g,180);assert.equal(g.clock,t);shift(g,0);wait(g,60);assert.ok(g.clock>t);});
test('reject shifts overlapping target-only wall and allow them outside',()=>{const g=new Game(3);shift(g,2);wait(g,30);g.p.x=320;assert.equal(g.shift(0),false);assert.equal(g.reality,2);g.p.x=100;assert.equal(g.shift(0),true);});
test('collect requires matching reality; reset removes fragments',()=>{const g=new Game();shift(g,2);go(g,248);assert.equal(g.collected.size,0);shift(g,0);wait(g,30);assert.equal(g.collected.size,1);g.reset();assert.equal(g.collected.size,0);assert.equal(g.reality,0);});
test('laser and pit reset player and increment death count',()=>{const g=new Game(1);g.p.x=490;g.p.y=110;g.step();assert.equal(g.deaths,1);assert.equal(g.p.x,72);g.load(2);g.p.x=330;g.p.y=580;g.step();assert.equal(g.deaths,2);});
test('exit stays locked until every shard is collected',()=>{const g=new Game();g.p.x=890;g.step();assert.equal(g.level,0);});
test('save validation survives bad and out-of-range data',()=>{assert.equal(parseSave('bad').unlocked,0);assert.equal(parseSave('{"unlocked":999}').unlocked,rooms.length-1);assert.equal(parseSave('{"unlocked":-4}').unlocked,0);assert.equal(parseSave('{"unlocked":"2"}').unlocked,0);assert.equal(parseSave('{"muted":true}').muted,true);});
test('machine motion is periodic and collision edges are non-overlapping',()=>{const m=rooms[1].machines[0];assert.equal(machineRect(m,0).y,m.y);assert.ok(Math.abs(machineRect(m,m.period).y-m.y)<1e-8);assert.equal(overlap({x:0,y:0,w:10,h:10},{x:10,y:0,w:10,h:10}),false);});

test('relay only activates in matching reality and opens its gate until restart',()=>{const g=new Game(5);go(g,230);assert.equal(g.relays.size,0);assert.ok(g.solids().some(s=>s.x===390));shift(g,2);wait(g,30);assert.equal(g.relays.size,1);assert.ok(!g.solids().some(s=>s.x===390));g.reset();assert.equal(g.relays.size,0);assert.ok(g.solids().some(s=>s.x===390));});
test('exit requires relays even after fragments collected',()=>{const g=new Game(5);g.room.shards.forEach((_,i)=>g.collected.add(i));assert.equal(g.complete,false);g.room.relays.forEach(r=>g.relays.add(r.id));assert.equal(g.complete,true);});
test('completed room records snapshot metrics before transition',()=>{const g=new Game(5);route(g);assert.equal(g.results.length,1);assert.equal(g.results[0].level,5);assert.ok(g.results[0].seconds>0);assert.equal(g.results[0].deaths,0);assert.ok(g.results[0].shifts>=3);assert.equal(g.roomElapsed,0);});
test('personal records prioritize fewer deaths then time, persist and reject malformed values',()=>{const save=parseSave(null);recordResult(save,{level:2,seconds:10,deaths:2,shifts:4});recordResult(save,{level:2,seconds:20,deaths:0,shifts:6});recordResult(save,{level:2,seconds:25,deaths:0,shifts:2});assert.equal(save.records[2].seconds,20);recordResult(save,{level:2,seconds:15,deaths:0,shifts:5});assert.equal(save.records[2].seconds,15);assert.equal(save.unlocked,3);assert.equal(parseSave(JSON.stringify(save)).records[2].seconds,15);assert.equal(parseSave('{"records":{"0":{"seconds":-1,"deaths":0,"shifts":0}}}').records[0],undefined);});
test('invalid dt and reality cannot corrupt simulation',()=>{const g=new Game();g.step({},NaN);g.step({},Infinity);assert.equal(g.elapsed,0);assert.equal(g.shift(7),false);assert.equal(g.reality,0);});
test('every level has unique relay IDs and valid gate dependencies',()=>{for(const room of rooms){const ids=new Set([...(room.relays??[]),...(room.plates??[])].map(r=>r.id));assert.equal(ids.size,(room.relays?.length??0)+(room.plates?.length??0));for(const gate of room.gates??[])assert.ok(ids.has(gate.relay));}});
test('seeded input stress: finite state and valid progression across all rooms',()=>{let seed=123456;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);for(let i=0;i<rooms.length;i++){const g=new Game(i);for(let t=0;t<4000;t++){g.step({left:rand()<.25,right:rand()<.35,jump:rand()<.08,shift:rand()<.03,echo:rand()<.02});assert.ok([g.p.x,g.p.y,g.vx,g.vy,g.clock].every(Number.isFinite));assert.ok(g.p.x>=0&&g.p.x+g.p.w<=960);assert.ok(g.reality>=0&&g.reality<=2);}}});

test('echo anchors only while grounded and only in echo rooms',()=>{const g=new Game(8);assert.equal(g.toggleEcho(),false);wait(g);assert.equal(g.toggleEcho(),true);assert.equal(g.echo.reality,0);assert.equal(g.toggleEcho(),true);assert.equal(g.echo,null);g.load(0);wait(g);assert.equal(g.toggleEcho(),false);});
test('echo holds matching plate across shifts; recall closes gate',()=>{const g=new Game(8);go(g,270);const gate=g.room.gates[0];assert.equal(g.gateOpen(gate),false);g.step({echo:true});assert.equal(g.gateOpen(gate),true);const body={...g.echo.body};shift(g,1);wait(g);go(g,480);assert.equal(g.gateOpen(gate),true);assert.equal(g.echo.body.x,body.x);g.toggleEcho();assert.equal(g.gateOpen(gate),false);});
test('recall cannot trap player inside a closing gate',()=>{const g=new Game(8);go(g,270);g.toggleEcho();go(g,380);assert.equal(g.toggleEcho(),false);assert.ok(g.echo);assert.equal(g.event,'echo-blocked');});
test('echo must match plate reality and restart clears it and counts a fault',()=>{const g=new Game(8);go(g,270);shift(g,2);wait(g);g.toggleEcho();assert.equal(g.gateOpen(g.room.gates[0]),false);g.restart();assert.equal(g.echo,null);assert.equal(g.roomDeaths,1);assert.equal(g.deaths,1);});
test('all campaign rooms can be completed in sequence',()=>{const g=new Game();for(let i=0;i<rooms.length;i++){assert.equal(g.level,i);route(g);}assert.equal(g.status,'won');assert.equal(g.results.length,rooms.length);assert.equal(g.deaths,0);});

const {campaignRecord,recordCampaign}=sandbox.SV;
test('full campaign record requires ordered valid completion of every room',()=>{const results=rooms.map((_,level)=>({level,seconds:10,deaths:0,shifts:3}));assert.equal(campaignRecord(results).seconds,100);assert.equal(campaignRecord(results.slice(1)),null);assert.equal(campaignRecord([...results].reverse()),null);assert.equal(campaignRecord([{...results[0],seconds:NaN},...results.slice(1)]),null);});
test('campaign record prefers faults then time and persists without replay overwrite',()=>{const save=parseSave(null),results=rooms.map((_,level)=>({level,seconds:10,deaths:0,shifts:3}));assert.equal(recordCampaign(save,results),true);assert.equal(recordCampaign(save,results.slice(5)),false);assert.equal(recordCampaign(save,results.map(r=>({...r,seconds:5,deaths:1}))),false);assert.equal(recordCampaign(save,results.map(r=>({...r,seconds:9}))),true);assert.equal(parseSave(JSON.stringify(save)).campaign.seconds,90);assert.equal(parseSave('{"campaign":{"rooms":2,"seconds":9,"deaths":0,"shifts":0}}').campaign,undefined);});

const {objectiveSummary}=sandbox.SV;
test('objective summary identifies missing fragments by reality and the exit state',()=>{
  const g=new Game();
  assert.match(objectiveSummary(g),/PRIME 1 fragment/);
  assert.match(objectiveSummary(g),/INVERSE 1 fragment/);
  assert.doesNotMatch(objectiveSummary(g),/CHRONO/);
  g.collected.add(0);
  assert.doesNotMatch(objectiveSummary(g),/PRIME/);
  g.collected.add(1);
  assert.match(objectiveSummary(g),/EXIT portal/);
});
test('objective summary includes missing relays and clears when they are activated',()=>{
  const g=new Game(5);
  assert.match(objectiveSummary(g),/2 relays/);
  g.room.relays.forEach(r=>g.relays.add(r.id));
  assert.doesNotMatch(objectiveSummary(g),/relays/);
  g.room.shards.forEach((_,i)=>g.collected.add(i));
  assert.match(objectiveSummary(g),/EXIT portal/);
});
test('echo objective disappears when matching plate is held and returns after recall',()=>{
  const g=new Game(8);
  assert.match(objectiveSummary(g),/anchor an echo/);
  go(g,270);g.toggleEcho();
  assert.doesNotMatch(objectiveSummary(g),/anchor an echo/);
  g.toggleEcho();
  assert.match(objectiveSummary(g),/anchor an echo/);
  assert.match(objectiveSummary(new Game(9)),/anchor an echo/);
});
