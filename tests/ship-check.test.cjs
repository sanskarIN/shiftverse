'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const gate=require('../scripts/ship-check.cjs');
const mk=()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-ship-check-'));
  for(const relative of ['src/engine.ts','src/support.ts','src/browser.ts','tests/game.test.cjs','scripts/build.cjs']){
    const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,'// fixture\n');
  }
  fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({name:'shiftverse',version:'0.6.0'}));
  fs.writeFileSync(path.join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{module:'none'},files:['src/engine.ts','src/support.ts','src/browser.ts']}));
  fs.writeFileSync(path.join(root,'index.html'),'<!doctype html><html><body><canvas id="game"></canvas><script src="game.js"></script></body></html>');
  return root;
};
const clean=root=>fs.rmSync(root,{force:true,recursive:true});
const output=(root,patch='')=>{
  fs.mkdirSync(path.join(root,'dist'),{recursive:true});
  const markup=patch.startsWith('<')?patch:'';
  const js=`var SV={};\n${'// local deterministic runtime\n'.repeat(25)}${markup?'':patch}`;
  fs.writeFileSync(path.join(root,'dist/game.js'),js);
  const original=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const html=original.replace('<script src="game.js"></script>',()=>'<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>')
    .replace('</body>',markup+'</body>');
  fs.writeFileSync(path.join(root,'dist/index.html'),html);
};
const ok=()=>({exitCode:0,stdout:'all checks passed',stderr:''});

test('release gate checks architecture and required files before execution',()=>{
  const root=mk();
  try{
    const info=gate.validateCheckout(root);
    assert.equal(info.version,'0.6.0');
    assert.equal(info.root,root);
    fs.unlinkSync(path.join(root,'src/engine.ts'));
    assert.throws(()=>gate.validateCheckout(root),/Missing or unsafe/);
  }finally{clean(root);}
});
test('release gate rejects different project and unexpected module system',()=>{
  const root=mk();
  try{
    fs.writeFileSync(path.join(root,'package.json'),'{"name":"other"}');
    assert.throws(()=>gate.validateCheckout(root),/Not a ShiftVerse/);
    fs.writeFileSync(path.join(root,'package.json'),'{"name":"shiftverse"}');
    fs.writeFileSync(path.join(root,'tsconfig.json'),'{"compilerOptions":{"module":"esnext"},"files":[]}');
    assert.throws(()=>gate.validateCheckout(root),/Unexpected TypeScript/);
  }finally{clean(root);}
});
test('release gate rejects source symlinks without following them',()=>{
  if(process.platform==='win32')return;
  const root=mk();
  try{
    const file=path.join(root,'src/engine.ts');fs.unlinkSync(file);fs.symlinkSync('support.ts',file);
    assert.throws(()=>gate.validateCheckout(root),/unsafe required file/);
  }finally{clean(root);}
});
test('release gate rejects symlinked checkout roots',()=>{
  if(process.platform==='win32')return;
  const root=mk(),link=path.join(os.tmpdir(),`shiftverse-ship-link-${process.pid}`);
  try{
    fs.symlinkSync(root,link);
    assert.throws(()=>gate.validateCheckout(link),/ordinary directory/);
  }finally{try{fs.unlinkSync(link);}catch{}clean(root);}
});
test('local release gate passes successful required checks but never approves shipping',()=>{
  const root=mk();
  try{
    output(root);
    const called=[];
    const result=gate.checkRelease(root,{runner:(program,args,cwd,timeout)=>{
      called.push({program,args,cwd,timeout});return ok();
    }});
    assert.equal(result.passed,true);
    assert.equal(result.shippingApproved,false);
    assert.equal(result.version,'0.6.0');
    assert.equal(called.length,2);
    assert.ok(called.every(c=>c.cwd===root&&c.timeout>0));
    assert.ok(result.build.bytes>500);
    assert.match(result.build.sha256,/^[a-f\d]{64}$/);
    assert.ok(result.checks.some(c=>c.id==='hosted-itch-io'&&c.status==='HUMAN_REQUIRED'));
    assert.ok(result.checks.some(c=>c.id==='real-browser-smoke'&&c.status==='NOT_RUN'));
    assert.match(gate.describe(result),/Hosted verification: REQUIRED/);
  }finally{clean(root);}
});
test('browser suites are required when requested',()=>{
  const root=mk();
  try{
    output(root);
    const observed=[];
    const result=gate.checkRelease(root,{browsers:true,runner:(program,args)=>{
      observed.push({program,args});return ok();
    }});
    assert.equal(result.passed,true);
    assert.equal(result.shippingApproved,false);
    assert.equal(observed.length,5);
    assert.ok(observed.some(c=>c.args.includes('tests/browser-smoke.py')));
    assert.ok(observed.some(c=>c.args.includes('tests/hosted-smoke.py')));
    assert.ok(observed.some(c=>c.args.includes('tests/offline-build-smoke.py')));
  }finally{clean(root);}
});
test('failed unit tests block later commands and no build is certified',()=>{
  const root=mk();
  try{
    output(root);
    let calls=0;
    const report=gate.checkRelease(root,{browsers:true,runner:()=>{
      calls++;return {exitCode:2,stderr:'failing tests',stdout:''};
    }});
    assert.equal(calls,1);
    assert.equal(report.passed,false);
    assert.equal(report.build,null);
    assert.equal(report.checks.find(c=>c.id==='build-and-unit-tests').status,'FAIL');
    assert.equal(report.checks.find(c=>c.id==='deterministic-engine-audit').status,'BLOCKED');
    assert.equal(report.checks.find(c=>c.id==='chromium-browser').status,'BLOCKED');
    assert.match(gate.describe(report),/failing tests/);
  }finally{clean(root);}
});
test('failed determinism audit blocks the browser suites',()=>{
  const root=mk();
  try{
    output(root);
    let call=0;
    const report=gate.checkRelease(root,{browsers:true,runner:()=>++call===2?
      {exitCode:1,stdout:'Replay diverged',stderr:''}:ok()});
    assert.equal(call,2);
    assert.equal(report.passed,false);
    assert.equal(report.checks.find(c=>c.id==='deterministic-engine-audit').status,'FAIL');
  }finally{clean(root);}
});
test('missing built output fails even when all command stubs succeed',()=>{
  const root=mk();
  try{
    const report=gate.checkRelease(root,{runner:ok});
    assert.equal(report.passed,false);
    assert.equal(report.checks.find(c=>c.id==='standalone-html').status,'FAIL');
  }finally{clean(root);}
});
test('offline HTML inspection catches external scripts',()=>{
  const root=mk();
  try{
    output(root,'<script src="https://example.org/game.js"></script>');
    assert.throws(()=>gate.inspectOutput(root),/noExternalScripts/);
  }finally{clean(root);}
});
test('offline HTML inspection checks the canvas and embedded game code',()=>{
  const root=mk();
  try{
    output(root);
    let data=fs.readFileSync(path.join(root,'dist/index.html'),'utf8');
    fs.writeFileSync(path.join(root,'dist/index.html'),data.replace('id="game"','id="other"'));
    assert.throws(()=>gate.inspectOutput(root),/gameCanvas/);
    fs.writeFileSync(path.join(root,'dist/index.html'),data.replace('var SV','var XX'));
    assert.throws(()=>gate.inspectOutput(root),/inlineGame/);
  }finally{clean(root);}
});
test('offline HTML output rejects symlink',()=>{
  if(process.platform==='win32')return;
  const root=mk();
  try{
    output(root);
    const destination=path.join(root,'dist/index.html');
    const sample=fs.readFileSync(destination);fs.unlinkSync(destination);
    fs.writeFileSync(path.join(root,'page.txt'),sample);
    fs.symlinkSync('../page.txt',destination);
    assert.throws(()=>gate.inspectOutput(root),/regular dist/);
  }finally{clean(root);}
});
test('release gate CLI refuses incomplete checkout without writing',()=>{
  const root=mk();
  try{
    fs.unlinkSync(path.join(root,'src/browser.ts'));
    const child=spawnSync(process.execPath,[path.join(__dirname,'../scripts/ship-check.cjs'),root],{encoding:'utf8'});
    assert.notEqual(child.status,0);
    assert.match(child.stderr,/Preflight refused/);
    assert.equal(fs.existsSync(path.join(root,'dist')),false);
  }finally{clean(root);}
});

test('local release gate refuses a symlinked build directory',()=>{
  if(process.platform==='win32')return;
  const root=mk();
  try{
    output(root);
    const original=path.join(root,'dist');
    fs.renameSync(original,path.join(root,'elsewhere'));
    fs.symlinkSync('elsewhere',original);
    assert.throws(()=>gate.inspectOutput(root),/ordinary dist directory/);
  }finally{clean(root);}
});

for(const [label,markup] of [
  ['linked stylesheet','<link rel="stylesheet" href="assets/game.css">'],
  ['remote image','<img src="https://cdn.example.com/hero.png">'],
  ['relative image','<img src="sprites/player.svg">'],
  ['poster artwork','<video poster="poster.jpg"></video>'],
  ['SVG external use','<svg><use xlink:href="sprite.svg#ship"></use></svg>'],
  ['audio element','<audio src="theme.wav"></audio>'],
  ['srcset','<picture><source srcset="mobile.webp"></picture>'],
  ['inline CSS imports','<style>@import url("https://cdn.example.com/game.css");</style>'],
  ['inline CSS resources','<style>body{background-image:url("tiles.svg")}</style>'],
  ['style attribute resources','<div style="background-image:url(/cloud.png)"></div>'],
  ['meta navigation','<meta http-equiv="refresh" content="0;url=https://example.com/">'],
  ['runtime static ES import','<script>import "./another.js";</script>'],
  ['runtime importScripts','<script>importScripts("worker.js");</script>'],
  ['import via dynamic string','<script>const chunk = import("./part.js");</script>'],
]){
  test(`offline inspector rejects ${label}`,()=>{
    const root=mk();
    try{
      output(root);
      const file=path.join(root,'dist/index.html');
      fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('</body>',markup+'</body>'));
      assert.match(gate.inspectEmbeddedResources(fs.readFileSync(path.join(root,'dist/index.html'),'utf8')).join(', '),/./);
      assert.throws(()=>gate.inspectOutput(root),/noExternalResources/);
    }finally{clean(root);}
  });
}
test('offline inspector permits inline data URLs and fragment-only SVG references',()=>{
  const root=mk();
  try{
    output(root);
    const file=path.join(root,'dist/index.html');
    const markup='<img src="data:image/svg+xml,%3Csvg%3E%3C/svg%3E"><svg><use href="#icon"></use></svg>'+
      '<style>body{background-image:url(data:image/png;base64,AAAA)}</style>';
    fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('</body>',markup+'</body>'));
    assert.deepEqual(gate.inspectEmbeddedResources(fs.readFileSync(path.join(root,'dist/index.html'),'utf8')),[]);
    assert.ok(gate.inspectOutput(root).checks.noExternalResources);
  }finally{clean(root);}
});
test('inspector does not misread HTML-like strings in an inline script',()=>{
  const root=mk();
  try{
    output(root,'const fake = \u0060<img src="pretend.png">\u0060;');
    assert.deepEqual(gate.inspectEmbeddedResources(fs.readFileSync(path.join(root,'dist/index.html'),'utf8')),[]);
    assert.ok(gate.inspectOutput(root).checks.noExternalResources);
  }finally{clean(root);}
});

test('invalid freshly built HTML blocks long audits and browser work immediately',()=>{
  const root=mk();
  try{
    output(root,'');
    const outputFile=path.join(root,'dist/index.html');
    fs.appendFileSync(outputFile,'<img src="textures/player.png">');
    const called=[];
    const result=gate.checkRelease(root,{browsers:true,runner:(program,args)=>{
      called.push(args.join(' '));return ok();
    }});
    assert.equal(result.passed,false);
    assert.deepEqual(called,['run check']);
    assert.equal(result.checks.find(c=>c.id==='standalone-html').status,'FAIL');
    assert.equal(result.checks.find(c=>c.id==='deterministic-engine-audit').status,'BLOCKED');
    assert.equal(result.checks.find(c=>c.id==='offline-built-game').status,'BLOCKED');
  }finally{clean(root);}
});

test('srcset is rejected even when an inline data source precedes a remote candidate',()=>{
  const html='<picture><source srcset="data:image/png;base64,AAAA 1x, https://cdn.example/2x.png 2x"></picture>';
  assert.ok(gate.inspectEmbeddedResources(html).includes('source[srcset]'));
});
test('ordinary external metadata links are not loading dependencies',()=>{
  const html='<link rel="canonical" href="https://example.test/game"><link rel="license" href="https://example.test/LICENSE">';
  assert.deepEqual(gate.inspectEmbeddedResources(html),[]);
  assert.deepEqual(gate.inspectEmbeddedResources('<link rel="stylesheet" href="style.css">'),['link[href]']);
});

// Release regression: packaging must not serve a compiled game that predates
// its source tree. Use controlled mtimes rather than sleeping or depending on
// host filesystem timestamp precision.
test('release preflight refuses stale built HTML before running audits',()=>{
  const root=mk();
  try{
    output(root);
    const source=path.join(root,'src/engine.ts');
    const future=new Date(Date.now()+60000);
    fs.utimesSync(source,future,future);
    assert.throws(()=>gate.inspectBuildFreshness(root),/Stale dist\/index.html.*src\/engine.ts/);
    const called=[];
    const report=gate.checkRelease(root,{browsers:true,runner:(program,args)=>{
      called.push(args.join(' '));return ok();
    }});
    assert.equal(report.passed,false);
    assert.deepEqual(called,['run check']);
    assert.equal(report.checks.find(x=>x.id==='standalone-html').status,'FAIL');
    assert.equal(report.checks.find(x=>x.id==='deterministic-engine-audit').status,'BLOCKED');
  }finally{clean(root);}
});
test('freshness check verifies declared TypeScript source files, not only the original three',()=>{
  const root=mk();
  try{
    output(root);
    const config=JSON.parse(fs.readFileSync(path.join(root,'tsconfig.json'),'utf8'));
    config.files.splice(1,0,'src/workshop-extra.ts');
    fs.writeFileSync(path.join(root,'src/workshop-extra.ts'),'// compiled module\n');
    fs.writeFileSync(path.join(root,'tsconfig.json'),JSON.stringify(config));
    const future=new Date(Date.now()+60000);
    fs.utimesSync(path.join(root,'src/workshop-extra.ts'),future,future);
    assert.throws(()=>gate.inspectBuildFreshness(root),/Stale.*workshop-extra/);
    fs.unlinkSync(path.join(root,'src/workshop-extra.ts'));
    assert.throws(()=>gate.inspectBuildFreshness(root),/Missing or unsafe build input/);
  }finally{clean(root);}
});
test('freshness guard refuses symlinked extra build inputs and traversal',()=>{
  const root=mk();
  try{
    output(root);
    const location=path.join(root,'tsconfig.json');
    const config=JSON.parse(fs.readFileSync(location,'utf8'));
    config.files.push('src/../outside.ts');
    fs.writeFileSync(location,JSON.stringify(config));
    assert.throws(()=>gate.inspectBuildFreshness(root),/Unsafe or invalid/);
    config.files.pop();
    if(process.platform!=='win32'){
      fs.symlinkSync('engine.ts',path.join(root,'src/extra.ts'));
      config.files.push('src/extra.ts');
      fs.writeFileSync(location,JSON.stringify(config));
      assert.throws(()=>gate.inspectBuildFreshness(root),/Missing or unsafe build input/);
    }
  }finally{clean(root);}
});
test('freshness guard accepts newly generated build output with no subsequent source edits',()=>{
  const root=mk();
  try{
    output(root);
    const result=gate.inspectBuildFreshness(root);
    assert.equal(result.fresh,true);
    assert.equal(result.inputCount,7);
  }finally{clean(root);}
});
for(const [name,html,expected] of [
  ['external base URL','<base href="https://cdn.example.com/game/">','base[href]'],
  ['external SVG filter','<svg><filter><feImage href="https://cdn.example.com/glow.svg"/></filter></svg>','feimage[href]'],
  ['nested iframe document','<iframe srcdoc="<img src=\'https://cdn.example.com/x.png\'>"></iframe>','iframe[srcdoc]'],
]){
  test(`offline inspector refuses ${name}`,()=>{
    assert.ok(gate.inspectEmbeddedResources(html).includes(expected));
  });
}

test('compiled bundle consistency refuses a changed inline payload',()=>{
  const root=mk();
  try{
    output(root);
    assert.equal(gate.inspectBundleConsistency(root).matched,true);
    const filename=path.join(root,'dist/index.html');
    fs.writeFileSync(filename,fs.readFileSync(filename,'utf8').replace('var SV','var XV'));
    assert.throws(()=>gate.inspectBundleConsistency(root),/does not exactly match/);
  }finally{clean(root);}
});
test('compiled bundle consistency catches a missing game.js',()=>{
  const root=mk();
  try{
    output(root);
    fs.unlinkSync(path.join(root,'dist/game.js'));
    assert.throws(()=>gate.inspectBundleConsistency(root),/Compiled dist\/game.js is missing/);
  }finally{clean(root);}
});

test('script resource audit accepts Workshop import labels, comments and templates',()=>{
  const source=[
    "const label='export-import';",
    'const html='+String.fromCharCode(96)+'<button id="svw-import">Import</button>'+String.fromCharCode(96)+';',
    "// import './not-a-module.js'",
    "const hint=\"import('x')\";",
    'const x=import.meta.url;'
  ].join('\n');
  assert.deepEqual(gate.inspectEmbeddedResources('<script>'+source+'</script>'),[]);
});
for(const source of [
  "import {x} from './x.js';",
  "export {x} from './x.js';",
  "export * from './x.js';",
  "import(path);",
  "self.importScripts('worker.js');",
  "self['importScripts']('worker.js');",
  "import /*comment*/ ('x');"
]){
  test('script resource audit detects '+source,()=>{
    assert.deepEqual(gate.inspectEmbeddedResources('<script>'+source+'</script>'),['script[static-import]']);
  });
}
