namespace SV {
  /** Structural comparisons for authoring variety. No similarity score is a
   * quality score, and similar silhouettes can still host different puzzles. */
  export const WORKSHOP_MOTIF_FORMAT='shiftverse-workshop-motif-survey';
  export type WorkshopMotifOptions={resolution:number;duplicateThreshold:number;
    hazardWeight:number;objectiveWeight:number};
  export type WorkshopMotifProfile={room:string;signature:string;features:string[];
    objects:number;obstacles:number;objectives:number;machines:number;
    phaseOccupancy:[number,number,number];phaseObjectives:[number,number,number];
    grid:ReadonlyArray<number>;complexity:number;notes:string[]};
  export type WorkshopMotifPair={first:number;second:number;similarity:number;
    sharedFeatures:string[];uniqueFirst:string[];uniqueSecond:string[];
    geometrySimilarity:number;objectiveSimilarity:number;duplicateCandidate:boolean};
  export type WorkshopMotifSurvey={format:typeof WORKSHOP_MOTIF_FORMAT;schema:1;
    project:string;count:number;profiles:WorkshopMotifProfile[];pairs:WorkshopMotifPair[];
    nearDuplicates:number;progressionWarnings:string[];notes:string[]};
  const wmOptions:WorkshopMotifOptions={resolution:24,duplicateThreshold:.86,
    hazardWeight:1.25,objectiveWeight:1.5};
  const wmValidateOptions=(raw:WorkshopMotifOptions)=>{
    if(!raw||!Number.isSafeInteger(raw.resolution)||raw.resolution<12||raw.resolution>96||
      typeof raw.duplicateThreshold!=='number'||!Number.isFinite(raw.duplicateThreshold)||
      raw.duplicateThreshold<.6||raw.duplicateThreshold>.99||
      typeof raw.hazardWeight!=='number'||!Number.isFinite(raw.hazardWeight)||
      raw.hazardWeight<.1||raw.hazardWeight>5||
      typeof raw.objectiveWeight!=='number'||!Number.isFinite(raw.objectiveWeight)||
      raw.objectiveWeight<.1||raw.objectiveWeight>5)
      throw new Error('Invalid Workshop structural motif settings.');
  };
  const wmRound=(x:number)=>Math.round(x*10000)/10000;
  const wmSolidPhase=(s:Solid,r:number)=>((s.mask??7)&(1<<r))!==0;
  const wmObstacle=(room:Room,r:Reality):Rect[]=>[
    ...room.solids.filter(s=>wmSolidPhase(s,r)),
    ...room.hazards.filter(s=>wmSolidPhase(s,r)),
    ...(room.gates??[])
  ];
  const wmInside=(rect:Rect,x:number,y:number)=>x>=rect.x&&y>=rect.y&&
    x<rect.x+rect.w&&y<rect.y+rect.h;
  const wmFeatureSet=(room:Room):string[]=>{
    const result=new Set<string>();
    if(room.solids.some(s=>s.mask!==undefined))result.add('reality-masked-walls');
    if(room.solids.some(s=>s.w<60&&s.h>120))result.add('vertical-blockers');
    if(room.solids.some(s=>s.w>=120&&s.h<40&&s.y>60&&s.y<H-40))result.add('suspended-platforms');
    if(room.solids.filter(s=>s.y>=H-45).length>1)result.add('floor-gaps');
    if(room.hazards.length)result.add('static-hazards');
    if(room.machines.some(m=>m.kind==='laser'))result.add('moving-lasers');
    if(room.machines.some(m=>m.kind==='platform'))result.add('moving-platforms');
    if(room.machines.some(m=>m.axis==='x'))result.add('horizontal-machinery');
    if(room.machines.some(m=>m.axis==='y'))result.add('vertical-machinery');
    if((room.gates??[]).length)result.add('dependent-gates');
    if((room.relays??[]).length)result.add('persistent-relays');
    if((room.plates??[]).length)result.add('phase-echo-plates');
    if(room.shards.some(s=>s.reality===1))result.add('inverse-fragments');
    if(room.shards.some(s=>s.reality===2))result.add('chrono-fragments');
    if((room.relays??[]).some(r=>r.reality===1))result.add('inverse-relays');
    if((room.relays??[]).some(r=>r.reality===2))result.add('chrono-relays');
    if((room.plates??[]).some(p=>p.reality===1))result.add('inverse-echo-plates');
    if((room.plates??[]).some(p=>p.reality===2))result.add('chrono-echo-plates');
    if(room.shards.length>3)result.add('many-fragments');
    if((room.gates??[]).length>1)result.add('multiple-seals');
    return [...result].sort();
  };
  const wmHash=(values:ReadonlyArray<number>)=>{
    let h=2166136261;
    for(const value of values){h^=value;h=Math.imul(h,16777619)>>>0;}
    return h.toString(16).padStart(8,'0');
  };
  const wmJaccard=(a:ReadonlyArray<number|string>,b:ReadonlyArray<number|string>)=>{
    const first=new Set(a),second=new Set(b);
    if(!first.size&&!second.size)return 1;
    let shared=0;for(const key of first)if(second.has(key))shared++;
    return shared/(first.size+second.size-shared);
  };
  const wmDistribution=(a:number[],b:number[]):number=>{
    const totalA=a.reduce((t,x)=>t+x,0),totalB=b.reduce((t,x)=>t+x,0);
    if(!totalA&&!totalB)return 1;
    if(!totalA||!totalB)return 0;
    let distance=0;
    for(let i=0;i<3;i++)distance+=Math.abs(a[i]/totalA-b[i]/totalB);
    return Math.max(0,1-distance/2);
  };
  export function profileWorkshopMotif(room:Room,resolution=24):WorkshopMotifProfile {
    if(!Number.isSafeInteger(resolution)||resolution<12||resolution>96)
      throw new Error('Invalid motif raster size.');
    const project=newWorkshopProject();project.rooms[0].room=JSON.parse(JSON.stringify(room)) as Room;
    if(!validateWorkshop(project).ok)throw new Error('Invalid room: motif analysis requires valid geometry.');
    const nx=Math.ceil(W/resolution),ny=Math.ceil(H/resolution);
    const grid:number[]=[],phaseOccupancy:[number,number,number]=[0,0,0];
    for(let r=0;r<3;r++){
      const obstacles=wmObstacle(room,r as Reality);
      for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
        const px=Math.min(W-1,(x+.5)*resolution),py=Math.min(H-1,(y+.5)*resolution);
        const blocked=obstacles.some(s=>wmInside(s,px,py))?1:0;
        grid.push(blocked);phaseOccupancy[r]+=blocked;
      }
    }
    const phaseObjectives:[number,number,number]=[0,0,0];
    for(const o of [...room.shards,...(room.relays??[]),...(room.plates??[])])phaseObjectives[o.reality]++;
    const features=wmFeatureSet(room);
    const objects=room.solids.length+room.shards.length+room.machines.length+room.hazards.length+
      (room.relays?.length??0)+(room.gates?.length??0)+(room.plates?.length??0);
    const objectives=room.shards.length+(room.relays?.length??0)+(room.plates?.length??0);
    const obstacles=room.solids.length+room.hazards.length+(room.gates?.length??0);
    const complexity=wmRound(Math.min(100,features.length*2.3+objectives*2+
      room.machines.length*4+obstacles*1.2+(room.gates?.length??0)*2.5));
    const notes=['Grid occupancy samples structural silhouette only, not collisions or solvability.',
      'Complexity is a coarse authoring heuristic and is not a measured difficulty rating.'];
    const signature=`${resolution}/${wmHash(grid)}/${wmHash(phaseObjectives)}/${wmHash(features.map(x=>x.length))}`;
    return {room:room.name,signature,features,objects,obstacles,objectives,
      machines:room.machines.length,phaseOccupancy,phaseObjectives,grid,complexity,notes};
  }
  export function compareWorkshopMotifs(first:WorkshopMotifProfile,second:WorkshopMotifProfile,
    options:WorkshopMotifOptions=wmOptions,firstIndex=0,secondIndex=1):WorkshopMotifPair {
    wmValidateOptions(options);
    if(!first||!second||first.grid.length!==second.grid.length||!first.grid.length)
      throw new Error('Cannot compare mismatched or incomplete motif rasters.');
    const sharedFeatures=first.features.filter(x=>second.features.includes(x));
    const uniqueFirst=first.features.filter(x=>!second.features.includes(x));
    const uniqueSecond=second.features.filter(x=>!first.features.includes(x));
    let sharedCells=0,unionCells=0;
    for(let i=0;i<first.grid.length;i++){
      if(first.grid[i]&&second.grid[i])sharedCells++;
      if(first.grid[i]||second.grid[i])unionCells++;
    }
    const geometrySimilarity=unionCells?sharedCells/unionCells:1;
    const objectiveSimilarity=wmDistribution(first.phaseObjectives,second.phaseObjectives);
    const featureSimilarity=wmJaccard(first.features,second.features);
    const weighted=(geometrySimilarity+options.objectiveWeight*objectiveSimilarity+
      options.hazardWeight*featureSimilarity)/(1+options.objectiveWeight+options.hazardWeight);
    const similarity=wmRound(Math.max(0,Math.min(1,weighted)));
    return {first:firstIndex,second:secondIndex,similarity,sharedFeatures,
      uniqueFirst,uniqueSecond,geometrySimilarity:wmRound(geometrySimilarity),
      objectiveSimilarity:wmRound(objectiveSimilarity),
      duplicateCandidate:similarity>=options.duplicateThreshold};
  }
  export function surveyWorkshopMotifs(project:WorkshopProject,
    options:WorkshopMotifOptions=wmOptions):WorkshopMotifSurvey {
    wmValidateOptions(options);
    const validation=validateWorkshop(project);
    if(!validation.ok)throw new Error('Cannot survey invalid puzzle draft.');
    const profiles=project.rooms.map(entry=>profileWorkshopMotif(entry.room,options.resolution));
    const pairs:WorkshopMotifPair[]=[];
    const progressionWarnings:string[]=[];
    for(let i=0;i<profiles.length;i++){
      if(i){const jump=Math.abs(profiles[i].complexity-profiles[i-1].complexity);
        if(jump>18)progressionWarnings.push(`Rooms ${i} and ${i+1} have a large heuristic complexity change (${wmRound(jump)}); playtest the pacing.`);
      }
      for(let j=0;j<i;j++){
        const pair=compareWorkshopMotifs(profiles[j],profiles[i],options,j,i);
        pairs.push(pair);
        if(pair.duplicateCandidate)progressionWarnings.push(`Rooms ${j+1} and ${i+1} look structurally similar (${pair.similarity}); compare puzzle intent manually.`);
      }
    }
    return {format:WORKSHOP_MOTIF_FORMAT,schema:1,project:project.name,
      count:profiles.length,profiles,pairs,
      nearDuplicates:pairs.filter(p=>p.duplicateCandidate).length,
      progressionWarnings,
      notes:['Structural similarity does not imply copied content or matching gameplay.',
        'Heuristic complexity is not playtested difficulty.',
        'High or low novelty is not automatically good or bad.']};
  }
  export function workshopMotifSurveyText(survey:WorkshopMotifSurvey):string {
    const lines=[`${survey.project}: ${survey.count} rooms surveyed`,
      `${survey.nearDuplicates} structural near-duplicate candidates`];
    for(let i=0;i<survey.profiles.length;i++){
      const r=survey.profiles[i];lines.push(`${i+1}. ${r.room} · complexity heuristic ${r.complexity} · ${r.features.length} structural features`);
      lines.push(`    ${r.features.join(', ')||'no recognized special features'}`);
    }
    lines.push(...survey.progressionWarnings,...survey.notes);
    return lines.join('\n');
  }
}
