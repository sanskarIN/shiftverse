namespace SV {
  export type PortfolioPanel={
    readonly count:number;
    readonly busy:boolean;
    readonly lastReport:PlaytestPortfolio|null;
    dispose():void;
  };
  /** Browser-only analysis of user-selected replay JSON; no persistence or API calls. */
  export function installPlaytestPortfolio(
    parent:HTMLElement,roomCount:number,
    createGame:(room:number)=>ReplayState&{readonly room?:Room;readonly event?:string;
      gateOpen?:(gate:Gate)=>boolean}
  ):PortfolioPanel {
    if(!Number.isSafeInteger(roomCount)||roomCount<1||roomCount>100){
      throw new Error('Portfolio tool requires a valid campaign size.');
    }
    const root=document.createElement('details');root.className='portfolio-tool';
    const summary=document.createElement('summary');
    summary.textContent='Multi-replay playtest coverage';
    const info=document.createElement('p');
    info.textContent='Select up to 40 ShiftVerse replay JSON files. Compare which realities, objectives and mechanics were actually observed. No files are uploaded.';
    const actions=document.createElement('div');actions.className='actions';
    const select=document.createElement('button');select.type='button';
    select.textContent='Select local replay files';
    const run=document.createElement('button');run.type='button';
    run.textContent='Analyze replay collection';
    const cancel=document.createElement('button');cancel.type='button';
    cancel.textContent='Cancel collection analysis';
    const exportReport=document.createElement('button');exportReport.type='button';
    exportReport.textContent='Export collection report';
    const clear=document.createElement('button');clear.type='button';
    clear.textContent='Clear selected replays';
    const input=document.createElement('input');input.type='file';input.multiple=true;
    input.accept='.json,application/json';input.hidden=true;
    input.setAttribute('aria-label','Local ShiftVerse replay JSON files');
    const status=document.createElement('p');
    status.className='portfolio-status';status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    const report=document.createElement('pre');
    report.className='portfolio-report';report.hidden=true;
    const style=document.createElement('style');style.textContent=[
      '.portfolio-tool{margin:10px 0;border:1px solid #456174;border-radius:8px;padding:8px}',
      '.portfolio-tool summary{font-weight:700;cursor:pointer}',
      '.portfolio-tool p{line-height:1.45}',
      '.portfolio-tool .actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-start}',
      '.portfolio-tool .actions button{font-size:12px;min-height:36px;padding:6px 10px}',
      '.portfolio-status{min-height:18px;color:#d2e7ef;white-space:pre-line}',
      '.portfolio-report{white-space:pre-wrap;overflow-wrap:anywhere;max-height:350px;overflow:auto;background:#091b26;padding:8px}',
      '.high-contrast .portfolio-tool{border-color:white}'
    ].join('');
    root.append(summary,info,actions,input,status,report,style);
    actions.append(select,run,cancel,exportReport,clear);
    parent.append(root);
    let candidates:PlaytestSample[]=[];
    let latest:PlaytestPortfolio|null=null;
    let working=false,disposed=false,stop=false;
    let selectionVersion=0;
    const say=(message:string)=>{
      if(!disposed&&status.textContent!==message)status.textContent=message;
    };
    const refresh=()=>{
      if(disposed)return;
      select.disabled=working;
      run.disabled=working||!candidates.length;
      cancel.disabled=!working;
      exportReport.disabled=working||!latest;
      clear.disabled=working||(!candidates.length&&!latest);
    };
    const reset=()=>{
      candidates=[];latest=null;report.textContent='';report.hidden=true;
      input.value='';selectionVersion++;
      refresh();
    };
    select.onclick=()=>{if(!working&&!disposed)input.click();};
    input.onchange=async()=>{
      if(disposed||working)return;
      const files=Array.from(input.files??[]);
      input.value='';
      const version=++selectionVersion;
      if(!files.length)return;
      if(files.length>40){say('Choose at most 40 replay files.');return;}
      if(files.some(file=>file.size===0||file.size>REPLAY_MAX_BYTES)){
        say('Each replay must be nonempty and no larger than 1 MB.');return;
      }
      if(files.reduce((sum,file)=>sum+file.size,0)>16*1024*1024){
        say('The selected files exceed the 16 MB collection limit.');return;
      }
      const next:PlaytestSample[]=[];
      try {
        for(let i=0;i<files.length;i++){
          if(disposed||version!==selectionVersion)return;
          const raw=await files[i].text();
          if(raw.length>REPLAY_MAX_BYTES)throw new Error('A replay exceeded the maximum JSON length.');
          const tape=parseReplay(raw,roomCount);
          const label=files[i].name.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,110);
          next.push({id:`trace-${String(i+1).padStart(2,'0')}`,label:label||`Trace ${i+1}`,replay:tape});
        }
        if(disposed||version!==selectionVersion)return;
        candidates=next;
        latest=null;report.hidden=true;report.textContent='';
        say(`${next.length} replay file(s) selected. Choose Analyze replay collection.`);
        refresh();
      }catch(error){
        say(error instanceof Error?error.message:'One of the replay files was not valid.');
      }
    };
    run.onclick=async()=>{
      if(disposed||working||!candidates.length)return;
      working=true;stop=false;latest=null;report.hidden=true;
      refresh();
      let lastPercent=-1;
      try {
        latest=await buildPlaytestPortfolioCooperatively(candidates,roomCount,createGame,
          (completed,total)=>{
            const percent=Math.floor(completed*100/total);
            if(percent!==lastPercent){lastPercent=percent;
              say(`Verifying ${candidates.length} local replays: ${percent}%`);}
          },()=>stop||disposed);
        if(disposed)return;
        report.textContent=describePlaytestPortfolio(latest);
        report.hidden=false;
        say(`Collection verified: ${latest.recordings} recordings across ${latest.perRoom.length} room(s).`);
      }catch(error){
        latest=null;
        say(error instanceof Error?error.message:'Unable to verify replay collection.');
      }finally{
        working=false;stop=false;refresh();
      }
    };
    cancel.onclick=()=>{if(working)stop=true;};
    exportReport.onclick=()=>{
      if(!latest||working||disposed)return;
      const blob=new Blob([JSON.stringify(latest,null,2)+'\n'],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;link.download='shiftverse-playtest-portfolio.json';
      document.body.appendChild(link);link.click();link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      say('Collection report exported locally.');
    };
    clear.onclick=()=>{
      if(working||disposed)return;
      reset();say('Selected replay files and report cleared from this page.');
    };
    refresh();
    return {
      get count(){return candidates.length;},
      get busy(){return working;},
      get lastReport(){return latest;},
      dispose(){
        if(disposed)return;
        stop=true;disposed=true;selectionVersion++;
        candidates=[];latest=null;
        select.onclick=null;run.onclick=null;cancel.onclick=null;
        exportReport.onclick=null;clear.onclick=null;input.onchange=null;
        root.remove();
      }
    };
  }
}
