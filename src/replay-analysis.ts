namespace SV {
  export type ReplayMetrics = {
    frames: number;
    seconds: number;
    compressedRuns: number;
    compressionRatio: number;
    movingFrames: number;
    leftFrames: number;
    rightFrames: number;
    opposedFrames: number;
    jumpHeldFrames: number;
    jumpPresses: number;
    shiftHeldFrames: number;
    shiftPresses: number;
    echoHeldFrames: number;
    echoPresses: number;
    directRealityRequests: number;
    directionReversals: number;
    neutralFrames: number;
    longestNeutralFrames: number;
    longestHeldDirection: number;
  };

  /** Metrics describe requested inputs, never pretend to represent outcomes. */
  export function analyzeReplay(tape:ReplayTape):ReplayMetrics {
    const checked=parseReplay(JSON.stringify(tape),100);
    let movingFrames=0,leftFrames=0,rightFrames=0,opposedFrames=0;
    let jumpHeldFrames=0,jumpPresses=0,shiftHeldFrames=0,shiftPresses=0;
    let echoHeldFrames=0,echoPresses=0,directRealityRequests=0;
    let directionReversals=0,neutralFrames=0,longestNeutralFrames=0;
    let neutralStreak=0,longestHeldDirection=0,heldDirectionStreak=0;
    let lastDirection=0,lastNonzeroDirection=0;
    let wasJump=false,wasShift=false,wasEcho=false,previousDirect=-1;
    for(const [bits,count] of checked.runs){
      const left=!!(bits&1),right=!!(bits&2),jump=!!(bits&4);
      const shift=!!(bits&8),echo=!!(bits&16),direct=!!(bits&32);
      const direction=Number(right)-Number(left);
      if(left)leftFrames+=count;
      if(right)rightFrames+=count;
      if(left&&right)opposedFrames+=count;
      if(direction)movingFrames+=count;
      if(jump)jumpHeldFrames+=count;
      if(shift)shiftHeldFrames+=count;
      if(echo)echoHeldFrames+=count;
      if(jump&&!wasJump)jumpPresses++;
      if(shift&&!wasShift)shiftPresses++;
      if(echo&&!wasEcho)echoPresses++;
      const selectedReality=direct?(bits>>6)&3:-1;
      if(selectedReality!==-1&&selectedReality!==previousDirect)directRealityRequests++;
      wasJump=jump;wasShift=shift;wasEcho=echo;previousDirect=selectedReality;
      if(direction===0){
        neutralFrames+=count;
        neutralStreak+=count;
        longestNeutralFrames=Math.max(longestNeutralFrames,neutralStreak);
        heldDirectionStreak=0;
      }else{
        neutralStreak=0;
        if(lastNonzeroDirection!==0&&direction!==lastNonzeroDirection)directionReversals++;
        lastNonzeroDirection=direction;
        heldDirectionStreak=direction===lastDirection?heldDirectionStreak+count:count;
        longestHeldDirection=Math.max(longestHeldDirection,heldDirectionStreak);
      }
      lastDirection=direction;
    }
    return {
      frames:checked.frameCount,seconds:checked.frameCount*STEP,
      compressedRuns:checked.runs.length,compressionRatio:checked.frameCount/checked.runs.length,
      movingFrames,leftFrames,rightFrames,opposedFrames,
      jumpHeldFrames,jumpPresses,shiftHeldFrames,shiftPresses,
      echoHeldFrames,echoPresses,directRealityRequests,directionReversals,
      neutralFrames,longestNeutralFrames,longestHeldDirection
    };
  }

  export type ReplayDifference = {
    identical:boolean;
    firstDifferentFrame:number|null;
    reason:'identical'|'input'|'duration';
    leftFrames:number;
    rightFrames:number;
    leftInput?:Input;
    rightInput?:Input;
  };
  /** Compare two run-length encodings without allocating expanded frame arrays. */
  export function compareReplayInputs(left:ReplayTape,right:ReplayTape):ReplayDifference {
    const a=parseReplay(JSON.stringify(left),100),b=parseReplay(JSON.stringify(right),100);
    let ai=0,bi=0,aRemaining=a.runs[0][1],bRemaining=b.runs[0][1],frame=1;
    const minimum=Math.min(a.frameCount,b.frameCount);
    while(frame<=minimum){
      const aBits=a.runs[ai][0],bBits=b.runs[bi][0];
      if(aBits!==bBits){
        return {identical:false,firstDifferentFrame:frame,reason:'input',
          leftFrames:a.frameCount,rightFrames:b.frameCount,
          leftInput:replayInput(aBits),rightInput:replayInput(bBits)};
      }
      const advance=Math.min(aRemaining,bRemaining,minimum-frame+1);
      frame+=advance;
      aRemaining-=advance;bRemaining-=advance;
      if(aRemaining===0&&frame<=a.frameCount){ai++;aRemaining=a.runs[ai]?.[1]??0;}
      if(bRemaining===0&&frame<=b.frameCount){bi++;bRemaining=b.runs[bi]?.[1]??0;}
    }
    if(a.frameCount!==b.frameCount){
      return {identical:false,firstDifferentFrame:minimum+1,reason:'duration',
        leftFrames:a.frameCount,rightFrames:b.frameCount};
    }
    return {identical:true,firstDifferentFrame:null,reason:'identical',
      leftFrames:a.frameCount,rightFrames:b.frameCount};
  }

  /** Produce a valid, rehashed smaller tape by simulating the requested prefix. */
  export function clipReplay(
    tape:ReplayTape,frames:number,roomCount:number,createGame:(level:number)=>ReplayState
  ):ReplayTape {
    const valid=parseReplay(JSON.stringify(tape),roomCount);
    if(!Number.isSafeInteger(frames)||frames<1||frames>valid.frameCount){
      throw new Error('Clip length must be between one frame and the recording length.');
    }
    const game=createGame(valid.startLevel),record=new ReplayRecorder(game);
    if(game.level!==valid.startLevel)throw new Error('Replay clip must begin in the recorded room.');
    let remaining=frames;
    for(const [bits,count] of valid.runs){
      for(let n=0;n<Math.min(count,remaining);n++)record.tick(game,replayInput(bits));
      remaining-=Math.min(count,remaining);
      if(remaining===0)break;
    }
    return record.finish(roomCount);
  }

  export function formatReplayMetrics(metrics:ReplayMetrics):string {
    const seconds=metrics.seconds.toFixed(2);
    const percent=(frames:number)=>`${(frames*100/metrics.frames).toFixed(1)}%`;
    return [
      `Duration: ${seconds}s (${metrics.frames} fixed simulation frames)`,
      `Compressed input runs: ${metrics.compressedRuns} (${metrics.compressionRatio.toFixed(2)} frames/run)`,
      `Movement: ${percent(metrics.movingFrames)} active (${percent(metrics.leftFrames)} left, ${percent(metrics.rightFrames)} right)`,
      `Opposing inputs: ${percent(metrics.opposedFrames)}`,
      `Jump: ${metrics.jumpPresses} presses, ${percent(metrics.jumpHeldFrames)} held frames`,
      `Shift: ${metrics.shiftPresses} presses, ${metrics.directRealityRequests} direct reality requests`,
      `Echo: ${metrics.echoPresses} presses`,
      `Direction reversals: ${metrics.directionReversals}`,
      `Longest neutral interval: ${(metrics.longestNeutralFrames*STEP).toFixed(2)}s`
    ].join('\n');
  }
}
