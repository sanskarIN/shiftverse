namespace SV {
  export type WorkshopCampaignStage='ready'|'playing'|'paused'|'between'|'completed'|'stopped';
  export type WorkshopCampaignRoomResult={roomId:string;roomName:string;index:number;
    frames:number;seconds:number;deaths:number;shifts:number;collected:number;
    relays:number;attempts:number;success:boolean};
  export type WorkshopCampaignSummary={stage:WorkshopCampaignStage;project:string;
    currentRoom:number;rooms:number;completedRooms:number;frames:number;
    seconds:number;deaths:number;shifts:number;attempts:number;
    remaining:number;current:WorkshopSandboxSummary|null;finished:WorkshopCampaignRoomResult[]};
  export type WorkshopCampaignOptions={createGame:(index:number)=>WorkshopSimulationState;
    campaignSize:number;maxFramesPerRoom?:number;maxFramesTotal?:number};
  export type WorkshopCampaignEvent={kind:'started'|'paused'|'resumed'|'room-completed'|
    'room-restarted'|'room-advanced'|'campaign-completed'|'stopped'|'limit-reached';
    roomIndex:number;frame:number;description:string};
  /**
   * A disposable, local sequence of author-created rooms. The campaign uses
   * WorkshopSandbox, so no global level array or official save is modified.
   * Completion is recorded only for rooms actually won, never inferred from
   * reaching a numerical frame budget or from static reachability checks.
   */
  export class WorkshopCampaign {
    private readonly projectValue:WorkshopProject;
    private readonly config:WorkshopCampaignOptions;
    private stageValue:WorkshopCampaignStage='ready';
    private roomIndex=0;
    private active:WorkshopSandbox|null=null;
    private roomAttempts=0;
    private frames=0;
    private readonly finished:WorkshopCampaignRoomResult[]=[];
    private readonly events:WorkshopCampaignEvent[]=[];
    private readonly maximum:number;
    private readonly perRoomLimit:number;
    private baselineRoomDeaths=0;
    private baselineRoomShifts=0;
    private preRestartDeaths=0;
    private preRestartShifts=0;
    private countAttempts=0;
    private lastCompletedIndex=-1;
    constructor(project:WorkshopProject,options:WorkshopCampaignOptions){
      const review=validateWorkshop(project);
      if(!review.ok)throw new Error('Workshop campaign contains invalid authored rooms.');
      if(!Number.isSafeInteger(options.campaignSize)||options.campaignSize<1||options.campaignSize>100){
        throw new Error('Workshop campaign needs a valid canonical campaign length.');
      }
      this.perRoomLimit=options.maxFramesPerRoom??120*60*15;
      this.maximum=options.maxFramesTotal??120*60*60;
      if(!Number.isSafeInteger(this.perRoomLimit)||this.perRoomLimit<120||this.perRoomLimit>120*60*60){
        throw new Error('Per-room frame budget is invalid.');
      }
      if(!Number.isSafeInteger(this.maximum)||this.maximum<this.perRoomLimit||this.maximum>120*60*120){
        throw new Error('Campaign frame budget must cover at least one room.');
      }
      this.projectValue=cloneWorkshopProject(project);
      this.config={...options,maxFramesPerRoom:this.perRoomLimit,maxFramesTotal:this.maximum};
    }
    private createSandbox(index:number):WorkshopSandbox {
      const room=this.projectValue.rooms[index];
      if(!room)throw new Error('Workshop campaign index exceeds authored rooms.');
      return new WorkshopSandbox(room.room,{createGame:this.config.createGame,
        campaignSize:this.config.campaignSize,maxFrames:this.perRoomLimit});
    }
    get stage():WorkshopCampaignStage{return this.stageValue;}
    get currentIndex():number{return this.roomIndex;}
    get sandbox():WorkshopSandbox|null{return this.active;}
    get project():WorkshopProject{return cloneWorkshopProject(this.projectValue);}
    get log():readonly WorkshopCampaignEvent[]{return this.events.map(event=>({...event}));}
    private note(kind:WorkshopCampaignEvent['kind'],description:string):void {
      if(this.events.length>=256)this.events.shift();
      this.events.push({kind,description,frame:this.frames,roomIndex:this.roomIndex});
    }
    start():void {
      if(this.stageValue==='stopped'||this.stageValue==='completed')throw new Error('Campaign is closed; create a new session.');
      if(this.stageValue==='between')throw new Error('Advance to the next room before starting.');
      if(!this.active){this.active=this.createSandbox(this.roomIndex);this.roomAttempts=1;this.countAttempts++;}
      this.active.start();this.stageValue='playing';
      this.note('started',`Playtesting room ${this.roomIndex+1}.`);
    }
    pause():void {
      if(this.stageValue==='playing'){
        this.active?.pause();this.stageValue='paused';this.note('paused','Paused authored campaign.');
      }
    }
    resume():void {
      if(this.stageValue!=='paused')return;
      if(!this.active)throw new Error('No sandbox available for resumption.');
      this.active.start();this.stageValue='playing';this.note('resumed','Resumed authored campaign.');
    }
    step(input:Input={}):WorkshopCampaignSummary {
      if(this.stageValue!=='playing'||!this.active)return this.summary();
      if(this.frames>=this.maximum){this.pause();this.note('limit-reached','Campaign frame limit reached.');return this.summary();}
      if(this.active.stage!=='playing'){
        this.pause();this.note('limit-reached','Room frame limit reached.');return this.summary();
      }
      const before=this.active.frames;
      const result=this.active.step(input);
      this.frames+=this.active.frames-before;
      if(result.stage==='won'){
        const entry=this.projectValue.rooms[this.roomIndex];
        const roomResult:WorkshopCampaignRoomResult={roomId:entry.id,
          roomName:entry.room.name,index:this.roomIndex,
          frames:result.frames,seconds:result.elapsed,deaths:this.preRestartDeaths+result.deaths,
          shifts:this.preRestartShifts+result.shifts,collected:result.collected,
          relays:result.synchronized,attempts:this.roomAttempts,success:true};
        this.finished.push(roomResult);
        this.lastCompletedIndex=this.roomIndex;
        this.stageValue=this.roomIndex===this.projectValue.rooms.length-1?'completed':'between';
        this.note(this.stageValue==='completed'?'campaign-completed':'room-completed',
          this.stageValue==='completed'?'Every authored room completed.':`Room ${this.roomIndex+1} completed.`);
      }else if(this.active.stage!=='playing'){
        this.stageValue='paused';this.note('limit-reached','Room playtest has exhausted its frame budget.');
      }
      return this.summary();
    }
    advance(inputs:readonly Input[],limit=1200):WorkshopCampaignSummary {
      if(!Number.isSafeInteger(limit)||limit<1||limit>1200||inputs.length>limit){
        throw new Error('Campaign simulation batch exceeds the bounded frame limit.');
      }
      for(const input of inputs){if(this.stageValue!=='playing')break;this.step(input);}
      return this.summary();
    }
    nextRoom():void {
      if(this.stageValue!=='between'||this.lastCompletedIndex!==this.roomIndex){
        throw new Error('A room must be completed before advancing.');
      }
      if(this.roomIndex>=this.projectValue.rooms.length-1)throw new Error('No further authored room.');
      this.active?.dispose();this.roomIndex++;this.active=this.createSandbox(this.roomIndex);
      this.roomAttempts=1;this.countAttempts++;this.preRestartDeaths=0;this.preRestartShifts=0;
      this.active.start();this.stageValue='playing';
      this.note('room-advanced',`Started authored room ${this.roomIndex+1}.`);
    }
    restartRoom():void {
      if(this.stageValue==='between'||this.stageValue==='completed'||this.stageValue==='stopped'){
        throw new Error('Cannot restart a completed or closed authored room.');
      }
      if(!this.active){this.active=this.createSandbox(this.roomIndex);this.roomAttempts=1;this.countAttempts++;}
      else{
        const current=this.active.summary();
        this.preRestartDeaths+=current.deaths+1;
        this.preRestartShifts+=current.shifts;
        this.active.restart();this.roomAttempts++;this.countAttempts++;
      }
      this.active.start();this.stageValue='playing';
      this.note('room-restarted',`Restarted authored room ${this.roomIndex+1}.`);
    }
    stop():void {
      if(this.stageValue==='stopped')return;
      this.active?.dispose();this.active=null;this.stageValue='stopped';this.note('stopped','Ended local campaign session.');
    }
    summary():WorkshopCampaignSummary {
      const current=this.active?.summary()??null;
      const fromResults=this.finished.reduce((tot,result)=>({deaths:tot.deaths+result.deaths,
        shifts:tot.shifts+result.shifts}),{deaths:0,shifts:0});
      return {stage:this.stageValue,project:this.projectValue.name,
        currentRoom:this.roomIndex,rooms:this.projectValue.rooms.length,
        completedRooms:this.finished.length,frames:this.frames,seconds:this.frames*STEP,
        deaths:fromResults.deaths+(this.stageValue==='between'||this.stageValue==='completed'?0:
          this.preRestartDeaths+(current?.deaths??0)),
        shifts:fromResults.shifts+(this.stageValue==='between'||this.stageValue==='completed'?0:
          this.preRestartShifts+(current?.shifts??0)),
        attempts:this.countAttempts,remaining:this.projectValue.rooms.length-this.finished.length,
        current,finished:this.finished.map(entry=>({...entry}))};
    }
    report():string {
      const summary=this.summary();
      const lines=[`Custom campaign: ${summary.project}`,
        `Stage: ${summary.stage}. Completed: ${summary.completedRooms}/${summary.rooms} authored rooms.`,
        `Elapsed simulation: ${Math.floor(summary.seconds)}s; ${summary.deaths} faults; ${summary.shifts} shifts; ${summary.attempts} attempts.`,
        'This is a separate local playtest. It does not unlock official ShiftVerse levels.'];
      for(const result of summary.finished){
        lines.push(`Room ${result.index+1}: ${result.roomName}, ${result.seconds.toFixed(2)}s, `+
          `${result.deaths} faults, ${result.shifts} shifts, ${result.attempts} attempts.`);
      }
      if(summary.stage!=='completed')lines.push('Incomplete sessions do not count as campaign completions.');
      return lines.join('\n');
    }
  }
}
