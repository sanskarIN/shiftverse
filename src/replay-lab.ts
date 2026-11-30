namespace SV {
  export type ReplayCaptureStatus = 'idle'|'recording'|'ready';

  /**
   * Live recording does not change game physics: it only replaces the single
   * fixed-step call with a recording-aware equivalent during an opt-in session.
   */
  export class ReplayCapture {
    private recorder:ReplayRecorder|null=null;
    private origin:ReplayState|null=null;
    private tape:ReplayTape|null=null;
    constructor(readonly roomCount:number){
      if(!Number.isSafeInteger(roomCount)||roomCount<1||roomCount>100){
        throw new Error('ReplayCapture requires a valid room count.');
      }
    }
    get status():ReplayCaptureStatus {
      if(this.recorder)return 'recording';
      return this.tape?'ready':'idle';
    }
    get frameCount():number {return this.recorder?.frameCount??this.tape?.frameCount??0;}
    get recordingRoom():number|null {return this.origin?.level??null;}
    get latest():ReplayTape|null {
      return this.tape?parseReplay(JSON.stringify(this.tape),this.roomCount):null;
    }
    begin(game:ReplayState):void {
      if(this.recorder)throw new Error('Stop the previous recording first.');
      this.origin=game;
      this.recorder=new ReplayRecorder(game);
      this.tape=null;
    }
    /**
     * Consume gameplay input whether or not recording is active. Replacing the
     * entire Game instance cancels the trace to prevent mixing two timelines.
     */
    step(game:ReplayState,input:Input):void {
      if(this.recorder&&game!==this.origin)this.abandon();
      if(this.recorder){
        try{
          this.recorder.tick(game,input);
        }catch(error){
          this.abandon();
          throw error;
        }
        if(game.status==='won'||game.level!==this.recorder.startLevel)this.stop();
      }else game.step(input,STEP);
    }
    stop():ReplayTape|null {
      if(!this.recorder)return this.latest;
      if(this.recorder.frameCount===0){
        this.abandon();return null;
      }
      const completed=this.recorder.finish(this.roomCount);
      this.recorder=null;
      this.origin=null;
      this.tape=completed;
      return this.latest;
    }
    abandon():void {
      this.recorder=null;
      this.origin=null;
      this.tape=null;
    }
  }

  export type ReplayProgress={frame:number;total:number;percent:number};
  export type ReplayClock={yieldControl():Promise<void>};
  const defaultReplayClock:ReplayClock={
    yieldControl:()=>new Promise<void>(resolve=>window.setTimeout(resolve,0))
  };

  /**
   * Run untrusted imported recordings in a separate Game instance, never in
   * the user's current campaign. Yield periodically for browser interactivity.
   */
  export async function verifyReplayCooperatively(
    raw:string,
    roomCount:number,
    createGame:(level:number)=>ReplayState,
    onProgress:(progress:ReplayProgress)=>void=()=>{},
    shouldCancel:()=>boolean=()=>false,
    clock:ReplayClock=defaultReplayClock
  ):Promise<ReplayVerification> {
    const tape=parseReplay(raw,roomCount);
    const game=createGame(tape.startLevel),player=new ReplayPlayer(tape,game);
    const batchSize=240;
    let lastPercent=-1;
    while(!player.complete){
      if(shouldCancel())throw new Error('Replay verification was cancelled.');
      player.advance(Math.min(batchSize,tape.frameCount-player.position));
      const percent=Math.floor(player.position*100/tape.frameCount);
      if(percent!==lastPercent){
        onProgress({frame:player.position,total:tape.frameCount,percent});
        lastPercent=percent;
      }
      if(!player.complete)await clock.yieldControl();
    }
    return player.verify();
  }

  export type ReplayLabOptions={
    getGame:()=>ReplayState;
    getMode:()=>string;
    restartRoom:(room:number)=>void;
    createGame:(room:number)=>ReplayState;
    roomCount:number;
  };
  export type ReplayLabControl={
    step(input:Input):void;
    drawGhost(context:CanvasRenderingContext2D):boolean;
    dispose():void;
    readonly status:ReplayCaptureStatus;
    readonly campaignStatus:CampaignCaptureStatus;
    readonly latestReplay:ReplayTape|null;
    readonly latestCampaign:CampaignReplayTape|null;
  };

  function replayDownload(text:string,filename:string):void {
    const blob=new Blob([text],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download=filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  /** Collapsed, opt-in developer aid with no network calls or progress writes. */
  export function installReplayLab(options:ReplayLabOptions):ReplayLabControl {
    const capture=new ReplayCapture(options.roomCount);
    const campaign=new CampaignRecorder(options.roomCount);
    const ghost=new GhostOverlay({getGame:options.getGame,getMode:options.getMode});
    const parent=document.querySelector('.backup');
    if(!parent||!parent.parentNode){
      return {
        step(input){options.getGame().step(input,STEP);},
        drawGhost(){return false;},
        dispose(){},
        get status():ReplayCaptureStatus{return 'idle';},
        get campaignStatus():CampaignCaptureStatus{return 'idle';},
        get latestReplay():ReplayTape|null{return null;},
        get latestCampaign():CampaignReplayTape|null{return null;}
      };
    }
    const root=document.createElement('details');
    root.className='replay-lab';
    const summary=document.createElement('summary');
    summary.textContent='Playtest tools · record a bug reproduction';
    const intro=document.createElement('p');
    intro.textContent='Record one room or the full campaign. Recording restarts at the selected starting point. Nothing is uploaded; all replays remain local JSON files.';
    const actions=document.createElement('div');
    actions.className='actions';
    const record=document.createElement('button');
    record.type='button';record.textContent='Start room recording';
    const stop=document.createElement('button');
    stop.type='button';stop.textContent='Stop recording';
    const startCampaign=document.createElement('button');
    startCampaign.type='button';startCampaign.textContent='Record full campaign';
    const stopCampaign=document.createElement('button');
    stopCampaign.type='button';stopCampaign.textContent='Stop campaign recording';
    const exportCampaign=document.createElement('button');
    exportCampaign.type='button';exportCampaign.textContent='Export campaign replay';
    const exportButton=document.createElement('button');
    exportButton.type='button';exportButton.textContent='Export replay';
    const verify=document.createElement('button');
    verify.type='button';verify.textContent='Verify replay file';
    const preview=document.createElement('button');
    preview.type='button';preview.textContent='Preview recorded route';
    const makeHeatmap=document.createElement('button');
    makeHeatmap.type='button';makeHeatmap.textContent='View replay heatmap';
    const compareHeatmap=document.createElement('button');
    compareHeatmap.type='button';compareHeatmap.textContent='Compare replay heatmaps';
    const exportHeatmapDifference=document.createElement('button');
    exportHeatmapDifference.type='button';exportHeatmapDifference.textContent='Export heatmap differences';
    const inspectCoverage=document.createElement('button');
    inspectCoverage.type='button';inspectCoverage.textContent='Inspect mechanics coverage';
    const exportCoverage=document.createElement('button');
    exportCoverage.type='button';exportCoverage.textContent='Export mechanics coverage';
    const exportHeatmap=document.createElement('button');
    exportHeatmap.type='button';exportHeatmap.textContent='Export heatmap';
    const analyzeCampaign=document.createElement('button');
    analyzeCampaign.type='button';analyzeCampaign.textContent='Analyze campaign recording';
    const exportCampaignAnalysis=document.createElement('button');
    exportCampaignAnalysis.type='button';exportCampaignAnalysis.textContent='Export campaign analysis';
    const openTheatre=document.createElement('button');
    openTheatre.type='button';openTheatre.textContent='Inspect replay frame by frame';
    const compare=document.createElement('button');
    compare.type='button';compare.textContent='Compare two room replays';
    const exportComparison=document.createElement('button');
    exportComparison.type='button';exportComparison.textContent='Export comparison';
    const toggleGhost=document.createElement('button');
    toggleGhost.type='button';toggleGhost.textContent='Show replay ghost';
    const cancel=document.createElement('button');
    cancel.type='button';cancel.textContent='Cancel verification';
    const input=document.createElement('input');
    input.type='file';input.accept='.json,application/json';input.hidden=true;
    const routePreview=document.createElement('figure');
    routePreview.className='replay-route-preview';routePreview.hidden=true;
    const routeCanvas=document.createElement('canvas');
    routeCanvas.width=600;routeCanvas.height=338;
    routeCanvas.setAttribute('aria-label','Replay travel path coloured by reality, with event markers');
    routeCanvas.setAttribute('role','img');
    const routeText=document.createElement('figcaption');
    routeText.className='replay-route-summary';
    routePreview.append(routeCanvas,routeText);
    const campaignText=document.createElement('pre');
    campaignText.className='replay-campaign-report';campaignText.hidden=true;
    const heatmapFigure=document.createElement('figure');
    heatmapFigure.className='replay-heatmap';heatmapFigure.hidden=true;
    const heatmapCanvas=document.createElement('canvas');
    heatmapCanvas.width=640;heatmapCanvas.height=360;
    heatmapCanvas.setAttribute('role','img');
    heatmapCanvas.setAttribute('aria-label','Observed replay time density and events in the selected reality');
    const heatmapControls=document.createElement('div');heatmapControls.className='actions';
    for(let i=0;i<3;i++){
      const button=document.createElement('button');button.type='button';
      button.dataset.heatmapReality=String(i);button.textContent=['Prime','Inverse','Chrono'][i];
      heatmapControls.appendChild(button);
    }
    const heatmapCaption=document.createElement('figcaption');
    heatmapCaption.className='replay-heatmap-caption';
    heatmapFigure.append(heatmapCanvas,heatmapControls,heatmapCaption);
    const coverageText=document.createElement('pre');
    coverageText.className='replay-coverage-report';coverageText.hidden=true;
    const heatmapDiffText=document.createElement('pre');
    heatmapDiffText.className='replay-heatmap-difference';heatmapDiffText.hidden=true;
    const comparisonText=document.createElement('pre');
    comparisonText.className='replay-comparison-report';comparisonText.hidden=true;
    const output=document.createElement('p');
    output.className='replay-lab-status';output.setAttribute('role','status');
    output.setAttribute('aria-live','polite');
    const style=document.createElement('style');
    style.textContent=[
      '.replay-lab{border:1px solid #294154;border-radius:9px;padding:9px 12px;margin:8px 0;font-size:12px}',
      '.replay-lab summary{cursor:pointer;font-weight:700}',
      '.replay-lab .actions{justify-content:flex-start;flex-wrap:wrap}',
      '.replay-lab button{font-size:12px;padding:7px 12px;min-height:36px}',
      '.replay-lab-status{color:#c1e4ea;min-height:18px;white-space:pre-line}',
      '.replay-route-preview{margin:10px 0;max-width:640px}',
      '.replay-comparison-report,.replay-campaign-report,.replay-coverage-report,.replay-heatmap-difference{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;background:#091b26;padding:8px;border:1px solid #37586b}',
      '.replay-route-preview canvas,.replay-heatmap canvas{display:block;width:100%;height:auto;background:#071523;border:1px solid #37586b;border-radius:5px}',
      '.replay-heatmap{margin:10px 0;max-width:640px}',
      '.replay-heatmap-caption{white-space:pre-line;line-height:1.45;color:#dbe8f6}',
      '.replay-route-summary{margin-top:6px;white-space:pre-line;color:#dbe8f6;line-height:1.5}',
      '.high-contrast .replay-lab{border-color:white}',
      '@media(max-width:550px){.replay-lab button{min-height:42px}}'
    ].join('');
    root.append(summary,intro,actions,input,output,routePreview,heatmapFigure,comparisonText,heatmapDiffText,coverageText,campaignText,style);
    actions.append(record,stop,exportButton,startCampaign,stopCampaign,exportCampaign,verify,preview,toggleGhost,compare,exportComparison,openTheatre,makeHeatmap,exportHeatmap,compareHeatmap,exportHeatmapDifference,inspectCoverage,exportCoverage,analyzeCampaign,exportCampaignAnalysis,cancel);
    parent.parentNode.insertBefore(root,parent.nextSibling);
    const portfolio=installPlaytestPortfolio(root,options.roomCount,options.createGame);
    const theatre=installReplayTheatre(root,{roomCount:options.roomCount,createGame:options.createGame,getMode:options.getMode});
    let importedRaw:string|null=null;
    let importedCampaignRaw:string|null=null;
    let heatmapLatest:HeatmapSummary|null=null;
    let heatmapComparisonLatest:HeatmapChangeReport|null=null;
    let coverageLatest:CoverageReport|null=null;
    let heatmapReality:Reality=0;
    let campaignAnalysisLatest:CampaignAnalysis|null=null;
    let comparisonLatest:ReplayComparison|null=null;
    let verificationActive=false;
    let cancelled=false;
    let lastMessage='';
    let disposed=false;
    const message=(value:string)=>{
      if(value!==lastMessage){output.textContent=value;lastMessage=value;}
    };
    const refresh=()=>{
      if(disposed)return;
      const isPlay=options.getMode()==='play';
      record.disabled=!isPlay||capture.status==='recording'||campaign.status==='recording'||verificationActive;
      stop.disabled=capture.status!=='recording';
      startCampaign.disabled=!isPlay||capture.status==='recording'||campaign.status==='recording'||verificationActive;
      stopCampaign.disabled=campaign.status!=='recording';
      exportCampaign.disabled=campaign.status!=='ready';
      exportButton.disabled=capture.status!=='ready';
      verify.disabled=verificationActive;
      preview.disabled=verificationActive||(capture.status!=='ready'&&!importedRaw);
      toggleGhost.disabled=verificationActive||(capture.status!=='ready'&&!importedRaw);
      toggleGhost.textContent=ghost.active?'Hide replay ghost':'Show replay ghost';
      compare.disabled=verificationActive||!importedRaw||capture.status!=='ready';
      exportComparison.disabled=!comparisonLatest;
      openTheatre.disabled=verificationActive||(capture.status!=='ready'&&!importedRaw);
      analyzeCampaign.disabled=verificationActive||(campaign.status!=='ready'&&!importedCampaignRaw);
      exportCampaignAnalysis.disabled=!campaignAnalysisLatest;
      makeHeatmap.disabled=verificationActive||(capture.status!=='ready'&&!importedRaw);
      exportHeatmap.disabled=!heatmapLatest;
      compareHeatmap.disabled=verificationActive||!importedRaw||capture.status!=='ready';
      exportHeatmapDifference.disabled=!heatmapComparisonLatest;
      inspectCoverage.disabled=verificationActive||(capture.status!=='ready'&&!importedRaw);
      exportCoverage.disabled=!coverageLatest;
      cancel.disabled=!verificationActive;
      if(campaign.status==='recording'&&root.open){
        message(`Campaign recording: room ${options.getGame().level+1}, ${campaign.frameCount} frames.`);
      }else if(capture.status==='recording'&&root.open){
        message(`Recording ${capture.frameCount} frames · ${Math.floor(capture.frameCount/120)} seconds (simulation time).`);
      }
    };
    record.onclick=()=>{
      if(options.getMode()!=='play'||verificationActive||capture.status==='recording'||campaign.status==='recording')return;
      const level=options.getGame().level;
      importedRaw=null;routePreview.hidden=true;heatmapLatest=null;heatmapFigure.hidden=true;comparisonLatest=null;comparisonText.hidden=true;
      heatmapComparisonLatest=null;heatmapDiffText.hidden=true;coverageLatest=null;coverageText.hidden=true;ghost.detach();
      options.restartRoom(level);
      const fresh=options.getGame();
      if(fresh.level!==level){message('Unable to restart the selected room.');return;}
      try{capture.begin(fresh);message(`Recording room ${level+1}. Stop when you reproduce the problem.`);}
      catch(error){message(error instanceof Error?error.message:'Unable to start recording.');}
      refresh();
    };
    stop.onclick=()=>{
      if(capture.status!=='recording')return;
      try{
        const tape=capture.stop();
        message(tape?`Replay saved locally in memory: ${tape.frameCount} frames. Choose Export replay.`:
          'No frames recorded. Start a new recording.');
      }catch(error){capture.abandon();message(error instanceof Error?error.message:'Unable to stop recording.');}
      refresh();
    };
    startCampaign.onclick=()=>{
      if(options.getMode()!=='play'||verificationActive||capture.status==='recording'||campaign.status==='recording')return;
      importedRaw=null;routePreview.hidden=true;heatmapLatest=null;heatmapFigure.hidden=true;comparisonLatest=null;comparisonText.hidden=true;
      heatmapComparisonLatest=null;heatmapDiffText.hidden=true;coverageLatest=null;coverageText.hidden=true;ghost.detach();
      options.restartRoom(0);
      const fresh=options.getGame();
      if(fresh.level!==0){message('Unable to restart the campaign from room one.');return;}
      try{
        campaign.begin(fresh);
        message('Campaign recording started from room one. Progress through the game normally.');
      }catch(error){message(error instanceof Error?error.message:'Unable to record the campaign.');}
      refresh();
    };
    stopCampaign.onclick=()=>{
      if(campaign.status!=='recording')return;
      try{
        const result=campaign.stop();
        campaignAnalysisLatest=null;campaignText.hidden=true;
        message(result?`Partial campaign replay saved: ${result.segments.length} rooms and ${result.frameCount} frames.`:
          'No campaign frames were recorded.');
      }catch(error){campaign.abandon();message(error instanceof Error?error.message:'Campaign recording failed.');}
      refresh();
    };
    exportCampaign.onclick=()=>{
      const tape=campaign.latest;
      if(!tape)return;
      replayDownload(JSON.stringify(tape,null,2)+'\n','shiftverse-campaign-replay.json');
      message(`${tape.mode==='complete'?'Full':'Partial'} campaign replay exported locally.`);
    };
    exportButton.onclick=()=>{
      const tape=capture.latest;
      if(!tape)return;
      replayDownload(JSON.stringify(tape,null,2)+'\n',`shiftverse-replay-room-${String(tape.startLevel+1).padStart(2,'0')}.json`);
      message('Replay exported. You can attach it to a bug report after reviewing its contents.');
    };
    verify.onclick=()=>{if(!verificationActive)input.click();};
    preview.onclick=async()=>{
      if(verificationActive)return;
      const source=importedRaw??(capture.latest?JSON.stringify(capture.latest):null);
      if(!source){message('Record or verify a replay first.');return;}
      verificationActive=true;cancelled=false;routePreview.hidden=true;refresh();
      try{
        const timeline=await makeReplayTimelineCooperatively(source,options.roomCount,
          options.createGame,()=>{},()=>cancelled||disposed);
        const context=routeCanvas.getContext('2d');
        if(!context)throw new Error('Canvas 2D is not available for the route preview.');
        drawReplayTimeline(context,timeline);
        routeText.textContent=describeReplayTimeline(timeline);
        routePreview.hidden=false;
        message(`Route preview ready: ${timeline.frames} verified frames. View the diagram and textual summary below.`);
      }catch(error){
        message(error instanceof Error?error.message:'Replay route preview failed.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    toggleGhost.onclick=async()=>{
      if(verificationActive)return;
      if(ghost.active){ghost.toggle();message('Replay ghost hidden.');refresh();return;}
      const source=importedRaw??(capture.latest?JSON.stringify(capture.latest):null);
      if(!source)return;
      verificationActive=true;cancelled=false;refresh();
      try{
        const timeline=await makeReplayTimelineCooperatively(source,options.roomCount,
          options.createGame,()=>{},()=>cancelled||disposed);
        if(timeline.startRoom!==options.getGame().level){
          throw new Error('The replay ghost belongs to a different room. Start that room first.');
        }
        ghost.attach(timeline);
        message('Verified replay ghost enabled. It is visual only and cannot affect collisions.');
      }catch(error){
        ghost.detach();message(error instanceof Error?error.message:'Unable to enable replay ghost.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    compare.onclick=async()=>{
      if(verificationActive||!importedRaw||!capture.latest)return;
      verificationActive=true;cancelled=false;comparisonText.hidden=true;refresh();
      try{
        const result=await compareVerifiedReplaysCooperatively(
          JSON.stringify(capture.latest),importedRaw,options.roomCount,
          options.createGame,{shouldCancel:()=>cancelled||disposed});
        comparisonLatest=result;
        comparisonText.textContent=formatReplayComparison(result);
        comparisonText.hidden=false;
        message('Both replays independently verified and compared. This is a diagnostic, not a ranking.');
      }catch(error){
        comparisonLatest=null;
        message(error instanceof Error?error.message:'Replay comparison failed.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    exportComparison.onclick=()=>{
      if(!comparisonLatest)return;
      replayDownload(JSON.stringify(comparisonLatest,null,2)+'\n','shiftverse-replay-comparison.json');
      message('Comparison exported locally.');
    };
    const renderHeatmap=()=>{
      if(!heatmapLatest)return;
      const context=heatmapCanvas.getContext('2d');
      if(!context){message('Canvas 2D is unavailable.');return;}
      drawReplayHeatmap(context,heatmapLatest,heatmapReality);
      heatmapCaption.textContent=describeReplayHeatmap(heatmapLatest);
      heatmapControls.querySelectorAll<HTMLButtonElement>('button').forEach(button=>{
        button.setAttribute('aria-pressed',String(Number(button.dataset.heatmapReality)===heatmapReality));
      });
    };
    heatmapControls.querySelectorAll<HTMLButtonElement>('button').forEach(button=>{
      button.onclick=()=>{heatmapReality=Number(button.dataset.heatmapReality) as Reality;renderHeatmap();};
    });
    makeHeatmap.onclick=async()=>{
      if(verificationActive)return;
      const source=importedRaw??(capture.latest?JSON.stringify(capture.latest):null);
      if(!source)return;
      verificationActive=true;cancelled=false;heatmapFigure.hidden=true;refresh();
      try{
        heatmapLatest=await buildReplayHeatmapCooperatively(source,options.roomCount,
          options.createGame,{},()=>{},()=>cancelled||disposed);
        heatmapReality=options.getGame().reality as Reality;
        renderHeatmap();heatmapFigure.hidden=false;
        message('Heatmap ready. The cells show observed replay density, not an optimal route.');
      }catch(error){
        heatmapLatest=null;message(error instanceof Error?error.message:'Heatmap analysis failed.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    exportHeatmap.onclick=()=>{
      if(!heatmapLatest)return;
      replayDownload(JSON.stringify(heatmapLatest,null,2)+'\n','shiftverse-replay-heatmap.json');
      message('Replay heatmap exported locally.');
    };
    compareHeatmap.onclick=async()=>{
      if(verificationActive||!importedRaw||!capture.latest)return;
      verificationActive=true;cancelled=false;heatmapDiffText.hidden=true;refresh();
      try{
        const first=await buildReplayHeatmapCooperatively(JSON.stringify(capture.latest),
          options.roomCount,options.createGame,{},()=>{},()=>cancelled||disposed);
        const second=await buildReplayHeatmapCooperatively(importedRaw,
          options.roomCount,options.createGame,{},()=>{},()=>cancelled||disposed);
        if(cancelled||disposed)throw new Error('Heatmap comparison cancelled.');
        const result=compareHeatmaps(first,second);
        heatmapComparisonLatest=result;
        heatmapDiffText.textContent=describeHeatmapDifference(result);
        heatmapDiffText.hidden=false;
        message('Two verified route occupancy distributions compared; no save was modified.');
      }catch(error){
        heatmapComparisonLatest=null;
        message(error instanceof Error?error.message:'Heatmap comparison failed.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    exportHeatmapDifference.onclick=()=>{
      if(!heatmapComparisonLatest)return;
      replayDownload(JSON.stringify(heatmapComparisonLatest,null,2)+'\n',
        'shiftverse-heatmap-comparison.json');
      message('Heatmap comparison exported locally.');
    };
    inspectCoverage.onclick=async()=>{
      if(verificationActive)return;
      const source=importedRaw??(capture.latest?JSON.stringify(capture.latest):null);
      if(!source)return;
      verificationActive=true;cancelled=false;coverageText.hidden=true;refresh();
      try{
        const report=await buildPlaytestCoverageCooperatively(source,
          options.roomCount,options.createGame,()=>{},()=>cancelled||disposed);
        if(cancelled||disposed)throw new Error('Playtest coverage cancelled.');
        coverageLatest=report;
        coverageText.textContent=describePlaytestCoverage(report);
        coverageText.hidden=false;
        message('Mechanics coverage is ready; missing observations are not proof of a defect.');
      }catch(error){
        coverageLatest=null;
        message(error instanceof Error?error.message:'Mechanics coverage failed.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    exportCoverage.onclick=()=>{
      if(!coverageLatest)return;
      replayDownload(JSON.stringify(coverageLatest,null,2)+'\n','shiftverse-playtest-coverage.json');
      message('Mechanics coverage exported locally.');
    };
    analyzeCampaign.onclick=async()=>{
      if(verificationActive)return;
      const source=importedCampaignRaw??(campaign.latest?JSON.stringify(campaign.latest):null);
      if(!source)return;
      verificationActive=true;cancelled=false;campaignText.hidden=true;refresh();
      try{
        const result=await analyzeCampaignReplayCooperatively(source,options.roomCount,
          ()=>options.createGame(0),{shouldCancel:()=>cancelled||disposed});
        campaignAnalysisLatest=result;
        campaignText.textContent=describeCampaignAnalysis(result);
        campaignText.hidden=false;
        message(`Campaign analysis completed: ${result.roomsRecorded} independently verified room traces.`);
      }catch(error){
        campaignAnalysisLatest=null;message(error instanceof Error?error.message:'Campaign analysis failed.');
      }finally{verificationActive=false;cancelled=false;refresh();}
    };
    exportCampaignAnalysis.onclick=()=>{
      if(!campaignAnalysisLatest)return;
      replayDownload(JSON.stringify(campaignAnalysisLatest,null,2)+'\n','shiftverse-campaign-analysis.json');
      message('Campaign analysis exported locally.');
    };
    openTheatre.onclick=async()=>{
      if(verificationActive)return;
      const source=importedRaw??(capture.latest?JSON.stringify(capture.latest):null);
      if(!source)return;
      verificationActive=true;cancelled=false;refresh();
      try{
        await theatre.load(source);
        message('Replay theatre is ready. Use frame controls below to inspect the recorded game.');
      }catch(error){message(error instanceof Error?error.message:'Could not load replay theatre.');}
      finally{verificationActive=false;cancelled=false;refresh();}
    };
    cancel.onclick=()=>{cancelled=true;};
    input.onchange=async()=>{
      const file=input.files?.[0];input.value='';
      if(!file||verificationActive)return;
      if(file.size>CAMPAIGN_REPLAY_MAX_BYTES){message('Replay exceeds the 12 MB campaign limit.');return;}
      verificationActive=true;cancelled=false;refresh();
      try{
        const raw=await file.text();
        let format:unknown;
        try{format=(JSON.parse(raw) as {format?:unknown}).format;}catch{}
        if(format===CAMPAIGN_REPLAY_FORMAT){
          const result=await verifyCampaignReplayCooperatively(raw,options.roomCount,
            ()=>options.createGame(0),
            (frame,total)=>{
              const pct=Math.floor(frame/total*100);
              if(pct%10===0||pct===100)message(`Checking campaign replay… ${pct}%`);
            },()=>cancelled||disposed);
          importedRaw=null;importedCampaignRaw=raw;campaignAnalysisLatest=null;campaignText.hidden=true;routePreview.hidden=true;
          message(`Verified ${result.frames} campaign frames across ${result.verifiedRooms} rooms (${result.mode}).`);
          return;
        }
        const result=await verifyReplayCooperatively(raw,options.roomCount,
          options.createGame,
          progress=>{
            // Avoid a new live announcement for every tiny progress increment.
            if(progress.percent%10===0||progress.percent===100){
              message(`Checking replay… ${progress.percent}% (${progress.frame}/${progress.total} frames)`);
            }
          },()=>cancelled||disposed);
        importedRaw=raw;routePreview.hidden=true;heatmapLatest=null;heatmapFigure.hidden=true;comparisonLatest=null;comparisonText.hidden=true;
        message(`Verified ${result.frames} frames without divergence. Ended in room ${result.level+1}.`);
      }catch(error){
        message(error instanceof Error?error.message:'Replay verification failed.');
      }finally{
        verificationActive=false;cancelled=false;refresh();
      }
    };
    const interval=window.setInterval(refresh,450);
    refresh();
    return {
      get status(){return capture.status;},
      get campaignStatus(){return campaign.status;},
      get latestReplay(){return capture.latest;},
      get latestCampaign(){return campaign.latest;},
      drawGhost(context){return ghost.draw(context);},
      step(input){
        const game=options.getGame();
        const previous=capture.status,previousCampaign=campaign.status;
        try{
          if(campaign.status==='recording')campaign.step(game,input);
          else capture.step(game,input);
        }catch(error){
          capture.abandon();campaign.abandon();
          message(error instanceof Error?error.message:'Recording ended unexpectedly.');
        }
        if(previousCampaign==='recording'&&campaign.status==='ready'){
          message('Complete campaign recorded. Export it from Playtest tools.');
        }
        if(previous==='recording'&&capture.status==='ready'){
          message('Recording complete. Export the replay from Playtest tools.');
        }
      },
      dispose(){
        if(disposed)return;
        disposed=true;cancelled=true;ghost.detach();
        capture.abandon();campaign.abandon();theatre.dispose();portfolio.dispose();
        window.clearInterval(interval);
        record.onclick=null;stop.onclick=null;startCampaign.onclick=null;stopCampaign.onclick=null;exportCampaign.onclick=null;exportButton.onclick=null;verify.onclick=null;preview.onclick=null;toggleGhost.onclick=null;compare.onclick=null;exportComparison.onclick=null;
        compareHeatmap.onclick=null;exportHeatmapDifference.onclick=null;
        inspectCoverage.onclick=null;exportCoverage.onclick=null;openTheatre.onclick=null;analyzeCampaign.onclick=null;exportCampaignAnalysis.onclick=null;makeHeatmap.onclick=null;exportHeatmap.onclick=null;cancel.onclick=null;input.onchange=null;
        root.remove();
      }
    };
  }
}
