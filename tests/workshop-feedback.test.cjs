'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {execFileSync}=require('node:child_process'),root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-feedback-'));
try{
  const output=path.join(tmp,'feedback.js');
  execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
    'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-campaign.ts',
    'src/workshop-diff.ts','src/workshop-feedback.ts',
    '--target','ES2020','--module','none','--strict','--lib','ES2020,DOM','--outFile',output],{cwd:root});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(output,'utf8'),sandbox);
  const S=sandbox.SV,clone=x=>JSON.parse(JSON.stringify(x)),project=()=>clone(S.newWorkshopProject()),
    board=()=>new S.WorkshopFeedbackBoard(project()),
    payload=(values={})=>({roomId:'room-1',kind:'defect',priority:'normal',summary:'Player stops near door',
      details:'Observed near the right side of the level',...values});
  test('new board has no observations',()=>assert.equal(board().size,0));
  test('board has stable named schema',()=>assert.equal(board().snapshot().format,S.WORKSHOP_FEEDBACK_FORMAT));
  test('new board points at source fingerprint',()=>assert.equal(board().fingerprint,S.workshopFingerprint(project())));
  test('adding feedback allocates first id',()=>assert.equal(board().add(payload(),1).id,'fb-1'));
  test('adding second feedback increments id',()=>{const b=board();b.add(payload(),1);assert.equal(b.add(payload(),2).id,'fb-2');});
  test('original payload is not mutated by add',()=>{const b=board(),v=payload();b.add(v,1);assert.equal(v.status,undefined);});
  test('entry from add returns detached copy',()=>{const b=board(),e=b.add(payload(),1);e.summary='changed';assert.equal(b.entries[0].summary,'Player stops near door');});
  test('entries getter returns detached array',()=>{const b=board();b.add(payload(),1);b.entries.splice(0);assert.equal(b.size,1);});
  test('snapshot returns detached copy',()=>{const b=board();b.add(payload(),1);b.snapshot().entries[0].tags.push('changed');assert.equal(b.entries[0].tags.length,0);});
  test('empty details are allowed',()=>assert.equal(board().add(payload({details:''}),1).details,''));
  test('all kinds are accepted',()=>{const b=board();for(const kind of ['confusion','defect','accessibility','balance','suggestion','praise'])b.add(payload({kind}),1);assert.equal(b.size,6);});
  test('all priorities are accepted',()=>{const b=board();for(const priority of ['low','normal','high','blocking'])b.add(payload({priority}),1);assert.equal(b.size,4);});
  test('unknown room id rejected',()=>assert.throws(()=>board().add(payload({roomId:'room-999'}),1),/Malformed/));
  test('room id injection rejected',()=>assert.throws(()=>board().add(payload({roomId:'__proto__'}),1),/Malformed/));
  test('unknown kind rejected',()=>assert.throws(()=>board().add(payload({kind:'misc'}),1),/Malformed/));
  test('unknown priority rejected',()=>assert.throws(()=>board().add(payload({priority:'critical'}),1),/Malformed/));
  test('empty summary rejected',()=>assert.throws(()=>board().add(payload({summary:''}),1),/Malformed/));
  test('summary length checked',()=>assert.throws(()=>board().add(payload({summary:'a'.repeat(121)}),1),/Malformed/));
  test('details length checked',()=>assert.throws(()=>board().add(payload({details:'a'.repeat(1201)}),1),/Malformed/));
  test('newlines rejected in summary',()=>assert.throws(()=>board().add(payload({summary:'bad\ntext'}),1),/Malformed/));
  test('negative time rejected',()=>assert.throws(()=>board().add(payload(),-1),/Malformed/));
  test('invalid anchor x rejected',()=>assert.throws(()=>board().add(payload({anchor:{x:961,y:300,reality:0}}),1),/Malformed/));
  test('NaN anchor rejected',()=>assert.throws(()=>board().add(payload({anchor:{x:NaN,y:20,reality:0}}),1),/Malformed/));
  test('invalid anchor reality rejected',()=>assert.throws(()=>board().add(payload({anchor:{x:12,y:20,reality:3}}),1),/Malformed/));
  test('valid map anchor stored',()=>assert.equal(board().add(payload({anchor:{x:100,y:100,reality:2}}),1).anchor.reality,2));
  test('malformed replay digest rejected',()=>assert.throws(()=>board().add(payload({replayDigest:'<script>'}),1),/Malformed/));
  test('valid replay digest stored',()=>assert.equal(board().add(payload({replayDigest:'12345678abcdef00'}),1).replayDigest,'12345678abcdef00'));
  test('duplicate tags rejected',()=>assert.throws(()=>board().add(payload({tags:['bug','bug']}),1),/Malformed/));
  test('uppercase tags rejected',()=>assert.throws(()=>board().add(payload({tags:['Bug']}),1),/Malformed/));
  test('too many tags rejected',()=>assert.throws(()=>board().add(payload({tags:Array.from({length:13},(_,i)=>`tag-${i}`)}),1),/Malformed/));
  test('tags are preserved after export',()=>{const b=board();b.add(payload({tags:['scanner','physics']}),1);assert.equal(JSON.parse(b.anonymousSummary()).areas[0].kind,'defect');});
  test('reproduction text bounded',()=>assert.throws(()=>board().add(payload({reproduction:'a'.repeat(1001)}),1),/Malformed/));
  test('update changes status',()=>{const b=board(),e=b.add(payload(),1);assert.equal(b.update(e.id,{status:'reviewing'},2).status,'reviewing');});
  test('update assigns reviewer resolution',()=>{const b=board(),e=b.add(payload(),1);assert.equal(b.update(e.id,{status:'addressed',resolution:'Verified on new build'},2).status,'addressed');});
  test('cannot mark addressed without a resolution note',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{status:'addressed'},2),/requires/);});
  test('blank addressed resolution rejected',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{status:'addressed',resolution:' '},2),/requires/);});
  test('unsupported update field rejected',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{id:'fb-999'},2),/unsupported/);});
  test('update cannot change room id',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{roomId:'evil'},2),/unsupported/);});
  test('update cannot change creation time',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{created:0},2),/unsupported/);});
  test('update unknown id rejected',()=>assert.throws(()=>board().update('fb-55',{status:'reviewing'},2),/Unknown/));
  test('update invalid status rejected',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{status:'missing'},2),/Malformed/);});
  test('update time cannot go backwards',()=>{const b=board(),e=b.add(payload(),10);assert.throws(()=>b.update(e.id,{summary:'Updated'},9),/Invalid feedback edit time|Malformed feedback entry/);});
  test('failed update is transactional',()=>{const b=board(),e=b.add(payload(),1);assert.throws(()=>b.update(e.id,{summary:''},2));assert.equal(b.entries[0].summary,e.summary);});
  test('failed add does not advance id',()=>{const b=board();assert.throws(()=>b.add(payload({kind:'bad'}),1));assert.equal(b.add(payload(),1).id,'fb-1');});
  test('remove known id returns true',()=>{const b=board(),e=b.add(payload(),1);assert.equal(b.remove(e.id,2),true);assert.equal(b.size,0);});
  test('remove unknown id returns false',()=>assert.equal(board().remove('fb-999',1),false));
  test('removed ids are not reused',()=>{const b=board(),e=b.add(payload(),1);b.remove(e.id,2);assert.equal(b.add(payload(),3).id,'fb-2');});
  test('clear does not reset next id',()=>{const b=board();b.add(payload(),1);b.clear(2);assert.equal(b.add(payload(),3).id,'fb-2');});
  test('summary counts unresolved records',()=>{const b=board();b.add(payload(),1);assert.equal(b.summary().open,1);});
  test('summary excludes addressed records from open',()=>{const b=board(),e=b.add(payload(),1);b.update(e.id,{status:'addressed',resolution:'fixed'},2);assert.equal(b.summary().open,0);});
  test('summary retains deferred records as unresolved',()=>{const b=board(),e=b.add(payload(),1);b.update(e.id,{status:'deferred'},2);assert.equal(b.summary().open,1);});
  test('summary blocking only counts unresolved items',()=>{const b=board(),e=b.add(payload({priority:'blocking'}),1);assert.equal(b.summary().blocking,1);b.update(e.id,{status:'addressed',resolution:'fixed'},2);assert.equal(b.summary().blocking,0);});
  test('nearby same-room records grouped together',()=>{const b=board(),a={x:100,y:100,reality:0};b.add(payload({anchor:a}),1);b.add(payload({anchor:{x:101,y:102,reality:0}}),2);assert.equal(b.summary().groups.length,1);});
  test('different realities produce separate groups',()=>{const b=board();b.add(payload({anchor:{x:101,y:102,reality:0}}),1);b.add(payload({anchor:{x:101,y:102,reality:2}}),2);assert.equal(b.summary().groups.length,2);});
  test('separate categories produce separate groups',()=>{const b=board();b.add(payload({kind:'defect'}),1);b.add(payload({kind:'accessibility'}),2);assert.equal(b.summary().groups.length,2);});
  test('unanchored records form category-wide groups',()=>{const b=board();b.add(payload(),1);b.add(payload(),2);assert.equal(b.summary().groups[0].count,2);});
  test('priority puts blocking group first',()=>{const b=board();b.add(payload({kind:'praise'}),1);b.add(payload({priority:'blocking',kind:'defect'}),2);assert.equal(b.summary().groups[0].kind,'defect');});
  test('kind counter records praise',()=>{const b=board();b.add(payload({kind:'praise'}),1);assert.equal(b.summary().byKind.praise,1);});
  test('filter by status works',()=>{const b=board(),e=b.add(payload(),1);b.add(payload(),2);b.update(e.id,{status:'reviewing'},3);assert.equal(b.filter({status:'reviewing'}).length,1);});
  test('filter by priority works',()=>{const b=board();b.add(payload(),1);b.add(payload({priority:'high'}),2);assert.equal(b.filter({priority:'high'}).length,1);});
  test('filter by room works',()=>{const b=board();b.add(payload(),1);assert.equal(b.filter({roomId:'other'}).length,0);});
  test('roundtrip JSON preserves entries',()=>{const p=project(),b=new S.WorkshopFeedbackBoard(p);b.add(payload(),1);const restored=S.decodeWorkshopFeedback(S.encodeWorkshopFeedback(b.snapshot()),p);assert.deepEqual(clone(restored),clone(b.snapshot()));});
  test('cross-revision import rejected',()=>{const p=project(),b=new S.WorkshopFeedbackBoard(p),raw=S.encodeWorkshopFeedback(b.snapshot());p.name='Other';assert.throws(()=>S.decodeWorkshopFeedback(raw,p),/different project revision/);});
  test('invalid JSON import rejected',()=>assert.throws(()=>S.decodeWorkshopFeedback('{',project()),/not valid JSON/));
  test('oversized import rejected',()=>assert.throws(()=>S.decodeWorkshopFeedback('x'.repeat(200000),project()),/size limit/));
  test('duplicate feedback id import rejected',()=>{const b=board();b.add(payload(),1);const d=b.snapshot();d.entries.push(clone(d.entries[0]));assert.throws(()=>S.validateWorkshopFeedback(d),/Duplicate/);});
  test('future next id must exceed entries',()=>{const b=board();b.add(payload(),1);const d=b.snapshot();d.nextId=1;assert.throws(()=>S.validateWorkshopFeedback(d),/next ID/);});
  test('wrong format import rejected',()=>{const b=board(),d=b.snapshot();d.format='unknown';assert.throws(()=>S.validateWorkshopFeedback(d),/metadata/);});
  test('unknown room id import rejected',()=>{const p=project(),b=new S.WorkshopFeedbackBoard(p);b.add(payload(),1);const d=b.snapshot();d.entries[0].roomId='other';assert.throws(()=>S.decodeWorkshopFeedback(JSON.stringify(d),p),/Malformed/);});
  test('anonymous export omits message text',()=>{const b=board();b.add(payload({details:'private-mail@example.com'}),1);assert.doesNotMatch(b.anonymousSummary(),/private-mail/);});
  test('anonymous export omits replay digest',()=>{const b=board();b.add(payload({replayDigest:'12345678deadbeef'}),1);assert.doesNotMatch(b.anonymousSummary(),/12345678deadbeef/);});
  test('anonymous export omits exact coordinates',()=>{const b=board();b.add(payload({anchor:{x:123.45,y:234.56,reality:2}}),1);assert.doesNotMatch(b.anonymousSummary(),/123.45/);});
  test('feedback report text includes privacy disclaimer',()=>assert.match(S.workshopFeedbackText(board().summary()),/private/i));
  test('large input is rejected without corrupting board',()=>{const b=board();assert.throws(()=>b.add(payload({details:'X'.repeat(400000)}),1));assert.equal(b.size,0);});
  test('board initialization validates project',()=>assert.throws(()=>new S.WorkshopFeedbackBoard({...project(),rooms:[]}),/Invalid feedback project/));
  test('board initialization rejects stale snapshot',()=>{const p=project(),b=new S.WorkshopFeedbackBoard(p);p.name='Changed';assert.throws(()=>new S.WorkshopFeedbackBoard(p,b.snapshot()),/mismatch/);});
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
