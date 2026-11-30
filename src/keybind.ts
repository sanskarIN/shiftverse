namespace SV {
  /** Player-configurable secondary shortcuts; the documented defaults remain. */
  export type ShortcutAction =
    'moveLeft'|'moveRight'|'jump'|'shift'|'echo'|'prime'|'inverse'|'chrono'
    |'pause'|'restart'|'expand';
  export const shortcutActions:readonly ShortcutAction[]=[
    'moveLeft','moveRight','jump','shift','echo','prime','inverse','chrono',
    'pause','restart','expand'
  ];
  export const shortcutLabels:Record<ShortcutAction,string>={
    moveLeft:'Move left',moveRight:'Move right',jump:'Jump',shift:'Cycle reality',
    echo:'Phase echo',prime:'Prime reality',inverse:'Inverse reality',
    chrono:'Chrono reality',pause:'Pause / resume',restart:'Restart room',
    expand:'Expand playfield'
  };
  export const shortcutCanonical:Record<ShortcutAction,string>={
    moveLeft:'ArrowLeft',moveRight:'ArrowRight',jump:'Space',shift:'ShiftLeft',
    echo:'KeyE',prime:'Digit1',inverse:'Digit2',chrono:'Digit3',
    pause:'KeyP',restart:'KeyR',expand:'KeyF'
  };
  export const SHORTCUT_FORMAT='shiftverse-shortcuts';
  export const SHORTCUT_SCHEMA=1;
  export const SHORTCUT_KEY='shiftverse-shortcuts-v1';
  const shortcutDefaults:ReadonlySet<string>=new Set([
    'ArrowLeft','ArrowRight','ArrowUp','Space',
    'KeyA','KeyD','KeyW','ShiftLeft','ShiftRight',
    'Digit1','Digit2','Digit3','KeyE','KeyR','KeyF','KeyP','Escape'
  ]);
  const validShortcut=(code:string):boolean=>
    /^(Key[A-Z]|Digit[0-9]|Arrow(?:Left|Right|Up|Down)|Numpad[0-9]|Space|Enter)$/.test(code);
  const shortcutObject=(value:unknown):value is Record<string,unknown>=>
    !!value&&typeof value==='object'&&!Array.isArray(value);
  export type ShortcutSnapshot={format:typeof SHORTCUT_FORMAT;schema:typeof SHORTCUT_SCHEMA;bindings:Partial<Record<ShortcutAction,string>>};

  /** Parses imported local preferences without permitting prototype pollution. */
  export function parseShortcutConfig(raw:string|null):ShortcutSnapshot {
    const fresh:ShortcutSnapshot={format:SHORTCUT_FORMAT,schema:SHORTCUT_SCHEMA,bindings:{}};
    if(raw===null||raw.length===0)return fresh;
    if(typeof raw!=='string'||raw.length>8192)throw new Error('Shortcut data is too large.');
    let parsed:unknown;
    try{parsed=JSON.parse(raw);}catch{throw new Error('Shortcut data is not JSON.');}
    if(!shortcutObject(parsed)||parsed.format!==SHORTCUT_FORMAT||parsed.schema!==SHORTCUT_SCHEMA||
       !shortcutObject(parsed.bindings)){
      throw new Error('Unsupported shortcut settings format.');
    }
    const next:ShortcutSnapshot['bindings']={};
    const used=new Set<string>();
    for(const action of Object.keys(parsed.bindings)){
      if(!shortcutActions.includes(action as ShortcutAction))throw new Error(`Unknown shortcut action: ${action}.`);
      const code=parsed.bindings[action];
      if(typeof code!=='string'||!validShortcut(code)||shortcutDefaults.has(code)||used.has(code)){
        throw new Error('Shortcut settings contain an invalid, reserved or duplicate key.');
      }
      used.add(code);
      next[action as ShortcutAction]=code;
    }
    return {...fresh,bindings:next};
  }

  export function shortcutKeyName(code:string):string {
    if(code.startsWith('Key'))return code.slice(3);
    if(code.startsWith('Digit'))return code.slice(5);
    if(code.startsWith('Numpad'))return `Numpad ${code.slice(6)}`;
    if(code.startsWith('Arrow'))return code.slice(5)+' arrow';
    return code;
  }

  export type ShortcutStore={getItem(key:string):string|null;setItem(key:string,value:string):void};
  /**
   * Persist before mutating so a browser quota/error cannot silently claim a
   * setting was saved. When no storage exists, shortcuts work for this session.
   */
  export class ShortcutSettings {
    private map:Partial<Record<ShortcutAction,string>>={};
    readonly persistent:boolean;
    constructor(private readonly storage:ShortcutStore|null){
      this.persistent=storage!==null;
      try{this.map=parseShortcutConfig(storage?.getItem(SHORTCUT_KEY)??null).bindings;}
      catch{this.map={};}
    }
    get(action:ShortcutAction):string|null{return this.map[action]??null;}
    translate(physicalCode:string):string {
      for(const action of shortcutActions){
        if(this.map[action]===physicalCode)return shortcutCanonical[action];
      }
      return physicalCode;
    }
    snapshot():ShortcutSnapshot {
      return {format:SHORTCUT_FORMAT,schema:SHORTCUT_SCHEMA,bindings:{...this.map}};
    }
    private apply(candidate:ShortcutSnapshot['bindings']):void {
      const checked=parseShortcutConfig(JSON.stringify({format:SHORTCUT_FORMAT,schema:SHORTCUT_SCHEMA,bindings:candidate}));
      if(this.storage)this.storage.setItem(SHORTCUT_KEY,JSON.stringify(checked));
      this.map=checked.bindings;
    }
    bind(action:ShortcutAction,physicalCode:string):void {
      if(!shortcutActions.includes(action))throw new Error('Unknown shortcut action.');
      if(!validShortcut(physicalCode))throw new Error('Choose a letter, number or supported navigation key.');
      if(shortcutDefaults.has(physicalCode))throw new Error('That key is already used by a built-in control.');
      if(Object.entries(this.map).some(([other,code])=>other!==action&&code===physicalCode)){
        throw new Error('That key has already been assigned to another action.');
      }
      this.apply({...this.map,[action]:physicalCode});
    }
    unbind(action:ShortcutAction):void {
      if(!shortcutActions.includes(action))throw new Error('Unknown shortcut action.');
      const next={...this.map};delete next[action];this.apply(next);
    }
    reset():void {this.apply({});}
  }

  export type ShortcutUI={translate(code:string):string;dispose():void;refresh():void};
  /** Browser controls are native buttons; no keyboard capture occurs outside rebind mode. */
  export function installShortcutSettings(
    getMode:()=>string,
    clearPressedKeys:()=>void,
    target:ParentNode=document,
    storage?:ShortcutStore|null
  ):ShortcutUI {
    let effectiveStorage:ShortcutStore|null=null;
    if(storage!==undefined)effectiveStorage=storage;
    else try{effectiveStorage=window.localStorage;}catch{}
    const model=new ShortcutSettings(effectiveStorage);
    const parent=target.querySelector('footer');
    const existing=target.querySelector('#shortcutSettings');
    if(!parent||!parent.parentNode||existing){
      return {translate(code){return model.translate(code);},dispose(){},refresh(){}};
    }
    const root=document.createElement('details');root.id='shortcutSettings';
    root.className='shortcut-settings';
    const summary=document.createElement('summary');
    summary.textContent='Additional keyboard shortcuts';
    const intro=document.createElement('p');
    intro.textContent='Add a second physical key for any action. The original keyboard controls continue to work. Custom keys stay on this browser; progress backups do not include them.';
    const form=document.createElement('div');form.className='shortcut-form';
    const actionLabel=document.createElement('label');actionLabel.textContent='Action';
    actionLabel.htmlFor='shortcutAction';
    const actionSelect=document.createElement('select');actionSelect.id='shortcutAction';
    for(const action of shortcutActions){
      const item=document.createElement('option');item.value=action;item.textContent=shortcutLabels[action];
      actionSelect.append(item);
    }
    const capture=document.createElement('button');capture.type='button';
    capture.textContent='Assign another key';
    const remove=document.createElement('button');remove.type='button';
    remove.textContent='Clear selected key';
    const reset=document.createElement('button');reset.type='button';
    reset.textContent='Reset extra shortcuts';
    const active=document.createElement('p');active.className='shortcut-active';
    const status=document.createElement('p');status.className='shortcut-message';
    status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const style=document.createElement('style');
    style.textContent=[
      '.shortcut-settings{border:1px solid #2f5364;border-radius:9px;padding:9px 12px;margin:10px 0;color:#bfd4e4;font-size:12px}',
      '.shortcut-settings summary{font-weight:700;cursor:pointer;color:#d9e9f6}',
      '.shortcut-settings p{line-height:1.55}',
      '.shortcut-form{display:flex;gap:7px;align-items:center;flex-wrap:wrap}',
      '.shortcut-form label{font-weight:650}',
      '.shortcut-form select{background:#16293b;color:#eaf5ff;border:1px solid #5b7a91;border-radius:6px;padding:8px;max-width:200px}',
      '.shortcut-form button{font-size:12px;min-height:39px}',
      '.shortcut-settings .shortcut-message{color:#aee6da}',
      '.high-contrast .shortcut-settings{border-color:white;color:white}',
      '.high-contrast .shortcut-form select{border-color:white;background:black;color:white}'
    ].join('');
    form.append(actionLabel,actionSelect,capture,remove,reset);
    root.append(summary,intro,form,active,status,style);
    parent.parentNode.insertBefore(root,parent.nextSibling);
    let listening=false,disposed=false;
    const selected=()=>actionSelect.value as ShortcutAction;
    const refresh=()=>{
      if(disposed)return;
      const allowed=getMode()==='menu'||getMode()==='pause';
      capture.disabled=!allowed;
      remove.disabled=!allowed||!model.get(selected());
      reset.disabled=!allowed||shortcutActions.every(action=>!model.get(action));
      if(!listening){
        const assigned=model.get(selected());
        active.textContent=`${shortcutLabels[selected()]}: ${assigned?shortcutKeyName(assigned):'Default controls only'}`;
      }
    };
    const onCapture=(event:KeyboardEvent)=>{
      if(!listening)return;
      // Capture phase prevents selected physical keys from triggering gameplay
      // (including pause, restart, and expand shortcuts) while assigning.
      event.preventDefault();event.stopImmediatePropagation();
      if(event.type==='keyup')return;
      if(event.repeat)return;
      if(event.code==='Escape'){
        stopListening();
        status.textContent='Shortcut assignment cancelled.';
        refresh();return;
      }
      if(event.altKey||event.metaKey||event.ctrlKey){
        status.textContent='Use a single key without Ctrl, Alt or Command.';
        return;
      }
      try{
        model.bind(selected(),event.code);
        clearPressedKeys();
        status.textContent=`Assigned ${shortcutKeyName(event.code)} to ${shortcutLabels[selected()]}.`;
        stopListening();
        refresh();
      }catch(error){
        status.textContent=error instanceof Error?error.message:'Invalid key.';
      }
    };
    const keyDown=(e:KeyboardEvent)=>onCapture(e);
    const keyUp=(e:KeyboardEvent)=>onCapture(e);
    const stopListening=()=>{
      if(!listening)return;
      listening=false;
      window.removeEventListener('keydown',keyDown,true);
      window.removeEventListener('keyup',keyUp,true);
    };
    const beginListening=()=>{
      if(getMode()!=='menu'&&getMode()!=='pause')return;
      stopListening();listening=true;
      status.textContent='Press one unused key to assign it, or Escape to cancel.';
      active.textContent='Waiting for a key…';
      window.addEventListener('keydown',keyDown,true);
      window.addEventListener('keyup',keyUp,true);
    };
    capture.onclick=beginListening;
    actionSelect.onchange=()=>{stopListening();refresh();};
    remove.onclick=()=>{
      if(getMode()!=='menu'&&getMode()!=='pause')return;
      try{model.unbind(selected());clearPressedKeys();status.textContent='Extra shortcut cleared.';}
      catch(error){status.textContent=error instanceof Error?error.message:'Cannot remove key.';}
      refresh();
    };
    reset.onclick=()=>{
      if(getMode()!=='menu'&&getMode()!=='pause')return;
      try{model.reset();clearPressedKeys();status.textContent='Extra shortcuts reset to defaults.';}
      catch(error){status.textContent=error instanceof Error?error.message:'Unable to reset.';}
      refresh();
    };
    const timer=window.setInterval(()=>{
      if(listening&&getMode()!=='menu'&&getMode()!=='pause'){
        stopListening();status.textContent='Shortcut assignment stopped when the menu closed.';
      }
      refresh();
    },400);
    refresh();
    return {
      translate(code){return model.translate(code);},
      refresh,
      dispose(){
        if(disposed)return;
        disposed=true;stopListening();window.clearInterval(timer);
        capture.onclick=null;remove.onclick=null;reset.onclick=null;actionSelect.onchange=null;
        root.remove();
      }
    };
  }
}
