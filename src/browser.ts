namespace SV {
  const canvas=document.querySelector<HTMLCanvasElement>('#game')!, ctx=canvas.getContext('2d')!;
  const $=(id:string)=>document.getElementById(id)!;
  const keys=new Set<string>(), touch=new Set<string>();
  const controller=new GamepadDriver();
  let pad:PadState={connected:false,left:false,right:false,jump:false,jumpPressed:false,nextReality:false,previousReality:false,echo:false,pause:false,hint:false};
  let hadController=false;
  function readController():PadState {
    const snapshots:PadSnapshot[]=[];
    try {
      for(const p of navigator.getGamepads?.()??[]) {
        if(p) snapshots.push({connected:p.connected,mapping:p.mapping,index:p.index,
          axes:Array.from(p.axes),buttons:Array.from(p.buttons,b=>b.pressed)});
      }
    } catch { /* Gamepad access can be denied by an embedding site's permissions. */ }
    const result=controller.poll(snapshots);
    if(result.connected!==hadController){
      hadController=result.connected;
      $('controllerStatus').textContent=hadController
        ?'Controller connected · stick/D-pad move · A jump · LB/RB shift · B/X echo · Start pause · Y clue'
        :'Controller optional · connect a standard gamepad to play';
    }
    return result;
  }
  let save=parseSave(null);try{save=parseSave(localStorage.getItem('shiftverse-v1'));}catch{}
  const store=():boolean=>{try{localStorage.setItem('shiftverse-v1',JSON.stringify(save));return true;}catch{return false;}};
  let game=new Game(), mode:'menu'|'play'|'pause'|'win'='menu', last=0, accumulator=0, audio:AudioContext|undefined, flash=0, notice='', noticeTime=0;
  let selected:Reality|undefined, pendingJump=false, pendingShift=false, pendingEcho=false, lastReality=-1, lastCollected=-1, lastLevel=-1, lastRelays=-1, lastSecond=-1;
  let hintOpen=false, expanded=false;
  installSceneGuide(()=>game,()=>mode);
  installCoach(()=>game,()=>mode);
  installBlueprint(()=>game,()=>mode);
  const replayLab=installReplayLab({getGame:()=>game,getMode:()=>mode,restartRoom:start,createGame:(room)=>new Game(room),roomCount:rooms.length});
  installIssueReporter({getGame:()=>game,roomCount:rooms.length,getReplay:()=>replayLab.latestReplay??replayLab.latestCampaign});
  const shortcutKeys=installShortcutSettings(()=>mode,clearInput);
  const performancePanel=installPerformancePanel(()=>mode);
  function measuredFrame(t:number){const begin=performance.now();frame(t);performancePanel.frame(t,performance.now()-begin);}
  installWorkshop({getMode:()=>mode,createGame:index=>new Game(index),campaignSize:rooms.length});
  // Preserve each utility's independent state and controls while keeping the main campaign uncluttered.
  const advanced=$('advancedTools') as HTMLDetailsElement;
  for(const selector of ['.blueprint-tool','.replay-lab','.issue-reporter','#performancePanel','.sv-workshop']){
    const panel=document.querySelector(selector);
    if(panel)advanced.append(panel);
  }
  advanced.addEventListener('toggle',()=>{
    if(!advanced.open)advanced.querySelectorAll<HTMLDetailsElement>('details[open]').forEach(panel=>panel.open=false);
  });
  /** Text entry and native form controls must never act as game shortcuts. */
  function ownsKeyboard(e:Event):boolean {
    const target=e.target;
    return target instanceof Element && !!target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
  }
  window.addEventListener('focusin',e=>{if(ownsKeyboard(e))clearInput();});
  const objectives=['Recover the two fragments and reach the exit.','Collect three fragments while avoiding the scanner.','Find a path across the broken facility.','Reach fragments behind reality-exclusive barriers.','Restore four fragments and pass the scanner.','Synchronize both relays and collect the fragments.','Activate the relay on the suspended island.','Open the final seals and cross the conduit.','Use a phase echo to unlock the pressure gate.','Restore the signal and escape the facility.'];
  const transmissions=[
    '01 · Control: Technician, do you copy? The experiment split the facility into three versions.',
    '02 · Engineering: Chrono holds the machines still. The clock is broken, not your suit.',
    '03 · Structural report: Floors are missing in Prime. Look for a path above.',
    '04 · Research log: A barrier in one world may be absent from the next.',
    '05 · Control: The fragments are responding. Keep going toward the signal.',
    '06 · Security: Two relay frequencies remain out of sync. Restore both.',
    '07 · Engineering: The shuttle can be held in place. Choose your moment.',
    '08 · Control: The last security seals are all that stand between you and the core.',
    '09 · Research log: A phase echo can hold a position that you leave behind.',
    '10 · Control: One final alignment. Bring the signal home.'
  ];
  function showCampaign(){const cleared=rooms.filter((_,i)=>!!save.records[i]).length;const progress=$('campaignProgress') as HTMLProgressElement;progress.max=rooms.length;progress.value=cleared;$('campaignProgressText').textContent=`${cleared} / ${rooms.length} cleared`;const c=save.campaign;$('campaignBest').textContent=c?`Best full campaign: ${formatTime(c.seconds)} · ${c.deaths} faults · ${c.shifts} shifts`:'Complete all ten rooms in one run to set a campaign record.';}
  function renderHint(){const button=$('hintBtn');button.textContent=hintOpen?'Hide clue':'Show clue';button.setAttribute('aria-expanded',String(hintOpen));$('hint').textContent=hintOpen?game.room.hint:objectives[game.level];}
  $('hintBtn').onclick=()=>{hintOpen=!hintOpen;renderHint();if(mode==='play')canvas.focus({preventScroll:true});};
  const controls=['ArrowLeft','ArrowRight','ArrowUp','Space','KeyA','KeyD','KeyW','ShiftLeft','ShiftRight','Digit1','Digit2','Digit3','KeyE'];
  function sound(e:string){if(save.muted||!audio)return;const notes:Record<string,number>={shift:330,collect:680,jump:220,death:95,next:520,win:880,blocked:125,relay:440,'echo-set':550,'echo-clear':280};if(!notes[e])return;const t=audio.currentTime,o=audio.createOscillator(),g=audio.createGain();o.type=e==='death'?'triangle':'sine';o.frequency.setValueAtTime(notes[e],t);o.frequency.exponentialRampToValueAtTime(notes[e]*(e==='death'?.55:1.5),t+.16);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.07,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+.19);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.2);}
  function audioStart(){try{audio??=new AudioContext();void audio.resume().catch(()=>{});}catch{}}
  let musicAt=0,musicStep=0,musicBus:GainNode|undefined;
  function stopMusic(){if(musicBus&&audio){const bus=musicBus;bus.gain.cancelScheduledValues(audio.currentTime);bus.gain.setTargetAtTime(0,audio.currentTime,.025);musicBus=undefined;window.setTimeout(()=>bus.disconnect(),150);}musicAt=0;}
  function updateMusic(){if(!audio||audio.state!=='running'||mode!=='play'||save.muted||!save.music){if(musicBus)stopMusic();return;}
    const t=audio.currentTime;if(!musicBus){musicBus=audio.createGain();musicBus.gain.value=.12;musicBus.connect(audio.destination);musicAt=t+.03;}
    if(musicAt<t)musicAt=t+.03;
    const scales=[[110,130.81,164.81,196],[98,116.54,146.83,174.61],[110,138.59,164.81,220]];
    while(musicAt<t+.12){const note=scales[game.reality][[0,2,1,3,0,1,2,1][musicStep++%8]];const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=note;g.gain.setValueAtTime(.0001,musicAt);g.gain.exponentialRampToValueAtTime(.11,musicAt+.08);g.gain.exponentialRampToValueAtTime(.0001,musicAt+.7);o.connect(g);g.connect(musicBus);o.start(musicAt);o.stop(musicAt+.72);musicAt+=.48;}
  }
  function clearInput(){keys.clear();touch.clear();selected=undefined;pendingJump=false;pendingShift=false;pendingEcho=false;document.querySelectorAll('.touch button').forEach(b=>b.classList.remove('held'));}
  function setMode(m:typeof mode){mode=m;clearInput();($('resetSaveBtn') as HTMLButtonElement).disabled=m!=='menu';($('importBtn') as HTMLButtonElement).disabled=m!=='menu';$('overlay').hidden=m==='play';$('menu').hidden=m!=='menu';$('pause').hidden=m!=='pause';$('win').hidden=m!=='win';$('pauseBtn').textContent=m==='pause'?'Resume':'Pause';if(m!=='play')stopMusic();($('pauseBtn') as HTMLButtonElement).disabled=m==='menu'||m==='win';($('hintBtn') as HTMLButtonElement).disabled=m!=='play';document.querySelectorAll<HTMLButtonElement>('[data-reality]').forEach(b=>b.disabled=m!=='play');$('touchControls').hidden=m!=='play';if(m==='menu'){levels();showCampaign();}if(m==='play')canvas.focus({preventScroll:true});else $(m==='menu'?'startBtn':m==='pause'?'resumeBtn':'againBtn').focus({preventScroll:true});if(m==='win'){const full=campaignRecord(game.results);$('runType').textContent=full?'Full campaign completed':`Room replay completed · ${game.results.length} rooms`;const lines=game.results.map(r=>`${rooms[r.level].name.split(' / ')[1]} · ${formatTime(r.seconds)} · ${r.deaths} faults`);$('runBreakdown').replaceChildren(...lines.map(line=>{const item=document.createElement('li');item.textContent=line;return item;}));$('stats').textContent=`${game.deaths} restarts · ${game.shifts} shifts · ${Math.floor(game.elapsed/60)}m ${Math.floor(game.elapsed%60)}s`;}}
  function start(n=0){audioStart();game=new Game(n);lastLevel=-1;lastCollected=-1;lastReality=-1;lastRelays=-1;lastSecond=-1;noticeTime=0;hintOpen=false;particles.length=0;setMode('play');}
  const formatTime=(seconds:number)=>`${Math.floor(seconds/60)}:${String(Math.floor(seconds%60)).padStart(2,'0')}`;
  function levels(){const root=$('levels');root.replaceChildren();rooms.forEach((r,i)=>{const b=document.createElement('button');b.textContent=`${i+1} · ${r.name.split(' / ')[1]}`;const rec=save.records[i];if(rec){const detail=document.createElement('span');detail.className='record';detail.textContent=`${formatTime(rec.seconds)} · ${rec.deaths} faults`;b.append(detail);}b.disabled=i>save.unlocked;b.dataset.status=rec?'cleared':b.disabled?'locked':i===save.unlocked?'next':'available';b.setAttribute('aria-label',`${r.name}: ${rec?'completed, best '+formatTime(rec.seconds)+', '+rec.deaths+' faults':b.disabled?'locked':'available'}`);b.onclick=()=>start(i);root.append(b);});}
  function pause(){if(mode==='play')setMode('pause');else if(mode==='pause')setMode('play');}
  function restart(){if(mode==='play'||mode==='pause'){game.restart();hintOpen=false;renderHint();notice='Room restarted.';noticeTime=1.2;particles.length=0;flash=0;accumulator=0;setMode('play');}}
  /** Expand the stage without requiring fullscreen permission inside an itch.io iframe. */
  function toggleExpanded(){expanded=!expanded;document.body.classList.toggle('expanded',expanded);$('expandBtn').textContent=expanded?'Standard view':'Expand playfield';$('expandBtn').setAttribute('aria-pressed',String(expanded));}
  $('expandBtn').onclick=toggleExpanded;
  window.addEventListener('keydown',e=>{const code=shortcutKeys.translate(e.code);if(e.defaultPrevented||e.isComposing||ownsKeyboard(e)||e.ctrlKey||e.metaKey||e.altKey)return;if(code==='Space'&&document.activeElement instanceof HTMLButtonElement)return;if(controls.includes(code)&&mode==='play')e.preventDefault();if(e.repeat)return;if(code==='KeyF'&&!(e.target instanceof HTMLInputElement)){e.preventDefault();toggleExpanded();return;}if(code==='Escape'||code==='KeyP'){pause();return;}if(code==='KeyR'){restart();return;}if(mode!=='play')return;keys.add(code);if(['ArrowUp','KeyW','Space'].includes(code))pendingJump=true;if(['ShiftLeft','ShiftRight'].includes(code))pendingShift=true;if(code==='KeyE')pendingEcho=true;if(/^Digit[123]$/.test(code))selected=(Number(code.slice(-1))-1) as Reality;});
  window.addEventListener('keyup',e=>{keys.delete(shortcutKeys.translate(e.code));});window.addEventListener('blur',()=>{if(mode==='play')pause();else clearInput();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='play')pause();});
  const has=(...k:string[])=>k.some(x=>keys.has(x)||touch.has(x));
  document.querySelectorAll<HTMLButtonElement>('[data-control]').forEach(b=>{const k=b.dataset.control!;b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);touch.add(k);if(k==='Space')pendingJump=true;if(k==='ShiftLeft')pendingShift=true;if(k==='KeyE')pendingEcho=true;b.classList.add('held');});const up=()=>{touch.delete(k);b.classList.remove('held');};b.addEventListener('pointerup',up);b.addEventListener('pointercancel',up);b.addEventListener('lostpointercapture',up);});
  $('startBtn').onclick=()=>start();$('continueBtn').onclick=()=>start(save.unlocked);$('pauseBtn').onclick=pause;$('resumeBtn').onclick=pause;$('restartBtn').onclick=restart;$('menuBtn').onclick=()=>setMode('menu');$('winMenu').onclick=()=>setMode('menu');$('againBtn').onclick=()=>start();
  function preferences(){$('muteBtn').textContent=save.muted?'Sound off':'Sound on';$('motionBtn').textContent=save.reduced?'Motion reduced':'Motion normal';$('musicBtn').textContent=save.music?'Music on':'Music off';$('contrastBtn').textContent=save.contrast?'Contrast high':'Contrast normal';document.documentElement.classList.toggle('high-contrast',save.contrast);for(const [id,on] of [['muteBtn',!save.muted],['musicBtn',save.music],['motionBtn',save.reduced],['contrastBtn',save.contrast]] as const)$(id).setAttribute('aria-pressed',String(on));}
  document.querySelectorAll<HTMLButtonElement>('[data-reality]').forEach(b=>b.onclick=()=>{if(mode==='play'){selected=Number(b.dataset.reality) as Reality;canvas.focus({preventScroll:true});}});
  $('musicBtn').onclick=()=>{save.music=!save.music;audioStart();if(!save.music)stopMusic();store();preferences();};$('contrastBtn').onclick=()=>{save.contrast=!save.contrast;store();preferences();};
  $('muteBtn').onclick=()=>{save.muted=!save.muted;audioStart();if(save.muted)stopMusic();store();preferences();};$('motionBtn').onclick=()=>{save.reduced=!save.reduced;store();preferences();};
  // Progress backups work across different origins (itch.io and GitHub Pages),
  // which intentionally cannot share localStorage. No progress leaves the device.
  const backupMessage=(message:string,ok:boolean)=>{
    const el=$('backupStatus');el.textContent=message;el.classList.toggle('failure',!ok);
  };
  $('exportBtn').onclick=()=>{
    const content=encodeSave(save);
    const blob=new Blob([content],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=url;link.download='shiftverse-progress.json';
    document.body.appendChild(link);link.click();link.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    backupMessage('Progress backup downloaded. Keep this file somewhere safe.',true);
  };
  const fileInput=$('importFile') as HTMLInputElement;
  $('importBtn').onclick=()=>fileInput.click();
  $('resetSaveBtn').onclick=()=>{
    if(mode!=='menu')return;
    if(!window.confirm('Erase all unlocked rooms, personal records, campaign best and settings? This cannot be undone without a backup.')){
      backupMessage('Reset cancelled; existing progress was kept.',true);return;
    }
    const previous=save;
    const fresh=parseSave(null);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)fresh.reduced=true;
    save=fresh;
    if(!store()){
      save=previous;
      backupMessage('Browser storage is unavailable. Your previous progress was kept.',false);return;
    }
    game=new Game();lastLevel=-1;lastReality=-1;lastCollected=-1;lastRelays=-1;lastSecond=-1;
    preferences();backdropKey='';setMode('menu');
    backupMessage('Progress reset. Room 1 is ready; other rooms are locked again.',true);
  };
  fileInput.onchange=async()=>{
    const file=fileInput.files?.[0];fileInput.value='';
    if(!file)return;
    if(file.size>65536){backupMessage('That file is larger than the 64 KB save limit.',false);return;}
    try {
      const candidate=decodeSave(await file.text());
      if(!window.confirm(formatSaveImportConfirmation(save,candidate))) {
        backupMessage('Import cancelled; existing progress was kept.',true);return;
      }
      const previous=save;
      save=candidate;
      if(!store()){
        save=previous;
        backupMessage('Browser storage is unavailable. Your previous progress was kept; try exporting a backup instead.',false);
        return;
      }
      preferences();backdropKey='';
      setMode('menu');
      backupMessage('Progress imported successfully. Select a room to continue.',true);
    } catch(error) {
      backupMessage(error instanceof Error?error.message:'Unable to read this backup.',false);
    }
  };
  try{if(localStorage.getItem('shiftverse-v1')===null&&matchMedia('(prefers-reduced-motion: reduce)').matches)save.reduced=true;}catch{if(matchMedia('(prefers-reduced-motion: reduce)').matches)save.reduced=true;}preferences();
  const rect=(x:number,y:number,w:number,h:number,c:string|CanvasGradient|CanvasPattern)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  const line=(x:number,y:number,X:number,Y:number,c:string,width=1)=>{ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.strokeStyle=c;ctx.lineWidth=width;ctx.stroke();};
  function diamond(x:number,y:number,r:number,color:string,solid=true){ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.closePath();ctx.strokeStyle=color;ctx.lineWidth=2;if(solid){ctx.fillStyle=color;ctx.fill();}ctx.stroke();}
  type Particle={x:number;y:number;vx:number;vy:number;life:number;max:number;color:string};
  const particles:Particle[]=[];
  function burst(event:string){if(save.reduced||!['shift','collect','relay','next','death'].includes(event))return;const color=event==='death'?'#ff5264':colors[game.reality];for(let i=0;i<18;i++){const angle=i*Math.PI*2/18;const speed=60+(i%5)*25;particles.push({x:game.p.x+13,y:game.p.y+17,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,life:.45,max:.45,color});}if(particles.length>100)particles.splice(0,particles.length-100);}
  function updateParticles(dt:number){for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.life<=0)particles.splice(i,1);}}
  const backdrop=document.createElement('canvas');backdrop.width=W;backdrop.height=H;let backdropKey='';
  /** Render stable environmental detail once per room/reality/settings combination. */
  function background(color:string){
    const key=`${game.reality}/${game.level}/${save.contrast}`;
    if(key===backdropKey)return;
    backdropKey=key;
    const c=backdrop.getContext('2d')!;
    c.clearRect(0,0,W,H);
    const theme=[['#092e41','#071324'],['#25103b','#0e1029'],['#422918','#101020']][game.reality];
    const bg=c.createLinearGradient(0,0,W,H);
    bg.addColorStop(0,save.contrast?'#000':theme[0]);
    bg.addColorStop(.6,save.contrast?'#030303':theme[1]);
    bg.addColorStop(1,'#050813');c.fillStyle=bg;c.fillRect(0,0,W,H);
    if(save.contrast)return;
    // Distant core, a focal point behind the machinery, is brighter in late rooms.
    const coreX=520+(game.level%3-1)*60,coreY=245;
    const aura=c.createRadialGradient(coreX,coreY,12,coreX,coreY,320);
    aura.addColorStop(0,color+'20');aura.addColorStop(.34,color+'08');aura.addColorStop(1,color+'00');
    c.fillStyle=aura;c.fillRect(0,0,W,H);
    // Facility floorplans: recessed bays, struts, panel seams, serial markings.
    for(let i=0;i<7;i++){
      const x=24+i*151;
      c.fillStyle='#040a1680';c.fillRect(x,80,122,379);
      c.strokeStyle=color+'31';c.lineWidth=1;c.strokeRect(x,80,122,379);
      c.fillStyle='#111e3080';c.fillRect(x+6,90,110,85);
      c.strokeStyle='#9bb0c31a';c.strokeRect(x+6,90,110,85);
      c.fillStyle=color+'18';c.fillRect(x+12,97,98,7);
      for(let j=0;j<5;j++){
        c.fillStyle=(i+j)%3===0?color+'58':'#64718b35';
        c.fillRect(x+15+j*17,112,7,3);
      }
      c.strokeStyle='#8398ad16';
      c.beginPath();c.moveTo(x+12,188);c.lineTo(x+110,188);c.lineTo(x+110,437);c.stroke();
      c.fillStyle='#95b6cb16';c.fillRect(x+15,201,2,226);
      c.fillRect(x+24,207,57,2);
      c.fillStyle=color+'40';c.fillRect(x+17,420,21,2);
      c.font='10px monospace';c.fillText('BAY-'+String(i+1).padStart(2,'0'),x+15,447);
    }
    // Ribbed ceiling / cabling and diagonal support braces.
    c.strokeStyle='#8cabc227';c.lineWidth=4;
    for(let y of [51,71,469]){c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke();}
    for(let i=0;i<8;i++){
      const x=i*140+5;
      c.strokeStyle='#9eb6ce23';c.lineWidth=2;
      c.beginPath();c.moveTo(x,82);c.lineTo(x+25,50);c.lineTo(x+110,50);c.stroke();
      c.fillStyle=color+'25';c.fillRect(x+30,51,35,3);
      c.fillStyle='#465e7780';c.fillRect(x+16,466,28,5);
    }
    // Holographic conduit around the reactor is an environmental through-line.
    const ringX=coreX,ringY=260;
    for(let radius=84;radius<=165;radius+=28){
      c.beginPath();c.ellipse(ringX,ringY,radius,radius*.8,0,0,Math.PI*2);
      c.strokeStyle=color+(radius===84?'3c':'19');c.lineWidth=radius===84?2:1;c.stroke();
    }
    c.strokeStyle=color+'35';c.lineWidth=4;
    for(let i=0;i<6;i++){
      const angle=(i+game.level)*Math.PI/3;
      c.beginPath();c.ellipse(ringX,ringY,130,105,0,angle,angle+.14);c.stroke();
    }
    // The dashed field grid is independent of real collision geometry.
    c.lineWidth=1;c.strokeStyle='#ffffff09';
    for(let x=0;x<W;x+=48){c.beginPath();c.moveTo(x,0);c.lineTo(x,H);c.stroke();}
    for(let y=0;y<H;y+=48){c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke();}
    c.font='bold 107px system-ui';c.fillStyle='#ffffff0c';c.textAlign='center';
    c.fillText(String(game.level+1).padStart(2,'0'),W/2,300);
    c.textAlign='left';c.font='bold 12px monospace';c.fillStyle=color+'b0';
    c.fillText('PHASE RESEARCH DIVISION',24,67);
    c.fillText('SECTOR '+String(game.level+1).padStart(2,'0')+' / '+names[game.reality],720,67);
    c.font='10px monospace';c.fillStyle='#96b6c977';
    c.fillText('SHIFTVERSE FACILITY // INTERNAL NETWORK OFFLINE',25,483);
    c.fillText('QUANTUM STABILITY: '+['NOMINAL','INVERTED','LOCKED'][game.reality],655,483);
  }

  function glow(x:number,y:number,radius:number,color:string,intensity=.65){
    if(save.contrast)return;
    const g=ctx.createRadialGradient(x,y,2,x,y,radius);
    g.addColorStop(0,color+Math.round(intensity*180).toString(16).padStart(2,'0'));
    g.addColorStop(1,color+'00');ctx.fillStyle=g;
    ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  }
  function portal(t:number){
    const e=game.room.exit,on=game.complete,centerX=e.x+e.w/2,centerY=e.y+e.h/2;
    const tint=on?'#78ffd2':'#8999b2';
    if(on)glow(centerX,centerY,92,'#5af9c1',.7);
    rect(e.x-5,e.y-7,e.w+10,e.h+7,'#0d1626');
    ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.strokeRect(e.x-5,e.y-7,e.w+10,e.h+7);
    ctx.fillStyle=on?'#164e49':'#171e31';ctx.fillRect(e.x,e.y,e.w,e.h);
    if(on){
      const a=save.reduced?0:Math.sin(t*.002)*.2;
      ctx.save();ctx.translate(centerX,centerY);ctx.strokeStyle='#abffdf';
      for(let i=0;i<3;i++){
        ctx.globalAlpha=.3+i*.2+a;ctx.lineWidth=1.5+i;
        ctx.beginPath();ctx.ellipse(0,0,13+i*6,20+i*7,0,0,Math.PI*2);ctx.stroke();
      }
      ctx.restore();
      for(let i=0;i<6;i++){
        const yy=e.y+8+((i*17+(save.reduced?0:t*.025))%48);
        rect(e.x+12+(i%2)*22,yy,2,8,'#b6ffe4');
      }
    }else{
      rect(e.x+9,e.y+8,e.w-18,e.h-8,'#050d1c');
      for(let i=0;i<3;i++)rect(e.x+12,e.y+13+i*15,e.w-24,3,'#52637d');
    }
    ctx.fillStyle=tint;ctx.textAlign='center';ctx.font='bold 12px monospace';
    ctx.fillText(on?'EXIT':'SEALED',centerX,e.y-16);ctx.textAlign='left';
  }
  function draw(t:number){const color=colors[game.reality], anim=save.reduced?0:t;background(color);ctx.drawImage(backdrop,0,0);
    if(!save.contrast){for(let i=0;i<48;i++){const x=(i*137+53)%W,y=(i*83+19)%H;ctx.globalAlpha=.12+.12*Math.sin(i+anim*.001);rect(x,y,2,2,color);}ctx.globalAlpha=1;}
    for(const s of game.room.solids){
      const on=active(s,game.reality),tone=s.mask===undefined?color:(colors[Math.log2(s.mask)]??color);
      ctx.save();ctx.globalAlpha=on?1:.19;
      const face=ctx.createLinearGradient(s.x,s.y,s.x+s.w,s.y+s.h);
      face.addColorStop(0,on?'#273c51':'#31465a');face.addColorStop(1,on?'#0e1a2d':'#203448');
      rect(s.x,s.y,s.w,s.h,face);
      ctx.strokeStyle=tone;ctx.lineWidth=on?2:1;ctx.setLineDash(on?[]:[5,7]);
      ctx.strokeRect(s.x+.5,s.y+.5,s.w-1,s.h-1);ctx.setLineDash([]);
      if(on){
        rect(s.x+2,s.y+2,Math.max(0,s.w-4),3,tone+'55');
        for(let x=s.x+11;x<s.x+s.w-8;x+=27){
          rect(x,s.y+8,12,2,'#b5d3ed40');
          if(s.h>=18){rect(x,s.y+s.h-9,3,3,'#e4f3ff34');}
        }
        if(s.w<55&&s.h>65){for(let y=s.y+30;y<s.y+s.h-14;y+=27)rect(s.x+6,y,s.w-12,2,'#9aaec324');}
        if(s.mask!==undefined){
          ctx.fillStyle=tone+'8c';ctx.font='bold 10px monospace';
          ctx.fillText(names[Math.log2(s.mask)].charAt(0),s.x+7,s.y+18);
        }
      }
      ctx.restore();
    }
    for(const gate of game.room.gates??[]){const open=game.gateOpen(gate),relay=game.room.relays?.find(r=>r.id===gate.relay)??game.room.plates?.find(r=>r.id===gate.relay),tone=relay?colors[relay.reality]:color;ctx.strokeStyle=tone;ctx.lineWidth=2;ctx.setLineDash(open?[4,8]:[]);ctx.strokeRect(gate.x,gate.y,gate.w,gate.h);ctx.setLineDash([]);if(!open){rect(gate.x,gate.y,gate.w,gate.h,'#162337');for(let y=gate.y+6;y<gate.y+gate.h-10;y+=20)rect(gate.x+4,y,gate.w-8,4,tone+'85');}ctx.font='bold 12px monospace';ctx.fillStyle=tone;ctx.textAlign='center';ctx.fillText(open?'OPEN':gate.relay.replace('echo-','E').toUpperCase(),gate.x+gate.w/2,gate.y+gate.h/2);ctx.textAlign='left';}
    for(const plate of game.room.plates??[]){const tone=colors[plate.reality],on=game.plateActive(plate),held=!!game.echo&&game.echo.reality===plate.reality&&overlap(game.echo.body,plate);const y=plate.reality===1?plate.y:plate.y+plate.h-5;rect(plate.x,y,plate.w,5,tone);ctx.strokeStyle=tone;ctx.setLineDash([3,5]);ctx.strokeRect(plate.x,plate.y,plate.w,plate.h);ctx.setLineDash([]);ctx.font='bold 10px monospace';ctx.fillStyle=tone;ctx.textAlign='center';ctx.fillText(held?'ECHO LINKED':on?'PRESS E':'ECHO PLATE',plate.x+plate.w/2,plate.reality===1?plate.y+49:plate.y-8);ctx.textAlign='left';}
    if(game.echo){const {body:b,reality:r}=game.echo;ctx.save();ctx.globalAlpha=.55;rect(b.x,b.y,b.w,b.h,colors[r]);ctx.strokeStyle=colors[r];ctx.setLineDash([3,3]);ctx.strokeRect(b.x-3,b.y-3,b.w+6,b.h+6);ctx.setLineDash([]);ctx.font='bold 10px monospace';ctx.fillStyle=colors[r];ctx.fillText('ECHO',b.x-2,b.y-8);ctx.restore();}
    for(const relay of game.room.relays??[]){const on=game.relays.has(relay.id),tone=colors[relay.reality];if(!on)glow(relay.x,relay.y,32,tone,.5);ctx.strokeStyle=tone;ctx.lineWidth=2;ctx.beginPath();ctx.arc(relay.x,relay.y,15,0,Math.PI*2);ctx.stroke();rect(relay.x-8,relay.y-8,16,16,on?tone:'#121e2e');ctx.font='bold 12px monospace';ctx.fillStyle=on?'#07111c':tone;ctx.textAlign='center';ctx.fillText(on?'✓':relay.id.toUpperCase(),relay.x,relay.y+4);ctx.textAlign='left';}
    for(const m of game.room.machines){const b=machineRect(m,game.clock);if(m.kind==='laser'){line(m.x+m.w/2,m.y,m.x+m.w/2,m.y+m.distance+m.h,'#ff526448',2);glow(b.x+b.w/2,b.y+b.h/2,Math.max(52,b.h*.7),'#e4455c',.25);rect(b.x-4,b.y,b.w+8,b.h,'#ff40552b');rect(b.x,b.y,b.w,b.h,'#b92c49');rect(b.x+b.w/2-3,b.y,6,b.h,'#ffe1cb');}else{rect(b.x,b.y,b.w,b.h,'#395a6b');rect(b.x,b.y,b.w,3,color);}if(game.reality===2){ctx.font='bold 11px system-ui';ctx.fillStyle=color;ctx.fillText('Ⅱ',b.x+3,b.y-5);}}
    for(const s of game.room.hazards){if(!active(s,game.reality))continue;rect(s.x,s.y,s.w,s.h,'#ff5264');for(let x=s.x;x<s.x+s.w;x+=8){ctx.beginPath();ctx.moveTo(x,s.y);ctx.lineTo(x+4,s.y-6);ctx.lineTo(x+8,s.y);ctx.fillStyle='#ff5264';ctx.fill();}}
    game.room.shards.forEach((s,i)=>{if(game.collected.has(i))return;const on=s.reality===game.reality;ctx.globalAlpha=on?1:.28;const y=s.y+Math.sin(anim*.004+i)*2;if(on)glow(s.x,y,27,colors[s.reality],.35);diamond(s.x,y,11,colors[s.reality],on);if(on){ctx.lineWidth=1;ctx.strokeStyle='#fff9';ctx.beginPath();ctx.moveTo(s.x,y-17);ctx.lineTo(s.x,y+17);ctx.moveTo(s.x-17,y);ctx.lineTo(s.x+17,y);ctx.stroke();}ctx.globalAlpha=1;});
    portal(anim);
    const p=game.p;glow(p.x+p.w/2,p.y+p.h/2,43,color,.27);ctx.save();ctx.translate(p.x+p.w/2,p.y+p.h/2);if(game.gravity<0)ctx.scale(1,-1);const face=game.vx<0?-1:1;const stride=game.grounded&&!save.reduced?Math.sin(anim*.02)*Math.min(3,Math.abs(game.vx)/90):0;
    ctx.shadowBlur=save.reduced?0:9;ctx.shadowColor=color;rect(-11,-16,22,15,color);ctx.shadowBlur=0;rect(-9,-14,18,11,'#d7f4f9');rect(-8,-11,16,7,'#17273b');rect(face<0?-7:2,-10,5,3,color);rect(-8,0,16,10,'#304a61');rect(-5,2,10,3,color);rect(-12,1,4,9,'#a5c1d5');rect(8,1,4,9,'#a5c1d5');rect(-8,9+stride,6,7,'#d7f4f9');rect(2,9-stride,6,7,'#d7f4f9');ctx.restore();
    if(!save.reduced){for(const p of particles){ctx.globalAlpha=p.life/p.max;rect(p.x,p.y,3,3,p.color);}ctx.globalAlpha=1;}
    if(flash>0&&!save.reduced){
      ctx.globalAlpha=flash*.13;rect(0,0,W,H,color);ctx.globalAlpha=1;
      ctx.save();ctx.strokeStyle=color;ctx.lineWidth=2;ctx.globalAlpha=flash*.7;
      for(let i=0;i<4;i++){
        const x=(1-flash)*180+i*270;
        ctx.beginPath();ctx.moveTo(x,-10);ctx.lineTo(x-110,H+10);ctx.stroke();
      }
      ctx.restore();
    }
  }
  function hud(){const objectives=objectiveSummary(game);if($('objectiveSummary').textContent!==objectives)$('objectiveSummary').textContent=objectives;if(lastReality!==game.reality){$('reality').textContent=names[game.reality];$('reality').style.color=colors[game.reality];document.documentElement.style.setProperty('--accent',colors[game.reality]);lastReality=game.reality;document.querySelectorAll<HTMLButtonElement>('[data-reality]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.reality)===game.reality)));}if(lastCollected!==game.collected.size||lastLevel!==game.level||lastRelays!==game.relays.size){$('fragments').textContent=`${game.collected.size} / ${game.room.shards.length} fragments`;$('room').textContent=game.room.name;if(lastLevel!==game.level){hintOpen=false;renderHint();$('transmission').textContent=transmissions[game.level];}lastCollected=game.collected.size;lastLevel=game.level;lastRelays=game.relays.size;const total=game.room.relays?.length??0;$('relays').hidden=!total;$('relays').textContent=`${game.relays.size} / ${total} relays`;const progress=Math.round(100*(game.collected.size+game.relays.size)/(game.room.shards.length+total));$('progressFill').style.width=`${progress}%`;$('progressFill').parentElement!.setAttribute('aria-valuenow',String(progress));}const sec=Math.floor(game.roomElapsed);if(sec!==lastSecond){$('timer').textContent=formatTime(sec);lastSecond=sec;}const message=noticeTime>0?notice:'';if($('notice').textContent!==message)$('notice').textContent=message;const echo=$('echoState'),hasPlate=!!game.room.plates?.length,echoText=game.echo?'Echo anchored':'Echo ready';if(echo.hidden===hasPlate)echo.hidden=!hasPlate;if(echo.textContent!==echoText)echo.textContent=echoText;if($('echoTouch').hidden===hasPlate)$('echoTouch').hidden=!hasPlate;}
  function frame(t:number){
    pad=readController();
    if(pad.pause){
      if(mode==='menu')start(save.unlocked);
      else if(mode==='win')setMode('menu');
      else pause();
    }
    if(mode==='play'){
      if(pad.nextReality)selected=((game.reality+1)%3) as Reality;
      if(pad.previousReality)selected=((game.reality+2)%3) as Reality;
      if(pad.echo)pendingEcho=true;
      if(pad.jumpPressed)pendingJump=true;
      if(pad.hint){hintOpen=!hintOpen;renderHint();}
    }
    const dt=last?Math.min((t-last)/1000,.08):0;last=t;if(mode==='play'){accumulator+=dt;while(accumulator>=STEP&&mode==='play'){replayLab.step({left:pad.left||has('ArrowLeft','KeyA'),right:pad.right||has('ArrowRight','KeyD'),jump:pendingJump||pad.jump||has('ArrowUp','KeyW','Space'),shift:pendingShift||has('ShiftLeft','ShiftRight'),reality:selected,echo:pendingEcho});pendingEcho=false;pendingJump=false;pendingShift=false;selected=undefined;if(game.event){sound(game.event);burst(game.event);if(game.event==='shift')flash=1;if(game.event==='blocked'){notice='Shift blocked: move out of the solid wall.';noticeTime=1.4;}if(game.event.startsWith('echo-')){notice=({'echo-set':'Phase echo anchored.','echo-clear':'Phase echo recalled.','echo-airborne':'Land before anchoring an echo.','echo-unavailable':'Echo technology is available in rooms 9 and 10.','echo-blocked':'Move away from the gate before recalling.'} as Record<string,string>)[game.event];noticeTime=2;}if(game.event==='relay'){notice='Relay synchronized. Security seal released.';noticeTime=1.6;}if(game.event==='death'){notice='Timeline restored.';noticeTime=1.2;}if(game.event==='next'||game.event==='win'){const result=game.results[game.results.length-1];if(result)recordResult(save,result);if(game.event==='win')recordCampaign(save,game.results);store();}if(game.event==='next'){notice='Reality stabilized.';noticeTime=1.4;}if(game.event==='win')setMode('win');}accumulator-=STEP;}flash=Math.max(0,flash-dt*4);noticeTime=Math.max(0,noticeTime-dt);}else accumulator=0;if(mode==='play')updateParticles(dt);updateMusic();draw(t);replayLab.drawGhost(ctx);hud();requestAnimationFrame(measuredFrame);}
  setMode('menu');requestAnimationFrame(measuredFrame);
}
