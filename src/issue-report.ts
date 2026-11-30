namespace SV {
  /** Local playtest reports are drafts: publishing them is a human action. */
  export const ISSUE_REPORT_FORMAT='shiftverse-playtest-report';
  export const ISSUE_REPORT_SCHEMA=1;
  export const ISSUE_REPORT_MAX_BYTES=CAMPAIGN_REPLAY_MAX_BYTES+16384;
  export type IssueCategory='gameplay'|'controls'|'visual'|'audio'|'performance'|'accessibility'|'other';
  export type IssueSeverity='minor'|'major'|'blocking';
  export type IssueFields={
    title:string;
    category:IssueCategory;
    severity:IssueSeverity;
    observed:string;
    expected:string;
    reproduction:string;
  };
  export type IssueGameSnapshot={
    room:number;
    reality:Reality;
    x:number;
    y:number;
    elapsedSeconds:number;
    faults:number;
    shifts:number;
    fragments:number;
    relays:number;
    echoAnchored:boolean;
    status:'playing'|'won';
  };
  export type IssueReport={
    format:typeof ISSUE_REPORT_FORMAT;
    schema:typeof ISSUE_REPORT_SCHEMA;
    fields:IssueFields;
    snapshot:IssueGameSnapshot;
    replay?:ReplayTape|CampaignReplayTape;
    checksum:string;
  };
  export type IssueBuildOptions={
    roomCount:number;
    replay?:ReplayTape|CampaignReplayTape|null;
  };
  const issueCategories:readonly IssueCategory[]=[
    'gameplay','controls','visual','audio','performance','accessibility','other'
  ];
  const issueSeverities:readonly IssueSeverity[]=['minor','major','blocking'];
  const issueObject=(value:unknown):value is Record<string,unknown>=>
    !!value&&typeof value==='object'&&!Array.isArray(value);
  const issueSafeNumber=(value:unknown):value is number=>
    typeof value==='number'&&Number.isFinite(value);
  const issueSafeInt=(value:unknown):value is number=>
    typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
  const issueText=(value:unknown,label:string,max:number,required:boolean):string=>{
    if(typeof value!=='string')throw new Error(`${label} must be text.`);
    const clean=value.replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();
    if((required&&!clean)||clean.length>max){
      throw new Error(`${label} must have ${required?'1–':'0–'}${max} characters.`);
    }
    return clean;
  };
  export function normalizeIssueFields(fields:IssueFields):IssueFields {
    if(!issueObject(fields))throw new Error('Report fields must be an object.');
    const category=fields.category,severity=fields.severity;
    if(!issueCategories.includes(category))throw new Error('Select a valid issue category.');
    if(!issueSeverities.includes(severity))throw new Error('Select a valid issue severity.');
    return {title:issueText(fields.title,'Title',120,true),category,severity,
      observed:issueText(fields.observed,'Observed behavior',4000,true),
      expected:issueText(fields.expected,'Expected behavior',4000,false),
      reproduction:issueText(fields.reproduction,'Reproduction steps',4000,false)};
  }

  export function captureIssueSnapshot(game:ReplayState,roomCount:number):IssueGameSnapshot {
    if(!Number.isSafeInteger(roomCount)||roomCount<1||roomCount>100||
       !Number.isSafeInteger(game.level)||game.level<0||game.level>=roomCount||
       ![0,1,2].includes(game.reality)||!issueSafeNumber(game.p.x)||
       !issueSafeNumber(game.p.y)||!issueSafeNumber(game.elapsed)||game.elapsed<0||
       !issueSafeInt(game.deaths)||!issueSafeInt(game.shifts)||
       !(game.collected instanceof Set)||!(game.relays instanceof Set)||
       !['playing','won'].includes(game.status)){
      throw new Error('Cannot attach a corrupted game state to a playtest report.');
    }
    return {room:game.level,reality:game.reality as Reality,
      x:Math.round(game.p.x*10)/10,y:Math.round(game.p.y*10)/10,
      elapsedSeconds:Math.round(game.elapsed*100)/100,
      faults:game.deaths,shifts:game.shifts,
      fragments:game.collected.size,relays:game.relays.size,
      echoAnchored:game.echo!==null,status:game.status};
  }
  function normalizeIssueSnapshot(value:unknown,roomCount:number):IssueGameSnapshot {
    if(!issueObject(value)||!issueSafeInt(value.room)||value.room>=roomCount||
       ![0,1,2].includes(value.reality as number)||!issueSafeNumber(value.x)||
       !issueSafeNumber(value.y)||!issueSafeNumber(value.elapsedSeconds)||value.elapsedSeconds<0||
       !issueSafeInt(value.faults)||!issueSafeInt(value.shifts)||
       !issueSafeInt(value.fragments)||!issueSafeInt(value.relays)||
       typeof value.echoAnchored!=='boolean'||
       (value.status!=='playing'&&value.status!=='won')){
      throw new Error('Playtest report contains an invalid game snapshot.');
    }
    return {room:value.room,reality:value.reality as Reality,
      x:value.x,y:value.y,elapsedSeconds:value.elapsedSeconds,
      faults:value.faults,shifts:value.shifts,
      fragments:value.fragments,relays:value.relays,
      echoAnchored:value.echoAnchored,status:value.status};
  }
  function normalizeIssueReplay(value:unknown,roomCount:number):ReplayTape|CampaignReplayTape|undefined {
    if(value===undefined||value===null)return undefined;
    if(!issueObject(value))throw new Error('Playtest attachment must be a replay object.');
    if(value.format===REPLAY_FORMAT)return parseReplay(JSON.stringify(value),roomCount);
    if(value.format===CAMPAIGN_REPLAY_FORMAT)return parseCampaignReplay(JSON.stringify(value),roomCount);
    throw new Error('Unsupported playtest replay attachment.');
  }
  function issueChecksum(fields:IssueFields,snapshot:IssueGameSnapshot,replay?:ReplayTape|CampaignReplayTape):string {
    const included=replay?JSON.stringify(replay):'';
    return replayHashString(JSON.stringify([fields,snapshot,included]));
  }

  export function createIssueReport(
    game:ReplayState,fields:IssueFields,options:IssueBuildOptions
  ):IssueReport {
    const normalized=normalizeIssueFields(fields);
    const snapshot=captureIssueSnapshot(game,options.roomCount);
    const replay=normalizeIssueReplay(options.replay,options.roomCount);
    return {format:ISSUE_REPORT_FORMAT,schema:ISSUE_REPORT_SCHEMA,fields:normalized,snapshot,
      ...(replay?{replay}:{}),checksum:issueChecksum(normalized,snapshot,replay)};
  }

  /** Strict parse means imported reports cannot smuggle unverified controls. */
  export function parseIssueReport(raw:string,roomCount:number):IssueReport {
    if(typeof raw!=='string'||raw.length===0||raw.length>ISSUE_REPORT_MAX_BYTES){
      throw new Error('Playtest report is empty or too large.');
    }
    let value:unknown;
    try{value=JSON.parse(raw);}catch{throw new Error('Playtest report must be valid JSON.');}
    if(!issueObject(value)||value.format!==ISSUE_REPORT_FORMAT||value.schema!==ISSUE_REPORT_SCHEMA){
      throw new Error('Unsupported playtest report version.');
    }
    const fields=normalizeIssueFields(value.fields as IssueFields);
    const snapshot=normalizeIssueSnapshot(value.snapshot,roomCount);
    const replay=normalizeIssueReplay(value.replay,roomCount);
    const checksum=issueChecksum(fields,snapshot,replay);
    if(checksum!==value.checksum)throw new Error('Playtest report checksum does not match its content.');
    return {format:ISSUE_REPORT_FORMAT,schema:ISSUE_REPORT_SCHEMA,fields,snapshot,
      ...(replay?{replay}:{}),checksum};
  }

  /** GitHub-rendered Markdown with HTML escaped: no executable report markup. */
  const escapeIssueMarkdown=(value:string):string=>value
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\u0060/g,'\\`');
  export function issueReportMarkdown(report:IssueReport):string {
    const {fields,snapshot}=report;
    const named=['Prime','Inverse','Chrono'][snapshot.reality];
    return [
      `# ${escapeIssueMarkdown(fields.title)}`,
      '',`**Category:** ${fields.category} · **Priority:** ${fields.severity}`,
      '', '## Observed behavior','',escapeIssueMarkdown(fields.observed),
      '', '## Expected behavior','',escapeIssueMarkdown(fields.expected)||'Not specified.',
      '', '## Steps to reproduce','',escapeIssueMarkdown(fields.reproduction)||'See attached replay if provided.',
      '', '## Gameplay context','',
      `- Room ${snapshot.room+1}, ${named} reality`,
      `- Approximate player position: (${snapshot.x}, ${snapshot.y})`,
      `- Session time: ${snapshot.elapsedSeconds}s; faults: ${snapshot.faults}; shifts: ${snapshot.shifts}`,
      `- Collected fragments: ${snapshot.fragments}; activated relays: ${snapshot.relays}`,
      `- Echo: ${snapshot.echoAnchored?'anchored':'not anchored'}; session: ${snapshot.status}`,
      '',`**Replay attached in JSON:** ${report.replay?'Yes; review before posting':'No'}`,
      '', '_This report was prepared locally. Publication and attachment are manual._',''
    ].join('\n');
  }
  export function issueReportJson(report:IssueReport):string {return JSON.stringify(report,null,2)+'\n';}

  export type IssueReportUIOptions={
    getGame:()=>ReplayState;
    roomCount:number;
    getReplay?:()=>ReplayTape|CampaignReplayTape|null;
  };
  export type IssueReportControl={dispose():void};
  export function installIssueReporter(options:IssueReportUIOptions,target:ParentNode=document):IssueReportControl {
    const anchor=target.querySelector('.replay-lab')??target.querySelector('.backup');
    if(!anchor||!anchor.parentNode||target.querySelector('#issueReporter'))return {dispose(){}};
    const root=document.createElement('details');root.id='issueReporter';
    root.className='issue-reporter';
    const summary=document.createElement('summary');
    summary.textContent='Create a local bug report';
    const intro=document.createElement('p');
    intro.textContent='Write what happened. You control whether a replay is included. Downloads stay on your device; nothing is posted to GitHub.';
    const makeField=(name:string,tag:'input'|'textarea',id:string,max:number)=>{
      const wrapper=document.createElement('label');wrapper.textContent=name;
      wrapper.htmlFor=id;
      const element=document.createElement(tag);element.id=id;element.maxLength=max;
      if(tag==='textarea')(element as HTMLTextAreaElement).rows=3;
      return {wrapper,element};
    };
    const title=makeField('Short issue title','input','issueTitle',120);
    const observed=makeField('What actually happened?','textarea','issueObserved',4000);
    const expected=makeField('What should have happened?','textarea','issueExpected',4000);
    const steps=makeField('Steps to reproduce','textarea','issueSteps',4000);
    const category=document.createElement('select');category.id='issueCategory';
    for(const kind of issueCategories){const option=document.createElement('option');option.value=kind;option.textContent=kind;category.append(option);}
    const categoryLabel=document.createElement('label');categoryLabel.htmlFor='issueCategory';categoryLabel.textContent='Category';
    const priority=document.createElement('select');priority.id='issueSeverity';
    for(const kind of issueSeverities){const option=document.createElement('option');option.value=kind;option.textContent=kind;priority.append(option);}
    const priorityLabel=document.createElement('label');priorityLabel.htmlFor='issueSeverity';priorityLabel.textContent='Priority';
    const attachLabel=document.createElement('label');
    const attach=document.createElement('input');attach.type='checkbox';attach.id='issueAttachReplay';
    attachLabel.append(attach,' Attach the current replay (optional; inspect it before sharing)');
    const previewButton=document.createElement('button');previewButton.textContent='Generate preview';previewButton.type='button';
    const jsonButton=document.createElement('button');jsonButton.textContent='Download report JSON';jsonButton.type='button';
    const mdButton=document.createElement('button');mdButton.textContent='Download GitHub issue draft';mdButton.type='button';
    const status=document.createElement('p');status.setAttribute('role','status');status.className='issue-status';
    const preview=document.createElement('textarea');preview.readOnly=true;preview.rows=9;
    preview.setAttribute('aria-label','Copyable Markdown report preview');preview.hidden=true;
    const fields=document.createElement('div');fields.className='issue-fields';
    fields.append(title.wrapper,title.element,categoryLabel,category,priorityLabel,priority,
      observed.wrapper,observed.element,expected.wrapper,expected.element,
      steps.wrapper,steps.element,attachLabel);
    const actions=document.createElement('div');actions.className='actions';
    actions.append(previewButton,jsonButton,mdButton);
    const style=document.createElement('style');style.textContent=[
      '.issue-reporter{border:1px solid #395b6d;padding:10px 12px;margin:8px 0;border-radius:9px;font-size:12px}',
      '.issue-reporter summary{font-weight:700;cursor:pointer}',
      '.issue-reporter p{line-height:1.5}',
      '.issue-fields{display:grid;grid-template-columns:1fr;gap:5px;margin:10px 0}',
      '.issue-fields label{font-weight:600;margin-top:4px}',
      '.issue-fields input:not([type=checkbox]),.issue-fields textarea,.issue-fields select,.issue-reporter>textarea{font:12px/1.45 ui-monospace,monospace;border-radius:5px;border:1px solid #537283;padding:8px;background:#111e2f;color:#eff7ff;max-width:100%;width:100%;box-sizing:border-box}',
      '.issue-reporter .actions{display:flex;flex-wrap:wrap;gap:7px}',
      '.issue-reporter button{font-size:12px;min-height:36px}',
      '.issue-reporter>textarea{white-space:pre-wrap}',
      '.issue-status{color:#b8e7dc}',
      '.high-contrast .issue-reporter{border-color:white}',
      '.high-contrast .issue-fields input,.high-contrast .issue-fields textarea,.high-contrast .issue-fields select{background:black;color:white;border-color:white}'
    ].join('');
    root.append(summary,intro,fields,actions,status,preview,style);
    anchor.parentNode.insertBefore(root,anchor.nextSibling);
    let latest:IssueReport|null=null,disposed=false;
    const read=():IssueFields=>({title:title.element.value,category:category.value as IssueCategory,
      severity:priority.value as IssueSeverity,observed:observed.element.value,
      expected:expected.element.value,reproduction:steps.element.value});
    const build=():IssueReport|null=>{
      try{
        const replay=attach.checked?options.getReplay?.():null;
        if(attach.checked&&!replay)throw new Error('No recorded replay is available to attach.');
        const report=createIssueReport(options.getGame(),read(),{roomCount:options.roomCount,replay});
        latest=report;
        preview.value=issueReportMarkdown(report);
        preview.hidden=false;
        status.textContent=`Report generated locally. ${report.replay?'Replay included.':'No replay included.'} Review before sharing.`;
        return report;
      }catch(error){
        latest=null;preview.hidden=true;
        status.textContent=error instanceof Error?error.message:'Report validation failed.';
        return null;
      }
    };
    const download=(body:string,name:string,type:string)=>{
      const blob=new Blob([body],{type}),url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    previewButton.onclick=()=>{build();};
    jsonButton.onclick=()=>{
      const report=build();if(!report)return;
      download(issueReportJson(report),'shiftverse-bug-report.json','application/json');
    };
    mdButton.onclick=()=>{
      const report=build();if(!report)return;
      download(issueReportMarkdown(report),'shiftverse-github-issue-draft.md','text/markdown');
    };
    return {dispose(){
      if(disposed)return;
      disposed=true;latest=null;previewButton.onclick=null;jsonButton.onclick=null;mdButton.onclick=null;
      root.remove();
    }};
  }
}
