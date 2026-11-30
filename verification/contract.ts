// Local-only compilation contract when a checked-out ShiftVerse engine is absent.
// The distributable tests compile against the real src/engine.ts when installed.
namespace SV {
  export type Reality=0|1|2;
  export type Rect={x:number;y:number;w:number;h:number};
  export type Solid=Rect&{mask?:number};
  export type Shard={x:number;y:number;reality:Reality};
  export type Machine=Rect&{axis:'x'|'y';distance:number;period:number;phase:number;kind:'laser'|'platform'};
  export type Relay={x:number;y:number;reality:Reality;id:string};
  export type Gate=Rect&{relay:string};
  export type Plate=Rect&{id:string;reality:Reality};
  export type Echo={body:Rect;reality:Reality};
  export type Room={name:string;hint:string;spawn:{x:number;y:number};exit:Rect;solids:Solid[];shards:Shard[];machines:Machine[];hazards:Solid[];relays?:Relay[];gates?:Gate[];plates?:Plate[]};
  export type RecordEntry={seconds:number;deaths:number;shifts:number};
  export type CampaignRecord=RecordEntry&{rooms:number};
  export type RoomResult={level:number;seconds:number;deaths:number;shifts:number};
  export type Save={campaign?:CampaignRecord;unlocked:number;muted:boolean;reduced:boolean;music:boolean;contrast:boolean;records:Record<string,RecordEntry>};
  export type Input={left?:boolean;right?:boolean;jump?:boolean;shift?:boolean;echo?:boolean;reality?:Reality};
  export const W=960,H=540,STEP=1/120;
  export const rooms:Room[]=[];
}
