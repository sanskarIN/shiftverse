namespace SV {
  export type PlaybackSpeed=.25|.5|1|2|4;
  export type PlaybackSnapshot={
    frame:number;
    total:number;
    seconds:number;
    duration:number;
    percent:number;
    complete:boolean;
    playing:boolean;
    speed:PlaybackSpeed;
    room:number;
    reality:Reality;
    x:number;
    y:number;
    deaths:number;
    shifts:number;
    checksum:string;
  };
  export type PlaybackRoomGame=TimelineGame&{
    room?:Room;
    gateOpen?:(gate:Gate)=>boolean;
  };
  export class PlaybackSession {
    private player:ReplayPlayer;
    private running=false;
    private speedValue:PlaybackSpeed=1;
    private frameAccumulator=0;
    constructor(readonly tape:ReplayTape,
      private readonly factory:(room:number)=>PlaybackRoomGame){
      this.player=this.createPlayer();
    }
    private createPlayer():ReplayPlayer {
      const game=this.factory(this.tape.startLevel);
      return new ReplayPlayer(this.tape,game);
    }
    get game():PlaybackRoomGame{return this.player.game as PlaybackRoomGame;}
    get position():number{return this.player.position;}
    get totalFrames():number{return this.tape.frameCount;}
    get playing():boolean{return this.running;}
    get speed():PlaybackSpeed{return this.speedValue;}
    setSpeed(value:number):void {
      if(![.25,.5,1,2,4].includes(value))throw new Error('Unsupported playback speed.');
      this.speedValue=value as PlaybackSpeed;
    }
    play():void {
      if(this.player.complete){this.running=false;return;}
      this.running=true;
    }
    pause():void {this.running=false;this.frameAccumulator=0;}
    reset():void {
      this.pause();this.player=this.createPlayer();
    }
    stepFrames(frames:number):number {
      if(!Number.isSafeInteger(frames)||frames<0||frames>REPLAY_MAX_FRAMES){
        throw new Error('Invalid requested playback step count.');
      }
      const moved=this.player.advance(frames);
      if(this.player.complete)this.pause();
      return moved;
    }
    /**
     * Accumulate display time separately from deterministic simulation time.
     * A background tab cannot fast-forward minutes of input on resumption.
     */
    update(elapsedSeconds:number):number {
      if(!this.running)return 0;
      if(!Number.isFinite(elapsedSeconds)||elapsedSeconds<0){
        throw new Error('Playback frame time must be finite and non-negative.');
      }
      this.frameAccumulator+=Math.min(elapsedSeconds,.1)*this.speedValue/STEP;
      const frames=Math.min(120,Math.floor(this.frameAccumulator));
      this.frameAccumulator-=frames;
      return this.stepFrames(frames);
    }
    /** Synchronous seek is intentionally limited to modest jumps. */
    seek(frame:number):void {
      if(!Number.isSafeInteger(frame)||frame<0||frame>this.totalFrames){
        throw new Error('Playback seek position is out of bounds.');
      }
      const distance=frame<this.player.position?frame:frame-this.player.position;
      if(distance>24000)throw new Error('Large playback jumps require cooperative seek.');
      this.pause();
      if(frame<this.player.position)this.player=this.createPlayer();
      this.stepFrames(frame-this.player.position);
    }
    /**
     * Yield while seeking and allow cancellation before changing the active
     * playback cursor. A cancelled request preserves the previous position.
     */
    async seekCooperatively(frame:number,
      onProgress:(position:number,total:number)=>void=()=>{},
      shouldCancel:()=>boolean=()=>false,
      yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
    ):Promise<void> {
      if(!Number.isSafeInteger(frame)||frame<0||frame>this.totalFrames){
        throw new Error('Playback seek position is out of bounds.');
      }
      this.pause();
      const original=this.player;
      // Rebuilding through bounded batches avoids a synchronous replay of
      // potentially hundreds of thousands of frames on the UI thread.
      let work=this.createPlayer();
      try{
        while(work.position<frame){
          if(shouldCancel())throw new Error('Playback seek cancelled.');
          work.advance(Math.min(240,frame-work.position));
          onProgress(work.position,frame);
          if(work.position<frame)await yieldControl();
        }
        if(shouldCancel())throw new Error('Playback seek cancelled.');
        this.player=work;
      }catch(error){
        this.player=original;
        throw error;
      }
    }
    snapshot():PlaybackSnapshot {
      const g=this.game;
      return {
        frame:this.position,total:this.totalFrames,seconds:this.position*STEP,
        duration:this.totalFrames*STEP,
        percent:Math.round(this.position*10000/this.totalFrames)/100,
        complete:this.position===this.totalFrames,playing:this.running,speed:this.speedValue,
        room:g.level,reality:g.reality as Reality,x:g.p.x+g.p.w/2,y:g.p.y+g.p.h/2,
        deaths:g.deaths,shifts:g.shifts,checksum:replayHash(g)
      };
    }
  }
  export type PlaybackCanvasOptions={contrast?:boolean;displayGrid?:boolean};
  const playbackPalette=['#53e8f4','#c2a0ff','#ffca70'];
  /**
   * Simplified but geometrically faithful replay scene. This draws *only*
   * into the theatre canvas; rendering has no impact on collision or saves.
   */
  export function paintPlaybackScene(
    ctx:CanvasRenderingContext2D,game:PlaybackRoomGame,
    options:PlaybackCanvasOptions={}
  ):void {
    const room=game.room;
    if(!room)throw new Error('Replay preview requires room geometry.');
    ctx.save();
    try{
      const dark=options.contrast===true,phase=game.reality as Reality;
      const color=playbackPalette[phase]??playbackPalette[0];
      ctx.fillStyle=dark?'#000':'#081525';ctx.fillRect(0,0,W,H);
      if(options.displayGrid&&!dark){
        ctx.strokeStyle='#33506a';ctx.lineWidth=.7;
        for(let x=0;x<=W;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
        for(let y=0;y<=H;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
      }
      for(const solid of room.solids){
        const activeHere=solid.mask===undefined||((solid.mask&(1<<phase))!==0);
        ctx.globalAlpha=activeHere?1:.24;
        ctx.fillStyle=dark?'#fff':'#304e62';ctx.fillRect(solid.x,solid.y,solid.w,solid.h);
        ctx.strokeStyle=activeHere?color:'#566070';ctx.lineWidth=1;
        ctx.strokeRect(solid.x,solid.y,solid.w,solid.h);
      }
      ctx.globalAlpha=1;
      for(const hazard of room.hazards){
        const activeHere=hazard.mask===undefined||((hazard.mask&(1<<phase))!==0);
        if(!activeHere)continue;
        ctx.fillStyle=dark?'#fff':'#fd546a';ctx.fillRect(hazard.x,hazard.y,hazard.w,hazard.h);
      }
      for(const machine of room.machines){
        const wave=.5-.5*Math.cos(Math.PI*2*(game.clock/machine.period+machine.phase));
        const delta=machine.distance*wave;
        const x=machine.x+(machine.axis==='x'?delta:0);
        const y=machine.y+(machine.axis==='y'?delta:0);
        ctx.fillStyle=machine.kind==='laser'?'#fd546a':'#7793a9';
        ctx.fillRect(x,y,machine.w,machine.h);
      }
      for(const gate of room.gates??[]){
        const open=game.gateOpen?.(gate)??game.relays.has(gate.relay);
        if(open){ctx.strokeStyle='#8fffe1';ctx.lineWidth=2;ctx.strokeRect(gate.x,gate.y,gate.w,gate.h);}
        else{ctx.fillStyle=dark?'#eee':'#547b90';ctx.fillRect(gate.x,gate.y,gate.w,gate.h);}
      }
      for(const plate of room.plates??[]){
        ctx.strokeStyle=playbackPalette[plate.reality];ctx.lineWidth=3;
        ctx.strokeRect(plate.x,plate.y,plate.w,plate.h);
      }
      room.shards.forEach((shard,i)=>{
        if(game.collected.has(i))return;
        const matching=shard.reality===phase;
        ctx.globalAlpha=matching?1:.25;
        ctx.fillStyle=playbackPalette[shard.reality];
        ctx.beginPath();ctx.arc(shard.x,shard.y,9,0,Math.PI*2);ctx.fill();
      });
      ctx.globalAlpha=1;
      for(const relay of room.relays??[]){
        ctx.strokeStyle=playbackPalette[relay.reality];ctx.lineWidth=2;
        ctx.beginPath();ctx.arc(relay.x,relay.y,13,0,Math.PI*2);ctx.stroke();
        if(game.relays.has(relay.id)){
          ctx.fillStyle='#9bffe2';ctx.fillRect(relay.x-4,relay.y-4,8,8);
        }
      }
      ctx.fillStyle=game.status==='won'?'#4ff3bc':'#5a8295';
      ctx.fillRect(room.exit.x,room.exit.y,room.exit.w,room.exit.h);
      if(game.echo){
        const b=game.echo.body;ctx.globalAlpha=.4;
        ctx.fillStyle=playbackPalette[game.echo.reality];ctx.fillRect(b.x,b.y,b.w,b.h);
        ctx.globalAlpha=1;
      }
      ctx.fillStyle=color;ctx.fillRect(game.p.x,game.p.y,game.p.w,game.p.h);
      ctx.strokeStyle=dark?'#000':'#edfaff';ctx.lineWidth=2;
      ctx.strokeRect(game.p.x,game.p.y,game.p.w,game.p.h);
      ctx.fillStyle='#fff';ctx.textAlign='left';ctx.font='bold 14px system-ui';
      ctx.fillText(`${room.name} · ${['PRIME','INVERSE','CHRONO'][phase]}`,20,26);
    }finally{ctx.restore();}
  }
  export type ReplayTheatreOptions={
    roomCount:number;
    createGame:(level:number)=>PlaybackRoomGame;
    getMode:()=>string;
  };
  export type ReplayTheatreControl={
    load(raw:string):Promise<void>;
    dispose():void;
    readonly snapshot:PlaybackSnapshot|null;
  };
  export function installReplayTheatre(parent:HTMLElement,options:ReplayTheatreOptions):ReplayTheatreControl {
    const root=document.createElement('details');root.className='replay-theatre';
    const label=document.createElement('summary');label.textContent='Replay theatre · inspect controls frame by frame';
    const introduction=document.createElement('p');
    introduction.textContent='Inspect an independently simulated replay. Playback never controls your active game.';
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;
    canvas.setAttribute('role','img');canvas.setAttribute('aria-label','Recorded gameplay scene in the selected reality');
    const actions=document.createElement('div');actions.className='actions';
    const toggle=document.createElement('button');toggle.type='button';toggle.textContent='Play replay';
    const step=document.createElement('button');step.type='button';step.textContent='Step 1 frame';
    const restart=document.createElement('button');restart.type='button';restart.textContent='Rewind replay';
    const speed=document.createElement('select');
    speed.setAttribute('aria-label','Replay playback speed');
    for(const choice of [.25,.5,1,2,4]){
      const option=document.createElement('option');option.value=String(choice);option.textContent=`${choice}× speed`;
      if(choice===1)option.selected=true;speed.appendChild(option);
    }
    const range=document.createElement('input');range.type='range';range.min='0';range.max='1';range.value='0';
    range.setAttribute('aria-label','Seek replay frame');range.style.width='100%';
    const output=document.createElement('p');output.setAttribute('role','status');output.setAttribute('aria-live','polite');
    const caption=document.createElement('p');caption.className='replay-theatre-caption';
    const style=document.createElement('style');
    style.textContent=[
      '.replay-theatre{border-top:1px solid #37586b;padding:9px 0;margin-top:9px}',
      '.replay-theatre summary{cursor:pointer;font-weight:700}',
      '.replay-theatre canvas{max-width:100%;height:auto;background:#081525;border:1px solid #456b88;border-radius:5px}',
      '.replay-theatre .actions{justify-content:flex-start}',
      '.replay-theatre .actions button,.replay-theatre select{min-height:36px;font-size:12px;padding:6px}',
      '.replay-theatre-caption{font-variant-numeric:tabular-nums;color:#d9e9fc}'
    ].join('');
    actions.append(toggle,step,restart,speed);
    root.append(label,introduction,canvas,actions,range,caption,output,style);
    parent.appendChild(root);
    let session:PlaybackSession|null=null;
    let disposed=false,lastTime=0,animation=0,seekGeneration=0,loadGeneration=0;
    const ctx=canvas.getContext('2d');
    const draw=()=>{
      if(!session||!ctx)return;
      paintPlaybackScene(ctx,session.game);
      const state=session.snapshot();
      range.value=String(state.frame);range.max=String(state.total);
      toggle.textContent=state.playing?'Pause replay':'Play replay';
      caption.textContent=`Frame ${state.frame}/${state.total} · ${state.seconds.toFixed(2)}s · ${['Prime','Inverse','Chrono'][state.reality]} · ${state.deaths} faults`;
    };
    const loop=(timestamp:number)=>{
      if(disposed)return;
      animation=0;
      if(root.open&&session&&session.playing){
        try{session.update(lastTime?Math.min((timestamp-lastTime)/1000,.1):0);}
        catch(error){session.pause();output.textContent=error instanceof Error?error.message:'Replay playback failed.';}
        draw();
      }
      lastTime=timestamp;
      if(session?.playing&&root.open)animation=window.requestAnimationFrame(loop);
      else session?.pause();
    };
    const schedule=()=>{
      if(!disposed&&!animation)animation=window.requestAnimationFrame(loop);
    };
    toggle.onclick=()=>{
      if(!session)return;
      if(session.playing)session.pause();else {session.play();lastTime=0;schedule();}
      draw();
    };
    step.onclick=()=>{
      if(!session)return;
      try{session.pause();session.stepFrames(1);draw();}
      catch(error){output.textContent=error instanceof Error?error.message:'Unable to step the replay.';}
    };
    restart.onclick=()=>{
      if(!session)return;
      session.reset();draw();
    };
    speed.onchange=()=>{
      if(!session)return;
      try{session.setSpeed(Number(speed.value));draw();}
      catch(error){output.textContent=error instanceof Error?error.message:'Invalid playback speed.';}
    };
    range.oninput=async()=>{
      if(!session)return;
      const generation=++seekGeneration,target=Number(range.value);
      try{
        await session.seekCooperatively(target,()=>{},()=>generation!==seekGeneration||disposed);
        if(generation===seekGeneration)draw();
      }catch(error){
        if(generation===seekGeneration){
          output.textContent=error instanceof Error?error.message:'Unable to seek in replay.';
          draw();
        }
      }
    };
    return {
      get snapshot(){return session?.snapshot()??null;},
      async load(raw){
        if(disposed)throw new Error('Replay theatre is closed.');
        const generation=++loadGeneration;
        ++seekGeneration;
        output.textContent='Checking replay before playback…';
        const tape=parseReplay(raw,options.roomCount);
        await verifyReplayCooperatively(raw,options.roomCount,options.createGame,()=>{},
          ()=>disposed||generation!==loadGeneration);
        if(disposed||generation!==loadGeneration)return;
        session=new PlaybackSession(tape,options.createGame);
        session.setSpeed(Number(speed.value));root.open=true;
        output.textContent='Replay verified. Use Play, Step, Rewind or the frame slider.';
        draw();
      },
      dispose(){
        if(disposed)return;
        disposed=true;++seekGeneration;++loadGeneration;session?.pause();
        if(animation)window.cancelAnimationFrame(animation);
        toggle.onclick=null;step.onclick=null;restart.onclick=null;speed.onchange=null;range.oninput=null;
        root.remove();
      }
    };
  }
}
