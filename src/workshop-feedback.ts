namespace SV {
  /** Private, offline, opt-in records. Nothing here creates network requests,
   * collects fingerprints, or asserts that a playtest report is verified. */
  export const WORKSHOP_FEEDBACK_FORMAT='shiftverse-playtest-feedback';
  export type WorkshopFeedbackKind='confusion'|'defect'|'accessibility'|'balance'|'suggestion'|'praise';
  export type WorkshopFeedbackPriority='low'|'normal'|'high'|'blocking';
  export type WorkshopFeedbackStatus='new'|'reviewing'|'addressed'|'deferred'|'not-reproducible';
  export type WorkshopFeedbackAnchor={x:number;y:number;reality:Reality};
  export type WorkshopFeedbackEntry={id:string;roomId:string;kind:WorkshopFeedbackKind;
    priority:WorkshopFeedbackPriority;status:WorkshopFeedbackStatus;summary:string;details:string;
    created:number;updated:number;anchor?:WorkshopFeedbackAnchor;replayDigest?:string;
    reproduction?:string;resolution?:string;tags:string[]};
  export type WorkshopFeedbackBoardData={format:typeof WORKSHOP_FEEDBACK_FORMAT;schema:1;
    projectFingerprint:string;created:number;updated:number;nextId:number;
    entries:WorkshopFeedbackEntry[]};
  export type WorkshopFeedbackAdd={roomId:string;kind:WorkshopFeedbackKind;priority:WorkshopFeedbackPriority;
    summary:string;details?:string;anchor?:WorkshopFeedbackAnchor;replayDigest?:string;
    reproduction?:string;tags?:string[]};
  export type WorkshopFeedbackUpdate=Partial<Pick<WorkshopFeedbackEntry,'priority'|'status'|'summary'|
    'details'|'anchor'|'replayDigest'|'reproduction'|'resolution'|'tags'>>;
  export type WorkshopFeedbackGroup={key:string;roomId:string;kind:WorkshopFeedbackKind;
    count:number;unresolved:number;blocking:number;items:string[];
    anchors:WorkshopFeedbackAnchor[]};
  export type WorkshopFeedbackSummary={total:number;newCount:number;open:number;blocking:number;
    byKind:Record<WorkshopFeedbackKind,number>;byStatus:Record<WorkshopFeedbackStatus,number>;
    groups:WorkshopFeedbackGroup[];notes:string[]};
  const wfCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wfInt=(v:unknown,max=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
  const wfText=(s:unknown,min:number,max:number)=>typeof s==='string'&&s.trim().length>=min&&s.length<=max&&
    !/[\u0000-\u001f\u007f]/.test(s);
  const wfKinds:readonly WorkshopFeedbackKind[]=['confusion','defect','accessibility','balance','suggestion','praise'];
  const wfPriorities:readonly WorkshopFeedbackPriority[]=['low','normal','high','blocking'];
  const wfStatuses:readonly WorkshopFeedbackStatus[]=['new','reviewing','addressed','deferred','not-reproducible'];
  const wfTags=(tags:unknown):tags is string[]=>Array.isArray(tags)&&tags.length<=12&&
    new Set(tags).size===tags.length&&tags.every(t=>wfText(t,1,24)&&/^[a-z0-9][a-z0-9-]*$/.test(t));
  const wfAnchor=(a:unknown):a is WorkshopFeedbackAnchor=>{
    if(!a||typeof a!=='object'||Array.isArray(a))return false;
    const p=a as WorkshopFeedbackAnchor;
    return Number.isFinite(p.x)&&p.x>=0&&p.x<=W&&Number.isFinite(p.y)&&p.y>=0&&p.y<=H&&
      (p.reality===0||p.reality===1||p.reality===2);
  };
  const wfDigest=(s:unknown)=>typeof s==='string'&&/^[a-f0-9-]{8,100}$/i.test(s);
  const wfEntry=(entry:WorkshopFeedbackEntry,roomIds:Set<string>):void=>{
    if(!entry||!/^fb-[1-9][0-9]*$/.test(entry.id)||!roomIds.has(entry.roomId)||
      !wfKinds.includes(entry.kind)||!wfPriorities.includes(entry.priority)||
      !wfStatuses.includes(entry.status)||!wfText(entry.summary,1,120)||
      !wfText(entry.details,0,1200)||!wfInt(entry.created)||
      !wfInt(entry.updated)||entry.updated<entry.created||!wfTags(entry.tags)||
      (entry.anchor!==undefined&&!wfAnchor(entry.anchor))||
      (entry.replayDigest!==undefined&&!wfDigest(entry.replayDigest))||
      (entry.reproduction!==undefined&&!wfText(entry.reproduction,0,1000))||
      (entry.resolution!==undefined&&!wfText(entry.resolution,0,1000)))
      throw new Error('Malformed feedback entry; no changes were applied.');
  };
  export function validateWorkshopFeedback(data:unknown,roomIds?:readonly string[]):WorkshopFeedbackBoardData{
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Feedback board must be an object.');
    const b=data as WorkshopFeedbackBoardData;
    if(b.format!==WORKSHOP_FEEDBACK_FORMAT||b.schema!==1||
      !wfText(b.projectFingerprint,1,150)||!wfInt(b.created)||!wfInt(b.updated)||
      b.updated<b.created||!wfInt(b.nextId,2000000)||b.nextId<1||
      !Array.isArray(b.entries)||b.entries.length>300)
      throw new Error('Malformed feedback board metadata or entry limit.');
    const allowed=new Set(roomIds??b.entries.map(e=>e.roomId));
    const used=new Set<string>();let maximum=0;
    for(const e of b.entries){wfEntry(e,allowed);if(used.has(e.id))throw new Error('Duplicate feedback entry ID.');
      used.add(e.id);maximum=Math.max(maximum,Number(e.id.slice(3)));
    }
    if(b.nextId<=maximum)throw new Error('Feedback next ID must exceed all existing entry IDs.');
    const copy=wfCopy(b);
    if(JSON.stringify(copy).length>192*1024)throw new Error('Feedback board exceeds 192 KiB.');
    return copy;
  }
  export function newWorkshopFeedbackBoard(project:WorkshopProject,now=0):WorkshopFeedbackBoardData{
    if(!validateWorkshop(project).ok||!wfInt(now))throw new Error('Invalid feedback project or timestamp.');
    return {format:WORKSHOP_FEEDBACK_FORMAT,schema:1,projectFingerprint:workshopFingerprint(project),
      created:now,updated:now,nextId:1,entries:[]};
  }
  export function encodeWorkshopFeedback(board:WorkshopFeedbackBoardData):string{
    return JSON.stringify(validateWorkshopFeedback(board),null,2)+'\n';
  }
  export function decodeWorkshopFeedback(raw:string,project:WorkshopProject):WorkshopFeedbackBoardData{
    if(typeof raw!=='string'||raw.length===0||raw.length>192*1024)throw new Error('Feedback file is empty or exceeds the size limit.');
    let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('Feedback file is not valid JSON.');}
    const result=validateWorkshopFeedback(value,project.rooms.map(r=>r.id));
    if(result.projectFingerprint!==workshopFingerprint(project))
      throw new Error('Feedback board belongs to a different project revision; compare before importing.');
    return result;
  }
  export class WorkshopFeedbackBoard{
    private board:WorkshopFeedbackBoardData;
    private roomIds:Set<string>;
    constructor(project:WorkshopProject,existing?:WorkshopFeedbackBoardData){
      if(!validateWorkshop(project).ok)throw new Error('Invalid feedback project.');
      this.roomIds=new Set(project.rooms.map(r=>r.id));
      this.board=existing?validateWorkshopFeedback(existing,project.rooms.map(r=>r.id)):
        newWorkshopFeedbackBoard(project);
      if(this.board.projectFingerprint!==workshopFingerprint(project))
        throw new Error('Feedback project revision mismatch.');
    }
    get entries(){return wfCopy(this.board.entries);}
    get size(){return this.board.entries.length;}
    get fingerprint(){return this.board.projectFingerprint;}
    snapshot(){return validateWorkshopFeedback(this.board);}
    private commit(next:WorkshopFeedbackBoardData,now:number){
      if(!wfInt(now)||now<this.board.updated)throw new Error('Invalid feedback edit time.');
      next.updated=now;
      this.board=validateWorkshopFeedback(next);
    }
    add(input:WorkshopFeedbackAdd,now:number):WorkshopFeedbackEntry{
      const next=wfCopy(this.board);
      if(next.entries.length>=300)throw new Error('Feedback board has reached the entry limit.');
      const item:WorkshopFeedbackEntry={id:`fb-${next.nextId}`,roomId:input.roomId,
        kind:input.kind,priority:input.priority,status:'new',summary:input.summary,
        details:input.details??'',created:now,updated:now,tags:input.tags??[],
        ...(input.anchor?{anchor:input.anchor}:{}),
        ...(input.replayDigest?{replayDigest:input.replayDigest}:{}),
        ...(input.reproduction?{reproduction:input.reproduction}:{})};
      wfEntry(item,this.roomIds);
      next.entries.push(item);next.nextId++;
      this.commit(next,now);return wfCopy(item);
    }
    update(id:string,change:WorkshopFeedbackUpdate,now:number):WorkshopFeedbackEntry{
      const next=wfCopy(this.board),index=next.entries.findIndex(e=>e.id===id);
      if(index<0)throw new Error('Unknown feedback entry.');
      if(!change||typeof change!=='object'||Array.isArray(change))throw new Error('Invalid feedback update.');
      const approved=new Set(['priority','status','summary','details','anchor',
        'replayDigest','reproduction','resolution','tags']);
      if(Object.keys(change).some(key=>!approved.has(key)))
        throw new Error('Feedback update contains an unsupported property.');
      const item={...next.entries[index],...wfCopy(change),updated:now};
      if(change.status==='addressed'&&!(change.resolution??item.resolution)?.trim())
        throw new Error('Addressed feedback requires a resolution note.');
      wfEntry(item,this.roomIds);
      next.entries[index]=item;this.commit(next,now);return wfCopy(item);
    }
    remove(id:string,now:number):boolean{
      const next=wfCopy(this.board),old=next.entries.length;
      next.entries=next.entries.filter(e=>e.id!==id);
      if(old===next.entries.length)return false;
      this.commit(next,now);return true;
    }
    clear(now:number){const next=wfCopy(this.board);next.entries=[];this.commit(next,now);}
    /** Review aid: collapse nearby observations in the same room/category,
     * never automatically merge or delete distinct human reports. */
    summary():WorkshopFeedbackSummary{
      const byKind=Object.fromEntries(wfKinds.map(k=>[k,0])) as Record<WorkshopFeedbackKind,number>;
      const byStatus=Object.fromEntries(wfStatuses.map(k=>[k,0])) as Record<WorkshopFeedbackStatus,number>;
      const groups=new Map<string,WorkshopFeedbackGroup>();let blocking=0,open=0;
      for(const entry of this.board.entries){
        byKind[entry.kind]++;byStatus[entry.status]++;
        const active=entry.status==='new'||entry.status==='reviewing'||entry.status==='deferred';
        if(active)open++;if(active&&entry.priority==='blocking')blocking++;
        const bucket=entry.anchor?`${Math.floor(entry.anchor.x/96)},${Math.floor(entry.anchor.y/54)},${entry.anchor.reality}`:'general';
        const key=`${entry.roomId}/${entry.kind}/${bucket}`;
        let group=groups.get(key);
        if(!group){group={key,roomId:entry.roomId,kind:entry.kind,count:0,unresolved:0,
          blocking:0,items:[],anchors:[]};groups.set(key,group);}
        group.count++;group.unresolved+=Number(active);
        group.blocking+=Number(active&&entry.priority==='blocking');
        group.items.push(entry.id);
        if(entry.anchor)group.anchors.push({...entry.anchor});
      }
      return {total:this.board.entries.length,newCount:byStatus.new,open,blocking,
        byKind,byStatus,groups:[...groups.values()].sort((a,b)=>
          b.blocking-a.blocking||b.unresolved-a.unresolved||b.count-a.count||a.key.localeCompare(b.key)),
        notes:['Group proximity suggests a triage region, not a duplicate identity or root cause.',
          'Evidence and severity are self-reported until independently reviewed.',
          'Feedback is private. Review all text for personal information before sharing.']};
    }
    filter(filter:Partial<Pick<WorkshopFeedbackEntry,'roomId'|'kind'|'priority'|'status'>>={}):WorkshopFeedbackEntry[]{
      return this.entries.filter(entry=>Object.entries(filter).every(([key,value])=>
        value===undefined||(entry as unknown as Record<string,unknown>)[key]===value));
    }
    /** Privacy-preserving export strips narrative details, reproduction,
     * replay handles, and exact coordinates unless reviewers opt in separately. */
    anonymousSummary():string{
      const {total,open,blocking,byKind,byStatus,groups}=this.summary();
      return JSON.stringify({format:'shiftverse-feedback-summary',schema:1,total,open,blocking,
        byKind,byStatus,areas:groups.map(g=>({roomId:g.roomId,kind:g.kind,count:g.count,
          unresolved:g.unresolved,blocking:g.blocking}))},null,2)+'\n';
    }
  }
  export function workshopFeedbackText(result:WorkshopFeedbackSummary):string{
    return [`${result.total} private reports · ${result.open} unresolved · ${result.blocking} blocking`,
      ...wfKinds.filter(k=>result.byKind[k]).map(k=>`${k}: ${result.byKind[k]}`),
      ...result.groups.slice(0,14).map(g=>`${g.roomId} ${g.kind}: ${g.count} observations (${g.unresolved} unresolved, ${g.blocking} blocking)`),
      ...result.notes].join('\n');
  }
}
