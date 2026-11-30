namespace SV {
  /** Evidence-backed, nonpublishing quality gate for custom puzzle packs.
   * Automated geometry checks NEVER stand in for a verified playable route. */
  export const WORKSHOP_RELEASE_FORMAT='shiftverse-workshop-release-evidence';
  export type WorkshopReleaseCheckId='keyboard'|'touch'|'gamepad'|'contrast'|'reduced-motion'|
    'audio-muted'|'screen-reader-menu'|'zoom-200'|'reopen-saved'|'export-import'|
    'firefox'|'webkit'|'chromium'|'low-power'|'privacy'|'credits';
  export type WorkshopReleaseCheckStatus='pass'|'fail'|'not-run';
  export type WorkshopReleaseCheck={id:WorkshopReleaseCheckId;status:WorkshopReleaseCheckStatus;
    checkedAt:number;note:string};
  export type WorkshopReleaseAsset={name:string;author:string;license:string;source:string;
    generated:boolean;assistance:string};
  export type WorkshopReleaseInfo={creator:string;license:string;source:string;
    assistanceUsed:boolean;assistanceDisclosure:string;humanReview:string;
    assets:WorkshopReleaseAsset[]};
  export type WorkshopReleaseEvidence={format:typeof WORKSHOP_RELEASE_FORMAT;schema:1;
    projectFingerprint:string;created:number;updated:number;
    info:WorkshopReleaseInfo;checks:WorkshopReleaseCheck[];
    witnesses:{roomId:string;route:WorkshopRouteWitness}[];
    notes:string};
  export type WorkshopReleaseFinding={severity:'blocker'|'review'|'info';id:string;
    roomId?:string;message:string;action:string};
  export type WorkshopReleaseRoom={roomId:string;name:string;
    staticValid:boolean;geometryFindings:number;accessibilityFindings:number;
    routeStatus:'verified-win'|'not-run'|'mismatch'|'failed';
    issues:WorkshopReleaseFinding[]};
  export type WorkshopReleaseReport={status:'blocked'|'needs-review'|'candidate';
    project:string;rooms:WorkshopReleaseRoom[];checked:number;passed:number;failed:number;
    untested:number;blockers:number;reviews:number;findings:WorkshopReleaseFinding[];
    nextActions:string[];summary:string};
  export const WORKSHOP_RELEASE_CHECKS:readonly WorkshopReleaseCheckId[]=[
    'keyboard','touch','gamepad','contrast','reduced-motion','audio-muted',
    'screen-reader-menu','zoom-200','reopen-saved','export-import',
    'firefox','webkit','chromium','low-power','privacy','credits'];
  const wrCopy=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
  const wrText=(v:unknown,n:number,required=false):v is string=>typeof v==='string'&&
    v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v)&&(!required||!!v.trim());
  const wrInt=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&
    Number.isSafeInteger(v)&&v>=lo&&v<=hi;
  const wrAllChecks=new Set<string>(WORKSHOP_RELEASE_CHECKS);
  const wrStatus=(v:unknown):v is WorkshopReleaseCheckStatus=>v==='pass'||v==='fail'||v==='not-run';
  const wrFingerprint=(project:WorkshopProject)=>workshopFingerprint(project);
  function wrValidateInfo(info:WorkshopReleaseInfo){
    if(!info||!wrText(info.creator,100,true)||!wrText(info.license,80,true)||
      !wrText(info.source,250)||typeof info.assistanceUsed!=='boolean'||
      !wrText(info.assistanceDisclosure,2000)||!wrText(info.humanReview,500)||
      !Array.isArray(info.assets)||info.assets.length>60)
      throw new Error('Release credits, assistance disclosure or assets are invalid.');
    for(const asset of info.assets){
      if(!asset||!wrText(asset.name,100,true)||!wrText(asset.author,100,true)||
        !wrText(asset.license,80,true)||!wrText(asset.source,300)||
        typeof asset.generated!=='boolean'||!wrText(asset.assistance,400))
        throw new Error('Release asset attribution is invalid.');
    }
  }
  export function newWorkshopReleaseEvidence(project:WorkshopProject,now=0):WorkshopReleaseEvidence{
    if(!validateWorkshop(project).ok)throw new Error('Cannot create release evidence for an invalid workshop.');
    if(!wrInt(now,0,Number.MAX_SAFE_INTEGER))throw new Error('Release timestamp is invalid.');
    return {format:WORKSHOP_RELEASE_FORMAT,schema:1,projectFingerprint:wrFingerprint(project),
      created:now,updated:now,info:{creator:'Unspecified author',license:'MIT',source:'',
        assistanceUsed:false,assistanceDisclosure:'',humanReview:'',assets:[]},
      checks:WORKSHOP_RELEASE_CHECKS.map(id=>({id,status:'not-run',checkedAt:0,note:''})),
      witnesses:[],notes:''};
  }
  export function validateWorkshopReleaseEvidence(raw:unknown):WorkshopReleaseEvidence{
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Release evidence must be a JSON object.');
    const d=raw as WorkshopReleaseEvidence;
    if(d.format!==WORKSHOP_RELEASE_FORMAT||d.schema!==1||
      typeof d.projectFingerprint!=='string'||!/^[-a-z0-9]{6,100}$/i.test(d.projectFingerprint)||
      !wrInt(d.created,0,Number.MAX_SAFE_INTEGER)||
      !wrInt(d.updated,d.created,Number.MAX_SAFE_INTEGER)||!wrText(d.notes,4000))
      throw new Error('Release evidence metadata is invalid.');
    wrValidateInfo(d.info);
    if(!Array.isArray(d.checks)||d.checks.length!==WORKSHOP_RELEASE_CHECKS.length)
      throw new Error('Release evidence needs one entry per required check.');
    const seen=new Set<string>();
    for(const c of d.checks){
      if(!c||!wrAllChecks.has(c.id)||seen.has(c.id)||!wrStatus(c.status)||
        !wrInt(c.checkedAt,0,d.updated)||!wrText(c.note,500)||
        (c.status==='not-run'&&c.checkedAt!==0)||
        (c.status!=='not-run'&&(!c.note.trim()||c.checkedAt<d.created)))
        throw new Error('Release check entry is invalid or duplicated.');
      seen.add(c.id);
    }
    if(!Array.isArray(d.witnesses)||d.witnesses.length>WORKSHOP_MAX_ROOMS)
      throw new Error('Release route evidence exceeds room limit.');
    const rooms=new Set<string>();
    for(const witness of d.witnesses){
      if(!witness||!wrText(witness.roomId,48,true)||rooms.has(witness.roomId)||
        !witness.route||!wrText(witness.route.room,128,true)||
        !Array.isArray(witness.route.macros)||witness.route.macros.length>50||
        !wrInt(witness.route.frames,0,7200)||
        witness.route.status!=='won'||typeof witness.route.checksum!=='string')
        throw new Error('Release witness needs a bounded, witnessed room win.');
      rooms.add(witness.roomId);
    }
    return wrCopy(d);
  }
  export function recordWorkshopReleaseCheck(evidence:WorkshopReleaseEvidence,
    id:WorkshopReleaseCheckId,status:WorkshopReleaseCheckStatus,note:string,now:number):WorkshopReleaseEvidence{
    const next=validateWorkshopReleaseEvidence(evidence);
    if(!wrAllChecks.has(id)||!wrStatus(status)||!wrInt(now,next.updated,Number.MAX_SAFE_INTEGER)||
      !wrText(note,500)||status!=='not-run'&&!note.trim())
      throw new Error('Invalid release check update.');
    const entry=next.checks.find(c=>c.id===id)!;
    entry.status=status;entry.note=note;entry.checkedAt=status==='not-run'?0:now;
    next.updated=now;return validateWorkshopReleaseEvidence(next);
  }
  export function setWorkshopReleaseInfo(evidence:WorkshopReleaseEvidence,
    info:WorkshopReleaseInfo,now:number):WorkshopReleaseEvidence{
    const next=validateWorkshopReleaseEvidence(evidence);
    if(!wrInt(now,next.updated,Number.MAX_SAFE_INTEGER))throw new Error('Release update timestamp is invalid.');
    wrValidateInfo(info);next.info=wrCopy(info);next.updated=now;
    return validateWorkshopReleaseEvidence(next);
  }
  export function setWorkshopReleaseWitness(evidence:WorkshopReleaseEvidence,roomId:string,
    route:WorkshopRouteWitness,now:number):WorkshopReleaseEvidence{
    const next=validateWorkshopReleaseEvidence(evidence);
    if(!wrText(roomId,48,true)||!wrInt(now,next.updated,Number.MAX_SAFE_INTEGER)||
      !route||route.status!=='won'||!Array.isArray(route.macros))
      throw new Error('Release evidence accepts only a witnessed win.');
    validateWorkshopRouteMacros(route.macros,50);
    next.witnesses=next.witnesses.filter(w=>w.roomId!==roomId);
    next.witnesses.push({roomId,route:wrCopy(route)});
    next.updated=now;return validateWorkshopReleaseEvidence(next);
  }
  export function encodeWorkshopReleaseEvidence(evidence:WorkshopReleaseEvidence):string{
    const data=validateWorkshopReleaseEvidence(evidence);
    const content=JSON.stringify(data,null,2)+'\n';
    if(content.length>2*1024*1024)throw new Error('Release evidence file exceeds 2 MiB.');
    return content;
  }
  export function decodeWorkshopReleaseEvidence(raw:string):WorkshopReleaseEvidence{
    if(typeof raw!=='string'||raw.length<4||raw.length>2*1024*1024)
      throw new Error('Release evidence is empty or too large.');
    let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('Release evidence JSON is invalid.');}
    return validateWorkshopReleaseEvidence(value);
  }
  export function auditWorkshopRelease(project:WorkshopProject,evidence:WorkshopReleaseEvidence,
    options:{createGame?:(n:number)=>WorkshopSimulationState;campaignSize?:number}={}):WorkshopReleaseReport{
    const valid=validateWorkshop(project),doc=validateWorkshopReleaseEvidence(evidence);
    const findings:WorkshopReleaseFinding[]=[];
    const add=(severity:WorkshopReleaseFinding['severity'],id:string,message:string,
      action:string,roomId?:string)=>findings.push({severity,id,message,action,...(roomId?{roomId}:{})});
    if(!valid.ok)add('blocker','invalid-project','Project schema or geometry is invalid.',
      'Resolve every structural validation error before playtesting.');
    if(doc.projectFingerprint!==wrFingerprint(project))add('blocker','stale-evidence',
      'Release evidence was recorded for a different project revision.',
      'Regenerate evidence against the current draft. Preserve earlier evidence separately.');
    if(doc.info.creator==='Unspecified author')add('blocker','missing-author',
      'Creator attribution has not been reviewed.','Enter the actual credited creator.');
    if(doc.info.assistanceUsed&&!doc.info.assistanceDisclosure.trim())
      add('blocker','missing-assistance-disclosure','Tool assistance is marked but not disclosed.',
        'Describe actual assistance accurately before publishing.');
    if(!doc.info.humanReview.trim())add('review','missing-human-review',
      'No human release decision has been recorded.','Record an actual manual review after device testing.');
    if(!doc.info.source.trim())add('review','missing-source',
      'No source repository link is recorded.','Include the exact public source URL if distributing openly.');
    for(const asset of doc.info.assets){
      if(asset.generated&&!asset.assistance.trim())add('review','asset-provenance',
        `Generated asset '${asset.name}' lacks an assistance description.`,
        'Record its real creation method and applicable license.');
    }
    const checked=doc.checks.filter(x=>x.status!=='not-run').length;
    const passed=doc.checks.filter(x=>x.status==='pass').length;
    const failed=doc.checks.filter(x=>x.status==='fail').length;
    const untested=doc.checks.length-checked;
    for(const check of doc.checks){
      if(check.status==='fail')add('blocker',`failed-${check.id}`,
        `Required manual check failed: ${check.id}. ${check.note}`,
        'Fix the issue and repeat the test on the affected device or browser.');
      else if(check.status==='not-run')add('review',`untested-${check.id}`,
        `Manual check not completed: ${check.id}.`,
        'Run this check and record the actual result.');
    }
    const rooms:WorkshopReleaseRoom[]=[];
    for(const part of project.rooms){
      const own:WorkshopReleaseFinding[]=[];
      const local=(level:WorkshopReleaseFinding['severity'],id:string,message:string,action:string)=>{
        add(level,id,message,action,part.id);own.push(findings[findings.length-1]);};
      const geometry=analyzeWorkshopRoom(part.room,{includeRisk:false});
      const access=workshopAccessibilityReview(part.room);
      if(!geometry.ok)local('blocker','geometry',`${part.title} has structural geometry errors.`,
        'Inspect room topology and fix errors before review.');
      for(const item of geometry.findings.filter(x=>x.risk==='critical').slice(0,5))
        local('review',item.code,item.message,item.improvement);
      for(const item of access.findings.filter(x=>x.level==='important').slice(0,5))
        local('review',item.id,item.message,item.suggestion);
      const witness=doc.witnesses.find(x=>x.roomId===part.id);
      let routeStatus:WorkshopReleaseRoom['routeStatus']='not-run';
      if(!witness)local('blocker','missing-win',`${part.title}: no witnessed completion route supplied.`,
        'Complete the authored room, preserve its input plan and verify it independently.');
      else if(witness.route.room!==part.room.name){
        routeStatus='mismatch';local('blocker','mismatched-win',
          `${part.title}: witnessed route names a different room.`,
          'Discard stale evidence and reproduce the route on this exact room.');
      }else if(!options.createGame){
        routeStatus='not-run';local('review','unverified-win',
          `${part.title}: a claimed win is present but no engine factory was provided.`,
          'Verify the route with the current physics engine before treating it as evidence.');
      }else{
        try{const reproduced=verifyWorkshopRoute(part.room,witness.route,{
          createGame:options.createGame,campaignSize:options.campaignSize??10,maxFrames:7200});
          if(reproduced.won)routeStatus='verified-win';
          else {routeStatus='failed';local('blocker','nonreproducing-win',
            `${part.title}: route did not reproduce a win under current physics.`,
            'Re-record with the shipping engine and repeat verification.');}
        }catch(error){routeStatus='failed';local('blocker','invalid-route',
          `${part.title}: route verification rejected the witness.`,
          `Inspect the input sequence and engine error: ${String(error).slice(0,160)}`);}
      }
      rooms.push({roomId:part.id,name:part.title,staticValid:geometry.ok,
        geometryFindings:geometry.findings.length,accessibilityFindings:access.findings.length,
        routeStatus,issues:own});
    }
    const blockers=findings.filter(x=>x.severity==='blocker').length;
    const reviews=findings.filter(x=>x.severity==='review').length;
    const status:WorkshopReleaseReport['status']=blockers?'blocked':reviews?'needs-review':'candidate';
    const nextActions: string[]=[...new Set(findings.map(x=>x.action))].slice(0,25);
    if(status==='candidate')nextActions.push('Candidate only: final publishing decision and jam disclosure remain human actions.');
    return {status,project:project.name,rooms,checked,passed,failed,untested,
      blockers,reviews,findings,nextActions,
      summary:`${project.rooms.length} rooms · ${passed}/${doc.checks.length} manual checks passed · `+
        `${rooms.filter(r=>r.routeStatus==='verified-win').length} verified room wins · ${blockers} blockers · ${reviews} review cues. `+
        'No publication was performed.'};
  }
  export function workshopReleaseReportText(report:WorkshopReleaseReport):string{
    return [`Release review: ${report.project} · ${report.status.toUpperCase()}`,report.summary,
      ...report.rooms.map(r=>`${r.name}: ${r.routeStatus}; ${r.issues.length} review findings.`),
      ...report.findings.slice(0,35).map(x=>`[${x.severity}] ${x.id}: ${x.message}`),
      'Next actions:',...report.nextActions.map(x=>`- ${x}`),
      'Automated checks do not replace human gameplay, licensing review, or publication approval.'].join('\n');
  }
}
