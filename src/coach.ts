namespace SV {
  export type CoachStepId='move'|'jump'|'shift'|'chrono'|'fragment'|'relay'|'echo'|'exit';
  export type CoachTask={id:CoachStepId;label:string;hint:string;complete:boolean};
  export type CoachSnapshot={
    room:number;
    complete:number;
    total:number;
    percent:number;
    tasks:CoachTask[];
    currentTask:CoachTask|null;
    status:'learning'|'room-ready'|'finished';
  };
  export type CoachGame=TimelineGame&{
    room:Room;
    complete:boolean;
  };
  const coachCatalog:Record<CoachStepId,{label:string;hint:string}>={
    move:{label:'Move through the facility',hint:'Use A/D, the arrow keys, a controller, or the touch arrows to travel.'},
    jump:{label:'Learn a controlled jump',hint:'Press Space, W or Up while grounded. Ceiling gravity reverses the jump direction.'},
    shift:{label:'Change between realities',hint:'Press Shift to cycle, or 1, 2 and 3 to choose a reality directly.'},
    chrono:{label:'Experience frozen time',hint:'Enter Chrono with 3. Machinery pauses there, but you can still move.'},
    fragment:{label:'Recover a reality fragment',hint:'Move into a glowing fragment while your reality matches its color.'},
    relay:{label:'Synchronize a security relay',hint:'A relay only activates when you touch it in its matching reality.'},
    echo:{label:'Anchor a phase echo',hint:'When grounded, press E to leave an echo. Anchor it on a plate to hold the gate.'},
    exit:{label:'Restore the exit signal',hint:'Collect all fragments and synchronize relays; the portal activates when objectives are complete.'}
  };
  export function coachTasksForRoom(room:Room):CoachTask[]{
    const order:CoachStepId[]=['move','jump','shift','chrono','fragment'];
    if((room.relays??[]).length)order.push('relay');
    if((room.plates??[]).length)order.push('echo');
    order.push('exit');
    return order.map(id=>({id,label:coachCatalog[id].label,hint:coachCatalog[id].hint,complete:false}));
  }
  /**
   * Optional teaching overlay. Observations never invoke Game.step or mutate
   * player input. Tasks are milestones rather than mandatory level gates.
   */
  export class CoachSession {
    private roomIndex=-1;
    private tasks:CoachTask[]=[];
    private previousX=0;
    private previousY=0;
    private travel=0;
    private initialShifts=0;
    private sawJump=false;
    private observedReality:Reality=0;
    private lastRoomElapsed=0;
    private statusValue:'learning'|'room-ready'|'finished'='learning';
    private seenRooms=new Set<number>();
    private lastLevel=-1;
    reset():void {
      this.roomIndex=-1;this.tasks=[];this.travel=0;this.initialShifts=0;
      this.sawJump=false;this.observedReality=0;this.lastRoomElapsed=0;
      this.statusValue='learning';this.seenRooms.clear();this.lastLevel=-1;
    }
    private begin(game:CoachGame):void {
      this.roomIndex=game.level;
      this.tasks=coachTasksForRoom(game.room);
      this.previousX=game.p.x;this.previousY=game.p.y;
      this.travel=0;this.initialShifts=game.roomShifts;
      this.sawJump=false;
      this.observedReality=game.reality as Reality;
      this.lastRoomElapsed=game.roomElapsed;
      this.statusValue='learning';
    }
    observe(game:CoachGame):CoachSnapshot {
      if(!Number.isSafeInteger(game.level)||game.level<0||game.level>99||
         !Number.isFinite(game.p.x)||!Number.isFinite(game.p.y)||
         !Number.isFinite(game.roomElapsed)||game.roomElapsed<0||
         ![0,1,2].includes(game.reality)){
        throw new Error('Guided learning received invalid game state.');
      }
      if(this.roomIndex!==game.level||game.roomElapsed+STEP<this.lastRoomElapsed){
        if(this.roomIndex>=0&&this.roomIndex!==game.level)this.seenRooms.add(this.roomIndex);
        this.begin(game);
      }
      this.travel+=Math.min(20,Math.hypot(game.p.x-this.previousX,game.p.y-this.previousY));
      this.previousX=game.p.x;this.previousY=game.p.y;
      this.lastRoomElapsed=game.roomElapsed;
      if(game.event==='jump'||game.vy*(game.reality===1?-1:1)<-200)this.sawJump=true;
      this.observedReality=game.reality as Reality;
      for(const task of this.tasks){
        if(task.complete)continue;
        switch(task.id){
          case 'move':task.complete=this.travel>=50;break;
          case 'jump':task.complete=this.sawJump;break;
          case 'shift':task.complete=game.roomShifts>this.initialShifts;break;
          case 'chrono':task.complete=this.observedReality===2;break;
          case 'fragment':task.complete=game.collected.size>0||game.complete;break;
          case 'relay':task.complete=game.relays.size>0;break;
          case 'echo':task.complete=!!game.echo;break;
          case 'exit':task.complete=game.complete||game.status==='won';break;
        }
      }
      const done=this.tasks.filter(task=>task.complete).length;
      this.statusValue=game.status==='won'?'finished':game.complete?'room-ready':'learning';
      return this.snapshot();
    }
    snapshot():CoachSnapshot {
      const completed=this.tasks.filter(task=>task.complete).length;
      const tasks=this.tasks.map(task=>({...task}));
      return {
        room:this.roomIndex,complete:completed,total:tasks.length,
        percent:tasks.length?Math.round(completed*100/tasks.length):0,
        tasks,currentTask:tasks.find(task=>!task.complete)??null,
        status:this.statusValue
      };
    }
    get visitedRooms():number[]{return [...this.seenRooms].sort((a,b)=>a-b);}
  }
  export type CoachControl={dispose():void;readonly state:CoachSnapshot};
  export function installCoach(getGame:()=>CoachGame,getMode:()=>string):CoachControl {
    const engine=new CoachSession();
    const anchor=document.querySelector('.hintRow');
    if(!anchor?.parentNode)return {dispose(){},get state(){return engine.snapshot();}};
    const root=document.createElement('details');root.className='coach-panel';
    const summary=document.createElement('summary');summary.textContent='Guided training · optional mechanics checklist';
    const intro=document.createElement('p');
    intro.textContent='Practice essential skills at your own pace. This checklist never blocks your controls, changes physics or saves progress.';
    const progress=document.createElement('p');progress.className='coach-progress';
    const items=document.createElement('ol');items.className='coach-tasks';
    const tip=document.createElement('p');tip.className='coach-tip';
    const reset=document.createElement('button');reset.type='button';reset.textContent='Restart checklist';
    const style=document.createElement('style');
    style.textContent=[
      '.coach-panel{padding:8px 12px;margin:8px 0;border:1px solid #2e586a;border-radius:8px;font-size:12px}',
      '.coach-panel summary{cursor:pointer;font-weight:700}',
      '.coach-tasks{padding-left:22px;line-height:1.5}',
      '.coach-tasks li{padding:3px 0}',
      '.coach-tasks .done{color:#83dcc3}',
      '.coach-tasks .pending{color:#d9edfd}',
      '.coach-tip{padding:8px;border-left:2px solid #53e8f4;color:#cde8f5}',
      '.coach-panel button{min-height:36px}',
      '.high-contrast .coach-tasks .done,.high-contrast .coach-tip{color:#fff}'
    ].join('');
    root.append(summary,intro,progress,items,tip,reset,style);
    anchor.parentNode.insertBefore(root,anchor.nextSibling);
    let disposed=false,lastStatus='',lastRoom=-1;
    const render=()=>{
      if(disposed||!root.open||getMode()!=='play')return;
      try{
        const state=engine.observe(getGame());
        const text=`Room ${state.room+1}: ${state.complete}/${state.total} practice milestones`;
        if(progress.textContent!==text)progress.textContent=text;
        const signature=state.tasks.map(task=>`${task.id}:${task.complete}`).join('|');
        if(signature!==lastStatus||lastRoom!==state.room){
          items.replaceChildren(...state.tasks.map(task=>{
            const li=document.createElement('li');
            li.className=task.complete?'done':'pending';
            li.textContent=`${task.complete?'✓':'○'} ${task.label}`;
            return li;
          }));
          lastStatus=signature;lastRoom=state.room;
        }
        const hint=state.currentTask?.hint??
          (state.status==='finished'?'Campaign restored. Explore the rooms again whenever you like.':
            'All practice milestones are complete. Continue toward the portal.');
        if(tip.textContent!==hint)tip.textContent=hint;
      }catch(error){
        tip.textContent=error instanceof Error?error.message:'Training overlay is unavailable.';
      }
    };
    reset.onclick=()=>{engine.reset();lastStatus='';lastRoom=-1;render();};
    root.addEventListener('toggle',render);
    const ticker=window.setInterval(render,450);
    return {
      get state(){return engine.snapshot();},
      dispose(){if(disposed)return;disposed=true;window.clearInterval(ticker);reset.onclick=null;root.remove();}
    };
  }
}
