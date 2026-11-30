namespace SV {
  export type WorkshopPaintLayer='solids'|'hazards';
  export type WorkshopPaintBrush='pencil'|'eraser'|'line'|'rectangle'|'outline'|'ellipse'|'fill';
  export type WorkshopPaintPoint={col:number;row:number};
  export type WorkshopPaintSnapshot={width:number;height:number;grid:number;
    solidRows:number[][];hazardRows:number[][];revision:number};
  export type WorkshopPaintStroke={brush:WorkshopPaintBrush;layer:WorkshopPaintLayer;
    start:WorkshopPaintPoint;end:WorkshopPaintPoint;mask:number;
    symmetry?:'none'|'horizontal'|'vertical'|'both'};
  export type WorkshopPaintResult={changed:number;updated:number;cells:number;summary:string};
  export type WorkshopPaintExport={format:'shiftverse-paint';schema:1;grid:number;data:string;
    checksum:string};
  export type WorkshopPaintCommit={room:Room;added:{solids:number;hazards:number};
    beforeObjects:number;afterObjects:number;warnings:string[]};
  const wpDivisors=[10,12,15,20,30] as const;
  const wpBounds=(col:number,row:number,w:number,h:number)=>
    Number.isSafeInteger(col)&&Number.isSafeInteger(row)&&col>=0&&row>=0&&col<w&&row<h;
  const wpValidMask=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=7;
  const wpDeep=<T>(o:T):T=>JSON.parse(JSON.stringify(o)) as T;
  const wpHash=(text:string):string=>{
    let a=0x811c9dc5;
    for(let i=0;i<text.length;i++)a=Math.imul(a^text.charCodeAt(i),0x01000193)>>>0;
    return a.toString(16).padStart(8,'0');
  };
  const wpLine=(a:WorkshopPaintPoint,b:WorkshopPaintPoint):WorkshopPaintPoint[]=>{
    const points:WorkshopPaintPoint[]=[];
    let x=a.col,y=a.row,dx=Math.abs(b.col-a.col),dy=Math.abs(b.row-a.row),
      sx=x<b.col?1:-1,sy=y<b.row?1:-1,err=dx-dy;
    while(true){points.push({col:x,row:y});if(x===b.col&&y===b.row)break;
      const e=2*err;if(e>-dy){err-=dy;x+=sx;}if(e<dx){err+=dx;y+=sy;}
    }
    return points;
  };
  const wpEllipse=(a:WorkshopPaintPoint,b:WorkshopPaintPoint):WorkshopPaintPoint[]=>{
    const left=Math.min(a.col,b.col),right=Math.max(a.col,b.col);
    const top=Math.min(a.row,b.row),bottom=Math.max(a.row,b.row);
    const cx=(left+right)/2,cy=(top+bottom)/2;
    const rx=Math.max(.5,(right-left)/2),ry=Math.max(.5,(bottom-top)/2);
    const seen=new Set<string>(),points:WorkshopPaintPoint[]=[];
    const resolution=Math.max(24,Math.ceil(8*Math.PI*Math.max(rx,ry)));
    for(let i=0;i<resolution;i++){
      const theta=2*Math.PI*i/resolution,x=Math.round(cx+rx*Math.cos(theta)),
        y=Math.round(cy+ry*Math.sin(theta)),key=x+','+y;
      if(!seen.has(key)){seen.add(key);points.push({col:x,row:y});}
    }
    return points;
  };
  const wpRectangle=(a:WorkshopPaintPoint,b:WorkshopPaintPoint,outline:boolean)=>{
    const points:WorkshopPaintPoint[]=[];
    const left=Math.min(a.col,b.col),right=Math.max(a.col,b.col),
      top=Math.min(a.row,b.row),bottom=Math.max(a.row,b.row);
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      if(!outline||x===left||x===right||y===top||y===bottom)points.push({col:x,row:y});
    }
    return points;
  };
  /** A scratch paint layer remains separate until a room update is explicitly accepted. */
  export class WorkshopTilePainter {
    readonly grid:number;
    readonly width:number;
    readonly height:number;
    private solids:Uint8Array;
    private hazards:Uint8Array;
    private revisionCount=0;
    private history:WorkshopPaintSnapshot[]=[];
    private future:WorkshopPaintSnapshot[]=[];
    constructor(grid=15){
      if(!wpDivisors.includes(grid as typeof wpDivisors[number]))throw new Error('Painter grid must divide the 960×540 canvas.');
      this.grid=grid;this.width=W/grid;this.height=H/grid;
      this.solids=new Uint8Array(this.width*this.height);
      this.hazards=new Uint8Array(this.width*this.height);
    }
    get revision(){return this.revisionCount;}
    get paintedCells(){return this.solids.filter(Boolean).length+this.hazards.filter(Boolean).length;}
    private layer(name:WorkshopPaintLayer){
      if(name==='solids')return this.solids;if(name==='hazards')return this.hazards;
      throw new Error('Painter layer must be solids or hazards.');
    }
    private index(p:WorkshopPaintPoint){
      if(!wpBounds(p.col,p.row,this.width,this.height))throw new Error('Paint coordinate is outside the grid.');
      return p.row*this.width+p.col;
    }
    at(layer:WorkshopPaintLayer,col:number,row:number):number{
      return this.layer(layer)[this.index({col,row})];
    }
    private rows(layer:WorkshopPaintLayer):number[][]{
      const a=this.layer(layer),rows:number[][]=[];
      for(let y=0;y<this.height;y++)rows.push(Array.from(a.slice(y*this.width,(y+1)*this.width)));
      return rows;
    }
    snapshot():WorkshopPaintSnapshot{
      return {width:this.width,height:this.height,grid:this.grid,
        solidRows:this.rows('solids'),hazardRows:this.rows('hazards'),revision:this.revisionCount};
    }
    private restore(s:WorkshopPaintSnapshot){
      if(s.grid!==this.grid||s.width!==this.width||s.height!==this.height)
        throw new Error('Cannot restore a paint snapshot at a different resolution.');
      for(const [layer,rows] of [['solids',s.solidRows],['hazards',s.hazardRows]] as const){
        const flat=rows.flat();if(flat.length!==this.width*this.height||flat.some(n=>!wpValidMask(n)))
          throw new Error('Paint snapshot has an invalid tile value.');
        this.layer(layer).set(flat);
      }
      this.revisionCount=s.revision;
    }
    private backup(){
      this.history.push(this.snapshot());if(this.history.length>30)this.history.shift();this.future=[];
    }
    undo():boolean{
      const old=this.history.pop();if(!old)return false;
      this.future.push(this.snapshot());this.restore(old);return true;
    }
    redo():boolean{
      const next=this.future.pop();if(!next)return false;
      this.history.push(this.snapshot());this.restore(next);return true;
    }
    clear(layer?:WorkshopPaintLayer):WorkshopPaintResult{
      const targets=layer?[this.layer(layer)]:[this.solids,this.hazards];
      const changed=targets.reduce((n,arr)=>n+arr.filter(Boolean).length,0);
      if(changed){this.backup();for(const arr of targets)arr.fill(0);this.revisionCount++;}
      return {changed,updated:changed,cells:this.paintedCells,summary:`Cleared ${changed} paint cells.`};
    }
    /** Strokes are atomic, bounded, and support mirroring for symmetric puzzles. */
    stroke(cmd:WorkshopPaintStroke):WorkshopPaintResult{
      const {start,end,brush,layer,mask}=cmd,arr=this.layer(layer);
      this.index(start);this.index(end);
      if(!wpValidMask(mask))throw new Error('Paint mask must contain 0–7 reality bits.');
      const tools:WorkshopPaintBrush[]=['pencil','eraser','line','rectangle','outline','ellipse','fill'];
      if(!tools.includes(brush))throw new Error('Unknown painter brush.');
      const symmetry=cmd.symmetry??'none';
      if(!['none','horizontal','vertical','both'].includes(symmetry))throw new Error('Unsupported paint symmetry.');
      if(brush==='fill')return this.flood(layer,start,mask);
      const pixels=brush==='pencil'||brush==='eraser'?[end]:
        brush==='line'?wpLine(start,end):brush==='ellipse'?wpEllipse(start,end):
        wpRectangle(start,end,brush==='outline');
      const expanded=new Set<number>();
      for(const point of pixels){
        const x=point.col,y=point.row;
        const coords=[{col:x,row:y}];
        if(symmetry==='horizontal'||symmetry==='both')coords.push({col:this.width-1-x,row:y});
        if(symmetry==='vertical'||symmetry==='both')coords.push({col:x,row:this.height-1-y});
        if(symmetry==='both')coords.push({col:this.width-1-x,row:this.height-1-y});
        for(const cell of coords)expanded.add(this.index(cell));
      }
      const value=brush==='eraser'?0:mask;
      let count=0;
      for(const index of expanded)if(arr[index]!==value)count++;
      if(count){this.backup();for(const index of expanded)arr[index]=value;this.revisionCount++;}
      return {changed:count,updated:expanded.size,cells:this.paintedCells,
        summary:`${brush}: ${count} cells changed in ${layer}.`};
    }
    /** Iterative bounded flood fill avoids recursion and touches only one current value. */
    flood(layer:WorkshopPaintLayer,from:WorkshopPaintPoint,mask:number):WorkshopPaintResult{
      if(!wpValidMask(mask))throw new Error('Flood mask is invalid.');
      const arr=this.layer(layer),initial=this.index(from),target=arr[initial];
      if(target===mask)return {changed:0,updated:0,cells:this.paintedCells,summary:'No fill needed.'};
      const seen=new Uint8Array(arr.length),queue=[initial],list:number[]=[];
      seen[initial]=1;
      for(let head=0;head<queue.length;head++){
        const index=queue[head];if(arr[index]!==target)continue;list.push(index);
        const x=index%this.width,y=Math.floor(index/this.width);
        const neighbors=[x>0?index-1:-1,x<this.width-1?index+1:-1,y>0?index-this.width:-1,
          y<this.height-1?index+this.width:-1];
        for(const next of neighbors){if(next>=0&&!seen[next]&&arr[next]===target){seen[next]=1;queue.push(next);}}
      }
      if(list.length){this.backup();for(const index of list)arr[index]=mask;this.revisionCount++;}
      return {changed:list.length,updated:list.length,cells:this.paintedCells,summary:`Filled ${list.length} adjacent cells.`};
    }
    shift(layer:WorkshopPaintLayer,dc:number,dr:number,wrap=false):WorkshopPaintResult{
      if(!Number.isSafeInteger(dc)||!Number.isSafeInteger(dr)||Math.abs(dc)>this.width||Math.abs(dr)>this.height)
        throw new Error('Paint translation must be within one grid width/height.');
      const arr=this.layer(layer),next=new Uint8Array(arr.length);
      for(let y=0;y<this.height;y++)for(let x=0;x<this.width;x++){
        let nx=x+dc,ny=y+dr;
        if(wrap){nx=(nx%this.width+this.width)%this.width;ny=(ny%this.height+this.height)%this.height;}
        if(wpBounds(nx,ny,this.width,this.height))next[ny*this.width+nx]=arr[y*this.width+x];
      }
      let changed=0;for(let i=0;i<next.length;i++)if(next[i]!==arr[i])changed++;
      if(changed){this.backup();arr.set(next);this.revisionCount++;}
      return {changed,updated:next.length,cells:this.paintedCells,summary:`Translated ${layer} by ${dc},${dr}.`};
    }
    mirror(layer:WorkshopPaintLayer,axis:'x'|'y'):WorkshopPaintResult{
      if(axis!=='x'&&axis!=='y')throw new Error('Mirror axis must be x or y.');
      const arr=this.layer(layer),next=new Uint8Array(arr.length);
      for(let y=0;y<this.height;y++)for(let x=0;x<this.width;x++){
        const nx=axis==='x'?this.width-1-x:x,ny=axis==='y'?this.height-1-y:y;
        next[ny*this.width+nx]=arr[y*this.width+x];
      }
      let changed=0;for(let i=0;i<next.length;i++)if(next[i]!==arr[i])changed++;
      if(changed){this.backup();arr.set(next);this.revisionCount++;}
      return {changed,updated:arr.length,cells:this.paintedCells,summary:`Mirrored ${layer} across ${axis}.`};
    }
    /** Greedy rectangle merging preserves each distinct reality mask. */
    rectangles(layer:WorkshopPaintLayer):Solid[]{
      const arr=this.layer(layer),regions:Solid[]=[];
      type Run={x:number;y:number;w:number;h:number;mask:number};
      let open=new Map<string,Run>();
      for(let y=0;y<this.height;y++){
        const runs:Run[]=[];
        for(let x=0;x<this.width;){
          const mask=arr[y*this.width+x];if(!mask){x++;continue;}
          let end=x+1;while(end<this.width&&arr[y*this.width+end]===mask)end++;
          runs.push({x,y,w:end-x,h:1,mask});x=end;
        }
        const next=new Map<string,Run>();
        for(const run of runs){
          const key=`${run.x}:${run.w}:${run.mask}`;
          const previous=open.get(key);
          if(previous){previous.h++;next.set(key,previous);}
          else next.set(key,run);
        }
        for(const [key,rect] of open)if(!next.has(key))regions.push({x:rect.x*this.grid,y:rect.y*this.grid,
          w:rect.w*this.grid,h:rect.h*this.grid,mask:rect.mask});
        open=next;
      }
      for(const rect of open.values())regions.push({x:rect.x*this.grid,y:rect.y*this.grid,
        w:rect.w*this.grid,h:rect.h*this.grid,mask:rect.mask});
      return regions;
    }
    /** Preview never edits caller-owned rooms or the canonical campaign. */
    preview(room:Room):WorkshopPaintCommit{
      const validation=validateWorkshop({format:WORKSHOP_FORMAT,schema:1,name:'Paint preview',
        description:'Local grid geometry',created:0,updated:0,
        rooms:[{id:'room-1',title:'Paint overlay',updated:0,room}]});
      if(!validation.ok)throw new Error('Painter cannot commit to invalid room geometry.');
      const newSolids=this.rectangles('solids'),newHazards=this.rectangles('hazards');
      const candidate=wpDeep(room);
      candidate.solids.push(...newSolids);candidate.hazards.push(...newHazards);
      const after=validateWorkshop({format:WORKSHOP_FORMAT,schema:1,name:'Paint preview',
        description:'Local grid geometry',created:0,updated:0,
        rooms:[{id:'room-1',title:'Paint overlay',updated:0,room:candidate}]});
      if(!after.ok)throw new Error('Paint output exceeds room geometry limits or violates validation.');
      const warning=['New brush objects are appended without modifying existing geometry.',
        'Overlapping walls or hazards may still make puzzles inaccessible.'];
      if(newSolids.length+newHazards.length>70)warning.push('Many small rectangles: consider simplifying the grid to improve performance.');
      if(room.solids.some(s=>newSolids.some(n=>wpIntersection(s,n)>0)))
        warning.push('Some new paint overlaps existing walls; review collision paths.');
      return {room:candidate,added:{solids:newSolids.length,hazards:newHazards.length},
        beforeObjects:validation.objectCount,afterObjects:after.objectCount,warnings:warning};
    }
    private values():number[]{return [...this.solids,...this.hazards];}
    encode():string{
      const data:number[][]=[];
      let prior=-1,count=0;
      for(const mask of this.values()){
        if(mask!==prior&&count){data.push([prior,count]);count=0;}
        prior=mask;count++;
      }
      if(count)data.push([prior,count]);
      const serialized=JSON.stringify(data);
      const wrap:WorkshopPaintExport={format:'shiftverse-paint',schema:1,grid:this.grid,
        data:serialized,checksum:wpHash(`${this.grid}:${serialized}`)};
      return JSON.stringify(wrap);
    }
    static decode(raw:string):WorkshopTilePainter{
      if(typeof raw!=='string'||raw.length>WORKSHOP_MAX_BYTES||raw.length<8)
        throw new Error('Paint file is empty or too large.');
      let payload:unknown;try{payload=JSON.parse(raw);}catch{throw new Error('Paint file is malformed JSON.');}
      const data=payload as Partial<WorkshopPaintExport>;
      if(!data||data.format!=='shiftverse-paint'||data.schema!==1||
        !wpDivisors.includes(data.grid as typeof wpDivisors[number])||typeof data.data!=='string'||
        data.checksum!==wpHash(`${data.grid}:${data.data}`))throw new Error('Invalid paint file or checksum.');
      let values:unknown;try{values=JSON.parse(data.data);}catch{throw new Error('Invalid tile run encoding.');}
      if(!Array.isArray(values)||values.length>15000)throw new Error('Paint run list exceeds limits.');
      const painter=new WorkshopTilePainter(data.grid);
      const flat: number[]=[];
      for(const tuple of values){
        if(!Array.isArray(tuple)||tuple.length!==2||!wpValidMask(tuple[0])||
          !Number.isSafeInteger(tuple[1])||tuple[1]<1||tuple[1]>15000||
          flat.length+tuple[1]>2*painter.width*painter.height)throw new Error('Invalid run length or reality mask.');
        for(let i=0;i<tuple[1];i++)flat.push(tuple[0]);
      }
      if(flat.length!==2*painter.width*painter.height)throw new Error('Paint tile count does not match the grid size.');
      painter.solids.set(flat.slice(0,painter.width*painter.height));
      painter.hazards.set(flat.slice(painter.width*painter.height));
      return painter;
    }
  }
  function wpIntersection(a:Rect,b:Rect):number{
    const width=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x));
    const height=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
    return width*height;
  }
  export function workshopPaintStats(painter:WorkshopTilePainter){
    const roomCount=painter.rectangles('solids').length+painter.rectangles('hazards').length;
    const summary={grid:painter.grid,cells:painter.paintedCells,objectsAfterMerge:roomCount,
      solids:painter.rectangles('solids').length,hazards:painter.rectangles('hazards').length,
      revision:painter.revision};
    return {...summary,text:`${summary.cells} tiles can be merged into ${roomCount} collision rectangles. `+
      'Preview before applying; the painter does not touch official rooms.'};
  }
  export function workshopPaintTextMap(painter:WorkshopTilePainter,layer:WorkshopPaintLayer,
    phase:Reality=0,options:{maxWidth?:number;maxHeight?:number}={}):string{
    if(![0,1,2].includes(phase))throw new Error('Invalid reality for textual paint preview.');
    const width=options.maxWidth??50,height=options.maxHeight??40;
    if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>100||height>100)
      throw new Error('Invalid paint map size.');
    const cols=Math.min(width,painter.width),rows=Math.min(height,painter.height),lines:string[]=[];
    for(let row=0;row<rows;row++){
      let line='';for(let col=0;col<cols;col++){
        const mask=painter.at(layer,col,row);
        line+=mask===0?'·':(mask&(1<<phase))?'■':'□';
      }
      lines.push(line);
    }
    return lines.join('\n');
  }
}
