namespace SV {
  export type SaveRecordChangeKind='added'|'removed'|'improved'|'worsened'|'unchanged';
  export type SaveRecordChange={
    room:number;
    kind:SaveRecordChangeKind;
    previous?:RecordEntry;
    incoming?:RecordEntry;
  };
  export type SaveProgressDelta={
    currentUnlockedRooms:number;
    incomingUnlockedRooms:number;
    unlockDifference:number;
    gainedRecords:number;
    lostRecords:number;
    improvedRecords:number;
    worsenedRecords:number;
    unchangedRecords:number;
    campaign:'added'|'removed'|'improved'|'worsened'|'unchanged';
    toggledPreferences:string[];
    records:SaveRecordChange[];
    losesProgress:boolean;
    gainsProgress:boolean;
  };
  function saveDiffRecordValid(value:RecordEntry|undefined):boolean {
    return value===undefined||!!value&&typeof value==='object'&&
      typeof value.seconds==='number'&&Number.isFinite(value.seconds)&&value.seconds>0&&value.seconds<=1e7&&
      Number.isSafeInteger(value.deaths)&&value.deaths>=0&&
      Number.isSafeInteger(value.shifts)&&value.shifts>=0;
  }
  function saveDiffValidate(save:Save,roomCount:number):void {
    if(!save||!Number.isSafeInteger(roomCount)||roomCount<1||roomCount>100||
       !Number.isSafeInteger(save.unlocked)||save.unlocked<0||save.unlocked>=roomCount||
       !save.records||typeof save.records!=='object'||Array.isArray(save.records)||
       !['muted','reduced','music','contrast'].every(key=>typeof save[key as keyof Save]==='boolean')||
       !saveDiffRecordValid(save.campaign)||
       !!save.campaign&&(save.campaign.rooms!==roomCount)||
       Object.entries(save.records).some(([key,value])=>
         !/^(0|[1-9][0-9]*)$/.test(key)||!Number.isSafeInteger(Number(key))||
         Number(key)>=roomCount||!saveDiffRecordValid(value))){
      throw new Error('Cannot compare malformed or incompatible ShiftVerse progress.');
    }
  }
  /** Room records are ranked by faults first, then elapsed time. */
  function saveDiffCompareRecord(previous:RecordEntry|undefined,incoming:RecordEntry|undefined):SaveRecordChangeKind {
    if(!previous&&!incoming)return 'unchanged';
    if(!previous)return 'added';
    if(!incoming)return 'removed';
    if(incoming.deaths<previous.deaths||incoming.deaths===previous.deaths&&incoming.seconds<previous.seconds){
      return 'improved';
    }
    if(incoming.deaths>previous.deaths||incoming.deaths===previous.deaths&&incoming.seconds>previous.seconds){
      return 'worsened';
    }
    return 'unchanged';
  }
  /**
   * Pure summary of the impact of replacing local progress with a portable save.
   * Does not modify either save and never calls localStorage.
   */
  export function compareSaves(current:Save,incoming:Save,roomCount:number):SaveProgressDelta {
    saveDiffValidate(current,roomCount);saveDiffValidate(incoming,roomCount);
    let gainedRecords=0,lostRecords=0,improvedRecords=0,worsenedRecords=0,unchangedRecords=0;
    const records:SaveRecordChange[]=[];
    for(let room=0;room<roomCount;room++){
      const previous=current.records[room],next=incoming.records[room];
      const kind=saveDiffCompareRecord(previous,next);
      if(kind==='added')gainedRecords++;
      else if(kind==='removed')lostRecords++;
      else if(kind==='improved')improvedRecords++;
      else if(kind==='worsened')worsenedRecords++;
      else unchangedRecords++;
      if(kind!=='unchanged')records.push({room,kind,
        ...(previous?{previous:{...previous}}:{}),
        ...(next?{incoming:{...next}}:{})});
    }
    const campaign=saveDiffCompareRecord(current.campaign,incoming.campaign);
    const toggledPreferences=['muted','music','reduced','contrast'].filter(key=>
      current[key as keyof Save]!==incoming[key as keyof Save]);
    const currentUnlockedRooms=current.unlocked+1,incomingUnlockedRooms=incoming.unlocked+1;
    const unlockDifference=incomingUnlockedRooms-currentUnlockedRooms;
    return {
      currentUnlockedRooms,incomingUnlockedRooms,unlockDifference,
      gainedRecords,lostRecords,improvedRecords,worsenedRecords,unchangedRecords,
      campaign,toggledPreferences,records,
      losesProgress:unlockDifference<0||lostRecords>0||worsenedRecords>0||
        campaign==='removed'||campaign==='worsened',
      gainsProgress:unlockDifference>0||gainedRecords>0||improvedRecords>0||
        campaign==='added'||campaign==='improved'
    };
  }
  export function formatSaveImportConfirmation(current:Save,incoming:Save,roomCount=rooms.length):string {
    const delta=compareSaves(current,incoming,roomCount);
    const formatSigned=(number:number)=>number>0?`+${number}`:String(number);
    const lines=[
      'Replace the current local ShiftVerse save with the selected backup?',
      '',
      `Rooms unlocked: ${delta.currentUnlockedRooms} → ${delta.incomingUnlockedRooms} (${formatSigned(delta.unlockDifference)})`,
      `Room records: ${delta.gainedRecords} new, ${delta.improvedRecords} improved, ${delta.lostRecords} lost, ${delta.worsenedRecords} worsened`,
      `Best full campaign: ${delta.campaign}`
    ];
    if(delta.toggledPreferences.length){
      lines.push(`Preferences changing: ${delta.toggledPreferences.join(', ')}`);
    }
    if(delta.losesProgress){
      lines.push('', 'WARNING: This import would lose or worsen some existing records or unlocks.');
    }
    if(!delta.gainsProgress&&!delta.losesProgress&&delta.toggledPreferences.length===0){
      lines.push('', 'The backup has the same progression and preferences.');
    }
    lines.push('', 'Importing replaces local progress. Export your current progress first if you may want to restore it.');
    return lines.join('\n');
  }
}
