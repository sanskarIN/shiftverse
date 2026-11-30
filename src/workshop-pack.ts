namespace SV {
  export const WORKSHOP_PACK_FORMAT='shiftverse-workshop-pack';
  export const WORKSHOP_PACK_SCHEMA=1;
  export const WORKSHOP_PACK_MAX_BYTES=1024*1024;
  export type WorkshopPackCredit={name:string;role:'creator'|'level-design'|'programming'|'art'|'audio'|'testing'|'tool-assistance';note?:string};
  export type WorkshopPackMetadata={title:string;summary:string;author:string;license:string;
    version:string;language:string;created:number;credits:WorkshopPackCredit[];
    acknowledgments:string[];externalAssets:boolean;assisted:boolean;disclosure:string;sourceUrl?:string};
  export type WorkshopPackChallenge={roomId:string;rule:WorkshopChallengeRule};
  export type WorkshopPackScript={roomId:string;script:WorkshopScript};
  export type WorkshopPack={format:typeof WORKSHOP_PACK_FORMAT;schema:1;metadata:WorkshopPackMetadata;
    project:WorkshopProject;challenges:WorkshopPackChallenge[];scripts:WorkshopPackScript[];
    integrity:{algorithm:'fnv1a32';payload:string}};
  export type WorkshopPackOptions={metadata?:Partial<WorkshopPackMetadata>;
    challenges?:readonly WorkshopPackChallenge[];scripts?:readonly WorkshopPackScript[]};
  export type WorkshopPackReview={title:string;rooms:number;objects:number;challengeCount:number;
    scriptCount:number;scriptFrames:number;credits:WorkshopPackCredit[];warnings:string[];
    errors:string[];ready:boolean;disclosure:string;summary:string};
  export type WorkshopPackMergePlan={merged:WorkshopProject;roomIdMap:Record<string,string>;
    importedRooms:number;skippedRooms:number;conflicts:string[];
    challenges:WorkshopPackChallenge[];scripts:WorkshopPackScript[]};
  const wpackCopy=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
  const wpackPlain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const wpackText=(value:unknown,max:number,empty=false):value is string=>typeof value==='string'&&
    value.length<=max&&(empty||value.trim().length>0)&&!/[\u0000-\u001f\u007f]/.test(value);
  const wpackInt=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
  const wpackUtf8=(text:string)=>{let bytes=0;for(const ch of text){const cp=ch.codePointAt(0)!;
    bytes+=cp<128?1:cp<2048?2:cp<65536?3:4;}return bytes;};
  /** File consistency check only; this is NOT a signature or authorship proof. */
  const wpackFNV=(raw:string)=>{
    let h=2166136261;
    for(const code of raw){const n=code.codePointAt(0)!;
      for(const byte of n<128?[n]:n<2048?[0xc0|(n>>6),0x80|(n&63)]:
        n<65536?[0xe0|(n>>12),0x80|((n>>6)&63),0x80|(n&63)]:
        [0xf0|(n>>18),0x80|((n>>12)&63),0x80|((n>>6)&63),0x80|(n&63)]){
        h=Math.imul(h^byte,16777619)>>>0;
      }
    }
    return h.toString(16).padStart(8,'0');
  };
  function wpackMetadata(raw:unknown):WorkshopPackMetadata {
    if(!wpackPlain(raw))throw new Error('Puzzle pack metadata must be an object.');
    const {title,summary,author,license,version,language,created,credits,acknowledgments}=raw;
    if(!wpackText(title,100)||!wpackText(summary,2000)||!wpackText(author,100)||
      !wpackText(license,80)||!wpackText(version,32)||!wpackText(language,32)||
      !wpackInt(created,0,Number.MAX_SAFE_INTEGER))throw new Error('Puzzle pack identity metadata is invalid.');
    if(!/^[A-Za-z0-9._+-]{1,32}$/.test(version as string))throw new Error('Pack version must be a simple identifier.');
    if(!Array.isArray(credits)||credits.length<1||credits.length>30)
      throw new Error('Each pack requires 1–30 acknowledged contributor credits.');
    const roles=['creator','level-design','programming','art','audio','testing','tool-assistance'];
    const validCredits:WorkshopPackCredit[]=[];
    for(const item of credits){
      if(!wpackPlain(item)||!wpackText(item.name,100)||!roles.includes(item.role as string)||
        item.note!==undefined&&!wpackText(item.note,400,true))throw new Error('Contributor credit is invalid.');
      validCredits.push({name:item.name as string,role:item.role as WorkshopPackCredit['role'],
        ...(item.note!==undefined?{note:item.note as string}:{})});
    }
    if(!validCredits.some(c=>c.role==='creator'))throw new Error('Each pack must credit its creator.');
    if(!Array.isArray(acknowledgments)||acknowledgments.length>25||
      acknowledgments.some(s=>!wpackText(s,200)))throw new Error('Pack acknowledgments are malformed.');
    if(typeof raw.externalAssets!=='boolean'||typeof raw.assisted!=='boolean'||
      !wpackText(raw.disclosure,1200,raw.assisted===false))throw new Error('Asset and assistance disclosures are required.');
    if(raw.assisted&&!(raw.disclosure as string).trim())throw new Error('Assisted work requires a disclosure description.');
    if(raw.sourceUrl!==undefined&&(!wpackText(raw.sourceUrl,400)||
      !/^https:\/\/[^\s]+$/i.test(raw.sourceUrl as string)))throw new Error('Source URL must be bounded HTTPS.');
    return {title:title as string,summary:summary as string,author:author as string,
      license:license as string,version:version as string,language:language as string,
      created:created as number,credits:validCredits,acknowledgments:[...(acknowledgments as string[])],
      externalAssets:raw.externalAssets as boolean,assisted:raw.assisted as boolean,
      disclosure:raw.disclosure as string,
      ...(raw.sourceUrl!==undefined?{sourceUrl:raw.sourceUrl as string}:{})};
  }
  function wpackAttachments(project:WorkshopProject,attachments:unknown,
    kind:'challenges'|'scripts'):(WorkshopPackChallenge|WorkshopPackScript)[] {
    if(!Array.isArray(attachments)||attachments.length>60)throw new Error(`Pack ${kind} must be a bounded array.`);
    const ids=new Set(project.rooms.map(r=>r.id)),seen=new Set<string>();
    const results:(WorkshopPackChallenge|WorkshopPackScript)[]=[];
    for(const entry of attachments){
      if(!wpackPlain(entry)||typeof entry.roomId!=='string'||!ids.has(entry.roomId))
        throw new Error(`Pack ${kind} references an unknown room.`);
      const roomId=entry.roomId;
      if(kind==='challenges'){
        const rule=validateWorkshopChallenge(entry.rule),key=`${roomId}/${rule.id}`;
        if(seen.has(key))throw new Error('Pack contains a duplicate room challenge.');
        seen.add(key);
        const room=project.rooms.find(r=>r.id===roomId)!.room;
        if(rule.requireEcho&&!room.plates?.length)
          throw new Error('Pack echo challenge references a room without an echo plate.');
        results.push({roomId,rule});
      }else{
        const script=validateWorkshopScript(entry.script);
        if(script.roomName&&script.roomName!==project.rooms.find(r=>r.id===roomId)!.room.name)
          throw new Error('Pack script targets a different room name.');
        const key=`${roomId}/${script.name}`;
        if(seen.has(key))throw new Error('Pack contains duplicate script names within a room.');
        seen.add(key);
        if(compileWorkshopScript(script).maxFrames>120*60*20)
          throw new Error('Script exceeds pack playtest frame limit.');
        results.push({roomId,script});
      }
    }
    return results;
  }
  function wpackBody(project:WorkshopProject,metadata:WorkshopPackMetadata,
    challenges:WorkshopPackChallenge[],scripts:WorkshopPackScript[]){
    return {metadata,project,challenges,scripts};
  }
  const wpackPayload=(body:ReturnType<typeof wpackBody>)=>JSON.stringify(body);
  function wpackBuild(body:ReturnType<typeof wpackBody>):WorkshopPack{
    return {format:WORKSHOP_PACK_FORMAT,schema:WORKSHOP_PACK_SCHEMA,...wpackCopy(body),
      integrity:{algorithm:'fnv1a32',payload:wpackFNV(wpackPayload(body))}};
  }
  export function createWorkshopPack(project:WorkshopProject,options:WorkshopPackOptions={}):WorkshopPack {
    const result=validateWorkshop(project);
    if(!result.ok)throw new Error('Cannot bundle a project with invalid room geometry.');
    const metadata=wpackMetadata({title:project.name,summary:project.description,
      author:'Unspecified author',license:'MIT',version:'1.0.0',language:'en',
      created:project.created,credits:[{name:'Unspecified author',role:'creator'}],
      acknowledgments:[],externalAssets:false,assisted:true,
      disclosure:'Review and disclose actual AI/tool assistance before publishing.',...options.metadata});
    const challenges=wpackAttachments(project,options.challenges??[],'challenges') as WorkshopPackChallenge[];
    const scripts=wpackAttachments(project,options.scripts??[],'scripts') as WorkshopPackScript[];
    const encoded=wpackBuild(wpackBody(wpackCopy(project),metadata,challenges,scripts));
    if(wpackUtf8(JSON.stringify(encoded))>WORKSHOP_PACK_MAX_BYTES)throw new Error('Pack exceeds the 1 MiB limit.');
    return encoded;
  }
  /** Revalidates every nested document before checking accidental corruption. */
  export function decodeWorkshopPack(raw:string):WorkshopPack {
    if(typeof raw!=='string'||raw.length===0||wpackUtf8(raw)>WORKSHOP_PACK_MAX_BYTES)
      throw new Error('Pack is empty or exceeds the 1 MiB limit.');
    let parsed:unknown;try{parsed=JSON.parse(raw);}catch{throw new Error('Pack is not valid JSON.');}
    if(!wpackPlain(parsed)||parsed.format!==WORKSHOP_PACK_FORMAT||parsed.schema!==WORKSHOP_PACK_SCHEMA||
      !wpackPlain(parsed.integrity)||parsed.integrity.algorithm!=='fnv1a32'||
      typeof parsed.integrity.payload!=='string'||!/^[a-f0-9]{8}$/.test(parsed.integrity.payload))
      throw new Error('Unrecognized or unversioned puzzle pack.');
    const project=decodeWorkshop(JSON.stringify(parsed.project));
    const metadata=wpackMetadata(parsed.metadata);
    const challenges=wpackAttachments(project,parsed.challenges,'challenges') as WorkshopPackChallenge[];
    const scripts=wpackAttachments(project,parsed.scripts,'scripts') as WorkshopPackScript[];
    const body=wpackBody(project,metadata,challenges,scripts);
    if(wpackFNV(wpackPayload(body))!==parsed.integrity.payload)
      throw new Error('Pack checksum differs from its contents; do not import altered files.');
    return wpackBuild(body);
  }
  export function encodeWorkshopPack(pack:WorkshopPack):string {
    return JSON.stringify(decodeWorkshopPack(JSON.stringify(pack)),null,2)+'\n';
  }
  export function reviewWorkshopPack(pack:WorkshopPack):WorkshopPackReview {
    const copy=decodeWorkshopPack(JSON.stringify(pack)),warnings:string[]=[],errors:string[]=[];
    for(const revision of copy.project.rooms){
      const room=revision.room;
      if(!room.shards.length)warnings.push(`${revision.title}: no collectible fragments; check intended exit condition.`);
      if(room.machines.some(m=>m.kind==='laser'))warnings.push(`${revision.title}: machine timing needs human verification.`);
      if((room.gates?.length??0)>(room.relays?.length??0)+(room.plates?.length??0))
        warnings.push(`${revision.title}: multiple gates share dependencies; inspect intended ordering.`);
    }
    if(copy.metadata.externalAssets)warnings.push('External assets need independent license review.');
    if(copy.metadata.assisted)warnings.push('Retain accurate AI/tool assistance disclosure on the jam page.');
    if(copy.metadata.author==='Unspecified author')warnings.push('Supply the actual creator before publishing.');
    if(copy.metadata.disclosure.includes('Review and disclose'))
      warnings.push('Replace the provisional assistance disclosure before release.');
    const scriptFrames=copy.scripts.reduce((total,e)=>total+compileWorkshopScript(e.script).maxFrames,0);
    if(scriptFrames>120*60*60)warnings.push('Combined scripted test budget exceeds one hour; run separately.');
    const count=validateWorkshop(copy.project).objectCount;
    const summary=`${copy.metadata.title}: ${copy.project.rooms.length} rooms, ${count} geometry objects, `+
      `${copy.challenges.length} challenge rules and ${copy.scripts.length} playtest scripts. `+
      'Checksum confirms file consistency only, not authorship or solvability.';
    return {title:copy.metadata.title,rooms:copy.project.rooms.length,objects:count,
      challengeCount:copy.challenges.length,scriptCount:copy.scripts.length,scriptFrames,
      credits:wpackCopy(copy.metadata.credits),warnings,errors,ready:errors.length===0,
      disclosure:copy.metadata.disclosure,summary};
  }
  export function workshopPackReviewText(report:WorkshopPackReview):string{
    return [report.summary,`Contributor credits: ${report.credits.map(c=>`${c.name} (${c.role})`).join(', ')}`,
      `Tool/AI disclosure: ${report.disclosure}`,
      ...report.warnings.map(w=>'Review: '+w),...report.errors.map(e=>'Error: '+e)].join('\n');
  }
  /** Non-mutating merge preview; callers must explicitly approve replacement/append. */
  export function planWorkshopPackMerge(existing:WorkshopProject,pack:WorkshopPack,
    strategy:'append'|'replace'='append'):WorkshopPackMergePlan {
    if(!validateWorkshop(existing).ok)throw new Error('Merge target is an invalid workshop project.');
    const imported=decodeWorkshopPack(JSON.stringify(pack));
    if(strategy!=='append'&&strategy!=='replace')throw new Error('Unknown pack import strategy.');
    if(strategy==='replace'){
      const map:Record<string,string>=Object.create(null);
      for(const r of imported.project.rooms)map[r.id]=r.id;
      return {merged:cloneWorkshopProject(imported.project),roomIdMap:map,
        importedRooms:imported.project.rooms.length,skippedRooms:0,
        conflicts:[],challenges:wpackCopy(imported.challenges),scripts:wpackCopy(imported.scripts)};
    }
    const merged=cloneWorkshopProject(existing),conflicts:string[]=[],roomIdMap:Record<string,string>=Object.create(null);
    if(imported.project.rooms.length>WORKSHOP_MAX_ROOMS-merged.rooms.length)
      throw new Error('The imported rooms exceed the 12-room campaign capacity.');
    for(const entry of imported.project.rooms){
      const used=new Set(merged.rooms.map(r=>r.id));
      let id=entry.id;
      if(used.has(id)){
        for(let n=1;n<10000;n++)if(!used.has(`import-${n}`)){id=`import-${n}`;break;}
        conflicts.push(`Renamed imported ID '${entry.id}' to '${id}'.`);
      }
      const duplicate=merged.rooms.some(r=>r.room.name===entry.room.name);
      let title=entry.title,roomName=entry.room.name;
      if(duplicate){title=(title+' (imported)').slice(0,100);
        roomName=(roomName+' (imported)').slice(0,128);
        conflicts.push(`Room '${entry.title}' is named like an existing room and was renamed locally.`);
      }
      const revision=wpackCopy(entry);revision.id=id;revision.title=title;revision.room.name=roomName;
      revision.updated=Math.max(existing.updated,entry.updated);
      merged.rooms.push(revision);roomIdMap[entry.id]=id;
    }
    merged.updated=Math.max(existing.updated,imported.project.updated);
    if(!validateWorkshop(merged).ok)throw new Error('Combined project fails safe workshop validation.');
    const challenges=imported.challenges.map(c=>({...wpackCopy(c),roomId:roomIdMap[c.roomId]}));
    const scripts=imported.scripts.map(s=>{
      const copy=wpackCopy(s);copy.roomId=roomIdMap[s.roomId];
      const target=merged.rooms.find(r=>r.id===copy.roomId)!;
      if(copy.script.roomName)copy.script.roomName=target.room.name;
      return copy;
    });
    return {merged,roomIdMap,importedRooms:imported.project.rooms.length,
      skippedRooms:0,conflicts,challenges,scripts};
  }
}
