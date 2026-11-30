namespace SV {
  /** A verified chain of room replays, preserving cumulative state. */
  export const CAMPAIGN_REPLAY_FORMAT='shiftverse-campaign-replay';
  export const CAMPAIGN_REPLAY_SCHEMA=1;
  export const CAMPAIGN_REPLAY_MAX_BYTES=12*1024*1024;
  export const CAMPAIGN_REPLAY_MAX_FRAMES=120*60*60*4;
  export type CampaignReplayTape={
    format:typeof CAMPAIGN_REPLAY_FORMAT;
    schema:typeof CAMPAIGN_REPLAY_SCHEMA;
    rooms:number;
    mode:'partial'|'complete';
    segments:ReplayTape[];
    frameCount:number;
    initialHash:string;
    finalHash:string;
  };
  const campaignObject=(value:unknown):value is Record<string,unknown>=>
    !!value&&typeof value==='object'&&!Array.isArray(value);
  const campaignInt=(value:unknown,min:number,max:number)=>
    typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
  const campaignDigest=(value:unknown)=>typeof value==='string'&&/^[0-9a-f]{8}$/.test(value);

  /**
   * Validate the entire chain before executing a single frame. The final
   * simulation check proves continuity, not merely matching JSON metadata.
   */
  export function parseCampaignReplay(raw:string,roomCount:number):CampaignReplayTape {
    if(typeof raw!=='string'||raw.length===0||raw.length>CAMPAIGN_REPLAY_MAX_BYTES){
      throw new Error('Campaign replay is empty or exceeds the 12 MB size limit.');
    }
    if(!campaignInt(roomCount,1,100))throw new Error('Invalid campaign room count.');
    let value:unknown;
    try{value=JSON.parse(raw);}catch{throw new Error('Campaign replay is not valid JSON.');}
    if(!campaignObject(value)||value.format!==CAMPAIGN_REPLAY_FORMAT||
       value.schema!==CAMPAIGN_REPLAY_SCHEMA||value.rooms!==roomCount){
      throw new Error('Incompatible campaign replay format, version or room count.');
    }
    if(value.mode!=='partial'&&value.mode!=='complete'){
      throw new Error('Campaign replay has an unknown completion mode.');
    }
    if(!Array.isArray(value.segments)||value.segments.length===0||value.segments.length>roomCount){
      throw new Error('Campaign replay segments do not fit this campaign.');
    }
    if(!campaignInt(value.frameCount,1,CAMPAIGN_REPLAY_MAX_FRAMES)||
       !campaignDigest(value.initialHash)||!campaignDigest(value.finalHash)){
      throw new Error('Campaign replay duration or checksums are invalid.');
    }
    let frameCount=0;
    const segments:ReplayTape[]=[];
    for(let index=0;index<value.segments.length;index++){
      const segment=parseReplay(JSON.stringify(value.segments[index]),roomCount);
      if(segment.startLevel!==index){
        throw new Error(`Campaign segment ${index+1} does not start at room ${index+1}.`);
      }
      if(index>0&&segments[index-1].finalHash!==segment.initialHash){
        throw new Error(`Campaign replay chain breaks between rooms ${index} and ${index+1}.`);
      }
      if(index<value.segments.length-1&&segment.outcome!=='playing'){
        throw new Error('Campaign finishes before the final advertised segment.');
      }
      frameCount+=segment.frameCount;
      if(frameCount>CAMPAIGN_REPLAY_MAX_FRAMES){
        throw new Error('Campaign replay is longer than the permitted duration.');
      }
      segments.push(segment);
    }
    if(frameCount!==value.frameCount||segments[0].initialHash!==value.initialHash||
       segments[segments.length-1].finalHash!==value.finalHash){
      throw new Error('Campaign replay summary does not match its room recordings.');
    }
    if(value.mode==='complete'&&
       (segments.length!==roomCount||segments[segments.length-1].outcome!=='won')){
      throw new Error('A complete campaign must include every room and a victory.');
    }
    if(value.mode==='partial'&&segments[segments.length-1].outcome==='won'){
      throw new Error('Victory cannot be classified as a partial campaign.');
    }
    return {format:CAMPAIGN_REPLAY_FORMAT,schema:CAMPAIGN_REPLAY_SCHEMA,
      rooms:roomCount,mode:value.mode,segments,frameCount,
      initialHash:value.initialHash,finalHash:value.finalHash};
  }

  export type CampaignCaptureStatus='idle'|'recording'|'ready';
  export class CampaignRecorder {
    private origin:ReplayState|null=null;
    private current:ReplayRecorder|null=null;
    private completed:CampaignReplayTape|null=null;
    private segments:ReplayTape[]=[];
    private startedHash='';
    private endHash='';
    private frames=0;
    constructor(readonly roomCount:number){
      if(!campaignInt(roomCount,1,100))throw new Error('Invalid campaign room count.');
    }
    get status():CampaignCaptureStatus {
      return this.current?'recording':this.completed?'ready':'idle';
    }
    get frameCount(){return this.frames;}
    get roomsRecorded(){return this.segments.length;}
    get latest():CampaignReplayTape|null {
      return this.completed?parseCampaignReplay(JSON.stringify(this.completed),this.roomCount):null;
    }
    /** Begin on a freshly reset game, never interleave with a room recording. */
    begin(game:ReplayState):void {
      if(this.current)throw new Error('Stop the active campaign recording first.');
      if(game.level!==0||game.results.length!==0||game.elapsed!==0||game.deaths!==0||game.shifts!==0){
        throw new Error('A full-campaign recording requires a fresh room-one run.');
      }
      this.segments=[];
      this.frames=0;
      this.origin=game;
      this.startedHash=replayHash(game);
      this.endHash=this.startedHash;
      this.completed=null;
      this.current=new ReplayRecorder(game);
    }
    step(game:ReplayState,input:Input):void {
      if(!this.current){game.step(input,STEP);return;}
      if(game!==this.origin){
        this.abandon();throw new Error('Campaign game instance changed during recording.');
      }
      const before=game.level;
      try{
        this.current.tick(game,input);
        this.frames++;
        this.endHash=replayHash(game);
        if(game.level!==before||game.status==='won'){
          this.segments.push(this.current.finish(this.roomCount));
          if(game.status==='won'){
            if(game.level!==this.roomCount-1)throw new Error('Victory occurred before the final room.');
            this.complete('complete');
          }else if(game.level===before+1&&game.level<this.roomCount){
            this.current=new ReplayRecorder(game);
          }else throw new Error('Campaign advanced to an unexpected room.');
        }
      }catch(error){
        this.abandon();throw error;
      }
    }
    /** Stopping before victory preserves a valid partial troubleshooting trace. */
    stop():CampaignReplayTape|null {
      if(!this.current)return this.latest;
      if(this.current.frameCount>0)this.segments.push(this.current.finish(this.roomCount));
      if(this.frames===0){this.abandon();return null;}
      this.complete('partial');
      return this.latest;
    }
    private complete(mode:'partial'|'complete'):void {
      const payload:CampaignReplayTape={
        format:CAMPAIGN_REPLAY_FORMAT,schema:CAMPAIGN_REPLAY_SCHEMA,
        rooms:this.roomCount,mode,segments:this.segments.slice(),frameCount:this.frames,
        initialHash:this.startedHash,finalHash:this.endHash
      };
      this.completed=parseCampaignReplay(JSON.stringify(payload),this.roomCount);
      this.current=null;this.origin=null;
    }
    abandon():void {
      this.current=null;this.origin=null;this.completed=null;
      this.segments=[];this.frames=0;this.startedHash='';this.endHash='';
    }
  }

  export type CampaignReplayVerification={
    verified:true;
    mode:'partial'|'complete';
    roomCount:number;
    verifiedRooms:number;
    frames:number;
    endRoom:number;
    deaths:number;
    shifts:number;
    finalHash:string;
    victory:boolean;
  };
  export function verifyCampaignReplay(
    raw:string,roomCount:number,createGame:()=>ReplayState
  ):CampaignReplayVerification {
    const tape=parseCampaignReplay(raw,roomCount),game=createGame();
    if(game.level!==0)throw new Error('Campaign replay must begin on room one.');
    for(let index=0;index<tape.segments.length;index++){
      const segment=tape.segments[index];
      const player=new ReplayPlayer(segment,game);
      player.verify();
      if(index<tape.segments.length-1&&game.level!==index+1){
        throw new Error(`Campaign did not enter room ${index+2} after segment ${index+1}.`);
      }
      if(index<tape.segments.length-1&&game.status==='won'){
        throw new Error('Campaign won before the final segment.');
      }
    }
    const victory=game.status==='won';
    if((tape.mode==='complete')!==victory){
      throw new Error('Final victory state disagrees with the campaign completion claim.');
    }
    if(replayHash(game)!==tape.finalHash)throw new Error('Campaign final state checksum differs.');
    return {verified:true,mode:tape.mode,roomCount,
      verifiedRooms:tape.segments.length,frames:tape.frameCount,
      endRoom:game.level,deaths:game.deaths,shifts:game.shifts,
      finalHash:tape.finalHash,victory};
  }

  /** Yield after small batches to keep the menu responsive for long traces. */
  export async function verifyCampaignReplayCooperatively(
    raw:string,roomCount:number,createGame:()=>ReplayState,
    progress:(frame:number,total:number)=>void=()=>{},
    cancelled:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
  ):Promise<CampaignReplayVerification> {
    const tape=parseCampaignReplay(raw,roomCount),game=createGame();
    if(game.level!==0)throw new Error('Campaign replay must begin on room one.');
    let frames=0;
    for(let index=0;index<tape.segments.length;index++){
      const player=new ReplayPlayer(tape.segments[index],game);
      while(!player.complete){
        if(cancelled())throw new Error('Campaign replay verification cancelled.');
        const count=player.advance(Math.min(240,tape.segments[index].frameCount-player.position));
        frames+=count;progress(frames,tape.frameCount);
        if(!player.complete)await yieldControl();
      }
      if(index<tape.segments.length-1&&game.level!==index+1){
        throw new Error(`Campaign replay did not advance to room ${index+2}.`);
      }
    }
    const victory=game.status==='won';
    if(victory!==(tape.mode==='complete')||replayHash(game)!==tape.finalHash){
      throw new Error('Campaign replay final state did not match the recording.');
    }
    return {verified:true,mode:tape.mode,roomCount,
      verifiedRooms:tape.segments.length,frames:tape.frameCount,
      endRoom:game.level,deaths:game.deaths,shifts:game.shifts,
      finalHash:tape.finalHash,victory};
  }

  export function formatCampaignReplay(tape:CampaignReplayTape):string {
    const duration=(tape.frameCount*STEP).toFixed(2);
    return [
      `${tape.mode==='complete'?'Complete':'Partial'} campaign recording: ${duration}s`,
      `${tape.segments.length}/${tape.rooms} rooms represented across ${tape.frameCount} frames`,
      `Initial state ${tape.initialHash} · end state ${tape.finalHash}`
    ].join('\n');
  }
}
