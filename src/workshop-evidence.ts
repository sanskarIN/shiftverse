namespace SV {
  /** Read-only local QA evidence. The bundle intentionally separates evidence
   * from the editable level project and never installs imported test files. */
  export const WORKSHOP_EVIDENCE_FORMAT='shiftverse-workshop-evidence-bundle';
  export type WorkshopEvidenceType='regressions'|'benchmark'|'risk'|'story'|'observation';
  export type WorkshopEvidenceValue=WorkshopRegressionSuite|WorkshopBenchmarkReport|
    WorkshopRiskReport|WorkshopStoryDocument|WorkshopObservationRecord;
  export type WorkshopEvidenceItem={id:string;type:WorkshopEvidenceType;label:string;
    room:string;fingerprint:string;content:WorkshopEvidenceValue;
    author:string;source:'captured'|'authored'|'imported';reviewed:boolean;
    reviewNote:string};
  export type WorkshopEvidenceBundle={format:typeof WORKSHOP_EVIDENCE_FORMAT;schema:1;
    projectName:string;projectFingerprint:string;creator:string;
    assistanceDisclosure:string;created:number;updated:number;
    items:WorkshopEvidenceItem[];notes:string};
  export type WorkshopEvidenceIssue={severity:'blocker'|'review'|'info';id:string;
    itemId:string;message:string};
  export type WorkshopEvidenceAudit={project:string;items:number;reviewed:number;
    regressions:number;benchmarkRuns:number;hazardReviews:number;
    authoredStories:number;observedRuns:number;blockers:number;
    warnings:number;issues:WorkshopEvidenceIssue[];publishReady:boolean;
    overview:string;manualActions:string[]};
  const evCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const evSafe=(v:unknown,max:number,allowEmpty=false)=>typeof v==='string'&&v.length<=max&&
    (allowEmpty||v.trim().length>0)&&!/[\u0000-\u001f\u007f\u202a-\u202e]/.test(v);
  const evInt=(n:unknown,a:number,b:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=a&&n<=b;
  const evId=(v:unknown)=>typeof v==='string'&&/^evidence-[a-z0-9][a-z0-9_-]{0,47}$/.test(v);
  const evTypes:WorkshopEvidenceType[]=['regressions','benchmark','risk','story','observation'];
  const evFingerprint=(item:WorkshopEvidenceValue,type:WorkshopEvidenceType)=>{
    if(type==='story'||type==='observation')return '';
    if(type==='regressions')return '';
    return (item as WorkshopRiskReport|WorkshopBenchmarkReport).fingerprint;
  };
  function evCheckContent(item:WorkshopEvidenceItem):WorkshopEvidenceValue {
    switch(item.type){
      case 'regressions':return validateWorkshopRegressionSuite(item.content);
      case 'benchmark':return validateWorkshopBenchmarkReport(item.content);
      case 'risk':return validateWorkshopRiskReport(item.content);
      case 'story':return validateWorkshopStoryDocument(item.content);
      case 'observation':return validateWorkshopObservation(item.content);
    }
  }
  export function validateWorkshopEvidenceBundle(raw:unknown):WorkshopEvidenceBundle {
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Evidence bundle must be an object.');
    const bundle=raw as WorkshopEvidenceBundle;
    if(bundle.format!==WORKSHOP_EVIDENCE_FORMAT||bundle.schema!==1||
      !evSafe(bundle.projectName,100)||!evSafe(bundle.projectFingerprint,100)||
      !evSafe(bundle.creator,100)||!evSafe(bundle.assistanceDisclosure,2000,true)||
      !evSafe(bundle.notes,4000,true)||
      !evInt(bundle.created,0,Number.MAX_SAFE_INTEGER)||
      !evInt(bundle.updated,bundle.created,Number.MAX_SAFE_INTEGER)||
      !Array.isArray(bundle.items)||bundle.items.length>60)
      throw new Error('Evidence bundle metadata or count is invalid.');
    const ids=new Set<string>();
    for(const item of bundle.items){
      if(!item||!evId(item.id)||ids.has(item.id)||!evTypes.includes(item.type)||
        !evSafe(item.label,120)||!evSafe(item.room,128)||
        !evSafe(item.fingerprint,100,true)||!evSafe(item.author,100)||
        !['captured','authored','imported'].includes(item.source)||
        typeof item.reviewed!=='boolean'||!evSafe(item.reviewNote,1000,true)||
        (item.reviewed&&!item.reviewNote.trim()))
        throw new Error('Evidence item metadata, authorship or review is invalid.');
      ids.add(item.id);
      const clean=evCheckContent(item);
      if(item.type!=='regressions'&&
        (clean as WorkshopBenchmarkReport|WorkshopRiskReport|WorkshopStoryDocument|
          WorkshopObservationRecord).room!==item.room)
        throw new Error('Evidence room reference differs from its file content.');
      const fingerprint=evFingerprint(clean,item.type);
      if(fingerprint&&item.fingerprint!==fingerprint)
        throw new Error('Evidence fingerprint does not match attached report.');
    }
    return evCopy(bundle);
  }
  export function newWorkshopEvidenceBundle(project:WorkshopProject,
    creator='Unspecified author',created=0):WorkshopEvidenceBundle {
    if(!validateWorkshop(project).ok||!evSafe(creator,100)||
      !evInt(created,0,Number.MAX_SAFE_INTEGER))
      throw new Error('Cannot create evidence for invalid project or creator.');
    return {format:WORKSHOP_EVIDENCE_FORMAT,schema:1,
      projectName:project.name,projectFingerprint:workshopFingerprint(project),creator,
      assistanceDisclosure:'',created,updated:created,items:[],notes:''};
  }
  export function attachWorkshopEvidence(bundle:WorkshopEvidenceBundle,
    data:{id:string;type:WorkshopEvidenceType;label:string;room:string;
      content:WorkshopEvidenceValue;author:string;
      source:'captured'|'authored'|'imported'},now:number):WorkshopEvidenceBundle {
    const current=validateWorkshopEvidenceBundle(bundle);
    if(!evInt(now,current.updated,Number.MAX_SAFE_INTEGER))
      throw new Error('Evidence modification timestamp is invalid.');
    if(!evTypes.includes(data.type))throw new Error('Invalid evidence type.');
    const clean=evCheckContent({...data,fingerprint:'',reviewed:false,reviewNote:''});
    const item:WorkshopEvidenceItem={...evCopy(data),content:clean,
      fingerprint:evFingerprint(clean,data.type),reviewed:false,reviewNote:''};
    return validateWorkshopEvidenceBundle({...current,updated:now,
      items:[...current.items,item]});
  }
  export function reviewWorkshopEvidence(bundle:WorkshopEvidenceBundle,id:string,
    reviewNote:string,now:number):WorkshopEvidenceBundle {
    const current=validateWorkshopEvidenceBundle(bundle);
    if(!evInt(now,current.updated,Number.MAX_SAFE_INTEGER)||
      !evSafe(reviewNote,1000)||!current.items.some(item=>item.id===id))
      throw new Error('Evidence review needs a known item, explanation and timestamp.');
    return validateWorkshopEvidenceBundle({...current,updated:now,items:current.items.map(item=>
      item.id===id?{...item,reviewed:true,reviewNote}:item)});
  }
  export function discardWorkshopEvidence(bundle:WorkshopEvidenceBundle,id:string,
    now:number):WorkshopEvidenceBundle {
    const current=validateWorkshopEvidenceBundle(bundle);
    if(!evInt(now,current.updated,Number.MAX_SAFE_INTEGER)||!current.items.some(item=>item.id===id))
      throw new Error('Evidence item does not exist or timestamp is invalid.');
    return validateWorkshopEvidenceBundle({...current,updated:now,
      items:current.items.filter(item=>item.id!==id)});
  }
  export function encodeWorkshopEvidenceBundle(raw:WorkshopEvidenceBundle):string {
    const text=JSON.stringify(validateWorkshopEvidenceBundle(raw),null,2)+'\n';
    if(text.length>6*1024*1024)throw new Error('Evidence archive exceeds 6 MiB.');
    return text;
  }
  export function decodeWorkshopEvidenceBundle(text:string):WorkshopEvidenceBundle {
    if(typeof text!=='string'||text.length<4||text.length>6*1024*1024)
      throw new Error('Evidence JSON is empty or exceeds 6 MiB.');
    let raw:unknown;try{raw=JSON.parse(text);}catch{throw new Error('Evidence JSON cannot be parsed.');}
    return validateWorkshopEvidenceBundle(raw);
  }
  export function auditWorkshopEvidenceBundle(bundle:WorkshopEvidenceBundle,
    project:WorkshopProject):WorkshopEvidenceAudit {
    const data=validateWorkshopEvidenceBundle(bundle);
    const issues:WorkshopEvidenceIssue[]=[];
    const add=(severity:WorkshopEvidenceIssue['severity'],id:string,itemId:string,message:string)=>
      issues.push({severity,id,itemId,message});
    if(!validateWorkshop(project).ok)add('blocker','project-invalid','',
      'The project schema is invalid; inspect geometry before collecting evidence.');
    if(data.projectFingerprint!==workshopFingerprint(project))add('blocker','stale-project','',
      'Evidence bundle was created for a different project revision.');
    if(data.creator==='Unspecified author')add('review','credits','',
      'Creator attribution must be reviewed manually.');
    if(!data.assistanceDisclosure.trim())add('review','assistance','',
      'Review the actual project assistance disclosure before publishing.');
    const roomNames=new Set(project.rooms.map(entry=>entry.room.name));
    for(const item of data.items){
      if(!roomNames.has(item.room))add('blocker','stale-room',item.id,
        'Attached evidence refers to a room missing from this draft.');
      if(!item.reviewed)add('review','unreviewed',item.id,
        'Artifact has not received a documented human review.');
      if(item.type==='benchmark'){
        const bench=item.content as WorkshopBenchmarkReport;
        if(!bench.finished||bench.mismatchRuns>0)add('review','benchmark-incomplete',item.id,
          'Benchmark is incomplete or diverges from the observed route.');
      }
      if(item.type==='risk'){
        const risk=item.content as WorkshopRiskReport;
        if(!risk.verifiedAgainstObservation)add('review','risk-unverified',item.id,
          'Risk report was not independently consistent with the observation.');
      }
      if(item.type==='regressions'){
        const regress=item.content as WorkshopRegressionSuite;
        if(!regress.cases.length)add('review','no-cases',item.id,
          'Regression suite has no replay cases.');
      }
    }
    const count=(type:WorkshopEvidenceType)=>data.items.filter(item=>item.type===type).length;
    const blockers=issues.filter(i=>i.severity==='blocker').length;
    const warnings=issues.filter(i=>i.severity==='review').length;
    const manualActions=['Open each attached local artifact and review its provenance and privacy.',
      'Replay candidate puzzle solutions against the actual shipping game engine.',
      'Perform keyboard, touch, gamepad, zoom, reduced-motion and cross-browser playtests.',
      'Verify credits and assistance disclosure in the final jam submission.',
      'A passing evidence audit is not publishing approval or guaranteed puzzle solvability.'];
    return {project:data.projectName,items:data.items.length,
      reviewed:data.items.filter(i=>i.reviewed).length,
      regressions:count('regressions'),benchmarkRuns:count('benchmark'),
      hazardReviews:count('risk'),authoredStories:count('story'),
      observedRuns:count('observation'),blockers,warnings,issues,
      publishReady:false,manualActions,
      overview:`${data.items.length} attached artifacts · ${blockers} blockers · ${warnings} review actions; `+
        'human release approval remains mandatory.'};
  }
  export function workshopEvidenceAuditText(report:WorkshopEvidenceAudit):string {
    return [report.overview,
      `${report.reviewed}/${report.items} artifacts individually reviewed.`,
      ...report.issues.slice(0,30).map(i=>`[${i.severity}] ${i.itemId||'project'}: ${i.message}`),
      'Manual checks:',...report.manualActions.map(x=>`- ${x}`)].join('\n');
  }
}
