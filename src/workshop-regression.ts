namespace SV {
  /** Independently replayed, bounded custom-room acceptance tests. A checkpoint
   * is evidence only for one specific engine build and geometry fingerprint. */
  export const WORKSHOP_REGRESSION_FORMAT='shiftverse-workshop-regression-suite';
  export type WorkshopRegressionOutcome='playing'|'won'|'faulted';
  export type WorkshopRegressionControl={left?:boolean;right?:boolean;jump?:boolean;
    shift?:boolean;echo?:boolean;reality?:Reality};
  export type WorkshopRegressionSegment={frames:number;input:WorkshopRegressionControl};
  export type WorkshopRegressionMarker={frame:number;label:string;
    reality?:Reality;position?:{x:number;y:number;tolerance:number};
    fragments?:number;relays?:number;faults?:number;stage?:'playing'|'won';
    event?:string;gate?:{id:string;open:boolean}};
  export type WorkshopRegressionCase={id:string;title:string;room:string;
    fingerprint:string;notes:string;segments:WorkshopRegressionSegment[];
    markers:WorkshopRegressionMarker[];expected:{stage:WorkshopRegressionOutcome;
      faults?:number;fragments?:number;relays?:number;reality?:Reality};
    totalFrames:number};
  export type WorkshopRegressionSuite={format:typeof WORKSHOP_REGRESSION_FORMAT;
    schema:1;name:string;description:string;cases:WorkshopRegressionCase[]};
  export type WorkshopRegressionFailure={test:string;frame:number;field:string;
    expected:string;observed:string;message:string};
  export type WorkshopRegressionCaseResult={id:string;title:string;room:string;
    status:'passed'|'failed'|'incomplete'|'incompatible';frames:number;
    requestedFrames:number;stage:WorkshopSandboxStage;faults:number;
    fragments:number;relays:number;reality:Reality;
    markerChecks:number;markerFailures:number;failures:WorkshopRegressionFailure[];
    events:Record<string,number>;traceDigest:string};
  export type WorkshopRegressionReport={format:'shiftverse-workshop-regression-report';
    schema:1;name:string;total:number;passed:number;failed:number;incomplete:number;
    incompatible:number;checkedFrames:number;cases:WorkshopRegressionCaseResult[];
    notes:string[]};
  const wrMAX_CASES=48,wrMAX_FRAMES=72000,wrMAX_SEGMENTS=20000,wrMAX_MARKERS=500;
  const wrMAX_BYTES=2*1024*1024;
  const wrInt=(n:unknown,min:number,max:number):n is number=>
    typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
  const wrText=(s:unknown,max:number,allowEmpty=false):s is string=>
    typeof s==='string'&&s.length<=max&&(allowEmpty||s.trim().length>0)&&
    !/[\u0000-\u001f\u007f\u202a-\u202e]/.test(s);
  const wrObject=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const wrClone=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wrHash=(str:string):string=>{let h=2166136261;
    for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619)>>>0;
    return h.toString(16).padStart(8,'0');};
  const wrSize=(text:string):number=>{let n=0;for(const char of text){
    const p=char.codePointAt(0)!;n+=p<128?1:p<2048?2:p<65536?3:4;}return n;};
  /** FNV32 identifies stale draft geometry, not authenticity or file ownership. */
  export function workshopRoomFingerprint(room:Room):string {
    const report=auditCampaign([room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
    if(report.errors)throw new Error('Cannot fingerprint invalid room geometry.');
    const clean=copyWorkshopRoom(room);
    return 'room-'+wrHash(JSON.stringify(clean));
  }
  export function cleanWorkshopRegressionInput(input:unknown):WorkshopRegressionControl {
    if(!wrObject(input))throw new Error('Regression input is not an object.');
    const out:WorkshopRegressionControl={};
    for(const [key,value] of Object.entries(input)){
      if(['left','right','jump','shift','echo'].includes(key)){
        if(typeof value!=='boolean')throw new Error(`Invalid regression button ${key}.`);
        if(value)(out as Record<string,unknown>)[key]=true;
      }else if(key==='reality'){
        if(value!==0&&value!==1&&value!==2)throw new Error('Invalid regression reality.');
        out.reality=value;
      }else throw new Error(`Unexpected regression button ${key}.`);
    }
    if(out.left&&out.right)throw new Error('Cannot move left and right at once.');
    return out;
  }
  export function workshopRegressionSegments(inputs:readonly Input[]):WorkshopRegressionSegment[]{
    if(!Array.isArray(inputs)||inputs.length<1||inputs.length>wrMAX_FRAMES)
      throw new Error('Regression input sequence must contain 1–72000 frames.');
    const result:WorkshopRegressionSegment[]=[];
    for(const input of inputs){
      const clean=cleanWorkshopRegressionInput(input),encoded=JSON.stringify(clean);
      const prev=result[result.length-1];
      if(prev&&JSON.stringify(prev.input)===encoded)prev.frames++;
      else result.push({frames:1,input:clean});
      if(result.length>wrMAX_SEGMENTS)throw new Error('Regression input has too many state transitions.');
    }
    return result;
  }
  export function workshopRegressionExpand(segments:readonly WorkshopRegressionSegment[],
    maxFrames=wrMAX_FRAMES):WorkshopRegressionControl[]{
    if(!Array.isArray(segments)||segments.length<1||segments.length>wrMAX_SEGMENTS||
      !wrInt(maxFrames,1,wrMAX_FRAMES))throw new Error('Invalid regression segments.');
    const frames:WorkshopRegressionControl[]=[];
    for(const segment of segments){
      if(!wrObject(segment)||!wrInt(segment.frames,1,maxFrames)||
        frames.length+segment.frames>maxFrames)throw new Error('Regression frame count exceeds limit.');
      const input=cleanWorkshopRegressionInput(segment.input);
      for(let i=0;i<segment.frames;i++)frames.push(wrClone(input));
    }
    return frames;
  }
  function wrValidateMarker(value:unknown,maxFrame:number):WorkshopRegressionMarker {
    if(!wrObject(value)||!wrInt(value.frame,0,maxFrame)||!wrText(value.label,100))
      throw new Error('Regression marker has invalid frame or label.');
    const m=value as WorkshopRegressionMarker;
    if(m.reality!==undefined&&m.reality!==0&&m.reality!==1&&m.reality!==2)
      throw new Error('Regression marker requires valid reality.');
    for(const field of ['fragments','relays','faults'] as const){
      if(m[field]!==undefined&&!wrInt(m[field],0,100000))
        throw new Error(`Invalid regression marker count: ${field}.`);
    }
    if(m.stage!==undefined&&m.stage!=='playing'&&m.stage!=='won')
      throw new Error('Regression marker stage is invalid.');
    if(m.event!==undefined&&!wrText(m.event,80,true))
      throw new Error('Regression marker event is invalid.');
    if(m.position!==undefined&&(!wrObject(m.position)||
      typeof m.position.x!=='number'||!Number.isFinite(m.position.x)||
      typeof m.position.y!=='number'||!Number.isFinite(m.position.y)||
      typeof m.position.tolerance!=='number'||!Number.isFinite(m.position.tolerance)||
      m.position.tolerance<0||m.position.tolerance>300))
      throw new Error('Regression marker position is invalid.');
    if(m.gate!==undefined&&(!wrObject(m.gate)||!wrText(m.gate.id,48)||
      !/^[a-z][a-z0-9_-]*$/.test(m.gate.id)||typeof m.gate.open!=='boolean'))
      throw new Error('Regression marker gate is invalid.');
    return wrClone(m);
  }
  export function validateWorkshopRegressionSuite(source:unknown):WorkshopRegressionSuite {
    if(!wrObject(source)||source.format!==WORKSHOP_REGRESSION_FORMAT||source.schema!==1||
      !wrText(source.name,100)||!wrText(source.description,1500,true)||
      !Array.isArray(source.cases)||source.cases.length>wrMAX_CASES)
      throw new Error('Invalid regression suite header, schema or case count.');
    const suite=source as WorkshopRegressionSuite;
    const ids=new Set<string>();
    for(const test of suite.cases){
      if(!wrObject(test)||!/^case-[a-z0-9][a-z0-9-]{0,48}$/.test(test.id)||
        ids.has(test.id)||!wrText(test.title,120)||!wrText(test.notes,1000,true)||
        !wrText(test.room,128)||!/^room-[0-9a-f]{8}$/.test(test.fingerprint)||
        !wrInt(test.totalFrames,1,wrMAX_FRAMES)||!wrObject(test.expected)||
        !['playing','won','faulted'].includes(test.expected.stage))
        throw new Error('Invalid regression case metadata or duplicate ID.');
      ids.add(test.id);
      if(test.expected.reality!==undefined&&![0,1,2].includes(test.expected.reality))
        throw new Error('Invalid expected reality.');
      for(const field of ['faults','fragments','relays'] as const){
        if(test.expected[field]!==undefined&&!wrInt(test.expected[field],0,100000))
          throw new Error(`Invalid expected ${field}.`);
      }
      if(!Array.isArray(test.markers)||test.markers.length>wrMAX_MARKERS)
        throw new Error('Regression markers exceed the limit.');
      let prior=-1;
      for(const m of test.markers){
        const clean=wrValidateMarker(m,test.totalFrames);
        if(clean.frame<=prior)throw new Error('Regression markers must have unique ascending frames.');
        prior=clean.frame;
      }
      const frames=workshopRegressionExpand(test.segments,test.totalFrames);
      if(frames.length!==test.totalFrames)throw new Error('Regression segments do not match frame count.');
    }
    return wrClone(suite);
  }
  export function encodeWorkshopRegressionSuite(source:WorkshopRegressionSuite):string {
    const text=JSON.stringify(validateWorkshopRegressionSuite(source),null,2)+'\n';
    if(wrSize(text)>wrMAX_BYTES)throw new Error('Regression suite exceeds 2 MiB.');
    return text;
  }
  export function decodeWorkshopRegressionSuite(text:string):WorkshopRegressionSuite {
    if(typeof text!=='string'||!text.length||wrSize(text)>wrMAX_BYTES)
      throw new Error('Regression suite is empty or exceeds 2 MiB.');
    let raw:unknown;try{raw=JSON.parse(text);}catch{throw new Error('Regression suite JSON is malformed.');}
    return validateWorkshopRegressionSuite(raw);
  }
  export function newWorkshopRegressionSuite(name='Custom room checks'):WorkshopRegressionSuite {
    if(!wrText(name,100))throw new Error('Regression suite name is invalid.');
    return {format:WORKSHOP_REGRESSION_FORMAT,schema:1,name,description:'',cases:[]};
  }
  export function appendWorkshopRegressionCase(suite:WorkshopRegressionSuite,
    test:WorkshopRegressionCase):WorkshopRegressionSuite {
    const current=validateWorkshopRegressionSuite(suite);
    return validateWorkshopRegressionSuite({...current,cases:[...current.cases,wrClone(test)]});
  }
  export function workshopRegressionFromObservation(room:Room,raw:WorkshopObservationRecord,
    id:string,title:string,includeMarkers=true):WorkshopRegressionCase {
    const observation=validateWorkshopObservation(raw);
    if(observation.room!==room.name)throw new Error('Observation room name does not match draft.');
    if(!/^case-[a-z0-9][a-z0-9-]{0,48}$/.test(id)||!wrText(title,120))
      throw new Error('Invalid regression case identity.');
    if(observation.frames<1||observation.frames>wrMAX_FRAMES)
      throw new Error('Observation contains an unsupported frame count.');
    const inputs=observation.inputs.map(input=>cleanWorkshopRegressionInput({
      left:input.left,right:input.right,jump:input.jump,shift:input.shift,
      echo:input.echo,...(input.select===undefined?{}:{reality:input.select})}));
    const markers:WorkshopRegressionMarker[]=[];
    if(includeMarkers){
      const points=observation.points.filter(p=>p.frame<=observation.frames);
      const interval=Math.max(1,Math.ceil(points.length/Math.min(40,wrMAX_MARKERS)));
      for(let i=0;i<points.length;i+=interval){const p=points[i];
        markers.push({frame:p.frame,label:`Observed frame ${p.frame}`,reality:p.reality,
          position:{x:p.x,y:p.y,tolerance:2},fragments:p.collected,relays:p.relays,
          faults:p.deaths,...(p.event?{event:p.event}:{})});
      }
    }
    return {id,title,room:room.name,fingerprint:workshopRoomFingerprint(room),notes:
      'Captured observation; independently run this case before considering it reproducible.',
      segments:workshopRegressionSegments(inputs),markers,
      expected:{stage:observation.finished?'won':observation.summary.faults>0?'faulted':'playing',
        faults:observation.summary.faults,fragments:observation.summary.fragments,
        relays:observation.summary.relays},totalFrames:observation.frames};
  }
  /** A simulation session is advanced in bounded batches so the browser stays
   * responsive. It never writes saves or modifies the supplied Room object. */
  export class WorkshopRegressionRunner {
    private readonly suite:WorkshopRegressionSuite;
    private readonly source:Map<string,Room>;
    private readonly factory:WorkshopSandboxOptions;
    private index=0;private frame=0;private segment=0;private offset=0;
    private sandbox:WorkshopSandbox|null=null;
    private statusValue:'ready'|'running'|'complete'|'cancelled'='ready';
    private rows:WorkshopRegressionCaseResult[]=[];
    private events:Record<string,number>={};private digest=2166136261;
    private checkpoints=new Set<number>();private frameInputs:WorkshopRegressionSegment[]=[];
    constructor(raw:WorkshopRegressionSuite,roomsToCheck:readonly Room[],options:WorkshopSandboxOptions){
      this.suite=validateWorkshopRegressionSuite(raw);
      if(!Array.isArray(roomsToCheck)||roomsToCheck.length>100)
        throw new Error('Invalid regression room catalogue.');
      this.source=new Map();
      for(const room of roomsToCheck){
        workshopRoomFingerprint(room);
        if(this.source.has(room.name))throw new Error('Duplicate regression room names.');
        this.source.set(room.name,copyWorkshopRoom(room));
      }
      if(!options||typeof options.createGame!=='function'||!wrInt(options.campaignSize,1,100))
        throw new Error('Regression runner needs a sandbox engine.');
      this.factory=options;
    }
    get state(){return this.statusValue;}
    get currentCase(){return this.suite.cases[this.index]?.id??null;}
    get completedCases(){return this.rows.length;}
    get requestedCases(){return this.suite.cases.length;}
    private resetCase(){this.sandbox?.dispose();this.sandbox=null;
      this.frame=0;this.segment=0;this.offset=0;this.events={};
      this.digest=2166136261;this.checkpoints=new Set();this.frameInputs=[];}
    private fail(test:WorkshopRegressionCase,field:string,observed:string,
      expected:string,message:string):WorkshopRegressionFailure {
      return {test:test.id,frame:this.frame,field,observed,expected,message};
    }
    private next():void {
      this.resetCase();
      const test=this.suite.cases[this.index];
      if(!test){this.statusValue='complete';return;}
      const room=this.source.get(test.room);
      if(!room||workshopRoomFingerprint(room)!==test.fingerprint){
        this.rows.push({id:test.id,title:test.title,room:test.room,status:'incompatible',
          frames:0,requestedFrames:test.totalFrames,stage:'ready',faults:0,fragments:0,
          relays:0,reality:0,markerChecks:0,markerFailures:0,
          failures:[this.fail(test,'room','missing or changed',test.fingerprint,
            'This test was recorded against different room geometry.')],events:{},traceDigest:'',});
        this.index++;this.next();return;
      }
      this.sandbox=new WorkshopSandbox(room,{...this.factory,
        maxFrames:Math.max(120,test.totalFrames)});
      this.sandbox.start();
      this.frameInputs=test.segments;
      this.checkpoints=new Set(test.markers.map(m=>m.frame));
    }
    start():void {
      if(this.statusValue!=='ready')throw new Error('Regression runner can only start once.');
      this.statusValue='running';this.next();
    }
    cancel():void {
      if(this.statusValue==='complete')return;
      this.statusValue='cancelled';this.sandbox?.dispose();this.sandbox=null;
    }
    private checkMarker(marker:WorkshopRegressionMarker,state:WorkshopSandboxSummary):WorkshopRegressionFailure[]{
      const test=this.suite.cases[this.index],errors:WorkshopRegressionFailure[]=[];
      const verify=(field:string,actual:unknown,expected:unknown)=>{
        if(actual!==expected)errors.push(this.fail(test,field,String(actual),String(expected),
          `Checkpoint '${marker.label}' differs in ${field}.`));
      };
      if(marker.reality!==undefined)verify('reality',state.reality,marker.reality);
      if(marker.fragments!==undefined)verify('fragments',state.collected,marker.fragments);
      if(marker.relays!==undefined)verify('relays',state.synchronized,marker.relays);
      if(marker.faults!==undefined)verify('faults',state.deaths,marker.faults);
      if(marker.stage!==undefined)verify('stage',state.stage,marker.stage);
      if(marker.event!==undefined)verify('event',state.event,marker.event);
      if(marker.gate){verify(`gate ${marker.gate.id}`,
        state.gateStatus.find(g=>g.id===marker.gate!.id)?.open,marker.gate.open);}
      if(marker.position){
        const dist=Math.hypot(state.player.x-marker.position.x,state.player.y-marker.position.y);
        if(dist>marker.position.tolerance)errors.push(this.fail(test,'position',
          `${state.player.x.toFixed(2)},${state.player.y.toFixed(2)}`,
          `${marker.position.x},${marker.position.y} ±${marker.position.tolerance}`,
          `Position left the tolerance at '${marker.label}'.`));
      }
      return errors;
    }
    private errorRows:WorkshopRegressionFailure[]=[];private markerChecks=0;
    private finalize(status?:'incomplete'):void {
      const test=this.suite.cases[this.index],state=this.sandbox!.summary();
      const expected=test.expected;
      const compare=(name:string,actual:unknown,wanted:unknown)=>{
        if(wanted!==undefined&&actual!==wanted)
          this.errorRows.push(this.fail(test,name,String(actual),String(wanted),`Final ${name} differs.`));};
      if(status!=='incomplete'){
        if(expected.stage==='won')compare('stage',state.stage,'won');
        else if(expected.stage==='playing')compare('stage',state.stage,'playing');
        else if(state.deaths<1)this.errorRows.push(this.fail(test,'faults',String(state.deaths),'>=1',
          'Expected at least one fault during this run.'));
        compare('faults',state.deaths,expected.faults);
        compare('fragments',state.collected,expected.fragments);
        compare('relays',state.synchronized,expected.relays);
        compare('reality',state.reality,expected.reality);
      }
      const result:WorkshopRegressionCaseResult={id:test.id,title:test.title,room:test.room,
        status:status??(this.errorRows.length?'failed':'passed'),frames:this.frame,
        requestedFrames:test.totalFrames,stage:state.stage,faults:state.deaths,
        fragments:state.collected,relays:state.synchronized,reality:state.reality,
        markerChecks:this.markerChecks,markerFailures:this.errorRows.filter(x=>x.message.startsWith('Checkpoint')).length,
        failures:wrClone(this.errorRows).slice(0,100),events:wrClone(this.events),
        traceDigest:this.digest.toString(16).padStart(8,'0')};
      this.rows.push(result);this.errorRows=[];this.markerChecks=0;
      this.index++;this.next();
    }
    advance(budget=240):WorkshopRegressionReport {
      if(this.statusValue!=='running')throw new Error('Regression runner is not running.');
      if(!wrInt(budget,1,1200))throw new Error('Invalid regression work budget.');
      let remaining=budget;
      while(remaining>0&&this.statusValue==='running'){
        const test=this.suite.cases[this.index];
        const sandbox=this.sandbox;
        if(!test||!sandbox){this.statusValue='complete';break;}
        if(this.frame===0){
          for(const marker of test.markers.filter(m=>m.frame===0)){
            this.markerChecks++;this.errorRows.push(...this.checkMarker(marker,sandbox.summary()));
          }
        }
        if(this.frame>=test.totalFrames){this.finalize();continue;}
        if(sandbox.stage==='won'){
          this.errorRows.push(this.fail(test,'duration',String(this.frame),String(test.totalFrames),
            'Room completed before the recorded input sequence ended.'));
          this.finalize('incomplete');continue;
        }
        const segment=this.frameInputs[this.segment];
        if(!segment)throw new Error('Regression input stream ended unexpectedly.');
        const state=sandbox.step(segment.input);
        this.frame++;this.offset++;remaining--;
        if(this.offset>=segment.frames){this.offset=0;this.segment++;}
        if(state.event)this.events[state.event]=(this.events[state.event]??0)+1;
        const data=JSON.stringify([this.frame,state.reality,state.player.x,state.player.y,
          state.collected,state.synchronized,state.deaths,state.stage,state.event]);
        for(let i=0;i<data.length;i++)this.digest=Math.imul(this.digest^data.charCodeAt(i),16777619)>>>0;
        if(this.checkpoints.has(this.frame)){
          this.markerChecks++;
          this.errorRows.push(...this.checkMarker(test.markers.find(m=>m.frame===this.frame)!,state));
        }
        if(this.frame>=test.totalFrames)this.finalize();
      }
      return this.report();
    }
    report():WorkshopRegressionReport {
      const cases=wrClone(this.rows);
      const count=(status:WorkshopRegressionCaseResult['status'])=>cases.filter(c=>c.status===status).length;
      return {format:'shiftverse-workshop-regression-report',schema:1,name:this.suite.name,
        total:this.suite.cases.length,passed:count('passed'),failed:count('failed'),
        incomplete:count('incomplete'),incompatible:count('incompatible'),
        checkedFrames:cases.reduce((n,c)=>n+c.frames,0)+this.frame,cases,
        notes:['Tests use independent fixed-step simulations and never modify official saves.',
          'A passing result supports only the stated observations for this room and engine version.',
          'Geometry fingerprints detect stale rooms; FNV checksums are not cryptographic signatures.']};
    }
    dispose():void {this.cancel();}
  }
  export function workshopRegressionReportText(report:WorkshopRegressionReport):string {
    const lines=[`${report.name}: ${report.passed}/${report.total} cases passed; `+
      `${report.failed} failed, ${report.incompatible} incompatible, ${report.incomplete} incomplete.`,
      `Checked ${report.checkedFrames} deterministic frames.`];
    for(const c of report.cases){lines.push(`${c.id} — ${c.status.toUpperCase()} · ${c.frames}/${c.requestedFrames} frames`);
      for(const issue of c.failures.slice(0,3))lines.push(`  ${issue.field}: ${issue.message}`);}
    lines.push(...report.notes);return lines.join('\n');
  }
}
