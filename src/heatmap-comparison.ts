namespace SV {
  export type HeatmapCellChange={
    reality:Reality;
    column:number;
    row:number;
    beforeFrames:number;
    afterFrames:number;
    beforeShare:number;
    afterShare:number;
    shareChange:number;
  };
  export type HeatmapChangeReport={
    format:'shiftverse-heatmap-comparison';
    schema:1;
    room:number;
    cellSize:number;
    beforeFrames:number;
    afterFrames:number;
    beforeOccupied:number;
    afterOccupied:number;
    sharedOccupied:number;
    jaccardOverlap:number;
    variation:number;
    phaseVariation:[number,number,number];
    biggestIncreases:HeatmapCellChange[];
    biggestDecreases:HeatmapCellChange[];
    noteworthyChanges:number;
    notes:string[];
  };
  const heatmapDiffRound=(number:number)=>Math.round(number*10000)/10000;
  const heatmapCellKey=(reality:number,column:number,row:number)=>
    `${reality}:${column}:${row}`;
  function checkedHeatmap(map:HeatmapSummary):Map<string,HeatmapCell> {
    if(!map||map.format!=='shiftverse-replay-heatmap'||map.schema!==1||
       !Number.isSafeInteger(map.room)||map.room<0||map.room>99||
       !Number.isSafeInteger(map.frames)||map.frames<1||
       !Number.isSafeInteger(map.cellSize)||map.cellSize<12||map.cellSize>96||
       !Number.isSafeInteger(map.gridColumns)||!Number.isSafeInteger(map.gridRows)||
       !Array.isArray(map.cells)||map.cells.length>13000||map.occupiedCells!==map.cells.length||
       !Array.isArray(map.phaseFrames)||map.phaseFrames.length!==3||
       map.phaseFrames.some(x=>!Number.isSafeInteger(x)||x<0)||
       map.phaseFrames.reduce((a,b)=>a+b,0)>map.frames){
      throw new Error('Heatmap comparison received invalid source data.');
    }
    const result=new Map<string,HeatmapCell>();
    let totals=[0,0,0];
    for(const cell of map.cells){
      if(!cell||![0,1,2].includes(cell.reality)||!Number.isSafeInteger(cell.column)||
         !Number.isSafeInteger(cell.row)||cell.column<0||cell.row<0||
         cell.column>=map.gridColumns||cell.row>=map.gridRows||
         !Number.isSafeInteger(cell.frames)||cell.frames<1||cell.frames>map.frames){
        throw new Error('Heatmap comparison contains invalid cell coordinates.');
      }
      const key=heatmapCellKey(cell.reality,cell.column,cell.row);
      if(result.has(key))throw new Error('Heatmap comparison contains duplicate cell coordinates.');
      totals[cell.reality]+=cell.frames;
      result.set(key,cell);
    }
    if(totals.some((value,i)=>value!==map.phaseFrames[i])){
      throw new Error('Heatmap comparison detected inconsistent phase occupancy totals.');
    }
    return result;
  }
  /**
   * Compare normalized grid visitation distributions. This measures *changed*
   * player behavior, not puzzle difficulty or an objectively better route.
   */
  export function compareHeatmaps(before:HeatmapSummary,after:HeatmapSummary,
    options:{minimumShareChange?:number;topN?:number}={}):HeatmapChangeReport {
    const a=checkedHeatmap(before),b=checkedHeatmap(after);
    if(before.room!==after.room||before.cellSize!==after.cellSize||
       before.gridColumns!==after.gridColumns||before.gridRows!==after.gridRows){
      throw new Error('Heatmaps must represent the same room and grid dimensions.');
    }
    const threshold=options.minimumShareChange??.003;
    const topN=options.topN??10;
    if(!Number.isFinite(threshold)||threshold<0||threshold>1||
       !Number.isSafeInteger(topN)||topN<1||topN>100){
      throw new Error('Invalid heatmap comparison sensitivity.');
    }
    const keys=new Set([...a.keys(),...b.keys()]);
    const deltas:HeatmapCellChange[]=[];
    const totalA=Math.max(1,before.phaseFrames.reduce((sum,n)=>sum+n,0));
    const totalB=Math.max(1,after.phaseFrames.reduce((sum,n)=>sum+n,0));
    const variation=[0,0,0];
    let overall=0,shared=0;
    for(const key of keys){
      const left=a.get(key),right=b.get(key),source=left??right!;
      const phase=source.reality;
      const beforeFrames=left?.frames??0,afterFrames=right?.frames??0;
      const beforeShare=beforeFrames/totalA,afterShare=afterFrames/totalB;
      const delta=afterShare-beforeShare;
      if(left&&right)shared++;
      overall+=Math.abs(delta);
      variation[phase]+=Math.abs(delta);
      if(Math.abs(delta)>=threshold){
        deltas.push({reality:phase,column:source.column,row:source.row,
          beforeFrames,afterFrames,
          beforeShare:heatmapDiffRound(beforeShare),
          afterShare:heatmapDiffRound(afterShare),shareChange:heatmapDiffRound(delta)});
      }
    }
    const notes:string[]=[];
    if(before.frames!==after.frames)notes.push('Run lengths differ; cells were normalized by total observed frames.');
    if(before.ignoredTransitionFrames||after.ignoredTransitionFrames){
      notes.push('End-of-room transition frames were excluded from occupancy comparisons.');
    }
    const jaccard=keys.size?shared/keys.size:1;
    const rises=deltas.filter(c=>c.shareChange>0)
      .sort((x,y)=>y.shareChange-x.shareChange||x.reality-y.reality||x.row-y.row||x.column-y.column);
    const falls=deltas.filter(c=>c.shareChange<0)
      .sort((x,y)=>x.shareChange-y.shareChange||x.reality-y.reality||x.row-y.row||x.column-y.column);
    return {
      format:'shiftverse-heatmap-comparison',schema:1,room:before.room,cellSize:before.cellSize,
      beforeFrames:before.frames,afterFrames:after.frames,
      beforeOccupied:a.size,afterOccupied:b.size,sharedOccupied:shared,
      jaccardOverlap:heatmapDiffRound(jaccard),variation:heatmapDiffRound(overall/2),
      phaseVariation:variation.map(value=>heatmapDiffRound(value/2)) as [number,number,number],
      biggestIncreases:rises.slice(0,topN),biggestDecreases:falls.slice(0,topN),
      noteworthyChanges:deltas.length,notes
    };
  }
  export function compareReplayHeatmaps(firstRaw:string,secondRaw:string,roomCount:number,
    createGame:(room:number)=>TimelineGame,cellSize=24):HeatmapChangeReport {
    const first=buildReplayHeatmap(firstRaw,roomCount,createGame,{cellSize});
    const second=buildReplayHeatmap(secondRaw,roomCount,createGame,{cellSize});
    return compareHeatmaps(first,second);
  }
  export function describeHeatmapDifference(report:HeatmapChangeReport):string {
    const top=(cells:HeatmapCellChange[],label:string)=>cells.slice(0,3).map(cell=>
      `${label} ${['Prime','Inverse','Chrono'][cell.reality]} ${cell.column},${cell.row}: ${cell.shareChange>0?'+':''}${(cell.shareChange*100).toFixed(2)} percentage points`);
    return [
      `Room ${report.room+1} replay heatmap comparison (${report.cellSize}px cells)`,
      `Shared visited cells: ${report.sharedOccupied}, overlap ${(report.jaccardOverlap*100).toFixed(1)}%`,
      `Total variation distance: ${(report.variation*100).toFixed(1)}%`,
      `Changed high-density regions: ${report.noteworthyChanges}`,
      ...top(report.biggestIncreases,'Increased time:'),
      ...top(report.biggestDecreases,'Reduced time:'),
      ...report.notes,
      'These measurements describe different playtest behavior, not an objectively optimal route.'
    ].join('\n');
  }
}
