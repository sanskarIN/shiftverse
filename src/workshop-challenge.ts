namespace SV {
  export type WorkshopChallengePreset='free'|'precision'|'minimal-shifts'|'no-chrono'|
    'gravity-only'|'speedrun'|'echo-discipline'|'fragile-timeline';
  export type WorkshopChallengeRule={id:string;label:string;description:string;
    maxSeconds?:number;maxDeaths?:number;maxShifts?:number;maxJumps?:number;
    allowedRealities?:Reality[];minRealityVisits?:Partial<Record<Reality,number>>;
    requireEcho?:boolean;allowRestart:boolean};
  export type WorkshopChallengeViolation={code:'time'|'deaths'|'shifts'|'jumps'|'reality'|
    'restart'|'echo'|'minimum-visits';frame:number;detail:string};
  export type WorkshopChallengeStatus='ready'|'running'|'paused'|'completed'|'failed'|'disposed';
  export type WorkshopChallengeSummary={stage:WorkshopChallengeStatus;rule:string;
    frames:number;seconds:number;deaths:number;shifts:number;jumps:number;
    realityVisits:[number,number,number];echoAnchors:number;restarts:number;
    violations:WorkshopChallengeViolation[];room:WorkshopSandboxSummary;stars:number;
    remaining:string[];description:string};
  export type WorkshopChallengeOutcome={rule:string;status:'completed'|'failed';
    time:number;shifts:number;deaths:number;jumps:number;stars:0|1|2|3;
    echoAnchors:number;realityVisits:[number,number,number];violations:WorkshopChallengeViolation[]};
  const WS_RULES:Record<WorkshopChallengePreset,WorkshopChallengeRule>={
    free:{id:'free',label:'Free playtest',description:'Explore without optional restrictions.',allowRestart:true},
    precision:{id:'precision',label:'Precision route',description:'Complete without a fault, with limited reality shifts.',
      maxDeaths:0,maxShifts:12,allowRestart:false},
    'minimal-shifts':{id:'minimal-shifts',label:'Stable timeline',
      description:'Make no more than eight world shifts.',maxShifts:8,allowRestart:true},
    'no-chrono':{id:'no-chrono',label:'Unfrozen machinery',
      description:'Solve the level without entering Chrono.',allowedRealities:[0,1],allowRestart:true},
    'gravity-only':{id:'gravity-only',label:'Ceiling and floor',
      description:'Use Prime and Inverse but do not enter Chrono.',allowedRealities:[0,1],
      minRealityVisits:{1:1},allowRestart:true},
    speedrun:{id:'speedrun',label:'Quick escape',description:'Escape within 45 simulation seconds.',
      maxSeconds:45,allowRestart:true},
    'echo-discipline':{id:'echo-discipline',label:'Echo discipline',
      description:'Anchor at least one phase echo before exiting.',requireEcho:true,allowRestart:true},
    'fragile-timeline':{id:'fragile-timeline',label:'Fragile timeline',
      description:'Complete without any faults, within 60 seconds.',
      maxDeaths:0,maxSeconds:60,allowRestart:false}
  };
  function wsChallengeCopy<T>(value:T):T{return JSON.parse(JSON.stringify(value)) as T;}
  export function workshopChallengePresets():{id:WorkshopChallengePreset;label:string;description:string}[]{
    return (Object.keys(WS_RULES) as WorkshopChallengePreset[]).map(key=>({
      id:key,label:WS_RULES[key].label,description:WS_RULES[key].description
    }));
  }
  export function workshopRule(preset:WorkshopChallengePreset):WorkshopChallengeRule {
    if(!Object.prototype.hasOwnProperty.call(WS_RULES,preset))throw new Error('Unknown workshop challenge preset.');
    return wsChallengeCopy(WS_RULES[preset]);
  }
  export function validateWorkshopChallenge(input:unknown):WorkshopChallengeRule {
    if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Challenge rules must be an object.');
    const item=input as Record<string,unknown>;
    const rule=wsChallengeCopy(item) as WorkshopChallengeRule;
    const clean=(text:unknown,max:number)=>typeof text==='string'&&text.trim().length>0&&text.length<=max&&
      !/[\u0000-\u001f\u007f]/.test(text);
    if(!clean(rule.id,40)||!clean(rule.label,90)||!clean(rule.description,500))throw new Error('Challenge identity or description is invalid.');
    if(typeof rule.allowRestart!=='boolean')throw new Error('Restart policy must be boolean.');
    for(const key of ['maxSeconds','maxDeaths','maxShifts','maxJumps'] as const){
      const n=rule[key];
      if(n===undefined)continue;
      if(!Number.isFinite(n)||!Number.isSafeInteger(n)&&key!=='maxSeconds'||n<0||n>100000){
        throw new Error(`Challenge ${key} is outside the supported range.`);
      }
      if(key==='maxSeconds'&&n<1/120)throw new Error('Time limit must allow at least one frame.');
    }
    if(rule.allowedRealities!==undefined){
      if(!Array.isArray(rule.allowedRealities)||!rule.allowedRealities.length||
        rule.allowedRealities.length>3||new Set(rule.allowedRealities).size!==rule.allowedRealities.length||
        rule.allowedRealities.some(r=>r!==0&&r!==1&&r!==2)||!rule.allowedRealities.includes(0)){
        throw new Error('Allowed realities must be unique, valid and include Prime spawn.');
      }
    }
    if(rule.minRealityVisits!==undefined){
      if(!rule.minRealityVisits||typeof rule.minRealityVisits!=='object'||Array.isArray(rule.minRealityVisits)){
        throw new Error('Reality visit requirements must be an object.');
      }
      for(const [key,threshold] of Object.entries(rule.minRealityVisits)){
        if(!['0','1','2'].includes(key)||!Number.isSafeInteger(threshold)||threshold<1||threshold>10000){
          throw new Error('Reality visit requirements must be bounded positive integers.');
        }
        if(rule.allowedRealities&&!rule.allowedRealities.includes(Number(key) as Reality)){
          throw new Error('A required reality is excluded by the allowed set.');
        }
      }
    }
    if(rule.requireEcho!==undefined&&typeof rule.requireEcho!=='boolean')throw new Error('Echo requirement must be boolean.');
    return rule;
  }
  /**
   * This ruleset wraps an isolated WorkshopSandbox. It never modifies the
   * underlying room and refuses prohibited commands rather than rewriting the
   * canonical engine. A rules violation is explicit in the result.
   */
  export class WorkshopChallenge {
    private readonly limit:WorkshopChallengeRule;
    private readonly sandboxValue:WorkshopSandbox;
    private stageValue:WorkshopChallengeStatus='ready';
    private readonly findings:WorkshopChallengeViolation[]=[];
    private readonly visits:[number,number,number]=[1,0,0];
    private readonly counted=new Set<string>();
    private jumpsValue=0;
    private echoAnchorsValue=0;
    private restartsValue=0;
    private priorJump=false;
    private priorEcho=false;
    private priorShift=false;
    private priorReality:Reality=0;
    private previousEvent='';
    private finalStars:0|1|2|3=0;
    constructor(room:Room,options:WorkshopSandboxOptions,rule:WorkshopChallengeRule){
      this.limit=validateWorkshopChallenge(rule);
      this.sandboxValue=new WorkshopSandbox(room,options);
      if(this.limit.requireEcho&&!room.plates?.length){
        throw new Error('This challenge requires an echo plate in the authored room.');
      }
    }
    get rule():WorkshopChallengeRule{return wsChallengeCopy(this.limit);}
    get sandbox():WorkshopSandbox{return this.sandboxValue;}
    get stage():WorkshopChallengeStatus{return this.stageValue;}
    get findingsList():WorkshopChallengeViolation[]{return this.findings.map(f=>({...f}));}
    private fail(code:WorkshopChallengeViolation['code'],detail:string):void {
      const key=`${code}/${detail}`;
      if(!this.counted.has(key)){
        this.counted.add(key);this.findings.push({code,detail,frame:this.sandboxValue.frames});
      }
      this.sandboxValue.pause();this.stageValue='failed';
    }
    start():void {
      if(this.stageValue==='disposed'||this.stageValue==='completed'||this.stageValue==='failed'){
        throw new Error('A finished challenge cannot restart; create a fresh instance.');
      }
      this.sandboxValue.start();this.stageValue='running';
    }
    pause():void {
      if(this.stageValue!=='running')return;
      this.sandboxValue.pause();this.stageValue='paused';
    }
    resume():void {
      if(this.stageValue!=='paused')return;
      this.sandboxValue.start();this.stageValue='running';
    }
    restart():void {
      if(!this.limit.allowRestart){this.fail('restart','Manual restarts are forbidden by this challenge.');return;}
      if(this.stageValue==='disposed'||this.stageValue==='completed'||this.stageValue==='failed'){
        throw new Error('Cannot restart a finished or disposed challenge.');
      }
      this.restartsValue++;
      this.sandboxValue.restart();this.sandboxValue.start();this.stageValue='running';
      this.priorJump=false;this.priorEcho=false;this.priorShift=false;
      this.priorReality=0;this.visits[0]++;
    }
    step(input:Input={}):WorkshopChallengeSummary {
      if(this.stageValue!=='running')return this.summary();
      const before=this.sandboxValue.summary();
      if(input.reality!==undefined&&this.limit.allowedRealities&&
        !this.limit.allowedRealities.includes(input.reality)){
        this.fail('reality',`Reality ${input.reality} is forbidden.`);return this.summary();
      }
      if(input.shift&&!this.priorShift&&this.limit.allowedRealities&&
        !this.limit.allowedRealities.includes(((before.reality+1)%3) as Reality)){
        this.fail('reality','Shift would enter a forbidden reality.');return this.summary();
      }
      const jumpEdge=!!input.jump&&!this.priorJump;
      const echoEdge=!!input.echo&&!this.priorEcho;
      this.priorJump=!!input.jump;this.priorEcho=!!input.echo;this.priorShift=!!input.shift;
      const next=this.sandboxValue.step(input);
      if(jumpEdge&&next.event==='jump')this.jumpsValue++;
      if(echoEdge&&next.event==='echo-set')this.echoAnchorsValue++;
      if(next.reality!==this.priorReality){this.visits[next.reality]++;this.priorReality=next.reality;}
      this.previousEvent=next.event;
      if(this.limit.maxJumps!==undefined&&this.jumpsValue>this.limit.maxJumps){
        this.fail('jumps',`Jump count exceeded ${this.limit.maxJumps}.`);
      }else if(this.limit.maxShifts!==undefined&&next.shifts>this.limit.maxShifts){
        this.fail('shifts',`Reality shifts exceeded ${this.limit.maxShifts}.`);
      }else if(this.limit.maxDeaths!==undefined&&next.deaths>this.limit.maxDeaths){
        this.fail('deaths',`Faults exceeded ${this.limit.maxDeaths}.`);
      }else if(this.limit.maxSeconds!==undefined&&next.elapsed>this.limit.maxSeconds+STEP/100){
        this.fail('time',`Elapsed time exceeded ${this.limit.maxSeconds} seconds.`);
      }else if(next.stage==='won'){
        if(this.limit.requireEcho&&this.echoAnchorsValue<1){
          this.fail('echo','An echo must be anchored before winning.');
        }
        if(this.stageValue==='running')for(const [key,value] of Object.entries(this.limit.minRealityVisits??{})){
          if(this.visits[Number(key) as Reality]<value){
            this.fail('minimum-visits',`Reality ${key} requires at least ${value} entries.`);break;
          }
        }
        if(this.stageValue==='running'){
          this.stageValue='completed';this.finalStars=this.stars(next);
        }
      }else if(next.stage==='ready'){
        this.stageValue='paused';
      }
      return this.summary();
    }
    private stars(value:WorkshopSandboxSummary):0|1|2|3 {
      if(value.stage!=='won')return 0;
      const score=[this.limit.maxSeconds,this.limit.maxShifts,this.limit.maxDeaths];
      let silver=true,gold=true;
      if(score[0]!==undefined){silver&&=value.elapsed<=score[0]*.85;gold&&=value.elapsed<=score[0]*.7;}
      if(score[1]!==undefined){silver&&=value.shifts<=score[1]*.85;gold&&=value.shifts<=score[1]*.7;}
      if(score[2]!==undefined){silver&&=value.deaths===0;gold&&=value.deaths===0;}
      if(this.restartsValue>0)gold=false;
      return gold?3:silver?2:1;
    }
    summary():WorkshopChallengeSummary {
      const room=this.sandboxValue.summary();
      const remaining:string[]=[];
      if(this.limit.maxSeconds!==undefined)remaining.push(`Time ≤ ${this.limit.maxSeconds}s`);
      if(this.limit.maxShifts!==undefined)remaining.push(`Shifts ≤ ${this.limit.maxShifts}`);
      if(this.limit.maxDeaths!==undefined)remaining.push(`Faults ≤ ${this.limit.maxDeaths}`);
      if(this.limit.maxJumps!==undefined)remaining.push(`Jumps ≤ ${this.limit.maxJumps}`);
      if(this.limit.requireEcho&&this.echoAnchorsValue===0)remaining.push('Anchor a phase echo');
      for(const [key,value] of Object.entries(this.limit.minRealityVisits??{})){
        if(this.visits[Number(key) as Reality]<value)remaining.push(`Enter ${['Prime','Inverse','Chrono'][Number(key)]} ${value} time(s)`);
      }
      return {stage:this.stageValue,rule:this.limit.id,frames:room.frames,seconds:room.elapsed,
        deaths:room.deaths,shifts:room.shifts,jumps:this.jumpsValue,
        realityVisits:[...this.visits],echoAnchors:this.echoAnchorsValue,
        restarts:this.restartsValue,violations:this.findingsList,room,
        stars:this.finalStars,remaining,
        description:this.stageValue==='completed'?`Completed ${this.limit.label} (${this.finalStars} stars).`:
          this.stageValue==='failed'?`Challenge failed: ${this.findings[this.findings.length-1]?.detail??'constraint violated'}`:
          `Testing ${this.limit.label}. ${remaining.length} optional constraints remain.`};
    }
    result():WorkshopChallengeOutcome|null {
      if(this.stageValue!=='completed'&&this.stageValue!=='failed')return null;
      const state=this.summary();
      return {rule:this.limit.id,status:this.stageValue,
        time:state.seconds,shifts:state.shifts,deaths:state.deaths,jumps:state.jumps,
        stars:this.finalStars,echoAnchors:this.echoAnchorsValue,
        realityVisits:[...this.visits],violations:this.findingsList};
    }
    dispose():void {if(this.stageValue==='disposed')return;
      this.stageValue='disposed';this.sandboxValue.dispose();}
  }
}
