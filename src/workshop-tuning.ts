namespace SV {
  /** Evidence-driven comparison of possible room variants. Never guesses a
   * route or changes the current draft. Candidate wins require actual sandbox
   * completion and apply to only the same recorded inputs. */
  export const WORKSHOP_TUNING_FORMAT='shiftverse-workshop-tuning';
  export type WorkshopTuningParameter='laser-period'|'laser-distance'|'platform-period'|
    'platform-distance'|'hazard-offset'|'shard-offset';
  export type WorkshopTuningConfig={parameter:WorkshopTuningParameter;steps:readonly number[];
    objectIndex:number;maxFrames:number;allowWarnings:boolean};
  export type WorkshopTuningCandidate={id:string;parameter:WorkshopTuningParameter;
    value:number;room:Room;valid:boolean;diagnostics:string[]};
  export type WorkshopTuningOutcome={id:string;parameter:WorkshopTuningParameter;value:number;
    status:'complete'|'partial'|'invalid'|'failed';frames:number;won:boolean;
    faults:number;shifts:number;collected:number;relays:number;
    notes:string[]};
  export type WorkshopTuningReport={format:typeof WORKSHOP_TUNING_FORMAT;schema:1;
    room:string;inputFrames:number;candidateCount:number;processed:number;
    complete:boolean;results:WorkshopTuningOutcome[];bestId:string|null;
    warnings:string[]};
  const wtCopy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const wtFinite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
  const wtSafeInt=(n:unknown,max:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max;
  const wtParams:readonly WorkshopTuningParameter[]=['laser-period','laser-distance','platform-period',
    'platform-distance','hazard-offset','shard-offset'];
  const wtRectInside=(item:Rect)=>item.x>=0&&item.y>=0&&item.x+item.w<=W&&item.y+item.h<=H;
  const wtClean=(n:number)=>Number(n.toFixed(4));
  const wtRoomCheck=(room:Room):{ok:boolean;warnings:string[]}=>{
    const draft=newWorkshopProject();draft.rooms[0].room=wtCopy(room);
    const result=validateWorkshop(draft);
    return {ok:result.ok,warnings:result.issues.map(i=>`${i.severity}: ${i.message}`).slice(0,20)};
  };
  function wtApply(room:Room,parameter:WorkshopTuningParameter,index:number,value:number):Room{
    const r=wtCopy(room);
    if(parameter==='laser-period'||parameter==='laser-distance'||
      parameter==='platform-period'||parameter==='platform-distance'){
      const kind=parameter.startsWith('laser')?'laser':'platform';
      const matching=r.machines.filter(m=>m.kind===kind);
      if(!matching[index])throw new Error(`No ${kind} machine exists at index ${index}.`);
      const target=matching[index];
      if(parameter.endsWith('period'))target.period=wtClean(target.period*value);
      else target.distance=wtClean(target.distance*value);
    }else if(parameter==='hazard-offset'){
      if(!r.hazards[index])throw new Error(`No hazard exists at index ${index}.`);
      r.hazards[index].x=wtClean(r.hazards[index].x+value);
    }else{
      if(!r.shards[index])throw new Error(`No shard exists at index ${index}.`);
      r.shards[index].x=wtClean(r.shards[index].x+value);
    }
    return r;
  }
  export function generateWorkshopTuningCandidates(room:Room,config:WorkshopTuningConfig):WorkshopTuningCandidate[]{
    if(!wtParams.includes(config?.parameter)||!Array.isArray(config.steps)||config.steps.length<1||
      config.steps.length>16||!wtSafeInt(config.objectIndex,239)||!wtSafeInt(config.maxFrames,7200)||
      config.maxFrames<1||typeof config.allowWarnings!=='boolean'||
      config.steps.some(value=>!wtFinite(value)||Math.abs(value)>960)||
      new Set(config.steps).size!==config.steps.length)
      throw new Error('Invalid bounded parameter sweep configuration.');
    const checked=wtRoomCheck(room);
    if(!checked.ok)throw new Error('The base room must pass structural validation before tuning.');
    const candidates:WorkshopTuningCandidate[]=[];
    config.steps.forEach((value,i)=>{
      const modified=wtApply(room,config.parameter,config.objectIndex,value);
      const check=wtRoomCheck(modified);
      const warnings=[...check.warnings];
      // The editor's semantic diagnostics are advisory even for valid geometry.
      if(config.parameter==='hazard-offset'&&!wtRectInside(modified.hazards[config.objectIndex]))
        warnings.push('Hazard offset moved beyond the playable canvas.');
      const valid=check.ok&&(config.allowWarnings||!warnings.length);
      candidates.push({id:`variant-${i+1}`,parameter:config.parameter,value,
        room:modified,valid,diagnostics:warnings});
    });
    return candidates;
  }
  export class WorkshopTuningSession {
    private candidates:WorkshopTuningCandidate[];
    private current=0;
    private offset=0;
    private sandbox:WorkshopSandbox|null=null;
    private results:WorkshopTuningOutcome[]=[];
    private inputs:WorkshopObservationInput[];
    private name:string;
    private readonly maxFrames:number;
    constructor(room:Room,record:WorkshopObservationRecord,
      config:WorkshopTuningConfig,private readonly options:WorkshopSandboxOptions){
      const validated=validateWorkshopObservation(record);
      if(validated.room!==room.name)throw new Error('Tuning evidence refers to a different room.');
      this.inputs=wtCopy(validated.inputs);
      this.maxFrames=config.maxFrames;
      if(!this.inputs.length)throw new Error('Tuning requires at least one recorded input frame.');
      this.candidates=generateWorkshopTuningCandidates(room,config);
      this.name=room.name;
    }
    get done(){return this.current>=this.candidates.length;}
    get progress(){return {candidate:this.current,total:this.candidates.length,frame:this.offset};}
    private begin():boolean{
      const c=this.candidates[this.current];
      if(!c)return false;
      if(!c.valid){this.results.push({id:c.id,parameter:c.parameter,value:c.value,
        status:'invalid',frames:0,won:false,faults:0,shifts:0,collected:0,relays:0,
        notes:c.diagnostics.length?c.diagnostics:['Candidate geometry rejected.']});
        this.current++;return false;
      }
      try{this.sandbox=new WorkshopSandbox(c.room,this.options);this.sandbox.start();this.offset=0;return true;}
      catch(e){this.results.push({id:c.id,parameter:c.parameter,value:c.value,status:'invalid',
        frames:0,won:false,faults:0,shifts:0,collected:0,relays:0,notes:[String(e)]});
        this.current++;return false;}
    }
    private finish(error?:string):void{
      const candidate=this.candidates[this.current],box=this.sandbox;
      const state=box?.summary();
      const status=error?'failed':state?.stage==='won'?'complete':'partial';
      this.results.push({id:candidate.id,parameter:candidate.parameter,value:candidate.value,
        status,frames:this.offset,won:status==='complete',faults:state?.deaths??0,
        shifts:state?.shifts??0,collected:state?.collected??0,relays:state?.synchronized??0,
        notes:[...(error?[error]:[]),...(candidate.diagnostics),
          ...(status==='complete'?['The supplied input sequence reached the exit in this candidate.']:
            ['No completion was witnessed within the supplied input sequence.'])]});
      box?.dispose();this.sandbox=null;this.current++;this.offset=0;
    }
    /** Deterministic bounded work quota; UI calls this repeatedly on user request. */
    advance(maxSteps=240):WorkshopTuningReport{
      if(!wtSafeInt(maxSteps,1200)||maxSteps<1)throw new Error('Invalid tuning work budget.');
      let budget=maxSteps;
      while(budget>0&&!this.done){
        if(!this.sandbox){if(!this.begin())continue;}
        const box=this.sandbox!;
        if(this.offset>=this.inputs.length||this.offset>=this.maxFrames||box.stage==='won'){
          this.finish();continue;
        }
        const item=this.inputs[this.offset];
        const frame:Input={left:item.left,right:item.right,jump:item.jump,shift:item.shift,
          echo:item.echo,...(item.select===undefined?{}:{reality:item.select})};
        try{box.step(frame);this.offset++;budget--;}
        catch(e){this.finish(String(e));}
      }
      if(this.sandbox&&(this.offset>=this.inputs.length||this.offset>=this.maxFrames||
        this.sandbox.stage==='won'))this.finish();
      return this.report();
    }
    candidatesPreview(){return wtCopy(this.candidates);}
    report():WorkshopTuningReport{
      const results=wtCopy(this.results);
      const winners=results.filter(r=>r.won).sort((a,b)=>a.faults-b.faults||
        a.frames-b.frames||a.id.localeCompare(b.id));
      return {format:WORKSHOP_TUNING_FORMAT,schema:1,room:this.name,
        inputFrames:this.inputs.length,candidateCount:this.candidates.length,
        processed:this.results.length,complete:this.done,
        results,bestId:winners[0]?.id??null,
        warnings:['A witnessed result on these recorded inputs does not prove any candidate is globally solvable.',
          'Changing a puzzle after recording inputs can invalidate comparisons or affect all future players.',
          'No generated variant is committed or published by this tuner.']};
    }
    export():string{return JSON.stringify(this.report(),null,2)+'\n';}
    dispose(){this.sandbox?.dispose();this.sandbox=null;this.current=this.candidates.length;}
  }
  export function workshopTuningText(r:WorkshopTuningReport):string{
    return [`${r.room}: ${r.processed}/${r.candidateCount} variants simulated · ${r.inputFrames} recorded frames`,
      ...r.results.map(x=>`${x.id} ${x.parameter} ${x.value}: ${x.status} (${x.frames} frames, ${x.faults} faults)`),
      r.bestId?`Observed best result on these inputs: ${r.bestId}`:'No witnessed win among completed variants.',
      ...r.warnings].join('\n');
  }
}
