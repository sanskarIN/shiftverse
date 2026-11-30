namespace SV {
  /** Deterministic, geometry-first sketch generator. Generation is NOT a
   * substitute for a witnessed win or human review. */
  export type WorkshopGeneratorTheme='fundamentals'|'inversion'|'chronostasis'|
    'phase-walls'|'relay'|'echo'|'mixed';
  export type WorkshopGeneratorOptions={seed:number;theme:WorkshopGeneratorTheme;
    difficulty:1|2|3|4|5;includeScanner?:boolean;includePlatform?:boolean;
    avoidMasks?:boolean;includeHint?:boolean};
  export type WorkshopGeneratedRoom={room:Room;seed:number;theme:WorkshopGeneratorTheme;
    difficulty:number;geometry:WorkshopDiagnostic[];warnings:string[];
    features:string[];signature:string;attempts:number;accepted:boolean};
  export type WorkshopGeneratorPortfolio={rooms:WorkshopGeneratedRoom[];
    valid:number;rejected:number;unique:number;recommendations:string[]};
  const wgThemes:readonly WorkshopGeneratorTheme[]=[
    'fundamentals','inversion','chronostasis','phase-walls','relay','echo','mixed'];
  const wgCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wgInt=(v:unknown,a:number,b:number)=>typeof v==='number'&&
    Number.isSafeInteger(v)&&v>=a&&v<=b;
  function wgSeed(seed:number):()=>number{
    if(!wgInt(seed,0,0xffffffff))throw new Error('Generation seed must be an unsigned 32-bit integer.');
    let state=(seed||0x9e3779b9)>>>0;
    return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;
      return (state>>>0)/0x100000000;};
  }
  const wgPick=(rng:()=>number,min:number,max:number)=>min+Math.floor(rng()*(max-min+1));
  const wgReality=(rng:()=>number):Reality=>wgPick(rng,0,2) as Reality;
  const wgGrid=(rng:()=>number,min:number,max:number,grid=8)=>wgPick(rng,Math.ceil(min/grid),Math.floor(max/grid))*grid;
  const wgMasked=(rng:()=>number,avoid=false)=>avoid?undefined:(1<<wgReality(rng));
  const wgFeatureLabel=(theme:WorkshopGeneratorTheme)=>({fundamentals:'Prime fundamentals',
    inversion:'Inverse gravity',chronostasis:'Chrono time freeze',
    'phase-walls':'Reality-specific barriers',relay:'Linked relay gates',
    echo:'Phase-echo pressure plates',mixed:'Multi-mechanic combination'}[theme]);
  const wgNormal={name:'01 / CUSTOM DESIGN',hint:'Recover each phase-matched fragment and reach the exit.',
    spawn:{x:72,y:466},exit:{x:866,y:438,w:52,h:62},solids:[
      {x:0,y:0,w:960,h:40},{x:0,y:500,w:960,h:40}],shards:[],
    machines:[],hazards:[],relays:[],gates:[],plates:[]} as Room;
  function wgThemeRequired(options:WorkshopGeneratorOptions):void{
    if(!options||!wgInt(options.seed,0,0xffffffff)||!wgThemes.includes(options.theme)||
      !wgInt(options.difficulty,1,5)||
      (options.includeScanner!==undefined&&typeof options.includeScanner!=='boolean')||
      (options.includePlatform!==undefined&&typeof options.includePlatform!=='boolean')||
      (options.avoidMasks!==undefined&&typeof options.avoidMasks!=='boolean')||
      (options.includeHint!==undefined&&typeof options.includeHint!=='boolean'))
      throw new Error('Invalid seed, theme, or bounded generator difficulty.');
  }
  function wgProbe(room:Room){return validateWorkshop({format:WORKSHOP_FORMAT,schema:1,
    name:'Generated design',description:'Local generation',created:0,updated:0,
    rooms:[{id:'room-1',title:'Generated room',updated:0,room}]});}
  const wgPoint=(x:number,y:number,reality:Reality):Shard=>({x,y,reality});
  function wgGenerate(options:WorkshopGeneratorOptions,seed:number):Room{
    const rng=wgSeed(seed),room=wgCopy(wgNormal),difficulty=options.difficulty,theme=options.theme;
    const x1=wgGrid(rng,195,257),x2=wgGrid(rng,400,492),x3=wgGrid(rng,675,756);
    room.name=`GENERATED / ${theme.toUpperCase().replace('-',' ')} ${String(seed>>>0).slice(-6)}`;
    const hints:string[]=['Each reality contains different opportunities.',
      'SHIFT cycles worlds; 1/2/3 selects them directly.'];
    room.shards.push(wgPoint(x1,480,0));
    const addInverse=theme==='inversion'||theme==='mixed'||theme==='relay'||theme==='echo'||difficulty>2;
    const addChrono=theme==='chronostasis'||theme==='mixed'||theme==='relay'||difficulty>3;
    if(addInverse){room.shards.push(wgPoint(x2,58,1));hints.push('Inverse flips gravity toward the ceiling.');}
    if(addChrono){room.shards.push(wgPoint(x3,480,2));hints.push('Chrono freezes moving machines, not your movement.');}
    // Optional low barriers are deliberately spaced to preserve a route
    // along the opposite gravity surface. Geometric reach is not certified.
    if(theme==='inversion'||theme==='phase-walls'||theme==='mixed'||difficulty>=4){
      const pos=wgGrid(rng,292,348),height=wgGrid(rng,104,176);
      const mask=theme==='phase-walls'?1:options.avoidMasks?undefined:wgMasked(rng);
      room.solids.push({x:pos,y:500-height,w:wgGrid(rng,24,40),h:height,...(mask?{mask}:{})});
    }
    if(theme==='phase-walls'||theme==='mixed'){
      const a=wgGrid(rng,552,604);
      room.solids.push({x:a,y:40,w:wgGrid(rng,24,40),h:460,mask:1});
      if(difficulty>3)room.solids.push({x:wgGrid(rng,772,800),y:40,w:24,h:460,mask:2});
      hints.push('Walls that exist in one reality may be absent in another.');
    }
    if(theme==='relay'||theme==='mixed'){
      room.relays!.push({x:wgGrid(rng,278,320),y:480,reality:2,id:'signal-a'});
      room.gates!.push({x:wgGrid(rng,510,535),y:40,w:28,h:460,relay:'signal-a'});
      if(difficulty>=4){
        room.relays!.push({x:wgGrid(rng,605,648),y:58,reality:1,id:'signal-b'});
        room.gates!.push({x:wgGrid(rng,806,834),y:40,w:26,h:460,relay:'signal-b'});
      }
      hints.push('Touch a matching relay to keep its linked gate open.');
    }
    if(theme==='echo'||theme==='mixed'&&difficulty>=4){
      const ceiling=difficulty>=4;
      room.plates!.push(ceiling?{x:wgGrid(rng,180,235),y:40,w:70,h:34,reality:1,id:'echo-a'}:
        {x:wgGrid(rng,180,235),y:466,w:70,h:34,reality:0,id:'echo-a'});
      room.gates!.push({x:wgGrid(rng,390,425),y:40,w:28,h:460,relay:'echo-a'});
      hints.push('Anchor E while grounded on the matching pressure plate.');
    }
    const shouldScan=options.includeScanner??(theme==='chronostasis'||theme==='mixed'||difficulty>=5);
    if(shouldScan){
      const x=wgGrid(rng,570,684);
      room.machines.push({x,y:85,w:24,h:wgGrid(rng,94,124),axis:'y',distance:wgGrid(rng,166,235),
        period:wgPick(rng,24,44)/10,phase:wgPick(rng,0,19)/20,kind:'laser'});
      hints.push('Check scanner timing before attempting a crossing.');
    }
    const shouldLift=options.includePlatform??(difficulty>=3&&theme==='chronostasis');
    if(shouldLift){
      const axis=wgPick(rng,0,1)?'x':'y';
      room.machines.push({x:wgGrid(rng,370,452),y:wgGrid(rng,365,417),w:wgGrid(rng,56,80),h:12,
        axis,distance:wgGrid(rng,48,112),period:wgPick(rng,22,40)/10,phase:0,kind:'platform'});
    }
    if(difficulty>=4&&theme!=='echo'){
      const x=wgGrid(rng,710,750),w=wgGrid(rng,16,25);
      room.hazards.push({x,y:490,w,h:10});
      hints.push('Avoid red conduit hazards.');
    }
    if(difficulty>=5&&theme==='fundamentals'){
      room.shards.push(wgPoint(wgGrid(rng,765,795),480,0));
    }
    room.hint=(options.includeHint===false?'Experiment with timing and reality selection.':hints.join(' ')).slice(0,1000);
    return room;
  }
  const wgSignature=(room:Room)=>{
    const compact=JSON.stringify({spawn:room.spawn,exit:room.exit,solids:room.solids,
      shards:room.shards,machines:room.machines,hazards:room.hazards,
      gates:room.gates,plates:room.plates,relays:room.relays});
    let h=2166136261;for(let i=0;i<compact.length;i++)h=Math.imul(h^compact.charCodeAt(i),16777619)>>>0;
    return h.toString(16).padStart(8,'0');
  };
  /** Geometry diagnostics are revisited here independently of RNG choices;
   * we reject structurally invalid variants instead of 'repairing' them. */
  export function generateWorkshopRoom(options:WorkshopGeneratorOptions):WorkshopGeneratedRoom{
    wgThemeRequired(options);
    for(let attempt=0;attempt<40;attempt++){
      const seed=(options.seed+Math.imul(attempt,0x9e3779b1))>>>0;
      const room=wgGenerate(options,seed),valid=wgProbe(room);
      if(!valid.ok)continue;
      const geometry=inspectWorkshop({format:WORKSHOP_FORMAT,schema:1,
        name:'Generated design',description:'Local generation',created:0,updated:0,
        rooms:[{id:'room-1',title:'Generated room',updated:0,room}]});
      const features=[wgFeatureLabel(options.theme)];
      if(room.shards.some(s=>s.reality===1))features.push('Inverse collectibles');
      if(room.shards.some(s=>s.reality===2))features.push('Chrono collectibles');
      if(room.machines.some(m=>m.kind==='laser'))features.push('Moving scanner');
      if(room.machines.some(m=>m.kind==='platform'))features.push('Moving platform');
      if(room.gates?.length)features.push('Linked security gates');
      if(room.plates?.length)features.push('Phase echo control');
      const warnings=['Generator checks structural validity only; a complete playthrough remains required.',
        ...geometry.filter(i=>i.severity==='warning').slice(0,10).map(i=>i.message)];
      return {room,seed,theme:options.theme,difficulty:options.difficulty,
        geometry,warnings,features,signature:wgSignature(room),attempts:attempt+1,accepted:true};
    }
    throw new Error('No structurally valid generated room found within 40 attempts. Change the settings.');
  }
  export function generateWorkshopPortfolio(options:WorkshopGeneratorOptions,
    count:number):WorkshopGeneratorPortfolio{
    wgThemeRequired(options);
    if(!wgInt(count,1,WORKSHOP_MAX_ROOMS))throw new Error('Portfolio must contain 1–12 rooms.');
    const seen=new Set<string>(),results:WorkshopGeneratedRoom[]=[];
    let rejected=0;
    for(let i=0;i<count;i++){
      let accepted:WorkshopGeneratedRoom|null=null;
      for(let attempt=0;attempt<8;attempt++){
        const seed=(options.seed+Math.imul(i*8+attempt,0x85ebca6b))>>>0;
        const item=generateWorkshopRoom({...options,seed});
        if(seen.has(item.signature)){rejected++;continue;}
        seen.add(item.signature);accepted=item;break;
      }
      if(!accepted)throw new Error('Could not make enough distinct geometry variants.');
      results.push(accepted);
    }
    return {rooms:results,valid:results.length,rejected,unique:seen.size,
      recommendations:['Review geometry and gate ordering before publishing.',
        'Obtain one witnessed, independently reproduced win per room.',
        'Test keyboard, touch, gamepad and low-motion settings with real players.']};
  }
  export function workshopGeneratorToProject(options:WorkshopGeneratorOptions,count=1,
    now=0):WorkshopProject{
    if(!wgInt(now,0,Number.MAX_SAFE_INTEGER))throw new Error('Generation timestamp is invalid.');
    const portfolio=generateWorkshopPortfolio(options,count);
    const project=newWorkshopProject(now);
    project.name=`Generated ${options.theme} workshop`;
    project.description=`Seed ${options.seed} · difficulty ${options.difficulty}. Geometry requires manual playtesting.`;
    project.rooms=portfolio.rooms.map((entry,i)=>({id:`room-${i+1}`,
      title:`${String(i+1).padStart(2,'0')} · ${wgFeatureLabel(options.theme)}`,
      updated:now,room:entry.room}));
    const diagnostic=validateWorkshop(project);
    if(!diagnostic.ok)throw new Error('Generated project failed independent validation.');
    return project;
  }
  export function workshopGeneratorReview(entry:WorkshopGeneratedRoom):string{
    const room=entry.room;
    return [`Seed: ${entry.seed} · ${entry.theme} · difficulty ${entry.difficulty}`,
      `Geometry: ${entry.accepted?'valid':'rejected'} · ${entry.attempts} attempt(s) · ${entry.signature}`,
      `${room.shards.length} fragments · ${room.gates?.length??0} gates · ${room.machines.length} machines`,
      `Mechanics: ${entry.features.join(', ')}`,
      ...entry.warnings.map(x=>`Caution: ${x}`),
      'Never call this a proven solution until a real win has been observed and reproduced.'].join('\n');
  }
}
