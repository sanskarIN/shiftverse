'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-route-finder-'));
try{
  const out=path.join(temp,'route.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts',
    'src/workshop-sandbox.ts','src/workshop-scenarios.ts','src/workshop-route-finder.ts',
    '--strict','--target','ES2020','--module','none','--lib','ES2020,DOM','--outFile',out],{cwd:root});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(out,'utf8'),context);
  const S=context.SV,cp=x=>JSON.parse(JSON.stringify(x));
  const room=()=>{const r=cp(S.newWorkshopProject().rooms[0].room);
    r.shards=[];r.relays=[];r.gates=[];r.plates=[];r.exit={x:290,y:438,w:50,h:62};return r;};
  const engine=(index)=>({level:index,status:'playing',room:{},p:{x:64,y:466,w:26,h:34},
    reality:0,vx:0,vy:0,clock:0,elapsed:0,roomElapsed:0,roomDeaths:0,roomShifts:0,deaths:0,
    shifts:0,grounded:false,cooldown:0,collected:new Set(),relays:new Set(),echo:null,results:[],event:'',
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.collected.clear();this.relays.clear();this.status='playing';},
    restart(){this.deaths++;this.roomDeaths++;this.reset();},
    step(input,dt){
      this.event='';this.elapsed+=dt;this.roomElapsed+=dt;
      if(input.reality!==undefined&&input.reality!==this.reality){this.reality=input.reality;this.roomShifts++;this.event='shift';}
      if(input.shift)this.reality=(this.reality+1)%3;
      this.p.x=Math.max(0,Math.min(934,this.p.x+(input.right?2:input.left?-2:0)));
      for(const [i,shard] of this.room.shards.entries()){
        if(shard.reality===this.reality&&Math.abs(shard.x-this.p.x)<16)this.collected.add(i);
      }
      if(this.collected.size===this.room.shards.length&&this.p.x+26>this.room.exit.x){this.status='won';this.event='win';}
    },gateOpen(){return true;}
  });
  const options=()=>({createGame:engine,campaignSize:10,maxFrames:720});
  const move=frames=>({kind:'move',direction:'right',frames});
  const finder=(r=room(),extra={})=>new S.WorkshopRouteFinder(r,{...options(),seed:42,maxCandidates:20,...extra});
  const evaluate=(r=room(),macros=[move(120)])=>cp(S.evaluateWorkshopRoute(r,macros,options()));
  test('macro validator accepts a bounded move action',()=>{
    const p=S.validateWorkshopRouteMacros([move(30)]);assert.equal(p[0].frames,30);
  });
  test('macro validator rejects empty plans',()=>assert.throws(()=>S.validateWorkshopRouteMacros([]),/bounded actions/));
  test('macro validator rejects too many actions',()=>{
    assert.throws(()=>S.validateWorkshopRouteMacros(Array(30).fill(move(1)),12),/bounded actions/);
  });
  test('invalid action types fail before engine simulation',()=>{
    assert.throws(()=>S.validateWorkshopRouteMacros([{kind:'teleport'}]),/Unknown route/);
  });
  test('invalid directions fail',()=>{
    assert.throws(()=>S.validateWorkshopRouteMacros([{kind:'move',direction:'diagonal',frames:10}]),/direction/);
  });
  test('infinite or negative frame counts fail',()=>{
    for(const frames of [-1,0,NaN,Infinity,601])
      assert.throws(()=>S.validateWorkshopRouteMacros([move(frames)]),/budget/);
  });
  test('invalid phase selects fail',()=>{
    assert.throws(()=>S.validateWorkshopRouteMacros([{kind:'shift',reality:7}]),/reality/);
  });
  test('route input macro expansion is deterministic',()=>{
    const p=[move(5),{kind:'shift',reality:1}];
    assert.deepEqual(cp(S.workshopRouteMacroInputs(p)),cp(S.workshopRouteMacroInputs(p)));
  });
  test('movement generates exactly the requested held frames',()=>{
    const frames=S.workshopRouteMacroInputs([move(60)]);
    assert.equal(frames.length,60);assert.ok(frames.every(f=>f.right===true));
  });
  test('left movement maps to left input frames',()=>{
    const frames=S.workshopRouteMacroInputs([{kind:'move',direction:'left',frames:3}]);
    assert.equal(frames.length,3);assert.ok(frames.every(f=>f.left===true));
  });
  test('jump edge starts on first frame and releases on subsequent frames',()=>{
    const frames=S.workshopRouteMacroInputs([{kind:'jump',direction:'right',frames:4}]);
    assert.equal(frames[0].jump,true);assert.equal(frames[1].jump,undefined);
    assert.deepEqual(cp(frames[4]),{});
  });
  test('explicit reality selection uses a single edge frame plus release',()=>{
    const frames=S.workshopRouteMacroInputs([{kind:'shift',reality:2}]);
    assert.equal(frames.length,2);assert.equal(frames[0].reality,2);assert.deepEqual(cp(frames[1]),{});
  });
  test('shift cycle uses the shift input',()=>{
    const frames=S.workshopRouteMacroInputs([{kind:'shift'}]);assert.equal(frames[0].shift,true);
  });
  test('echo includes a neutral release frame',()=>{
    const frames=S.workshopRouteMacroInputs([{kind:'echo'}]);assert.equal(frames[0].echo,true);
    assert.deepEqual(cp(frames[1]),{});
  });
  test('wait produces neutral frames',()=>{
    const frames=S.workshopRouteMacroInputs([{kind:'wait',frames:4}]);assert.equal(frames.length,4);
    assert.ok(frames.every(f=>Object.keys(f).length===0));
  });
  test('input expansion guards against oversized plans',()=>{
    assert.throws(()=>S.workshopRouteMacroInputs([move(600),move(600)],200),/exceeds simulation/);
  });
  test('short right move does not invent a room win',()=>{
    const result=evaluate(room(),[move(3)]);assert.equal(result.status,'partial');
  });
  test('sufficient movement witnesses a real room win',()=>{
    const result=evaluate();assert.equal(result.status,'won');assert.ok(result.frames>100);
  });
  test('winning route checksum is stable for same room and plan',()=>{
    assert.equal(evaluate().checksum,evaluate().checksum);
  });
  test('changing movement direction changes the route checksum',()=>{
    const a=evaluate(room(),[move(120)]),b=evaluate(room(),[{kind:'move',direction:'left',frames:120}]);
    assert.notEqual(a.checksum,b.checksum);
  });
  test('route evaluation does not alter room geometry',()=>{
    const r=room(),before=JSON.stringify(r);evaluate(r);assert.equal(JSON.stringify(r),before);
  });
  test('route witness includes only engine-observed events',()=>{
    const result=evaluate();assert.ok(result.events.some(e=>e.event==='win'));
    assert.ok(result.events.every(e=>e.frame>0));
  });
  test('route verification replays matching witnessed outcomes',()=>{
    const r=room(),w=S.evaluateWorkshopRoute(r,[move(120)],options());
    const result=S.verifyWorkshopRoute(r,w,options());assert.equal(result.matched,true);assert.equal(result.won,true);
  });
  test('route verification rejects tampered checksums',()=>{
    const r=room(),w=S.evaluateWorkshopRoute(r,[move(120)],options());w.checksum='00000000';
    assert.equal(S.verifyWorkshopRoute(r,w,options()).matched,false);
  });
  test('route verification rejects different authored room geometry',()=>{
    const r=room(),w=S.evaluateWorkshopRoute(r,[move(120)],options());r.exit.x=800;
    assert.equal(S.verifyWorkshopRoute(r,w,options()).matched,false);
  });
  test('finder rejects invalid geometry',()=>{
    const r=room();r.spawn.x=9999;assert.throws(()=>finder(r),/valid authored room/);
  });
  test('finder rejects invalid seed and budgets',()=>{
    for(const seed of [NaN,-1,2**32])assert.throws(()=>finder(room(),{seed}),/budgets/);
    assert.throws(()=>finder(room(),{maxCandidates:0}),/budgets/);
  });
  test('finder validates explicit starter plans against frame cap',()=>{
    assert.throws(()=>finder(room(),{starterPlans:[[move(600),move(600)]],maxFrames:720}),/budget/);
  });
  test('finder begins ready and must be started explicitly',()=>{
    const f=finder();assert.equal(f.state,'ready');assert.throws(()=>f.advance(),/Start/);
  });
  test('start cannot run twice on same finder instance',()=>{
    const f=finder();f.start();assert.throws(()=>f.start(),/already started/);
  });
  test('simple starter plan finds winning route immediately',()=>{
    const f=finder();f.start();const r=f.advance(1);assert.equal(r.state,'solved');assert.ok(r.witness);
  });
  test('found route can be verified independently',()=>{
    const r=room(),f=finder(r);f.start();const state=f.advance(1);
    assert.equal(S.verifyWorkshopRoute(r,state.witness,options()).won,true);
  });
  test('unsolved short route stays honestly partial',()=>{
    const r=room(),f=finder(r,{starterPlans:[[move(3)]],maxCandidates:1});f.start();
    const state=f.advance(1);assert.equal(state.state,'exhausted');assert.equal(state.witness,null);
  });
  test('exhausted search does not claim the room is impossible',()=>{
    const f=finder(room(),{starterPlans:[[move(3)]],maxCandidates:1});f.start();
    assert.match(f.advance(1).warning,/CANNOT prove/);
  });
  test('stop prevents further evaluations',()=>{
    const f=finder(room(),{starterPlans:[[move(3)]],maxCandidates:20});f.start();f.stop();
    assert.equal(f.advance(4).attempted,0);
  });
  test('batch size is bounded',()=>{
    const f=finder();f.start();assert.throws(()=>f.advance(101),/batch/);
  });
  test('route search is deterministic for same seed and same engine',()=>{
    const config={starterPlans:[[move(3)]],seed:512,maxCandidates:15};
    const a=finder(room(),config),b=finder(room(),config);a.start();b.start();
    a.advance(10);b.advance(10);assert.deepEqual(cp(a.report()),cp(b.report()));
  });
  test('route candidate search keeps input within configured simulation cap',()=>{
    const f=finder(room(),{starterPlans:[[move(3)]],maxCandidates:40,maxFrames:120,maxMacros:12});
    f.start();while(f.state==='running')f.advance(5);
    assert.ok(['exhausted','solved'].includes(f.state));
  });
  test('the reported best route is a copied, immutable snapshot',()=>{
    const f=finder();f.start();const report=f.advance(1);report.best.macros[0].kind='erase';
    assert.equal(f.report().best.macros[0].kind,'move');
  });
  test('converted winner becomes a bounded replayable script',()=>{
    const witness=evaluate(),script=S.workshopRouteToScript(witness);
    assert.equal(script.format,'shiftverse-workshop-script');assert.ok(script.actions.some(a=>a.kind==='assert'));
  });
  test('route script assertion requires actual completed stage',()=>{
    const script=S.workshopRouteToScript(evaluate());
    assert.equal(script.actions.at(-1).predicate.kind,'completed');
  });
  test('script conversion preserves room and witness provenance',()=>{
    const witness=evaluate(),script=S.workshopRouteToScript(witness);
    assert.equal(script.roomName,witness.room);assert.match(script.name,new RegExp(witness.checksum));
  });
  test('route summary mentions witnessed completion only when solved',()=>{
    const f=finder();f.start();const summary=S.workshopRouteText(f.advance(1));
    assert.match(summary,/Witnessed room completion/);
  });
  test('unsolved summary does not claim a successful route',()=>{
    const f=finder(room(),{starterPlans:[[move(3)]],maxCandidates:1});f.start();
    assert.doesNotMatch(S.workshopRouteText(f.advance(1)),/Witnessed room completion/);
  });
  test('official game rooms are untouched during search',()=>{
    const official=JSON.stringify(S.rooms),f=finder();f.start();f.advance(1);
    assert.equal(JSON.stringify(S.rooms),official);
  });
}finally{fs.rmSync(temp,{recursive:true,force:true});}
