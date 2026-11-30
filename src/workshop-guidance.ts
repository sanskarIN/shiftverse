namespace SV {
  /** Nonblocking, local-first instructional cues. Cards can be authored and
   * previewed independently of official campaign hints and save data. */
  export const WORKSHOP_GUIDE_FORMAT='shiftverse-workshop-guide';
  export type WorkshopGuideMode='off'|'gentle'|'guided';
  export type WorkshopGuideTrigger='entry'|'first-shift'|'first-inverse'|'first-chrono'|
    'first-jump'|'blocked-shift'|'first-collect'|'first-relay'|'first-echo'|
    'first-fault'|'idle'|'all-objectives'|'exit-won';
  export type WorkshopGuideTone='mechanic'|'navigation'|'safety'|'story';
  export type WorkshopGuideCard={id:string;title:string;body:string;
    trigger:WorkshopGuideTrigger;tone:WorkshopGuideTone;
    minFrame:number;cooldown:number;importance:1|2|3;once:boolean;
    reality?:Reality;maxShows?:number};
  export type WorkshopGuideDocument={format:typeof WORKSHOP_GUIDE_FORMAT;schema:1;
    room:string;cards:WorkshopGuideCard[];intro:string;
    gentleCap:number;created:number;updated:number};
  export type WorkshopGuideEvent={frame:number;x:number;y:number;
    reality:Reality;event:string;completed:boolean;won:boolean;
    faults:number;collected:number;relays:number};
  export type WorkshopGuideMoment={frame:number;card:WorkshopGuideCard;
    reason:string;forced:boolean};
  export type WorkshopGuideLog={mode:WorkshopGuideMode;frame:number;
    shown:WorkshopGuideMoment[];available:number;suppressed:number;
    dismissed:string[];lastPosition:{x:number;y:number};
    notes:string[]};
  export type WorkshopGuideIssue={severity:'error'|'review'|'info';cardId:string;
    code:string;message:string};
  const wgcCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wgcInt=(n:unknown,low:number,high:number)=>typeof n==='number'&&
    Number.isSafeInteger(n)&&n>=low&&n<=high;
  const wgcText=(text:unknown,max:number)=>typeof text==='string'&&
    text.length>0&&text.length<=max&&!/[\u0000-\u001f\u007f]/.test(text);
  const wgcTriggers:readonly WorkshopGuideTrigger[]=['entry','first-shift','first-inverse',
    'first-chrono','first-jump','blocked-shift','first-collect','first-relay',
    'first-echo','first-fault','idle','all-objectives','exit-won'];
  const wgcTones:readonly WorkshopGuideTone[]=['mechanic','navigation','safety','story'];
  const wgcMode=(value:unknown):value is WorkshopGuideMode=>value==='off'||value==='gentle'||value==='guided';
  function wgcCard(card:WorkshopGuideCard):void{
    if(!card||!wgcText(card.id,48)||!/^[-a-z0-9_]+$/i.test(card.id)||
      !wgcText(card.title,90)||!wgcText(card.body,400)||
      !wgcTriggers.includes(card.trigger)||!wgcTones.includes(card.tone)||
      !wgcInt(card.minFrame,0,120*60*30)||!wgcInt(card.cooldown,0,120*60*5)||
      !wgcInt(card.importance,1,3)||typeof card.once!=='boolean'||
      (card.reality!==undefined&&![0,1,2].includes(card.reality))||
      (card.maxShows!==undefined&&!wgcInt(card.maxShows,1,10)))
      throw new Error('Invalid instructional card or display limits.');
  }
  export function validateWorkshopGuide(value:unknown):WorkshopGuideDocument{
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Guide must be an object.');
    const d=value as WorkshopGuideDocument;
    if(d.format!==WORKSHOP_GUIDE_FORMAT||d.schema!==1||!wgcText(d.room,128)||
      typeof d.intro!=='string'||d.intro.length>400||!wgcInt(d.gentleCap,0,10)||
      !wgcInt(d.created,0,Number.MAX_SAFE_INTEGER)||!wgcInt(d.updated,d.created,Number.MAX_SAFE_INTEGER)||
      !Array.isArray(d.cards)||d.cards.length<1||d.cards.length>60)
      throw new Error('Guide metadata or card count is invalid.');
    const ids=new Set<string>();
    for(const card of d.cards){wgcCard(card);
      if(ids.has(card.id))throw new Error('Guide card identifiers must be unique.');
      ids.add(card.id);
    }
    return wgcCopy(d);
  }
  const wgcMake=(id:string,title:string,body:string,trigger:WorkshopGuideTrigger,
    tone:WorkshopGuideTone,importance:1|2|3,extra:Partial<WorkshopGuideCard>={}):WorkshopGuideCard=>({
      id,title,body,trigger,tone,minFrame:0,cooldown:150,importance,once:true,...extra});
  /** Construct cue descriptions from room mechanics without prescribing a
   * path or revealing a supposedly guaranteed puzzle solution. */
  export function generateWorkshopGuide(room:Room,now=0):WorkshopGuideDocument{
    if(!wgcInt(now,0,Number.MAX_SAFE_INTEGER)||!room||!wgcText(room.name,128))
      throw new Error('Cannot create guide from invalid room name or timestamp.');
    const doc:WorkshopGuideDocument={format:WORKSHOP_GUIDE_FORMAT,schema:1,room:room.name,
      intro:'Optional clues are advisory and never block movement or reveal complete routes.',
      gentleCap:2,created:now,updated:now,cards:[
        wgcMake('welcome','Find the signal','Move with A/D or arrows and jump with Space. Locate the exit portal and phase fragments.',
          'entry','navigation',3,{cooldown:0}),
        wgcMake('jump','Momentum and timing','You can jump while grounded; watch how surfaces change in other realities.',
          'first-jump','mechanic',1),
        wgcMake('idle','Not sure where to go?','Look for the nearest uncollected fragment or the outline of a sealed gateway.',
          'idle','navigation',2,{minFrame:240,cooldown:480,once:false,maxShows:2}),
        wgcMake('blocked','A blocked transition','Reality changes require enough clear space. Move away from the wall and try again.',
          'blocked-shift','safety',3,{cooldown:180}),
        wgcMake('exit','The signal is back','You completed this local room. Check your route and feedback before sharing.',
          'exit-won','story',1)
      ]};
    const allPhases=new Set(room.shards.map(s=>s.reality));
    (room.relays??[]).forEach(r=>allPhases.add(r.reality));
    (room.plates??[]).forEach(p=>allPhases.add(p.reality));
    if(allPhases.size>1||room.solids.some(s=>s.mask!==undefined))
      doc.cards.push(wgcMake('reality','Three paths through one room',
        'Use Shift to cycle realities or 1/2/3 to select Prime, Inverse or Chrono directly.',
        'first-shift','mechanic',3));
    if(allPhases.has(1))doc.cards.push(wgcMake('inverse','Gravity inversion',
      'Inverse pulls you toward the ceiling. Look upward for fragments that Prime cannot reach.',
      'first-inverse','mechanic',2));
    if(allPhases.has(2)||room.machines.length)
      doc.cards.push(wgcMake('chrono','A motionless moment',
        'Chrono freezes machinery positions while your character continues to move.',
        'first-chrono','mechanic',2));
    if(room.shards.length)
      doc.cards.push(wgcMake('fragment','Fragment captured',
        'Collect all fragments in their matching realities before entering the exit portal.',
        'first-collect','navigation',2));
    if(room.relays?.length)
      doc.cards.push(wgcMake('relay','Linked relay',
        'Touch the linked relay in its matching reality to release a persistent security seal.',
        'first-relay','mechanic',2));
    if(room.plates?.length)
      doc.cards.push(wgcMake('echo','Phase echo anchored',
        'An anchored phase echo can keep a matching pressure plate activated after you move away.',
        'first-echo','mechanic',2));
    if(room.hazards.length||room.machines.some(m=>m.kind==='laser'))
      doc.cards.push(wgcMake('fault','Another timeline remains',
        'After a fault, inspect hazards and try a different timing or reality choice.',
        'first-fault','safety',2));
    if(room.shards.length||room.relays?.length)
      doc.cards.push(wgcMake('objectives','The exit is ready',
        'All required objectives are complete. Reach the exit portal to finish this room.',
        'all-objectives','navigation',3));
    return validateWorkshopGuide(doc);
  }
  export function encodeWorkshopGuide(doc:WorkshopGuideDocument):string{
    const content=JSON.stringify(validateWorkshopGuide(doc),null,2)+'\n';
    if(content.length>128*1024)throw new Error('Guide export exceeds 128 KiB.');
    return content;
  }
  export function decodeWorkshopGuide(raw:string):WorkshopGuideDocument{
    if(typeof raw!=='string'||raw.length<4||raw.length>128*1024)
      throw new Error('Guide JSON is empty or exceeds 128 KiB.');
    let data:unknown;try{data=JSON.parse(raw);}catch{throw new Error('Guide is not valid JSON.');}
    return validateWorkshopGuide(data);
  }
  export function reviewWorkshopGuide(room:Room,document:WorkshopGuideDocument):WorkshopGuideIssue[]{
    const guide=validateWorkshopGuide(document),issues:WorkshopGuideIssue[]=[];
    const add=(severity:WorkshopGuideIssue['severity'],cardId:string,code:string,message:string)=>
      issues.push({severity,cardId,code,message});
    if(guide.room!==room.name)add('error','document','room-mismatch','Guide references a different room.');
    const triggers=new Set(guide.cards.map(x=>x.trigger));
    const need=(condition:boolean,trigger:WorkshopGuideTrigger)=>{
      if(condition&&!triggers.has(trigger))add('review',trigger,'missing-cue',
        `No optional instructional cue exists for ${trigger}.`);
    };
    need(room.solids.some(x=>x.mask!==undefined)||new Set(room.shards.map(x=>x.reality)).size>1,'first-shift');
    need(room.shards.some(x=>x.reality===1),'first-inverse');
    need(room.machines.length>0,'first-chrono');
    need((room.relays?.length??0)>0,'first-relay');
    need((room.plates?.length??0)>0,'first-echo');
    need(room.shards.length>0,'first-collect');
    need(room.hazards.length>0,'first-fault');
    if(!triggers.has('entry'))add('review','entry','no-intro','No entry cue is available.');
    if(!triggers.has('exit-won'))add('review','exit','no-ending','No completion cue is available.');
    for(const card of guide.cards){
      if(/left\s+of|right\s+of|red|blue|green|purple|yellow/i.test(card.body))
        add('review',card.id,'color-position-dependence',
          'This cue may rely on a visual location or color. Provide a textual alternative.');
      if(card.body.length>240)add('review',card.id,'long-cue',
        'Long instructions may hide action buttons on small screens.');
      if(card.importance===3&&card.trigger==='idle'&&card.cooldown<240)
        add('review',card.id,'interrupt-frequency','Frequent high-importance idle cues may become distracting.');
    }
    return issues;
  }
  const wgcEvent=(name:WorkshopGuideTrigger,state:WorkshopGuideEvent,context:{
    firstReality:Set<Reality>;firstEvents:Set<string>;idleFrames:number}):boolean=>{
    switch(name){
      case 'entry':return state.frame===0;
      case 'first-shift':return state.event==='shift'&&!context.firstEvents.has('shift');
      case 'first-inverse':return state.reality===1&&!context.firstReality.has(1);
      case 'first-chrono':return state.reality===2&&!context.firstReality.has(2);
      case 'first-jump':return state.event==='jump'&&!context.firstEvents.has('jump');
      case 'blocked-shift':return state.event==='blocked';
      case 'first-collect':return state.event==='collect'&&!context.firstEvents.has('collect');
      case 'first-relay':return state.event==='relay'&&!context.firstEvents.has('relay');
      case 'first-echo':return state.event==='echo-set'&&!context.firstEvents.has('echo-set');
      case 'first-fault':return state.event==='death'&&!context.firstEvents.has('death');
      case 'idle':return context.idleFrames>=240;
      case 'all-objectives':return state.completed&&!context.firstEvents.has('completed');
      case 'exit-won':return state.won;
    }
  };
  export class WorkshopGuideSession {
    private readonly doc:WorkshopGuideDocument;
    private modeValue:WorkshopGuideMode;
    private moments:WorkshopGuideMoment[]=[];
    private dismissed=new Set<string>();
    private displays=new Map<string,number>();
    private lastShown=-1e8;
    private lastFrame=-1;
    private lastPosition={x:0,y:0};
    private firstReality=new Set<Reality>();
    private firstEvents=new Set<string>();
    private idleFrames=0;
    private suppressed=0;
    constructor(document:WorkshopGuideDocument,mode:WorkshopGuideMode='gentle'){
      this.doc=validateWorkshopGuide(document);
      if(!wgcMode(mode))throw new Error('Invalid guide presentation mode.');
      this.modeValue=mode;
    }
    get mode(){return this.modeValue;}
    setMode(mode:WorkshopGuideMode){
      if(!wgcMode(mode))throw new Error('Invalid guide mode.');this.modeValue=mode;
    }
    dismiss(id:string){
      if(!this.doc.cards.some(c=>c.id===id))throw new Error('Unknown guide card to dismiss.');
      this.dismissed.add(id);
    }
    reset(){this.moments=[];this.dismissed.clear();this.displays.clear();
      this.lastShown=-1e8;this.lastFrame=-1;this.lastPosition={x:0,y:0};
      this.firstReality.clear();this.firstEvents.clear();this.idleFrames=0;this.suppressed=0;}
    step(event:WorkshopGuideEvent):WorkshopGuideMoment|null{
      if(!event||!wgcInt(event.frame,0,120*60*30)||
        ![0,1,2].includes(event.reality)||!Number.isFinite(event.x)||
        !Number.isFinite(event.y)||!wgcInt(event.faults,0,100000)||
        !wgcInt(event.collected,0,1000)||!wgcInt(event.relays,0,1000)||
        typeof event.event!=='string'||event.event.length>48||
        typeof event.completed!=='boolean'||typeof event.won!=='boolean')
        throw new Error('Guide observation contains invalid room state.');
      if(event.frame<=this.lastFrame)throw new Error('Guide frames must advance monotonically.');
      if(this.lastFrame<0){this.idleFrames=0;this.lastPosition={x:event.x,y:event.y};}
      else {
        this.idleFrames=Math.hypot(event.x-this.lastPosition.x,event.y-this.lastPosition.y)<.2?
          this.idleFrames+(event.frame-this.lastFrame):0;
        this.lastPosition={x:event.x,y:event.y};
      }
      const context={firstReality:this.firstReality,firstEvents:this.firstEvents,idleFrames:this.idleFrames};
      let choice:WorkshopGuideCard|null=null;
      if(this.modeValue!=='off'&&
        (this.modeValue==='guided'||this.moments.length<this.doc.gentleCap)){
        const eligible=this.doc.cards.filter(card=>event.frame>=card.minFrame&&
          (card.reality===undefined||card.reality===event.reality));
        const candidates=eligible.filter(card=>event.frame>=card.minFrame&&
          !this.dismissed.has(card.id)&&
          (this.displays.get(card.id)??0)<(card.once?1:card.maxShows??10)&&
          event.frame-this.lastShown>=card.cooldown&&wgcEvent(card.trigger,event,context));
        candidates.sort((a,b)=>b.importance-a.importance||a.id.localeCompare(b.id));
        choice=candidates[0]??null;
        if(!choice&&eligible.some(c=>wgcEvent(c.trigger,event,context)))this.suppressed++;
      }
      this.lastFrame=event.frame;
      this.firstReality.add(event.reality);
      if(event.event)this.firstEvents.add(event.event);
      if(event.completed)this.firstEvents.add('completed');
      if(!choice)return null;
      const moment:WorkshopGuideMoment={frame:event.frame,card:wgcCopy(choice),
        reason:choice.trigger,forced:false};
      this.moments.push(moment);this.lastShown=event.frame;
      this.displays.set(choice.id,(this.displays.get(choice.id)??0)+1);
      return wgcCopy(moment);
    }
    snapshot():WorkshopGuideLog{
      return {mode:this.modeValue,frame:this.lastFrame,shown:wgcCopy(this.moments),
        available:this.doc.cards.length,suppressed:this.suppressed,
        dismissed:[...this.dismissed],lastPosition:{...this.lastPosition},
        notes:['Guide cards never pause or modify physical simulation.',
          'An idle cue can be disabled; it is never evidence of a stuck or unsolvable room.']};
    }
    export():string{
      return JSON.stringify({document:this.doc,log:this.snapshot()},null,2)+'\n';
    }
  }
  export function workshopGuideText(document:WorkshopGuideDocument):string{
    const d=validateWorkshopGuide(document);
    return [`Optional local cues for ${d.room}`,d.intro,
      ...d.cards.map(c=>`${c.id} [${c.trigger}] ${c.title}: ${c.body}`),
      'Cards are optional, may be dismissed, and are not proofs of puzzle solutions.'].join('\n');
  }
}
