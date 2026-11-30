namespace SV {
  export type HeatmapEventKind='death'|'blocked'|'collect'|'relay'|'shift'|'jump'|'echo';
  export type HeatmapEventPoint={frame:number;x:number;y:number;reality:Reality;kind:HeatmapEventKind};
  export type HeatmapCell={
    reality:Reality;
    column:number;
    row:number;
    frames:number;
    share:number;
  };
  export type HeatmapSummary={
    format:'shiftverse-replay-heatmap';
    schema:1;
    room:number;
    frames:number;
    cellSize:number;
    gridColumns:number;
    gridRows:number;
    phaseFrames:[number,number,number];
    ignoredTransitionFrames:number;
    occupiedCells:number;
    peakFrames:number;
    cells:HeatmapCell[];
    events:HeatmapEventPoint[];
    fingerprint:string;
  };
  export type HeatmapOptions={cellSize?:number;maxEvents?:number};
  const allowedHeatmapEvents:HeatmapEventKind[]=['death','blocked','collect','relay','shift','jump','echo'];
  const heatmapColor=['#53e8f4','#bba1ff','#ffcb75'] as const;
  function heatmapConfig(options:HeatmapOptions){
    const cellSize=options.cellSize??24,maxEvents=options.maxEvents??1200;
    if(!Number.isSafeInteger(cellSize)||cellSize<12||cellSize>96||W%cellSize!==0||
       !Number.isSafeInteger(maxEvents)||maxEvents<0||maxEvents>12000){
      throw new Error('Invalid heatmap cell size or event capacity.');
    }
    return {cellSize,maxEvents};
  }
  export class HeatmapBuilder {
    private readonly player:ReplayPlayer;
    private readonly cellSize:number;
    private readonly maxEvents:number;
    private readonly columns:number;
    private readonly rows:number;
    private readonly counts:[Uint32Array,Uint32Array,Uint32Array];
    private readonly phases:[number,number,number]=[0,0,0];
    private readonly markers:HeatmapEventPoint[]=[];
    private ignored=0;
    private previousDeaths=0;
    constructor(tape:ReplayTape,game:TimelineGame,options:HeatmapOptions={}){
      const config=heatmapConfig(options);
      this.cellSize=config.cellSize;this.maxEvents=config.maxEvents;
      this.columns=Math.ceil(W/this.cellSize);this.rows=Math.ceil(H/this.cellSize);
      if(this.columns*this.rows*3>13000)throw new Error('Heatmap grid is too fine for safe analysis.');
      this.counts=[new Uint32Array(this.columns*this.rows),
        new Uint32Array(this.columns*this.rows),new Uint32Array(this.columns*this.rows)];
      this.player=new ReplayPlayer(tape,game);
      this.previousDeaths=game.deaths;
    }
    get position(){return this.player.position;}
    get totalFrames(){return this.player.tape.frameCount;}
    get complete(){return this.player.complete;}
    private noteEvent(kind:HeatmapEventKind,frame:number,x:number,y:number,reality:Reality){
      if(this.markers.length>=this.maxEvents)return;
      if(!allowedHeatmapEvents.includes(kind))return;
      this.markers.push({frame,x,y,reality,kind});
    }
    advance(frames:number):number {
      if(!Number.isSafeInteger(frames)||frames<0||frames>24000){
        throw new Error('Invalid heatmap analysis batch.');
      }
      let moved=0;
      while(moved<frames&&!this.player.complete){
        const state=this.player.game as TimelineGame;
        const priorX=state.p.x+state.p.w/2,priorY=state.p.y+state.p.h/2;
        const priorReality=state.reality as Reality;
        this.player.next();moved++;
        const current=this.player.game as TimelineGame;
        const frame=this.player.position;
        const x=current.p.x+current.p.w/2,y=current.p.y+current.p.h/2;
        const phase=current.reality as Reality;
        if(current.level!==this.player.tape.startLevel){
          this.ignored++;
          continue;
        }
        if(!Number.isFinite(x)||!Number.isFinite(y) ){
          throw new Error('Heatmap observed a corrupt simulation position.');
        }
        const column=Math.max(0,Math.min(this.columns-1,Math.floor(x/this.cellSize)));
        const row=Math.max(0,Math.min(this.rows-1,Math.floor(y/this.cellSize)));
        this.counts[phase][row*this.columns+column]++;
        this.phases[phase]++;
        const changedDeaths=current.deaths-this.previousDeaths;
        if(changedDeaths<0)throw new Error('Heatmap fault counter moved backwards.');
        if(changedDeaths){
          for(let i=0;i<changedDeaths;i++){
            // Death resets position in the same frame; mark the prior position.
            this.noteEvent('death',frame,priorX,priorY,priorReality);
          }
        }
        this.previousDeaths=current.deaths;
        const event=typeof current.event==='string'?current.event:'';
        if(event==='collect'||event==='relay'||event==='shift'||event==='blocked'||event==='jump'){
          this.noteEvent(event,frame,x,y,phase);
        }else if(event.startsWith('echo-')){
          this.noteEvent('echo',frame,x,y,phase);
        }
      }
      return moved;
    }
    finish():HeatmapSummary {
      if(!this.complete)throw new Error('Heatmap cannot be finalized before replay verification.');
      this.player.verify();
      const cells:HeatmapCell[]=[];
      let peakFrames=0;
      for(let reality=0;reality<3;reality++){
        const phase=reality as Reality,values=this.counts[phase],denominator=Math.max(1,this.phases[phase]);
        for(let i=0;i<values.length;i++){
          const frames=values[i];
          if(!frames)continue;
          peakFrames=Math.max(peakFrames,frames);
          cells.push({reality:phase,column:i%this.columns,row:Math.floor(i/this.columns),
            frames,share:Math.round(frames*100000/denominator)/1000});
        }
      }
      return {
        format:'shiftverse-replay-heatmap',schema:1,room:this.player.tape.startLevel,
        frames:this.totalFrames,cellSize:this.cellSize,
        gridColumns:this.columns,gridRows:this.rows,
        phaseFrames:[...this.phases],ignoredTransitionFrames:this.ignored,
        occupiedCells:cells.length,peakFrames,cells,
        events:this.markers.map(marker=>({...marker})),
        fingerprint:replayHash(this.player.game)
      };
    }
  }
  export function buildReplayHeatmap(raw:string,roomCount:number,
    createGame:(room:number)=>TimelineGame,options:HeatmapOptions={}):HeatmapSummary {
    const tape=parseReplay(raw,roomCount);
    const builder=new HeatmapBuilder(tape,createGame(tape.startLevel),options);
    while(!builder.complete)builder.advance(1200);
    return builder.finish();
  }
  export async function buildReplayHeatmapCooperatively(
    raw:string,roomCount:number,createGame:(room:number)=>TimelineGame,
    options:HeatmapOptions={},
    progress:(frame:number,total:number)=>void=()=>{},
    cancelled:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
  ):Promise<HeatmapSummary>{
    const tape=parseReplay(raw,roomCount);
    const builder=new HeatmapBuilder(tape,createGame(tape.startLevel),options);
    while(!builder.complete){
      if(cancelled())throw new Error('Heatmap analysis cancelled.');
      builder.advance(240);
      progress(builder.position,builder.totalFrames);
      if(!builder.complete)await yieldControl();
    }
    if(cancelled())throw new Error('Heatmap analysis cancelled.');
    return builder.finish();
  }
  export function describeReplayHeatmap(heatmap:HeatmapSummary):string {
    const hot=heatmap.cells.slice().sort((a,b)=>b.frames-a.frames).slice(0,5);
    const phaseSummary=heatmap.phaseFrames.map((frames,i)=>{
      const percent=Math.round(frames*1000/heatmap.frames)/10;
      return `${['Prime','Inverse','Chrono'][i]}: ${frames} frames (${percent}%)`;
    });
    const eventText=allowedHeatmapEvents.map(kind=>{
      const count=heatmap.events.filter(event=>event.kind===kind).length;
      return `${kind}: ${count}`;
    }).join(', ');
    return [
      `Replay occupancy map · room ${heatmap.room+1}, ${heatmap.frames} frames`,
      ...phaseSummary,
      `${heatmap.occupiedCells} visited grid cells, ${heatmap.cellSize}px grid`,
      `Observed event markers (capped): ${eventText}`,
      ...hot.map((point,i)=>`Hotspot ${i+1}: ${['Prime','Inverse','Chrono'][point.reality]}, grid ${point.column},${point.row}, ${point.frames} frames`),
      heatmap.ignoredTransitionFrames?
        `${heatmap.ignoredTransitionFrames} transition frame(s) excluded from room position data.`:'',
      'Note: This map measures observed occupancy, not a route recommendation or safe path.'
    ].filter(Boolean).join('\n');
  }
  export function drawReplayHeatmap(context:CanvasRenderingContext2D,
    heatmap:HeatmapSummary,reality:Reality,options:{contrast?:boolean}={}):void {
    if(![0,1,2].includes(reality))throw new Error('Invalid selected heatmap reality.');
    if(heatmap.format!=='shiftverse-replay-heatmap'||heatmap.schema!==1||
      !Number.isSafeInteger(heatmap.gridColumns)||!Number.isSafeInteger(heatmap.gridRows)||
      !Number.isSafeInteger(heatmap.cellSize)||heatmap.occupiedCells!==heatmap.cells.length){
      throw new Error('Heatmap summary is malformed.');
    }
    const scaleX=context.canvas.width/W,scaleY=context.canvas.height/H;
    const max=Math.max(1,...heatmap.cells.filter(cell=>cell.reality===reality).map(cell=>cell.frames));
    context.save();
    try{
      context.fillStyle=options.contrast?'#000':'#081525';
      context.fillRect(0,0,context.canvas.width,context.canvas.height);
      const tint=heatmapColor[reality];
      for(const cell of heatmap.cells){
        if(cell.reality!==reality)continue;
        context.globalAlpha=.15+.8*Math.sqrt(cell.frames/max);
        context.fillStyle=options.contrast?'#fff':tint;
        context.fillRect(cell.column*heatmap.cellSize*scaleX,cell.row*heatmap.cellSize*scaleY,
          heatmap.cellSize*scaleX,heatmap.cellSize*scaleY);
      }
      context.globalAlpha=1;
      context.lineWidth=2;
      for(const event of heatmap.events){
        if(event.reality!==reality)continue;
        context.strokeStyle=event.kind==='death'?'#ff5b77':
          event.kind==='blocked'?'#ffb86a':'#a2ffdf';
        const px=event.x*scaleX,py=event.y*scaleY;
        context.beginPath();context.arc(px,py,4,0,Math.PI*2);context.stroke();
      }
      context.fillStyle='#fff';context.font='bold 14px system-ui';
      context.fillText(`${['PRIME','INVERSE','CHRONO'][reality]} · OBSERVED ROUTE DENSITY`,12,23);
    }finally{context.restore();}
  }
}
