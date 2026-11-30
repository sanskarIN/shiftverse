namespace SV {
  export type GhostPose={
    frame:number;
    room:number;
    reality:Reality;
    x:number;
    y:number;
    segment:number;
    interpolated:boolean;
  };
  export type GhostVisualOptions={
    size?:number;
    opacity?:number;
    showLabel?:boolean;
  };
  /** A visual-only trace derived from checksummed replay frames. */
  export class GhostTrack {
    readonly startLevel:number;
    readonly durationFrames:number;
    readonly sampleCount:number;
    private readonly samples:readonly TimelineMoment[];
    constructor(timeline:ReplayTimeline){
      if(!timeline||!Array.isArray(timeline.samples)||timeline.samples.length<2||
         !Number.isSafeInteger(timeline.frames)||timeline.frames<1){
        throw new Error('A ghost requires a verified, nonempty replay timeline.');
      }
      let previous=-1;
      this.samples=timeline.samples.map(sample=>{
        if(!Number.isSafeInteger(sample.frame)||sample.frame<0||sample.frame>timeline.frames||
           sample.frame<=previous||!Number.isFinite(sample.x)||!Number.isFinite(sample.y)||
           ![0,1,2].includes(sample.reality)||!Number.isSafeInteger(sample.segment)){
          throw new Error('Ghost timeline contains an invalid or unordered frame.');
        }
        previous=sample.frame;
        return {...sample};
      });
      if(this.samples[0].frame!==0||this.samples[this.samples.length-1].frame!==timeline.frames){
        throw new Error('Ghost timeline must cover the entire recorded duration.');
      }
      this.startLevel=timeline.startRoom;
      this.durationFrames=timeline.frames;
      this.sampleCount=this.samples.length;
    }
    /** Binary search and interpolate, never crossing a death or room transition. */
    atFrame(frame:number):GhostPose|null {
      if(!Number.isFinite(frame)||frame<0||frame>this.durationFrames)return null;
      const target=Math.floor(frame);
      let low=0,high=this.samples.length-1;
      while(low<high){
        const mid=Math.floor((low+high)/2);
        if(this.samples[mid].frame<target)low=mid+1;
        else high=mid;
      }
      const after=this.samples[low],before=this.samples[Math.max(0,low-1)];
      if(after.frame===target||before.frame===target){
        const current=after.frame===target?after:before;
        return {frame:target,room:current.room,reality:current.reality,
          x:current.x,y:current.y,segment:current.segment,interpolated:false};
      }
      if(before.segment!==after.segment||before.room!==after.room){
        return {frame:target,room:before.room,reality:before.reality,
          x:before.x,y:before.y,segment:before.segment,interpolated:false};
      }
      const portion=(target-before.frame)/(after.frame-before.frame);
      return {frame:target,room:before.room,
        reality:portion>=.5?after.reality:before.reality,
        x:before.x+(after.x-before.x)*portion,
        y:before.y+(after.y-before.y)*portion,
        segment:before.segment,interpolated:true};
    }
    get progress():readonly TimelineMoment[]{return this.samples.map(point=>({...point}));}
  }

  /** Non-colliding companion drawing; does not interact with Game or Save. */
  export function renderGhost(
    context:CanvasRenderingContext2D,pose:GhostPose,
    currentRoom:number,currentReality:Reality,
    options:GhostVisualOptions={}
  ):boolean {
    if(!pose||pose.room!==currentRoom||!Number.isFinite(pose.x)||!Number.isFinite(pose.y)){
      return false;
    }
    const size=options.size??25,opacity=options.opacity??.45;
    if(!Number.isFinite(size)||size<8||size>100||
       !Number.isFinite(opacity)||opacity<0||opacity>1){
      throw new Error('Ghost visual properties are outside safe limits.');
    }
    const matching=pose.reality===currentReality;
    const color=['#57ddeb','#b59afa','#efc276'][pose.reality];
    context.save();
    try{
      context.globalAlpha=opacity*(matching?1:.35);
      context.lineWidth=matching?2:1;
      context.strokeStyle=color;
      context.fillStyle=color;
      context.setLineDash(matching?[]:[4,4]);
      context.strokeRect(pose.x-size/2,pose.y-size*1.25/2,size,size*1.25);
      if(matching)context.fillRect(pose.x-3,pose.y-3,6,6);
      context.setLineDash([]);
      if(options.showLabel!==false){
        context.textAlign='center';context.font='bold 10px monospace';
        context.fillText('GHOST',pose.x,pose.y-size*.75);
      }
    }finally{context.restore();}
    return true;
  }

  export type GhostOverlayOptions={
    getGame:()=>ReplayState;
    getMode:()=>string;
    showLabel?:boolean;
  };
  export class GhostOverlay {
    private track:GhostTrack|null=null;
    private enabled=false;
    constructor(private readonly options:GhostOverlayOptions){}
    get active(){return this.enabled&&this.track!==null;}
    get room(){return this.track?.startLevel??null;}
    attach(timeline:ReplayTimeline):void {
      this.track=new GhostTrack(timeline);this.enabled=true;
    }
    toggle():boolean {
      if(!this.track){this.enabled=false;return false;}
      this.enabled=!this.enabled;
      return this.enabled;
    }
    detach():void {this.track=null;this.enabled=false;}
    pose():GhostPose|null {
      if(!this.active||this.options.getMode()!=='play')return null;
      const game=this.options.getGame();
      if(game.level!==this.track!.startLevel)return null;
      const frame=Math.floor(game.roomElapsed/STEP);
      return this.track!.atFrame(frame);
    }
    draw(context:CanvasRenderingContext2D):boolean {
      const pose=this.pose();
      if(!pose)return false;
      const game=this.options.getGame();
      return renderGhost(context,pose,game.level,game.reality as Reality,
        {showLabel:this.options.showLabel});
    }
  }
}
