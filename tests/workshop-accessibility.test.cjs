'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-a11y-'));
const output=path.join(dir,'accessibility.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-sandbox.ts',
    'src/workshop-accessibility.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(output,'utf8'),context);
  const S=context.SV,copy=x=>JSON.parse(JSON.stringify(x));
  const room=()=>copy(S.newWorkshopProject(100).rooms[0].room);
  const special=()=>{
    const r=room();
    r.relays=[{x:250,y:480,reality:2,id:'relay-a'}];
    r.plates=[{x:235,y:466,w:60,h:34,reality:0,id:'echo-a'}];
    r.gates=[{x:490,y:40,w:28,h:460,relay:'relay-a'},
      {x:690,y:40,w:28,h:460,relay:'echo-a'}];
    r.machines=[{x:420,y:90,w:26,h:110,distance:200,period:3,phase:0,axis:'y',kind:'laser'}];
    r.solids.push({x:500,y:300,w:35,h:200,mask:2});
    r.hazards.push({x:775,y:490,w:20,h:10});
    return r;
  };
  const semantic=(r=room(),phase=0,opts={})=>copy(S.workshopSemanticScene(r,phase,opts));
  test('default scene includes spawn, exit and collectible objects',()=>{
    const s=semantic();assert.ok(s.objects.some(o=>o.kind==='spawn'));
    assert.ok(s.objects.some(o=>o.kind==='exit'));
    assert.equal(s.objects.filter(o=>o.kind==='fragment').length,2);
  });
  test('each scene reports the correct reality and nonempty description',()=>{
    for(let phase=0;phase<3;phase++){
      const s=semantic(room(),phase);
      assert.equal(s.reality,phase);assert.ok(s.description.includes(['Prime','Inverse','Chrono'][phase]));
    }
  });
  test('invalid reality is rejected',()=>{
    assert.throws(()=>S.workshopSemanticScene(room(),4),/valid reality/);
  });
  test('inactive objects remain listed when requested',()=>{
    const s=semantic(room(),0,{includeInactive:true});
    assert.ok(s.objects.some(x=>x.kind==='fragment'&&x.visible===false));
  });
  test('inactive objects may be excluded from a focused scene',()=>{
    const s=semantic(room(),0,{includeInactive:false});
    assert.ok(s.objects.every(x=>x.visible===true));
  });
  test('readability inventory has deterministic order and stable IDs',()=>{
    const a=semantic(special(),2),b=semantic(special(),2);
    assert.deepEqual(a,b);assert.equal(new Set(a.readingOrder).size,a.readingOrder.length);
  });
  test('spawn is placed at the correct coordinates',()=>{
    const r=room(),s=semantic(r);
    const spawn=s.objects.find(x=>x.id==='spawn');
    assert.equal(spawn.bounds.x,r.spawn.x);assert.equal(spawn.bounds.y,r.spawn.y);
  });
  test('descriptions distinguish ceiling, floor and left/right regions',()=>{
    assert.match(S.workshopSpatialLanguage({x:0,y:0,w:20,h:20}),/left ceiling/);
    assert.match(S.workshopSpatialLanguage({x:900,y:460,w:20,h:20}),/right floor/);
    assert.match(S.workshopSpatialLanguage({x:480,y:250,w:20,h:20}),/center mid-height/);
  });
  test('relative object descriptions mention direction and approximate distance',()=>{
    const s=S.workshopSpatialLanguage({x:200,y:100,w:20,h:20},{x:100,y:200,w:20,h:20});
    assert.match(s,/to the right/);assert.match(s,/above/);
    assert.match(s,/approximately/);
  });
  test('invalid rectangles cannot receive misleading spatial descriptions',()=>{
    assert.throws(()=>S.workshopSpatialLanguage({x:0,y:NaN,w:20,h:20}),/finite/);
    assert.throws(()=>S.workshopSpatialLanguage({x:0,y:0,w:-1,h:20}),/finite/);
  });
  test('mask-specific wall status changes between realities',()=>{
    const r=special();
    assert.equal(semantic(r,0).objects.find(x=>x.id==='solid-2').visible,false);
    assert.equal(semantic(r,1).objects.find(x=>x.id==='solid-2').visible,true);
  });
  test('fragment accessibility states depend on collected set',()=>{
    const r=room(),game={collected:new Set([0]),relays:new Set(),p:{x:80,y:466,w:26,h:34},
      reality:0,clock:0,complete:false,echo:null,gateOpen:()=>false};
    const s=semantic(r,0,{game});
    assert.ok(!s.objects.some(x=>x.id==='fragment-0'));
  });
  test('relay state descriptions distinguish synchronized and available',()=>{
    const r=special(),base={collected:new Set(),relays:new Set(),p:{x:80,y:466,w:26,h:34},
      reality:2,clock:0,complete:false,echo:null,gateOpen:()=>false};
    const off=semantic(r,2,{game:base});
    assert.match(off.objects.find(x=>x.id==='relay-0').detail,/Enter Chrono/);
    const on=semantic(r,2,{game:{...base,relays:new Set(['relay-a'])}});
    assert.match(on.objects.find(x=>x.id==='relay-0').detail,/Already activated/);
  });
  test('gate inventory describes whether the gate is open or closed',()=>{
    const r=special(),base={collected:new Set(),relays:new Set(),p:{x:80,y:466,w:26,h:34},
      reality:0,clock:0,complete:false,echo:null,gateOpen:()=>true};
    assert.ok(semantic(r,0,{game:base}).objects.some(x=>x.kind==='gate'&&x.name==='Open security gate'));
  });
  test('a matching anchored echo marks its pressure plate held',()=>{
    const r=special(),game={collected:new Set(),relays:new Set(),
      p:{x:80,y:466,w:26,h:34},reality:1,clock:0,complete:false,
      echo:{body:{x:245,y:466,w:26,h:34},reality:0},gateOpen:()=>true};
    const s=semantic(r,0,{game});
    assert.equal(s.objects.find(x=>x.id==='plate-0').active,true);
  });
  test('moving machines include travel axis and Chrono freeze information',()=>{
    const s=semantic(special(),2);
    const machine=s.objects.find(x=>x.kind==='machine');
    assert.match(machine.detail,/vertical/);assert.match(machine.detail,/Frozen by Chrono/);
  });
  test('scene descriptions never depend on color names alone',()=>{
    const text=S.workshopSemanticText(semantic(special(),0));
    assert.match(text,/fragment/i);assert.match(text,/security gate/i);
  });
  test('scene printable text is designed as an informational inventory',()=>{
    const s=S.workshopSemanticText(semantic());
    assert.match(s,/full nonvisual puzzle controls/);
  });
  test('scene printable text may hide inactive objects',()=>{
    const s=S.workshopSemanticText(semantic(),{visibleOnly:true});
    assert.doesNotMatch(s,/Not in current phase/);
  });
  test('accessibility review has essential manual keyboard and contrast checks',()=>{
    const report=S.workshopAccessibilityReview(room());
    assert.ok(report.manualChecks.some(x=>x.includes('keyboard')));
    assert.ok(report.manualChecks.some(x=>x.includes('high contrast')));
  });
  test('a very short hint is identified for editorial review',()=>{
    const r=room();r.hint='Go';
    assert.ok(S.workshopAccessibilityReview(r).findings.some(x=>x.id==='short-hint'));
  });
  test('multi-phase room without phase clue is flagged',()=>{
    const r=room();r.hint='Collect all important things and reach the exit door quickly.';
    assert.ok(S.workshopAccessibilityReview(r).findings.some(x=>x.id==='missing-phase-cue'));
  });
  test('moving laser without timing information is flagged',()=>{
    const r=special();r.hint='Find all fragments and open the gate carefully.';
    assert.ok(S.workshopAccessibilityReview(r).findings.some(x=>x.id==='missing-machine-cue'));
  });
  test('echo room without anchoring instructions is flagged',()=>{
    const r=special();r.hint='Collect the pieces and then escape through the portal.';
    assert.ok(S.workshopAccessibilityReview(r).findings.some(x=>x.id==='missing-echo-cue'));
  });
  test('relay puzzle without a gate clue is flagged',()=>{
    const r=special();r.hint='Find the next direction in the Inverse reality and continue to the exit.';
    assert.ok(S.workshopAccessibilityReview(r).findings.some(x=>x.id==='missing-relay-cue'));
  });
  test('small pressure plate receives targeted visual readability warning',()=>{
    const r=special();r.plates[0].w=20;
    assert.ok(S.workshopAccessibilityReview(r).findings.some(x=>x.id==='small-plate-0'));
  });
  test('text navigation is optional and does not modify source room',()=>{
    const r=special(),before=copy(r);
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(r,0));
    nav.next();nav.previous();nav.direction('right');
    assert.deepEqual(r,before);
  });
  test('navigator starts with no chosen object',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    assert.equal(nav.current,null);assert.equal(nav.snapshot().index,-1);
  });
  test('navigator next chooses a readable object in inventory order',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    const first=nav.next();assert.equal(first.index,0);
    assert.ok(first.current);assert.match(first.label,/Object 1 of/);
  });
  test('navigator previous wraps backward from no selection',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    const current=nav.previous();assert.equal(current.index,current.total-1);
  });
  test('navigator next wraps around after the final object',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    const count=nav.snapshot().total;
    for(let i=0;i<count+1;i++)nav.next();
    assert.equal(nav.snapshot().index,0);
  });
  test('navigator focus rejects objects absent from current scene',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    assert.throws(()=>nav.focus('does-not-exist'),/not available/);
  });
  test('navigation can be filtered to fragments only',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    nav.filter({kinds:['fragment']});
    assert.ok(nav.options.every(x=>x.kind==='fragment'));
  });
  test('navigator can restrict selection to visible objects',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    nav.filter({visibleOnly:true});assert.ok(nav.options.every(x=>x.visible));
  });
  test('direction navigation moves to a right-side object',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    nav.focus('spawn');const before=nav.current.center.x;
    const after=nav.direction('right');assert.ok(after.current.center.x>before);
  });
  test('changing scene resets an invalid previous focus',()=>{
    const r=room(),nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(r,0));
    nav.focus('fragment-1');r.shards.pop();
    nav.setScene(S.workshopSemanticScene(r,0));assert.equal(nav.current,null);
  });
  test('returned selected object cannot mutate navigator state',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    const item=nav.next().current;item.bounds.x=900;
    assert.notEqual(nav.current.bounds.x,900);
  });
  test('scene overview always discloses nonvisual limitations',()=>{
    const nav=new S.WorkshopTextNavigator(S.workshopSemanticScene(room(),0));
    assert.match(nav.snapshot().overview,/not yet available/);
  });
}finally{fs.rmSync(dir,{recursive:true,force:true});}
