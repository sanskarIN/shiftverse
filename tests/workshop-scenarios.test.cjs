'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sv-script-'));
const output=path.join(dir,'run.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/connectivity.ts','src/workshop-model.ts',
    'src/workshop-sandbox.ts','src/workshop-scenarios.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(output,'utf8'),context);
  const S=context.SV,clone=x=>JSON.parse(JSON.stringify(x));
  const room=()=>clone(S.newWorkshopProject(10).rooms[0].room);
  const engine=(level)=>({
    level,p:{x:0,y:0,w:26,h:34},reality:0,room:null,status:'playing',event:'',
    grounded:true,cooldown:0,clock:0,elapsed:0,roomElapsed:0,roomDeaths:0,
    roomShifts:0,shifts:0,deaths:0,vx:0,vy:0,results:[],
    relays:new Set(),collected:new Set(),echo:null,
    get complete(){return this.collected.size===this.room.shards.length;},
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.status='playing';
      this.roomElapsed=0;this.collected.clear();this.relays.clear();this.roomDeaths=0;
      this.event='restart';},
    restart(){this.deaths++;this.reset();},
    gateOpen(gate){return gate.relay==='alpha';},
    step(input,dt){
      this.event='';this.roomElapsed+=dt;this.elapsed+=dt;
      if(input.reality!==undefined&&input.reality!==this.reality){this.reality=input.reality;this.shifts++;this.roomShifts++;this.event='shift';}
      else if(input.shift){this.reality=(this.reality+1)%3;this.shifts++;this.roomShifts++;this.event='shift';}
      if(input.echo)this.event='echo-set';
      if(input.right)this.p.x+=7;
      if(input.left)this.p.x=Math.max(0,this.p.x-7);
      if(input.jump)this.p.y-=2;
      if(this.p.x>800){this.collected=new Set(this.room.shards.map((_,i)=>i));this.status='won';this.event='win';}
    }
  });
  const createScript=(actions)=>({format:'shiftverse-workshop-script',schema:1,
    name:'Test route',description:'Synthetic deterministic route',actions});
  const run=(actions,r=room())=>{
    const runner=new S.WorkshopScriptRunner(r,{createGame:engine,campaignSize:10},createScript(actions));
    runner.start();return {runner,result:runner.run(100)};
  };
  test('example script compiles without claiming completion',()=>{
    const script=S.workshopScriptExample(room().name);
    const compiled=S.compileWorkshopScript(script);
    assert.ok(compiled.potentialFrames>100);
    assert.ok(compiled.assertions>0);
    assert.ok(compiled.checkpoints>0);
  });
  test('script roundtrip retains validated actions',()=>{
    const script=S.workshopScriptExample();
    assert.deepEqual(clone(S.decodeWorkshopScript(S.encodeWorkshopScript(script))),clone(script));
  });
  test('empty or oversized scripts fail before JSON parsing',()=>{
    assert.throws(()=>S.decodeWorkshopScript(''),/empty/);
    assert.throws(()=>S.decodeWorkshopScript('x'.repeat(120000)),/larger/);
    assert.throws(()=>S.decodeWorkshopScript('{no'),/not valid JSON/);
  });
  test('script payload uses UTF-8 bytes for portable size limit',()=>{
    assert.ok(S.workshopScriptBytes('😀')===4);
    assert.ok(S.workshopScriptBytes('hello')===5);
  });
  test('unsupported format and schema are rejected',()=>{
    const script=createScript([{kind:'wait',frames:1}]);script.schema=2;
    assert.throws(()=>S.validateWorkshopScript(script),/Unsupported/);
  });
  test('script requires bounded, printable name and description',()=>{
    for(const name of ['', 'a'.repeat(110), 'bad\u0000']){
      const script=createScript([{kind:'wait',frames:1}]);script.name=name;
      assert.throws(()=>S.validateWorkshopScript(script),/needs a name/);
    }
  });
  test('script action list must not be empty or oversized',()=>{
    assert.throws(()=>S.validateWorkshopScript(createScript([])),/1–500/);
    assert.throws(()=>S.validateWorkshopScript(createScript(Array.from({length:501},()=>({kind:'echo'})))),/1–500/);
  });
  test('unknown script instructions are not ignored',()=>{
    assert.throws(()=>S.validateWorkshopScript(createScript([{kind:'spawn'}])),/Unknown/);
  });
  test('move directions are constrained',()=>{
    assert.throws(()=>S.validateWorkshopScript(createScript([{kind:'move',frames:4,direction:'up'}])),/direction/);
  });
  test('negative, zero, fractional and excessive durations are rejected',()=>{
    for(const frames of [-1,0,1.25,Infinity,120*60*20+1]){
      assert.throws(()=>S.validateWorkshopScript(createScript([{kind:'wait',frames}])),/frame/);
    }
  });
  test('hold instruction accepts recognized boolean controls',()=>{
    const script=S.validateWorkshopScript(createScript([{kind:'hold',frames:3,input:{left:true,echo:false}}]));
    assert.equal(script.actions[0].input.left,true);
  });
  test('hold instruction rejects unknown controls and impossible contradictions',()=>{
    for(const input of [{foo:true},{left:true,right:true},{jump:1},{reality:5}]){
      assert.throws(()=>S.validateWorkshopScript(createScript([{kind:'hold',frames:3,input}])),/control|boolean|simultaneously|reality/);
    }
  });
  test('shift supports cycling and direct phase selection',()=>{
    const script=S.compileWorkshopScript(createScript([{kind:'shift'},{kind:'shift',reality:2}]));
    assert.equal(script.steps[0].input.shift,true);
    assert.equal(script.steps[2].input.reality,2);
  });
  test('shift invalid phase is rejected before compilation',()=>{
    assert.throws(()=>S.validateWorkshopScript(createScript([{kind:'shift',reality:4}])),/target reality/);
  });
  test('echo emits a one-frame pulse with release',()=>{
    const script=S.compileWorkshopScript(createScript([{kind:'echo'}]));
    assert.equal(script.steps.length,2);
    assert.equal(script.steps[0].input.echo,true);
    assert.equal(script.steps[1].input.echo,undefined);
  });
  test('jump holds for selected duration and releases',()=>{
    const script=S.compileWorkshopScript(createScript([{kind:'jump',frames:4,direction:'right'}]));
    assert.equal(script.steps.length,5);
    for(let i=0;i<4;i++){
      assert.equal(script.steps[i].input.jump,true);
      assert.equal(script.steps[i].input.right,true);
    }
    assert.equal(script.steps[4].input.jump,undefined);
  });
  test('repeat instruction expands deterministically',()=>{
    const program=createScript([{kind:'repeat',times:3,actions:[{kind:'move',frames:2,direction:'left'},{kind:'wait',frames:1}]}]);
    assert.equal(S.compileWorkshopScript(program).potentialFrames,9);
  });
  test('recursive script nesting is bounded',()=>{
    let action={kind:'wait',frames:1};
    for(let i=0;i<10;i++)action={kind:'repeat',times:1,actions:[action]};
    assert.throws(()=>S.validateWorkshopScript(createScript([action])),/nesting/);
  });
  test('repeat count cannot blow up a compiled frame budget',()=>{
    const program=createScript([{kind:'repeat',times:100,actions:[{kind:'wait',frames:200}]}]);
    assert.throws(()=>S.compileWorkshopScript(program),/exceeds/);
  });
  test('target room protects against running stale scripts',()=>{
    const script=S.workshopScriptExample('A DIFFERENT ROOM');
    assert.throws(()=>new S.WorkshopScriptRunner(room(),{createGame:engine,campaignSize:10},script),/different/);
  });
  test('condition validation recognizes every supported predicate type',()=>{
    const predicates=[{kind:'reality',value:1},{kind:'x-at-least',value:500},
      {kind:'x-at-most',value:100},{kind:'y-at-least',value:20},
      {kind:'y-at-most',value:400},{kind:'collected-at-least',value:1},
      {kind:'relays-at-least',value:0},{kind:'faults-at-most',value:0},
      {kind:'gate-open',id:'alpha'},{kind:'completed'},{kind:'phase-echo'}];
    for(const predicate of predicates)assert.equal(S.validateWorkshopPredicate(predicate).kind,predicate.kind);
  });
  test('invalid predicates fail closed rather than quietly passing',()=>{
    for(const predicate of [{kind:'bogus'},{kind:'reality',value:9},
      {kind:'x-at-least',value:Infinity},{kind:'gate-open',id:'__proto__'},
      {kind:'collected-at-least',value:-1},null]){
      assert.throws(()=>S.validateWorkshopPredicate(predicate),/condition|threshold|Reality|Gate/);
    }
  });
  test('condition evaluator reads only sandbox summary',()=>{
    const r=new S.WorkshopSandbox(room(),{createGame:engine,campaignSize:10});
    const state=r.summary();
    assert.equal(S.workshopPredicateValue({kind:'reality',value:0},state),true);
    assert.equal(S.workshopPredicateValue({kind:'x-at-least',value:800},state),false);
    assert.equal(S.workshopPredicateValue({kind:'faults-at-most',value:0},state),true);
  });
  test('a bounded script with successful assertions passes',()=>{
    const {result}=run([{kind:'wait',frames:2},{kind:'assert',predicate:{kind:'reality',value:0}}]);
    assert.equal(result.status,'passed');assert.equal(result.checks[0].passed,true);
  });
  test('passing assertions never imply portal completion',()=>{
    const {result}=run([{kind:'wait',frames:1}]);
    assert.equal(result.status,'passed');assert.equal(result.won,false);
    assert.match(result.message,/Verify won=true separately/);
  });
  test('failing assertions report the predicate and stop simulation',()=>{
    const {result}=run([{kind:'assert',predicate:{kind:'reality',value:2}}]);
    assert.equal(result.status,'failed');assert.equal(result.frames,0);
    assert.equal(result.checks[0].passed,false);
  });
  test('explicit assertion messages appear in failure reports',()=>{
    const {result}=run([{kind:'assert',predicate:{kind:'completed'},message:'Portal not reached'}]);
    assert.match(result.message,/Portal not reached/);
  });
  test('checkpoint events preserve user names without frame advancement',()=>{
    const {result}=run([{kind:'checkpoint',label:'Observe spawn'},{kind:'wait',frames:1}]);
    assert.equal(result.checks[0].name,'Observe spawn');assert.equal(result.checks[0].frame,0);
  });
  test('until returns immediately when condition already holds',()=>{
    const {result}=run([{kind:'until',predicate:{kind:'reality',value:0},timeout:30,input:{right:true}}]);
    assert.equal(result.status,'passed');assert.equal(result.frames,0);
  });
  test('until can reach a positional threshold with held input',()=>{
    const {result}=run([{kind:'until',predicate:{kind:'x-at-least',value:100},timeout:20,input:{right:true}}]);
    assert.equal(result.status,'passed');assert.equal(result.checks[0].passed,true);
    assert.ok(result.frames>0);
  });
  test('until timeout is counted as a failed check',()=>{
    const {result}=run([{kind:'until',predicate:{kind:'x-at-least',value:500},timeout:3,input:{}}]);
    assert.equal(result.status,'failed');assert.equal(result.frames,3);
    assert.equal(result.checks[0].passed,false);
  });
  test('script can intentionally complete a mock room and assert it',()=>{
    const {result}=run([{kind:'until',predicate:{kind:'completed'},timeout:120,input:{right:true}},
      {kind:'assert',predicate:{kind:'completed'}}]);
    assert.equal(result.status,'passed');assert.equal(result.won,true);
  });
  test('real simulation frame count matches requested movement frames',()=>{
    const {result}=run([{kind:'move',direction:'right',frames:20},{kind:'wait',frames:5}]);
    assert.equal(result.frames,25);assert.equal(result.position.x,room().spawn.x+20*7);
  });
  test('script reports nonzero shift count after a direct phase change',()=>{
    const {result}=run([{kind:'shift',reality:1},{kind:'wait',frames:3}]);
    assert.equal(result.shifts,1);assert.equal(result.reality,1);
  });
  test('runner initial status is ready and cannot tick without start',()=>{
    const runner=new S.WorkshopScriptRunner(room(),{createGame:engine,campaignSize:10},createScript([{kind:'wait',frames:2}]));
    assert.equal(runner.tick().frames,0);
    assert.equal(runner.stage,'ready');
  });
  test('runner cannot start twice',()=>{
    const runner=new S.WorkshopScriptRunner(room(),{createGame:engine,campaignSize:10},createScript([{kind:'wait',frames:2}]));
    runner.start();assert.throws(()=>runner.start(),/once/);
  });
  test('script batch size is explicitly bounded',()=>{
    const runner=new S.WorkshopScriptRunner(room(),{createGame:engine,campaignSize:10},createScript([{kind:'wait',frames:2}]));
    runner.start();assert.throws(()=>runner.tick(501),/1–500/);
    assert.throws(()=>runner.run(10001),/batch count/);
  });
  test('runner can return running without overstating completion',()=>{
    const runner=new S.WorkshopScriptRunner(room(),{createGame:engine,campaignSize:10},createScript([{kind:'wait',frames:1000}]));
    runner.start();const report=runner.tick(15);
    assert.equal(report.status,'running');assert.equal(report.frames,15);
  });
  test('after stopped, runner disposes sandbox and cannot progress',()=>{
    const runner=new S.WorkshopScriptRunner(room(),{createGame:engine,campaignSize:10},createScript([{kind:'wait',frames:200}]));
    runner.start();runner.tick(10);runner.stop();runner.stop();
    assert.equal(runner.stage,'stopped');assert.equal(runner.sandbox.stage,'disposed');
    assert.equal(runner.tick().frames,10);
  });
  test('the source program is not mutated by validation or compilation',()=>{
    const source=createScript([{kind:'hold',input:{left:true},frames:5}]);
    const old=clone(source);S.compileWorkshopScript(source);assert.deepEqual(source,old);
  });
  test('script step metadata remains finite after repeated nested commands',()=>{
    const nested=createScript([{kind:'repeat',times:10,actions:[{kind:'shift',reality:1},
      {kind:'wait',frames:4},{kind:'shift',reality:0}]}]);
    const compiled=S.compileWorkshopScript(nested);
    assert.ok(compiled.steps.every(x=>Number.isSafeInteger(x.actionIndex)));
  });
}finally{fs.rmSync(dir,{recursive:true,force:true});}
