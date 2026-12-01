#!/usr/bin/env node
'use strict';
/**
 * Local release preflight for ShiftVerse — Beyond Reality.
 *
 * Builds and verifies a developer-owned checkout only. It never publishes,
 * commits, creates a branch, posts to an issue, or contacts GitHub. Browsers
 * are opt-in because a local Chromium result is not hosted-game evidence.
 */
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const ts=require('typescript');
const {spawnSync}=require('node:child_process');
const BUILD_BUDGET=8*1024*1024;
const MAX_LOG=12000;
const MIN_NODE=22;
const REQUIRED=['package.json','tsconfig.json','index.html','src/engine.ts','src/support.ts','src/browser.ts','tests/game.test.cjs','scripts/build.cjs'];
const HAZARDOUS_PATH=/[\r\n\0]/;
function validateCheckout(input){
  if(typeof input!=='string'||!input||HAZARDOUS_PATH.test(input))throw new Error('Invalid checkout path.');
  const root=path.resolve(input),stat=fs.lstatSync(root,{throwIfNoEntry:false});
  if(!stat?.isDirectory()||stat.isSymbolicLink())throw new Error('Checkout root must be an ordinary directory.');
  for(const relative of REQUIRED){
    let current=root;
    for(const part of relative.split('/')){
      current=path.join(current,part);
      const info=fs.lstatSync(current,{throwIfNoEntry:false});
      if(!info||info.isSymbolicLink())throw new Error(`Missing or unsafe required file: ${relative}`);
    }
    if(!fs.statSync(current).isFile())throw new Error(`Not a regular file: ${relative}`);
  }
  let manifest,tsconfig;
  try{manifest=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));}
  catch{throw new Error('Invalid package.json.');}
  if(manifest?.name!=='shiftverse')throw new Error('Not a ShiftVerse project.');
  try{tsconfig=JSON.parse(fs.readFileSync(path.join(root,'tsconfig.json'),'utf8'));}
  catch{throw new Error('Invalid tsconfig.json.');}
  if(tsconfig.compilerOptions?.module!=='none'||!Array.isArray(tsconfig.files)||
     !['src/engine.ts','src/support.ts','src/browser.ts'].every(item=>tsconfig.files.includes(item)))
    throw new Error('Unexpected TypeScript architecture.');
  return {root,version:typeof manifest.version==='string'?manifest.version:'unknown',tsconfig};
}
function sha256(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
/** Inspect actual JavaScript syntax, not comments, strings or HTML templates. */
function hasScriptImport(source){
  const file=ts.createSourceFile('embedded.js',source,ts.ScriptTarget.Latest,false,ts.ScriptKind.JS);
  function visit(node){
    if(ts.isImportDeclaration(node)||
       ts.isExportDeclaration(node)&&!!node.moduleSpecifier||
       ts.isImportEqualsDeclaration(node)&&ts.isExternalModuleReference(node.moduleReference))return true;
    if(ts.isCallExpression(node)){
      const callee=node.expression;
      if(callee.kind===ts.SyntaxKind.ImportKeyword||
         ts.isIdentifier(callee)&&callee.text==='importScripts'||
         ts.isPropertyAccessExpression(callee)&&callee.name.text==='importScripts'||
         ts.isElementAccessExpression(callee)&&ts.isStringLiteral(callee.argumentExpression)&&callee.argumentExpression.text==='importScripts')return true;
    }
    return !!ts.forEachChild(node,child=>visit(child)||undefined);
  }
  return visit(file);
}

/**
 * Report resource references that make a purported single-file HTML5 game
 * depend on additional files. This is a static safety net, not a guarantee
 * that arbitrary JavaScript will not issue network requests at runtime.
 */
function inspectEmbeddedResources(html){
  const findings=[];
  const attribute=(source,name)=>{
    const rx=new RegExp("(?:^|\\s)"+name+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>]+))","i");
    const match=rx.exec(source);
    return match?(match[1]??match[2]??match[3]).trim():null;
  };
  const allowedInline=(url)=>/^(?:data:|#)/i.test(url.trim());
  // Avoid interpreting JSX/HTML text inside a JavaScript string as an HTML tag.
  const markup=html.replace(/<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi,(_full,attrs)=>`<script ${attrs}></script>`);
  const resourceTags=new Set(['script','link','img','audio','video','source','track','iframe','object','embed','image','feimage','use','input','base']);
  const tags=/<([a-z][\w:-]*)\b([^>]*)>/gi;
  let tag;
  while((tag=tags.exec(markup))){
    const name=tag[1].toLowerCase(),attrs=tag[2];
    if(resourceTags.has(name)){
      const linkRelation=attribute(attrs,'rel')??'';
      // Canonical, author and license metadata do not load another file.
      const linkLoadsResource=!linkRelation||/\b(?:stylesheet|icon|preload|prefetch|preconnect|dns-prefetch|modulepreload|manifest|apple-touch-icon|mask-icon)\b/i.test(linkRelation);
      const keys=name==='link'?(linkLoadsResource?['href']:[]):name==='object'?['data']:name==='base'?['href']:['src','srcset'];
      if(name==='video')keys.push('poster');
      if(name==='image'||name==='use'||name==='feimage')keys.push('href','xlink:href');
      // A nested document can load remote resources that this scanner cannot
      // inspect. It is not needed by the single-file ShiftVerse build.
      if(name==='iframe'&&/(?:^|\s)srcdoc\s*=/i.test(attrs))findings.push('iframe[srcdoc]');
      for(const key of keys){
        const value=attribute(attrs,key);
        // Parsing srcset with data: commas safely requires a dedicated URL
        // parser. Single-file builds do not need srcset, so reject it.
        if(value!==null&&value&&(key==='srcset'||!allowedInline(value)))findings.push(`${name}[${key}]`);
      }
    }
    const style=attribute(attrs,'style');
    if(style&&(/@import\b/i.test(style)||/url\(\s*(['"]?)(?!\s*(?:data:|#))[^)]+\)/i.test(style)))
      findings.push(`${name}[style]`);
    if(name==='meta'&&/^refresh$/i.test(attribute(attrs,'http-equiv')??'')&&
      /(?:^|;)\s*url\s*=/i.test(attribute(attrs,'content')??''))findings.push('meta[refresh]');
  }
  for(const match of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)){
    if(/@import\b/i.test(match[1])||/url\(\s*(['"]?)(?!\s*(?:data:|#))[^)]+\)/i.test(match[1]))
      findings.push('style[external-reference]');
  }
  // Static ES module imports require a separate file. Other network APIs
  // (fetch/WebSocket/dynamic URLs) must be checked by browser network audits.
  for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)){
    if(hasScriptImport(match[1]))
      findings.push('script[static-import]');
  }
  return [...new Set(findings)];
}
function inspectOutput(root){
  const directory=path.join(root,'dist');
  const folder=fs.lstatSync(directory,{throwIfNoEntry:false});
  if(!folder||!folder.isDirectory()||folder.isSymbolicLink())
    throw new Error('Build output directory must be an ordinary dist directory.');
  const target=path.join(directory,'index.html');
  const file=fs.lstatSync(target,{throwIfNoEntry:false});
  if(!file||!file.isFile()||file.isSymbolicLink())throw new Error('Build did not produce a regular dist/index.html.');
  if(file.size<500||file.size>BUILD_BUDGET)throw new Error(`Build size is outside the 500-byte to ${BUILD_BUDGET}-byte budget.`);
  const bytes=fs.readFileSync(target),html=bytes.toString('utf8');
  const checks={
    html5:/<!doctype html>/i.test(html),
    gameCanvas:/<canvas\b[^>]*\bid=["']game["']/i.test(html),
    inlineGame:/<script\b[^>]*>[\s\S]*?\b(?:SV|ShiftVerse)\b[\s\S]*?<\/script>/i.test(html),
    noExternalScripts:!/<script\b[^>]*\bsrc\s*=/i.test(html),
    noExternalResources:inspectEmbeddedResources(html).length===0,
    noSourceMap:!/<script\b[^>]*sourceMappingURL/i.test(html),
  };
  const errors=Object.entries(checks).filter(([,ok])=>!ok).map(([name])=>name);
  if(errors.length){
    const references=inspectEmbeddedResources(html);
    throw new Error(`Built HTML failed offline checks: ${errors.join(', ')}`+
      (references.length?` (unsafe resource references: ${references.join(', ')})`:''));
  }
  return {bytes:file.size,sha256:sha256(bytes),checks};
}
/** Refuse a release bundle whose compiled HTML is older than an input file.
 * File timestamps are a conservative freshness screen, not a reproducible
 * build proof; the actual game must still pass the tests and browser checks.
 */
function inspectBuildFreshness(checkout){
  const {root,tsconfig}=validateCheckout(checkout);
  const inputs=['index.html','package.json','tsconfig.json','scripts/build.cjs',...tsconfig.files];
  const built=path.join(root,'dist','index.html');
  const buildStat=fs.lstatSync(built,{throwIfNoEntry:false});
  if(!buildStat?.isFile()||buildStat.isSymbolicLink())
    throw new Error('Cannot check freshness: dist/index.html is missing or unsafe.');
  let newest={path:'',mtimeMs:-Infinity};
  for(const relative of inputs){
    if(typeof relative!=='string'||!/^src\/[A-Za-z0-9._/-]+\.ts$/.test(relative)&&
       !['index.html','package.json','tsconfig.json','scripts/build.cjs'].includes(relative)||
       relative.split('/').some(part=>part==='..'||part==='.'||!part))
      throw new Error(`Unsafe or invalid TypeScript build input: ${String(relative)}`);
    let current=root;
    const parts=relative.split('/');
    for(let i=0;i<parts.length;i++){
      current=path.join(current,parts[i]);
      const stat=fs.lstatSync(current,{throwIfNoEntry:false});
      if(!stat||stat.isSymbolicLink()||i===parts.length-1&&!stat.isFile()||
         i<parts.length-1&&!stat.isDirectory())
        throw new Error(`Missing or unsafe build input: ${relative}`);
    }
    const mtimeMs=fs.statSync(current).mtimeMs;
    if(mtimeMs>newest.mtimeMs)newest={path:relative,mtimeMs};
  }
  // 1 ms tolerance avoids filesystem timestamp rounding differences.
  if(newest.mtimeMs>buildStat.mtimeMs+1)
    throw new Error(`Stale dist/index.html: ${newest.path} changed after the build. Run npm run check before packaging.`);
  return {fresh:true,latestInput:newest.path,inputCount:inputs.length};
}
/** Validate the exact build recipe used by scripts/build.cjs. Prevents a
 * stale or edited HTML game from being paired with an unrelated game.js even
 * when timestamps happen to match. This is a byte-for-byte consistency check,
 * not a substitute for rerunning TypeScript and the actual game tests.
 */
function inspectBundleConsistency(checkout){
  const {root}=validateCheckout(checkout);
  const original=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const placeholder='<script src="game.js"></script>';
  if(original.split(placeholder).length!==2)
    throw new Error('Source index.html must contain exactly one build script placeholder.');
  const filename=path.join(root,'dist','game.js');
  const info=fs.lstatSync(filename,{throwIfNoEntry:false});
  if(!info||!info.isFile()||info.isSymbolicLink()||info.size<1||info.size>BUILD_BUDGET)
    throw new Error('Compiled dist/game.js is missing, unsafe or outside the build budget.');
  const js=fs.readFileSync(filename,'utf8');
  const expected=original.replace(placeholder,()=>'<script>\n'+js.replace(/<\/script/gi,'<\\/script')+'\n</script>');
  const actual=fs.readFileSync(path.join(root,'dist','index.html'),'utf8');
  if(expected!==actual)throw new Error('Built HTML does not exactly match index.html with the compiled dist/game.js embedded. Rebuild before packaging.');
  return {matched:true,compiledBytes:info.size,compiledSha256:sha256(Buffer.from(js,'utf8'))};
}
function realRunner(program,args,cwd,timeout){
  const child=spawnSync(program,args,{cwd,timeout,encoding:'utf8',maxBuffer:4*1024*1024,
    shell:process.platform==='win32',env:{...process.env,CI:'true'}});
  const stdout=(child.stdout||'').slice(-MAX_LOG),stderr=(child.stderr||'').slice(-MAX_LOG);
  return {exitCode:typeof child.status==='number'?child.status:1,stdout,stderr,
    error:child.error?.message||null,signal:child.signal||null};
}
function plannedSteps(options){
  const steps=[
    {id:'build-and-unit-tests',program:process.platform==='win32'?'npm.cmd':'npm',args:['run','check'],timeout:240000,required:true},
    {id:'deterministic-engine-audit',program:process.execPath,args:['scripts/release-audit.cjs','--runs','8','--frames','1200'],timeout:180000,required:true},
  ];
  if(options.browsers){
    const python=process.platform==='win32'?'python':'python3';
    steps.push({id:'chromium-browser',program:python,args:['tests/browser-smoke.py'],timeout:150000,required:true});
    steps.push({id:'storage-and-navigation',program:python,args:['tests/hosted-smoke.py'],timeout:150000,required:true});
    steps.push({id:'offline-built-game',program:python,args:['tests/offline-build-smoke.py'],timeout:90000,required:true});
  }
  return steps;
}
function checkRelease(checkout,options={}){
  const run=options.runner||realRunner;
  const started=new Date().toISOString();
  const {root,version}=validateCheckout(checkout);
  const checks=[];
  const record=(id,status,detail)=>checks.push({id,status,detail});
  let pendingFailure=false;
  if(Number(process.versions.node.split('.')[0])<MIN_NODE){
    record('node-version','FAIL',`Node.js ${MIN_NODE}+ required`);pendingFailure=true;
  }else record('node-version','PASS',`Node.js ${process.versions.node}`);
  let build=null,buildInspected=false;
  for(const step of plannedSteps(options)){
    if(pendingFailure){record(step.id,'BLOCKED','A previous required check failed.');continue;}
    const result=run(step.program,step.args,root,step.timeout);
    if(!result||result.exitCode!==0){
      pendingFailure=true;
      record(step.id,'FAIL',{
        exitCode:result?.exitCode??1,error:result?.error??null,
        signal:result?.signal??null,stdout:result?.stdout||'',stderr:result?.stderr||''});
    }else record(step.id,'PASS',{exitCode:0,stdout:result.stdout||'',stderr:result.stderr||''});
    // Avoid spending minutes on audits/browsers when the freshly built output
    // already fails the offline, size or resource-dependency checks.
    if(step.id==='build-and-unit-tests'&&!pendingFailure){
      buildInspected=true;
      try{build=inspectOutput(root);const freshness=inspectBuildFreshness(root);const consistency=inspectBundleConsistency(root);record('standalone-html','PASS',{...build,freshness,consistency});}
      catch(error){pendingFailure=true;record('standalone-html','FAIL',error.message);}
    }
  }
  if(!buildInspected)record('standalone-html','BLOCKED','Build/test stage did not finish successfully.');
  if(!options.browsers)record('real-browser-smoke','NOT_RUN','Run with --browsers to require local browser checks.');
  record('hosted-itch-io','HUMAN_REQUIRED','The actual hosted itch.io build has not been verified by this local command.');
  record('manual-playthrough','HUMAN_REQUIRED','A human needs to play all ten rooms and review accessibility before publishing.');
  const passed=!pendingFailure;
  return {project:'ShiftVerse — Beyond Reality',version,checkout:root,started,finished:new Date().toISOString(),
    passed,scope:options.browsers?'local-build-tests-audit-and-browser':'local-build-tests-and-audit',
    shippingApproved:false,build,checks,
    note:'Local preflight only. PASS is not hosted verification or permission to publish.'};
}
function describe(result){
  const lines=[`ShiftVerse local release preflight: ${result.passed?'PASS':'FAIL'}`,
    `Project version: ${result.version} · Hosted verification: REQUIRED`];
  for(const check of result.checks){
    lines.push(`  ${check.status.padEnd(15)} ${check.id}`);
    if(check.status==='FAIL')lines.push(`    ${typeof check.detail==='string'?check.detail:JSON.stringify(check.detail).slice(-1200)}`);
  }
  if(result.build)lines.push(`Built file: ${result.build.bytes} bytes; SHA-256 ${result.build.sha256}`);
  return lines.join('\n')+'\n';
}
function main(args){
  if(args.includes('--help')){
    process.stdout.write('Usage: node scripts/ship-check.cjs [CHECKOUT] [--browsers] [--json]\n');return 0;
  }
  const checkout=args.find(arg=>!arg.startsWith('--'))||path.resolve(__dirname,'..');
  try{
    const report=checkRelease(checkout,{browsers:args.includes('--browsers')});
    process.stdout.write(args.includes('--json')?JSON.stringify(report,null,2)+'\n':describe(report));
    return report.passed?0:1;
  }catch(error){
    process.stderr.write(`Preflight refused: ${error.message}\n`);return 1;
  }
}
if(require.main===module)process.exitCode=main(process.argv.slice(2));
module.exports={validateCheckout,inspectOutput,inspectEmbeddedResources,inspectBuildFreshness,inspectBundleConsistency,plannedSteps,checkRelease,describe,main};
