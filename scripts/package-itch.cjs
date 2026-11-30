#!/usr/bin/env node
'use strict';
/**
 * Deterministic, offline itch.io HTML5 release bundle.
 *
 * An itch.io HTML5 upload needs index.html at ZIP root. This command bundles
 * only the inspected self-contained build. It deliberately neither tests the
 * game nor signs in, uploads, pushes, tags, or claims submission success.
 */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const {validateCheckout,inspectOutput,inspectBuildFreshness,inspectBundleConsistency}=require('./ship-check.cjs');
const FILE_NAME='index.html';
const ARCHIVE_NAME='shiftverse-itchio.zip';
const MAX_SIZE=8*1024*1024;
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
let table;
function crc32(bytes){
  if(!table){
    table=Array.from({length:256},(_,i)=>{
      let c=i;
      for(let n=0;n<8;n++)c=c&1?0xedb88320^(c>>>1):c>>>1;
      return c>>>0;
    });
  }
  let crc=0xffffffff;
  for(const byte of bytes)crc=table[(crc^byte)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
function makeZip(content){
  if(!Buffer.isBuffer(content)||content.length<500||content.length>MAX_SIZE)
    throw new Error('HTML release content is empty, invalid or too large.');
  const data=zlib.deflateRawSync(content,{level:9});
  const name=Buffer.from(FILE_NAME,'utf8');
  const checksum=crc32(content);
  const local=Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50,0); // local file header
  local.writeUInt16LE(20,4); // minimum unzip version
  local.writeUInt16LE(0x0800,6); // UTF-8 names; no data descriptor
  local.writeUInt16LE(8,8); // DEFLATE
  local.writeUInt16LE(0x21,12); // fixed DOS date: 1980-01-01
  local.writeUInt32LE(checksum,14);
  local.writeUInt32LE(data.length,18);
  local.writeUInt32LE(content.length,22);
  local.writeUInt16LE(name.length,26);
  const central=Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50,0); // central directory file
  central.writeUInt16LE(20,4);
  central.writeUInt16LE(20,6);
  central.writeUInt16LE(0x0800,8);
  central.writeUInt16LE(8,10);
  central.writeUInt16LE(0x21,14); // same fixed DOS date
  central.writeUInt32LE(checksum,16);
  central.writeUInt32LE(data.length,20);
  central.writeUInt32LE(content.length,24);
  central.writeUInt16LE(name.length,28);
  central.writeUInt32LE(0,42);
  const centralOffset=local.length+name.length+data.length;
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0); // end of central directory
  end.writeUInt16LE(1,8);
  end.writeUInt16LE(1,10);
  end.writeUInt32LE(central.length+name.length,12);
  end.writeUInt32LE(centralOffset,16);
  return Buffer.concat([local,name,data,central,name,end]);
}
function checkZip(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<98)throw new Error('ZIP data is incomplete.');
  if(bytes.readUInt32LE(0)!==0x04034b50)throw new Error('Invalid ZIP local entry.');
  const nameSize=bytes.readUInt16LE(26),extraSize=bytes.readUInt16LE(28);
  const name=bytes.subarray(30,30+nameSize).toString('utf8');
  if(name!==FILE_NAME)throw new Error('Archive root entry must be index.html.');
  const compressed=bytes.readUInt32LE(18),size=bytes.readUInt32LE(22),crc=bytes.readUInt32LE(14);
  if(size<500||size>MAX_SIZE||compressed<1||compressed>MAX_SIZE)throw new Error('Invalid ZIP entry size.');
  const start=30+nameSize+extraSize,end=start+compressed;
  if(end>bytes.length-68)throw new Error('ZIP compressed data is truncated.');
  const content=zlib.inflateRawSync(bytes.subarray(start,end),{maxOutputLength:MAX_SIZE+1});
  if(content.length!==size||crc32(content)!==crc)throw new Error('ZIP checksum or size differs.');
  const centralOffset=end;
  if(bytes.length-centralOffset<68||bytes.readUInt32LE(centralOffset)!==0x02014b50)
    throw new Error('ZIP central directory is missing.');
  const centralNameLength=bytes.readUInt16LE(centralOffset+28);
  const centralExtra=bytes.readUInt16LE(centralOffset+30);
  const centralComment=bytes.readUInt16LE(centralOffset+32);
  const endOffset=centralOffset+46+centralNameLength+centralExtra+centralComment;
  if(endOffset+22!==bytes.length||bytes.readUInt32LE(endOffset)!==0x06054b50)
    throw new Error('ZIP must contain exactly one entry and no trailing bytes.');
  if(bytes.readUInt16LE(endOffset+8)!==1||bytes.readUInt16LE(endOffset+10)!==1||
    bytes.readUInt16LE(endOffset+20)!==0||bytes.readUInt32LE(endOffset+12)!==endOffset-centralOffset||
    bytes.readUInt32LE(endOffset+16)!==centralOffset)
    throw new Error('ZIP directory footer is inconsistent.');
  if(bytes.readUInt16LE(6)!==bytes.readUInt16LE(centralOffset+8)||
    bytes.readUInt16LE(8)!==8||bytes.readUInt16LE(centralOffset+10)!==8||
    bytes.readUInt16LE(10)!==bytes.readUInt16LE(centralOffset+12)||
    bytes.readUInt16LE(12)!==bytes.readUInt16LE(centralOffset+14)||
    bytes.readUInt32LE(centralOffset+16)!==crc||
    bytes.readUInt32LE(centralOffset+20)!==compressed||
    bytes.readUInt32LE(centralOffset+24)!==size||
    bytes.readUInt32LE(centralOffset+42)!==0||
    bytes.readUInt16LE(centralOffset+34)!==0||
    centralExtra!==0||centralComment!==0||
    centralNameLength!==nameSize||
    !bytes.subarray(centralOffset+46,centralOffset+46+centralNameLength).equals(bytes.subarray(30,30+nameSize)))
    throw new Error('ZIP central entry disagrees with the local entry.');
  return {file:FILE_NAME,bytes:content.length,sha256:sha256(content),crc32:crc.toString(16).padStart(8,'0')};
}
function createPackage(checkout,options={}){
  const {root}=validateCheckout(checkout);
  const inspected=inspectOutput(root);
  inspectBuildFreshness(root);
  inspectBundleConsistency(root);
  const input=fs.readFileSync(path.join(root,'dist',FILE_NAME));
  if(sha256(input)!==inspected.sha256)throw new Error('Build changed during inspection.');
  const archive=makeZip(input);
  const verified=checkZip(archive);
  if(verified.sha256!==inspected.sha256)throw new Error('ZIP roundtrip differs from HTML build.');
  const output=path.join(root,'dist',ARCHIVE_NAME);
  const existing=fs.lstatSync(output,{throwIfNoEntry:false});
  if(existing){
    if(!existing.isFile()||existing.isSymbolicLink())throw new Error('Archive output is not a regular file.');
    const old=fs.readFileSync(output);
    if(!options.replace&&sha256(old)!==sha256(archive))
      throw new Error('An existing, different release ZIP would be overwritten. Pass --replace after review.');
  }
  if(!options.dryRun&&(!existing||sha256(fs.readFileSync(output))!==sha256(archive))){
    const temp=path.join(root,'dist',`.shiftverse-zip-${process.pid}.tmp`);
    try{
      fs.writeFileSync(temp,archive,{flag:'wx'});
      fs.renameSync(temp,output);
    }finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
  }
  return {output,created:!options.dryRun,archiveBytes:archive.length,archiveSha256:sha256(archive),
    htmlSha256:inspected.sha256,entry:FILE_NAME,entryBytes:verified.bytes,
    note:'Local archive only; run full tests and manually verify hosted itch.io gameplay before submitting.'};
}
function main(args){
  if(args.includes('--help')){
    console.log('Usage: node scripts/package-itch.cjs [CHECKOUT] [--dry-run] [--replace] [--json]');return 0;
  }
  const checkout=args.find(arg=>!arg.startsWith('--'))||path.resolve(__dirname,'..');
  try{
    const result=createPackage(checkout,{replace:args.includes('--replace'),dryRun:args.includes('--dry-run')});
    process.stdout.write(args.includes('--json')?JSON.stringify(result,null,2)+'\n':
      `ShiftVerse itch.io ZIP ${result.created?'prepared':'previewed'} locally: ${result.output}\n`+
      `Single root entry: ${result.entry} · ${result.archiveBytes} ZIP bytes\n`+
      `ZIP SHA-256: ${result.archiveSha256}\n${result.note}\n`);
    return 0;
  }catch(error){process.stderr.write(`Local ZIP packaging refused: ${error.message}\n`);return 1;}
}
if(require.main===module)process.exitCode=main(process.argv.slice(2));
module.exports={crc32,makeZip,checkZip,createPackage,main};
