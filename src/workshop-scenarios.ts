namespace SV {
  export type WorkshopScriptDirection='left'|'right';
  export type WorkshopScriptPredicate=
    |{kind:'reality';value:Reality}
    |{kind:'x-at-least';value:number}
    |{kind:'x-at-most';value:number}
    |{kind:'y-at-least';value:number}
    |{kind:'y-at-most';value:number}
    |{kind:'collected-at-least';value:number}
    |{kind:'relays-at-least';value:number}
    |{kind:'gate-open';id:string}
    |{kind:'completed'}
    |{kind:'faults-at-most';value:number}
    |{kind:'phase-echo'};
  export type WorkshopScriptAction=
    |{kind:'wait';frames:number}
    |{kind:'move';direction:WorkshopScriptDirection;frames:number}
    |{kind:'jump';frames?:number;direction?:WorkshopScriptDirection}
    |{kind:'shift';reality?:Reality}
    |{kind:'echo'}
    |{kind:'hold';input:Input;frames:number}
    |{kind:'repeat';times:number;actions:WorkshopScriptAction[]}
    |{kind:'until';predicate:WorkshopScriptPredicate;timeout:number;
      input:Input}
    |{kind:'assert';predicate:WorkshopScriptPredicate;message?:string}
    |{kind:'checkpoint';label:string};
  export type WorkshopScript={format:'shiftverse-workshop-script';schema:1;
    name:string;description:string;roomName?:string;actions:WorkshopScriptAction[]};
  export type WorkshopCompiledStep={kind:'input'|'assert'|'checkpoint'|'until';
    actionIndex:number;input?:Input;predicate?:WorkshopScriptPredicate;
    timeout?:number;label?:string};
  export type WorkshopCompiledScript={name:string;maxFrames:number;steps:WorkshopCompiledStep[];
    potentialFrames:number;checkpoints:number;assertions:number};
  export type WorkshopScriptCheck={index:number;frame:number;name:string;passed:boolean;detail:string};
  export type WorkshopScriptStatus='ready'|'running'|'passed'|'failed'|'stopped';
  export type WorkshopScriptReport={name:string;status:WorkshopScriptStatus;
    frames:number;time:number;steps:number;checks:WorkshopScriptCheck[];
    collected:number;relays:number;reality:Reality;position:Rect;
    faults:number;shifts:number;won:boolean;message:string};
  const WS_SCRIPT_LIMIT=96*1024;
  const WS_SCRIPT_MAX_STEPS=10000;
  const WS_SCRIPT_MAX_FRAMES=120*60*20;
  const wsScriptInt=(value:unknown,min:number,max:number)=>
    typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
  const wsScriptName=(value:unknown,max:number)=>typeof value==='string'&&
    value.trim().length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
  const wsScriptCopy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
  const wsScriptObject=(value:unknown):value is Record<string,unknown>=>value!==null&&
    typeof value==='object'&&!Array.isArray(value);
  function wsValidateInput(input:unknown):Input {
    if(!wsScriptObject(input))throw new Error('Script input frame must be an object.');
    const out:Input={};
    for(const [key,value] of Object.entries(input)){
      if(['left','right','jump','shift','echo'].includes(key)){
        if(typeof value!=='boolean')throw new Error(`Script input ${key} must be boolean.`);
        (out as Record<string,unknown>)[key]=value;
      }else if(key==='reality'){
        if(value!==0&&value!==1&&value!==2)throw new Error('Script target reality must be 0, 1 or 2.');
        out.reality=value;
      }else throw new Error(`Unknown script input control '${key}'.`);
    }
    if(out.left&&out.right)throw new Error('Script cannot hold left and right simultaneously.');
    return out;
  }
  export function validateWorkshopPredicate(predicate:unknown):WorkshopScriptPredicate {
    if(!wsScriptObject(predicate))throw new Error('Script condition must be an object.');
    const p=predicate as {kind?:string;value?:unknown;id?:unknown};
    if(p.kind==='reality'){
      if(p.value!==0&&p.value!==1&&p.value!==2)throw new Error('Reality condition is invalid.');
      return {kind:'reality',value:p.value};
    }
    if(['x-at-least','x-at-most','y-at-least','y-at-most'].includes(p.kind??'')){
      if(typeof p.value!=='number'||!Number.isFinite(p.value)||Math.abs(p.value)>2000){
        throw new Error('Coordinate threshold is invalid.');
      }
      return {kind:p.kind as 'x-at-least',value:p.value};
    }
    if(['collected-at-least','relays-at-least','faults-at-most'].includes(p.kind??'')){
      if(!wsScriptInt(p.value,0,240))throw new Error('Objective threshold is invalid.');
      return {kind:p.kind as 'collected-at-least',value:p.value as number};
    }
    if(p.kind==='gate-open'){
      if(!wsScriptName(p.id,48)||!/^[a-z][a-z0-9_-]*$/.test(p.id as string)){
        throw new Error('Gate condition requires a valid dependency identifier.');
      }
      return {kind:'gate-open',id:p.id as string};
    }
    if(p.kind==='completed'||p.kind==='phase-echo')return {kind:p.kind};
    throw new Error('Unknown script condition.');
  }
  export function workshopPredicateValue(predicate:WorkshopScriptPredicate,state:WorkshopSandboxSummary):boolean {
    switch(predicate.kind){
      case 'reality':return state.reality===predicate.value;
      case 'x-at-least':return state.player.x>=predicate.value;
      case 'x-at-most':return state.player.x<=predicate.value;
      case 'y-at-least':return state.player.y>=predicate.value;
      case 'y-at-most':return state.player.y<=predicate.value;
      case 'collected-at-least':return state.collected>=predicate.value;
      case 'relays-at-least':return state.synchronized>=predicate.value;
      case 'faults-at-most':return state.deaths<=predicate.value;
      case 'gate-open':return state.gateStatus.some(g=>g.id===predicate.id&&g.open);
      case 'completed':return state.stage==='won';
      case 'phase-echo':return state.event==='echo-set';
    }
  }
  export function validateWorkshopScript(raw:unknown):WorkshopScript {
    if(!wsScriptObject(raw))throw new Error('Workshop script must be a JSON object.');
    if(raw.format!=='shiftverse-workshop-script'||raw.schema!==1){
      throw new Error('Unsupported workshop script format or schema.');
    }
    if(!wsScriptName(raw.name,100))throw new Error('Workshop script needs a name.');
    if(typeof raw.description!=='string'||raw.description.length>1000||
      /[\u0000-\u001f\u007f]/.test(raw.description))throw new Error('Script description is invalid.');
    if(raw.roomName!==undefined&&!wsScriptName(raw.roomName,128))throw new Error('Script target room name is invalid.');
    if(!Array.isArray(raw.actions)||raw.actions.length<1||raw.actions.length>500){
      throw new Error('Script must contain 1–500 top-level actions.');
    }
    const copy=wsScriptCopy(raw as WorkshopScript);
    let total=0;
    const inspect=(actions:WorkshopScriptAction[],depth:number):void=>{
      if(depth>8)throw new Error('Script nesting depth exceeds eight.');
      for(const a of actions){
        if(++total>WS_SCRIPT_MAX_STEPS)throw new Error('Script contains too many nested instructions.');
        if(!wsScriptObject(a))throw new Error('Script actions must be objects.');
        switch(a.kind){
          case 'wait':case 'move':case 'hold':{
            if(!wsScriptInt(a.frames,1,WS_SCRIPT_MAX_FRAMES))throw new Error('Script frame count is invalid.');
            if(a.kind==='move'&&a.direction!=='left'&&a.direction!=='right')throw new Error('Unknown move direction.');
            if(a.kind==='hold')a.input=wsValidateInput(a.input);
            break;
          }
          case 'jump':{
            if(a.frames!==undefined&&!wsScriptInt(a.frames,1,WS_SCRIPT_MAX_FRAMES))throw new Error('Jump hold duration is invalid.');
            if(a.direction!==undefined&&a.direction!=='left'&&a.direction!=='right')throw new Error('Jump movement direction is invalid.');
            break;
          }
          case 'shift':{
            if(a.reality!==undefined&&a.reality!==0&&a.reality!==1&&a.reality!==2)throw new Error('Shift target reality is invalid.');
            break;
          }
          case 'echo':break;
          case 'repeat':{
            if(!wsScriptInt(a.times,1,100)||!Array.isArray(a.actions)||a.actions.length>200){
              throw new Error('Script repeat configuration is invalid.');
            }
            inspect(a.actions,depth+1);break;
          }
          case 'until':{
            if(!wsScriptInt(a.timeout,1,WS_SCRIPT_MAX_FRAMES))throw new Error('Until timeout is invalid.');
            a.predicate=validateWorkshopPredicate(a.predicate);
            a.input=wsValidateInput(a.input);
            break;
          }
          case 'assert':a.predicate=validateWorkshopPredicate(a.predicate);
            if(a.message!==undefined&&!wsScriptName(a.message,160))throw new Error('Assertion message is invalid.');
            break;
          case 'checkpoint':{
            if(!wsScriptName(a.label,90))throw new Error('Script checkpoint label is invalid.');
            break;
          }
          default:throw new Error('Unknown workshop script instruction.');
        }
      }
    };
    inspect(copy.actions,0);
    return copy;
  }
  export function workshopScriptBytes(text:string):number {
    let n=0;for(const symbol of text){const c=symbol.codePointAt(0)!;n+=c<128?1:c<2048?2:c<65536?3:4;}return n;
  }
  export function encodeWorkshopScript(script:WorkshopScript):string {
    const valid=validateWorkshopScript(script);
    const json=JSON.stringify(valid,null,2)+'\n';
    if(workshopScriptBytes(json)>WS_SCRIPT_LIMIT)throw new Error('Script exceeds the 96 KiB limit.');
    return json;
  }
  export function decodeWorkshopScript(raw:string):WorkshopScript {
    if(typeof raw!=='string'||!raw.length||workshopScriptBytes(raw)>WS_SCRIPT_LIMIT){
      throw new Error('Script is empty or larger than 96 KiB.');
    }
    let json:unknown;
    try{json=JSON.parse(raw);}catch{throw new Error('Workshop script file is not valid JSON.');}
    return validateWorkshopScript(json);
  }
  export function compileWorkshopScript(input:WorkshopScript):WorkshopCompiledScript {
    const script=validateWorkshopScript(input);
    const steps:WorkshopCompiledStep[]=[];
    let potentialFrames=0,assertions=0,checkpoints=0;
    const append=(item:WorkshopCompiledStep)=>{
      if(steps.length>=WS_SCRIPT_MAX_STEPS||potentialFrames>WS_SCRIPT_MAX_FRAMES){
        throw new Error('Compiled script exceeds the fixed instruction or frame budget.');
      }
      steps.push(item);
    };
    const emit=(frame:Input,index:number)=>{potentialFrames++;append({kind:'input',actionIndex:index,input:{...frame}});};
    const build=(actions:WorkshopScriptAction[],indexPrefix=0):void=>{
      for(const [index,command] of actions.entries()){
        const position=indexPrefix+index;
        switch(command.kind){
          case 'wait':for(let i=0;i<command.frames;i++)emit({},position);break;
          case 'move':for(let i=0;i<command.frames;i++)emit({[command.direction]:true},position);break;
          case 'jump':{
            const frames=command.frames??1;
            for(let i=0;i<frames;i++){
              emit({...command.direction?{[command.direction]:true}:{},jump:true},position);
            }
            emit({},position);break;
          }
          case 'shift':emit(command.reality!==undefined?{reality:command.reality}:{shift:true},position);
            emit({},position);break;
          case 'echo':emit({echo:true},position);emit({},position);break;
          case 'hold':for(let i=0;i<command.frames;i++)emit(command.input,position);break;
          case 'repeat':for(let i=0;i<command.times;i++)build(command.actions,position*100+i+1);break;
          case 'until':{
            potentialFrames+=command.timeout;
            append({kind:'until',actionIndex:position,timeout:command.timeout,
              input:command.input,predicate:command.predicate});break;
          }
          case 'assert':assertions++;
            append({kind:'assert',actionIndex:position,predicate:command.predicate,label:command.message});break;
          case 'checkpoint':checkpoints++;
            append({kind:'checkpoint',actionIndex:position,label:command.label});break;
        }
      }
    };
    build(script.actions);
    if(potentialFrames>WS_SCRIPT_MAX_FRAMES)throw new Error('Script potential runtime exceeds twenty minutes.');
    return {name:script.name,maxFrames:WS_SCRIPT_MAX_FRAMES,
      steps,potentialFrames,checkpoints,assertions};
  }
  /**
   * Executes checked scripts on detached sandbox state. A script being
   * syntactically valid is NOT evidence that its route wins the room; only
   * observed simulator completion is reported as a win.
   */
  export class WorkshopScriptRunner {
    private readonly sandboxValue:WorkshopSandbox;
    private readonly compiled:WorkshopCompiledScript;
    private readonly checksValue:WorkshopScriptCheck[]=[];
    private stageValue:WorkshopScriptStatus='ready';
    private pointer=0;
    private frames=0;
    private waiting:WorkshopCompiledStep|null=null;
    private waitCount=0;
    private failure='';
    constructor(room:Room,options:WorkshopSandboxOptions,script:WorkshopScript){
      this.compiled=compileWorkshopScript(script);
      if(script.roomName&&script.roomName!==room.name){
        throw new Error('Script was authored for a different workshop room.');
      }
      this.sandboxValue=new WorkshopSandbox(room,options);
    }
    get sandbox():WorkshopSandbox{return this.sandboxValue;}
    get stage():WorkshopScriptStatus{return this.stageValue;}
    get progress():number{return this.pointer;}
    get checks():WorkshopScriptCheck[]{return this.checksValue.map(x=>({...x}));}
    start():void {
      if(this.stageValue!=='ready')throw new Error('Script may only be started once.');
      this.sandboxValue.start();this.stageValue='running';
    }
    private check(step:WorkshopCompiledStep,ok:boolean,description:string):void {
      this.checksValue.push({index:this.pointer,frame:this.frames,
        name:step.label??step.predicate?.kind??'check',passed:ok,detail:description});
    }
    private fail(message:string):void {
      this.failure=message;this.stageValue='failed';this.sandboxValue.pause();
    }
    private perform():void {
      if(this.pointer>=this.compiled.steps.length){this.stageValue='passed';this.sandboxValue.pause();return;}
      const step=this.compiled.steps[this.pointer];
      const state=this.sandboxValue.summary();
      if(step.kind==='assert'){
        const good=workshopPredicateValue(step.predicate!,state);
        this.check(step,good,good?'Condition satisfied':`Condition failed: ${step.predicate!.kind}`);
        this.pointer++;
        if(!good)this.fail(step.label??`Assertion failed: ${step.predicate!.kind}`);
      }else if(step.kind==='checkpoint'){
        this.check(step,true,step.label??'Checkpoint reached');this.pointer++;
      }else if(step.kind==='input'){
        const before=this.sandboxValue.frames;
        this.sandboxValue.step(step.input??{});
        this.frames+=this.sandboxValue.frames-before;this.pointer++;
      }else{
        if(!this.waiting){this.waiting=step;this.waitCount=0;}
        if(workshopPredicateValue(step.predicate!,state)){
          this.check(step,true,`Condition reached in ${this.waitCount} frames.`);
          this.waiting=null;this.pointer++;return;
        }
        if(this.waitCount>=step.timeout!){
          this.check(step,false,`Timeout after ${this.waitCount} frames.`);
          this.fail(`Timed out waiting for ${step.predicate!.kind}`);return;
        }
        const before=this.sandboxValue.frames;
        this.sandboxValue.step(step.input??{});
        this.frames+=this.sandboxValue.frames-before;this.waitCount++;
      }
      if(this.sandboxValue.stage==='ready'&&this.stageValue==='running'){
        this.fail('Simulation reached its frame budget before script ended.');
      }
    }
    /** Time-sliced test runner suitable for the UI requestAnimationFrame loop. */
    tick(maxSteps=120):WorkshopScriptReport {
      if(!Number.isSafeInteger(maxSteps)||maxSteps<1||maxSteps>500){
        throw new Error('Script execution batch must be 1–500 steps.');
      }
      for(let i=0;i<maxSteps&&this.stageValue==='running';i++){
        if(this.frames>=this.compiled.maxFrames){this.fail('Script exceeded maximum simulation time.');break;}
        this.perform();
      }
      return this.report();
    }
    /** Bounded run until completion for offline QA. May return running if limit reached. */
    run(maxBatches=100):WorkshopScriptReport {
      if(!Number.isSafeInteger(maxBatches)||maxBatches<1||maxBatches>10000){
        throw new Error('Script run batch count is invalid.');
      }
      for(let i=0;i<maxBatches&&this.stageValue==='running';i++)this.tick(500);
      return this.report();
    }
    stop():void {
      if(this.stageValue==='stopped')return;
      this.stageValue='stopped';this.sandboxValue.dispose();
    }
    report():WorkshopScriptReport {
      const state=this.sandboxValue.stage==='disposed'?null:this.sandboxValue.summary();
      return {name:this.compiled.name,status:this.stageValue,frames:this.frames,
        time:this.frames*STEP,steps:this.pointer,checks:this.checks,
        collected:state?.collected??0,relays:state?.synchronized??0,
        reality:state?.reality??0,position:state?.player??{x:0,y:0,w:0,h:0},
        faults:state?.deaths??0,shifts:state?.shifts??0,
        won:state?.stage==='won',message:this.failure||(
          this.stageValue==='passed'?'Script assertions passed. Verify won=true separately.':
            this.stageValue==='running'?'Script is still running.':'Script stopped.')};
    }
  }
  export function workshopScriptExample(roomName?:string):WorkshopScript {
    return {format:'shiftverse-workshop-script',schema:1,name:'First-reality route',
      description:'A draft input sequence. The player must check that it actually reaches a portal.',
      ...(roomName?{roomName}:{}),
      actions:[{kind:'checkpoint',label:'Simulation starts'},
        {kind:'wait',frames:30},{kind:'move',direction:'right',frames:80},
        {kind:'shift',reality:1},{kind:'wait',frames:120},
        {kind:'assert',predicate:{kind:'reality',value:1}},
        {kind:'checkpoint',label:'Inverse traversal reached'}]};
  }
}
