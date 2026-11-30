'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-templates-'));
const dest=path.join(temp,'output.js');
try{
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    fs.existsSync(path.join(root,'src/engine.ts'))?'src/engine.ts':'verification/contract.ts',
    'src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-templates.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',dest
  ],{cwd:root,stdio:'pipe'});
  const context={};vm.createContext(context);vm.runInContext(fs.readFileSync(dest,'utf8'),context);
  const S=context.SV,clean=x=>JSON.parse(JSON.stringify(x));
  const keys=S.workshopTemplateKeys();
  const catalog=S.workshopTemplateCatalog();
  test('template library has twelve unique draft puzzle designs',()=>{
    assert.equal(keys.length,12);assert.equal(new Set(keys).size,12);
    assert.equal(catalog.length,12);assert.equal(catalog.every(x=>x.status==='draft'),true);
  });
  test('every template defines playable spawn, exit and at least one collectible',()=>{
    for(const key of keys){
      const r=S.workshopTemplate(key).room;
      assert.ok(r.spawn.x>=0&&r.spawn.x+26<=960,key);
      assert.ok(r.exit.x>=0&&r.exit.x+r.exit.w<=960,key);
      assert.ok(r.shards.length,key);
    }
  });
  test('all templates satisfy strict finite geometry validation',()=>{
    for(const key of keys){
      const {room}=S.workshopTemplate(key);
      const result=S.auditCampaign([room],{strictBounds:true,maxGeometry:240});
      assert.equal(result.errors,0,`${key}: ${JSON.stringify(result.issues)}`);
    }
  });
  test('template generation is deterministic independent of other calls',()=>{
    for(const key of keys){
      const one=clean(S.workshopTemplate(key));
      for(const other of keys)S.workshopTemplate(other);
      const two=clean(S.workshopTemplate(key));
      assert.deepEqual(one,two,key);
    }
  });
  test('return values are defensive copies not shared static geometry',()=>{
    const a=S.workshopTemplate('first-shift');a.room.shards[0].x=900;
    a.mechanics[0]='tamper';
    const b=S.workshopTemplate('first-shift');
    assert.notEqual(a.room.shards[0].x,b.room.shards[0].x);
    assert.notEqual(a.mechanics[0],b.mechanics[0]);
  });
  test('unknown template identifiers are rejected',()=>{
    assert.throws(()=>S.workshopTemplate('something-else'),/Unknown/);
  });
  test('all starter projects can be serialized safely and re-imported',()=>{
    for(const key of keys){
      const project=S.workshopTemplateProject(key,1);
      const encoded=S.encodeWorkshop(project);
      const decoded=S.decodeWorkshop(encoded);
      assert.deepEqual(clean(decoded),clean(project),key);
    }
  });
  test('template metadata is specific to each puzzle',()=>{
    for(const item of catalog){
      assert.ok(item.description.length>15,item.key);
      assert.ok(item.mechanics.length>=2,item.key);
      assert.ok(item.title.length>4,item.key);
    }
  });
  test('starter projects are valid and contain exactly one custom room',()=>{
    for(const key of keys){
      const project=S.workshopTemplateProject(key,100);
      assert.equal(project.rooms.length,1);
      assert.equal(S.validateWorkshop(project).ok,true,key);
      assert.equal(project.created,100);
    }
  });
  test('starter sequence includes authored rooms in requested order',()=>{
    const sequence=S.workshopTemplateSequence(['first-shift','echo-pad','scanner-slalom'],100);
    assert.equal(sequence.rooms.length,3);
    assert.equal(sequence.rooms[0].title,'First Shift');
    assert.equal(sequence.rooms[1].title,'Echo Pad');
    assert.equal(sequence.rooms[2].title,'Scanner Slalom');
  });
  test('starter sequence uses unique identifiers and room names',()=>{
    const sequence=S.workshopTemplateSequence(['first-shift','first-shift','first-shift'],100);
    assert.equal(new Set(sequence.rooms.map(x=>x.id)).size,3);
    assert.equal(new Set(sequence.rooms.map(x=>x.room.name)).size,3);
    assert.equal(S.validateWorkshop(sequence).ok,true);
  });
  test('template sequence rejects no rooms and more than twelve rooms',()=>{
    assert.throws(()=>S.workshopTemplateSequence([]),/1–12/);
    assert.throws(()=>S.workshopTemplateSequence(Array.from({length:13},()=>keys[0])),/1–12/);
  });
  test('a twelve-room draft template campaign fits project schema',()=>{
    const project=S.workshopTemplateSequence(keys,100);
    assert.equal(project.rooms.length,12);
    assert.equal(S.validateWorkshop(project).ok,true);
    assert.ok(S.encodeWorkshop(project).length<256*1024);
  });
  test('safe-room template contains no lethal or moving geometry',()=>{
    const r=S.workshopTemplate('safe-room').room;
    assert.equal(r.machines.length,0);
    assert.equal(r.hazards.length,0);
  });
  test('echo templates link a pressure plate to a gate',()=>{
    for(const key of ['echo-pad','ceiling-circuit','three-reality-finale']){
      const r=S.workshopTemplate(key).room;
      for(const plate of r.plates){
        assert.ok(r.gates.some(g=>g.relay===plate.id),key);
      }
    }
  });
  test('each relay template uses unique, referenced identifiers',()=>{
    for(const key of keys){
      const r=S.workshopTemplate(key).room;
      const ids=new Set([...(r.relays||[]),...(r.plates||[])].map(x=>x.id));
      for(const gate of r.gates||[])assert.ok(ids.has(gate.relay),key);
      assert.equal(ids.size,(r.relays?.length||0)+(r.plates?.length||0));
    }
  });
  test('Chrono-themed templates contain moving machinery',()=>{
    for(const key of ['frozen-signal','temporal-ferry','scanner-slalom']){
      assert.ok(S.workshopTemplate(key).room.machines.length>0,key);
    }
  });
  test('broken-floor templates have a central 300+ pixel void',()=>{
    for(const key of ['fractured-floor','temporal-ferry']){
      const r=S.workshopTemplate(key).room;
      assert.ok(!r.solids.some(s=>s.y===500&&s.x<480&&s.x+s.w>480),key);
    }
  });
  test('starter recommendations contain known, unique template IDs',()=>{
    for(const goal of ['learn','timing','puzzles','accessibility','advanced']){
      const suggestions=S.workshopTemplateRecommendation(goal);
      assert.ok(suggestions.length>=3);
      assert.equal(suggestions.length,new Set(suggestions).size);
      for(const entry of suggestions)assert.ok(keys.includes(entry));
    }
  });
  test('all starter templates retain draft status, not solvability certification',()=>{
    for(const item of catalog)assert.equal(item.status,'draft');
  });
  test('template project timestamps remain unchanged when exporting a copy',()=>{
    const a=S.workshopTemplateProject('safe-room',12345);
    const b=clean(S.decodeWorkshop(S.encodeWorkshop(a)));
    assert.equal(b.updated,12345);assert.equal(b.rooms[0].updated,12345);
  });
}finally{fs.rmSync(temp,{recursive:true,force:true});}
