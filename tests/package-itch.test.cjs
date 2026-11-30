'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {crc32,makeZip,checkZip,createPackage,main}=require('../scripts/package-itch.cjs');
const sha256=require('node:crypto').createHash;
function checkout(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-zip-test-'));
  for(const relative of ['src/engine.ts','src/support.ts','src/browser.ts','tests/game.test.cjs','scripts/build.cjs']){
    const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'// test\n');
  }
  fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({name:'shiftverse',version:'0.6.0'}));
  fs.writeFileSync(path.join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{module:'none'},files:['src/engine.ts','src/support.ts','src/browser.ts']}));
  const source='<!doctype html><html><head><meta charset="utf-8"></head><body><canvas id="game"></canvas><script src="game.js"></script></body></html>';
  fs.writeFileSync(path.join(root,'index.html'),source);
  fs.mkdirSync(path.join(root,'dist'));
  const js='var SV={};'+ 'const x=42;'.repeat(60);
  fs.writeFileSync(path.join(root,'dist/game.js'),js);
  fs.writeFileSync(path.join(root,'dist/index.html'),source.replace('<script src="game.js"></script>',()=>'<script>\n'+js+'\n</script>'));
  return root;
}
const clean=root=>fs.rmSync(root,{recursive:true,force:true});
test('ZIP CRC-32 matches the standard test vector',()=>{
  assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
});
test('ZIP encoder accepts a self-contained HTML payload and round-trips it',()=>{
  const input=Buffer.from('X'.repeat(900));
  const zip=makeZip(input),checked=checkZip(zip);
  assert.equal(checked.file,'index.html');
  assert.equal(checked.bytes,input.length);
  assert.equal(checked.sha256,sha256('sha256').update(input).digest('hex'));
});
test('ZIP bytes are stable for identical content',()=>{
  const input=Buffer.from('A'.repeat(700));
  assert.deepEqual(makeZip(input),makeZip(input));
  assert.equal(makeZip(input).readUInt16LE(8),8);
  assert.equal(makeZip(input).readUInt16LE(12),0x21);
});
test('ZIP encoder rejects empty and oversized inputs',()=>{
  assert.throws(()=>makeZip(Buffer.alloc(0)),/invalid or too large/);
  assert.throws(()=>makeZip(Buffer.alloc(8*1024*1024+1)),/invalid or too large/);
  assert.throws(()=>makeZip('not a buffer'),/invalid or too large/);
});
test('ZIP validation rejects corrupted compressed data',()=>{
  const zip=makeZip(Buffer.from('Z'.repeat(950)));
  zip[45]^=0x7f;
  assert.throws(()=>checkZip(zip));
});
test('ZIP validation rejects altered header and trailing bytes',()=>{
  const input=Buffer.from('B'.repeat(600)),zip=makeZip(input);
  const broken=Buffer.from(zip);broken.writeUInt32LE(0xdeadbeef,0);
  assert.throws(()=>checkZip(broken),/Invalid ZIP local entry/);
  assert.throws(()=>checkZip(Buffer.concat([zip,Buffer.from([1])])),/exactly one entry/);
});
test('ZIP includes one root index file readable by standard unzip if available',()=>{
  const root=checkout();
  try{
    const archive=createPackage(root);
    assert.equal(archive.created,true);
    const p=spawnSync('unzip',['-Z1',archive.output],{encoding:'utf8'});
    if(!p.error){assert.equal(p.status,0,p.stderr);assert.equal(p.stdout.trim(),'index.html');}
  }finally{clean(root);}
});
test('local packager writes only dist/shiftverse-itchio.zip and is idempotent',()=>{
  const root=checkout();
  try{
    const first=createPackage(root),file=path.join(root,'dist/shiftverse-itchio.zip');
    assert.equal(first.output,file);
    assert.equal(fs.existsSync(file),true);
    assert.equal(first.htmlSha256,checkZip(fs.readFileSync(file)).sha256);
    assert.equal(createPackage(root).archiveSha256,first.archiveSha256);
    const names=fs.readdirSync(path.join(root,'dist')).sort();
    assert.deepEqual(names,['game.js','index.html','shiftverse-itchio.zip']);
  }finally{clean(root);}
});
test('local packager dry-run verifies without writing any archive',()=>{
  const root=checkout();
  try{
    const result=createPackage(root,{dryRun:true});
    assert.equal(result.created,false);
    assert.equal(fs.existsSync(result.output),false);
    assert.ok(result.archiveBytes>50);
  }finally{clean(root);}
});
test('local packager will not overwrite a different archive without explicit review',()=>{
  const root=checkout();
  try{
    const initial=createPackage(root);
    fs.writeFileSync(initial.output,'wrong old archive');
    assert.throws(()=>createPackage(root),/would be overwritten/);
    assert.equal(fs.readFileSync(initial.output,'utf8'),'wrong old archive');
    const replacement=createPackage(root,{replace:true});
    assert.equal(checkZip(fs.readFileSync(replacement.output)).file,'index.html');
  }finally{clean(root);}
});
test('local packager refuses symlink output and never follows it',()=>{
  if(process.platform==='win32')return;
  const root=checkout();
  try{
    const file=path.join(root,'dist/shiftverse-itchio.zip');
    fs.symlinkSync('index.html',file);
    assert.throws(()=>createPackage(root),/not a regular file/);
    assert.match(fs.readFileSync(path.join(root,'dist/index.html'),'utf8'),/doctype/);
  }finally{clean(root);}
});
test('local packager refuses incomplete/invalid HTML builds',()=>{
  const root=checkout();
  try{
    fs.writeFileSync(path.join(root,'dist/index.html'),'<script src="external.js"></script>');
    assert.throws(()=>createPackage(root));
    assert.equal(fs.existsSync(path.join(root,'dist/shiftverse-itchio.zip')),false);
  }finally{clean(root);}
});
test('packager CLI help does not inspect or create output',()=>{
  assert.equal(main(['--help']),0);
});
test('packager CLI reports missing checkout instead of creating files',()=>{
  const root=path.join(os.tmpdir(),'shiftverse-nonexistent-'+process.pid);
  const child=spawnSync(process.execPath,[path.join(__dirname,'../scripts/package-itch.cjs'),root],{encoding:'utf8'});
  assert.notEqual(child.status,0);
  assert.match(child.stderr,/packaging refused/);
});

for(const [label,mutate] of [
  ['central entry name', (zip,start)=>{zip[start+46]^=1;}],
  ['central CRC', (zip,start)=>{zip[start+16]^=1;}],
  ['central compression method', (zip,start)=>{zip[start+10]=0;}],
  ['central declared size', (zip,start)=>{zip[start+24]^=1;}],
  ['central relative offset', (zip,start)=>{zip.writeUInt32LE(20,start+42);} ],
  ['central file-name length', (zip,start)=>{zip.writeUInt16LE(12,start+28);} ],
  ['end-directory entry count', (zip,_start,end)=>{zip.writeUInt16LE(2,end+8);} ],
  ['end-directory offset', (zip,_start,end)=>{zip.writeUInt32LE(100,end+16);} ],
  ['end-directory size', (zip,_start,end)=>{zip.writeUInt32LE(1,end+12);} ],
  ['end-directory comment', (zip,_start,end)=>{zip.writeUInt16LE(5,end+20);} ],
]){
  test(`archive validator detects inconsistent ${label}`,()=>{
    const zip=makeZip(Buffer.from('SAFE ZIP FILE'.repeat(110)));
    const central=30+zip.readUInt16LE(26)+zip.readUInt16LE(28)+zip.readUInt32LE(18);
    const end=central+46+zip.readUInt16LE(central+28);
    mutate(zip,central,end);
    assert.throws(()=>checkZip(zip),/ZIP/);
  });
}

test('itch.io packaging refuses a stale HTML build without touching an existing archive',()=>{
  const root=checkout();
  try{
    const first=createPackage(root);
    const before=fs.readFileSync(first.output);
    const source=path.join(root,'src/browser.ts');
    const future=new Date(Date.now()+60000);
    fs.utimesSync(source,future,future);
    assert.throws(()=>createPackage(root,{replace:true}),/Stale dist\/index.html/);
    assert.deepEqual(fs.readFileSync(first.output),before);
  }finally{clean(root);}
});

test('packager refuses an HTML bundle inconsistent with compiled game.js',()=>{
  const root=checkout();
  try{
    const file=path.join(root,'dist/game.js');
    fs.writeFileSync(file,fs.readFileSync(file,'utf8')+'\n// altered compiled code');
    assert.throws(()=>createPackage(root),/does not exactly match/);
  }finally{clean(root);}
});
test('packager refuses a compiled game.js symlink',()=>{
  if(process.platform==='win32')return;
  const root=checkout();
  try{
    const file=path.join(root,'dist/game.js');
    fs.unlinkSync(file);
    fs.symlinkSync('index.html',file);
    assert.throws(()=>createPackage(root),/Compiled dist\/game.js is missing, unsafe/);
  }finally{clean(root);}
});
