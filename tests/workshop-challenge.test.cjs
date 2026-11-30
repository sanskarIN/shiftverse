'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const os=require('node:os');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'sv-challenge-'));
const output=path.join(directory,'challenge.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-challenge.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);
  vm.runInContext(fs.readFileSync(output,'utf8'),context);
  const S=context.SV;
  const clean=x=>JSON.parse(JSON.stringify(x));
  const room=()=>clean(S.newWorkshopProject(10).rooms[0].room);
  const factory=(level)=>({
    level,room:null,p:{x:0,y:0,w:26,h:34},reality:0,status:'playing',event:'',
    grounded:true,cooldown:0,roomElapsed:0,roomDeaths:0,roomShifts:0,clock:0,elapsed:0,
    shifts:0,deaths:0,vx:0,vy:0,collected:new Set(),relays:new Set(),echo:null,results:[],
    get complete(){return this.collected.size===this.room.shards.length;},
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.status='playing';
      this.collected.clear();this.relays.clear();this.roomElapsed=0;this.roomDeaths=0;this.roomShifts=0;this.event='restart';},
    restart(){this.deaths++;this.reset();},
    gateOpen(){return false;},
    step(input,dt){
      this.event='';this.roomElapsed+=dt;this.elapsed+=dt;
      if(input.reality!==undefined&&input.reality!==this.reality){this.reality=input.reality;this.roomShifts++;this.shifts++;this.event='shift';}
      else if(input.shift){this.reality=(this.reality+1)%3;this.roomShifts++;this.shifts++;this.event='shift';}
      if(input.jump)this.event='jump';
      if(input.echo)this.event='echo-set';
      if(input.right)this.p.x+=115;
      if(input.left)this.p.x-=80;
      if(this.p.x>800){this.collected=new Set(this.room.shards.map((_,i)=>i));this.status='won';this.event='win';}
    }
  });
  const create=(p='free',r=room(),options={})=>new S.WorkshopChallenge(r,{createGame:factory,campaignSize:10,...options},
    typeof p==='string'?S.workshopRule(p):p);
  const finish=(instance)=>{
    for(let i=0;i<20&&instance.stage==='running';i++)instance.step({right:true});
  };
  test('all challenge presets have distinct valid identifiers',()=>{
    const presets=S.workshopChallengePresets();
    assert.equal(presets.length,8);
    assert.equal(new Set(presets.map(p=>p.id)).size,presets.length);
    for(const item of presets)assert.equal(S.validateWorkshopChallenge(S.workshopRule(item.id)).id,item.id);
  });
  test('challenge presets are defensive copies',()=>{
    const rule=S.workshopRule('precision');rule.maxShifts=900;
    assert.equal(S.workshopRule('precision').maxShifts,12);
  });
  test('unknown challenge presets are rejected',()=>{
    assert.throws(()=>S.workshopRule('unknown'),/Unknown/);
  });
  test('challenge rules reject nonobjects and missing fields',()=>{
    for(const input of [undefined,null,3,'string',[],{id:'x'}]){
      assert.throws(()=>S.validateWorkshopChallenge(input),/rules|identity/);
    }
  });
  test('numeric limits reject Infinity, negatives and non-integers',()=>{
    for(const field of ['maxSeconds','maxDeaths','maxShifts','maxJumps']){
      for(const n of [-1,NaN,Infinity,100001]){
        const rule=S.workshopRule('free');rule[field]=n;
        assert.throws(()=>S.validateWorkshopChallenge(rule),/range/);
      }
    }
    const decimal=S.workshopRule('free');decimal.maxJumps=1.5;
    assert.throws(()=>S.validateWorkshopChallenge(decimal),/range/);
  });
  test('fractional positive time limit is permitted',()=>{
    const rule=S.workshopRule('free');rule.maxSeconds=0.5;
    assert.equal(S.validateWorkshopChallenge(rule).maxSeconds,0.5);
  });
  test('allowed realities must be unique and contain Prime',()=>{
    for(const forbidden of [[2],[1,1,0],[0,3],[0,1,2,2],[]]){
      const rule=S.workshopRule('free');rule.allowedRealities=forbidden;
      assert.throws(()=>S.validateWorkshopChallenge(rule),/Allowed realities/);
    }
  });
  test('reality visit requirements cannot demand forbidden phases',()=>{
    const rule=S.workshopRule('no-chrono');rule.minRealityVisits={2:1};
    assert.throws(()=>S.validateWorkshopChallenge(rule),/excluded/);
  });
  test('zero and oversized minimum visits are rejected',()=>{
    for(const n of [-1,0,Infinity,10001,1.5]){
      const rule=S.workshopRule('free');rule.minRealityVisits={1:n};
      assert.throws(()=>S.validateWorkshopChallenge(rule),/bounded/);
    }
  });
  test('free mode completes with at least one star',()=>{
    const c=create();c.start();finish(c);
    assert.equal(c.stage,'completed');assert.ok(c.summary().stars>=1);
    assert.equal(c.result().status,'completed');
  });
  test('free mode completion does not touch custom room geometry',()=>{
    const original=room(),copy=clean(original),c=create('free',original);
    c.start();finish(c);assert.deepEqual(original,copy);
  });
  test('start and pause suspend step advancement',()=>{
    const c=create();c.start();c.pause();
    c.step({right:true});assert.equal(c.summary().frames,0);
    c.resume();c.step({right:true});assert.equal(c.summary().frames,1);
  });
  test('challenge status is ready until start',()=>{
    const c=create();assert.equal(c.stage,'ready');
    c.step({right:true});assert.equal(c.summary().frames,0);
  });
  test('challenge forbids unsupported reality selection before mutation',()=>{
    const c=create('no-chrono');c.start();c.step({reality:2});
    assert.equal(c.stage,'failed');assert.equal(c.summary().room.reality,0);
    assert.equal(c.result().violations[0].code,'reality');
  });
  test('challenge forbids shift that would enter excluded Chrono',()=>{
    const c=create('no-chrono');c.start();c.step({shift:true});
    c.step({shift:false});c.step({shift:true});
    assert.equal(c.stage,'failed');assert.equal(c.summary().room.reality,1);
  });
  test('challenge admits normal and inverse selection for no-chrono',()=>{
    const c=create('no-chrono');c.start();c.step({reality:1});c.step({reality:0});
    assert.equal(c.stage,'running');assert.equal(c.summary().realityVisits[1],1);
  });
  test('minimum reality visits are checked at completion',()=>{
    const c=create('gravity-only');c.start();finish(c);
    assert.equal(c.stage,'failed');
    assert.equal(c.result().violations[0].code,'minimum-visits');
  });
  test('minimum reality visits allow completion after entering required phase',()=>{
    const c=create('gravity-only');c.start();c.step({reality:1});finish(c);
    assert.equal(c.stage,'completed');assert.equal(c.summary().realityVisits[1],1);
  });
  test('shift limit is applied after actual engine shift',()=>{
    const rule=S.workshopRule('free');rule.maxShifts=0;
    const c=create(rule);c.start();c.step({reality:1});
    assert.equal(c.stage,'failed');assert.equal(c.result().violations[0].code,'shifts');
  });
  test('jump limit counts only accepted jump events',()=>{
    const rule=S.workshopRule('free');rule.maxJumps=0;
    const c=create(rule);c.start();c.step({jump:true});
    assert.equal(c.stage,'failed');assert.equal(c.result().violations[0].code,'jumps');
  });
  test('held jump does not count as a new press every frame',()=>{
    const rule=S.workshopRule('free');rule.maxJumps=1;
    const c=create(rule);c.start();c.step({jump:true});c.step({jump:true});c.step({jump:true});
    assert.equal(c.summary().jumps,1);
  });
  test('jump can count again after release',()=>{
    const c=create();c.start();c.step({jump:true});c.step({jump:false});c.step({jump:true});
    assert.equal(c.summary().jumps,2);
  });
  test('echo requirement is invalid on rooms without pressure plates',()=>{
    assert.throws(()=>create('echo-discipline'),/echo plate/);
  });
  test('echo requirement fails when no anchor occurred before exit',()=>{
    const r=room();r.plates=[{x:250,y:466,w:60,h:34,id:'echo-a',reality:0}];
    const c=create('echo-discipline',r);c.start();finish(c);
    assert.equal(c.stage,'failed');assert.equal(c.result().violations[0].code,'echo');
  });
  test('echo requirement succeeds after valid anchor',()=>{
    const r=room();r.plates=[{x:250,y:466,w:60,h:34,id:'echo-a',reality:0}];
    const c=create('echo-discipline',r);c.start();c.step({echo:true});finish(c);
    assert.equal(c.stage,'completed');assert.equal(c.summary().echoAnchors,1);
  });
  test('manual restarts are forbidden in precision mode',()=>{
    const c=create('precision');c.start();c.restart();
    assert.equal(c.stage,'failed');assert.equal(c.result().violations[0].code,'restart');
  });
  test('manual restarts are tracked in allowed mode',()=>{
    const c=create();c.start();c.restart();
    assert.equal(c.summary().restarts,1);
    assert.equal(c.summary().realityVisits[0],2);
  });
  test('time limit is enforced after elapsed fixed-step time',()=>{
    const rule=S.workshopRule('free');rule.maxSeconds=0.05;
    const c=create(rule);c.start();for(let i=0;i<20;i++)c.step({});
    assert.equal(c.stage,'failed');assert.equal(c.result().violations[0].code,'time');
  });
  test('no violation means result is null until completed or failed',()=>{
    const c=create();c.start();c.step({right:true});
    assert.equal(c.result(),null);
  });
  test('disposed challenge clears game without claiming completion',()=>{
    const c=create();c.start();c.dispose();c.dispose();
    assert.equal(c.stage,'disposed');assert.equal(c.sandbox.stage,'disposed');
    assert.throws(()=>c.start(),/finished/);
  });
  test('result includes reality visits and defensive copies',()=>{
    const c=create();c.start();finish(c);
    const o=c.result();o.realityVisits[0]=900;
    assert.notEqual(c.result().realityVisits[0],900);
  });
  test('failure does not continue accumulating simulation frames',()=>{
    const rule=S.workshopRule('free');rule.maxJumps=0;
    const c=create(rule);c.start();c.step({jump:true});
    const before=c.summary().frames;c.step({jump:true,right:true});
    assert.equal(c.summary().frames,before);
  });
  test('precision rules remain usable for rooms with no hazards',()=>{
    const c=create('precision');c.start();finish(c);assert.equal(c.stage,'completed');
  });
  test('star ranks are bounded and require actual completion',()=>{
    const c=create('speedrun');c.start();assert.equal(c.summary().stars,0);
    finish(c);assert.ok([1,2,3].includes(c.summary().stars));
  });
}finally{fs.rmSync(directory,{recursive:true,force:true});}
