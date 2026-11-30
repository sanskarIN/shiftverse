namespace SV {
  /** Reconstructs state by replaying fixed-timestep inputs, not by mutating
   * private engine internals. Keeps the canonical campaign and saves isolated. */
  export const WORKSHOP_TIME_TRAVEL_FORMAT='shiftverse-workshop-time-travel';
  export type WorkshopDebugFrame={frame:number;seconds:number;room:string;
    player:Rect;reality:Reality;fragments:number;relays:number;faults:number;
    event:string;stage:WorkshopSandboxStage;fingerprint:string};
  export type WorkshopDebugCheckpoint={frame:number;label:string;fingerprint:string;
    snapshot:WorkshopDebugFrame};
  export type WorkshopDebugReport={frame:number;total:number;state:WorkshopDebugFrame;
    checkpoints:WorkshopDebugCheckpoint[];canRewind:boolean;canAdvance:boolean;
    timelineEnd:boolean;notes:string[]};
  export type WorkshopDebugDocument={format:typeof WORKSHOP_TIME_TRAVEL_FORMAT;schema:1;
    room:Room;roomFingerprint:string;frameInputs:Input[];checkpoints:WorkshopDebugCheckpoint[];
    digest:string};
  export type WorkshopDebugOptions=WorkshopSandboxOptions & {maxFrames?:number;
    checkpointEvery?:number};
  const wdbgClone=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const wdbgInt=(n:unknown,min:number,max:number)=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
  const wdbgBool=(v:unknown):v is boolean=>typeof v==='boolean';
  const wdbgChecksum=(raw:string)=>{let h=2166136261;
    for(let i=0;i<raw.length;i++)h=Math.imul(h^raw.charCodeAt(i),16777619)>>>0;
    return h.toString(16).padStart(8,'0');};
  function wdbgFrameInput(value:Input):Input {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Debug input must be a plain frame object.');
    const input:Input={};
    for(const [key,field] of Object.entries(value)){
      if(['left','right','jump','shift','echo'].includes(key)){
        if(!wdbgBool(field))throw new Error('Debug frame controls must be Boolean.');
        (input as Record<string,unknown>)[key]=field;
      }else if(key==='reality'){
        if(field!==0&&field!==1&&field!==2)throw new Error('Invalid debug reality input.');
        input.reality=field;
      }else throw new Error('Unknown debug input field.');
    }
    if(input.left&&input.right)throw new Error('Debug inputs cannot move in two directions simultaneously.');
    return input;
  }
  const wdbgRoomFingerprint=(room:Room)=>workshopFingerprint({format:WORKSHOP_FORMAT,schema:1,
    name:'Debug room',description:'Local time-travel diagnostics',created:0,updated:0,
    rooms:[{id:'room-1',title:'Time-travel',updated:0,room}]});
  const wdbgStateFingerprint=(frame:WorkshopDebugFrame)=>wdbgChecksum(JSON.stringify({
    frame:frame.frame,p:frame.player,reality:frame.reality,fragments:frame.fragments,
    relays:frame.relays,faults:frame.faults,event:frame.event,stage:frame.stage}));
  export function workshopDebugDiff(before:WorkshopDebugFrame,after:WorkshopDebugFrame){
    if(before.room!==after.room)throw new Error('Cannot compare frames from different rooms.');
    return {frames:after.frame-before.frame,seconds:after.seconds-before.seconds,
      dx:after.player.x-before.player.x,dy:after.player.y-before.player.y,
      realityChanged:before.reality!==after.reality,
      collected:after.fragments-before.fragments,relays:after.relays-before.relays,
      faults:after.faults-before.faults,stageChanged:before.stage!==after.stage,
      note:'Frame comparison describes observed state, not why inputs succeeded or failed.'};
  }
  export class WorkshopTimeTravel {
    private readonly authored:Room;
    private readonly options:WorkshopDebugOptions;
    private readonly limit:number;
    private readonly interval:number;
    private sandbox:WorkshopSandbox;
    private inputs:Input[]=[];
    private checkpoints:WorkshopDebugCheckpoint[]=[];
    private cursor=0;
    private latest:WorkshopDebugFrame;
    private disposed=false;
    constructor(room:Room,options:WorkshopDebugOptions){
      if(!validateWorkshop({format:WORKSHOP_FORMAT,schema:1,name:'Debug validation',
        description:'Pure local playback',created:0,updated:0,
        rooms:[{id:'room-1',title:'Debug room',updated:0,room}]}).ok)
        throw new Error('Time travel needs valid room geometry.');
      this.limit=options.maxFrames??2400;
      this.interval=options.checkpointEvery??120;
      if(!wdbgInt(this.limit,120,14400)||!wdbgInt(this.interval,1,1200))
        throw new Error('Time-travel frame or checkpoint limits are invalid.');
      this.authored=wdbgClone(room);
      this.options={...options,maxFrames:this.limit};
      this.sandbox=new WorkshopSandbox(this.authored,{createGame:options.createGame,
        campaignSize:options.campaignSize,maxFrames:this.limit});
      this.sandbox.start();
      this.latest=this.snapshot();
      this.checkpoints.push({frame:0,label:'Initial spawn',fingerprint:this.latest.fingerprint,
        snapshot:wdbgClone(this.latest)});
    }
    private ensure(){if(this.disposed)throw new Error('Time-travel session has been disposed.');}
    get room(){return wdbgClone(this.authored);}
    get game(){this.ensure();return this.sandbox.game;}
    get frame(){return this.cursor;}
    get totalFrames(){return this.inputs.length;}
    get checkpointCount(){return this.checkpoints.length;}
    private snapshot():WorkshopDebugFrame{
      const state=this.sandbox.summary();
      const frame:WorkshopDebugFrame={frame:this.cursor,seconds:this.cursor*STEP,
        room:this.authored.name,player:{...state.player},reality:state.reality,
        fragments:state.collected,relays:state.synchronized,faults:state.deaths,
        event:state.event,stage:state.stage,fingerprint:''};
      frame.fingerprint=wdbgStateFingerprint(frame);
      return frame;
    }
    private run(input:Input){
      if(this.sandbox.stage==='won')return false;
      const state=this.sandbox.step(input);
      this.cursor=this.sandbox.frames;
      this.latest=this.snapshot();
      return state.frames===this.cursor;
    }
    /** Append replaces the future of the currently selected frame, like a branch. */
    append(input:Input):WorkshopDebugFrame{
      this.ensure();if(this.sandbox.stage==='won')throw new Error('Cannot append after room completion.');
      if(this.cursor>=this.limit)throw new Error('Debug session exceeds frame limit.');
      const clean=wdbgFrameInput(input);
      if(this.cursor<this.inputs.length){
        this.inputs.length=this.cursor;
        this.checkpoints=this.checkpoints.filter(cp=>cp.frame<=this.cursor);
      }
      this.inputs.push(clean);this.run(clean);
      if(this.cursor>0&&this.cursor%this.interval===0){
        this.checkpoint(`Frame ${this.cursor}`);
      }
      return wdbgClone(this.latest);
    }
    appendMany(values:readonly Input[],budget=240):WorkshopDebugFrame{
      this.ensure();
      if(!Array.isArray(values)||values.length>budget||!wdbgInt(budget,1,1200))
        throw new Error('Debug input batch exceeds per-call limit.');
      let state=wdbgClone(this.latest);
      for(const frame of values){
        if(this.sandbox.stage==='won')break;
        state=this.append(frame);
      }
      return state;
    }
    /** Rebuild from frame zero; no reliance on volatile Game implementation fields. */
    seek(target:number):WorkshopDebugFrame{
      this.ensure();if(!wdbgInt(target,0,this.inputs.length))throw new Error('Debug frame is out of range.');
      if(target===this.cursor)return wdbgClone(this.latest);
      this.sandbox.dispose();
      this.sandbox=new WorkshopSandbox(this.authored,{createGame:this.options.createGame,
        campaignSize:this.options.campaignSize,maxFrames:this.limit});
      this.sandbox.start();this.cursor=0;this.latest=this.snapshot();
      for(let i=0;i<target;i++){
        if(this.sandbox.stage==='won')break;
        this.run(this.inputs[i]);
      }
      if(this.cursor!==target)throw new Error('Stored inputs attempted to advance beyond a completed room.');
      return wdbgClone(this.latest);
    }
    rewind(frames=1):WorkshopDebugFrame{
      if(!wdbgInt(frames,1,this.limit))throw new Error('Rewind duration is invalid.');
      return this.seek(Math.max(0,this.cursor-frames));
    }
    forward(frames=1):WorkshopDebugFrame{
      if(!wdbgInt(frames,1,this.limit))throw new Error('Forward duration is invalid.');
      return this.seek(Math.min(this.inputs.length,this.cursor+frames));
    }
    checkpoint(label:string):WorkshopDebugCheckpoint{
      this.ensure();if(typeof label!=='string'||label.trim().length<1||label.length>90||
        /[\u0000-\u001f\u007f]/.test(label))throw new Error('Checkpoint label is invalid.');
      const entry={frame:this.cursor,label,fingerprint:this.latest.fingerprint,snapshot:wdbgClone(this.latest)};
      this.checkpoints=this.checkpoints.filter(c=>c.frame!==this.cursor);
      this.checkpoints.push(entry);this.checkpoints.sort((a,b)=>a.frame-b.frame);
      if(this.checkpoints.length>200)this.checkpoints.splice(1,1);
      return wdbgClone(entry);
    }
    fork():WorkshopTimeTravel{
      this.ensure();const copy=new WorkshopTimeTravel(this.authored,this.options);
      const prefix=this.inputs.slice(0,this.cursor);
      for(let i=0;i<prefix.length;i+=240)copy.appendMany(prefix.slice(i,i+240));
      return copy;
    }
    report():WorkshopDebugReport{
      this.ensure();return {frame:this.cursor,total:this.inputs.length,state:wdbgClone(this.latest),
        checkpoints:wdbgClone(this.checkpoints),canRewind:this.cursor>0,
        canAdvance:this.cursor<this.inputs.length,timelineEnd:this.cursor===this.inputs.length,
        notes:['Exact engine replay reconstructs each frame; transient sound/particle effects are not recorded.',
          'Seeking is bounded by the stored local frame quota and does not change your official save.']};
    }
    /** Cross-check saved checkpoints by replaying their original prefixes. */
    audit():{ok:boolean;examined:number;mismatches:number[];summary:string}{
      this.ensure();const mismatches:number[]=[],original=this.cursor;
      try{
        for(const cp of this.checkpoints){
          if(cp.frame>this.inputs.length){mismatches.push(cp.frame);continue;}
          try{const snapshot=this.seek(cp.frame);
            if(snapshot.fingerprint!==cp.fingerprint)mismatches.push(cp.frame);
          }catch{mismatches.push(cp.frame);}
        }
      }finally{this.seek(original);}
      return {ok:mismatches.length===0,examined:this.checkpoints.length,mismatches,
        summary:mismatches.length===0?'All recorded checkpoints replayed consistently.':
          'One or more checkpoints differ from deterministic replay; inspect engine changes.'};
    }
    export():string{
      this.ensure();const body:Omit<WorkshopDebugDocument,'digest'>={format:WORKSHOP_TIME_TRAVEL_FORMAT,schema:1,
        room:this.authored,roomFingerprint:wdbgRoomFingerprint(this.authored),
        frameInputs:this.inputs.map(i=>({...i})),checkpoints:wdbgClone(this.checkpoints)};
      const digest=wdbgChecksum(JSON.stringify(body)),result:WorkshopDebugDocument={...body,digest};
      const raw=JSON.stringify(result,null,2)+'\n';
      if(raw.length>1024*1024)throw new Error('Time travel export exceeds 1 MiB.');
      return raw;
    }
    static import(raw:string,options:WorkshopDebugOptions):WorkshopTimeTravel{
      if(typeof raw!=='string'||raw.length<4||raw.length>1024*1024)
        throw new Error('Time-travel recording is empty or too large.');
      let parsed:unknown;try{parsed=JSON.parse(raw);}catch{throw new Error('Time-travel recording is not valid JSON.');}
      const p=parsed as WorkshopDebugDocument;
      if(!p||p.format!==WORKSHOP_TIME_TRAVEL_FORMAT||p.schema!==1||
        !Array.isArray(p.frameInputs)||!Array.isArray(p.checkpoints)||
        p.frameInputs.length>14400||p.checkpoints.length>200||typeof p.digest!=='string'||
        typeof p.roomFingerprint!=='string')throw new Error('Unsupported time-travel recording.');
      if(wdbgRoomFingerprint(p.room)!==p.roomFingerprint)throw new Error('Time-travel room fingerprint differs.');
      const expected=wdbgChecksum(JSON.stringify({format:p.format,schema:p.schema,
        room:p.room,roomFingerprint:p.roomFingerprint,frameInputs:p.frameInputs,
        checkpoints:p.checkpoints}));
      if(expected!==p.digest)throw new Error('Recording content checksum is inconsistent.');
      const recorder=new WorkshopTimeTravel(p.room,options);
      if(p.frameInputs.length>recorder.limit)throw new Error('Recording exceeds playback frame quota.');
      for(let i=0;i<p.frameInputs.length;i+=240){
        const slice=p.frameInputs.slice(i,i+240);
        recorder.appendMany(slice);
        if(recorder.sandbox.stage==='won'&&i+slice.length<p.frameInputs.length)
          throw new Error('Recording contains inputs after the room was completed.');
      }
      if(recorder.totalFrames!==p.frameInputs.length)throw new Error('Recording contains inputs after room completion.');
      for(const point of p.checkpoints){
        if(!point||!wdbgInt(point.frame,0,p.frameInputs.length)||
          typeof point.fingerprint!=='string'||typeof point.label!=='string'||
          !point.snapshot||point.snapshot.fingerprint!==point.fingerprint)
          throw new Error('Invalid checkpoint in imported recording.');
      }
      recorder.checkpoints=wdbgClone(p.checkpoints);
      const audit=recorder.audit();
      if(!audit.ok)throw new Error('Imported checkpoints did not reproduce during engine replay.');
      return recorder;
    }
    dispose(){if(!this.disposed){this.sandbox.dispose();this.disposed=true;}}
  }
  export function workshopDebugReportText(report:WorkshopDebugReport):string{
    const r=report.state;
    return [`Frame ${report.frame}/${report.total} · ${r.seconds.toFixed(3)}s · ${r.stage}`,
      `Player ${r.player.x.toFixed(1)},${r.player.y.toFixed(1)} · phase ${r.reality} `+
        `· fragments ${r.fragments} · relays ${r.relays} · faults ${r.faults}`,
      `Event: ${r.event||'none'} · fingerprint ${r.fingerprint}`,
      `${report.checkpoints.length} local checkpoints.`,...report.notes].join('\n');
  }
}
