namespace SV {
  /** Player-authored rooms are local, optional, and never alter the canonical campaign. */
  export const WORKSHOP_FORMAT='shiftverse-workshop';
  export const WORKSHOP_SCHEMA=1;
  export const WORKSHOP_MAX_BYTES=256*1024;
  export const WORKSHOP_MAX_ROOMS=12;
  export const WORKSHOP_MAX_OBJECTS=240;
  export type WorkshopLayer='solids'|'shards'|'machines'|'hazards'|'relays'|'gates'|'plates';
  export type WorkshopPoint={x:number;y:number};
  export type WorkshopObject=Solid|Shard|Machine|Relay|Gate|Plate;
  export type WorkshopRevision={id:string;title:string;updated:number;room:Room};
  export type WorkshopProject={format:typeof WORKSHOP_FORMAT;schema:1;name:string;description:string;created:number;updated:number;rooms:WorkshopRevision[]};
  export type WorkshopDiagnostic={severity:'error'|'warning';code:string;path:string;message:string};
  export type WorkshopValidation={ok:boolean;issues:WorkshopDiagnostic[];objectCount:number;roomCount:number};
  export type WorkshopParseOptions={strict?:boolean;allowWarnings?:boolean};
  const WORKSHOP_KEYS:readonly WorkshopLayer[]=['solids','shards','machines','hazards','relays','gates','plates'];
  const WROOM_NAMES=new Set<string>(['__proto__','prototype','constructor']);
  const workshopNum=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
  const workshopInt=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value);
  const workshopPoint=(value:unknown):value is WorkshopPoint=>!!value&&typeof value==='object'&&!Array.isArray(value)&&workshopNum((value as WorkshopPoint).x)&&workshopNum((value as WorkshopPoint).y);
  const workshopRect=(value:unknown):value is Rect=>workshopPoint(value)&&workshopNum((value as Rect).w)&&workshopNum((value as Rect).h)&&(value as Rect).w>0&&(value as Rect).h>0;
  const workshopReality=(value:unknown):value is Reality=>value===0||value===1||value===2;
  const workshopText=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
  const workshopObject=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.prototype.toString.call(value)==='[object Object]';
  const workshopDependency=(value:unknown):value is string=>workshopText(value,48)&&/^[a-z][a-z0-9_-]{0,47}$/.test(value)&&!WROOM_NAMES.has(value);
  const workshopInside=(rect:Rect):boolean=>rect.x>=0&&rect.y>=0&&rect.x+rect.w<=W&&rect.y+rect.h<=H;
  const workshopInsidePoint=(point:WorkshopPoint):boolean=>point.x>=0&&point.y>=0&&point.x<=W&&point.y<=H;
  const workshopCopy=<T>(obj:T):T=>JSON.parse(JSON.stringify(obj)) as T;
  // Byte-accurate UTF-8 sizing without depending on Node globals in VM tests.
  const workshopBytes=(value:string):number=>{let size=0;for(const char of value){
    const point=char.codePointAt(0)!;size+=point<128?1:point<2048?2:point<65536?3:4;
  }return size;};
  const workshopCleanText=(raw:string,max:number)=>raw.trim().slice(0,max).replace(/[\u0000-\u001f\u007f]/g,'');

  export function makeWorkshopRoom(name='01 / CUSTOM REALITY'):Room {
    return {name,hint:'Shift between realities to recover each fragment and open the exit.',
      spawn:{x:64,y:466},exit:{x:866,y:438,w:52,h:62},
      solids:[{x:0,y:0,w:960,h:40},{x:0,y:500,w:960,h:40}],
      shards:[{x:220,y:480,reality:0},{x:580,y:58,reality:1}],
      machines:[],hazards:[],relays:[],gates:[],plates:[]};
  }
  export function newWorkshopProject(now=0):WorkshopProject {
    if(!workshopInt(now)||now<0)throw new Error('Invalid project timestamp.');
    return {format:WORKSHOP_FORMAT,schema:1,name:'My ShiftVerse puzzle',
      description:'A locally authored phase-shift challenge.',created:now,updated:now,
      rooms:[{id:'room-1',title:'First experiment',updated:now,room:makeWorkshopRoom()}]};
  }
  function workshopValidateShape(room:unknown,index:number,report:(severity:'error'|'warning',code:string,path:string,message:string)=>void):number {
    const prefix=`rooms[${index}].room`;
    if(!workshopObject(room)){
      report('error','room-shape',prefix,'Room must be a JSON object.');return 0;
    }
    const value=room as unknown as Room;
    if(!workshopText(value.name,128))report('error','room-name',`${prefix}.name`,'Room name must be 1–128 printable characters.');
    if(!workshopText(value.hint,1000))report('error','room-hint',`${prefix}.hint`,'Room hint must be 1–1000 printable characters.');
    if(!workshopPoint(value.spawn)||!workshopInside({...value.spawn,w:26,h:34})){
      report('error','spawn',`${prefix}.spawn`,'Player spawn must fit entirely within the playfield.');
    }
    if(!workshopRect(value.exit)||!workshopInside(value.exit)){
      report('error','exit',`${prefix}.exit`,'Exit must be a finite positive rectangle within the playfield.');
    }
    let count=0;
    for(const key of WORKSHOP_KEYS){
      const entries=value[key] as unknown;
      if(!Array.isArray(entries)){
        if(key!=='relays'&&key!=='gates'&&key!=='plates')report('error','array-missing',`${prefix}.${key}`,`Missing ${key} array.`);
        continue;
      }
      count+=entries.length;
      if(entries.length>WORKSHOP_MAX_OBJECTS)report('error','layer-limit',`${prefix}.${key}`,`Too many objects in ${key}.`);
      for(let j=0;j<entries.length;j++){
        const item=entries[j] as unknown;
        const path=`${prefix}.${key}[${j}]`;
        if(!workshopObject(item)){
          report('error','object-shape',path,'An object must contain JSON properties.');continue;
        }
        if(key==='solids'||key==='hazards'){
          if(!workshopRect(item)||!workshopInside(item))report('error','rectangle',path,'Solid and hazard rectangles must lie within 960 × 540.');
          const mask=(item as Solid).mask;
          if(mask!==undefined&&(!workshopInt(mask)||mask<1||mask>7))report('error','mask',`${path}.mask`,'Reality mask must be a bitset from 1 to 7.');
        }else if(key==='gates'){
          if(!workshopRect(item)||!workshopInside(item))report('error','gate-rectangle',path,'Gate must be a finite rectangle inside the playfield.');
          if(!workshopDependency((item as Gate).relay))report('error','gate-link',`${path}.relay`,'Gate dependency must be a simple identifier.');
        }else if(key==='machines'){
          const m=item as Machine;
          if(!workshopRect(m)||!workshopInside(m))report('error','machine-rectangle',path,'Machine geometry is invalid.');
          if(m.kind!=='laser'&&m.kind!=='platform')report('error','machine-kind',`${path}.kind`,'Unknown machine type.');
          if(m.axis!=='x'&&m.axis!=='y')report('error','machine-axis',`${path}.axis`,'Machine axis must be x or y.');
          if(!workshopNum(m.distance)||m.distance<0||m.distance>960||!workshopNum(m.period)||m.period<.1||m.period>120||!workshopNum(m.phase)||Math.abs(m.phase)>1000){
            report('error','machine-timing',path,'Machine motion values are outside the supported range.');
          }
          if(workshopRect(m)&&workshopNum(m.distance)&&m.distance>=0&&
            !workshopInside({...m,w:m.w+(m.axis==='x'?m.distance:0),h:m.h+(m.axis==='y'?m.distance:0)})){
            report('error','machine-sweep',path,'Machine trajectory leaves the playfield.');
          }
        }else if(key==='shards'||key==='relays'){
          const p=item as Shard|Relay;
          if(!workshopPoint(p)||!workshopInsidePoint(p))report('error','point',path,'Collectible position is invalid.');
          if(!workshopReality(p.reality))report('error','reality',`${path}.reality`,'Reality must be Prime, Inverse or Chrono.');
          if(key==='relays'&&!workshopDependency((p as Relay).id))report('error','relay-id',`${path}.id`,'Relay identifier must be simple and unique.');
        }else if(key==='plates'){
          const p=item as Plate;
          if(!workshopRect(p)||!workshopInside(p))report('error','plate-rectangle',path,'Plate bounds must fit within the playfield.');
          if(!workshopReality(p.reality))report('error','reality',`${path}.reality`,'Plate reality is invalid.');
          if(!workshopDependency(p.id))report('error','plate-id',`${path}.id`,'Plate identifier must be simple and unique.');
        }
      }
    }
    if(count>WORKSHOP_MAX_OBJECTS)report('error','room-limit',prefix,`The room contains ${count} objects; the limit is ${WORKSHOP_MAX_OBJECTS}.`);
    const dependencies=new Set<string>();
    for(const item of [...(Array.isArray(value.relays)?value.relays:[]),...(Array.isArray(value.plates)?value.plates:[])]){
      if(!workshopDependency(item.id))continue;
      if(dependencies.has(item.id))report('error','duplicate-link',prefix,`Duplicate dependency '${item.id}'.`);
      dependencies.add(item.id);
    }
    for(const gate of Array.isArray(value.gates)?value.gates:[]){
      if(workshopDependency(gate.relay)&&!dependencies.has(gate.relay))report('error','missing-link',prefix,`Gate refers to missing dependency '${gate.relay}'.`);
    }
    return count;
  }
  export function validateWorkshop(project:unknown):WorkshopValidation {
    const issues:WorkshopDiagnostic[]=[];
    const report=(severity:'error'|'warning',code:string,path:string,message:string)=>{
      if(issues.length<400)issues.push({severity,code,path,message});
    };
    if(!workshopObject(project)){
      report('error','document','project','Workshop data must be a JSON object.');
      return {ok:false,issues,objectCount:0,roomCount:0};
    }
    const p=project as unknown as WorkshopProject;
    if(p.format!==WORKSHOP_FORMAT||p.schema!==1)report('error','schema','format','Unsupported workshop document format.');
    if(!workshopText(p.name,100))report('error','name','name','Project name must be 1–100 printable characters.');
    if(typeof p.description!=='string'||p.description.length>2000||/[\u0000-\u001f\u007f]/.test(p.description)){
      report('error','description','description','Description may be at most 2000 printable characters.');
    }
    if(!workshopInt(p.created)||p.created<0||!workshopInt(p.updated)||p.updated<0||p.updated<p.created){
      report('error','timestamp','updated','Creation and modification timestamps are invalid.');
    }
    if(!Array.isArray(p.rooms)||p.rooms.length<1||p.rooms.length>WORKSHOP_MAX_ROOMS){
      report('error','rooms','rooms',`A workshop project must contain 1–${WORKSHOP_MAX_ROOMS} rooms.`);
      return {ok:false,issues,objectCount:0,roomCount:0};
    }
    let count=0;
    const ids=new Set<string>();
    const names=new Set<string>();
    for(let i=0;i<p.rooms.length;i++){
      const entry=p.rooms[i] as unknown;
      if(!workshopObject(entry)){
        report('error','revision',`rooms[${i}]`,'A room entry must be an object.');continue;
      }
      const revision=entry as unknown as WorkshopRevision;
      if(!workshopDependency(revision.id))report('error','room-id',`rooms[${i}].id`,'Room identifier is invalid.');
      else if(ids.has(revision.id))report('error','duplicate-room-id',`rooms[${i}].id`,'Room identifiers must be unique.');
      ids.add(revision.id);
      if(!workshopText(revision.title,100))report('error','room-title',`rooms[${i}].title`,'Room title must be 1–100 printable characters.');
      if(!workshopInt(revision.updated)||revision.updated<0||revision.updated>p.updated){
        report('error','room-timestamp',`rooms[${i}].updated`,'Room modification time must be valid.');
      }
      if(workshopObject(revision.room)&&workshopText(revision.room.name,128)){
        const name=revision.room.name.toLowerCase();
        if(names.has(name))report('error','duplicate-room-name',`rooms[${i}].room.name`,'Room game titles must be unique.');
        names.add(name);
      }
      count+=workshopValidateShape(revision.room,i,report);
    }
    return {ok:!issues.some(issue=>issue.severity==='error'),issues,objectCount:count,roomCount:p.rooms.length};
  }
  export function decodeWorkshop(raw:string,options:WorkshopParseOptions={}):WorkshopProject {
    if(typeof raw!=='string'||!raw.length||workshopBytes(raw)>WORKSHOP_MAX_BYTES){
      throw new Error('Workshop document is empty or larger than 256 KiB.');
    }
    let data:unknown;
    try{data=JSON.parse(raw);}catch{throw new Error('Workshop document is not valid JSON.');}
    const audit=validateWorkshop(data);
    if(!audit.ok)throw new Error(`Invalid workshop: ${audit.issues.filter(i=>i.severity==='error').slice(0,3).map(i=>i.path+': '+i.message).join('; ')}`);
    if(options.strict){
      const geometry=auditCampaign((data as WorkshopProject).rooms.map(entry=>entry.room),{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
      if(geometry.errors>0||(!options.allowWarnings&&geometry.warnings>0)){
        throw new Error(`Workshop geometry requires repair: ${geometry.issues.slice(0,3).map(i=>i.message).join('; ')}`);
      }
    }
    return workshopCopy(data as WorkshopProject);
  }
  export function encodeWorkshop(project:WorkshopProject):string {
    const report=validateWorkshop(project);
    if(!report.ok)throw new Error('Cannot export an invalid workshop document.');
    const raw=JSON.stringify(project,null,2)+'\n';
    if(workshopBytes(raw)>WORKSHOP_MAX_BYTES)throw new Error('Workshop exceeds the 256 KiB export limit.');
    return raw;
  }
  export function inspectWorkshop(project:WorkshopProject):WorkshopDiagnostic[] {
    const shape=validateWorkshop(project);
    if(!shape.ok)return shape.issues;
    const rooms=project.rooms.map(r=>r.room);
    const audit=auditCampaign(rooms,{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
    return [...shape.issues,...audit.issues.map(issue=>({severity:issue.severity,code:issue.code,path:issue.path,message:issue.message}))];
  }
  export function copyWorkshopRoom(room:Room):Room {
    return workshopCopy(room);
  }
  export function cloneWorkshopProject(project:WorkshopProject):WorkshopProject {
    return workshopCopy(project);
  }
  export function sanitizeWorkshopTitle(title:string,max=100):string {
    return workshopCleanText(title,max);
  }
  export function workshopLayers():readonly WorkshopLayer[] {return WORKSHOP_KEYS;}
}
