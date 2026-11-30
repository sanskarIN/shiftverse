namespace SV {
  /** Secondary workshop controls stay independent of the official campaign.
   * The engine still sees its existing A/D, Space, Shift, E and reality keys. */
  export const WORKSHOP_CONTROL_FORMAT='shiftverse-workshop-controls';
  export type WorkshopControlAction='left'|'right'|'jump'|'shift'|'echo'|'prime'|'inverse'|'chrono';
  export type WorkshopControlPreset='standard'|'one-handed'|'arrow-centric'|'compact';
  export type WorkshopControlProfile={format:typeof WORKSHOP_CONTROL_FORMAT;schema:1;
    name:string;layout:Record<WorkshopControlAction,string>;updated:number};
  export type WorkshopControlReport={valid:boolean;issues:string[];bindings:string[];
    reserved:string[];remapped:number};
  export type WorkshopControlFrame={code:string;canonical:string|null;consumed:boolean;
    action:WorkshopControlAction|null;reason:string};
  const wcCopy=<T>(obj:T):T=>JSON.parse(JSON.stringify(obj)) as T;
  const wcActions:readonly WorkshopControlAction[]=['left','right','jump','shift','echo','prime','inverse','chrono'];
  const wcCanonical:Record<WorkshopControlAction,string>={left:'KeyA',right:'KeyD',jump:'Space',
    shift:'ShiftLeft',echo:'KeyE',prime:'Digit1',inverse:'Digit2',chrono:'Digit3'};
  const wcReserved=new Set(['Escape','Enter','Tab','Backspace','Delete','KeyF','KeyR',
    'KeyP','MetaLeft','MetaRight','ControlLeft','ControlRight','AltLeft','AltRight',
    'CapsLock','PrintScreen','F1','F2','F3','F4','F5','F6','F7','F8','F9','F10','F11','F12']);
  const wcCode=/^(Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|Space|Shift(?:Left|Right)|Numpad[0-9])$/;
  const wcText=(s:unknown)=>typeof s==='string'&&s.trim().length>0&&s.length<=80&&
    !/[\u0000-\u001f\u007f]/.test(s);
  const wcPresets:Record<WorkshopControlPreset,Record<WorkshopControlAction,string>>={
    standard:{left:'KeyA',right:'KeyD',jump:'Space',shift:'ShiftLeft',echo:'KeyE',
      prime:'Digit1',inverse:'Digit2',chrono:'Digit3'},
    'one-handed':{left:'KeyJ',right:'KeyL',jump:'KeyI',shift:'KeyK',echo:'KeyU',
      prime:'Digit7',inverse:'Digit8',chrono:'Digit9'},
    'arrow-centric':{left:'ArrowLeft',right:'ArrowRight',jump:'ArrowUp',shift:'ShiftRight',echo:'KeyM',
      prime:'Numpad1',inverse:'Numpad2',chrono:'Numpad3'},
    compact:{left:'KeyZ',right:'KeyX',jump:'KeyC',shift:'KeyV',echo:'KeyB',
      prime:'Digit4',inverse:'Digit5',chrono:'Digit6'}
  };
  export function makeWorkshopControlProfile(preset:WorkshopControlPreset='standard',updated=0):WorkshopControlProfile{
    if(!(preset in wcPresets)||!Number.isSafeInteger(updated)||updated<0)
      throw new Error('Unsupported workshop control preset or timestamp.');
    return {format:WORKSHOP_CONTROL_FORMAT,schema:1,name:preset,
      layout:wcCopy(wcPresets[preset]),updated};
  }
  export function inspectWorkshopControls(value:unknown):WorkshopControlReport{
    const issues:string[]=[],bindings:string[]=[],reserved:string[]=[];
    if(!value||typeof value!=='object'||Array.isArray(value))
      return {valid:false,issues:['Control profile must be a JSON object.'],bindings,reserved,remapped:0};
    const p=value as WorkshopControlProfile;
    if(p.format!==WORKSHOP_CONTROL_FORMAT||p.schema!==1)issues.push('Unsupported control profile schema.');
    if(!wcText(p.name))issues.push('Profile name must be printable and at most 80 characters.');
    if(!Number.isSafeInteger(p.updated)||p.updated<0)issues.push('Control timestamp must be nonnegative integer.');
    if(!p.layout||typeof p.layout!=='object'||Array.isArray(p.layout))
      return {valid:false,issues:[...issues,'Control action map is missing.'],bindings,reserved,remapped:0};
    const keys=Object.keys(p.layout);
    if(keys.length!==wcActions.length||keys.some(k=>!wcActions.includes(k as WorkshopControlAction)))
      issues.push('Exactly the eight supported control actions are required.');
    const used=new Map<string,string>();let remapped=0;
    for(const action of wcActions){
      const key=p.layout[action];
      if(typeof key!=='string'||!wcCode.test(key)){
        issues.push(`Invalid keyboard code for ${action}.`);continue;
      }
      if(wcReserved.has(key)){
        issues.push(`Reserved keyboard code ${key} cannot be bound.`);reserved.push(key);
      }
      const existing=used.get(key);
      if(existing)issues.push(`${existing} and ${action} both use ${key}.`);
      used.set(key,action);bindings.push(`${action}: ${key}`);
      remapped+=Number(key!==wcCanonical[action]);
    }
    return {valid:issues.length===0,issues,bindings,reserved,remapped};
  }
  export function validateWorkshopControls(value:unknown):WorkshopControlProfile{
    const report=inspectWorkshopControls(value);
    if(!report.valid)throw new Error(report.issues[0]||'Invalid workshop controls.');
    return wcCopy(value as WorkshopControlProfile);
  }
  export function decodeWorkshopControls(raw:string):WorkshopControlProfile{
    if(typeof raw!=='string'||raw.length<4||raw.length>8192)
      throw new Error('Controls file must be 1–8192 characters.');
    let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('Control file is not valid JSON.');}
    return validateWorkshopControls(value);
  }
  export function encodeWorkshopControls(p:WorkshopControlProfile):string{
    return JSON.stringify(validateWorkshopControls(p),null,2)+'\n';
  }
  export class WorkshopControlMapper{
    private profile:WorkshopControlProfile;
    private index=new Map<string,WorkshopControlAction>();
    private held=new Set<string>();
    constructor(profile:WorkshopControlProfile=makeWorkshopControlProfile()){
      this.profile=validateWorkshopControls(profile);this.reindex();
    }
    private reindex(){this.index.clear();for(const action of wcActions){
      this.index.set(this.profile.layout[action],action);
    }}
    get settings(){return wcCopy(this.profile);}
    setProfile(next:WorkshopControlProfile){
      const clean=validateWorkshopControls(next);this.held.clear();this.profile=clean;this.reindex();
    }
    bind(action:WorkshopControlAction,key:string,now:number){
      if(!wcActions.includes(action))throw new Error('Unknown workshop action.');
      const draft=this.settings;draft.layout[action]=key;draft.updated=now;
      this.setProfile(draft);
    }
    keyDown(code:string,repeat=false):WorkshopControlFrame{
      const action=this.index.get(code)??null;
      if(!action)return {code,canonical:null,consumed:false,action:null,reason:'unbound'};
      if(repeat&&action!=='left'&&action!=='right')
        return {code,canonical:null,consumed:true,action,reason:'edge action repeat suppressed'};
      const canonical=wcCanonical[action];
      this.held.add(code);
      return {code,canonical,consumed:true,action,reason:'mapped'};
    }
    keyUp(code:string):WorkshopControlFrame{
      const action=this.index.get(code)??null;
      if(!action)return {code,canonical:null,consumed:false,action:null,reason:'unbound'};
      this.held.delete(code);
      return {code,canonical:wcCanonical[action],consumed:true,action,reason:'released'};
    }
    get actionsHeld(){return [...this.held].map(x=>this.index.get(x)!).sort();}
    reset(){this.held.clear();}
    /** The core input driver already owns jump/reality edge behavior. The
     * accessible remapper translates key codes without inventing engine input. */
    describe():string{
      const p=this.settings;
      return [p.name,...wcActions.map(action=>`${action}: ${p.layout[action]}`),
        'These bindings affect only the optional workshop playtest.',
        'The original game controls are unchanged.'].join('\n');
    }
  }
}
