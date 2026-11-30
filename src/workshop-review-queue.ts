namespace SV {
  /** Offline change proposals. Approval only marks a local review; accepting
   * a proposal requires an additional explicit command by the workshop owner. */
  export const WORKSHOP_REVIEW_FORMAT='shiftverse-workshop-review-queue';
  export type WorkshopReviewState='draft'|'proposed'|'changes-requested'|'approved'|'rejected'|'applied';
  export type WorkshopReviewCheck='schema'|'geometry'|'replay'|'keyboard'|'touch'|'reduced-motion'|
    'high-contrast'|'performance'|'credits'|'licensing';
  export type WorkshopReviewDecision={at:number;status:'pass'|'fail'|'not-run';note:string};
  export type WorkshopReviewProposal={id:string;title:string;author:string;reason:string;
    created:number;updated:number;state:WorkshopReviewState;base:WorkshopProject;
    patch:WorkshopPatch;checklist:Partial<Record<WorkshopReviewCheck,WorkshopReviewDecision>>;
    comments:{id:string;at:number;body:string;by:string}[];
    reviewer:string;reviewNote:string;appliedFingerprint?:string};
  export type WorkshopReviewQueueData={format:typeof WORKSHOP_REVIEW_FORMAT;schema:1;
    created:number;updated:number;sequence:number;items:WorkshopReviewProposal[]};
  export type WorkshopReviewPreview={id:string;state:WorkshopReviewState;
    compatible:boolean;reason:string;changes:WorkshopDiff;conflicts:WorkshopMergeConflict[];
    candidate:WorkshopProject|null;warnings:string[]};
  export type WorkshopReviewSummary={count:number;draft:number;pending:number;
    approved:number;applied:number;blocked:number;top:string[];warnings:string[]};
  const wrqCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wrqTime=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
  const wrqText=(x:unknown,max:number,min=1)=>typeof x==='string'&&
    x.trim().length>=min&&x.length<=max&&!/[\u0000-\u001f\u007f]/.test(x);
  const wrqStates:readonly WorkshopReviewState[]=['draft','proposed','changes-requested','approved','rejected','applied'];
  const wrqChecks:readonly WorkshopReviewCheck[]=['schema','geometry','replay','keyboard','touch',
    'reduced-motion','high-contrast','performance','credits','licensing'];
  const wrqStatuses=['pass','fail','not-run'];
  const wrqTransitions:Record<WorkshopReviewState,readonly WorkshopReviewState[]>={
    draft:['proposed','rejected'],proposed:['changes-requested','approved','rejected'],
    'changes-requested':['proposed','rejected'],approved:['changes-requested','applied','rejected'],
    rejected:['draft'],applied:[]};
  const wrqDecision=(d:WorkshopReviewDecision):boolean=>!!d&&
    wrqTime(d.at)&&wrqStatuses.includes(d.status)&&wrqText(d.note,500,0);
  const wrqChecksValid=(checks:WorkshopReviewProposal['checklist'])=>!!checks&&
    typeof checks==='object'&&!Array.isArray(checks)&&Object.entries(checks).every(([key,value])=>
      wrqChecks.includes(key as WorkshopReviewCheck)&&wrqDecision(value));
  function wrqValidateItem(item:WorkshopReviewProposal):void {
    if(!item||!/^proposal-[1-9][0-9]*$/.test(item.id)||!wrqText(item.title,120)||
      !wrqText(item.author,100)||!wrqText(item.reason,2000)||!wrqTime(item.created)||
      !wrqTime(item.updated)||item.updated<item.created||!wrqStates.includes(item.state)||
      !validateWorkshop(item.base).ok||!wrqChecksValid(item.checklist)||
      !Array.isArray(item.comments)||item.comments.length>100||!wrqText(item.reviewer,100,0)||
      !wrqText(item.reviewNote,1000,0)||
      (item.appliedFingerprint!==undefined&&!wrqText(item.appliedFingerprint,100)))
      throw new Error('Invalid offline review proposal.');
    if(item.comments.some(c=>!c||!/^note-[1-9][0-9]*$/.test(c.id)||!wrqTime(c.at)||
      !wrqText(c.by,100)||!wrqText(c.body,1200)))throw new Error('Invalid review comment.');
    const ids=new Set(item.comments.map(c=>c.id));
    if(ids.size!==item.comments.length)throw new Error('Duplicate offline review comment.');
    if(item.state==='applied'&&!item.appliedFingerprint)
      throw new Error('An applied proposal must record its final fingerprint.');
    if(!item.patch||item.patch.format!=='shiftverse-workshop-patch'||
      !validateWorkshop(item.patch.project).ok)
      throw new Error('Review proposal patch is invalid.');
    applyWorkshopPatch(item.base,item.patch);
  }
  export function validateWorkshopReviewQueue(data:unknown):WorkshopReviewQueueData{
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Review queue must be a JSON object.');
    const b=data as WorkshopReviewQueueData;
    if(b.format!==WORKSHOP_REVIEW_FORMAT||b.schema!==1||!wrqTime(b.created)||
      !wrqTime(b.updated)||b.updated<b.created||!wrqTime(b.sequence)||b.sequence<1||
      b.sequence>200000||!Array.isArray(b.items)||b.items.length>30)
      throw new Error('Invalid review queue metadata or proposal limit.');
    const ids=new Set<string>();let biggest=0;
    for(const item of b.items){wrqValidateItem(item);if(ids.has(item.id))throw new Error('Duplicate proposal ID.');
      ids.add(item.id);biggest=Math.max(biggest,Number(item.id.slice(9)));
    }
    if(b.sequence<=biggest)throw new Error('Review proposal sequence is stale.');
    const cloned=wrqCopy(b);
    if(JSON.stringify(cloned).length>3*1024*1024)throw new Error('Review queue exceeds 3 MiB.');
    return cloned;
  }
  export function encodeWorkshopReviewQueue(data:WorkshopReviewQueueData):string{
    return JSON.stringify(validateWorkshopReviewQueue(data),null,2)+'\n';
  }
  export function decodeWorkshopReviewQueue(raw:string):WorkshopReviewQueueData{
    if(typeof raw!=='string'||raw.length<4||raw.length>3*1024*1024)
      throw new Error('Review queue is empty or too large.');
    let object:unknown;try{object=JSON.parse(raw);}catch{throw new Error('Review queue is not valid JSON.');}
    return validateWorkshopReviewQueue(object);
  }
  export class WorkshopReviewQueue{
    private data:WorkshopReviewQueueData;
    constructor(data?:WorkshopReviewQueueData){this.data=data?validateWorkshopReviewQueue(data):{
      format:WORKSHOP_REVIEW_FORMAT,schema:1,created:0,updated:0,sequence:1,items:[]};}
    get count(){return this.data.items.length;}
    get proposals(){return wrqCopy(this.data.items);}
    snapshot(){return validateWorkshopReviewQueue(this.data);}
    private transaction(mutator:(next:WorkshopReviewQueueData)=>void,now:number){
      if(!wrqTime(now)||now<this.data.updated)throw new Error('Invalid review transaction time.');
      const next=wrqCopy(this.data);mutator(next);next.updated=now;this.data=validateWorkshopReviewQueue(next);
    }
    private find(next:WorkshopReviewQueueData,id:string):WorkshopReviewProposal{
      const item=next.items.find(p=>p.id===id);
      if(!item)throw new Error('Unknown offline review proposal.');
      return item;
    }
    propose(base:WorkshopProject,target:WorkshopProject,title:string,author:string,reason:string,now:number){
      if(!wrqText(title,120)||!wrqText(author,100)||!wrqText(reason,2000))
        throw new Error('Title, author and reason are required.');
      let id='';
      this.transaction(next=>{
        if(next.items.length>=30)throw new Error('Review queue is full.');
        const patch=makeWorkshopPatch(base,target,reason);
        if(patch.changes===0)throw new Error('Proposal contains no changes.');
        id=`proposal-${next.sequence++}`;
        next.items.push({id,title,author,reason,created:now,updated:now,state:'draft',
          base:cloneWorkshopProject(base),patch,checklist:{},comments:[],reviewer:'',reviewNote:''});
      },now);return this.proposals.find(p=>p.id===id)!;
    }
    transition(id:string,state:WorkshopReviewState,reviewer:string,reviewNote:string,now:number){
      if(!wrqStates.includes(state)||!wrqText(reviewer,100)||!wrqText(reviewNote,1000))
        throw new Error('Reviewer and review note are required.');
      this.transaction(next=>{
        const p=this.find(next,id);
        if(state==='applied')throw new Error('Use explicit applyReviewed() after preview.');
        if(!wrqTransitions[p.state].includes(state))throw new Error('Unsupported review status transition.');
        if(state==='approved'&&Object.values(p.checklist).some(c=>c?.status==='fail'))
          throw new Error('Resolve failed checks before approving.');
        if(state==='approved'&&(['schema','geometry'] as WorkshopReviewCheck[]).some(check=>
          p.checklist[check]?.status!=='pass'||!p.checklist[check]?.note.trim()))
          throw new Error('Approval requires recorded schema and geometry evidence.');
        p.state=state;p.reviewer=reviewer;p.reviewNote=reviewNote;p.updated=now;
      },now);
      return this.proposals.find(p=>p.id===id)!;
    }
    recordCheck(id:string,check:WorkshopReviewCheck,status:'pass'|'fail'|'not-run',note:string,now:number){
      if(!wrqChecks.includes(check)||!wrqStatuses.includes(status)||!wrqText(note,500,0))
        throw new Error('Invalid review check.');
      this.transaction(next=>{const p=this.find(next,id);
        if(p.state==='applied'||p.state==='rejected')throw new Error('Finalized proposal checks are immutable.');
        p.checklist[check]={at:now,status,note};p.updated=now;
      },now);
    }
    comment(id:string,by:string,body:string,now:number){
      if(!wrqText(by,100)||!wrqText(body,1200))throw new Error('Invalid reviewer comment.');
      this.transaction(next=>{const p=this.find(next,id);
        if(p.comments.length>=100)throw new Error('Too many comments in proposal.');
        p.comments.push({id:`note-${p.comments.length+1}`,at:now,body,by});p.updated=now;
      },now);
    }
    preview(id:string,current:WorkshopProject):WorkshopReviewPreview{
      const proposal=this.find(this.data,id);
      if(!validateWorkshop(current).ok)throw new Error('Current workshop draft is invalid.');
      const changes=diffWorkshops(proposal.base,proposal.patch.project);
      const direct=workshopFingerprint(current)===proposal.patch.baseFingerprint;
      let candidate:WorkshopProject|null=null,conflicts:WorkshopMergeConflict[]=[],reason='';
      if(direct){candidate=applyWorkshopPatch(current,proposal.patch);reason='Exact base revision; patch can apply directly.';}
      else {const merged=mergeWorkshops(proposal.base,current,proposal.patch.project);
        candidate=merged.project;conflicts=merged.conflicts;
        reason=merged.ok?'Current draft diverged, but a conflict-free three-way merge is available.':
          `Review required: ${merged.unresolved} conflicts or invalid merged geometry.`;
      }
      const warnings:string[]=[];
      if(proposal.state!=='approved')warnings.push('Proposal is not manually approved.');
      for(const [check,result] of Object.entries(proposal.checklist)){
        if(result?.status==='fail')warnings.push(`Review check ${check} failed.`);
      }
      if(candidate){
        const geometry=inspectWorkshop(candidate).filter(x=>x.severity==='error');
        if(geometry.length)warnings.push(`${geometry.length} additional geometry diagnostic errors.`);
      }
      return {id,state:proposal.state,compatible:!!candidate&&warnings.length===0,reason,
        changes,conflicts,candidate:(!candidate||warnings.length)?null:candidate,warnings};
    }
    applyReviewed(id:string,current:WorkshopProject,now:number):WorkshopProject{
      const preview=this.preview(id,current);
      if(!preview.compatible||!preview.candidate)throw new Error('Review or merge conflicts block application.');
      const copy=cloneWorkshopProject(preview.candidate);
      this.transaction(next=>{const p=this.find(next,id);
        if(p.state!=='approved')throw new Error('Proposal must be approved by a human first.');
        p.state='applied';p.appliedFingerprint=workshopFingerprint(copy);p.updated=now;
      },now);
      return copy;
    }
    summary():WorkshopReviewSummary{
      const items=this.data.items;
      const draft=items.filter(p=>p.state==='draft').length;
      const pending=items.filter(p=>p.state==='proposed'||p.state==='changes-requested').length;
      const approved=items.filter(p=>p.state==='approved').length;
      const applied=items.filter(p=>p.state==='applied').length;
      const blocked=items.filter(p=>Object.values(p.checklist).some(c=>c?.status==='fail')).length;
      return {count:items.length,draft,pending,approved,applied,blocked,
        top:items.slice(-12).map(p=>`${p.id} · ${p.state} · ${p.title} (${p.patch.changes} changes)`),
        warnings:['Approvals are local notes, not GitHub reviews or publication permission.',
          'All patch applications require explicit preview and authorization.',
          'Do not assume static geometry checks prove a playable route.']};
    }
  }
  export function workshopReviewQueueText(result:WorkshopReviewSummary):string{
    return [`${result.count} proposals · ${result.pending} awaiting review · ${result.approved} approved · ${result.applied} applied`,
      ...result.top,...result.warnings].join('\n');
  }
}
