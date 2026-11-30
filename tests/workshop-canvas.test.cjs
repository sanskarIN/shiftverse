'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-map-'));
let output;
try{
  const target=path.join(temp,'map.js');
  const files=[fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-edit.ts',
    'src/workshop-sandbox.ts','src/workshop-canvas.ts'];
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),...files,'--target','ES2020','--module','none','--lib','ES2020,DOM','--strict',
      '--skipLibCheck','--outFile',target],{cwd:root,stdio:'pipe'});
  output=fs.readFileSync(target,'utf8');
}finally{fs.rmSync(temp,{recursive:true,force:true});}
const realm={};vm.createContext(realm);vm.runInContext(output,realm);
const SV=realm.SV;
const copy=x=>JSON.parse(JSON.stringify(x));
const scene=(phase=0,room=SV.makeWorkshopRoom(),extra={})=>SV.buildWorkshopScene(room,phase,extra);
const by=(sc,kind)=>sc.marks.filter(item=>item.kind===kind);
const approx=(a,b,epsilon=1e-9)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} vs ${b}`);

function canvasRecording(){
  const calls=[];
  const state={fillStyle:'',strokeStyle:'',lineWidth:1,font:'',globalAlpha:1,
    textAlign:'left'};
  const context=new Proxy(state,{
    get(target,key){
      if(key in target)return target[key];
      if(key==='createLinearGradient')return ()=>({addColorStop(){}});
      if(key==='measureText')return value=>({width:value.length*8});
      return (...args)=>calls.push({method:key,args});
    },
    set(target,key,value){target[key]=value;return true;}
  });
  return {ctx:context,calls};
}

test('blueprint scene is constructed for all three reality choices',()=>{
  for(const phase of [0,1,2]){
    const sc=scene(phase);
    assert.equal(sc.phase,phase);
    assert.equal(sc.roomName,'01 / CUSTOM REALITY');
    assert.equal(sc.drawBounds.w,960);
    assert.equal(sc.drawBounds.h,540);
  }
});
test('invalid phase values are rejected rather than silently clamped',()=>{
  assert.throws(()=>scene(3),/reality/);
  assert.throws(()=>scene(-1),/reality/);
  assert.throws(()=>scene(NaN),/reality/);
});
test('default room has two common solids and two reality-specific fragments',()=>{
  const prime=scene(0),inverse=scene(1),chrono=scene(2);
  assert.equal(by(prime,'solid').length,2);
  assert.equal(by(prime,'fragment').length,1);
  assert.equal(by(inverse,'fragment').length,1);
  assert.equal(by(chrono,'fragment').length,0);
});
test('inactive room objects have a distinct kind and are never claimed active',()=>{
  const prime=scene(0),inverse=scene(1);
  assert.equal(by(prime,'inactive-fragment').length,1);
  assert.equal(by(inverse,'inactive-fragment').length,1);
  assert.equal(by(prime,'inactive-solid').length,0);
});
test('showInactive=false hides inactive objects without altering the room',()=>{
  const room=SV.makeWorkshopRoom(),before=JSON.stringify(room);
  const sc=scene(0,room,{showInactive:false});
  assert.equal(by(sc,'inactive-fragment').length,0);
  assert.equal(JSON.stringify(room),before);
});
test('selection overlay matches the clicked object geometry',()=>{
  const room=SV.makeWorkshopRoom();
  const selected={roomId:'room-1',layer:'shards',index:0};
  const sc=scene(0,room,{selected});
  assert.equal(by(sc,'selected').length,1);
  assert.equal(by(sc,'selected')[0].bounds.x,room.shards[0].x-13);
});
test('selection overlay does not appear for a nonexistent index',()=>{
  const sc=scene(0,undefined,{selected:{roomId:'room-1',layer:'shards',index:45}});
  assert.equal(by(sc,'selected').length,0);
});
test('scene construction is pure across different phase views',()=>{
  const room=SV.makeWorkshopRoom(),before=JSON.stringify(room);
  for(let i=0;i<12;i++)scene(i%3,room,{time:i/3});
  assert.equal(JSON.stringify(room),before);
});
test('active masks accurately represent all combinations of prime, inverse and chrono',()=>{
  for(let mask=1;mask<=7;mask++){
    const room=SV.makeWorkshopRoom();room.solids.push({x:300,y:100,w:40,h:80,mask});
    for(let phase=0;phase<3;phase++){
      const sc=scene(phase,room);
      const expected=(mask&(1<<phase))!==0;
      const mark=sc.marks.find(x=>x.layer==='solids'&&x.index===2);
      assert.equal(mark.kind,expected?'solid':'inactive-solid');
    }
  }
});
test('hazards do not disappear in an enabled reality',()=>{
  const room=SV.makeWorkshopRoom();room.hazards.push({x:400,y:480,w:50,h:20,mask:4});
  assert.equal(by(scene(0,room),'hazard').length,0);
  assert.equal(by(scene(2,room),'hazard').length,1);
});
test('moving machinery sweep covers the full machine motion range',()=>{
  const room=SV.makeWorkshopRoom();
  room.machines.push({x:300,y:100,w:20,h:40,axis:'x',distance:90,period:2,phase:0,kind:'platform'});
  room.machines.push({x:600,y:100,w:20,h:40,axis:'y',distance:150,period:3,phase:0,kind:'laser'});
  const sc=scene(0,room,{time:0});const sweeps=by(sc,'sweep');
  assert.equal(sweeps.length,2);
  assert.equal(sweeps[0].bounds.w,110);
  assert.equal(sweeps[0].bounds.h,40);
  assert.equal(sweeps[1].bounds.h,190);
});
test('machine path is periodic and bounded in the scene',()=>{
  const room=SV.makeWorkshopRoom();
  room.machines.push({x:500,y:150,w:25,h:65,axis:'y',distance:100,period:2,phase:.25,kind:'laser'});
  const a=by(scene(0,room,{time:0}),'machine')[0].bounds;
  const b=by(scene(0,room,{time:2}),'machine')[0].bounds;
  approx(a.y,b.y,1e-8);
  const c=by(scene(0,room,{time:.5}),'machine')[0].bounds;
  assert.ok(c.y>=150&&c.y<=250);
});
test('machine scene filters invalid geometry instead of drawing NaN rectangles',()=>{
  const room=SV.makeWorkshopRoom();
  room.machines.push({x:Infinity,y:100,w:12,h:12,axis:'x',distance:50,period:1,phase:0,kind:'laser'});
  const sc=scene(0,room);
  assert.equal(by(sc,'machine').length,0);
});
test('relay and pressure-plate markers change visibility by reality',()=>{
  const room=SV.makeWorkshopRoom();
  room.relays=[{x:340,y:480,reality:2,id:'relay-a'}];
  room.plates=[{x:450,y:466,w:60,h:34,reality:1,id:'echo-a'}];
  assert.equal(by(scene(0,room),'inactive-relay').length,1);
  assert.equal(by(scene(0,room),'inactive-plate').length,1);
  assert.equal(by(scene(1,room),'plate').length,1);
  assert.equal(by(scene(2,room),'relay').length,1);
});
test('gate visual state is controlled by detached playtest state only',()=>{
  const room=SV.makeWorkshopRoom();
  room.gates=[{x:430,y:40,w:30,h:460,relay:'relay-a'}];
  const noGame=scene(0,room);
  assert.equal(by(noGame,'gate').length,1);
  const game={room,p:{x:100,y:466,w:26,h:34},reality:0,clock:0,relays:new Set(['relay-a']),
    collected:new Set(),echo:null,gateOpen:gate=>gate.relay==='relay-a'};
  const live=scene(0,room,{game});
  assert.equal(by(live,'open-gate').length,1);
});
test('collected fragments and activated relays are not drawn as outstanding targets',()=>{
  const room=SV.makeWorkshopRoom();room.relays=[{x:400,y:480,reality:0,id:'a'}];
  const game={room,p:{x:100,y:466,w:26,h:34},reality:0,clock:0,relays:new Set(['a']),
    collected:new Set([0]),echo:null,gateOpen:()=>true};
  const sc=scene(0,room,{game});
  assert.equal(by(sc,'fragment').length,0);
  assert.equal(by(sc,'relay').length,0);
  assert.ok(sc.description.includes('1 fragments remain'));
});
test('echo and player overlays are separate from editable objects',()=>{
  const room=SV.makeWorkshopRoom();
  const game={room,p:{x:100,y:466,w:26,h:34},reality:0,clock:0,relays:new Set(),
    collected:new Set(),echo:{body:{x:250,y:466,w:26,h:34},reality:0},gateOpen:()=>false};
  const sc=scene(0,room,{game});
  assert.equal(by(sc,'player').length,1);
  assert.equal(by(sc,'echo').length,1);
  assert.equal(by(sc,'player')[0].interactive,false);
  assert.equal(by(sc,'echo')[0].interactive,false);
});
test('hit testing selects a fragment at exact center coordinates',()=>{
  const sc=scene(),hit=SV.workshopHitTest(sc,220,480,'room-1');
  assert.equal(hit.ref.layer,'shards');assert.equal(hit.ref.index,0);
});
test('hit testing prefers a fragment over overlapping solid background',()=>{
  const room=SV.makeWorkshopRoom();room.solids.push({x:210,y:470,w:40,h:30});
  const hit=SV.workshopHitTest(scene(0,room),220,480,'room-1');
  assert.equal(hit.ref.layer,'shards');
});
test('hit testing returns null for invalid coordinates and radius',()=>{
  const sc=scene();
  for(const [x,y,r] of [[NaN,1,1],[1,Infinity,1],[1,1,-1],[1,1,31]]){
    assert.equal(SV.workshopHitTest(sc,x,y,'room-1',r),null);
  }
});
test('hit testing returns null when no editable marker is near the pointer',()=>{
  assert.equal(SV.workshopHitTest(scene(),480,260,'room-1'),null);
});
test('mouse-to-canvas conversion preserves logical positions',()=>{
  const map={left:20,top:40,width:480,height:270};
  const point=SV.workshopCanvasCoords(260,175,map,{width:960,height:540});
  approx(point.x,480);approx(point.y,270);
  assert.equal(point.inside,true);
});
test('mouse-to-canvas conversion excludes letterboxed margins',()=>{
  const map={left:0,top:0,width:600,height:540};
  const outside=SV.workshopCanvasCoords(300,15,map,{width:960,height:540});
  assert.equal(outside.inside,false);
  const inside=SV.workshopCanvasCoords(300,270,map,{width:960,height:540});
  assert.equal(inside.inside,true);
  approx(inside.x,480);
});
test('invalid view measurements never generate an invalid hit position',()=>{
  const result=SV.workshopCanvasCoords(20,20,{left:0,top:0,width:0,height:540},{width:960,height:540});
  assert.equal(result.inside,false);
});
test('view fitting maintains aspect ratio in portrait and landscape',()=>{
  const a=SV.workshopViewFit(800,800);
  const b=SV.workshopViewFit(300,100);
  approx(a.width/a.height,16/9);
  approx(b.width/b.height,16/9);
  assert.ok(a.width<=800&&a.height<=800);
  assert.ok(b.width<=300&&b.height<=100);
});
test('view fitting rejects zero and negative dimensions',()=>{
  assert.throws(()=>SV.workshopViewFit(0,800),/Invalid/);
  assert.throws(()=>SV.workshopViewFit(500,-4),/Invalid/);
  assert.throws(()=>SV.workshopViewFit(NaN,200),/Invalid/);
});
test('selection description identifies reality and geometry',()=>{
  const p=SV.newWorkshopProject(100);
  const text=SV.workshopSelectionDescription({roomId:'room-1',layer:'shards',index:1},p);
  assert.ok(text.includes('INVERSE'));
  assert.ok(text.includes('x 580'));
});
test('object geometry wraps points but preserves rectangle dimensions',()=>{
  const point=SV.workshopObjectGeometry({x:20,y:30,reality:0},'shards');
  assert.equal(point.w,24);assert.equal(point.h,24);
  const rect=SV.workshopObjectGeometry({x:10,y:10,w:40,h:50},'solids');
  assert.equal(rect.w,40);assert.equal(rect.h,50);
});
test('canvas alt text summarizes reality, counts and spatial independence',()=>{
  const text=SV.workshopCanvasAlt(scene());
  assert.ok(text.includes('PRIME'));
  assert.ok(text.includes('Map contains'));
  assert.ok(text.includes('textual object list'));
});
test('renderer preserves context state and emits bounded draw calls',()=>{
  const {ctx,calls}=canvasRecording();
  SV.renderWorkshopScene(ctx,scene(),{grid:16});
  assert.ok(calls.some(x=>x.method==='clearRect'));
  assert.ok(calls.some(x=>x.method==='fillRect'));
  assert.ok(calls.some(x=>x.method==='restore'));
  assert.ok(calls.length<1000);
});
test('high-contrast renderer follows the same geometry without extra marks',()=>{
  const sc=scene();
  const first=canvasRecording(),second=canvasRecording();
  SV.renderWorkshopScene(first.ctx,sc,{contrast:false});
  SV.renderWorkshopScene(second.ctx,sc,{contrast:true});
  assert.equal(first.calls.filter(x=>x.method==='clearRect').length,1);
  assert.equal(second.calls.filter(x=>x.method==='clearRect').length,1);
  assert.equal(sc.marks.length,scene().marks.length);
});
test('render grid spacing can be reduced without a costly unbounded loop',()=>{
  const {ctx,calls}=canvasRecording();
  SV.renderWorkshopScene(ctx,scene(),{grid:0});
  assert.ok(calls.length<300);
});
test('all official layer presets produce a finite drawable scene',()=>{
  const p=SV.newWorkshopProject(100),room=p.rooms[0].room;
  for(const layer of SV.workshopLayers()){
    const preset=SV.workshopObjectPreset(layer);
    if(layer==='gates')room.relays=[{x:300,y:480,reality:0,id:'relay-a'}];
    room[layer].push(preset);
    for(const phase of [0,1,2]){
      const sc=scene(phase,room);
      assert.ok(sc.marks.every(x=>Object.values(x.bounds).every(Number.isFinite)));
    }
    room[layer].pop();
  }
});
test('randomized placement produces only clipped, finite marks',()=>{
  let seed=1234;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let n=0;n<30;n++){
    const room=SV.makeWorkshopRoom();
    for(let i=0;i<20;i++){
      room.solids.push({x:rand()*1000-20,y:rand()*600-30,w:rand()*70+3,h:rand()*50+3,mask:1+Math.floor(rand()*7)});
    }
    const sc=scene(n%3,room);
    for(const mark of sc.marks){
      assert.ok(mark.bounds.x>=0&&mark.bounds.y>=0);
      assert.ok(mark.bounds.x+mark.bounds.w<=960+.0001);
      assert.ok(mark.bounds.y+mark.bounds.h<=540+.0001);
    }
  }
});
