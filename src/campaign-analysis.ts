namespace SV {
  export type CampaignRoomEventCounts={
    shift:number;
    collect:number;
    relay:number;
    jump:number;
    death:number;
    blocked:number;
    echo:number;
  };
  export type CampaignRoomAnalysis={
    room:number;
    frames:number;
    seconds:number;
    completed:boolean;
    resultSeconds:number|null;
    faults:number;
    shifts:number;
    endReality:Reality;
    phaseFrames:[number,number,number];
    eventCounts:CampaignRoomEventCounts;
    inputs:ReplayMetrics;
    fragmentsRecovered:number;
    activeRelays:number;
    resetsObserved:number;
    firstCheckpoint:string;
    lastCheckpoint:string;
  };
  export type CampaignAnalysis={
    format:'shiftverse-campaign-analysis';
    schema:1;
    mode:'partial'|'complete';
    roomsRecorded:number;
    roomsInCampaign:number;
    frames:number;
    seconds:number;
    faults:number;
    shifts:number;
    completedRooms:number;
    rooms:CampaignRoomAnalysis[];
    verification:CampaignReplayVerification;
    suggestions:string[];
  };
  export type CampaignAnalysisOptions={
    onProgress?:(frame:number,total:number)=>void;
    shouldCancel?:()=>boolean;
    yieldControl?:()=>Promise<void>;
  };
  const makeEvents=():CampaignRoomEventCounts=>({shift:0,collect:0,relay:0,jump:0,death:0,blocked:0,echo:0});
  const campaignRound=(n:number)=>Math.round(n*1000)/1000;
  const campaignObservedEvent=(event:unknown,counts:CampaignRoomEventCounts)=>{
    if(typeof event!=='string')return;
    if(event==='shift'||event==='collect'||event==='relay'||event==='jump'||event==='death'||event==='blocked'){
      counts[event]++;
    }else if(event.startsWith('echo-'))counts.echo++;
  };
  /** Tracks events and phase time without modifying original campaign inputs. */
  export class CampaignAnalyzer {
    private readonly game:TimelineGame;
    private readonly tape:CampaignReplayTape;
    private readonly rows:CampaignRoomAnalysis[]=[];
    private readonly players:ReplayPlayer[]=[];
    private position=0;
    private segment=0;
    private stageStartDeaths=0;
    private stageStartShifts=0;
    private phases:[number,number,number]=[0,0,0];
    private events=makeEvents();
    private observedDeathResets=0;
    private previousDeathCounter=0;
    private previousResultCount=0;
    private firstChecksum='';
    constructor(raw:string,roomCount:number,createGame:()=>TimelineGame){
      this.tape=parseCampaignReplay(raw,roomCount);
      this.game=createGame();
      if(this.game.level!==0)throw new Error('Campaign analysis requires a fresh room-one game.');
      this.stageStartDeaths=this.game.deaths;
      this.stageStartShifts=this.game.shifts;
      this.previousDeathCounter=this.game.deaths;
      this.previousResultCount=this.game.results.length;
      this.firstChecksum=replayHash(this.game);
    }
    get frame(){return this.position;}
    get totalFrames(){return this.tape.frameCount;}
    get complete(){return this.segment===this.tape.segments.length;}
    private currentPlayer():ReplayPlayer {
      if(this.complete)throw new Error('Campaign analysis has already completed.');
      let player=this.players[this.segment];
      if(!player){
        player=new ReplayPlayer(this.tape.segments[this.segment],this.game);
        this.players.push(player);
      }
      return player;
    }
    private closeRoom():void {
      const section=this.tape.segments[this.segment];
      const previousLevel=section.startLevel;
      const completed=this.game.level===previousLevel+1||this.game.status==='won';
      const saved=this.game.results.length>this.previousResultCount
        ?this.game.results[this.game.results.length-1]:null;
      const totalFrames=section.frameCount;
      const row:CampaignRoomAnalysis={
        room:previousLevel,frames:totalFrames,seconds:campaignRound(totalFrames*STEP),
        completed,resultSeconds:completed&&saved?campaignRound(saved.seconds):null,
        faults:this.game.deaths-this.stageStartDeaths,
        shifts:this.game.shifts-this.stageStartShifts,
        endReality:this.game.reality as Reality,
        phaseFrames:[...this.phases],eventCounts:{...this.events},
        inputs:analyzeReplay(section),fragmentsRecovered:
          completed&&saved?0:this.game.collected.size,
        activeRelays:completed&&saved?0:this.game.relays.size,
        resetsObserved:this.observedDeathResets,
        firstCheckpoint:section.initialHash,
        lastCheckpoint:section.finalHash
      };
      if(row.faults<0||row.shifts<0||this.phases.reduce((sum,value)=>sum+value,0)!==totalFrames){
        throw new Error('Campaign analysis observed inconsistent stage counters.');
      }
      this.rows.push(row);
      this.stageStartDeaths=this.game.deaths;
      this.stageStartShifts=this.game.shifts;
      this.previousResultCount=this.game.results.length;
      this.phases=[0,0,0];this.events=makeEvents();this.observedDeathResets=0;
      this.segment++;
    }
    /** Bounded incremental simulation; works from Node and the browser. */
    advance(frames:number):number {
      if(!Number.isSafeInteger(frames)||frames<0||frames>24000){
        throw new Error('Invalid campaign analysis frame batch.');
      }
      let processed=0;
      while(processed<frames&&!this.complete){
        const player=this.currentPlayer();
        if(player.next()){
          processed++;this.position++;
          const state=this.game;
          this.phases[state.reality as Reality]++;
          campaignObservedEvent(state.event,this.events);
          if(state.deaths<this.previousDeathCounter){
            throw new Error('Campaign fault counter moved backwards.');
          }
          if(state.deaths>this.previousDeathCounter){
            this.observedDeathResets+=state.deaths-this.previousDeathCounter;
          }
          this.previousDeathCounter=state.deaths;
        }
        if(player.complete){
          if(this.segment<this.tape.segments.length-1&&this.game.level!==this.segment+1){
            throw new Error(`Campaign analysis expected room ${this.segment+2}.`);
          }
          this.closeRoom();
        }
      }
      return processed;
    }
    finish():CampaignAnalysis {
      if(!this.complete)throw new Error('Campaign analysis has unfinished frames.');
      if(this.position!==this.totalFrames||replayHash(this.game)!==this.tape.finalHash){
        throw new Error('Campaign analysis final checksum did not match.');
      }
      const victory=this.game.status==='won';
      if(victory!==(this.tape.mode==='complete'))throw new Error('Campaign completion claim differs from game state.');
      const verification:CampaignReplayVerification={
        verified:true,mode:this.tape.mode,roomCount:this.tape.rooms,
        verifiedRooms:this.rows.length,frames:this.position,
        endRoom:this.game.level,deaths:this.game.deaths,shifts:this.game.shifts,
        finalHash:this.tape.finalHash,victory
      };
      const suggestions:string[]=[];
      if(this.tape.mode==='partial')suggestions.push('This is a partial recording. No full-campaign result is claimed.');
      const faulted=this.rows.filter(row=>row.faults>0);
      if(faulted.length)suggestions.push(`Review respawns and restarts in rooms ${faulted.map(row=>row.room+1).join(', ')}.`);
      const blocked=this.rows.filter(row=>row.eventCounts.blocked>0);
      if(blocked.length)suggestions.push(`Blocked phase shifts were observed in rooms ${blocked.map(row=>row.room+1).join(', ')}.`);
      const longest=this.rows.reduce((a,b)=>b.frames>a.frames?b:a,this.rows[0]);
      if(longest)suggestions.push(`Room ${longest.room+1} consumed the most recorded time; inspect its route before changing difficulty.`);
      return {
        format:'shiftverse-campaign-analysis',schema:1,mode:this.tape.mode,
        roomsRecorded:this.rows.length,roomsInCampaign:this.tape.rooms,
        frames:this.position,seconds:campaignRound(this.position*STEP),
        faults:this.game.deaths,shifts:this.game.shifts,
        completedRooms:this.rows.filter(row=>row.completed).length,
        rooms:this.rows.map(row=>({...row,phaseFrames:[...row.phaseFrames],eventCounts:{...row.eventCounts},inputs:{...row.inputs}})),
        verification,suggestions
      };
    }
  }
  export function analyzeCampaignReplay(raw:string,roomCount:number,
    createGame:()=>TimelineGame):CampaignAnalysis {
    const inspector=new CampaignAnalyzer(raw,roomCount,createGame);
    while(!inspector.complete)inspector.advance(2400);
    return inspector.finish();
  }
  export async function analyzeCampaignReplayCooperatively(
    raw:string,roomCount:number,createGame:()=>TimelineGame,
    options:CampaignAnalysisOptions={}
  ):Promise<CampaignAnalysis>{
    const inspector=new CampaignAnalyzer(raw,roomCount,createGame);
    const cancelled=options.shouldCancel??(()=>false);
    const yieldControl=options.yieldControl??(()=>new Promise<void>(resolve=>window.setTimeout(resolve,0)));
    while(!inspector.complete){
      if(cancelled())throw new Error('Campaign analysis cancelled.');
      inspector.advance(240);
      options.onProgress?.(inspector.frame,inspector.totalFrames);
      if(!inspector.complete)await yieldControl();
    }
    if(cancelled())throw new Error('Campaign analysis cancelled.');
    return inspector.finish();
  }
  export function describeCampaignAnalysis(analysis:CampaignAnalysis):string {
    const rows=analysis.rooms.map(row=>{
      const time=row.completed&&row.resultSeconds!==null?row.resultSeconds:row.seconds;
      const phase=row.phaseFrames.map(value=>Math.round(value*100/row.frames)).join('/');
      const outcome=row.completed?'complete':'partial';
      return `Room ${String(row.room+1).padStart(2,'0')}: ${time.toFixed(2)}s, ${row.faults} faults, ${row.shifts} shifts, ${phase}% Prime/Inverse/Chrono, ${outcome}`;
    });
    return [
      `${analysis.mode==='complete'?'Complete':'Partial'} verified campaign · ${analysis.roomsRecorded}/${analysis.roomsInCampaign} rooms`,
      `Recorded time: ${analysis.seconds.toFixed(2)}s · faults ${analysis.faults} · shifts ${analysis.shifts}`,
      'Per-room breakdown:',...rows,
      ...analysis.suggestions.map(note=>`Review: ${note}`)
    ].join('\n');
  }
}
