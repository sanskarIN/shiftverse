namespace SV {
  export type TimelineMoment = {
    frame:number;
    room:number;
    reality:Reality;
    x:number;
    y:number;
    event?:string;
    segment:number;
  };
  export type TimelineCounts={
    shift:number; collect:number; relay:number; death:number;
    jump:number; blocked:number; echo:number; next:number; win:number;
  };
  export type ReplayTimeline={
    startRoom:number;
    endRoom:number;
    duration:number;
    frames:number;
    phaseFrames:[number,number,number];
    playerTravel:number;
    counters:TimelineCounts;
    samples:TimelineMoment[];
    events:TimelineMoment[];
    fingerprint:string;
  };
  export type TimelineOptions={maxSamples?:number;maxEvents?:number};
  export type TimelineGame=ReplayState & {event?:string};
  const timelineColors=['#53e8f4','#c2a0ff','#ffca70'] as const;
  const timelineWhitelisted=['shift','collect','relay','death','jump','blocked',
    'echo-set','echo-clear','echo-blocked','echo-airborne','next','win'] as const;
  const timelineEvent=(value:unknown):string=>
    typeof value==='string'&&timelineWhitelisted.some(label=>label===value)?value:'';
  function timelineOptions(options:TimelineOptions){
    const maxSamples=options.maxSamples??700,maxEvents=options.maxEvents??2048;
    if(!Number.isSafeInteger(maxSamples)||maxSamples<16||maxSamples>8000||
       !Number.isSafeInteger(maxEvents)||maxEvents<16||maxEvents>8000){
      throw new Error('Replay timeline sample and event limits must be integers between 16 and 8000.');
    }
    return {maxSamples,maxEvents};
  }

  /** A replay renderer that never reads or writes the live player game. */
  export class TimelineBuilder {
    private readonly replay:ReplayPlayer;
    private readonly stride:number;
    private readonly maxEvents:number;
    private readonly sampled:TimelineMoment[]=[];
    private readonly marked:TimelineMoment[]=[];
    private readonly counters:TimelineCounts={
      shift:0,collect:0,relay:0,death:0,jump:0,blocked:0,echo:0,next:0,win:0
    };
    private readonly phases:[number,number,number]=[0,0,0];
    private readonly startRoom:number;
    private distance=0;
    private segment=0;
    private previous:TimelineMoment|null=null;
    constructor(tape:ReplayTape,game:TimelineGame,options:TimelineOptions={}){
      const limits=timelineOptions(options);
      this.replay=new ReplayPlayer(tape,game);
      this.stride=Math.max(1,Math.ceil(tape.frameCount/limits.maxSamples));
      this.maxEvents=limits.maxEvents;
      this.startRoom=tape.startLevel;
      this.sampled.push(this.moment(''));
      this.previous=this.sampled[0];
    }
    get position(){return this.replay.position;}
    get complete(){return this.replay.complete;}
    get totalFrames(){return this.replay.tape.frameCount;}
    private moment(event:string):TimelineMoment {
      const game=this.replay.game;
      return {frame:this.replay.position,room:game.level,reality:game.reality as Reality,
        x:game.p.x+game.p.w/2,y:game.p.y+game.p.h/2,segment:this.segment,...(event?{event}:{})};
    }
    /** Bounded incremental work permits smooth verification on low-end devices. */
    advance(frames:number):number {
      if(!Number.isSafeInteger(frames)||frames<0||frames>24000){
        throw new Error('Invalid timeline advance count.');
      }
      let moved=0;
      while(moved<frames&&this.replay.next()){
        moved++;
        const game=this.replay.game as TimelineGame;
        const event=timelineEvent(game.event);
        if(event==='death'||event==='next'||event==='win')this.segment++;
        const current=this.moment(event);
        const prior=this.previous;
        if(prior&&event!=='death'&&event!=='next'&&prior.room===current.room){
          const dx=current.x-prior.x,dy=current.y-prior.y;
          this.distance+=Math.hypot(dx,dy);
        }
        this.previous=current;
        this.phases[current.reality]++;
        if(event){
          if(event==='shift')this.counters.shift++;
          else if(event==='collect')this.counters.collect++;
          else if(event==='relay')this.counters.relay++;
          else if(event==='death')this.counters.death++;
          else if(event==='jump')this.counters.jump++;
          else if(event==='blocked')this.counters.blocked++;
          else if(event==='next')this.counters.next++;
          else if(event==='win')this.counters.win++;
          else if(event.startsWith('echo-'))this.counters.echo++;
          if(this.marked.length<this.maxEvents)this.marked.push(current);
        }
        if(this.replay.position%this.stride===0||this.replay.complete||event==='death'||event==='next'||event==='win'){
          this.sampled.push(current);
        }
      }
      return moved;
    }
    finish():ReplayTimeline {
      this.replay.verify();
      const game=this.replay.game;
      const samples=this.sampled.map(point=>({...point}));
      return {
        startRoom:this.startRoom,endRoom:game.level,
        duration:this.replay.position*STEP,frames:this.replay.position,
        phaseFrames:[...this.phases],playerTravel:Math.round(this.distance),
        counters:{...this.counters},samples,events:this.marked.map(event=>({...event})),
        fingerprint:replayHash(game)
      };
    }
  }

  export function makeReplayTimeline(
    raw:string,roomCount:number,createGame:(level:number)=>TimelineGame,
    options:TimelineOptions={}
  ):ReplayTimeline {
    const tape=parseReplay(raw,roomCount);
    const timeline=new TimelineBuilder(tape,createGame(tape.startLevel),options);
    while(!timeline.complete)timeline.advance(500);
    return timeline.finish();
  }

  /** Cooperative browser variant: no long blocking replay loops. */
  export async function makeReplayTimelineCooperatively(
    raw:string,roomCount:number,createGame:(level:number)=>TimelineGame,
    onProgress:(done:number,total:number)=>void=()=>{},
    shouldCancel:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0)),
    options:TimelineOptions={}
  ):Promise<ReplayTimeline> {
    const tape=parseReplay(raw,roomCount);
    const timeline=new TimelineBuilder(tape,createGame(tape.startLevel),options);
    while(!timeline.complete){
      if(shouldCancel())throw new Error('Replay timeline cancelled.');
      timeline.advance(240);
      onProgress(timeline.position,tape.frameCount);
      if(!timeline.complete)await yieldControl();
    }
    return timeline.finish();
  }

  export function describeReplayTimeline(timeline:ReplayTimeline):string {
    const percentages=timeline.phaseFrames.map(count=>
      `${(count/timeline.frames*100).toFixed(1)}%`);
    return [
      `${timeline.duration.toFixed(2)}s across ${timeline.frames} verified simulation frames`,
      `Route: room ${timeline.startRoom+1} to ${timeline.endRoom+1}; ${timeline.playerTravel} pixels travelled`,
      `Time in phases: Prime ${percentages[0]}, Inverse ${percentages[1]}, Chrono ${percentages[2]}`,
      `Events: ${timeline.counters.shift} shifts, ${timeline.counters.collect} fragments, ${timeline.counters.relay} relays`,
      `${timeline.counters.death} deaths, ${timeline.counters.jump} jumps, ${timeline.counters.blocked} blocked shifts`,
      `Replay checksum: ${timeline.fingerprint}`
    ].join('\n');
  }

  export type TimelineRenderOptions={width?:number;height?:number;drawEvents?:boolean};
  /** Draw a phase-coloured travel diagram; no room art or level geometry implied. */
  export function drawReplayTimeline(
    context:CanvasRenderingContext2D,timeline:ReplayTimeline,options:TimelineRenderOptions={}
  ):void {
    const width=options.width??600,height=options.height??338;
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<100||height<70){
      throw new Error('Replay timeline needs positive display dimensions.');
    }
    const sx=width/W,sy=(height-28)/H;
    const project=(m:TimelineMoment)=>({x:m.x*sx,y:m.y*sy+23});
    context.save();
    try{
      context.clearRect(0,0,width,height);
      context.fillStyle='#071523';context.fillRect(0,0,width,height);
      context.strokeStyle='#ffffff18';context.lineWidth=1;
      for(let x=0;x<width;x+=Math.max(20,width/12)){
        context.beginPath();context.moveTo(x,24);context.lineTo(x,height);context.stroke();
      }
      for(let y=24;y<height;y+=Math.max(20,(height-24)/9)){
        context.beginPath();context.moveTo(0,y);context.lineTo(width,y);context.stroke();
      }
      context.fillStyle='#e9f3ff';context.font='bold 12px system-ui';
      context.fillText('RECORDED TRAVEL PATH  ·  NOT A COLLISION MAP',12,16);
      let previous:TimelineMoment|null=null;
      for(const point of timeline.samples){
        if(previous&&point.room===previous.room&&point.segment===previous.segment){
          const a=project(previous),b=project(point);
          context.lineWidth=2;
          context.strokeStyle=timelineColors[point.reality];
          context.beginPath();context.moveTo(a.x,a.y);context.lineTo(b.x,b.y);context.stroke();
        }
        previous=point;
      }
      if(options.drawEvents!==false){
        for(const event of timeline.events){
          const point=project(event);
          let mark='•';
          if(event.event==='death')mark='×';
          else if(event.event==='shift')mark='◇';
          else if(event.event==='collect')mark='◆';
          else if(event.event==='relay')mark='□';
          context.fillStyle=event.event==='death'?'#ff6170':timelineColors[event.reality];
          context.font='bold 15px system-ui';
          context.fillText(mark,point.x-4,point.y+3);
        }
      }
      const first=timeline.samples[0],last=timeline.samples[timeline.samples.length-1];
      if(first){
        const pos=project(first);context.fillStyle='#ffffff';
        context.beginPath();context.arc(pos.x,pos.y,4,0,2*Math.PI);context.fill();
      }
      if(last){
        const pos=project(last);context.strokeStyle='#ffffff';context.lineWidth=2;
        context.beginPath();context.arc(pos.x,pos.y,6,0,2*Math.PI);context.stroke();
      }
    }finally{context.restore();}
  }
}
