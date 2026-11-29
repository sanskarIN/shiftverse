namespace SV {
  export type Reality = 0 | 1 | 2;
  export type Rect = {x:number;y:number;w:number;h:number};
  export type Solid = Rect & {mask?:number};
  export type Shard = {x:number;y:number;reality:Reality};
  export type Machine = Rect & {axis:'x'|'y';distance:number;period:number;phase:number;kind:'laser'|'platform'};
  export type Relay = {x:number;y:number;reality:Reality;id:string};
  export type Gate = Rect & {relay:string};
  export type Plate = Rect & {id:string;reality:Reality};
  export type Echo = {body:Rect;reality:Reality};
  export type Room = {name:string;hint:string;spawn:{x:number;y:number};exit:Rect;solids:Solid[];shards:Shard[];machines:Machine[];hazards:Solid[];relays?:Relay[];gates?:Gate[];plates?:Plate[]};
  export type Input = {left?:boolean;right?:boolean;jump?:boolean;shift?:boolean;echo?:boolean;reality?:Reality};
  export const W=960,H=540,STEP=1/120, ALL=7;
  export const colors=['#53e8f4','#c2a0ff','#ffca70'];
  export const names=['PRIME','INVERSE','CHRONO'];
  const floor={x:0,y:500,w:W,h:40}, ceiling={x:0,y:0,w:W,h:40};
  const s=(x:number,y:number,w:number,h:number,mask?:number):Solid=>({x,y,w,h,mask});
  const q=(x:number,y:number,reality:Reality):Shard=>({x,y,reality});
  const laser=(x:number,y:number,w:number,h:number,distance:number,period:number,phase=0):Machine=>({x,y,w,h,axis:'y',distance,period,phase,kind:'laser'});
  const lift=(x:number,y:number,w:number,h:number,distance:number,period:number):Machine=>({x,y,w,h,axis:'y',distance,period,phase:0,kind:'platform'});
  const exit=(x=882,y=438):Rect=>({x,y,w:50,h:62});
  export const rooms:Room[]=[
    {name:'01 / THE AWAKENING',hint:'Collect the cyan fragment. Shift to Inverse to reach the ceiling; return to Prime for the exit.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(400,320,46,180),s(685,40,42,158)],shards:[q(248,480,0),q(555,58,1)],machines:[],hazards:[]},
    {name:'02 / THE CLOCKWORK',hint:'Jump over the low barrier. Freeze the moving scanner high above your path in Chrono.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(295,452,35,48)],shards:[q(210,480,0),q(620,480,2),q(810,58,1)],machines:[laser(485,95,26,145,254,2.8,0)],hazards:[]},
    {name:'03 / THE FRACTURE',hint:'The floor is broken. Inverse is your bridge; the middle fragment is only tangible in Chrono.',spawn:{x:72,y:466},exit:exit(),solids:[ceiling,s(0,500,300,40),s(660,500,300,40),s(430,330,110,18,4)],shards:[q(210,480,0),q(480,310,2),q(785,480,0)],machines:[lift(350,430,70,14,140,3.4)],hazards:[]},
    {name:'04 / THE PARADOX',hint:'Ghost walls are solid only in their matching reality. Take the ceiling route, then descend.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(315,40,40,460,1),s(610,40,40,460,2),s(745,420,50,80,4)],shards:[q(205,480,0),q(475,58,1),q(710,480,2)],machines:[laser(840,105,22,100,230,3.5)],hazards:[]},
    {name:'05 / THE THRESHOLD',hint:'Combine every skill: reach the ceiling, freeze the scanner, recover the final fragment, escape.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(275,320,46,180),s(500,40,42,145),s(715,40,30,460,2)],shards:[q(180,480,0),q(415,58,1),q(635,480,2),q(805,480,0)],machines:[laser(570,90,25,140,260,3.1),lift(360,360,80,12,85,2.6)],hazards:[s(765,490,24,10)]},
    {name:'06 / SIGNAL RELAY',hint:'Touch the amber relay in Chrono to open the first seal. An Inverse relay opens the second.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling],shards:[q(160,480,0),q(575,58,1),q(740,480,2)],machines:[],hazards:[],relays:[{x:230,y:480,reality:2,id:'a'},{x:615,y:58,reality:1,id:'b'}],gates:[{x:390,y:40,w:32,h:460,relay:'a'},{x:680,y:40,w:32,h:460,relay:'b'}]},
    {name:'07 / THE TEMPORAL BRIDGE',hint:'Use the ceiling to reach the island. Freeze the shuttle and energize the Chrono relay to unlock the far side.',spawn:{x:72,y:466},exit:exit(),solids:[ceiling,s(0,500,300,40),s(390,500,180,40),s(690,500,270,40)],shards:[q(200,480,0),q(450,480,2),q(770,480,0)],machines:[{x:302,y:445,w:78,h:14,axis:'x',distance:92,period:3.2,phase:0,kind:'platform'}],hazards:[],relays:[{x:510,y:480,reality:2,id:'a'}],gates:[{x:630,y:40,w:28,h:460,relay:'a'}]},
    {name:'08 / THE LAST SEAL',hint:'The final seals require Inverse and Chrono. Freeze the scanner at a safe height, then jump the broken conduit.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(290,40,36,460,1)],shards:[q(160,480,0),q(450,58,1),q(670,480,2),q(850,480,0)],machines:[laser(600,90,24,135,260,3.1)],hazards:[s(720,490,24,10)],relays:[{x:480,y:58,reality:1,id:'a'},{x:690,y:480,reality:2,id:'b'}],gates:[{x:560,y:40,w:28,h:460,relay:'a'},{x:790,y:40,w:28,h:460,relay:'b'}]},
    {name:'09 / THE ECHO CHAMBER',hint:'Stand on the cyan pressure plate and press E to leave a phase echo. It holds the gate open while you move away.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(590,325,36,175,1)],shards:[q(160,480,0),q(490,58,1),q(790,480,2)],machines:[],hazards:[],plates:[{x:242,y:466,w:60,h:34,id:'echo-a',reality:0}],gates:[{x:365,y:40,w:30,h:460,relay:'echo-a'}]},
    {name:'10 / BEYOND REALITY',hint:'Anchor an echo on the Inverse ceiling plate. Then unlock the Chrono relay and escape through the restored portal.',spawn:{x:72,y:466},exit:exit(),solids:[floor,ceiling,s(300,320,42,180,1)],shards:[q(160,480,0),q(220,58,1),q(565,480,2),q(850,480,0)],machines:[laser(640,95,24,120,240,3.6)],hazards:[s(740,490,24,10)],plates:[{x:230,y:40,w:75,h:34,id:'echo-a',reality:1}],relays:[{x:580,y:480,reality:2,id:'b'}],gates:[{x:390,y:40,w:30,h:460,relay:'echo-a'},{x:805,y:40,w:28,h:460,relay:'b'}]}
  ];
  export const overlap=(a:Rect,b:Rect)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  export const active=(s:Solid,r:Reality)=>((s.mask??ALL)&(1<<r))!==0;
  export const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
  export function machineRect(m:Machine,t:number):Rect {const d=m.distance*(.5-.5*Math.cos(2*Math.PI*(t/m.period+m.phase)));return {x:m.x+(m.axis==='x'?d:0),y:m.y+(m.axis==='y'?d:0),w:m.w,h:m.h};}
  export type RoomResult={level:number;seconds:number;deaths:number;shifts:number};
  export class Game {
    level=0; reality:Reality=0; p:Rect={x:0,y:0,w:26,h:34}; vx=0;vy=0; clock=0; elapsed=0; deaths=0; shifts=0; cooldown=0; grounded=false; coyote=0; buffer=0; collected=new Set<number>(); status:'playing'|'won'='playing'; event=''; lastInput:Input={}; carrier=-1; relays=new Set<string>(); roomElapsed=0; roomDeaths=0; roomShifts=0; results:RoomResult[]=[]; echo:Echo|null=null;
    constructor(level=0){this.load(level);}
    get room(){return rooms[this.level];}
    get gravity(){return this.reality===1?-1:1;}
    get complete(){return this.collected.size===this.room.shards.length && this.relays.size===(this.room.relays?.length??0);}
    load(n:number){this.level=clamp(Math.floor(Number.isFinite(n)?n:0),0,rooms.length-1);this.status='playing';this.roomElapsed=0;this.roomDeaths=0;this.roomShifts=0;this.reset();}
    reset(){this.p={...this.room.spawn,w:26,h:34};this.reality=0;this.vx=0;this.vy=0;this.clock=0;this.cooldown=0;this.grounded=false;this.coyote=0;this.buffer=0;this.collected.clear();this.relays.clear();this.echo=null;this.carrier=-1;this.lastInput={};this.event='restart';}
    plateActive(plate:Plate, echo=this.echo):boolean {
      return (plate.reality===this.reality&&overlap(plate,this.p)) || !!(echo&&echo.reality===plate.reality&&overlap(plate,echo.body));
    }
    gateOpen(gate:Gate, echo=this.echo):boolean {
      return this.relays.has(gate.relay) || (this.room.plates??[]).some(p=>p.id===gate.relay&&!!echo&&echo.reality===p.reality&&overlap(p,echo.body));
    }
    toggleEcho():boolean {
      if(!this.room.plates?.length){this.event='echo-unavailable';return false;}
      const next:Echo|null=this.echo?null:{body:{...this.p},reality:this.reality};
      if(!this.echo&&!this.grounded){this.event='echo-airborne';return false;}
      if((this.room.gates??[]).some(g=>!this.gateOpen(g,next)&&overlap(g,this.p))){this.event='echo-blocked';return false;}
      this.echo=next;this.event=next?'echo-set':'echo-clear';return true;
    }
    restart(){this.roomDeaths++;this.deaths++;this.reset();}
    solids(r=this.reality):Rect[]{return [...(this.room.gates??[]).filter(g=>!this.gateOpen(g)),...this.room.solids.filter(s=>active(s,r)),...this.room.machines.filter(m=>m.kind==='platform').map(m=>machineRect(m,this.clock))];}
    shift(r:Reality){if(![0,1,2].includes(r)||r===this.reality||this.cooldown>0)return false; if(this.solids(r).some(s=>overlap(this.p,s))){this.event='blocked';return false;}const old=this.gravity;this.reality=r;if(old!==this.gravity)this.vy=0;this.grounded=false;this.carrier=-1;this.coyote=0;this.cooldown=.18;this.shifts++;this.roomShifts++;this.event='shift';return true;}
    die(){this.deaths++;this.roomDeaths++;this.reset();this.event='death';}
    moveX(dx:number,solids:Rect[]){this.p.x+=dx;for(const s of solids){if(!overlap(this.p,s))continue;if(dx>0)this.p.x=s.x-this.p.w;else if(dx<0)this.p.x=s.x+s.w;this.vx=0;}this.p.x=clamp(this.p.x,0,W-this.p.w);}
    moveY(dy:number,solids:Rect[]){this.p.y+=dy;for(const s of solids){if(!overlap(this.p,s))continue;if(dy>0)this.p.y=s.y-this.p.h;else if(dy<0)this.p.y=s.y+s.h; if(dy*this.gravity>0){this.grounded=true;this.carrier=this.room.machines.findIndex(m=>{if(m.kind!=='platform')return false;const b=machineRect(m,this.clock);return Math.abs(b.x-s.x)<.01&&Math.abs(b.y-s.y)<.01;});}this.vy=0;}}
    step(input:Input={},dt=STEP){if(this.status!=='playing')return;dt=Number.isFinite(dt)?clamp(dt,0,STEP):0;if(!dt)return;this.event='';this.elapsed+=dt;this.roomElapsed+=dt;this.cooldown=Math.max(0,this.cooldown-dt);if(input.reality!==undefined&&input.reality!==this.lastInput.reality)this.shift(input.reality);else if(input.shift&&!this.lastInput.shift)this.shift(((this.reality+1)%3) as Reality);
      if(input.echo&&!this.lastInput.echo)this.toggleEcho();
      if(input.jump&&!this.lastInput.jump)this.buffer=.12;this.lastInput={...input};this.buffer=Math.max(0,this.buffer-dt);this.coyote=this.grounded?.10:Math.max(0,this.coyote-dt);
      const before=this.clock;if(this.reality!==2)this.clock+=dt;
      if(this.carrier>=0){const m=this.room.machines[this.carrier];const a=machineRect(m,before),b=machineRect(m,this.clock);this.p.x+=b.x-a.x;this.p.y+=b.y-a.y;}
      const solids=this.solids();const dir=Number(!!input.right)-Number(!!input.left);const goal=dir*300;const accel=dir?2100:2500;this.vx+=clamp(goal-this.vx,-accel*dt,accel*dt);
      if(this.buffer>0&&this.coyote>0){this.vy=-this.gravity*480;this.buffer=0;this.coyote=0;this.grounded=false;this.carrier=-1;this.event='jump';}
      this.vy=clamp(this.vy+this.gravity*1150*dt,-650,650);this.grounded=false;this.carrier=-1;this.moveX(this.vx*dt,solids);this.moveY(this.vy*dt,solids);
      if(this.p.y>H+30||this.p.y+this.p.h< -30||this.room.hazards.some(s=>active(s,this.reality)&&overlap(this.p,s))||this.room.machines.some(m=>m.kind==='laser'&&overlap(this.p,machineRect(m,this.clock)))){this.die();return;}
      this.room.shards.forEach((q,i)=>{if(q.reality===this.reality&&!this.collected.has(i)&&overlap(this.p,{x:q.x-15,y:q.y-15,w:30,h:30})){this.collected.add(i);this.event='collect';}});
      for(const relay of this.room.relays??[]){if(relay.reality===this.reality&&!this.relays.has(relay.id)&&overlap(this.p,{x:relay.x-17,y:relay.y-17,w:34,h:34})){this.relays.add(relay.id);this.event='relay';}}
      if(this.complete&&overlap(this.p,this.room.exit)){this.results.push({level:this.level,seconds:this.roomElapsed,deaths:this.roomDeaths,shifts:this.roomShifts});if(this.level===rooms.length-1){this.status='won';this.event='win';}else{this.load(this.level+1);this.event='next';}}
    }
  }
  /** A succinct, non-spoiler list of outstanding room objectives. Kept in the
   * pure engine so UI renderers and test tools agree on what is left to do. */
  export function objectiveSummary(game: Game): string {
    if (game.complete) return 'All objectives complete · reach the EXIT portal';
    const pending = [0, 0, 0];
    game.room.shards.forEach((item, i) => { if (!game.collected.has(i)) pending[item.reality]++; });
    const words: string[] = [];
    pending.forEach((count, i) => { if (count) words.push(`${names[i]} ${count} fragment${count===1?'':'s'}`); });
    const relays = (game.room.relays??[]).filter(r => !game.relays.has(r.id));
    if (relays.length) words.push(`${relays.length} relay${relays.length===1?'':'s'}`);
    const needsEcho = (game.room.plates??[]).some(plate =>
      (game.room.gates??[]).some(gate => gate.relay===plate.id && !game.gateOpen(gate)));
    if (needsEcho) words.push('anchor an echo');
    return 'Remaining · ' + words.join(' · ');
  }
  export type RecordEntry={seconds:number;deaths:number;shifts:number};
  export type CampaignRecord=RecordEntry & {rooms:number};
  export function campaignRecord(results:RoomResult[]):CampaignRecord|null {
    if(results.length!==rooms.length)return null;
    let seconds=0,deaths=0,shifts=0;
    for(let i=0;i<results.length;i++){
      const r=results[i];
      if(r.level!==i||!Number.isFinite(r.seconds)||r.seconds<=0||!Number.isSafeInteger(r.deaths)||r.deaths<0||!Number.isSafeInteger(r.shifts)||r.shifts<0)return null;
      seconds+=r.seconds;deaths+=r.deaths;shifts+=r.shifts;
    }
    if(seconds>1e7||!Number.isSafeInteger(deaths)||!Number.isSafeInteger(shifts))return null;
    return {seconds,deaths,shifts,rooms:rooms.length};
  }
  export function recordCampaign(save:Save,results:RoomResult[]):boolean {
    const record=campaignRecord(results),old=save.campaign;
    if(!record||old&&(old.deaths<record.deaths||old.deaths===record.deaths&&old.seconds<=record.seconds))return false;
    save.campaign=record;return true;
  }
  export type Save={campaign?:CampaignRecord;unlocked:number;muted:boolean;reduced:boolean;music:boolean;contrast:boolean;records:Record<string,RecordEntry>};
  export function parseSave(raw:string|null):Save {
    let d:any;try{d=JSON.parse(raw??'{}');}catch{d={};}
    const records:Save['records']={};
    for(let i=0;i<rooms.length;i++){const r=d?.records?.[i];if(r&&typeof r.seconds==='number'&&Number.isFinite(r.seconds)&&r.seconds>0&&r.seconds<=1e7&&Number.isSafeInteger(r.deaths)&&r.deaths>=0&&Number.isSafeInteger(r.shifts)&&r.shifts>=0)records[i]={seconds:r.seconds,deaths:r.deaths,shifts:r.shifts};}
    const c=d?.campaign;
    const campaign=c&&c.rooms===rooms.length&&typeof c.seconds==='number'&&Number.isFinite(c.seconds)&&c.seconds>0&&c.seconds<=1e7&&Number.isSafeInteger(c.deaths)&&c.deaths>=0&&Number.isSafeInteger(c.shifts)&&c.shifts>=0?{seconds:c.seconds,deaths:c.deaths,shifts:c.shifts,rooms:c.rooms}:undefined;
    return {campaign,unlocked:clamp(Number.isInteger(d?.unlocked)?d.unlocked:0,0,rooms.length-1),muted:d?.muted===true,reduced:d?.reduced===true,music:d?.music!==false,contrast:d?.contrast===true,records};
  }
  export function recordResult(save:Save,result:RoomResult){const {level,seconds,deaths,shifts}=result;const old=save.records[level];if(!old||deaths<old.deaths||(deaths===old.deaths&&seconds<old.seconds))save.records[level]={seconds,deaths,shifts};save.unlocked=Math.max(save.unlocked,Math.min(rooms.length-1,level+1));}
}
