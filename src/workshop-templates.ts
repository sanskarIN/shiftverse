namespace SV {
  export type WorkshopTemplateKey='first-shift'|'ceiling-run'|'frozen-signal'|
    'phase-screen'|'relay-doors'|'echo-pad'|'fractured-floor'|'temporal-ferry'|
    'ceiling-circuit'|'three-reality-finale'|'safe-room'|'scanner-slalom';
  export type WorkshopTemplate={key:WorkshopTemplateKey;title:string;mechanics:string[];
    description:string;room:Room;status:'draft';warnings:string[]};
  type WorkshopTemplateSpec={key:WorkshopTemplateKey;title:string;description:string;
    mechanics:string[];hint:string;solids?:Solid[];shards?:Shard[];machines?:Machine[];
    hazards?:Solid[];relays?:Relay[];gates?:Gate[];plates?:Plate[];
    spawn?:{x:number;y:number};exit?:Rect;floor?:'full'|'broken'|'none';ceiling?:boolean};
  const wS=(x:number,y:number,w:number,h:number,mask?:number):Solid=>({x,y,w,h,...(mask?{mask}:{})});
  const wQ=(x:number,y:number,reality:Reality):Shard=>({x,y,reality});
  const wRelay=(x:number,y:number,reality:Reality,id:string):Relay=>({x,y,reality,id});
  const wGate=(x:number,dependency:string):Gate=>({x,y:40,w:30,h:460,relay:dependency});
  const wLaser=(x:number,y:number,distance:number,period:number):Machine=>
    ({x,y,w:24,h:110,axis:'y',distance,period,phase:0,kind:'laser'});
  const wFerry=(x:number,y:number,distance:number,period:number):Machine=>
    ({x,y,w:78,h:14,axis:'x',distance,period,phase:0,kind:'platform'});
  const WS_TEMPLATES:readonly WorkshopTemplateSpec[]=[
    {key:'first-shift',title:'First Shift',description:'Two collectibles introduce travel between floor and ceiling.',
      mechanics:['move','shift','gravity'],
      hint:'Recover the floor fragment first. Enter Inverse to reach the ceiling fragment, then return to Prime.',
      shards:[wQ(205,480,0),wQ(595,58,1)],solids:[wS(395,400,40,100)]},
    {key:'ceiling-run',title:'Ceiling Run',description:'A vertical barrier divides the floor path; Inverse reveals a route above.',
      mechanics:['gravity','jump','phase barriers'],
      hint:'An Inverse ceiling traversal avoids the central floor conduit. Return to Prime for the exit.',
      shards:[wQ(220,480,0),wQ(480,58,1),wQ(710,480,2)],
      solids:[wS(420,305,36,195),wS(640,40,40,150)]},
    {key:'frozen-signal',title:'Frozen Signal',description:'A laser scanner challenges timing, with Chrono freezing machinery.',
      mechanics:['moving laser','chrono','timing'],
      hint:'Observe the scanner range, then enter Chrono when the path is clear.',
      shards:[wQ(230,480,0),wQ(585,480,2),wQ(775,58,1)],
      machines:[wLaser(520,82,250,3.5)],solids:[wS(325,445,40,55)]},
    {key:'phase-screen',title:'Phase Screen',description:'Reality-masked walls reward choosing the correct timeline.',
      mechanics:['phase barriers','reality selection'],
      hint:'A barrier exists in one timeline but may be absent in the next. Check wall colors.',
      shards:[wQ(220,480,0),wQ(470,58,1),wQ(735,480,2)],
      solids:[wS(350,40,35,460,1),wS(630,40,35,460,2)]},
    {key:'relay-doors',title:'Relay Doors',description:'Two phase-matched relays operate security seals.',
      mechanics:['relays','gates','phase switching'],
      hint:'Activate the Chrono relay first and the Inverse relay second to open both doors.',
      shards:[wQ(170,480,0),wQ(540,58,1),wQ(770,480,2)],
      relays:[wRelay(250,480,2,'alpha'),wRelay(565,58,1,'beta')],
      gates:[wGate(385,'alpha'),wGate(682,'beta')]},
    {key:'echo-pad',title:'Echo Pad',description:'Anchor an echo on a pressure plate to hold a gate open.',
      mechanics:['phase echo','pressure plate','gate'],
      hint:'Stand grounded on the left pressure plate and anchor with E, then travel past the linked door.',
      shards:[wQ(150,480,0),wQ(620,58,1),wQ(770,480,2)],
      plates:[{x:230,y:466,w:65,h:34,id:'echo-a',reality:0}],
      gates:[wGate(425,'echo-a')]},
    {key:'fractured-floor',title:'Fractured Floor',description:'A large floor gap encourages a gravity-assisted detour.',
      mechanics:['missing floor','gravity','chrono'],
      hint:'Traverse the ceiling in Inverse before dropping to the far side. Take care over the central gap.',
      floor:'broken',shards:[wQ(160,480,0),wQ(478,58,1),wQ(780,480,0)],
      solids:[wS(465,320,82,18,4)]},
    {key:'temporal-ferry',title:'Temporal Ferry',description:'A horizontal shuttle crosses a missing floor section.',
      mechanics:['platform','chrono','jump'],
      hint:'Freeze the shuttle in Chrono when it reaches a useful position. Explore the ceiling route as well.',
      floor:'broken',shards:[wQ(180,480,0),wQ(470,58,1),wQ(770,480,2)],
      machines:[wFerry(330,435,145,3.8)],solids:[wS(425,370,96,16,4)]},
    {key:'ceiling-circuit',title:'Ceiling Circuit',description:'A ceiling pressure plate and a phase-matched relay control separate gates.',
      mechanics:['inverse echo','relay','multi-stage gate'],
      hint:'Ground yourself on the ceiling plate in Inverse to anchor an echo. The Chrono relay controls the final seal.',
      shards:[wQ(165,480,0),wQ(250,58,1),wQ(605,480,2)],
      plates:[{x:230,y:40,w:75,h:34,id:'ceiling',reality:1}],
      relays:[wRelay(610,480,2,'final')],
      gates:[wGate(400,'ceiling'),wGate(795,'final')]},
    {key:'three-reality-finale',title:'Three-Reality Finale',
      description:'Combines scanner timing, a reality wall, relays and phase echo pressure.',
      mechanics:['three realities','chrono','gate','echo','hazard'],
      hint:'Anchor the Prime echo, use Inverse to route around barriers, then synchronize the Chrono relay.',
      shards:[wQ(175,480,0),wQ(440,58,1),wQ(665,480,2),wQ(825,480,0)],
      solids:[wS(370,355,36,145,1),wS(720,40,35,460,2)],
      plates:[{x:235,y:466,w:60,h:34,id:'echo-a',reality:0}],
      relays:[wRelay(665,480,2,'chrono-a')],
      gates:[wGate(500,'echo-a'),wGate(785,'chrono-a')],
      hazards:[wS(745,490,22,10)],machines:[wLaser(550,100,260,3.1)]},
    {key:'safe-room',title:'Safe Room',description:'A quiet phase-switching puzzle without lasers or spikes.',
      mechanics:['accessibility','movement','gravity'],
      hint:'Explore at your own pace. There are no moving hazards in this room.',
      shards:[wQ(180,480,0),wQ(445,58,1),wQ(710,480,2)],
      solids:[wS(450,390,60,110),wS(680,40,40,170)]},
    {key:'scanner-slalom',title:'Scanner Slalom',description:'Two independent laser sweeps create timing windows.',
      mechanics:['laser','chrono','timing','vertical navigation'],
      hint:'Each scanner follows a periodic path. The machine clock freezes in Chrono.',
      shards:[wQ(190,480,0),wQ(480,58,1),wQ(750,480,2)],
      machines:[wLaser(370,90,245,2.7),wLaser(655,100,240,3.9)],
      solids:[wS(525,450,34,50)]}
  ];
  function workshopTemplateRoom(spec:WorkshopTemplateSpec):Room {
    const solids:Solid[]=[];
    if(spec.ceiling!==false)solids.push(wS(0,0,960,40));
    if(spec.floor==='broken'){
      solids.push(wS(0,500,295,40),wS(665,500,295,40));
    }else if(spec.floor!=='none')solids.push(wS(0,500,960,40));
    return {
      name:`CUSTOM / ${spec.title.toUpperCase()}`,
      hint:spec.hint,
      spawn:spec.spawn??{x:70,y:466},
      exit:spec.exit??{x:865,y:438,w:52,h:62},
      solids:[...solids,...(spec.solids??[])],
      shards:spec.shards??[wQ(205,480,0)],
      machines:spec.machines??[],hazards:spec.hazards??[],
      relays:spec.relays??[],gates:spec.gates??[],plates:spec.plates??[]
    };
  }
  export function workshopTemplateKeys():WorkshopTemplateKey[] {
    return WS_TEMPLATES.map(t=>t.key);
  }
  export function workshopTemplate(key:WorkshopTemplateKey):WorkshopTemplate {
    const spec=WS_TEMPLATES.find(value=>value.key===key);
    if(!spec)throw new Error('Unknown ShiftVerse workshop starter template.');
    const room=workshopTemplateRoom(spec);
    const review=auditCampaign([room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
    if(review.errors)throw new Error('Starter template has invalid geometry.');
    const warnings=review.issues.filter(i=>i.severity==='warning').map(i=>i.message);
    return {key:spec.key,title:spec.title,description:spec.description,
      mechanics:[...spec.mechanics],room:copyWorkshopRoom(room),status:'draft',warnings};
  }
  export function workshopTemplateCatalog():Omit<WorkshopTemplate,'room'>[]{
    return workshopTemplateKeys().map(key=>{
      const {room,...entry}=workshopTemplate(key);
      return entry;
    });
  }
  /** Create a project from a authored starter, explicitly not a verified solution. */
  export function workshopTemplateProject(key:WorkshopTemplateKey,now=0):WorkshopProject {
    const template=workshopTemplate(key);
    const project=newWorkshopProject(now);
    project.name=`${template.title} · Custom Puzzle`;
    project.description=template.description;
    project.rooms=[{id:'room-1',title:template.title,updated:now,room:template.room}];
    if(!validateWorkshop(project).ok)throw new Error('Template project did not pass validation.');
    return project;
  }
  /** Deterministic starter sequence for project workshops and tutorial demos. */
  export function workshopTemplateSequence(keys:readonly WorkshopTemplateKey[],now=0):WorkshopProject {
    if(!keys.length||keys.length>WORKSHOP_MAX_ROOMS)throw new Error('Starter sequence must have 1–12 rooms.');
    const project=newWorkshopProject(now);
    project.name='ShiftVerse Custom Puzzle Sequence';
    project.description='A local custom sequence. Templates are draft examples until manually playtested.';
    project.rooms=keys.map((key,index)=>{
      const template=workshopTemplate(key);
      return {id:`room-${index+1}`,title:template.title,updated:now,
        room:{...template.room,name:`${String(index+1).padStart(2,'0')} / ${template.title.toUpperCase()}`}};
    });
    if(!validateWorkshop(project).ok)throw new Error('Generated template sequence was invalid.');
    return project;
  }
  export function workshopTemplateRecommendation(goal:'learn'|'timing'|'puzzles'|'accessibility'|'advanced'):
    WorkshopTemplateKey[] {
    switch(goal){
      case 'learn':return ['first-shift','ceiling-run','phase-screen','relay-doors'];
      case 'timing':return ['frozen-signal','temporal-ferry','scanner-slalom'];
      case 'puzzles':return ['relay-doors','echo-pad','ceiling-circuit'];
      case 'accessibility':return ['safe-room','first-shift','phase-screen'];
      case 'advanced':return ['ceiling-circuit','three-reality-finale','scanner-slalom'];
    }
  }
}
