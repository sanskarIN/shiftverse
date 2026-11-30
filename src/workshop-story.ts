namespace SV {
  /** Authored, accessible, non-blocking narrative transmissions for Workshop
   * rooms. This director never affects collision, objectives or save state. */
  export const WORKSHOP_STORY_FORMAT='shiftverse-workshop-story';
  export type WorkshopStoryTrigger='entry'|'prime'|'inverse'|'chrono'|'fragment'|
    'relay'|'echo'|'fault'|'all-objectives'|'exit'|'idle'|'manual';
  export type WorkshopStoryRole='control'|'engineer'|'technician'|'archive'|'system';
  export type WorkshopStoryNode={id:string;title:string;body:string;role:WorkshopStoryRole;
    trigger:WorkshopStoryTrigger;requires:string[];grants:string[];
    minFrame:number;priority:number;cooldown:number;maxShows:number;
    reality?:Reality;objectiveMin?:number;objectiveMax?:number;
    soundCue?:'soft'|'urgent'|'discovery'|'none'};
  export type WorkshopStoryDocument={format:typeof WORKSHOP_STORY_FORMAT;schema:1;
    room:string;title:string;intro:string;author:string;language:string;
    created:number;updated:number;nodes:WorkshopStoryNode[]};
  export type WorkshopStoryState={frame:number;reality:Reality;event:string;
    fragments:number;relays:number;remaining:number;faults:number;
    won:boolean;grounded:boolean;idleFrames:number};
  export type WorkshopStoryTransmission={nodeId:string;frame:number;title:string;
    text:string;role:WorkshopStoryRole;soundCue:'soft'|'urgent'|'discovery'|'none';
    announce:boolean;playCount:number;flagChanges:string[]};
  export type WorkshopStoryDirectorSnapshot={room:string;frame:number;flags:string[];
    transmissions:WorkshopStoryTransmission[];unlocked:number;blocked:number;
    neverShown:string[];waiting:string[];completed:boolean};
  export type WorkshopStoryReview={room:string;errors:string[];warnings:string[];
    staged:number;mechanics:string[];unreachable:string[];voiceCount:number;
    estimatedReadSeconds:number;manualChecks:string[]};
  const wsStoryMax=100,wsStoryLimit=1024*256;
  const storyInt=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
  const storyText=(s:unknown,max:number,empty=false)=>typeof s==='string'&&s.length<=max&&
    (empty||s.trim().length>0)&&!/[\u0000-\u001f\u007f\u202a-\u202e]/.test(s);
  const storyClone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const storyNodeId=(id:unknown):id is string=>typeof id==='string'&&
    /^[a-z][a-z0-9_-]{0,47}$/.test(id);
  const storyRoles:readonly WorkshopStoryRole[]=['control','engineer','technician','archive','system'];
  const storyTriggers:readonly WorkshopStoryTrigger[]=['entry','prime','inverse','chrono',
    'fragment','relay','echo','fault','all-objectives','exit','idle','manual'];
  const storyCues:readonly string[]=['soft','urgent','discovery','none'];
  const storyFlags=(items:unknown,max:number):items is string[]=>Array.isArray(items)&&
    items.length<=max&&items.every(storyNodeId)&&new Set(items).size===items.length;
  function storyNode(value:unknown):WorkshopStoryNode {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Story node must be an object.');
    const n=value as WorkshopStoryNode;
    if(!storyNodeId(n.id)||!storyText(n.title,100)||!storyText(n.body,650)||
      !storyRoles.includes(n.role)||!storyTriggers.includes(n.trigger)||
      !storyFlags(n.requires,12)||!storyFlags(n.grants,12)||
      !storyInt(n.minFrame,0,120*60*60)||!storyInt(n.priority,0,10)||
      !storyInt(n.cooldown,0,120*60*10)||!storyInt(n.maxShows,1,20)||
      (n.reality!==undefined&&![0,1,2].includes(n.reality))||
      (n.objectiveMin!==undefined&&!storyInt(n.objectiveMin,0,240))||
      (n.objectiveMax!==undefined&&!storyInt(n.objectiveMax,0,240))||
      (n.objectiveMin!==undefined&&n.objectiveMax!==undefined&&
        n.objectiveMin>n.objectiveMax)||
      (n.soundCue!==undefined&&!storyCues.includes(n.soundCue)))
      throw new Error('Invalid story node content, trigger or scheduling limits.');
    if(n.requires.some(f=>n.grants.includes(f)))throw new Error('A story node cannot require its own granted flag.');
    return storyClone(n);
  }
  function storyReachable(doc:WorkshopStoryDocument):string[]{
    const known=new Set<string>();
    const reached=new Set<string>();let changed=true;
    for(let round=0;round<=doc.nodes.length&&changed;round++){
      changed=false;
      for(const node of doc.nodes){
        if(reached.has(node.id)||!node.requires.every(flag=>known.has(flag)))continue;
        reached.add(node.id);node.grants.forEach(flag=>known.add(flag));changed=true;
      }
    }
    return doc.nodes.filter(node=>!reached.has(node.id)).map(node=>node.id);
  }
  export function validateWorkshopStoryDocument(raw:unknown):WorkshopStoryDocument {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Story document must be an object.');
    const d=raw as WorkshopStoryDocument;
    if(d.format!==WORKSHOP_STORY_FORMAT||d.schema!==1||!storyText(d.room,128)||
      !storyText(d.title,100)||!storyText(d.intro,1000,true)||!storyText(d.author,100)||
      !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(d.language)||
      !storyInt(d.created,0,Number.MAX_SAFE_INTEGER)||
      !storyInt(d.updated,d.created,Number.MAX_SAFE_INTEGER)||
      !Array.isArray(d.nodes)||d.nodes.length<1||d.nodes.length>wsStoryMax)
      throw new Error('Story format, attribution or node count is invalid.');
    const ids=new Set<string>();const declared=new Set<string>();
    for(const rawNode of d.nodes){
      const node=storyNode(rawNode);
      if(ids.has(node.id))throw new Error('Story node IDs must be unique.');
      ids.add(node.id);node.grants.forEach(flag=>declared.add(flag));
    }
    for(const node of d.nodes)for(const flag of node.requires)
      if(!declared.has(flag))throw new Error(`Story flag '${flag}' is never granted.`);
    if(storyReachable(d).length)throw new Error('Story has a circular or unreachable flag dependency.');
    return storyClone(d);
  }
  export function encodeWorkshopStoryDocument(doc:WorkshopStoryDocument):string {
    const text=JSON.stringify(validateWorkshopStoryDocument(doc),null,2)+'\n';
    if(text.length>wsStoryLimit)throw new Error('Story file exceeds 256 KiB.');
    return text;
  }
  export function decodeWorkshopStoryDocument(text:string):WorkshopStoryDocument {
    if(typeof text!=='string'||text.length<4||text.length>wsStoryLimit)
      throw new Error('Story input is empty or larger than 256 KiB.');
    let data:unknown;try{data=JSON.parse(text);}catch{throw new Error('Story input is not valid JSON.');}
    return validateWorkshopStoryDocument(data);
  }
  export function generateWorkshopStoryDraft(room:Room,author='Creator',now=0):WorkshopStoryDocument {
    const reviewed=auditCampaign([room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
    if(reviewed.errors)throw new Error('Cannot generate a story for invalid geometry.');
    if(!storyText(author,100)||!storyInt(now,0,Number.MAX_SAFE_INTEGER))
      throw new Error('Invalid story author or creation timestamp.');
    const nodes:WorkshopStoryNode[]=[];
    const add=(id:string,title:string,body:string,role:WorkshopStoryRole,
      trigger:WorkshopStoryTrigger,extra:Partial<WorkshopStoryNode>={})=>{
      nodes.push({id,title,body,role,trigger,requires:[],grants:[],minFrame:0,
        priority:5,cooldown:240,maxShows:1,soundCue:'none',...extra});
    };
    add('entry','Facility signal',
      `You have entered ${room.name}. Recover the required fragments and identify a safe route to the exit.`,
      'control','entry',{grants:['arrived'],priority:10});
    if(room.shards.some(s=>s.reality===1))add('inverse','Gravity inverted',
      'Inverse gravity pulls toward the ceiling. Watch for a stable surface before changing the phase.',
      'engineer','inverse',{requires:['arrived'],grants:['inverted']});
    if(room.shards.some(s=>s.reality===2)||room.machines.length)
      add('chrono','Time isolated','Chrono pauses machinery while the player can still move.',
        'engineer','chrono',{requires:['arrived'],grants:['clock-observed']});
    if(room.shards.length)add('fragment','Signal fragment',
      'A reality-matched fragment was recovered. The exit remains sealed until all objectives are met.',
      'archive','fragment',{requires:['arrived'],maxShows:2,cooldown:180});
    if(room.relays?.length)add('relay','Security relay',
      'The relay responded. Check which linked gate changed state.',
      'system','relay',{requires:['arrived'],maxShows:2,cooldown:180});
    if(room.plates?.length)add('echo','Phase echo anchored',
      'The stationary echo preserves a position in its original reality.',
      'technician','echo',{requires:['arrived']});
    if(room.hazards.length||room.machines.some(m=>m.kind==='laser'))
      add('fault','Signal interrupted','The room reset. Recheck the hazard and timing before trying again.',
        'control','fault',{requires:['arrived'],priority:8,maxShows:3,cooldown:120});
    add('ready','Exit available',
      'All required objectives are synchronized. Reach the exit portal when you are ready.',
      'control','all-objectives',{requires:['arrived'],grants:['ready'],priority:9});
    add('end','Transmission complete',
      'The signal stabilized in this room. Continue refining the puzzle through human playtesting.',
      'archive','exit',{requires:['arrived'],priority:10});
    return validateWorkshopStoryDocument({format:WORKSHOP_STORY_FORMAT,schema:1,
      room:room.name,title:`${room.name} · Narrative draft`,
      intro:'Draft transmissions are optional and must be reviewed by a human author.',
      author,language:'en',created:now,updated:now,nodes});
  }
  export function workshopStoryReview(room:Room,raw:WorkshopStoryDocument):WorkshopStoryReview {
    const doc=validateWorkshopStoryDocument(raw),errors:string[]=[],warnings:string[]=[];
    if(doc.room!==room.name)errors.push('Story targets a different room name.');
    const triggers=new Set(doc.nodes.map(n=>n.trigger));
    const need=(condition:boolean,trigger:WorkshopStoryTrigger)=>{
      if(condition&&!triggers.has(trigger))warnings.push(`No optional transmission covers ${trigger}.`);
    };
    need(room.machines.some(m=>m.kind==='laser')||room.hazards.length>0,'fault');
    need(room.shards.some(q=>q.reality===1),'inverse');
    need(room.shards.some(q=>q.reality===2),'chrono');
    need((room.relays?.length??0)>0,'relay');need((room.plates?.length??0)>0,'echo');
    need(room.shards.length>0,'fragment');need(true,'entry');need(true,'exit');
    for(const n of doc.nodes){
      if(n.body.length>240)warnings.push(`${n.id}: long transmission may overwhelm a small screen.`);
      if(/red|blue|green|left corner|right corner/i.test(n.body))
        warnings.push(`${n.id}: check for visual-only descriptions and provide text alternatives.`);
      if(n.maxShows>5)warnings.push(`${n.id}: repeated narrative may distract during gameplay.`);
    }
    const mechanics=[...triggers].filter(t=>t!=='entry'&&t!=='manual');
    return {room:room.name,errors,warnings,staged:doc.nodes.length,mechanics,
      unreachable:storyReachable(doc),voiceCount:new Set(doc.nodes.map(n=>n.role)).size,
      estimatedReadSeconds:Math.ceil(doc.nodes.reduce((sum,n)=>sum+n.body.split(/\s+/).length,0)/2.6),
      manualChecks:['Review the actual text for narrative coherence and original attribution.',
        'Verify at 200% zoom, with screen readers, subtitles, sound muted and reduced motion.',
        'No transmission should block movement or obscure actionable objectives.']};
  }
  export function workshopStoryReviewText(r:WorkshopStoryReview):string {
    return [`Story review: ${r.room}. ${r.staged} optional transmissions from ${r.voiceCount} roles.`,
      `${r.errors.length} errors; ${r.warnings.length} review warnings; estimated ${r.estimatedReadSeconds}s to read all text.`,
      ...r.errors.map(x=>`ERROR: ${x}`),...r.warnings.map(x=>`REVIEW: ${x}`),
      ...r.manualChecks].join('\n');
  }
  export class WorkshopStoryDirector {
    private readonly doc:WorkshopStoryDocument;
    private readonly flagsValue=new Set<string>();
    private readonly plays=new Map<string,number>();
    private readonly lastFrame=new Map<string,number>();
    private readonly log:WorkshopStoryTransmission[]=[];
    private frameValue=-1;private idleCount=0;private finished=false;
    constructor(document:WorkshopStoryDocument){this.doc=validateWorkshopStoryDocument(document);}
    get flags(){return [...this.flagsValue].sort();}
    get history(){return storyClone(this.log);}
    private match(node:WorkshopStoryNode,state:WorkshopStoryState):boolean {
      if(state.frame<node.minFrame||!node.requires.every(x=>this.flagsValue.has(x))||
        (node.reality!==undefined&&node.reality!==state.reality)||
        (node.objectiveMin!==undefined&&state.fragments+state.relays<node.objectiveMin)||
        (node.objectiveMax!==undefined&&state.fragments+state.relays>node.objectiveMax)||
        (this.plays.get(node.id)??0)>=node.maxShows||
        (this.lastFrame.has(node.id)&&state.frame-this.lastFrame.get(node.id)!<node.cooldown))return false;
      switch(node.trigger){
        case 'entry':return state.frame===0;
        case 'prime':return state.reality===0&&state.event==='shift';
        case 'inverse':return state.reality===1&&state.event==='shift';
        case 'chrono':return state.reality===2&&state.event==='shift';
        case 'fragment':return state.event==='collect';
        case 'relay':return state.event==='relay';
        case 'echo':return state.event==='echo-set';
        case 'fault':return state.event==='death';
        case 'all-objectives':return state.remaining===0&&!state.won;
        case 'exit':return state.won||state.event==='win';
        case 'idle':return state.idleFrames>=240&&state.frame%240===0;
        case 'manual':return false;
      }
    }
    /** Playback uses logical frame numbers, never wall-clock time. At most one
     * transmission is dispatched per frame, avoiding cue floods. */
    tick(state:WorkshopStoryState):WorkshopStoryTransmission|null {
      if(this.finished)throw new Error('Story director has been closed.');
      if(!storyInt(state.frame,0,72000)||state.frame<=this.frameValue||
        ![0,1,2].includes(state.reality)||!storyInt(state.fragments,0,240)||
        !storyInt(state.relays,0,240)||!storyInt(state.remaining,0,240)||
        !storyInt(state.faults,0,72000)||!storyInt(state.idleFrames,0,72000)||
        typeof state.event!=='string'||state.event.length>80||
        typeof state.won!=='boolean'||typeof state.grounded!=='boolean')
        throw new Error('Story event state must be valid and strictly chronological.');
      this.frameValue=state.frame;
      this.idleCount=state.idleFrames;
      const eligible=this.doc.nodes.filter(n=>this.match(n,state))
        .sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id));
      const node=eligible[0];if(!node)return null;
      const count=(this.plays.get(node.id)??0)+1;this.plays.set(node.id,count);
      this.lastFrame.set(node.id,state.frame);
      const newFlags=node.grants.filter(f=>!this.flagsValue.has(f));
      newFlags.forEach(flag=>this.flagsValue.add(flag));
      const item:WorkshopStoryTransmission={nodeId:node.id,frame:state.frame,title:node.title,
        text:node.body,role:node.role,soundCue:node.soundCue??'none',
        announce:node.priority>=8,playCount:count,flagChanges:newFlags};
      this.log.push(item);return storyClone(item);
    }
    /** A manual transmission still requires author-specified prerequisites and
     * cooldown. This does not grant arbitrary flags to external callers. */
    manual(id:string,frame:number):WorkshopStoryTransmission {
      if(this.finished||!storyInt(frame,0,72000)||frame<this.frameValue||!storyNodeId(id))
        throw new Error('Manual transmission frame or ID is invalid.');
      const node=this.doc.nodes.find(n=>n.id===id);
      if(!node||node.trigger!=='manual'||!node.requires.every(f=>this.flagsValue.has(f))||
        (this.plays.get(id)??0)>=node.maxShows||
        (this.lastFrame.has(id)&&frame-this.lastFrame.get(id)!<node.cooldown))
        throw new Error('Manual transmission is not available.');
      const count=(this.plays.get(id)??0)+1;
      this.plays.set(id,count);this.lastFrame.set(id,frame);this.frameValue=frame;
      const newFlags=node.grants.filter(f=>!this.flagsValue.has(f));
      newFlags.forEach(f=>this.flagsValue.add(f));
      const transmission:WorkshopStoryTransmission={nodeId:id,frame,title:node.title,
        text:node.body,role:node.role,soundCue:node.soundCue??'none',
        announce:node.priority>=8,playCount:count,flagChanges:newFlags};
      this.log.push(transmission);return storyClone(transmission);
    }
    snapshot():WorkshopStoryDirectorSnapshot {
      const unlocked=this.doc.nodes.filter(n=>n.requires.every(f=>this.flagsValue.has(f))).length;
      return {room:this.doc.room,frame:this.frameValue,flags:this.flags,
        transmissions:storyClone(this.log),unlocked,
        blocked:this.doc.nodes.length-unlocked,
        neverShown:this.doc.nodes.filter(n=>!this.plays.has(n.id)).map(n=>n.id),
        waiting:this.doc.nodes.filter(n=>n.requires.every(f=>this.flagsValue.has(f))&&
          !this.plays.has(n.id)).map(n=>n.id),completed:this.finished};
    }
    close():WorkshopStoryDirectorSnapshot {this.finished=true;return this.snapshot();}
  }
}
