namespace SV {
  /** Atomic multi-object transformations and portable stencils. All operations
   * validate the resulting canonical WorkshopProject before returning it. */
  export type WorkshopTransform =
    |{kind:'translate';dx:number;dy:number}
    |{kind:'reflect-x';anchor:number}
    |{kind:'reflect-y';anchor:number}
    |{kind:'snap';grid:number};
  export type WorkshopTransformPreview={roomId:string;actions:WorkshopEditAction[];
    before:WorkshopObject[];after:WorkshopObject[];messages:string[];
    bounds:{x:number;y:number;w:number;h:number};safe:boolean};
  export type WorkshopStencilObject={layer:WorkshopLayer;object:WorkshopObject};
  export type WorkshopStencil={format:'shiftverse-workshop-stencil';schema:1;
    objects:WorkshopStencilObject[];origin:{x:number;y:number};size:{w:number;h:number};
    sourceRoom:string;notes:string[]};
  export type WorkshopPastePreview={roomId:string;objects:WorkshopStencilObject[];
    renamed:{old:string;next:string}[];actions:WorkshopEditAction[];
    messages:string[];safe:boolean};
  const wcClone=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
  const wcNum=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
  const wcInt=(v:unknown,min:number,max:number):v is number=>
    typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
  const wcLayer=(v:unknown):v is WorkshopLayer=>
    v==='solids'||v==='hazards'||v==='shards'||v==='machines'||v==='relays'||v==='gates'||v==='plates';
  const wcIsRect=(layer:WorkshopLayer)=>layer==='solids'||layer==='hazards'||layer==='machines'||layer==='gates'||layer==='plates';
  const wcWithin=(n:number,max:number)=>n>=0&&n<=max;
  function wcCheck(project:WorkshopProject){if(!validateWorkshop(project).ok)throw new Error('Source workshop must be valid.');}
  function wcSortedRefs(project:WorkshopProject,refs:readonly WorkshopObjectRef[]):WorkshopObjectRef[]{
    wcCheck(project);
    if(!Array.isArray(refs)||refs.length<1||refs.length>60)throw new Error('Select 1–60 objects.');
    const unique=new Set<string>();let sameRoom='';
    return refs.map(ref=>{
      if(!ref||!wcLayer(ref.layer)||!wcInt(ref.index,0,999)||typeof ref.roomId!=='string')
        throw new Error('Invalid selected workshop object reference.');
      if(sameRoom&&ref.roomId!==sameRoom)throw new Error('Transform one room at a time.');
      sameRoom=ref.roomId;
      const key=`${ref.roomId}/${ref.layer}/${ref.index}`;
      if(unique.has(key))throw new Error('Duplicate object in transformation selection.');
      unique.add(key);workshopObjectAt(project,ref);return {...ref};
    }).sort((a,b)=>a.layer.localeCompare(b.layer)||a.index-b.index);
  }
  const wcBounds=(layer:WorkshopLayer,obj:WorkshopObject)=>{
    const x=obj.x,y=obj.y;const r=obj as Rect;
    return {x,y,w:wcIsRect(layer)?r.w:0,h:wcIsRect(layer)?r.h:0};
  };
  const wcCombined=(items:readonly WorkshopStencilObject[])=>{
    const minX=Math.min(...items.map(x=>wcBounds(x.layer,x.object).x));
    const minY=Math.min(...items.map(x=>wcBounds(x.layer,x.object).y));
    const maxX=Math.max(...items.map(x=>{const r=wcBounds(x.layer,x.object);return r.x+r.w;}));
    const maxY=Math.max(...items.map(x=>{const r=wcBounds(x.layer,x.object);return r.y+r.h;}));
    return {x:minX,y:minY,w:maxX-minX,h:maxY-minY};
  };
  function wcTransform(layer:WorkshopLayer,object:WorkshopObject,action:WorkshopTransform):WorkshopObject{
    const result=wcClone(object),rectangle=wcIsRect(layer);
    if(action.kind==='translate'){
      if(!wcNum(action.dx)||!wcNum(action.dy)||Math.abs(action.dx)>960||Math.abs(action.dy)>540)
        throw new Error('Translation offsets must be finite and bounded.');
      result.x+=action.dx;result.y+=action.dy;
    }else if(action.kind==='snap'){
      if(!wcInt(action.grid,1,120))throw new Error('Snap grid must be between 1 and 120 pixels.');
      result.x=Math.round(result.x/action.grid)*action.grid;
      result.y=Math.round(result.y/action.grid)*action.grid;
    }else if(action.kind==='reflect-x'||action.kind==='reflect-y'){
      if(!wcNum(action.anchor))throw new Error('Mirror axis must be finite.');
      const axis=action.kind==='reflect-x'?'x':'y';const dimension=rectangle?
        (result as Rect)[axis==='x'?'w':'h']:0;
      if(layer==='machines'&&(result as Machine).axis===axis&&(result as Machine).distance>0)
        throw new Error('Mirroring a moving machine along its travel axis cannot preserve motion; use a new authored machine.');
      result[axis]=2*action.anchor-result[axis]-dimension;
    }else throw new Error('Unknown composition transformation.');
    if(!wcNum(result.x)||!wcNum(result.y)||!wcWithin(result.x,W)||!wcWithin(result.y,H))
      throw new Error('Transformed object origin leaves the playfield.');
    if(rectangle){const rect=result as Rect;
      if(!wcWithin(result.x+rect.w,W)||!wcWithin(result.y+rect.h,H))
        throw new Error('Transformed rectangle extends beyond the playfield.');
      if(layer==='machines'){
        const m=result as Machine;
        if(m.axis==='x'&&m.x+m.w+m.distance>W||m.axis==='y'&&m.y+m.h+m.distance>H)
          throw new Error('Transformed machine motion leaves the playfield.');
      }
    }
    return result;
  }
  /** A preview does not mutate project state, history, or source references. */
  export function previewWorkshopTransform(project:WorkshopProject,
    refs:readonly WorkshopObjectRef[],action:WorkshopTransform):WorkshopTransformPreview{
    const selected=wcSortedRefs(project,refs),before=selected.map(ref=>workshopObjectAt(project,ref));
    const after=before.map((obj,i)=>wcTransform(selected[i].layer,obj,action));
    const actions=selected.map((ref,i):WorkshopEditAction=>({kind:'object-replace',ref,object:after[i]}));
    const probe=applyWorkshopEdit(project,{kind:'bulk',actions},project.updated+1);
    const messages=[`Previewed ${selected.length} objects in ${selected[0].roomId}.`,
      ...probe.issues.filter(x=>x.severity==='warning').slice(0,12).map(x=>x.message)];
    return {roomId:selected[0].roomId,actions,before,after,messages,
      bounds:wcCombined(after.map((object,i)=>({layer:selected[i].layer,object}))),safe:probe.issues.every(x=>x.severity!=='error')};
  }
  export function applyWorkshopTransform(project:WorkshopProject,refs:readonly WorkshopObjectRef[],
    action:WorkshopTransform,now:number):WorkshopEditResult{
    const preview=previewWorkshopTransform(project,refs,action);
    if(!preview.safe)throw new Error('Transformed selection is invalid.');
    return applyWorkshopEdit(project,{kind:'bulk',actions:preview.actions},now);
  }
  /** Portable stencil coordinates are stored absolute and translated relative
   * to the source selection origin when pasted. No new room is created. */
  export function createWorkshopStencil(project:WorkshopProject,
    refs:readonly WorkshopObjectRef[]):WorkshopStencil{
    const selected=wcSortedRefs(project,refs);
    const objects=selected.map(ref=>({layer:ref.layer,object:workshopObjectAt(project,ref)}));
    const bounds=wcCombined(objects);
    const notes=['Coordinates are authored on a 960×540 canvas.',
      'Gate and relay dependencies must remain valid after paste.'];
    return {format:'shiftverse-workshop-stencil',schema:1,objects,
      origin:{x:bounds.x,y:bounds.y},size:{w:bounds.w,h:bounds.h},
      sourceRoom:selected[0].roomId,notes};
  }
  function wcStencilCheck(value:unknown):WorkshopStencil{
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid object stencil.');
    const s=value as WorkshopStencil;
    if(s.format!=='shiftverse-workshop-stencil'||s.schema!==1||!Array.isArray(s.objects)||
      s.objects.length<1||s.objects.length>60||!s.origin||!wcNum(s.origin.x)||!wcNum(s.origin.y)||
      !s.size||!wcNum(s.size.w)||!wcNum(s.size.h)||typeof s.sourceRoom!=='string'||
      !Array.isArray(s.notes))throw new Error('Invalid stencil format.');
    for(const item of s.objects){if(!item||!wcLayer(item.layer)||!item.object||
      !wcNum(item.object.x)||!wcNum(item.object.y))throw new Error('Invalid stencil geometry.');}
    const actual=wcCombined(s.objects);
    if(actual.x!==s.origin.x||actual.y!==s.origin.y||actual.w!==s.size.w||actual.h!==s.size.h)
      throw new Error('Stencil bounding box does not match content.');
    return wcClone(s);
  }
  export function encodeWorkshopStencil(stencil:WorkshopStencil):string{
    const checked=wcStencilCheck(stencil);
    const raw=JSON.stringify(checked,null,2)+'\n';
    if(raw.length>48*1024)throw new Error('Stencil is too large to export.');
    return raw;
  }
  export function decodeWorkshopStencil(raw:string):WorkshopStencil{
    if(typeof raw!=='string'||raw.length<4||raw.length>48*1024)throw new Error('Stencil is empty or too large.');
    let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('Stencil is not valid JSON.');}
    return wcStencilCheck(value);
  }
  /** Rename pasted linked controls to avoid conflicts with destination room.
   * Gate references follow the renamed IDs in the same stencil. */
  export function previewWorkshopPaste(project:WorkshopProject,roomId:string,
    stencil:WorkshopStencil,at:{x:number;y:number}):WorkshopPastePreview{
    wcCheck(project);const checked=wcStencilCheck(stencil);
    if(!wcNum(at.x)||!wcNum(at.y)||at.x<0||at.y<0||at.x>W||at.y>H)
      throw new Error('Paste origin is outside the playfield.');
    const dest=project.rooms.find(x=>x.id===roomId);
    if(!dest)throw new Error('Paste destination room does not exist.');
    const dx=at.x-checked.origin.x,dy=at.y-checked.origin.y;
    const ids=new Set([...(dest.room.relays??[]).map(x=>x.id),...(dest.room.plates??[]).map(x=>x.id)]);
    const localIds=new Set(checked.objects.filter(x=>x.layer==='relays'||x.layer==='plates').map(x=>(x.object as Relay).id));
    const maps=new Map<string,string>();const renamed:WorkshopPastePreview['renamed']=[];
    for(const old of localIds){
      let id=old;
      if(ids.has(id)){
        for(let i=2;i<200;i++){
          const candidate=`${old.slice(0,40)}-${i}`;
          if(!ids.has(candidate)&&!localIds.has(candidate)){id=candidate;break;}
        }
      }
      if(ids.has(id))throw new Error('No safe dependency ID available for paste.');
      ids.add(id);maps.set(old,id);
      if(id!==old)renamed.push({old,next:id});
    }
    for(const item of checked.objects.filter(x=>x.layer==='gates')){
      const gate=item.object as Gate;
      if(!maps.has(gate.relay)&&!ids.has(gate.relay))
        throw new Error(`Cannot paste a gate without its control: ${gate.relay}`);
    }
    const objects=checked.objects.map(({layer,object})=>{
      const next=wcTransform(layer,object,{kind:'translate',dx,dy});
      if(layer==='relays'||layer==='plates'){
        (next as Relay).id=maps.get((next as Relay).id)!;
      }
      if(layer==='gates'){
        (next as Gate).relay=maps.get((next as Gate).relay)??(next as Gate).relay;
      }
      return {layer,object:next};
    });
    const existing=workshopLayers().reduce((n,layer)=>n+((dest.room[layer]??[]) as unknown[]).length,0);
    if(existing+objects.length>WORKSHOP_MAX_OBJECTS)
      throw new Error('Paste would exceed the room object limit.');
    const actions=objects.map(({layer,object}):WorkshopEditAction=>({kind:'object-add',roomId,layer,object}));
    const probe=applyWorkshopEdit(project,{kind:'bulk',actions},project.updated+1);
    return {roomId,objects,renamed,actions,safe:probe.issues.every(x=>x.severity!=='error'),
      messages:[`Preview: ${objects.length} object${objects.length===1?'':'s'} at ${at.x}, ${at.y}.`,
        ...renamed.map(r=>`Renamed control ${r.old} to ${r.next} to avoid an ID conflict.`),
        ...probe.issues.filter(x=>x.severity==='warning').slice(0,12).map(x=>x.message)]};
  }
  export function applyWorkshopPaste(project:WorkshopProject,roomId:string,
    stencil:WorkshopStencil,at:{x:number;y:number},now:number):WorkshopEditResult{
    const preview=previewWorkshopPaste(project,roomId,stencil,at);
    if(!preview.safe)throw new Error('Paste geometry failed validation.');
    return applyWorkshopEdit(project,{kind:'bulk',actions:preview.actions},now);
  }
  export function workshopCompositionSummary(preview:WorkshopTransformPreview|WorkshopPastePreview):string{
    const lines=[...preview.messages];
    if('bounds'in preview)lines.push(`Selection bounds: ${preview.bounds.x}, ${preview.bounds.y}, `+
      `${preview.bounds.w}×${preview.bounds.h}.`);
    lines.push(preview.safe?'Preview is structurally valid.':'Preview has structural errors.');
    lines.push('Static geometry validation cannot guarantee puzzle solvability.');
    return lines.join('\n');
  }
}
