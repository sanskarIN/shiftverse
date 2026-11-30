namespace SV {
  export type WorkshopChangeKind='added'|'removed'|'modified'|'reordered';
  export type WorkshopChange={kind:WorkshopChangeKind;path:string;before:string|null;after:string|null;
    explanation:string;roomId?:string;layer?:WorkshopLayer};
  export type WorkshopDiff={format:'shiftverse-workshop-diff';schema:1;
    baseFingerprint:string;targetFingerprint:string;changes:WorkshopChange[];
    addedRooms:number;removedRooms:number;changedRooms:number;modifiedObjects:number};
  export type WorkshopPatch={format:'shiftverse-workshop-patch';schema:1;
    baseFingerprint:string;targetFingerprint:string;project:WorkshopProject;
    description:string;changes:number};
  export type WorkshopMergeSide='left'|'right';
  export type WorkshopMergeConflict={path:string;message:string;base:unknown;left:unknown;right:unknown;
    resolution?:WorkshopMergeSide};
  export type WorkshopMergeResult={ok:boolean;project:WorkshopProject|null;
    conflicts:WorkshopMergeConflict[];resolved:number;unresolved:number;
    diagnostics:WorkshopDiagnostic[];description:string};
  export type WorkshopMergeOptions={resolutions?:Record<string,WorkshopMergeSide>;
    strict?:boolean};
  const workshopDJson=(x:unknown):string=>JSON.stringify(x);
  const workshopDEqual=(a:unknown,b:unknown):boolean=>workshopDJson(a)===workshopDJson(b);
  const workshopDCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const workshopDRooms=(p:WorkshopProject)=>new Map(p.rooms.map(r=>[r.id,r]));
  const workshopDEachLayer=['solids','hazards','shards','machines','relays','gates','plates'] as const;
  /** This is a mismatch marker, not a cryptographic signature or identity proof. */
  export function workshopFingerprint(project:WorkshopProject):string {
    const raw=encodeWorkshop(project);
    // Two independent 32-bit hashes and a UTF-8 byte length limit accidental
    // collisions when a draft is moved between origins; do not use for trust.
    let first=0x811c9dc5,second=0x27d4eb2f,count=0;
    for(const char of raw){const point=char.codePointAt(0)!;count+=point<128?1:point<2048?2:point<65536?3:4;
      first=Math.imul(first^point,0x01000193)>>>0;
      second=(Math.imul(second+point,0x85ebca6b)^second>>>13)>>>0;
    }
    return `${first.toString(16).padStart(8,'0')}-${second.toString(16).padStart(8,'0')}-${count}`;
  }
  function workshopDObjects(before:readonly WorkshopObject[],after:readonly WorkshopObject[],path:string,
    changes:WorkshopChange[],roomId:string,layer:WorkshopLayer):number {
    let modified=0;
    const length=Math.max(before.length,after.length);
    for(let i=0;i<length;i++){
      const a=before[i],b=after[i];
      if(workshopDEqual(a,b))continue;
      const kind=a===undefined?'added':b===undefined?'removed':'modified';
      const detail=kind==='added'?'Added':kind==='removed'?'Removed':'Changed';
      changes.push({kind,path:`${path}[${i}]`,before:a===undefined?null:workshopDJson(a),
        after:b===undefined?null:workshopDJson(b),
        explanation:`${detail} ${layer.slice(0,-1)} at index ${i+1}.`,roomId,layer});
      modified++;
    }
    return modified;
  }
  export function diffWorkshops(base:WorkshopProject,target:WorkshopProject):WorkshopDiff {
    if(!validateWorkshop(base).ok||!validateWorkshop(target).ok)throw new Error('Cannot compare invalid workshop documents.');
    const changes:WorkshopChange[]=[];
    const push=(kind:WorkshopChangeKind,path:string,before:unknown,after:unknown,explanation:string,roomId?:string)=>{
      changes.push({kind,path,before:before===undefined?null:workshopDJson(before),
        after:after===undefined?null:workshopDJson(after),explanation,...(roomId?{roomId}:{})});
    };
    for(const field of ['name','description'] as const){
      if(base[field]!==target[field])push('modified',field,base[field],target[field],`Changed project ${field}.`);
    }
    const baseIds=base.rooms.map(r=>r.id),targetIds=target.rooms.map(r=>r.id);
    const left=workshopDRooms(base),right=workshopDRooms(target);
    let added=0,removed=0,changed=0,objects=0;
    for(const id of baseIds){
      if(!right.has(id)){
        removed++;
        push('removed',`rooms.${id}`,left.get(id),undefined,`Removed room ${left.get(id)!.title}.`,id);
      }
    }
    for(const id of targetIds){
      if(!left.has(id)){
        added++;
        push('added',`rooms.${id}`,undefined,right.get(id),`Added room ${right.get(id)!.title}.`,id);
      }
    }
    const baseShared=baseIds.filter(id=>right.has(id));
    const targetShared=targetIds.filter(id=>left.has(id));
    if(!workshopDEqual(baseShared,targetShared)){
      push('reordered','rooms.order',baseShared,targetShared,'Reordered existing rooms.');
    }
    for(const id of baseShared){
      const from=left.get(id)!,to=right.get(id)!;
      const path=`rooms.${id}`;
      let roomChanged=false;
      if(from.title!==to.title){
        push('modified',`${path}.title`,from.title,to.title,`Renamed room ${id}.`,id);roomChanged=true;
      }
      for(const field of ['name','hint'] as const){
        if(from.room[field]!==to.room[field]){
          push('modified',`${path}.room.${field}`,from.room[field],to.room[field],
            `Updated the room ${field}.`,id);roomChanged=true;
        }
      }
      for(const field of ['spawn','exit'] as const){
        if(!workshopDEqual(from.room[field],to.room[field])){
          push('modified',`${path}.room.${field}`,from.room[field],to.room[field],
            `Moved the room ${field}.`,id);roomChanged=true;
        }
      }
      for(const layer of workshopDEachLayer){
        const before=(from.room[layer]??[]) as WorkshopObject[];
        const after=(to.room[layer]??[]) as WorkshopObject[];
        const count=workshopDObjects(before,after,`${path}.room.${layer}`,changes,id,layer);
        objects+=count;if(count)roomChanged=true;
      }
      if(roomChanged)changed++;
    }
    if(changes.length>4000)throw new Error('Workshop difference has too many entries.');
    return {format:'shiftverse-workshop-diff',schema:1,
      baseFingerprint:workshopFingerprint(base),targetFingerprint:workshopFingerprint(target),
      changes,addedRooms:added,removedRooms:removed,changedRooms:changed,modifiedObjects:objects};
  }
  export function makeWorkshopPatch(base:WorkshopProject,target:WorkshopProject,description='Workshop update'):WorkshopPatch {
    const diff=diffWorkshops(base,target);
    const summary=sanitizeWorkshopTitle(description,200)||'Workshop update';
    return {format:'shiftverse-workshop-patch',schema:1,
      baseFingerprint:diff.baseFingerprint,targetFingerprint:diff.targetFingerprint,
      project:cloneWorkshopProject(target),description:summary,changes:diff.changes.length};
  }
  export function applyWorkshopPatch(project:WorkshopProject,patch:WorkshopPatch):WorkshopProject {
    if(!patch||patch.format!=='shiftverse-workshop-patch'||patch.schema!==1||
      typeof patch.baseFingerprint!=='string'||typeof patch.targetFingerprint!=='string'||
      !Number.isSafeInteger(patch.changes)||patch.changes<0||patch.changes>4000){
      throw new Error('Unsupported or malformed workshop patch.');
    }
    if(workshopFingerprint(project)!==patch.baseFingerprint){
      throw new Error('Workshop patch base mismatch; review changes before applying.');
    }
    if(!validateWorkshop(patch.project).ok||workshopFingerprint(patch.project)!==patch.targetFingerprint){
      throw new Error('Workshop patch target does not match its declared fingerprint.');
    }
    const diff=diffWorkshops(project,patch.project);
    if(diff.changes.length!==patch.changes)throw new Error('Workshop patch change count mismatch.');
    return cloneWorkshopProject(patch.project);
  }
  /**
   * Three-way merge accepts only provably non-overlapping field changes.
   * Conflicts require a named choice, and an invalid post-merge document is
   * rejected. No file is written and no remote activity is generated.
   */
  export function mergeWorkshops(base:WorkshopProject,left:WorkshopProject,right:WorkshopProject,
    options:WorkshopMergeOptions={}):WorkshopMergeResult {
    for(const p of [base,left,right])if(!validateWorkshop(p).ok){
      throw new Error('Three-way merge requires valid workshop documents.');
    }
    const conflicts:WorkshopMergeConflict[]=[];
    let resolved=0,unresolved=0;
    const resolutions=options.resolutions??{};
    const choose=<T>(path:string,origin:T,a:T,b:T):T=>{
      if(workshopDEqual(a,b))return workshopDCopy(a);
      if(workshopDEqual(a,origin))return workshopDCopy(b);
      if(workshopDEqual(b,origin))return workshopDCopy(a);
      const choice=resolutions[path];
      conflicts.push({path,message:'Both branches changed this field differently.',
        base:workshopDCopy(origin),left:workshopDCopy(a),right:workshopDCopy(b),
        ...(choice?{resolution:choice}:{})});
      if(choice==='left'){resolved++;return workshopDCopy(a);}
      if(choice==='right'){resolved++;return workshopDCopy(b);}
      unresolved++;
      return workshopDCopy(origin);
    };
    const merged=cloneWorkshopProject(base);
    merged.name=choose('name',base.name,left.name,right.name);
    merged.description=choose('description',base.description,left.description,right.description);
    // Creation time is stable provenance metadata. Choosing changed metadata
    // without a conflict could disguise an unrelated project as the same draft.
    if(left.created!==base.created||right.created!==base.created){
      throw new Error('Cannot merge projects with different creation histories.');
    }
    const br=workshopDRooms(base),lr=workshopDRooms(left),rr=workshopDRooms(right);
    const leftIds=left.rooms.map(room=>room.id),rightIds=right.rooms.map(room=>room.id),baseIds=base.rooms.map(room=>room.id);
    const compatibleOrder=choose('rooms.order',baseIds.filter(id=>lr.has(id)&&rr.has(id)),
      leftIds.filter(id=>br.has(id)&&rr.has(id)),rightIds.filter(id=>br.has(id)&&lr.has(id)));
    const output=new Map<string,WorkshopRevision>();
    const ids=new Set([...baseIds,...leftIds,...rightIds]);
    const roomPath=(id:string)=>`rooms.${id}`;
    for(const id of ids){
      const origin=br.get(id),a=lr.get(id),b=rr.get(id);
      if(!origin){
        if(a&&b){
          const candidate=choose<WorkshopRevision|null>(roomPath(id),null,a,b);
          if(candidate)output.set(id,candidate);
        }
        else if(a||b)output.set(id,workshopDCopy((a??b)!));
        continue;
      }
      if(!a||!b){
        if(!a&&!b)continue;
        const survivor=(a??b)!;
        if(workshopDEqual(survivor.room,origin.room)&&survivor.title===origin.title){
          continue; // one branch removed an unchanged room
        }
        const chosen=choose(roomPath(id),origin,a??null,b??null);
        if(chosen)output.set(id,workshopDCopy(chosen));
        continue;
      }
      const combined=workshopDCopy(origin);
      combined.title=choose(`${roomPath(id)}.title`,origin.title,a.title,b.title);
      for(const key of ['name','hint'] as const){
        combined.room[key]=choose(`${roomPath(id)}.room.${key}`,origin.room[key],a.room[key],b.room[key]);
      }
      for(const key of ['spawn','exit'] as const){
        if(key==='spawn')combined.room.spawn=choose(`${roomPath(id)}.room.spawn`,origin.room.spawn,a.room.spawn,b.room.spawn);
        else combined.room.exit=choose(`${roomPath(id)}.room.exit`,origin.room.exit,a.room.exit,b.room.exit);
      }
      for(const layer of workshopDEachLayer){
        const before=(origin.room[layer]??[]) as WorkshopObject[];
        const la=(a.room[layer]??[]) as WorkshopObject[];
        const rb=(b.room[layer]??[]) as WorkshopObject[];
        // Distinct append-only edits can be combined if the resulting layer
        // preserves each original object and introduces no duplicate object.
        let next:WorkshopObject[];
        const appendLeft=la.length>before.length&&workshopDEqual(la.slice(0,before.length),before);
        const appendRight=rb.length>before.length&&workshopDEqual(rb.slice(0,before.length),before);
        if(appendLeft&&appendRight){
          const seen=new Set(before.map(workshopDJson));
          next=before.map(workshopDCopy);
          for(const item of [...la.slice(before.length),...rb.slice(before.length)]){
            const marker=workshopDJson(item);
            if(!seen.has(marker)){next.push(workshopDCopy(item));seen.add(marker);}
          }
        }else{
          next=choose(`${roomPath(id)}.room.${layer}`,before,la,rb);
        }
        (combined.room as unknown as Record<string,unknown>)[layer]=next;
      }
      combined.updated=Math.max(origin.updated,a.updated,b.updated);
      output.set(id,combined);
    }
    const finalOrder=[...compatibleOrder,...leftIds,...rightIds].filter((id,i,list)=>output.has(id)&&list.indexOf(id)===i);
    merged.rooms=finalOrder.map(id=>output.get(id)!);
    merged.updated=Math.max(base.updated,left.updated,right.updated,...merged.rooms.map(r=>r.updated));
    const diagnostics=validateWorkshop(merged).issues;
    if(options.strict){
      const extra=inspectWorkshop(merged).filter(i=>i.severity==='error');
      diagnostics.push(...extra);
    }
    const acceptable=unresolved===0&&!diagnostics.some(i=>i.severity==='error')&&merged.rooms.length>0;
    const description=acceptable?
      `Merged ${merged.rooms.length} workshop room${merged.rooms.length===1?'':'s'} with ${resolved} explicit conflict decisions.`:
      `Merge requires review: ${unresolved} unresolved conflicts and ${diagnostics.filter(i=>i.severity==='error').length} validation errors.`;
    return {ok:acceptable,project:acceptable?merged:null,conflicts,resolved,unresolved,diagnostics,description};
  }
  export function describeWorkshopDiff(diff:WorkshopDiff):string {
    if(diff.format!=='shiftverse-workshop-diff'||diff.schema!==1)throw new Error('Invalid workshop diff.');
    const heading=`${diff.changes.length} changes · ${diff.addedRooms} rooms added, `+
      `${diff.removedRooms} removed, ${diff.changedRooms} edited, ${diff.modifiedObjects} object changes.`;
    return [heading,...diff.changes.slice(0,40).map(change=>`- ${change.explanation} (${change.path})`),
      ...(diff.changes.length>40?[`… and ${diff.changes.length-40} more changes.`]:[])].join('\n');
  }
}
