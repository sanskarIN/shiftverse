namespace SV {
  /** Translator-owned text for custom puzzle drafts. No machine translation,
   * network calls, external fonts, or modifications to official game labels. */
  export const WORKSHOP_LOCALE_FORMAT='shiftverse-workshop-locales';
  export type WorkshopLocale='en'|'hi'|'es'|'fr'|'de'|'pt-BR'|'ja'|'ko'|'ar';
  export type WorkshopLocaleField='roomTitle'|'roomName'|'hint'|'objective'|'story'|'controlHint';
  export type WorkshopLocalizedRoom={roomId:string;roomTitle:string;roomName:string;
    hint:string;objective:string;story:string;controlHint:string};
  export type WorkshopLocaleEntry={locale:WorkshopLocale;translator:string;reviewed:boolean;
    updated:number;rooms:Record<string,Partial<Record<WorkshopLocaleField,string>>>};
  export type WorkshopLocaleArchive={format:typeof WORKSHOP_LOCALE_FORMAT;schema:1;
    sourceFingerprint:string;created:number;updated:number;languages:WorkshopLocaleEntry[]};
  export type WorkshopLocaleCoverage={locale:WorkshopLocale;translated:number;possible:number;
    fraction:number;rooms:number;emptyRooms:number;reviewed:boolean;warnings:string[]};
  export type WorkshopLocalePreview={locale:WorkshopLocale;direction:'ltr'|'rtl';
    room:WorkshopLocalizedRoom;fromSource:WorkshopLocaleField[];translated:WorkshopLocaleField[];
    warnings:string[]};
  const wlCopy=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
  const wlLocales:readonly WorkshopLocale[]=['en','hi','es','fr','de','pt-BR','ja','ko','ar'];
  const wlFields:readonly WorkshopLocaleField[]=['roomTitle','roomName','hint','objective','story','controlHint'];
  const wlText=(x:unknown,max:number,min=0)=>typeof x==='string'&&x.trim().length>=min&&
    x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x);
  const wlTime=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
  const wlContent=(value:string):boolean=>wlText(value,1400)&&!/[\u202a-\u202e\u2066-\u2069]/.test(value);
  const wlEntry=(e:WorkshopLocaleEntry,roomIds:Set<string>):boolean=>{
    if(!e||!wlLocales.includes(e.locale)||!wlText(e.translator,100,1)||
      !wlTime(e.updated)||typeof e.reviewed!=='boolean'||!e.rooms||typeof e.rooms!=='object'||
      Array.isArray(e.rooms)||Object.keys(e.rooms).some(id=>!roomIds.has(id)))return false;
    return Object.values(e.rooms).every(fields=>!!fields&&typeof fields==='object'&&
      !Array.isArray(fields)&&Object.entries(fields).every(([key,value])=>
        wlFields.includes(key as WorkshopLocaleField)&&wlContent(value)));
  };
  export function validateWorkshopLocaleArchive(data:unknown,project:WorkshopProject):WorkshopLocaleArchive{
    if(!validateWorkshop(project).ok)throw new Error('Cannot validate a locale archive for an invalid project.');
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Locale catalog must be an object.');
    const a=data as WorkshopLocaleArchive;
    if(a.format!==WORKSHOP_LOCALE_FORMAT||a.schema!==1||
      a.sourceFingerprint!==workshopFingerprint(project)||!wlTime(a.created)||!wlTime(a.updated)||
      a.updated<a.created||!Array.isArray(a.languages)||a.languages.length>wlLocales.length)
      throw new Error('Locale archive schema or project revision does not match.');
    const available=new Set(project.rooms.map(r=>r.id)),seen=new Set<string>();
    for(const lang of a.languages){if(!wlEntry(lang,available))throw new Error('Locale entry is invalid.');
      if(seen.has(lang.locale))throw new Error('Duplicate translated locale.');seen.add(lang.locale);
    }
    const copy=wlCopy(a);
    if(JSON.stringify(copy).length>512*1024)throw new Error('Locale archive exceeds 512 KiB.');
    return copy;
  }
  export function newWorkshopLocaleArchive(project:WorkshopProject,now=0):WorkshopLocaleArchive{
    if(!validateWorkshop(project).ok||!wlTime(now))throw new Error('Invalid locale project or timestamp.');
    return {format:WORKSHOP_LOCALE_FORMAT,schema:1,
      sourceFingerprint:workshopFingerprint(project),created:now,updated:now,languages:[]};
  }
  export function encodeWorkshopLocales(archive:WorkshopLocaleArchive,project:WorkshopProject):string{
    return JSON.stringify(validateWorkshopLocaleArchive(archive,project),null,2)+'\n';
  }
  export function decodeWorkshopLocales(raw:string,project:WorkshopProject):WorkshopLocaleArchive{
    if(typeof raw!=='string'||raw.length<4||raw.length>512*1024)
      throw new Error('Translation file is empty or exceeds 512 KiB.');
    let value:unknown;try{value=JSON.parse(raw);}catch{throw new Error('Translations are not valid JSON.');}
    return validateWorkshopLocaleArchive(value,project);
  }
  export class WorkshopLocalizer {
    private project:WorkshopProject;
    private data:WorkshopLocaleArchive;
    constructor(project:WorkshopProject,existing?:WorkshopLocaleArchive){
      this.project=cloneWorkshopProject(project);
      this.data=existing?validateWorkshopLocaleArchive(existing,project):newWorkshopLocaleArchive(project);
    }
    get archive(){return wlCopy(this.data);}
    get languages(){return this.data.languages.map(x=>x.locale);}
    get sourceFingerprint(){return this.data.sourceFingerprint;}
    private edit(now:number,change:(next:WorkshopLocaleArchive)=>void){
      if(!wlTime(now)||now<this.data.updated)throw new Error('Locale edit timestamp cannot go backwards.');
      const next=wlCopy(this.data);change(next);next.updated=now;
      this.data=validateWorkshopLocaleArchive(next,this.project);
    }
    set(locale:WorkshopLocale,roomId:string,field:WorkshopLocaleField,
      text:string,translator:string,now:number){
      if(!wlLocales.includes(locale)||!wlFields.includes(field)||!this.project.rooms.some(r=>r.id===roomId)||
        !wlContent(text)||!wlText(translator,100,1))throw new Error('Invalid translated field or authorship.');
      if(locale==='en')throw new Error('English source text is edited in the normal room editor.');
      this.edit(now,next=>{
        let entry=next.languages.find(x=>x.locale===locale);
        if(!entry){entry={locale,translator,reviewed:false,updated:now,rooms:{}};
          next.languages.push(entry);}
        entry.rooms[roomId]??={};
        entry.rooms[roomId][field]=text;
        entry.translator=translator;entry.reviewed=false;entry.updated=now;
      });
    }
    remove(locale:WorkshopLocale,roomId:string,field:WorkshopLocaleField,now:number){
      if(!wlLocales.includes(locale)||!wlFields.includes(field))throw new Error('Invalid locale removal.');
      this.edit(now,next=>{
        const lang=next.languages.find(x=>x.locale===locale);
        if(!lang||!lang.rooms[roomId])return;
        delete lang.rooms[roomId][field];
        if(!Object.keys(lang.rooms[roomId]).length)delete lang.rooms[roomId];
        lang.reviewed=false;lang.updated=now;
      });
    }
    markReviewed(locale:WorkshopLocale,reviewed:boolean,translator:string,now:number){
      if(!wlLocales.includes(locale)||locale==='en'||typeof reviewed!=='boolean'||!wlText(translator,100,1))
        throw new Error('Invalid translation review.');
      this.edit(now,next=>{
        const lang=next.languages.find(x=>x.locale===locale);
        if(!lang)throw new Error('No translation exists for this locale.');
        if(reviewed){const coverage=this.coverage(locale);
          if(coverage.translated<coverage.possible)
            throw new Error('Complete all translated fields before marking a locale reviewed.');
        }
        lang.reviewed=reviewed;lang.translator=translator;lang.updated=now;
      });
    }
    get(locale:WorkshopLocale,roomId:string):WorkshopLocalePreview{
      if(!wlLocales.includes(locale))throw new Error('Unsupported display locale.');
      const source=this.project.rooms.find(r=>r.id===roomId);
      if(!source)throw new Error('Unknown room translation target.');
      const entry=this.data.languages.find(x=>x.locale===locale),data=entry?.rooms[roomId]??{};
      const defaults:WorkshopLocalizedRoom={roomId,roomTitle:source.title,roomName:source.room.name,
        hint:source.room.hint,objective:'Recover room fragments and reach the exit.',
        story:'',controlHint:'A/D to move · Space to jump · Shift to change reality.'};
      const output={...defaults},fromSource:WorkshopLocaleField[]=[],translated:WorkshopLocaleField[]=[];
      for(const field of wlFields){const value=data[field];
        if(typeof value==='string'&&value.trim().length){output[field]=value;translated.push(field);}
        else fromSource.push(field);
      }
      const warnings:string[]=[];
      if(!entry&&locale!=='en')warnings.push('No translator-authored strings are available; showing English fallback.');
      if(locale!=='en'&&fromSource.length)warnings.push(`${fromSource.length} field(s) use source-language fallback.`);
      if(entry&&!entry.reviewed)warnings.push('These localized strings have not been manually reviewed.');
      return {locale,direction:locale==='ar'?'rtl':'ltr',room:output,fromSource,translated,warnings};
    }
    coverage(locale:WorkshopLocale):WorkshopLocaleCoverage{
      if(!wlLocales.includes(locale))throw new Error('Unsupported coverage locale.');
      const entry=this.data.languages.find(x=>x.locale===locale);
      const possible=this.project.rooms.length*wlFields.length;
      let translated=0,empty=0;
      for(const room of this.project.rooms){
        const fields=entry?.rooms[room.id]??{};
        const count=wlFields.filter(f=>typeof fields[f]==='string'&&fields[f]!.trim()).length;
        translated+=count;if(!count)empty++;
      }
      if(locale==='en'){translated=possible;empty=0;}
      return {locale,translated,possible,fraction:possible?translated/possible:0,
        rooms:this.project.rooms.length,emptyRooms:empty,reviewed:locale==='en'||(entry?.reviewed??false),
        warnings:['Translations are author-supplied; no automatic translation is performed.',
          'Coverage does not establish linguistic quality or accessibility.',
          'Right-to-left review requires actual device and screen-reader testing.']};
    }
    compare(localeA:WorkshopLocale,localeB:WorkshopLocale,roomId:string):{
      different:WorkshopLocaleField[];same:WorkshopLocaleField[];summary:string}{
      const a=this.get(localeA,roomId).room,b=this.get(localeB,roomId).room;
      const different=wlFields.filter(f=>a[f]!==b[f]),same=wlFields.filter(f=>a[f]===b[f]);
      return {different,same,summary:`${different.length} differing fields; ${same.length} identical fallbacks or translations.`};
    }
  }
  export function workshopLocaleText(preview:WorkshopLocalePreview,coverage:WorkshopLocaleCoverage):string{
    return [`${preview.locale} · ${preview.direction} · ${coverage.translated}/${coverage.possible} fields translated`,
      `Room: ${preview.room.roomTitle} (${preview.room.roomName})`,
      `Hint: ${preview.room.hint}`,
      `Objective: ${preview.room.objective}`,
      `Story: ${preview.room.story||'No story copy'}`,
      `Controls: ${preview.room.controlHint}`,
      ...preview.warnings,...coverage.warnings].join('\n');
  }
}
