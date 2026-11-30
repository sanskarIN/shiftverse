namespace SV {
  /** Opt-in human review notes bound to a particular observed run. A bookmark
   * is not proof of an engine defect and is never sent to a remote service. */
  export const WORKSHOP_ANNOTATIONS_FORMAT='shiftverse-workshop-annotations';
  export type WorkshopAnnotationKind='confusion'|'physics'|'input'|'visual'|'accessibility'|'idea'|'verified';
  export type WorkshopAnnotationState='open'|'reviewing'|'addressed'|'wont-fix';
  export type WorkshopAnnotation={id:string;kind:WorkshopAnnotationKind;state:WorkshopAnnotationState;
    title:string;note:string;author:string;frameStart:number;frameEnd:number;
    created:number;updated:number;resolution:string;tags:string[]};
  export type WorkshopAnnotationSource={room:string;frames:number;fingerprint:string;points:number};
  export type WorkshopAnnotationArchive={format:typeof WORKSHOP_ANNOTATIONS_FORMAT;
    schema:1;source:WorkshopAnnotationSource;created:number;updated:number;
    annotations:WorkshopAnnotation[]};
  export type WorkshopAnnotationSummary={source:WorkshopAnnotationSource;total:number;
    kinds:Record<WorkshopAnnotationKind,number>;states:Record<WorkshopAnnotationState,number>;
    reviewed:number;unresolved:number;range:{first:number;last:number}|null;
    warnings:string[]};
  export type WorkshopAnnotationMerge={merged:WorkshopAnnotationArchive;
    incoming:number;preserved:number;conflicts:WorkshopAnnotation[]};
  const waKinds:WorkshopAnnotationKind[]=['confusion','physics','input','visual','accessibility','idea','verified'];
  const waStates:WorkshopAnnotationState[]=['open','reviewing','addressed','wont-fix'];
  const waCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const waInteger=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
  const waString=(v:unknown,max:number,empty=false)=>typeof v==='string'&&v.length<=max&&
    (empty||v.trim().length>0)&&!/[^\S\r\n]*[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e]/.test(v);
  const waTags=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=12&&v.every(s=>
    typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,31}$/.test(s))&&new Set(v).size===v.length;
  const waBytes=(v:string):number=>{let n=0;for(const c of v){const point=c.codePointAt(0)!;n+=point<128?1:point<2048?2:point<65536?3:4;}return n;};
  const waDigest=(text:string):string=>{
    let h=2166136261;
    for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
    return h.toString(16).padStart(8,'0');
  };
  export function workshopAnnotationSource(observation:WorkshopObservationRecord):WorkshopAnnotationSource {
    const verified=validateWorkshopObservation(observation);
    const sourceText=JSON.stringify(verified);
    if(waBytes(sourceText)>2*1024*1024)throw new Error('Observation is too large to annotate.');
    return {room:verified.room,frames:verified.frames,points:verified.points.length,
      fingerprint:`fnv32-${waDigest(sourceText)}`};
  }
  export function newWorkshopAnnotationArchive(observation:WorkshopObservationRecord,now=0):WorkshopAnnotationArchive {
    if(!waInteger(now,0,Number.MAX_SAFE_INTEGER))throw new Error('Invalid annotation creation time.');
    return {format:WORKSHOP_ANNOTATIONS_FORMAT,schema:1,
      source:workshopAnnotationSource(observation),created:now,updated:now,annotations:[]};
  }
  export function validateWorkshopAnnotationArchive(raw:unknown,
    expected?:WorkshopAnnotationSource):WorkshopAnnotationArchive {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Annotation archive must be a JSON object.');
    const a=raw as WorkshopAnnotationArchive;
    if(a.format!==WORKSHOP_ANNOTATIONS_FORMAT||a.schema!==1||
      !a.source||!waString(a.source.room,128)||!waInteger(a.source.frames,0,200000)||
      !waInteger(a.source.points,1,200001)||
      typeof a.source.fingerprint!=='string'||!/^fnv32-[0-9a-f]{8}$/.test(a.source.fingerprint)||
      !waInteger(a.created,0,Number.MAX_SAFE_INTEGER)||!waInteger(a.updated,a.created,Number.MAX_SAFE_INTEGER)||
      !Array.isArray(a.annotations)||a.annotations.length>300)
      throw new Error('Invalid annotation archive header or size.');
    if(expected&&(a.source.fingerprint!==expected.fingerprint||a.source.room!==expected.room||
      a.source.frames!==expected.frames||a.source.points!==expected.points))
      throw new Error('Annotation archive does not match the selected observed run.');
    const ids=new Set<string>();
    for(const item of a.annotations){
      if(!item||typeof item!=='object'||Array.isArray(item)||
        !/^note-[1-9]\d{0,8}$/.test(item.id)||ids.has(item.id)||
        !waKinds.includes(item.kind)||!waStates.includes(item.state)||
        !waString(item.title,120)||!waString(item.note,2000,true)||
        !waString(item.author,100)||
        !waInteger(item.frameStart,0,a.source.frames)||
        !waInteger(item.frameEnd,item.frameStart,a.source.frames)||
        !waInteger(item.created,a.created,a.updated)||
        !waInteger(item.updated,item.created,a.updated)||
        !waString(item.resolution,1000,true)||!waTags(item.tags))
        throw new Error('Invalid annotation note, range, status or attribution.');
      if(item.state==='addressed'&&!item.resolution.trim())
        throw new Error('Addressed annotations require an explicit resolution note.');
      ids.add(item.id);
    }
    return waCopy(a);
  }
  export function encodeWorkshopAnnotations(archive:WorkshopAnnotationArchive):string {
    const clean=validateWorkshopAnnotationArchive(archive);
    const text=JSON.stringify(clean,null,2)+'\n';
    if(waBytes(text)>512*1024)throw new Error('Annotation archive exceeds the 512 KiB limit.');
    return text;
  }
  export function decodeWorkshopAnnotations(text:string,expected?:WorkshopAnnotationSource):WorkshopAnnotationArchive {
    if(typeof text!=='string'||!text.length||waBytes(text)>512*1024)
      throw new Error('Annotation input is empty or exceeds the 512 KiB limit.');
    let raw:unknown;
    try{raw=JSON.parse(text);}catch{throw new Error('Annotation file is not valid JSON.');}
    return validateWorkshopAnnotationArchive(raw,expected);
  }
  export function mergeWorkshopAnnotations(a:WorkshopAnnotationArchive,
    b:WorkshopAnnotationArchive):WorkshopAnnotationMerge {
    const left=validateWorkshopAnnotationArchive(a),right=validateWorkshopAnnotationArchive(b,left.source);
    const notes=new Map<string,WorkshopAnnotation>();
    for(const note of left.annotations)notes.set(note.id,waCopy(note));
    const conflicts:WorkshopAnnotation[]=[];
    let incoming=0;
    for(const note of right.annotations){
      const prior=notes.get(note.id);
      if(!prior){notes.set(note.id,waCopy(note));incoming++;}
      else if(JSON.stringify(prior)!==JSON.stringify(note))conflicts.push(waCopy(note));
    }
    const merged:WorkshopAnnotationArchive={...left,
      created:Math.min(left.created,right.created),
      updated:Math.max(left.updated,right.updated),annotations:[...notes.values()]};
    validateWorkshopAnnotationArchive(merged);
    return {merged,incoming,preserved:left.annotations.length,conflicts};
  }
  export class WorkshopAnnotationNotebook {
    private current:WorkshopAnnotationArchive;
    constructor(observation:WorkshopObservationRecord,archive?:WorkshopAnnotationArchive,now=0){
      const source=workshopAnnotationSource(observation);
      this.current=archive?validateWorkshopAnnotationArchive(archive,source):
        newWorkshopAnnotationArchive(observation,now);
    }
    get archive():WorkshopAnnotationArchive{return waCopy(this.current);}
    get total():number{return this.current.annotations.length;}
    get source():WorkshopAnnotationSource{return waCopy(this.current.source);}
    get annotations():WorkshopAnnotation[]{return waCopy(this.current.annotations);}
    get(id:string):WorkshopAnnotation|undefined{
      const found=this.current.annotations.find(note=>note.id===id);
      return found?waCopy(found):undefined;
    }
    add(draft:Pick<WorkshopAnnotation,'kind'|'title'|'note'|'author'|'frameStart'|'frameEnd'|'tags'>,
      now:number):WorkshopAnnotation {
      if(this.total>=300)throw new Error('Annotation notebook is full.');
      const index=this.current.annotations.reduce((max,item)=>Math.max(max,Number(item.id.slice(5))),0)+1;
      const entry:WorkshopAnnotation={...waCopy(draft),id:`note-${index}`,state:'open',
        resolution:'',created:now,updated:now};
      const candidate={...this.current,updated:Math.max(this.current.updated,now),
        annotations:[...this.current.annotations,entry]};
      this.current=validateWorkshopAnnotationArchive(candidate,this.source);
      return waCopy(entry);
    }
    edit(id:string,changes:Partial<Pick<WorkshopAnnotation,
      'kind'|'title'|'note'|'author'|'frameStart'|'frameEnd'|'tags'|'state'|'resolution'>>,
      now:number):WorkshopAnnotation {
      const index=this.current.annotations.findIndex(note=>note.id===id);
      if(index<0)throw new Error('Annotation does not exist.');
      const updated={...this.current.annotations[index],...waCopy(changes),updated:now};
      const next=this.annotations;next[index]=updated;
      this.current=validateWorkshopAnnotationArchive({...this.current,
        updated:Math.max(this.current.updated,now),annotations:next},this.source);
      return waCopy(updated);
    }
    remove(id:string,now:number):boolean {
      const next=this.current.annotations.filter(note=>note.id!==id);
      if(next.length===this.total)return false;
      const candidate={...this.current,updated:Math.max(this.current.updated,now),annotations:next};
      this.current=validateWorkshopAnnotationArchive(candidate,this.source);
      return true;
    }
    atFrame(frame:number,context=0):WorkshopAnnotation[]{
      if(!waInteger(frame,0,this.source.frames)||!waInteger(context,0,240))
        throw new Error('Invalid annotation frame search.');
      return this.annotations.filter(note=>note.frameStart<=frame+context&&
        note.frameEnd>=frame-context);
    }
    filter(filters:{kind?:WorkshopAnnotationKind;state?:WorkshopAnnotationState;
      text?:string;tag?:string}={}):WorkshopAnnotation[]{
      const keyword=(filters.text??'').trim().toLocaleLowerCase();
      return this.annotations.filter(n=>(!filters.kind||n.kind===filters.kind)&&
        (!filters.state||n.state===filters.state)&&
        (!filters.tag||n.tags.includes(filters.tag))&&
        (!keyword||`${n.title} ${n.note} ${n.resolution}`.toLocaleLowerCase().includes(keyword)));
    }
    summary():WorkshopAnnotationSummary {
      const kinds=Object.fromEntries(waKinds.map(k=>[k,0])) as Record<WorkshopAnnotationKind,number>;
      const states=Object.fromEntries(waStates.map(k=>[k,0])) as Record<WorkshopAnnotationState,number>;
      let first=Infinity,last=-Infinity;
      for(const note of this.current.annotations){
        kinds[note.kind]++;states[note.state]++;
        first=Math.min(first,note.frameStart);last=Math.max(last,note.frameEnd);
      }
      const unresolved=states.open+states.reviewing;
      const warnings:string[]=[];
      if(unresolved)warnings.push(`${unresolved} notes remain open or under review.`);
      if(states.addressed)warnings.push('Resolved notes are human assertions; reproduce their fixes before release.');
      warnings.push('Notes describe human observations and do not independently verify gameplay.');
      return {source:this.source,total:this.total,kinds,states,
        reviewed:states.addressed+states['wont-fix'],unresolved,
        range:this.total?{first,last}:null,warnings};
    }
  }
  export function workshopAnnotationSummaryText(summary:WorkshopAnnotationSummary):string {
    return [`${summary.source.room}: ${summary.total} private annotations on ${summary.source.frames} observed frames`,
      `${summary.unresolved} open/reviewing · ${summary.reviewed} manually reviewed`,
      ...Object.entries(summary.kinds).filter(([,n])=>n).map(([k,n])=>`${k}: ${n}`),
      ...summary.warnings].join('\n');
  }
}
