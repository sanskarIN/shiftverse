namespace SV {
  /** Local descriptive analytics for a cohort of manually selected workshop
   * recordings. No telemetry is sent and player identity is never retained. */
  export const WORKSHOP_ANALYTICS_FORMAT='shiftverse-workshop-analytics';
  export type WorkshopRunGroup='before'|'after'|'baseline'|'independent';
  export type WorkshopRunLabel={id:string;group:WorkshopRunGroup;note:string;added:number;
    record:WorkshopObservationRecord};
  export type WorkshopAnalyticsArchive={format:typeof WORKSHOP_ANALYTICS_FORMAT;schema:1;
    name:string;room:string;created:number;updated:number;runs:WorkshopRunLabel[]};
  export type WorkshopPercentiles={min:number;p25:number;median:number;p75:number;max:number;mean:number};
  export type WorkshopPhaseStat={reality:Reality;frames:number;share:number};
  export type WorkshopRunStats={id:string;group:WorkshopRunGroup;frames:number;
    seconds:number;won:boolean;faults:number;shifts:number;jumps:number;
    idleShare:number;distance:number;phase:WorkshopPhaseStat[]};
  export type WorkshopCohortMetric={runs:number;wins:number;partial:number;
    successRate:number;completionTime:WorkshopPercentiles|null;
    allDurations:WorkshopPercentiles;faults:WorkshopPercentiles;
    shifts:WorkshopPercentiles;idle:WorkshopPercentiles;distances:WorkshopPercentiles;
    phases:WorkshopPhaseStat[];coverage:{x:number;y:number;reality:Reality;count:number;share:number}[];
    anomalies:WorkshopAnalyticsFinding[]};
  export type WorkshopAnalyticsFinding={code:string;severity:'info'|'review';
    affected:string[];message:string;recommendation:string};
  export type WorkshopGroupComparison={room:string;before:WorkshopCohortMetric;
    after:WorkshopCohortMetric;deltaWinRate:number;deltaMedianTime:number|null;
    deltaMedianFaults:number;deltaMedianShifts:number;notes:string[]};
  const waCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const waInt=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&
    Number.isSafeInteger(v)&&v>=lo&&v<=hi;
  const waGroup=(v:unknown):v is WorkshopRunGroup=>v==='before'||v==='after'||v==='baseline'||v==='independent';
  const waSafe=(v:unknown,max:number)=>typeof v==='string'&&v.length<=max&&
    !/[\u0000-\u001f\u007f]/.test(v);
  const waRound=(x:number,digits=4)=>Number(x.toFixed(digits));
  function waQ(values:readonly number[],frac:number){const p=(values.length-1)*frac;
    const low=Math.floor(p),high=Math.ceil(p);
    return values[low]+(values[high]-values[low])*(p-low);
  }
  export function workshopPercentiles(values:readonly number[]):WorkshopPercentiles|null{
    if(!Array.isArray(values)||values.length===0)return null;
    if(values.length>20000||values.some(x=>typeof x!=='number'||!Number.isFinite(x)))
      throw new Error('Percentiles require a bounded array of finite numbers.');
    const sorted=[...values].sort((a,b)=>a-b);const sum=sorted.reduce((a,b)=>a+b,0);
    if(!Number.isFinite(sum))throw new Error('Aggregated percentile sum overflowed.');
    return {min:sorted[0],p25:waRound(waQ(sorted,.25)),median:waRound(waQ(sorted,.5)),
      p75:waRound(waQ(sorted,.75)),max:sorted[sorted.length-1],mean:waRound(sum/sorted.length)};
  }
  function waRecordValid(record:WorkshopObservationRecord):WorkshopObservationRecord{
    const checked=validateWorkshopObservation(record);
    const summary=checked.summary;
    if(!waInt(summary.jumps,0,200000)||!waInt(summary.switches,0,200000)||
      !waInt(summary.faults,0,200000)||!Number.isFinite(summary.idleRatio)||
      summary.idleRatio<0||summary.idleRatio>1||!Array.isArray(summary.phaseTime)||
      summary.phaseTime.length!==3||summary.phaseTime.some(v=>!Number.isFinite(v)||v<0)||
      !Array.isArray(summary.hotspots)||summary.hotspots.length>1000)
      throw new Error('Observation summary has invalid analysis metrics.');
    return checked;
  }
  const waEmpty=():WorkshopCohortMetric=>({runs:0,wins:0,partial:0,successRate:0,
    completionTime:null,allDurations:workshopPercentiles([0])!,faults:workshopPercentiles([0])!,
    shifts:workshopPercentiles([0])!,idle:workshopPercentiles([0])!,
    distances:workshopPercentiles([0])!,phases:[0,1,2].map(reality=>({reality:reality as Reality,frames:0,share:0})),
    coverage:[],anomalies:[]});
  export function summarizeWorkshopRuns(runs:readonly WorkshopRunLabel[]):WorkshopCohortMetric{
    if(!Array.isArray(runs)||runs.length>50)throw new Error('Cohort may contain at most 50 local recordings.');
    if(!runs.length)return waEmpty();
    const records=runs.map(({id,record})=>({id,record:waRecordValid(record)}));
    const room=records[0].record.room;
    if(records.some(x=>x.record.room!==room))throw new Error('Cannot aggregate different room names.');
    const wins=records.filter(x=>x.record.finished).length;
    const byValue=(key:'seconds'|'faults'|'switches'|'idleRatio'|'traveled')=>
      records.map(x=>x.record.summary[key]);
    const cumulative:[number,number,number]=[0,0,0];
    let totalFrames=0;
    const occupancy=new Map<string,{x:number;y:number;reality:Reality;count:number}>();
    for(const entry of records){
      const rec=entry.record;totalFrames+=rec.frames;
      for(let i=0;i<3;i++)cumulative[i]+=rec.summary.phaseTime[i];
      for(const point of rec.points){
        const x=Math.floor(Math.max(0,Math.min(959,point.x))/40)*40;
        const y=Math.floor(Math.max(0,Math.min(539,point.y))/40)*40;
        const key=`${point.reality}/${x}/${y}`;
        const prev=occupancy.get(key);
        if(prev)prev.count++;else occupancy.set(key,{x,y,reality:point.reality,count:1});
      }
    }
    const totalPhase=cumulative.reduce((a,b)=>a+b,0);
    const coverage=[...occupancy.values()].map(x=>({...x,share:waRound(x.count/
      records.reduce((sum,r)=>sum+r.record.points.length,0),6)}))
      .sort((a,b)=>b.count-a.count||a.reality-b.reality||a.x-b.x||a.y-b.y).slice(0,100);
    const completionTime=workshopPercentiles(records.filter(x=>x.record.finished)
      .map(x=>x.record.summary.seconds));
    const anomalies:WorkshopAnalyticsFinding[]=[];
    if(wins===0)anomalies.push({code:'no-witnessed-win',severity:'review',affected:records.map(x=>x.id),
      message:'No recording contains a witnessed room completion.',
      recommendation:'Run a complete manual playthrough and verify a replay before publishing.'});
    if(records.length<5)anomalies.push({code:'small-cohort',severity:'info',affected:records.map(x=>x.id),
      message:`Only ${records.length} playtest run(s) are included.`,
      recommendation:'Treat every comparison as descriptive, not statistical evidence.'});
    const extreme=records.filter(x=>x.record.summary.idleRatio>.8&&x.record.frames>=120);
    if(extreme.length)anomalies.push({code:'high-idle',severity:'review',affected:extreme.map(x=>x.id),
      message:'Some runs spent over 80% of input frames without movement.',
      recommendation:'Check discoverability of controls and whether the player was paused or stuck.'});
    const blocked=records.filter(x=>x.record.summary.blockedAttempts>=5);
    if(blocked.length)anomalies.push({code:'blocked-shifts',severity:'review',affected:blocked.map(x=>x.id),
      message:'Several reality changes were rejected by blocking geometry.',
      recommendation:'Review collision feedback and clue clarity; do not assume this is a bug.'});
    const deaths=records.filter(x=>x.record.summary.faults>=5);
    if(deaths.length)anomalies.push({code:'repeat-faults',severity:'review',affected:deaths.map(x=>x.id),
      message:'Some runs have repeated faults or restarts.',
      recommendation:'Inspect laser, gap and gate readability in a human playtest.'});
    const longest=Math.max(...byValue('seconds')),shortest=Math.min(...byValue('seconds'));
    if(shortest>0&&longest>shortest*5&&records.length>=3)
      anomalies.push({code:'duration-spread',severity:'info',affected:records.map(x=>x.id),
        message:'Run duration varies by over fivefold.',
        recommendation:'Segment by completion and input method before making a difficulty claim.'});
    return {runs:records.length,wins,partial:records.length-wins,successRate:waRound(wins/records.length),
      completionTime,allDurations:workshopPercentiles(byValue('seconds'))!,
      faults:workshopPercentiles(byValue('faults'))!,shifts:workshopPercentiles(byValue('switches'))!,
      idle:workshopPercentiles(byValue('idleRatio'))!,
      distances:workshopPercentiles(byValue('traveled'))!,
      phases:cumulative.map((frames,reality)=>({reality:reality as Reality,frames,
        share:totalPhase?waRound(frames/totalPhase):0})),coverage,anomalies};
  }
  export function compareWorkshopRunGroups(runs:readonly WorkshopRunLabel[],
    first:WorkshopRunGroup='before',second:WorkshopRunGroup='after'):WorkshopGroupComparison{
    if(first===second)throw new Error('Comparison groups must differ.');
    const a=runs.filter(x=>x.group===first),b=runs.filter(x=>x.group===second);
    if(!a.length||!b.length)throw new Error('Both comparison groups require at least one run.');
    if(a[0].record.room!==b[0].record.room)throw new Error('Comparison requires the same authored room.');
    const before=summarizeWorkshopRuns(a),after=summarizeWorkshopRuns(b);
    const notes=['This is a descriptive local comparison, not a randomized controlled study.',
      'Runs may differ in player experience, device, input method, level geometry or environment.',
      'Compare completion time only among runs that actually reached the exit.'];
    if(a.length<5||b.length<5)notes.push('Each group contains fewer than five runs. Interpret differences cautiously.');
    return {room:a[0].record.room,before,after,
      deltaWinRate:waRound(after.successRate-before.successRate),
      deltaMedianTime:before.completionTime&&after.completionTime?
        waRound(after.completionTime.median-before.completionTime.median):null,
      deltaMedianFaults:waRound(after.faults.median-before.faults.median),
      deltaMedianShifts:waRound(after.shifts.median-before.shifts.median),notes};
  }
  const waId=(n:number)=>`run-${String(n).padStart(4,'0')}`;
  export class WorkshopAnalyticsNotebook {
    private doc:WorkshopAnalyticsArchive;
    constructor(name:string,room:string,now=0){
      if(!waSafe(name,90)||!name.trim()||!waSafe(room,128)||!room.trim()||
        !waInt(now,0,Number.MAX_SAFE_INTEGER))throw new Error('Invalid local analysis name, room or timestamp.');
      this.doc={format:WORKSHOP_ANALYTICS_FORMAT,schema:1,name,room,created:now,updated:now,runs:[]};
    }
    get archive(){return waCopy(this.doc);}
    get size(){return this.doc.runs.length;}
    get room(){return this.doc.room;}
    add(record:WorkshopObservationRecord,group:WorkshopRunGroup,
      note='',now=this.doc.updated):WorkshopRunLabel{
      const checked=waRecordValid(record);
      if(checked.room!==this.doc.room)throw new Error('Playtest belongs to a different room.');
      if(!waGroup(group)||!waSafe(note,200)||!waInt(now,this.doc.updated,Number.MAX_SAFE_INTEGER))
        throw new Error('Invalid group, note or timestamp.');
      if(this.doc.runs.length>=50)throw new Error('Local analysis run capacity reached.');
      const used=new Set(this.doc.runs.map(r=>r.id));let index=1;
      while(used.has(waId(index)))index++;
      const entry:WorkshopRunLabel={id:waId(index),group,note,added:now,record:checked};
      this.doc.runs.push(entry);this.doc.updated=now;return waCopy(entry);
    }
    remove(id:string,now=this.doc.updated):boolean{
      if(!waInt(now,this.doc.updated,Number.MAX_SAFE_INTEGER))throw new Error('Invalid removal timestamp.');
      const index=this.doc.runs.findIndex(x=>x.id===id);if(index<0)return false;
      this.doc.runs.splice(index,1);this.doc.updated=now;return true;
    }
    update(id:string,group:WorkshopRunGroup,note:string,now=this.doc.updated):void{
      if(!waGroup(group)||!waSafe(note,200)||!waInt(now,this.doc.updated,Number.MAX_SAFE_INTEGER))
        throw new Error('Invalid metadata update.');
      const entry=this.doc.runs.find(x=>x.id===id);
      if(!entry)throw new Error('Unknown playtest ID.');
      entry.group=group;entry.note=note;this.doc.updated=now;
    }
    summary(group?:WorkshopRunGroup):WorkshopCohortMetric{
      if(group!==undefined&&!waGroup(group))throw new Error('Invalid cohort group.');
      return summarizeWorkshopRuns(group===undefined?this.doc.runs:this.doc.runs.filter(x=>x.group===group));
    }
    comparison(first:WorkshopRunGroup='before',second:WorkshopRunGroup='after'){
      return compareWorkshopRunGroups(this.doc.runs,first,second);
    }
    export():string{
      const text=JSON.stringify(this.doc,null,2)+'\n';
      if(text.length>4*1024*1024)throw new Error('Local cohort export exceeds 4 MiB.');
      return text;
    }
    static import(raw:string):WorkshopAnalyticsNotebook{
      if(typeof raw!=='string'||raw.length<4||raw.length>4*1024*1024)
        throw new Error('Cohort file is empty or exceeds 4 MiB.');
      let root:unknown;try{root=JSON.parse(raw);}catch{throw new Error('Cohort JSON is invalid.');}
      if(!root||typeof root!=='object'||Array.isArray(root))throw new Error('Cohort must be a JSON object.');
      const doc=root as WorkshopAnalyticsArchive;
      if(doc.format!==WORKSHOP_ANALYTICS_FORMAT||doc.schema!==1||
        !waSafe(doc.name,90)||!doc.name.trim()||!waSafe(doc.room,128)||!doc.room.trim()||
        !waInt(doc.created,0,Number.MAX_SAFE_INTEGER)||
        !waInt(doc.updated,doc.created,Number.MAX_SAFE_INTEGER)||
        !Array.isArray(doc.runs)||doc.runs.length>50)throw new Error('Invalid cohort metadata.');
      const book=new WorkshopAnalyticsNotebook(doc.name,doc.room,doc.created);
      const ids=new Set<string>();let lastDate=doc.created;
      for(const entry of doc.runs){
        if(!entry||!/^run-\d{4,}$/.test(entry.id)||ids.has(entry.id)||
          !waGroup(entry.group)||!waSafe(entry.note,200)||
          !waInt(entry.added,doc.created,doc.updated))throw new Error('Cohort contains invalid run metadata.');
        ids.add(entry.id);lastDate=Math.max(lastDate,entry.added);
        const check=waRecordValid(entry.record);
        if(check.room!==doc.room)throw new Error('Cohort contains a different room.');
        book.doc.runs.push({...entry,record:check});
      }
      if(doc.updated<lastDate)throw new Error('Cohort timestamps are inconsistent.');
      book.doc.updated=doc.updated;
      return book;
    }
  }
  export function workshopAnalyticsText(summary:WorkshopCohortMetric):string{
    if(!summary.runs)return 'No playtest runs were selected. Add recordings to inspect local evidence.';
    const percent=(v:number)=>`${(v*100).toFixed(1)}%`;
    const lines=[`Playtest samples: ${summary.runs} · ${summary.wins} witnessed wins · ${summary.partial} partial runs.`,
      `Completion fraction: ${percent(summary.successRate)} (descriptive only).`,
      `Median run: ${summary.allDurations.median.toFixed(2)}s · fault median ${summary.faults.median.toFixed(1)}.`,
      `Median successful run: ${summary.completionTime?summary.completionTime.median.toFixed(2)+'s':'not available'}.`,
      `Reality time: ${summary.phases.map(x=>['Prime','Inverse','Chrono'][x.reality]+' '+percent(x.share)).join(', ')}.`,
      `Most sampled cells: ${summary.coverage.slice(0,5).map(x=>`R${x.reality} ${x.x},${x.y}`).join('; ')||'none'}.`,
      ...summary.anomalies.map(x=>`[${x.severity}] ${x.message} ${x.recommendation}`),
      'Private local analysis only; sample counts do not prove a level is fair or solvable.'];
    return lines.join('\n');
  }
  export function workshopGroupComparisonText(report:WorkshopGroupComparison):string{
    return [`Room: ${report.room}`,
      `Before: ${report.before.runs} runs; ${report.before.wins} wins`,
      `After: ${report.after.runs} runs; ${report.after.wins} wins`,
      `Win fraction difference: ${(report.deltaWinRate*100).toFixed(1)} percentage points`,
      `Median success time difference: ${report.deltaMedianTime===null?'not comparable':report.deltaMedianTime.toFixed(2)+'s'}`,
      `Median fault difference: ${report.deltaMedianFaults.toFixed(1)}`,
      ...report.notes].join('\n');
  }
}
