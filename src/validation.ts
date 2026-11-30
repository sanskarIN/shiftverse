namespace SV {
  export type RoomIssueSeverity = 'error' | 'warning';
  export type RoomIssueCode =
    | 'empty-campaign' | 'too-many-rooms' | 'room-name' | 'duplicate-room-name'
    | 'room-hint' | 'spawn' | 'spawn-obstructed' | 'spawn-hazard'
    | 'exit' | 'exit-obstructed' | 'missing-objective' | 'geometry'
    | 'geometry-outside' | 'geometry-overlap' | 'bad-mask'
    | 'shard-reality' | 'shard-outside' | 'shard-obstructed'
    | 'duplicate-shard' | 'relay-reality' | 'relay-outside'
    | 'relay-obstructed' | 'duplicate-dependency' | 'dependency-name'
    | 'gate-unbound' | 'gate-duplicate' | 'plate-reality'
    | 'plate-obstructed' | 'machine-kind' | 'machine-axis'
    | 'machine-period' | 'machine-sweep' | 'machine-phase'
    | 'machine-overlap' | 'array-size' | 'invalid-room';
  export type RoomIssue = {
    room: number;
    severity: RoomIssueSeverity;
    code: RoomIssueCode;
    path: string;
    message: string;
  };
  export type CampaignAudit = {
    ok: boolean;
    errors: number;
    warnings: number;
    checkedRooms: number;
    issues: RoomIssue[];
  };
  export type RoomAuditOptions = {
    width?:number;
    height?:number;
    playerWidth?:number;
    playerHeight?:number;
    strictBounds?:boolean;
    maxGeometry?:number;
  };
  const numeric=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
  const geometry=(r:unknown):boolean=>{
    if(!r||typeof r!=='object')return false;
    const v=r as Partial<Rect>;
    return numeric(v.x)&&numeric(v.y)&&numeric(v.w)&&numeric(v.h)&&v.w>0&&v.h>0;
  };
  const point=(r:unknown):boolean=>{
    if(!r||typeof r!=='object')return false;
    const v=r as {x?:unknown;y?:unknown};
    return numeric(v.x)&&numeric(v.y);
  };
  const inside=(r:Rect,w:number,h:number)=>r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h;
  const intersect=(a:Rect,b:Rect)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  const maskOk=(m:unknown)=>m===undefined||(Number.isInteger(m)&&typeof m==='number'&&m>=1&&m<=7);
  const phase=(v:unknown):v is Reality=>v===0||v===1||v===2;
  const phaseActive=(s:Solid,reality:Reality)=>((s.mask??7)&(1<<reality))!==0;
  const pointArea=(p:{x:number;y:number},size:number):Rect=>({x:p.x-size,y:p.y-size,w:size*2,h:size*2});
  const range=(r:Rect,w:number,h:number)=>`(${r.x},${r.y}) ${r.w}×${r.h} in ${w}×${h}`;

  /**
   * Static checks catch corruption before level geometry reaches the simulation.
   * This deliberately does not claim to prove a puzzle can be solved; automated
   * route tests and human playtesting remain necessary.
   */
  export function auditCampaign(campaign:readonly Room[],options:RoomAuditOptions={}):CampaignAudit {
    const width=options.width??960,height=options.height??540;
    const playerWidth=options.playerWidth??26,playerHeight=options.playerHeight??34;
    const maxGeometry=options.maxGeometry??512;
    const strict=options.strictBounds??false;
    if(![width,height,playerWidth,playerHeight,maxGeometry].every(n=>Number.isFinite(n)&&n>0)){
      throw new Error('Audit dimensions and limits must be finite and positive.');
    }
    const issues:RoomIssue[]=[];
    const add=(room:number,severity:RoomIssueSeverity,code:RoomIssueCode,path:string,message:string)=>{
      issues.push({room,severity,code,path,message});
    };
    if(!Array.isArray(campaign)||campaign.length===0){
      add(-1,'error','empty-campaign','rooms','Campaign must contain at least one room.');
      return {ok:false,errors:1,warnings:0,checkedRooms:0,issues};
    }
    if(campaign.length>100){
      add(-1,'error','too-many-rooms','rooms','The campaign contains more than 100 rooms.');
    }
    const nameSet=new Set<string>();
    for(let index=0;index<campaign.length;index++){
      const room=campaign[index];
      if(!room||typeof room!=='object'){
        add(index,'error','invalid-room',`rooms[${index}]`,'Room data must be an object.');
        continue;
      }
      const base=`rooms[${index}]`;
      const report=(severity:RoomIssueSeverity,code:RoomIssueCode,path:string,message:string)=>
        add(index,severity,code,`${base}.${path}`,message);
      if(typeof room.name!=='string'||!room.name.trim()||room.name.length>128){
        report('error','room-name','name','Room needs a nonempty title of at most 128 characters.');
      }else{
        const key=room.name.trim().toLowerCase();
        if(nameSet.has(key))report('error','duplicate-room-name','name',`Duplicate room title: ${room.name}.`);
        nameSet.add(key);
      }
      if(typeof room.hint!=='string'||!room.hint.trim()){
        report('warning','room-hint','hint','Add a helpful, accessible room clue.');
      }
      if(!point(room.spawn))report('error','spawn','spawn','Spawn coordinates must be finite.');
      else if(!inside({x:room.spawn.x,y:room.spawn.y,w:playerWidth,h:playerHeight},width,height)){
        report('error','spawn','spawn','The entire player must spawn within the playfield.');
      }
      if(!geometry(room.exit))report('error','exit','exit','Exit must be a positive, finite rectangle.');
      else if(!inside(room.exit,width,height))report('error','exit','exit',`Exit extends outside playfield: ${range(room.exit,width,height)}.`);

      const solids:Solid[]=Array.isArray(room.solids)?room.solids:[];
      const hazards:Solid[]=Array.isArray(room.hazards)?room.hazards:[];
      const shards:Shard[]=Array.isArray(room.shards)?room.shards:[];
      const machines:Machine[]=Array.isArray(room.machines)?room.machines:[];
      const relays:Relay[]=Array.isArray(room.relays)?room.relays:[];
      const plates:Plate[]=Array.isArray(room.plates)?room.plates:[];
      const gates:Gate[]=Array.isArray(room.gates)?room.gates:[];
      const required:[keyof Room,unknown][]=[['solids',room.solids],['hazards',room.hazards],['shards',room.shards],['machines',room.machines]];
      for(const [key,value] of required){
        if(!Array.isArray(value))report('error','invalid-room',String(key),`${String(key)} must be an array.`);
      }
      const arrays:[string,unknown[]][]=[['solids',solids],['hazards',hazards],['shards',shards],['machines',machines],['relays',relays],['plates',plates],['gates',gates]];
      for(const [key,values] of arrays){
        if(values.length>maxGeometry)report('error','array-size',key,`Too many ${key}: ${values.length}.`);
      }
      const solidValid:Solid[]=[];
      for(let i=0;i<solids.length;i++){
        const solid=solids[i];
        if(!geometry(solid)){
          report('error','geometry',`solids[${i}]`,'Solid must be a finite rectangle with positive area.');
          continue;
        }
        if(!maskOk(solid.mask))report('error','bad-mask',`solids[${i}].mask`,'Reality mask must use bits 1–7.');
        if(!inside(solid,width,height)){
          report(strict?'error':'warning','geometry-outside',`solids[${i}]`,
            `Solid extends beyond the playable area: ${range(solid,width,height)}.`);
        }
        solidValid.push(solid);
      }
      const hazardValid:Solid[]=[];
      for(let i=0;i<hazards.length;i++){
        const hazard=hazards[i];
        if(!geometry(hazard)){
          report('error','geometry',`hazards[${i}]`,'Hazard needs positive, finite bounds.');
          continue;
        }
        if(!maskOk(hazard.mask))report('error','bad-mask',`hazards[${i}].mask`,'Hazard mask must use bits 1–7.');
        if(!inside(hazard,width,height))report(strict?'error':'warning','geometry-outside',`hazards[${i}]`,'Hazard leaves the playfield.');
        hazardValid.push(hazard);
      }
      const initialPlayer=point(room.spawn)?{...room.spawn,w:playerWidth,h:playerHeight}:null;
      if(initialPlayer){
        if(solidValid.some(s=>phaseActive(s,0)&&intersect(s,initialPlayer))){
          report('error','spawn-obstructed','spawn','Player overlaps a Prime solid on room load.');
        }
        if(hazardValid.some(h=>phaseActive(h,0)&&intersect(h,initialPlayer))){
          report('error','spawn-hazard','spawn','Player overlaps an active hazard on room load.');
        }
      }
      if(geometry(room.exit)&&solidValid.some(s=>(s.mask??7)===7&&intersect(s,room.exit))){
        report('warning','exit-obstructed','exit','The exit overlaps an always-solid wall.');
      }
      if(shards.length===0&&relays.length===0){
        report('warning','missing-objective','shards','Room has no fragments or relays to collect.');
      }
      const shardKeys=new Set<string>();
      for(let i=0;i<shards.length;i++){
        const shard=shards[i];
        if(!point(shard)){
          report('error','shard-outside',`shards[${i}]`,'Fragment coordinates must be finite.');
          continue;
        }
        if(!phase(shard.reality)){
          report('error','shard-reality',`shards[${i}].reality`,'Fragment must belong to one of three realities.');
          continue;
        }
        const box=pointArea(shard,15);
        if(!inside(box,width,height))report('error','shard-outside',`shards[${i}]`,'Fragment hitbox extends beyond the playfield.');
        const key=`${shard.reality}/${shard.x}/${shard.y}`;
        if(shardKeys.has(key))report('error','duplicate-shard',`shards[${i}]`,'Two fragments occupy the same reality and position.');
        shardKeys.add(key);
        if(solidValid.some(s=>phaseActive(s,shard.reality)&&intersect(s,box))){
          report('warning','shard-obstructed',`shards[${i}]`,'Fragment hitbox overlaps a solid in its own reality.');
        }
      }
      const dependencies=new Set<string>();
      const dependencyPositions=new Map<string,Rect>();
      for(let i=0;i<relays.length;i++){
        const relay=relays[i];
        if(!point(relay)){
          report('error','relay-outside',`relays[${i}]`,'Relay coordinates must be finite.');
          continue;
        }
        if(!phase(relay.reality)){
          report('error','relay-reality',`relays[${i}].reality`,'Relay must belong to one reality.');
        }
        if(!inside(pointArea(relay,17),width,height)){
          report('error','relay-outside',`relays[${i}]`,'Relay activation area leaves the playfield.');
        }
        if(typeof relay.id!=='string'||!relay.id.trim()||relay.id.length>64){
          report('error','dependency-name',`relays[${i}].id`,'Relay requires a nonempty, short ID.');
        }else{
          if(dependencies.has(relay.id))report('error','duplicate-dependency',`relays[${i}].id`,'Dependency IDs must be unique in a room.');
          dependencies.add(relay.id);
          dependencyPositions.set(relay.id,pointArea(relay,17));
        }
        if(phase(relay.reality)&&solidValid.some(s=>phaseActive(s,relay.reality)&&intersect(s,pointArea(relay,17)))){
          report('warning','relay-obstructed',`relays[${i}]`,'Relay overlaps an active solid.');
        }
      }
      for(let i=0;i<plates.length;i++){
        const plate=plates[i];
        if(!geometry(plate)){
          report('error','geometry',`plates[${i}]`,'Pressure plate must be a positive, finite rectangle.');
          continue;
        }
        if(!phase(plate.reality))report('error','plate-reality',`plates[${i}].reality`,'Pressure plate needs a valid reality.');
        if(!inside(plate,width,height))report('error','geometry-outside',`plates[${i}]`,'Plate must stay inside the playfield.');
        if(typeof plate.id!=='string'||!plate.id.trim()||plate.id.length>64){
          report('error','dependency-name',`plates[${i}].id`,'Plate requires a nonempty, short ID.');
        }else{
          if(dependencies.has(plate.id))report('error','duplicate-dependency',`plates[${i}].id`,'Plate duplicates an existing dependency.');
          dependencies.add(plate.id);
          dependencyPositions.set(plate.id,plate);
        }
        if(phase(plate.reality)&&solidValid.some(s=>phaseActive(s,plate.reality)&&intersect(s,plate))){
          report('warning','plate-obstructed',`plates[${i}]`,'Plate overlaps an active solid.');
        }
      }
      const gateKeys=new Set<string>();
      for(let i=0;i<gates.length;i++){
        const gate=gates[i];
        if(!geometry(gate)){
          report('error','geometry',`gates[${i}]`,'Security gate needs a finite positive rectangle.');
          continue;
        }
        if(!inside(gate,width,height))report('error','geometry-outside',`gates[${i}]`,'Gate must stay within the level.');
        if(typeof gate.relay!=='string'||!dependencies.has(gate.relay)){
          report('error','gate-unbound',`gates[${i}].relay`,'Gate references an undefined relay or pressure plate.');
        }
        const key=`${gate.x}/${gate.y}/${gate.w}/${gate.h}`;
        if(gateKeys.has(key))report('error','gate-duplicate',`gates[${i}]`,'Duplicate gate geometry is likely accidental.');
        gateKeys.add(key);
      }
      for(let i=0;i<machines.length;i++){
        const machine=machines[i];
        if(!geometry(machine)){
          report('error','geometry',`machines[${i}]`,'Machine requires positive, finite dimensions.');
          continue;
        }
        if(machine.kind!=='platform'&&machine.kind!=='laser'){
          report('error','machine-kind',`machines[${i}].kind`,'Machine kind must be laser or platform.');
        }
        if(machine.axis!=='x'&&machine.axis!=='y'){
          report('error','machine-axis',`machines[${i}].axis`,'Machine axis must be horizontal or vertical.');
        }
        if(!numeric(machine.period)||machine.period<=0){
          report('error','machine-period',`machines[${i}].period`,'Machine period must be finite and positive.');
        }
        if(!numeric(machine.phase))report('error','machine-phase',`machines[${i}].phase`,'Machine phase must be finite.');
        if(!numeric(machine.distance)){
          report('error','machine-sweep',`machines[${i}].distance`,'Machine travel must be finite.');
        }else if(machine.axis==='x'||machine.axis==='y'){
          const endpoint:Rect={
            x:machine.x+(machine.axis==='x'?machine.distance:0),
            y:machine.y+(machine.axis==='y'?machine.distance:0),
            w:machine.w,h:machine.h
          };
          if(!inside(machine,width,height)||!inside(endpoint,width,height)){
            report(strict?'error':'warning','machine-sweep',`machines[${i}]`,'Machine moves partially outside the playfield.');
          }
        }
        if(initialPlayer&&machine.kind==='laser'&&intersect(machine,initialPlayer)){
          report('error','machine-overlap',`machines[${i}]`,'Laser overlaps the room spawn at clock zero.');
        }
      }
      // Unused pressure plates are easy to accidentally ship as broken puzzles.
      for(const [id] of dependencyPositions){
        if(!gates.some(g=>g.relay===id)){
          report('warning','gate-unbound','gates',`Relay or plate '${id}' has no linked gate.`);
        }
      }
    }
    issues.sort((a,b)=>a.room-b.room || (a.severity===b.severity?0:a.severity==='error'?-1:1) || a.path.localeCompare(b.path));
    const errors=issues.filter(i=>i.severity==='error').length;
    return {ok:errors===0,errors,warnings:issues.length-errors,checkedRooms:campaign.length,issues};
  }

  export function formatCampaignAudit(audit:CampaignAudit):string {
    const header=`ShiftVerse campaign audit: ${audit.checkedRooms} rooms, ${audit.errors} errors, ${audit.warnings} warnings`;
    const entries=audit.issues.map(i=>`${i.severity.toUpperCase()} ${i.room<0?'campaign':`room ${i.room+1}`} [${i.code}] ${i.path}: ${i.message}`);
    return [header,...entries].join('\n');
  }
}
