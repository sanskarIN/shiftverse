namespace SV {
  export type WorkshopSimulationState=ReplayState & {
    room:Room;
    event:string;
    grounded:boolean;
    cooldown:number;
    roomDeaths:number;
    roomShifts:number;
    roomElapsed:number;
    shifts:number;
    deaths:number;
    results:RoomResult[];
    complete:boolean;
    relays:Set<string>;
    collected:Set<number>;
    echo:Echo|null;
    gateOpen(gate:Gate):boolean;
    reset():void;
    restart():void;
  };
  export type WorkshopSandboxStage='ready'|'playing'|'won'|'disposed';
  export type WorkshopSandboxSummary={
    stage:WorkshopSandboxStage;
    elapsed:number;
    frames:number;
    shifts:number;
    deaths:number;
    collected:number;
    remaining:number;
    synchronized:number;
    outstanding:number;
    reality:Reality;
    event:string;
    gateStatus:{id:string;open:boolean}[];
    player:Rect;
  };
  export type WorkshopSandboxOptions={
    createGame:(index:number)=>WorkshopSimulationState;
    campaignSize:number;
    maxFrames?:number;
  };
  /**
   * Runs user-authored geometry on a disposable Game object. The canonical
   * global SV.rooms is NEVER modified, even for a single frame. This is
   * intentionally separate from the save/record system in browser.ts.
   */
  export class WorkshopSandbox {
    private live:WorkshopSimulationState|null;
    private readonly authored:Room;
    private stageValue:WorkshopSandboxStage='ready';
    private frameValue=0;
    private readonly maximum:number;
    private readonly make:(index:number)=>WorkshopSimulationState;
    private readonly finalIndex:number;
    constructor(room:Room,options:WorkshopSandboxOptions){
      const diagnosis=auditCampaign([room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
      if(diagnosis.errors)throw new Error(`Cannot playtest an invalid room: ${diagnosis.issues.find(x=>x.severity==='error')?.message??'unknown geometry error'}`);
      if(!Number.isSafeInteger(options.campaignSize)||options.campaignSize<1||options.campaignSize>100)throw new Error('Sandbox requires a valid campaign size.');
      this.maximum=options.maxFrames??120*60*20;
      if(!Number.isSafeInteger(this.maximum)||this.maximum<120||this.maximum>120*60*60)throw new Error('Sandbox frame limit must be between 1 and 60 minutes.');
      this.authored=copyWorkshopRoom(room);
      this.make=options.createGame;
      this.finalIndex=options.campaignSize-1;
      this.live=this.build();
    }
    private build():WorkshopSimulationState {
      const state=this.make(this.finalIndex);
      if(state.level!==this.finalIndex||typeof state.step!=='function'||typeof state.reset!=='function'){
        throw new Error('Sandbox engine factory must return a real Game at the final campaign room.');
      }
      const authored=this.authored;
      Object.defineProperty(state,'room',{
        get:()=>authored,
        configurable:false,
        enumerable:false
      });
      state.reset();
      state.results=[];
      return state;
    }
    get stage():WorkshopSandboxStage{return this.stageValue;}
    get frames():number{return this.frameValue;}
    get game():WorkshopSimulationState|null{return this.live;}
    get room():Room{return copyWorkshopRoom(this.authored);}
    start():void {
      if(this.stageValue==='disposed')throw new Error('Sandbox has been disposed.');
      if(this.stageValue==='won')this.restart();
      this.stageValue='playing';
    }
    pause():void {
      if(this.stageValue==='disposed')throw new Error('Sandbox has been disposed.');
      if(this.stageValue==='playing')this.stageValue='ready';
    }
    restart():void {
      if(this.stageValue==='disposed')throw new Error('Sandbox has been disposed.');
      this.live=this.build();
      this.frameValue=0;
      this.stageValue='ready';
    }
    /** dt is forced to STEP; callers never supply variable frame timing. */
    step(input:Input={}):WorkshopSandboxSummary {
      if(this.stageValue!=='playing')return this.summary();
      const game=this.live!;
      if(this.frameValue>=this.maximum){this.pause();return this.summary();}
      const clean:Input={
        left:input.left===true,right:input.right===true,
        jump:input.jump===true,shift:input.shift===true,echo:input.echo===true
      };
      if(input.reality===0||input.reality===1||input.reality===2)clean.reality=input.reality;
      game.step(clean,STEP);
      this.frameValue++;
      if(game.status==='won')this.stageValue='won';
      return this.summary();
    }
    /**
     * A bounded batched step is useful for deterministic stress tests. Abort
     * checking belongs to the caller; the browser uses a small fixed budget.
     */
    advance(inputs:readonly Input[],limit=240):WorkshopSandboxSummary {
      if(!Number.isSafeInteger(limit)||limit<1||limit>1200)throw new Error('Invalid sandbox batch size.');
      if(inputs.length>limit)throw new Error('Sandbox batch exceeds the per-call budget.');
      let current=this.summary();
      for(const input of inputs){
        if(this.stageValue!=='playing')break;
        current=this.step(input);
      }
      return current;
    }
    summary():WorkshopSandboxSummary {
      const g=this.live;
      if(!g)throw new Error('Sandbox is disposed.');
      const relays=g.room.relays??[];
      return {stage:this.stageValue,elapsed:g.roomElapsed,frames:this.frameValue,
        shifts:g.roomShifts,deaths:g.roomDeaths,collected:g.collected.size,
        remaining:g.room.shards.length-g.collected.size,
        synchronized:g.relays.size,outstanding:relays.length-g.relays.size,
        reality:g.reality as Reality,event:g.event,gateStatus:(g.room.gates??[]).map(gate=>({id:gate.relay,open:g.gateOpen(gate)})),
        player:{...g.p}};
    }
    dispose():void {this.stageValue='disposed';this.live=null;}
  }
  export type WorkshopInputFrame={left:boolean;right:boolean;jump:boolean;shift:boolean;echo:boolean;reality?:Reality};
  /**
   * Workshop controls have their own key latch, avoiding conflicts with game
   * state or replay capture. Arrow keys are not consumed outside the workshop.
   */
  export class WorkshopInputDriver {
    private held=new Set<string>();
    private jumpEdge=false;
    private shiftEdge=false;
    private echoEdge=false;
    private selection:Reality|undefined;
    readonly keys:readonly string[]=['ArrowLeft','ArrowRight','KeyA','KeyD','ArrowUp','KeyW','Space','ShiftLeft','ShiftRight','KeyE','Digit1','Digit2','Digit3'];
    keyDown(code:string,repeat=false):boolean {
      if(!this.keys.includes(code))return false;
      if(!repeat){
        if(code==='ArrowUp'||code==='KeyW'||code==='Space')this.jumpEdge=true;
        if(code==='ShiftLeft'||code==='ShiftRight')this.shiftEdge=true;
        if(code==='KeyE')this.echoEdge=true;
        if(/^Digit[123]$/.test(code))this.selection=(Number(code.slice(5))-1) as Reality;
      }
      this.held.add(code);
      return true;
    }
    keyUp(code:string):boolean {return this.held.delete(code);}
    frame():WorkshopInputFrame {
      const input:WorkshopInputFrame={
        left:this.held.has('ArrowLeft')||this.held.has('KeyA'),
        right:this.held.has('ArrowRight')||this.held.has('KeyD'),
        jump:this.jumpEdge||this.held.has('ArrowUp')||this.held.has('KeyW')||this.held.has('Space'),
        shift:this.shiftEdge||this.held.has('ShiftLeft')||this.held.has('ShiftRight'),
        echo:this.echoEdge||this.held.has('KeyE'),
      };
      if(this.selection!==undefined)input.reality=this.selection;
      this.jumpEdge=false;this.shiftEdge=false;this.echoEdge=false;this.selection=undefined;
      return input;
    }
    reset():void {this.held.clear();this.jumpEdge=false;this.shiftEdge=false;this.echoEdge=false;this.selection=undefined;}
  }
}
