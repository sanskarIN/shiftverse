namespace SV {
  export type MatrixStrategy=QAStrategy;
  export type MatrixCase={room:number;strategy:MatrixStrategy;seed:number;frames:number};
  export type MatrixPlanOptions={
    roomCount:number;
    frames?:number;
    seedsPerRoom?:number;
    strategies?:MatrixStrategy[];
    seed?:number;
  };
  export type MatrixCaseResult={
    case:MatrixCase;
    state:'pass'|'failure'|'nondeterministic';
    firstHash:string;
    secondHash:string|null;
    checkedFrames:number;
    deaths:number;
    shifts:number;
    issue?:QAIssue;
    failureFrame?:number;
  };
  export type MatrixReport={
    format:'shiftverse-qa-matrix';
    schema:1;
    roomCount:number;
    framesPerCase:number;
    cases:number;
    passed:number;
    failed:number;
    nondeterministic:number;
    simulatedFrames:number;
    results:MatrixCaseResult[];
  };
  export type MatrixComparison={
    comparable:boolean;
    improved:number;
    regressed:number;
    unchanged:number;
    firstRegressions:MatrixCaseResult[];
    reason?:string;
  };
  export type MatrixRunOptions={
    createGame:(room:number)=>QAState;
    inspect?:(game:QAState)=>QAIssue[];
    roomCount:number;
    verifyTwice?:boolean;
  };
  const matrixStrategies:MatrixStrategy[]=['traversal','phase','hazards','echo','stochastic'];
  function matrixInteger(value:unknown,min:number,max:number):value is number {
    return typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max;
  }
  const matrixSignature=(entry:MatrixCase)=>`${entry.room}:${entry.strategy}:${entry.seed}:${entry.frames}`;
  const matrixSeed=(base:number,room:number,strategy:number,round:number):number=>{
    let number=(base ^ Math.imul(room+1,0x9e3779b9) ^ Math.imul(strategy+1,0x85ebca6b) ^ Math.imul(round+1,0xc2b2ae35))>>>0;
    number^=number>>>16;number=Math.imul(number,0x7feb352d)>>>0;
    number^=number>>>15;number=Math.imul(number,0x846ca68b)>>>0;
    number^=number>>>16;
    return number>>>0;
  };
  /** Generate a stable, comprehensive but bounded quality-assurance matrix. */
  export function planQAMatrix(options:MatrixPlanOptions):MatrixCase[]{
    const count=options.roomCount,frames=options.frames??600;
    const seeds=options.seedsPerRoom??2,base=options.seed??0x71cddf08;
    const strategies=options.strategies??matrixStrategies;
    if(!matrixInteger(count,1,100)||!matrixInteger(frames,30,10000)||
       !matrixInteger(seeds,1,12)||!matrixInteger(base,0,0xffffffff)||
       !Array.isArray(strategies)||strategies.length===0||strategies.length>5||
       new Set(strategies).size!==strategies.length||
       strategies.some(strategy=>!matrixStrategies.includes(strategy))||
       count*seeds*strategies.length>1200){
      throw new Error('Invalid or excessive QA scenario matrix configuration.');
    }
    const cases:MatrixCase[]=[];
    for(let room=0;room<count;room++){
      for(let index=0;index<strategies.length;index++){
        for(let round=0;round<seeds;round++){
          cases.push({room,strategy:strategies[index],seed:matrixSeed(base,room,index,round),frames});
        }
      }
    }
    return cases;
  }
  export class QAMatrixRunner {
    private readonly cases:readonly MatrixCase[];
    private readonly results:MatrixCaseResult[]=[];
    private readonly identifiers:Set<string>=new Set();
    private cursor=0;
    private count=0;
    private readonly verifyTwice:boolean;
    constructor(cases:readonly MatrixCase[],private readonly options:MatrixRunOptions){
      if(!Array.isArray(cases)||cases.length===0||cases.length>1200||
         !matrixInteger(options.roomCount,1,100)||typeof options.createGame!=='function'){
        throw new Error('QA matrix requires valid scenarios and a game factory.');
      }
      for(const entry of cases){
        if(!entry||!matrixInteger(entry.room,0,options.roomCount-1)||
           !matrixInteger(entry.seed,0,0xffffffff)||
           !matrixInteger(entry.frames,30,10000)||
           !matrixStrategies.includes(entry.strategy)||
           this.identifiers.has(matrixSignature(entry))){
          throw new Error('QA matrix contains duplicate or malformed scenarios.');
        }
        this.identifiers.add(matrixSignature(entry));
      }
      this.cases=cases.map(entry=>({...entry}));
      this.verifyTwice=options.verifyTwice!==false;
    }
    get position(){return this.cursor;}
    get totalCases(){return this.cases.length;}
    get complete(){return this.cursor===this.cases.length;}
    private runOne(entry:MatrixCase):MatrixCaseResult {
      const input={...entry,createGame:this.options.createGame,
        roomCount:this.options.roomCount,inspect:this.options.inspect};
      const first=runQASequence(input);
      this.count+=first.checkedFrames;
      if(first.failure){
        return {case:{...entry},state:'failure',firstHash:first.finalHash,secondHash:null,
          checkedFrames:first.checkedFrames,deaths:first.deaths,shifts:first.shifts,
          issue:{...first.failure.issue},failureFrame:first.failure.frame};
      }
      if(!this.verifyTwice){
        return {case:{...entry},state:'pass',firstHash:first.finalHash,secondHash:null,
          checkedFrames:first.checkedFrames,deaths:first.deaths,shifts:first.shifts};
      }
      const second=runQASequence(input);
      this.count+=second.checkedFrames;
      const same=!second.failure&&second.checkedFrames===first.checkedFrames&&
        second.finalHash===first.finalHash&&second.deaths===first.deaths&&second.shifts===first.shifts;
      return {
        case:{...entry},state:same?'pass':'nondeterministic',
        firstHash:first.finalHash,secondHash:second.finalHash,
        checkedFrames:first.checkedFrames,deaths:first.deaths,shifts:first.shifts,
        ...(!same?{
          issue:second.failure?{...second.failure.issue}:{
            code:'finite' as QAConstraint,severity:'error' as QASeverity,path:'replay',
            message:'The same seed and input strategy produced different final game state.'
          },failureFrame:second.failure?.frame??second.checkedFrames
        }:{})
      };
    }
    advance(cases:number):number {
      if(!matrixInteger(cases,0,1200))throw new Error('Invalid QA matrix batch size.');
      let moved=0;
      while(moved<cases&&!this.complete){
        const result=this.runOne(this.cases[this.cursor]);
        this.results.push(result);this.cursor++;moved++;
      }
      return moved;
    }
    finish():MatrixReport {
      if(!this.complete)throw new Error('QA matrix cannot be finalized before all cases run.');
      const failed=this.results.filter(x=>x.state==='failure').length;
      const nondeterministic=this.results.filter(x=>x.state==='nondeterministic').length;
      return {
        format:'shiftverse-qa-matrix',schema:1,roomCount:this.options.roomCount,
        framesPerCase:this.cases[0].frames,cases:this.cases.length,
        passed:this.cases.length-failed-nondeterministic,failed,nondeterministic,
        simulatedFrames:this.count,
        results:this.results.map(result=>({...result,case:{...result.case},
          ...(result.issue?{issue:{...result.issue}}:{})}))
      };
    }
  }
  export function runQAMatrix(cases:readonly MatrixCase[],options:MatrixRunOptions):MatrixReport {
    const runner=new QAMatrixRunner(cases,options);
    while(!runner.complete)runner.advance(20);
    return runner.finish();
  }
  /**
   * Yield between scenarios. Used for manual QA; the offline release audit
   * uses the synchronous variant in a worker/Node process.
   */
  export async function runQAMatrixCooperatively(
    cases:readonly MatrixCase[],options:MatrixRunOptions,
    onProgress:(done:number,total:number)=>void=()=>{},
    cancelled:()=>boolean=()=>false,
    yieldControl:()=>Promise<void>=()=>new Promise(resolve=>window.setTimeout(resolve,0))
  ):Promise<MatrixReport>{
    const runner=new QAMatrixRunner(cases,options);
    while(!runner.complete){
      if(cancelled())throw new Error('QA matrix cancelled.');
      runner.advance(1);
      onProgress(runner.position,runner.totalCases);
      if(!runner.complete)await yieldControl();
    }
    if(cancelled())throw new Error('QA matrix cancelled.');
    return runner.finish();
  }
  /** Compare reproducible scenario identities, not just pass percentages. */
  export function compareQAMatrices(baseline:MatrixReport,current:MatrixReport):MatrixComparison {
    if(!baseline||!current||baseline.format!=='shiftverse-qa-matrix'||
       current.format!=='shiftverse-qa-matrix'||baseline.schema!==1||current.schema!==1||
       baseline.cases!==current.cases||baseline.roomCount!==current.roomCount||
       !Array.isArray(baseline.results)||!Array.isArray(current.results)||
       baseline.results.length!==current.results.length){
      return {comparable:false,improved:0,regressed:0,unchanged:0,firstRegressions:[],
        reason:'QA matrices differ in schema, campaign size, or scenario count.'};
    }
    let improved=0,regressed=0,unchanged=0;
    const firstRegressions:MatrixCaseResult[]=[];
    for(let i=0;i<baseline.results.length;i++){
      const a=baseline.results[i],b=current.results[i];
      if(!a||!b||matrixSignature(a.case)!==matrixSignature(b.case)){
        return {comparable:false,improved:0,regressed:0,unchanged:0,firstRegressions:[],
          reason:`Different QA scenario at position ${i+1}.`};
      }
      if(a.state===b.state)unchanged++;
      else if(a.state==='pass'){regressed++;if(firstRegressions.length<10)firstRegressions.push({...b});}
      else if(b.state==='pass')improved++;
      else if(a.state==='nondeterministic'&&b.state==='failure'){
        regressed++;if(firstRegressions.length<10)firstRegressions.push({...b});
      }else improved++;
    }
    return {comparable:true,improved,regressed,unchanged,firstRegressions};
  }
  export function describeQAMatrix(report:MatrixReport):string {
    const failures=report.results.filter(result=>result.state!=='pass').slice(0,12);
    return [
      `Deterministic simulation QA matrix · ${report.cases} cases, ${report.roomCount} rooms`,
      `${report.passed} passed, ${report.failed} invariant failures, ${report.nondeterministic} replay mismatches`,
      `${report.simulatedFrames} total fixed physics frames simulated`,
      ...failures.map(result=>
        `Room ${result.case.room+1} / ${result.case.strategy} / seed ${result.case.seed}: ${result.state} on frame ${result.failureFrame??result.checkedFrames}; ${result.issue?.message??''}`),
      'Reproduce an issue using its room, strategy, seed and simulation frame count.'
    ].join('\n');
  }
}
