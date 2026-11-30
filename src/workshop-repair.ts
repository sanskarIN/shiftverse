namespace SV {
  export type WorkshopFixRisk='low'|'medium'|'high';
  export type WorkshopFixStatus='candidate'|'rejected'|'applied';
  export type WorkshopFixSuggestion={id:string;roomId:string;title:string;reason:string;
    impact:string;confidence:'conservative'|'heuristic';risk:WorkshopFixRisk;
    actions:WorkshopEditAction[];source:string;status:WorkshopFixStatus};
  export type WorkshopFixPreview={suggestion:WorkshopFixSuggestion;
    before:WorkshopValidation;after:WorkshopValidation;beforeGeometry:CampaignAudit;
    afterGeometry:CampaignAudit;beforeFindings:number;afterFindings:number;
    changed:boolean;safe:boolean;warnings:string[];proposed:WorkshopProject|null};
  export type WorkshopFixReview={project:string;total:number;lowRisk:number;
    mediumRisk:number;highRisk:number;items:WorkshopFixSuggestion[];summary:string};
  const wrCopy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const wrOverlap=(a:Rect,b:Rect)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const wrBound=(value:number,lo:number,hi:number)=>Math.max(lo,Math.min(value,hi));
  const wrValid=(n:number)=>Number.isFinite(n);
  const wrInside=(r:Rect)=>r.x>=0&&r.y>=0&&r.x+r.w<=W&&r.y+r.h<=H;
  const wrSpawn=(room:Room):Rect=>({...room.spawn,w:26,h:34});
  const wrExit=(room:Room):Rect=>({...room.exit});
  const wrPerimeter=(r:Rect)=>2*(r.w+r.h);
  const wrCollisionFree=(r:Rect,room:Room,exclude?:{layer:WorkshopLayer;index:number})=>{
    const obstacles=room.solids.map((obj,i)=>({obj,layer:'solids' as WorkshopLayer,index:i}))
      .concat(room.hazards.map((obj,i)=>({obj,layer:'hazards' as WorkshopLayer,index:i})));
    return obstacles.every(item=>exclude&&exclude.layer===item.layer&&exclude.index===item.index||
      !wrOverlap(r,item.obj));
  };
  function wrCandidatePositions(rect:Rect,obstacle:Rect,grid:number):{x:number;y:number}[]{
    const offsets=[
      {x:obstacle.x+obstacle.w+grid,y:rect.y},
      {x:obstacle.x-rect.w-grid,y:rect.y},
      {x:rect.x,y:obstacle.y+obstacle.h+grid},
      {x:rect.x,y:obstacle.y-rect.h-grid},
      {x:obstacle.x+obstacle.w+grid,y:obstacle.y+obstacle.h+grid},
      {x:obstacle.x-rect.w-grid,y:obstacle.y-rect.h-grid}
    ];
    return offsets.filter(p=>wrInside({...rect,...p}));
  }
  export function workshopFindSafePosition(room:Room,rect:Rect,obstacle:Rect,options:{grid?:number;
    exclude?:{layer:WorkshopLayer;index:number}}={}):{x:number;y:number}|null {
    const grid=options.grid??8;
    if(!Number.isSafeInteger(grid)||grid<1||grid>64)throw new Error('Repair snap spacing must be 1–64.');
    if(!wrInside(rect)||!wrInside(obstacle))return null;
    const candidates=wrCandidatePositions(rect,obstacle,grid);
    const sorted=candidates.filter(p=>wrCollisionFree({...rect,...p},room,options.exclude))
      .sort((a,b)=>Math.hypot(a.x-rect.x,a.y-rect.y)-Math.hypot(b.x-rect.x,b.y-rect.y));
    return sorted[0]??null;
  }
  const wrSuggestion=(roomId:string,key:string,title:string,reason:string,impact:string,
    confidence:'conservative'|'heuristic',risk:WorkshopFixRisk,actions:WorkshopEditAction[],source:string):WorkshopFixSuggestion=>({
    id:`${roomId}/${key}`,roomId,title,reason,impact,confidence,risk,actions,status:'candidate',source
  });
  function wrRectMask(mask:number|undefined,phase:Reality):boolean {
    return ((mask??7)&(1<<phase))!==0;
  }
  /**
   * Returns suggestions only. It does not move hazards or change puzzles;
   * applying any fix requires an explicit user action and a validated preview.
   */
  export function suggestWorkshopRepairs(project:WorkshopProject,options:{grid?:number;
    max?:number}={}):WorkshopFixReview {
    if(!validateWorkshop(project).ok)throw new Error('Cannot repair a structurally invalid workshop project.');
    const grid=options.grid??8;
    const maximum=options.max??80;
    if(!Number.isSafeInteger(grid)||grid<1||grid>64||!Number.isSafeInteger(maximum)||maximum<1||maximum>200){
      throw new Error('Repair suggestion settings are invalid.');
    }
    const suggestions:WorkshopFixSuggestion[]=[];
    const add=(suggestion:WorkshopFixSuggestion)=>{
      if(suggestions.length<maximum)suggestions.push(suggestion);
    };
    for(const revision of project.rooms){
      const room=revision.room;
      const spawn=wrSpawn(room),exit=wrExit(room);
      // Reposition harmful spawn overlaps instead of hiding the hazard.
      room.hazards.forEach((hazard,index)=>{
        if(!wrRectMask(hazard.mask,0)||!wrOverlap(spawn,hazard))return;
        const safe=workshopFindSafePosition(room,spawn,hazard,{grid});
        if(safe)add(wrSuggestion(revision.id,`spawn-hazard-${index}`,'Move spawn away from hazard',
          'Prime spawn currently intersects a static hazard.',
          'Changes the beginning position; re-test early movement and collectibles.',
          'conservative','low',
          [{kind:'set-spawn',roomId:revision.id,position:safe}],`hazards[${index}]`));
      });
      room.solids.forEach((solid,index)=>{
        if(!wrRectMask(solid.mask,0)||!wrOverlap(spawn,solid))return;
        const safe=workshopFindSafePosition(room,spawn,solid,{grid});
        if(safe)add(wrSuggestion(revision.id,`spawn-wall-${index}`,'Move spawn out of wall',
          'The Prime spawn intersects an active solid.',
          'Avoids initial overlap but may change intended route.',
          'conservative','low',
          [{kind:'set-spawn',roomId:revision.id,position:safe}],`solids[${index}]`));
      });
      room.hazards.forEach((hazard,index)=>{
        if(!wrRectMask(hazard.mask,0)||!wrOverlap(exit,hazard))return;
        const safe=workshopFindSafePosition(room,exit,hazard,{grid});
        if(safe)add(wrSuggestion(revision.id,`exit-hazard-${index}`,'Move exit to safety',
          'Prime exit intersects a static hazard.',
          'Repositions the destination without changing the hazard geometry.',
          'heuristic','medium',
          [{kind:'set-exit',roomId:revision.id,rectangle:{...exit,...safe}}],`hazards[${index}]`));
      });
      for(const [index,relay] of (room.relays??[]).entries()){
        const connected=(room.gates??[]).some(g=>g.relay===relay.id);
        if(connected)continue;
        // A mandatory unlinked relay may be intentional. Suggest a gate only
        // when the level has none, and always mark the structural impact high.
        if(room.gates?.length===0){
          add(wrSuggestion(revision.id,`unlinked-relay-${index}`,
            'Introduce a security gate for this relay',
            `Relay '${relay.id}' is mandatory but does not open any door.`,
            'Adds a new obstruction; gate placement must be manually tested.',
            'heuristic','high',[{kind:'object-add',roomId:revision.id,layer:'gates',
              object:{x:wrBound(relay.x+160,50,880),y:40,w:28,h:460,relay:relay.id}}],`relays[${index}]`));
        }
      }
      for(const [index,plate] of (room.plates??[]).entries()){
        const connected=(room.gates??[]).some(g=>g.relay===plate.id);
        if(connected)continue;
        if((room.gates?.length??0)<3){
          add(wrSuggestion(revision.id,`unlinked-plate-${index}`,
            'Add a gate controlled by the pressure plate',
            `Plate '${plate.id}' has no connected security gate.`,
            'Changes the puzzle topology and must be playtested for accessibility.',
            'heuristic','high',[{kind:'object-add',roomId:revision.id,layer:'gates',
              object:{x:wrBound(plate.x+220,50,870),y:40,w:28,h:460,relay:plate.id}}],`plates[${index}]`));
        }
      }
      const visited=new Map<string,number>();
      room.shards.forEach((shard,index)=>{
        const key=`${shard.reality}/${Math.round(shard.x/12)}/${Math.round(shard.y/12)}`;
        if(visited.has(key)){
          add(wrSuggestion(revision.id,`duplicate-fragment-${index}`,'Separate overlapping fragments',
            'Two fragments occupy nearly the same point in one reality.',
            'Spreads the objective route; judge pacing after moving the fragment.',
            'heuristic','medium',[{kind:'object-move',ref:{roomId:revision.id,layer:'shards',index},
              dx:32,dy:0,grid}],`shards[${index}]`));
        }else visited.set(key,index);
      });
      // Scanner trajectories near the player spawn may feel unfair. Offer a
      // reversible phase adjustment (not automatic removal of the scanner).
      for(const [index,machine] of room.machines.entries()){
        if(machine.kind!=='laser')continue;
        const sweep={...machine,w:machine.w+(machine.axis==='x'?machine.distance:0),
          h:machine.h+(machine.axis==='y'?machine.distance:0)};
        if(!wrOverlap(spawn,sweep))continue;
        const proposed:Machine={...machine,phase:(machine.phase+.5)%1};
        add(wrSuggestion(revision.id,`spawn-laser-${index}`,'Offset scanner phase',
          'A laser sweep crosses the player spawn region.',
          'Changing scanner phase may provide a safer initial window but not remove the sweep.',
          'heuristic','high',[{kind:'object-replace',ref:{roomId:revision.id,layer:'machines',index},
            object:proposed}],`machines[${index}]`));
      }
    }
    const summary=`${project.rooms.length} rooms reviewed; ${suggestions.length} optional proposals. `+
      'Every proposal must be previewed and accepted manually. Geometry safety is not proof of solvability.';
    return {project:project.name,total:suggestions.length,
      lowRisk:suggestions.filter(s=>s.risk==='low').length,
      mediumRisk:suggestions.filter(s=>s.risk==='medium').length,
      highRisk:suggestions.filter(s=>s.risk==='high').length,
      items:suggestions.map(wrCopy),summary};
  }
  export function previewWorkshopRepair(project:WorkshopProject,suggestion:WorkshopFixSuggestion,
    options:{strict?:boolean}={}):WorkshopFixPreview {
    const source=validateWorkshop(project);
    if(!source.ok)throw new Error('Cannot preview a repair on an invalid project.');
    const current=project.rooms.find(r=>r.id===suggestion.roomId);
    if(!current||suggestion.status!=='candidate'||!suggestion.actions.length||suggestion.actions.length>10){
      throw new Error('Repair proposal is missing, already decided, or exceeds its action limit.');
    }
    const before=auditCampaign([current.room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
    const beforeFindings=analyzeWorkshopRoom(current.room,{includeRisk:false}).findings.length;
    const warnings:string[]=[];
    let proposed:WorkshopProject|null=null;
    let changed=false;
    try{
      const edit=applyWorkshopEdit(project,{kind:'bulk',actions:suggestion.actions},
        Math.max(project.updated,current.updated)+1,options);
      changed=edit.changed;proposed=edit.project;
    }catch(error){warnings.push(error instanceof Error?error.message:'Invalid suggested edit.');}
    const updated=proposed?.rooms.find(r=>r.id===suggestion.roomId);
    const after=proposed?validateWorkshop(proposed):source;
    const afterGeometry=updated?auditCampaign([updated.room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS}):before;
    const afterFindings=updated?analyzeWorkshopRoom(updated.room,{includeRisk:false}).findings.length:beforeFindings;
    if(afterGeometry.errors>before.errors)warnings.push('Proposal increases static geometry errors.');
    if(afterFindings>beforeFindings)warnings.push('Proposal increases diagnostic review findings.');
    if(suggestion.risk==='high')warnings.push('High-impact geometry change requires a manual gameplay route test.');
    const safe=!!proposed&&changed&&after.ok&&afterGeometry.errors<=before.errors;
    return {suggestion:wrCopy(suggestion),before:source,after,beforeGeometry:before,
      afterGeometry,beforeFindings,afterFindings,changed,safe,warnings,proposed};
  }
  export class WorkshopFixReviewSession {
    private projectValue:WorkshopProject;
    private proposals:WorkshopFixSuggestion[];
    private decisions=new Map<string,WorkshopFixStatus>();
    constructor(project:WorkshopProject,options:{grid?:number;max?:number}={}){
      this.projectValue=cloneWorkshopProject(project);
      this.proposals=suggestWorkshopRepairs(project,options).items;
    }
    get project():WorkshopProject{return cloneWorkshopProject(this.projectValue);}
    get candidates():WorkshopFixSuggestion[]{return this.proposals.map(proposal=>({
      ...wrCopy(proposal),status:this.decisions.get(proposal.id)??proposal.status
    }));}
    preview(id:string):WorkshopFixPreview {
      const proposal=this.proposals.find(p=>p.id===id);
      if(!proposal||this.decisions.has(id))throw new Error('Repair is unknown or already reviewed.');
      return previewWorkshopRepair(this.projectValue,proposal);
    }
    reject(id:string):void {
      if(!this.proposals.some(p=>p.id===id)||this.decisions.has(id)){
        throw new Error('Repair cannot be rejected twice or is unknown.');
      }
      this.decisions.set(id,'rejected');
    }
    apply(id:string,approve:boolean):WorkshopProject {
      if(approve!==true)throw new Error('Repair requires explicit approval.');
      const preview=this.preview(id);
      if(!preview.safe||!preview.proposed)throw new Error('Proposed edit did not pass validation.');
      this.projectValue=preview.proposed;
      this.decisions.set(id,'applied');
      return cloneWorkshopProject(this.projectValue);
    }
    report():string {
      const applied=[...this.decisions.values()].filter(v=>v==='applied').length;
      const rejected=[...this.decisions.values()].filter(v=>v==='rejected').length;
      return `Workshop fix review: ${applied} applied, ${rejected} rejected, `+
        `${this.proposals.length-applied-rejected} undecided. No edits are automatically applied.`;
    }
  }
}
