namespace SV {
  /** Named local revisions with collision-safe branches and explicit restore. */
  export const WORKSHOP_HISTORY_FORMAT='shiftverse-workshop-history';
  export type WorkshopRevisionNode={id:string;parent:string|null;branch:string;
    title:string;message:string;created:number;fingerprint:string;project:WorkshopProject};
  export type WorkshopRevisionGraph={format:typeof WORKSHOP_HISTORY_FORMAT;schema:1;
    selected:string;heads:Record<string,string>;revisions:WorkshopRevisionNode[];
    created:number;updated:number};
  export type WorkshopRevisionInfo={id:string;title:string;message:string;
    branch:string;created:number;parent:string|null;rooms:number;objects:number};
  export type WorkshopRestorePreview={source:string;target:string;summary:string;
    changes:WorkshopDiff;restored:WorkshopProject;isAncestor:boolean};
  export type WorkshopMergePreview={base:string;ours:string;theirs:string;
    merged:WorkshopMergeResult;warnings:string[]};
  export type WorkshopRevisionOptions={maxSnapshots?:number;maxBytes?:number;
    now?:()=>number};
  const wrCopy=<T>(x:T):T=>JSON.parse(JSON.stringify(x)) as T;
  const wrText=(s:unknown,max:number)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&
    !/[\u0000-\u001f\u007f]/.test(s);
  const wrName=(s:string)=>/^[a-z][a-z0-9-]{0,31}$/.test(s)&&!['__proto__','constructor','prototype'].includes(s);
  const wrSize=(text:string)=>{let n=0;for(const c of text){const p=c.codePointAt(0)!;n+=p<128?1:p<2048?2:p<65536?3:4;}return n;};
  const wrCheck=(r:WorkshopRevisionNode)=>{
    if(!wrText(r.id,32)||!/^r-[0-9]+$/.test(r.id)||!wrName(r.branch)||
      !wrText(r.title,100)||!wrText(r.message,250)||!Number.isSafeInteger(r.created)||r.created<0||
      !validateWorkshop(r.project).ok||workshopFingerprint(r.project)!==r.fingerprint)
      throw new Error('Revision archive contains an invalid snapshot.');
  };
  export class WorkshopRevisionLibrary {
    private graph:WorkshopRevisionGraph;
    private readonly maxSnapshots:number;
    private readonly maxBytes:number;
    private readonly clock:()=>number;
    constructor(project:WorkshopProject,options:WorkshopRevisionOptions={}){
      if(!validateWorkshop(project).ok)throw new Error('Cannot archive invalid workshop project.');
      this.maxSnapshots=options.maxSnapshots??40;
      this.maxBytes=options.maxBytes??2*1024*1024;
      this.clock=options.now??(()=>Date.now());
      if(!Number.isSafeInteger(this.maxSnapshots)||this.maxSnapshots<2||this.maxSnapshots>200||
        !Number.isSafeInteger(this.maxBytes)||this.maxBytes<128*1024||this.maxBytes>16*1024*1024)
        throw new Error('Revision storage limits are invalid.');
      const created=this.clock();if(!Number.isSafeInteger(created)||created<0)throw new Error('Revision clock must be a nonnegative integer.');
      const initial:WorkshopRevisionNode={id:'r-1',parent:null,branch:'main',title:project.name,
        message:'Initial workshop snapshot',created,project:wrCopy(project),fingerprint:workshopFingerprint(project)};
      this.graph={format:WORKSHOP_HISTORY_FORMAT,schema:1,selected:'main',heads:{main:'r-1'},
        revisions:[initial],created,updated:created};
      if(this.currentSize()>this.maxBytes)throw new Error('Initial revision exceeds the storage budget.');
    }
    get branches(){return {...this.graph.heads};}
    get currentBranch(){return this.graph.selected;}
    get headId(){return this.graph.heads[this.graph.selected];}
    get project(){return wrCopy(this.node(this.headId).project);}
    get revisionCount(){return this.graph.revisions.length;}
    get graphSnapshot(){return wrCopy(this.graph);}
    private node(id:string):WorkshopRevisionNode{
      const result=this.graph.revisions.find(r=>r.id===id);
      if(!result)throw new Error('Unknown revision identifier.');return result;
    }
    private currentSize(){return wrSize(JSON.stringify(this.graph));}
    private newId(){let n=1;for(const item of this.graph.revisions){
      const number=Number(item.id.slice(2));if(number>=n)n=number+1;
    }return `r-${n}`;}
    private checkBudget(){
      if(this.graph.revisions.length>this.maxSnapshots||this.currentSize()>this.maxBytes)
        throw new Error('Revision history is full; export it and prune older branches before committing.');
    }
    private edit<T>(op:()=>T):T{
      const previous=wrCopy(this.graph);
      try{const result=op();this.checkBudget();return result;}
      catch(error){this.graph=previous;throw error;}
    }
    private ancestors(id:string):string[]{
      const result:string[]=[];let current:string|null=id,steps=0;
      while(current){if(steps++>this.maxSnapshots)throw new Error('Revision chain contains a cycle.');
        result.push(current);current=this.node(current).parent;
      }
      return result;
    }
    /** Append requires an expected head: stale editors cannot overwrite newer work. */
    commit(project:WorkshopProject,message:string,title=project.name,expectedHead=this.headId):WorkshopRevisionInfo{
      if(!validateWorkshop(project).ok)throw new Error('Cannot save invalid workshop geometry.');
      if(!wrText(message,250)||!wrText(title,100))throw new Error('Revision title and message are invalid.');
      if(expectedHead!==this.headId)throw new Error('Revision head changed; review before committing.');
      const before=this.node(expectedHead),fingerprint=workshopFingerprint(project);
      if(fingerprint===before.fingerprint)throw new Error('No changes to archive.');
      return this.edit(()=>{
        const now=this.clock();if(!Number.isSafeInteger(now)||now<this.graph.updated)
          throw new Error('Revision clock must be monotonic.');
        const id=this.newId(),node:WorkshopRevisionNode={id,parent:expectedHead,
          branch:this.currentBranch,title,message,created:now,project:wrCopy(project),fingerprint};
        this.graph.revisions.push(node);this.graph.heads[this.currentBranch]=id;
        this.graph.updated=now;
        return this.info(id);
      });
    }
    info(id=this.headId):WorkshopRevisionInfo{
      const n=this.node(id),stats=validateWorkshop(n.project);
      return {id,title:n.title,message:n.message,branch:n.branch,created:n.created,
        parent:n.parent,rooms:n.project.rooms.length,objects:stats.objectCount};
    }
    list(branch?:string):WorkshopRevisionInfo[]{
      if(branch!==undefined&&!Object.prototype.hasOwnProperty.call(this.graph.heads,branch))
        throw new Error('Unknown revision branch.');
      const allowed=branch?new Set(this.ancestors(this.graph.heads[branch])):null;
      return this.graph.revisions.filter(r=>!allowed||allowed.has(r.id)).map(r=>this.info(r.id));
    }
    branch(name:string,from=this.headId):void{
      if(!wrName(name)||Object.prototype.hasOwnProperty.call(this.graph.heads,name))
        throw new Error('Branch name is invalid or already exists.');
      this.node(from);
      if(Object.keys(this.graph.heads).length>=12)throw new Error('At most twelve local history branches are supported.');
      this.edit(()=>{this.graph.heads[name]=from;});
    }
    switch(name:string):WorkshopProject{
      if(!Object.prototype.hasOwnProperty.call(this.graph.heads,name))throw new Error('Unknown revision branch.');
      this.graph.selected=name;return this.project;
    }
    previewRestore(targetId:string):WorkshopRestorePreview{
      const current=this.node(this.headId),target=this.node(targetId);
      const changes=diffWorkshops(current.project,target.project);
      return {source:current.id,target:target.id,changes,restored:wrCopy(target.project),
        isAncestor:this.ancestors(current.id).includes(target.id),
        summary:`Restore preview from ${current.id} to ${target.id}: ${changes.changes.length} changes. `+
          'No project or head pointer is modified until explicitly confirmed.'};
    }
    /** Restores by creating a new node; history remains recoverable. */
    restore(targetId:string,message='Restore reviewed workshop snapshot'):WorkshopRevisionInfo{
      const target=this.node(targetId);
      if(target.id===this.headId)throw new Error('Already at the selected revision.');
      return this.commit(target.project,message,`Restored ${target.title}`);
    }
    compare(a:string,b:string):WorkshopDiff{
      return diffWorkshops(this.node(a).project,this.node(b).project);
    }
    commonAncestor(a:string,b:string):string|null{
      const set=new Set(this.ancestors(a));
      return this.ancestors(b).find(id=>set.has(id))??null;
    }
    mergePreview(fromBranch:string,options:WorkshopMergeOptions={}):WorkshopMergePreview{
      if(!Object.prototype.hasOwnProperty.call(this.graph.heads,fromBranch))
        throw new Error('Unknown merge branch.');
      const ours=this.headId,theirs=this.graph.heads[fromBranch],base=this.commonAncestor(ours,theirs);
      if(!base)throw new Error('Revision branches have no common ancestor.');
      const merged=mergeWorkshops(this.node(base).project,this.node(ours).project,
        this.node(theirs).project,options);
      const warnings=['Preview only: merging snapshots does not change either branch.',
        'Conflicts require explicit review; do not auto-replace geometry.'];
      return {base,ours,theirs,merged,warnings};
    }
    acceptMerge(preview:WorkshopMergePreview,message='Merge locally reviewed workshop changes'):WorkshopRevisionInfo{
      if(preview.ours!==this.headId)throw new Error('Head moved after merge preview.');
      if(!preview.merged.ok||!preview.merged.project)throw new Error('Unresolved merge conflicts must be addressed.');
      return this.commit(preview.merged.project,message);
    }
    /** Delete a non-active branch; retain revisions reachable from remaining heads. */
    deleteBranch(name:string):number{
      if(name==='main'||name===this.currentBranch)throw new Error('Cannot delete main or the selected branch.');
      if(!Object.prototype.hasOwnProperty.call(this.graph.heads,name))throw new Error('Unknown branch.');
      return this.edit(()=>{
        delete this.graph.heads[name];const keep=new Set<string>();
        for(const head of Object.values(this.graph.heads))for(const id of this.ancestors(head))keep.add(id);
        const before=this.graph.revisions.length;
        this.graph.revisions=this.graph.revisions.filter(r=>keep.has(r.id));
        return before-this.graph.revisions.length;
      });
    }
    export():string{return JSON.stringify(this.graph,null,2)+'\n';}
    static import(raw:string,options:WorkshopRevisionOptions={}):WorkshopRevisionLibrary{
      if(typeof raw!=='string'||raw.length===0||wrSize(raw)>16*1024*1024)
        throw new Error('Revision archive exceeds the safe import limit.');
      let parsed:unknown;try{parsed=JSON.parse(raw);}catch{throw new Error('History archive is not valid JSON.');}
      const v=parsed as WorkshopRevisionGraph;
      if(!v||v.format!==WORKSHOP_HISTORY_FORMAT||v.schema!==1||!Array.isArray(v.revisions)||
        v.revisions.length<1||v.revisions.length>200||!v.heads||typeof v.heads!=='object'||
        Array.isArray(v.heads)||!wrName(v.selected))throw new Error('Unrecognized workshop history archive.');
      for(const node of v.revisions)wrCheck(node);
      const ids=new Set<string>();
      for(const node of v.revisions){
        if(ids.has(node.id))throw new Error('Duplicate archive revision ID.');ids.add(node.id);
      }
      const byId=new Map(v.revisions.map(r=>[r.id,r]));
      for(const node of v.revisions)if(node.parent&&!byId.has(node.parent))
        throw new Error('Revision archive parent is missing.');
      if(!Object.prototype.hasOwnProperty.call(v.heads,v.selected)||
        Object.entries(v.heads).some(([name,head])=>!wrName(name)||typeof head!=='string'||!ids.has(head)))
        throw new Error('Revision archive has an invalid branch head.');
      if(Object.keys(v.heads).length>12||!Object.prototype.hasOwnProperty.call(v.heads,'main'))
        throw new Error('Revision archive exceeds branch limits.');
      const first=v.revisions.find(r=>r.parent===null);
      if(!first)throw new Error('Revision archive lacks an initial snapshot.');
      const library=new WorkshopRevisionLibrary(first.project,{...options,
        now:options.now??(()=>v.updated)});
      library.graph=wrCopy(v);
      for(const id of ids)library.ancestors(id);
      library.checkBudget();
      return library;
    }
  }
}
