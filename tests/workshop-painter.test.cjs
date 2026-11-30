'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'sv-paint-'));
try{
  const output=path.join(tmp,'paint.js');execFileSync(process.execPath,[require.resolve('typescript/lib/tsc.js'),
    'verification/contract.ts','src/replay.ts','src/validation.ts','src/workshop-model.ts','src/workshop-painter.ts',
    '--strict','--target','ES2020','--module','none','--lib','ES2020,DOM','--outFile',output],{cwd:root});
  const sandbox={};vm.createContext(sandbox);vm.runInContext(fs.readFileSync(output,'utf8'),sandbox);
  const S=sandbox.SV;const painter=(grid=15)=>new S.WorkshopTilePainter(grid);
  const p=(col,row)=>({col,row});const room=()=>JSON.parse(JSON.stringify(S.newWorkshopProject().rooms[0].room));
  const stroke=(paint,brush='pencil',layer='solids',start=p(3,3),end=p(3,3),mask=7,symmetry='none')=>
    paint.stroke({brush,layer,start,end,mask,symmetry});
  test('tile dimensions match exact playfield',()=>{
    const paint=painter();assert.equal(paint.width*paint.grid,960);assert.equal(paint.height*paint.grid,540);
  });
  test('all supported grids exactly cover the canvas',()=>{
    for(const grid of [10,12,15,20,30]){
      const paint=painter(grid);assert.equal(paint.width*grid,960);assert.equal(paint.height*grid,540);
    }
  });
  test('nondividing or invalid grid sizes fail closed',()=>{
    for(const grid of [0,1,8,16,40,NaN,Infinity,100])assert.throws(()=>painter(grid),/grid/);
  });
  test('new paint layers start empty',()=>{
    const paint=painter();assert.equal(paint.paintedCells,0);assert.equal(paint.rectangles('solids').length,0);
  });
  test('pencil adds a single cell with selected mask',()=>{
    const paint=painter();const r=stroke(paint);assert.equal(r.changed,1);assert.equal(paint.at('solids',3,3),7);
  });
  test('identical stroke does not increment revision',()=>{
    const paint=painter();stroke(paint);const before=paint.revision;
    assert.equal(stroke(paint).changed,0);assert.equal(paint.revision,before);
  });
  test('eraser clears a painted cell',()=>{
    const paint=painter();stroke(paint);stroke(paint,'eraser');assert.equal(paint.at('solids',3,3),0);
  });
  test('independent layers have independent bitmasks',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(3,3),p(3,3),1);
    stroke(paint,'pencil','hazards',p(3,3),p(3,3),4);
    assert.equal(paint.at('solids',3,3),1);assert.equal(paint.at('hazards',3,3),4);
  });
  test('rectangle stroke creates a filled box',()=>{
    const paint=painter(),r=stroke(paint,'rectangle','solids',p(2,2),p(4,5));
    assert.equal(r.changed,12);assert.equal(paint.at('solids',4,5),7);
  });
  test('rectangle brush accepts reverse drag direction',()=>{
    const paint=painter(),r=stroke(paint,'rectangle','solids',p(4,5),p(2,2));assert.equal(r.changed,12);
  });
  test('rectangle outline does not fill the center',()=>{
    const paint=painter();stroke(paint,'outline','solids',p(2,2),p(5,5));
    assert.equal(paint.at('solids',3,3),0);assert.equal(paint.at('solids',2,3),7);
  });
  test('Bresenham stroke joins non-axis-aligned cells without gaps',()=>{
    const paint=painter();stroke(paint,'line','solids',p(1,1),p(10,5));
    assert.ok(paint.paintedCells>=10);assert.equal(paint.at('solids',10,5),7);
  });
  test('ellipse paints outer curve without rectangular interior',()=>{
    const paint=painter();stroke(paint,'ellipse','solids',p(2,2),p(12,12));
    assert.equal(paint.at('solids',7,7),0);assert.ok(paint.paintedCells>=12);
  });
  test('horizontal symmetry mirrors stroke positions',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(2,2),p(2,2),7,'horizontal');
    assert.equal(paint.at('solids',paint.width-3,2),7);
  });
  test('vertical symmetry mirrors stroke positions',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(2,2),p(2,2),7,'vertical');
    assert.equal(paint.at('solids',2,paint.height-3),7);
  });
  test('both-axis symmetry paints four positions',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(2,2),p(2,2),7,'both');
    assert.equal(paint.paintedCells,4);
  });
  test('invalid symmetry rejects before changing state',()=>{
    const paint=painter();assert.throws(()=>stroke(paint,'pencil','solids',p(2,2),p(2,2),7,'diag'),/symmetry/);
    assert.equal(paint.paintedCells,0);
  });
  test('invalid layer rejects before changing state',()=>{
    const paint=painter();assert.throws(()=>stroke(paint,'pencil','items'),/layer/);
  });
  test('invalid brush rejects before changing state',()=>{
    const paint=painter();assert.throws(()=>stroke(paint,'spray'),/brush/);
  });
  test('invalid masks reject before changing state',()=>{
    for(const mask of [-1,8,NaN,1.2,Infinity]){
      const paint=painter();assert.throws(()=>stroke(paint,'pencil','solids',p(3,3),p(3,3),mask),/mask/);
      assert.equal(paint.paintedCells,0);
    }
  });
  test('out-of-range paint coordinates are rejected',()=>{
    const paint=painter();for(const point of [p(-1,1),p(0,-1),p(paint.width,0),p(0,paint.height),p(NaN,1)])
      assert.throws(()=>stroke(paint,'pencil','solids',point,point),/coordinate/);
  });
  test('iterative flood fill changes only connected matching cells',()=>{
    const paint=painter();stroke(paint,'line','solids',p(3,1),p(3,9),7);
    paint.flood('solids',p(0,0),2);
    assert.equal(paint.at('solids',3,5),7);assert.equal(paint.at('solids',0,5),2);
  });
  test('flood fill of identical mask is a no-op',()=>{
    const paint=painter();assert.equal(paint.flood('solids',p(0,0),0).changed,0);
  });
  test('flood filling entire layer is bounded by grid area',()=>{
    const paint=painter();const r=paint.flood('solids',p(0,0),1);
    assert.equal(r.changed,paint.width*paint.height);
  });
  test('undo reverts a prior pencil action',()=>{
    const paint=painter();stroke(paint);assert.equal(paint.undo(),true);assert.equal(paint.paintedCells,0);
  });
  test('redo reapplies an undone pencil action',()=>{
    const paint=painter();stroke(paint);paint.undo();assert.equal(paint.redo(),true);assert.equal(paint.at('solids',3,3),7);
  });
  test('new stroke invalidates redo',()=>{
    const paint=painter();stroke(paint);paint.undo();stroke(paint,'pencil','hazards');assert.equal(paint.redo(),false);
  });
  test('undo and redo on empty history return false',()=>{
    const paint=painter();assert.equal(paint.undo(),false);assert.equal(paint.redo(),false);
  });
  test('history capacity stays bounded at 30 revisions',()=>{
    const paint=painter();for(let i=0;i<80;i++)stroke(paint,'pencil','solids',p(i%paint.width,Math.floor(i/paint.width)),p(i%paint.width,Math.floor(i/paint.width)));
    let count=0;while(paint.undo())count++;assert.equal(count,30);
  });
  test('translating a tile moves its mask',()=>{
    const paint=painter();stroke(paint);paint.shift('solids',2,-1);
    assert.equal(paint.at('solids',5,2),7);assert.equal(paint.at('solids',3,3),0);
  });
  test('wrapping translation moves tiles across grid edges',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(0,0),p(0,0));paint.shift('solids',-1,-1,true);
    assert.equal(paint.at('solids',paint.width-1,paint.height-1),7);
  });
  test('nonwrapping translation clips out-of-bounds tiles',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(0,0),p(0,0));paint.shift('solids',-1,0);
    assert.equal(paint.paintedCells,0);
  });
  test('invalid translations are rejected',()=>{
    const paint=painter();for(const dx of [NaN,Infinity,-1000,1.2])
      assert.throws(()=>paint.shift('solids',dx,0),/translation/);
  });
  test('horizontal mirror changes x but not y',()=>{
    const paint=painter();stroke(paint);paint.mirror('solids','x');
    assert.equal(paint.at('solids',paint.width-4,3),7);
  });
  test('vertical mirror changes y but not x',()=>{
    const paint=painter();stroke(paint);paint.mirror('solids','y');
    assert.equal(paint.at('solids',3,paint.height-4),7);
  });
  test('invalid mirror axis is rejected',()=>assert.throws(()=>painter().mirror('solids','diagonal'),/axis/));
  test('clearing one layer leaves other layer intact',()=>{
    const paint=painter();stroke(paint);stroke(paint,'pencil','hazards');
    paint.clear('solids');assert.equal(paint.at('solids',3,3),0);assert.equal(paint.at('hazards',3,3),7);
  });
  test('clear all removes paint from both layers',()=>{
    const paint=painter();stroke(paint);stroke(paint,'pencil','hazards');paint.clear();
    assert.equal(paint.paintedCells,0);
  });
  test('uniform adjacent cells merge into one rectangle',()=>{
    const paint=painter();stroke(paint,'rectangle','solids',p(2,2),p(5,5));
    const regions=paint.rectangles('solids');assert.equal(regions.length,1);
    assert.deepEqual(JSON.parse(JSON.stringify(regions[0])),{x:30,y:30,w:60,h:60,mask:7});
  });
  test('different reality masks remain separate rectangles',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(2,2),p(2,2),1);
    stroke(paint,'pencil','solids',p(3,2),p(3,2),2);assert.equal(paint.rectangles('solids').length,2);
  });
  test('vertical merging requires identical horizontal run',()=>{
    const paint=painter();stroke(paint,'line','solids',p(2,2),p(4,2));
    stroke(paint,'line','solids',p(2,3),p(3,3));assert.equal(paint.rectangles('solids').length,2);
  });
  test('converted rectangle geometry stays inside world bounds',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(paint.width-1,paint.height-1),p(paint.width-1,paint.height-1));
    const rect=paint.rectangles('solids')[0];assert.ok(rect.x+rect.w<=960&&rect.y+rect.h<=540);
  });
  test('preview combines paint and room without mutating source',()=>{
    const paint=painter();stroke(paint);const r=room(),before=JSON.stringify(r);
    const preview=paint.preview(r);assert.equal(preview.added.solids,1);
    assert.equal(JSON.stringify(r),before);
  });
  test('preview preserves existing room object count',()=>{
    const paint=painter();stroke(paint);const r=room();const preview=paint.preview(r);
    assert.equal(preview.afterObjects,preview.beforeObjects+1);
  });
  test('preview rejects invalid base room',()=>{
    const paint=painter();const r=room();r.spawn.x=2000;
    assert.throws(()=>paint.preview(r),/invalid room/);
  });
  test('preview rejects excessive unmergeable rectangles',()=>{
    const paint=painter();for(let y=0;y<paint.height;y+=2)for(let x=0;x<paint.width;x+=2)
      stroke(paint,'pencil','hazards',p(x,y),p(x,y));
    assert.throws(()=>paint.preview(room()),/exceeds room geometry/);
  });
  test('encoded paint round trips losslessly',()=>{
    const paint=painter();stroke(paint,'rectangle','solids',p(2,2),p(8,6),3);
    stroke(paint,'pencil','hazards',p(10,10),p(10,10),4);
    const decoded=S.WorkshopTilePainter.decode(paint.encode());
    assert.equal(decoded.grid,15);assert.deepEqual(JSON.parse(JSON.stringify(decoded.snapshot())).solidRows,
      JSON.parse(JSON.stringify(paint.snapshot())).solidRows);
    assert.equal(decoded.at('hazards',10,10),4);
  });
  test('tampering with encoded runs fails integrity check',()=>{
    const payload=JSON.parse(painter().encode());payload.data=payload.data.replace('0,','1,');
    assert.throws(()=>S.WorkshopTilePainter.decode(JSON.stringify(payload)),/checksum/);
  });
  test('unknown paint format is rejected',()=>{
    const payload=JSON.parse(painter().encode());payload.format='unknown';
    assert.throws(()=>S.WorkshopTilePainter.decode(JSON.stringify(payload)),/Invalid paint/);
  });
  test('truncated paint run list is rejected',()=>{
    const payload=JSON.parse(painter().encode());payload.data='[[0,1]]';
    const checksum=payload.checksum;
    assert.throws(()=>S.WorkshopTilePainter.decode(JSON.stringify({...payload,checksum})),/checksum/);
  });
  test('oversize encoded files are rejected',()=>assert.throws(()=>S.WorkshopTilePainter.decode('x'.repeat(256*1024+1)),/too large/));
  test('untrusted JSON string is rejected',()=>assert.throws(()=>S.WorkshopTilePainter.decode('{bad data'),/malformed JSON/));
  test('text map distinguishes selected phase from inactive tiles',()=>{
    const paint=painter();stroke(paint,'pencil','solids',p(0,0),p(0,0),1);
    assert.ok(S.workshopPaintTextMap(paint,'solids',0,{maxWidth:2,maxHeight:2}).startsWith('■'));
    assert.ok(S.workshopPaintTextMap(paint,'solids',2,{maxWidth:2,maxHeight:2}).startsWith('□'));
  });
  test('text map rejects invalid reality and oversize preview dimensions',()=>{
    const paint=painter();assert.throws(()=>S.workshopPaintTextMap(paint,'solids',3),/reality/);
    assert.throws(()=>S.workshopPaintTextMap(paint,'solids',0,{maxWidth:101}),/map size/);
  });
  test('paint stats report real geometry compression',()=>{
    const paint=painter();stroke(paint,'rectangle','solids',p(2,2),p(6,8));
    const stats=S.workshopPaintStats(paint);assert.equal(stats.objectsAfterMerge,1);assert.equal(stats.cells,35);
  });
  test('no paint operation changes canonical campaign levels',()=>{
    const official=JSON.stringify(S.rooms);const paint=painter();stroke(paint,'line','solids',p(1,1),p(20,10));
    paint.preview(room());paint.encode();paint.rectangles('solids');assert.equal(JSON.stringify(S.rooms),official);
  });
  test('seeded random strokes preserve valid masks and bounded geometry',()=>{
    let seed=42;const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
    const paint=painter(20);for(let i=0;i<200;i++){
      const x=Math.floor(next()*paint.width),y=Math.floor(next()*paint.height);
      const mask=1+Math.floor(next()*7);
      stroke(paint,'pencil',i%2?'solids':'hazards',p(x,y),p(x,y),mask);
    }
    for(const layer of ['solids','hazards'])for(const r of paint.rectangles(layer)){
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=960&&r.y+r.h<=540&&r.mask>=1&&r.mask<=7);
    }
  });
}finally{fs.rmSync(tmp,{force:true,recursive:true});}
