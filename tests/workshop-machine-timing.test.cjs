'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const cwd=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-machine-'));
try{
  const output=path.join(tmp,'main.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-machine-timing.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output],{cwd});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(output,'utf8'),sandbox);
  const S=sandbox.SV,cp=x=>JSON.parse(JSON.stringify(x));
  const room=()=>cp(S.newWorkshopProject().rooms[0].room);
  const laser=()=>({x:480,y:100,w:24,h:100,distance:200,period:4,phase:0,axis:'y',kind:'laser'});
  const platform=()=>({...laser(),kind:'platform'});
  const corridor={x:480,y:280,w:30,h:36};
  const timed=(r=room(),region=corridor,options={})=>cp(S.inspectWorkshopTiming(r,region,options));
  test('stationary initial position equals the machine origin',()=>{
    const at=S.workshopMachineAt(laser(),0);assert.equal(at.y,100);assert.equal(at.x,480);
  });
  test('sinusoidal progression reaches maximum at half period',()=>{
    const a=S.workshopMachineAt(laser(),2);assert.ok(Math.abs(a.y-300)<1e-9);
  });
  test('motion returns to origin after a full period',()=>{
    const a=S.workshopMachineAt(laser(),4);assert.ok(Math.abs(a.y-100)<1e-8);
  });
  test('speed is zero at turning points',()=>{
    for(const time of [0,2,4])assert.ok(Math.abs(S.workshopMachineAt(laser(),time).vy)<1e-9);
  });
  test('vertical velocity has opposite signs on forward and return travel',()=>{
    assert.ok(S.workshopMachineAt(laser(),1).vy>0);
    assert.ok(S.workshopMachineAt(laser(),3).vy<0);
  });
  test('horizontal velocity is zero for vertical motion',()=>{
    assert.equal(S.workshopMachineAt(laser(),1).vx,0);
  });
  test('horizontal machine moves on x while retaining y',()=>{
    const l={...laser(),axis:'x'};const at=S.workshopMachineAt(l,2);
    assert.equal(at.x,680);assert.equal(at.y,100);assert.equal(at.vy,0);
  });
  test('fractional phase offsets move initial machine position',()=>{
    const l={...laser(),phase:.5};assert.ok(S.workshopMachineAt(l,0).y>299);
  });
  test('envelope covers entire vertical machine trajectory',()=>{
    assert.equal(S.workshopMachineEnvelope(laser()).h,300);
    assert.equal(S.workshopMachineEnvelope(laser()).w,24);
  });
  test('envelope covers entire horizontal trajectory',()=>{
    const e=S.workshopMachineEnvelope({...laser(),axis:'x'});assert.equal(e.w,224);assert.equal(e.h,100);
  });
  test('invalid machine geometry is rejected',()=>{
    for(const bad of [NaN,Infinity,-1,10000]){
      const l=laser();l.distance=bad;assert.throws(()=>S.workshopMachineAt(l,0),/Machine/);
    }
  });
  test('invalid periods are rejected',()=>{
    for(const period of [0,.01,Infinity,NaN,121])assert.throws(()=>S.workshopMachineAt({...laser(),period},0),/Machine/);
  });
  test('invalid motion axis is rejected',()=>assert.throws(()=>S.workshopMachineAt({...laser(),axis:'z'},0),/Machine/));
  test('invalid machine kind is rejected',()=>assert.throws(()=>S.workshopMachineAt({...laser(),kind:'door'},0),/Machine/));
  test('invalid query times are rejected',()=>{
    for(const time of [-1,NaN,Infinity,86401])assert.throws(()=>S.workshopMachineAt(laser(),time),/Machine/);
  });
  test('matching laser blocks corridor during part of cycle',()=>{
    const r=room();r.machines=[laser()];const result=timed(r);
    assert.ok(result.blockedFraction>0&&result.blockedFraction<1);
  });
  test('a corridor outside the sweep is always clear',()=>{
    const r=room();r.machines=[laser()];const result=timed(r,{x:70,y:300,w:20,h:20});
    assert.equal(result.blockedFraction,0);assert.equal(result.longestClear,result.horizon);
  });
  test('stationary laser permanently blocking corridor yields no clear time',()=>{
    const r=room();r.machines=[{...laser(),distance:0,y:280}];
    const result=timed(r);assert.equal(result.blockedFraction,1);assert.equal(result.longestClear,0);
  });
  test('no laser means corridor is clear when platform analysis omitted',()=>{
    const r=room();r.machines=[platform()];const result=timed(r);
    assert.equal(result.blockedFraction,0);assert.equal(result.machines.length,0);
  });
  test('platforms can be included in optional overlap analysis',()=>{
    const r=room();r.machines=[platform()];const result=timed(r,corridor,{includePlatforms:true});
    assert.equal(result.machines.length,1);assert.ok(result.blockedFraction>0);
  });
  test('sample windows partition entire time horizon',()=>{
    const r=room();r.machines=[laser()];const result=timed(r);
    assert.ok(Math.abs(result.windows.reduce((n,w)=>n+w.duration,0)-result.horizon)<1e-9);
  });
  test('block and clear windows alternate without duplicate contiguous status',()=>{
    const r=room();r.machines=[laser()];const result=timed(r);
    for(let i=1;i<result.windows.length;i++)assert.notEqual(result.windows[i].status,result.windows[i-1].status);
  });
  test('unsafe intervals reference the actual machine index',()=>{
    const r=room();r.machines=[platform(),laser()];const result=timed(r);
    assert.ok(result.windows.filter(w=>w.status==='blocked').every(w=>w.machineIndices.includes(1)));
  });
  test('inspection includes independent machine details',()=>{
    const m=S.inspectWorkshopMachine(laser(),2,corridor,{horizon:4,timestep:.1});
    assert.equal(m.index,2);assert.equal(m.kind,'laser');assert.equal(m.period,4);
    assert.ok(m.peakSpeed>0);assert.ok(m.samples.length>30);
  });
  test('machine timing repeats identically after one full period',()=>{
    const l=laser();assert.ok(Math.abs(S.workshopMachineAt(l,1.25).y-S.workshopMachineAt(l,5.25).y)<1e-8);
  });
  test('frozen Chrono warning is explicit',()=>{
    const result=timed(room(),corridor,{phase:2});assert.ok(result.warnings.some(w=>/Chrono/.test(w)));
  });
  test('coarse analysis warns about missed hazards',()=>{
    const result=timed(room(),corridor,{timestep:.5});assert.ok(result.warnings.some(w=>/Coarse/.test(w)));
  });
  test('overlap with static hazard produces warning',()=>{
    const r=room();r.hazards=[{x:480,y:280,w:30,h:36}];
    assert.ok(timed(r).warnings.some(w=>/static hazard/.test(w)));
  });
  test('active reality solids produce corridor warning',()=>{
    const r=room();r.solids.push({x:480,y:280,w:30,h:36,mask:1});
    assert.ok(timed(r).warnings.some(w=>/active solid/.test(w)));
    assert.ok(!timed(r,corridor,{phase:2}).warnings.some(w=>/active solid/.test(w)));
  });
  test('analysis rejects invalid or out-of-field target rectangle',()=>{
    const r=room();assert.throws(()=>timed(r,{x:-1,y:2,w:20,h:20}),/corridor/);
    assert.throws(()=>timed(r,{x:950,y:2,w:20,h:20}),/corridor/);
  });
  test('analysis rejects malformed machine list',()=>{
    const r=room();r.machines=[{...laser(),distance:-1}];assert.throws(()=>timed(r),/machine list/);
  });
  test('timing budget prevents unbounded sampling',()=>{
    assert.throws(()=>timed(room(),corridor,{horizon:120,timestep:.0001}),/budget/);
    assert.throws(()=>timed(room(),corridor,{maxSamples:20001}),/settings/);
  });
  test('timing resolution and horizon reject NaN and Infinity',()=>{
    for(const x of [NaN,Infinity,0,-1]){
      assert.throws(()=>timed(room(),corridor,{horizon:x}),/settings/);
      assert.throws(()=>timed(room(),corridor,{timestep:x}),/settings/);
    }
  });
  test('timing strip shows safe cells for empty room',()=>{
    const i=timed();assert.equal(S.workshopTimingStrip(i,30),'·'.repeat(30));
  });
  test('timing strip shows fully blocked symbols for stationary laser',()=>{
    const r=room();r.machines=[{...laser(),distance:0,y:280}];
    const i=timed(r);assert.equal(S.workshopTimingStrip(i,16),'█'.repeat(16));
  });
  test('timing strip width is constrained',()=>{
    const i=timed();for(const w of [0,2,241,NaN])assert.throws(()=>S.workshopTimingStrip(i,w),/Strip width/);
  });
  test('timing description disclaims actual traversability',()=>{
    const r=room();r.machines=[laser()];const text=S.workshopTimingText(timed(r));
    assert.match(text,/not a collision-free trajectory/);assert.match(text,/machine 1/i);
  });
  test('timing comparisons detect changing hazard overlap',()=>{
    const r=room();r.machines=[laser()];const a=timed(r,{x:70,y:280,w:25,h:40});
    const b=timed(r,corridor);const diff=S.workshopTimingCompare(a,b);
    assert.ok(diff.changeInBlockedFraction>0);
  });
  test('timing comparisons reject differing horizons',()=>{
    const a=timed(room()),b=timed(room(),corridor,{horizon:8});
    assert.throws(()=>S.workshopTimingCompare(a,b),/same room/);
  });
  test('timing analysis does not mutate authored machines',()=>{
    const r=room();r.machines=[laser()];const before=JSON.stringify(r);
    timed(r);assert.equal(JSON.stringify(r),before);
  });
  test('multiple scanners are independently represented',()=>{
    const r=room();r.machines=[laser(),{...laser(),x:700}];const result=timed(r);
    assert.equal(result.machines.length,2);assert.equal(result.machines[1].index,1);
  });
  test('sampling returns bounded values for all official machines',()=>{
    for(const room of S.rooms)for(const m of room.machines){
      for(const t of [0,.15,.5,m.period/2,m.period]){
        const p=S.workshopMachineAt(m,t);assert.ok(Number.isFinite(p.x+p.y+p.vx+p.vy));
      }
    }
  });
}finally{fs.rmSync(tmp,{force:true,recursive:true});}
