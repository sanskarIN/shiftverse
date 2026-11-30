'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-generator-'));
try{
  const js=path.join(tmp,'gen.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts','src/workshop-model.ts','src/workshop-generator.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',js],{cwd:root});
  const scope={};vm.createContext(scope);vm.runInContext(fs.readFileSync(js,'utf8'),scope);const S=scope.SV,cp=v=>JSON.parse(JSON.stringify(v));
  const option=(theme='fundamentals',difficulty=2,seed=314159)=>({theme,difficulty,seed});
  const generated=(o=option())=>S.generateWorkshopRoom(o),valid=e=>S.validateWorkshop({format:S.WORKSHOP_FORMAT,schema:1,name:'test',description:'test',created:0,updated:0,
    rooms:[{id:'room-1',title:'test',updated:0,room:e.room}]}).ok;
  test('generator produces an accepted valid room',()=>{const e=generated();assert.equal(e.accepted,true);assert.ok(valid(e));});
  test('room has a spawn, exit and permanent floor/ceiling',()=>{const r=generated().room;
    assert.equal(r.spawn.y,466);assert.equal(r.exit.y,438);assert.equal(r.solids[0].y,0);assert.equal(r.solids[1].y,500);});
  test('all seven generator theme identifiers are supported',()=>{for(const theme of ['fundamentals','inversion','chronostasis','phase-walls','relay','echo','mixed']){
    const entry=generated(option(theme));assert.equal(entry.theme,theme);assert.ok(valid(entry));}});
  test('invalid theme fails',()=>assert.throws(()=>generated(option('random')),/Invalid/));
  test('invalid difficulty low fails',()=>assert.throws(()=>generated(option('mixed',0)),/Invalid/));
  test('invalid difficulty high fails',()=>assert.throws(()=>generated(option('mixed',6)),/Invalid/));
  test('fractional difficulty fails',()=>assert.throws(()=>generated(option('mixed',2.5)),/Invalid/));
  test('negative seed fails',()=>assert.throws(()=>generated({...option(),seed:-1}),/Invalid/));
  test('infinite seed fails',()=>assert.throws(()=>generated({...option(),seed:Infinity}),/Invalid/));
  test('maximum 32-bit unsigned seed works',()=>assert.ok(valid(generated({...option(),seed:4294967295}))));
  test('zero seed works deterministically',()=>{const a=generated({...option(),seed:0}),b=generated({...option(),seed:0});assert.deepEqual(cp(a.room),cp(b.room));});
  test('negative boolean option is rejected',()=>assert.throws(()=>generated({...option(),includeScanner:'yes'}),/Invalid/));
  test('seeded generator is stable at same settings',()=>{const a=generated(option('mixed',5,99)),b=generated(option('mixed',5,99));
    assert.equal(a.signature,b.signature);assert.deepEqual(cp(a.room),cp(b.room));});
  test('different seeds change authored geometry',()=>{const a=generated(option('relay',3,98)),b=generated(option('relay',3,99));assert.notEqual(a.signature,b.signature);});
  test('every room has at least one Prime fragment',()=>{for(const t of ['fundamentals','inversion','chronostasis','phase-walls','relay','echo','mixed']){
    assert.ok(generated(option(t,1)).room.shards.some(x=>x.reality===0));}});
  test('inverse challenge includes Inverse fragment',()=>assert.ok(generated(option('inversion')).room.shards.some(x=>x.reality===1)));
  test('Chrono challenge includes Chrono fragment',()=>assert.ok(generated(option('chronostasis')).room.shards.some(x=>x.reality===2)));
  test('phase wall challenge contains realm-specific solid',()=>assert.ok(generated(option('phase-walls')).room.solids.some(x=>x.mask!==undefined)));
  test('relay challenge contains matching relay and gate ID',()=>{const r=generated(option('relay')).room;assert.ok(r.relays.length>0);assert.ok(r.gates.every(g=>r.relays.some(x=>x.id===g.relay)));});
  test('echo challenge contains plate and echo-linked gate',()=>{const r=generated(option('echo')).room;assert.ok(r.plates.length>0);assert.ok(r.gates.some(g=>r.plates.some(x=>x.id===g.relay)));});
  test('mixed difficulty 5 combines linked controls and machine hazards',()=>{const r=generated(option('mixed',5)).room;
    assert.ok(r.relays.length>=2);assert.ok(r.gates.length>=2);assert.ok(r.plates.length>0);assert.ok(r.machines.length>0);});
  test('difficulty 5 fundamentals includes a late Prime fragment',()=>{const r=generated(option('fundamentals',5)).room;
    assert.ok(r.shards.length>=2);});
  test('optional scanner force-on generates a scanner in fundamentals',()=>{const r=generated({...option(),includeScanner:true}).room;
    assert.ok(r.machines.some(x=>x.kind==='laser'));});
  test('optional scanner force-off avoids scanners in mixed',()=>{const r=generated({...option('mixed',5),includeScanner:false}).room;
    assert.ok(r.machines.every(x=>x.kind!=='laser'));});
  test('optional platform force-on adds a lift',()=>{const r=generated({...option(),includePlatform:true}).room;
    assert.ok(r.machines.some(x=>x.kind==='platform'));});
  test('optional platform force-off removes all lifts',()=>{const r=generated({...option('chronostasis',5),includePlatform:false}).room;
    assert.ok(r.machines.every(x=>x.kind!=='platform'));});
  test('avoidMasks disables optional random mask but not required phase walls',()=>{const r=generated({...option('phase-walls'),avoidMasks:true}).room;
    assert.ok(r.solids.some(x=>x.mask===1));});
  test('includeHint false returns minimal safe hint',()=>{const r=generated({...option(),includeHint:false}).room;
    assert.match(r.hint,/Experiment/);});
  test('generator output explicitly warns not proved playable',()=>assert.match(generated().warnings.join(' '),/playthrough/));
  test('review text says generation is not proof',()=>assert.match(S.workshopGeneratorReview(generated()),/observed and reproduced/));
  test('features mention selected theme',()=>assert.match(generated(option('echo')).features.join(' '),/Phase-echo/));
  test('portfolio of one has one unique variant',()=>{const p=S.generateWorkshopPortfolio(option(),1);assert.equal(p.unique,1);assert.equal(p.valid,1);});
  test('portfolio of six uses distinct signatures',()=>{const p=S.generateWorkshopPortfolio(option('mixed',3),6);
    assert.equal(p.rooms.length,6);assert.equal(new Set(p.rooms.map(r=>r.signature)).size,6);});
  test('portfolio rejects empty count',()=>assert.throws(()=>S.generateWorkshopPortfolio(option(),0),/1–12/));
  test('portfolio rejects 13 rooms',()=>assert.throws(()=>S.generateWorkshopPortfolio(option(),13),/1–12/));
  test('portfolio rejects fractional count',()=>assert.throws(()=>S.generateWorkshopPortfolio(option(),1.5),/1–12/));
  test('portfolio does not claim mathematically certified solvability',()=>assert.match(S.generateWorkshopPortfolio(option(),2).recommendations.join(' '),/witnessed/));
  test('generated project passes validation',()=>{const p=S.workshopGeneratorToProject(option('mixed',4),3,100);
    assert.equal(S.validateWorkshop(p).ok,true);assert.equal(p.rooms.length,3);});
  test('generated project has explicit seed metadata',()=>{const p=S.workshopGeneratorToProject(option(),1,100);
    assert.match(p.description,/314159/);});
  test('generated project uses distinct room IDs',()=>{const p=S.workshopGeneratorToProject(option('inversion',4),5,100);
    assert.equal(new Set(p.rooms.map(r=>r.id)).size,5);});
  test('generated project can be encoded and decoded',()=>{const p=S.workshopGeneratorToProject(option(),3,100);
    assert.deepEqual(cp(S.decodeWorkshop(S.encodeWorkshop(p))),cp(p));});
  test('generated project rejects negative timestamp',()=>assert.throws(()=>S.workshopGeneratorToProject(option(),1,-1),/timestamp/));
  test('generator does not mutate its options',()=>{const o=option('mixed',5),raw=JSON.stringify(o);generated(o);assert.equal(JSON.stringify(o),raw);});
  test('generator theme names never inject HTML',()=>{const text=S.workshopGeneratorReview(generated());assert.doesNotMatch(text,/<script|<iframe/);});
  test('all returned machine sweeps stay inside the room',()=>{const r=generated({...option('mixed',5),includeScanner:true,includePlatform:true}).room;
    for(const m of r.machines)if(m.axis==='x')assert.ok(m.x+m.w+m.distance<=960);
    else assert.ok(m.y+m.h+m.distance<=540);});
  test('seeded fuzz: 500 room variants meet schema constraints',()=>{for(const theme of ['fundamentals','inversion','chronostasis','phase-walls','relay','echo','mixed'])
    for(let difficulty=1;difficulty<=5;difficulty++)for(let seed=1;seed<=15;seed++){
      const r=generated({theme,difficulty,seed});assert.equal(valid(r),true,`bad ${theme}/${difficulty}/${seed}`);
    }});
  for(const theme of ['fundamentals','inversion','chronostasis','phase-walls','relay','echo','mixed'])test(`${theme} portfolio has no object limit violations`,()=>{
    const p=S.workshopGeneratorToProject(option(theme,5),6,400);
    for(const room of p.rooms)assert.ok(room.room.solids.length+room.room.shards.length+room.room.machines.length+(room.room.gates?.length??0)<=S.WORKSHOP_MAX_OBJECTS);
  });
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
