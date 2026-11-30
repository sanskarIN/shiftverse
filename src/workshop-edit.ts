namespace SV {
  export type WorkshopObjectRef={roomId:string;layer:WorkshopLayer;index:number};
  export type WorkshopProjectField='name'|'description';
  export type WorkshopRoomField='title'|'name'|'hint';
  export type WorkshopEditAction=
    |{kind:'project-field';field:WorkshopProjectField;value:string}
    |{kind:'room-field';roomId:string;field:WorkshopRoomField;value:string}
    |{kind:'room-replace';roomId:string;room:Room;title:string}
    |{kind:'add-room';afterId?:string;name?:string}
    |{kind:'remove-room';roomId:string}
    |{kind:'duplicate-room';roomId:string}
    |{kind:'move-room';roomId:string;toIndex:number}
    |{kind:'object-add';roomId:string;layer:WorkshopLayer;object:WorkshopObject;index?:number}
    |{kind:'object-remove';ref:WorkshopObjectRef}
    |{kind:'object-replace';ref:WorkshopObjectRef;object:WorkshopObject}
    |{kind:'object-move';ref:WorkshopObjectRef;dx:number;dy:number;grid?:number}
    |{kind:'object-resize';ref:WorkshopObjectRef;dw:number;dh:number;grid?:number}
    |{kind:'object-duplicate';ref:WorkshopObjectRef;dx?:number;dy?:number}
    |{kind:'object-order';ref:WorkshopObjectRef;toIndex:number}
    |{kind:'set-spawn';roomId:string;position:WorkshopPoint}
    |{kind:'set-exit';roomId:string;rectangle:Rect}
    |{kind:'bulk';actions:WorkshopEditAction[]};
  export type WorkshopEditResult={project:WorkshopProject;changed:boolean;summary:string;issues:WorkshopDiagnostic[]};
  export type WorkshopHistoryState={undo:number;redo:number;dirty:boolean;lastAction:string};
  export type WorkshopHistoryOptions={limit?:number;clock?:()=>number};
  const workshopActionValidNumber=(n:number):boolean=>Number.isFinite(n)&&Math.abs(n)<=100000;
  const workshopMod=(n:number,grid:number):number=>Math.round(n/grid)*grid;
  const workshopR=(room:WorkshopRevision,layer:WorkshopLayer):WorkshopObject[]=>{
    const entry=room.room[layer];return (entry??[]) as WorkshopObject[];
  };
  const workshopObjectKeys:Record<WorkshopLayer,readonly string[]>={
    solids:['x','y','w','h','mask'],hazards:['x','y','w','h','mask'],
    shards:['x','y','reality'],machines:['x','y','w','h','axis','distance','period','phase','kind'],
    relays:['x','y','reality','id'],gates:['x','y','w','h','relay'],plates:['x','y','w','h','reality','id']
  };
  const workshopEnsure=(condition:boolean,message:string):void=>{if(!condition)throw new Error(message);};
  const workshopRevision=(project:WorkshopProject,id:string):WorkshopRevision=>{
    const revision=project.rooms.find(r=>r.id===id);
    if(!revision)throw new Error(`Unknown workshop room: ${id}`);
    return revision;
  };
  export function workshopSnap(value:number,grid=8):number {
    if(!workshopActionValidNumber(value)||!Number.isFinite(grid)||grid<1||grid>128){
      throw new Error('Snap requires finite coordinates and grid spacing of 1–128.');
    }
    return workshopMod(value,grid);
  }
  export function workshopObjectAt(project:WorkshopProject,ref:WorkshopObjectRef):WorkshopObject {
    const revision=workshopRevision(project,ref.roomId);
    const entries=workshopR(revision,ref.layer);
    if(!Number.isSafeInteger(ref.index)||ref.index<0||ref.index>=entries.length)throw new Error('Workshop object index is out of range.');
    return JSON.parse(JSON.stringify(entries[ref.index])) as WorkshopObject;
  }
  export function workshopUniqueId(project:WorkshopProject,prefix='room'):string {
    const used=new Set(project.rooms.map(r=>r.id));
    for(let i=1;i<=9999;i++){
      const candidate=`${prefix}-${i}`;
      if(!used.has(candidate))return candidate;
    }
    throw new Error('Unable to allocate a unique room ID.');
  }
  export function workshopObjectPreset(layer:WorkshopLayer,reality:Reality=0):WorkshopObject {
    switch(layer){
      case 'solids':return {x:320,y:420,w:96,h:24};
      case 'hazards':return {x:480,y:480,w:48,h:16};
      case 'shards':return {x:480,y:270,reality};
      case 'machines':return {x:440,y:150,w:28,h:90,axis:'y',distance:120,period:3,phase:0,kind:'laser'};
      case 'relays':return {x:360,y:480,reality,id:'relay-a'};
      case 'gates':return {x:600,y:40,w:32,h:460,relay:'relay-a'};
      case 'plates':return {x:280,y:466,w:64,h:34,reality,id:'echo-a'};
    }
  }
  export function workshopNormalizeObject(layer:WorkshopLayer,value:WorkshopObject):WorkshopObject {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Workshop object must be an object.');
    const obj=value as unknown as Record<string,unknown>;
    const allow=workshopObjectKeys[layer];
    const result:Record<string,unknown>={};
    for(const key of allow){
      if(Object.prototype.hasOwnProperty.call(obj,key)&&obj[key]!==undefined){
        const field=obj[key];
        if(field===null||Array.isArray(field)||typeof field==='object')throw new Error('Workshop field must be primitive.');
        result[key]=field;
      }
    }
    return result as WorkshopObject;
  }
  export function workshopCanInsert(project:WorkshopProject,roomId:string,layer:WorkshopLayer):boolean {
    const revision=workshopRevision(project,roomId);
    const count=workshopLayers().reduce((sum,key)=>sum+workshopR(revision,key).length,0);
    return count<WORKSHOP_MAX_OBJECTS;
  }
  /**
   * A command is one atomic, undoable change. No caller-owned object is mutated.
   * Validation after every top-level command fails closed to keep saved drafts safe.
   */
  export function applyWorkshopEdit(project:WorkshopProject,action:WorkshopEditAction,now:number,options:{strict?:boolean}={}):WorkshopEditResult {
    const current=validateWorkshop(project);
    if(!current.ok)throw new Error('The source workshop project is invalid; refuse to edit it.');
    if(!Number.isSafeInteger(now)||now<project.updated)throw new Error('Modification time must be monotonic.');
    const next=cloneWorkshopProject(project);
    const change=(command:WorkshopEditAction):string=>{
      switch(command.kind){
        case 'bulk':{
          if(command.actions.length>60)throw new Error('A bulk edit may contain at most 60 commands.');
          if(!command.actions.length)return 'No changes';
          const parts=command.actions.map(nested=>change(nested));
          return `${parts.length} changes: ${parts.slice(0,3).join(', ')}`;
        }
        case 'project-field':{
          const value=sanitizeWorkshopTitle(command.value,command.field==='name'?100:2000);
          if(command.field==='name'&&!value)throw new Error('Project title cannot be empty.');
          next[command.field]=value;
          return `Updated ${command.field}`;
        }
        case 'room-field':{
          const room=workshopRevision(next,command.roomId);
          const value=sanitizeWorkshopTitle(command.value,command.field==='hint'?1000:100);
          if(!value)throw new Error('Room text cannot be empty.');
          if(command.field==='title')room.title=value;
          else if(command.field==='name')room.room.name=value;
          else room.room.hint=value;
          room.updated=now;
          return `Updated ${command.field} in ${room.title}`;
        }
        case 'room-replace':{
          const revision=workshopRevision(next,command.roomId);
          if(!command.title.trim())throw new Error('Replacement room needs a title.');
          revision.title=sanitizeWorkshopTitle(command.title,100);
          revision.room=copyWorkshopRoom(command.room);
          revision.updated=now;
          return `Replaced geometry in ${revision.title}`;
        }
        case 'add-room':{
          if(next.rooms.length>=WORKSHOP_MAX_ROOMS)throw new Error('Maximum workshop room count reached.');
          const id=workshopUniqueId(next);
          const title=sanitizeWorkshopTitle(command.name||`Experiment ${next.rooms.length+1}`);
          if(!title)throw new Error('Room needs a title.');
          const room=makeWorkshopRoom(`${String(next.rooms.length+1).padStart(2,'0')} / ${title.toUpperCase()}`);
          let serial=1;
          while(next.rooms.some(r=>r.room.name===room.name)){
            room.name=`${String(++serial).padStart(2,'0')} / ${title.toUpperCase()}`;
          }
          const index=command.afterId===undefined?next.rooms.length:next.rooms.findIndex(r=>r.id===command.afterId)+1;
          if(index<1&&command.afterId!==undefined)throw new Error('Cannot add after an unknown room.');
          next.rooms.splice(index,0,{id,title,updated:now,room});
          return `Added ${title}`;
        }
        case 'remove-room':{
          if(next.rooms.length===1)throw new Error('The final room cannot be deleted.');
          const index=next.rooms.findIndex(r=>r.id===command.roomId);
          if(index<0)throw new Error('Unknown room.');
          const [room]=next.rooms.splice(index,1);
          return `Removed ${room.title}`;
        }
        case 'duplicate-room':{
          if(next.rooms.length>=WORKSHOP_MAX_ROOMS)throw new Error('Maximum workshop room count reached.');
          const source=workshopRevision(next,command.roomId);
          const index=next.rooms.indexOf(source);
          const id=workshopUniqueId(next);
          const duplicate=JSON.parse(JSON.stringify(source)) as WorkshopRevision;
          duplicate.id=id;duplicate.title=`${source.title} copy`.slice(0,100);
          duplicate.room.name=`${source.room.name} (copy)`;
          if(duplicate.room.name.length>128)duplicate.room.name=duplicate.room.name.slice(0,128);
          duplicate.updated=now;
          next.rooms.splice(index+1,0,duplicate);
          return `Duplicated ${source.title}`;
        }
        case 'move-room':{
          if(!Number.isSafeInteger(command.toIndex)||command.toIndex<0||command.toIndex>=next.rooms.length)throw new Error('Target room index is invalid.');
          const index=next.rooms.findIndex(r=>r.id===command.roomId);
          if(index<0)throw new Error('Unknown room.');
          const [room]=next.rooms.splice(index,1);
          next.rooms.splice(command.toIndex,0,room);
          return `Moved ${room.title}`;
        }
        case 'set-spawn':{
          const revision=workshopRevision(next,command.roomId);
          revision.room.spawn={x:command.position.x,y:command.position.y};revision.updated=now;
          return 'Moved player spawn';
        }
        case 'set-exit':{
          const revision=workshopRevision(next,command.roomId);
          revision.room.exit={...command.rectangle};revision.updated=now;
          return 'Changed exit portal';
        }
        case 'object-add':{
          const revision=workshopRevision(next,command.roomId);
          workshopEnsure(workshopCanInsert(next,command.roomId,command.layer),'Room object limit reached.');
          const values=workshopR(revision,command.layer);
          const index=command.index??values.length;
          if(!Number.isSafeInteger(index)||index<0||index>values.length)throw new Error('Object insert index is invalid.');
          values.splice(index,0,workshopNormalizeObject(command.layer,command.object));
          (revision.room as unknown as Record<string,unknown>)[command.layer]=values;
          revision.updated=now;
          return `Added ${command.layer.slice(0,-1)}`;
        }
        case 'object-remove':{
          const revision=workshopRevision(next,command.ref.roomId);
          workshopObjectAt(next,command.ref);
          workshopR(revision,command.ref.layer).splice(command.ref.index,1);
          revision.updated=now;
          return `Removed ${command.ref.layer.slice(0,-1)}`;
        }
        case 'object-replace':{
          const revision=workshopRevision(next,command.ref.roomId);
          workshopObjectAt(next,command.ref);
          workshopR(revision,command.ref.layer)[command.ref.index]=workshopNormalizeObject(command.ref.layer,command.object);
          revision.updated=now;
          return `Changed ${command.ref.layer.slice(0,-1)}`;
        }
        case 'object-move':{
          const revision=workshopRevision(next,command.ref.roomId);
          const obj=workshopObjectAt(next,command.ref);
          if(!workshopActionValidNumber(command.dx)||!workshopActionValidNumber(command.dy))throw new Error('Object movement is invalid.');
          const grid=command.grid??1;
          obj.x=workshopSnap(obj.x+command.dx,grid);
          obj.y=workshopSnap(obj.y+command.dy,grid);
          workshopR(revision,command.ref.layer)[command.ref.index]=obj;
          revision.updated=now;
          return `Moved ${command.ref.layer.slice(0,-1)}`;
        }
        case 'object-resize':{
          const revision=workshopRevision(next,command.ref.roomId);
          if(!['solids','hazards','machines','gates','plates'].includes(command.ref.layer))throw new Error('Point objects cannot be resized.');
          if(!workshopActionValidNumber(command.dw)||!workshopActionValidNumber(command.dh))throw new Error('Object resize is invalid.');
          const obj=workshopObjectAt(next,command.ref) as Rect;
          obj.w=workshopSnap(obj.w+command.dw,command.grid??1);
          obj.h=workshopSnap(obj.h+command.dh,command.grid??1);
          workshopR(revision,command.ref.layer)[command.ref.index]=obj as WorkshopObject;
          revision.updated=now;
          return `Resized ${command.ref.layer.slice(0,-1)}`;
        }
        case 'object-duplicate':{
          const revision=workshopRevision(next,command.ref.roomId);
          workshopEnsure(workshopCanInsert(next,command.ref.roomId,command.ref.layer),'Room object limit reached.');
          const obj=workshopObjectAt(next,command.ref);
          obj.x+=(command.dx??16);obj.y+=(command.dy??0);
          if(command.ref.layer==='relays'||command.ref.layer==='plates'){
            const item=obj as Relay|Plate;
            const ids=new Set([...(revision.room.relays??[]),...(revision.room.plates??[])].map(r=>r.id));
            const root=item.id.slice(0,38);
            let suffix=2,candidate=`${root}-${suffix}`;
            while(ids.has(candidate)&&suffix<1000)candidate=`${root}-${++suffix}`;
            if(ids.has(candidate))throw new Error('No free duplicate dependency ID.');
            item.id=candidate;
          }
          workshopR(revision,command.ref.layer).splice(command.ref.index+1,0,obj);
          revision.updated=now;
          return `Duplicated ${command.ref.layer.slice(0,-1)}`;
        }
        case 'object-order':{
          const revision=workshopRevision(next,command.ref.roomId);
          const values=workshopR(revision,command.ref.layer);
          workshopObjectAt(next,command.ref);
          if(!Number.isSafeInteger(command.toIndex)||command.toIndex<0||command.toIndex>=values.length){
            throw new Error('Target object index is invalid.');
          }
          const [item]=values.splice(command.ref.index,1);
          values.splice(command.toIndex,0,item);
          revision.updated=now;
          return `Reordered ${command.ref.layer}`;
        }
      }
    };
    const summary=change(action);
    next.updated=now;
    const result=validateWorkshop(next);
    if(!result.ok){
      const detail=result.issues.filter(i=>i.severity==='error').slice(0,2).map(i=>`${i.path}: ${i.message}`).join('; ');
      throw new Error(`Edit rejected: ${detail}`);
    }
    const issues=options.strict?inspectWorkshop(next):result.issues;
    if(options.strict&&issues.some(i=>i.severity==='error')){
      throw new Error(`Edit violates geometry: ${issues.filter(i=>i.severity==='error').slice(0,2).map(i=>i.message).join('; ')}`);
    }
    const changed=JSON.stringify(project)!==JSON.stringify(next);
    return {project:changed?next:project,changed,summary,issues};
  }
  export class WorkshopHistory {
    private state:WorkshopProject;
    private past:WorkshopProject[]=[];
    private future:WorkshopProject[]=[];
    private cleanSnapshot:string;
    private last='Opened workshop';
    readonly limit:number;
    private clock:()=>number;
    constructor(project:WorkshopProject,options:WorkshopHistoryOptions={}){
      if(!validateWorkshop(project).ok)throw new Error('Cannot create history for invalid workshop.');
      this.limit=options.limit??75;
      if(!Number.isSafeInteger(this.limit)||this.limit<1||this.limit>500)throw new Error('Undo limit must be 1–500.');
      this.clock=options.clock??(()=>Date.now());
      this.state=cloneWorkshopProject(project);
      this.cleanSnapshot=JSON.stringify(this.state);
    }
    get project():WorkshopProject{return cloneWorkshopProject(this.state);}
    get status():WorkshopHistoryState {return {undo:this.past.length,redo:this.future.length,
      dirty:JSON.stringify(this.state)!==this.cleanSnapshot,lastAction:this.last};}
    commit(action:WorkshopEditAction,options:{strict?:boolean}={}):WorkshopEditResult {
      const result=applyWorkshopEdit(this.state,action,Math.max(this.state.updated,Math.floor(this.clock())),options);
      if(!result.changed)return result;
      this.past.push(this.state);
      if(this.past.length>this.limit)this.past.shift();
      this.state=result.project;
      this.future=[];
      this.last=result.summary;
      return { ...result, project:this.project };
    }
    undo():WorkshopProject {
      if(!this.past.length)return this.project;
      this.future.push(this.state);
      this.state=this.past.pop()!;
      this.last='Undo';
      return this.project;
    }
    redo():WorkshopProject {
      if(!this.future.length)return this.project;
      this.past.push(this.state);
      this.state=this.future.pop()!;
      this.last='Redo';
      return this.project;
    }
    replace(project:WorkshopProject):void {
      if(!validateWorkshop(project).ok)throw new Error('Replacement workshop is invalid.');
      this.state=cloneWorkshopProject(project);
      this.past=[];this.future=[];this.last='Opened workshop';
      this.cleanSnapshot=JSON.stringify(this.state);
    }
    markSaved():void {this.cleanSnapshot=JSON.stringify(this.state);}
    clearHistory():void {this.past=[];this.future=[];this.last='History cleared';}
  }
}
