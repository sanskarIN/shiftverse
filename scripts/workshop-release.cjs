#!/usr/bin/env node
'use strict';
/** Read-only offline release review for ShiftVerse Workshop JSON.
 * Never publishes, opens a network connection, or changes repository files. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const sources=[
  'verification/contract.ts','src/replay.ts','src/validation.ts','src/connectivity.ts',
  'src/workshop-model.ts','src/workshop-sandbox.ts','src/workshop-diagnostics.ts',
  'src/workshop-accessibility.ts','src/workshop-scenarios.ts','src/workshop-route-finder.ts',
  'src/workshop-diff.ts','src/workshop-release.ts'
];
function parseArgs(argv){
  const args={project:'',evidence:'',json:false,strict:false,help:false};
  for(let i=0;i<argv.length;i++){
    const arg=argv[i];
    if(arg==='--help'||arg==='-h'){args.help=true;continue;}
    if(arg==='--json'){args.json=true;continue;}
    if(arg==='--fail-on-blocker'){args.strict=true;continue;}
    if(arg==='--project'||arg==='--evidence'){
      if(!argv[i+1]||argv[i+1].startsWith('--'))throw new Error(`${arg} requires a filename.`);
      args[arg.slice(2)]=argv[++i];continue;
    }
    throw new Error(`Unknown argument ${arg}.`);
  }
  if(!args.help&&!args.project)throw new Error('--project is required.');
  return args;
}
function readJson(file,max){
  const stat=fs.statSync(file);
  if(!stat.isFile())throw new Error(`Not a regular file: ${file}`);
  if(stat.size>max)throw new Error(`JSON input is larger than ${max} bytes.`);
  const raw=fs.readFileSync(file,'utf8');
  if(Buffer.byteLength(raw,'utf8')>max)throw new Error('JSON bytes exceed input limit.');
  return raw;
}
function compile(){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'shiftverse-release-'));
  try{
    const js=path.join(temp,'release.js');
    execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
      ...sources,'--target','ES2020','--module','none','--strict','--skipLibCheck',
      '--lib','ES2020,DOM','--outFile',js
    ],{cwd:root,stdio:'pipe',timeout:60000});
    const code=fs.readFileSync(js,'utf8');
    const sandbox={};vm.createContext(sandbox);
    vm.runInContext(code,sandbox,{timeout:10000});
    if(!sandbox.SV||typeof sandbox.SV.auditWorkshopRelease!=='function')
      throw new Error('Compiled release reviewer did not initialize.');
    return sandbox.SV;
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
function run(argv){
  const args=parseArgs(argv);
  if(args.help){
    process.stdout.write('Usage: node scripts/workshop-release.cjs --project draft.json [--evidence review.json] [--json] [--fail-on-blocker]\n');
    process.stdout.write('All checks are read-only and offline. Manual playtest evidence is never fabricated.\n');
    return 0;
  }
  const SV=compile();
  const project=SV.decodeWorkshop(readJson(args.project,512*1024));
  const evidence=args.evidence?SV.decodeWorkshopReleaseEvidence(readJson(args.evidence,2*1024*1024)):
    SV.newWorkshopReleaseEvidence(project,0);
  // No shipping Game is loaded in this standalone review: any route remains
  // unverified, never falsely called a witnessed win.
  const report=SV.auditWorkshopRelease(project,evidence);
  process.stdout.write(args.json?JSON.stringify(report,null,2)+'\n':SV.workshopReleaseReportText(report)+'\n');
  if(args.strict&&report.blockers)return 2;
  return 0;
}
if(require.main===module){
  try{process.exitCode=run(process.argv.slice(2));}
  catch(error){process.stderr.write(`Release review failed: ${error.message}\n`);process.exitCode=1;}
}
module.exports={parseArgs,readJson,run,sources};
