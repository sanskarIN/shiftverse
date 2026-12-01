namespace SV {
  export type WorkshopUIOptions={
    getMode:()=>string;
    createGame:(index:number)=>WorkshopSimulationState;
    campaignSize:number;
    confirm?:(message:string)=>boolean;
    storage?:Pick<Storage,'getItem'|'setItem'|'removeItem'>;
  };
  export type WorkshopUIController={
    readonly open:boolean;
    readonly dirty:boolean;
    readonly project:WorkshopProject;
    show():void;
    hide():void;
    dispose():void;
  };
  const WORKSHOP_STORAGE_KEY='shiftverse-workshop-v1';
  const WORKSHOP_CSS=`
    .sv-workshop{margin:12px 0;padding:8px 12px;border:1px solid #3a7582;border-radius:10px;
      background:#061525;color:#deedfa;font:13px/1.45 system-ui,sans-serif}
    .sv-workshop summary{cursor:pointer;font-weight:700;color:#9df3ff}
    .sv-workshop *{box-sizing:border-box}
    .sv-workshop button,.sv-workshop select,.sv-workshop input,.sv-workshop textarea{
      color:#e5f3ff;background:#15253a;border:1px solid #47677d;border-radius:6px;
      padding:7px 9px;font:inherit;min-height:34px}
    .sv-workshop button{cursor:pointer}
    .sv-workshop button:hover,.sv-workshop button:focus-visible,.sv-workshop input:focus-visible,
    .sv-workshop select:focus-visible,.sv-workshop textarea:focus-visible{outline:2px solid #a6f4ff;outline-offset:1px}
    .sv-workshop button:disabled{cursor:not-allowed;opacity:.5}
    .sv-workshop label{display:grid;gap:3px;min-width:85px}
    .sv-workshop input[type=file]{display:none}
    .sv-workshop input[type=number]{width:92px}
    .sv-workshop .svw-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px;margin:8px 0}
    .sv-workshop .svw-card{padding:10px;border:1px solid #304f64;border-radius:9px;background:#0a1c30}
    .sv-workshop .svw-columns{display:grid;grid-template-columns:minmax(0,2fr) minmax(220px,1fr);gap:12px}
    .sv-workshop #svw-canvas{width:100%;height:auto;max-height:70vh;aspect-ratio:16/9;display:block;
      background:#000;border:1px solid #3c6174;border-radius:7px;touch-action:manipulation}
    .sv-workshop #svw-canvas:focus-visible{outline:3px solid #96f4ff}
    .sv-workshop .svw-object-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:4px;
      max-height:195px;overflow:auto}
    .sv-workshop .svw-object-list button{text-align:left;font-size:11px;min-height:38px}
    .sv-workshop .svw-object-list button[aria-pressed=true]{border-color:#a6f4ff;background:#204b57}
    .sv-workshop .svw-property-grid{display:flex;flex-wrap:wrap;gap:7px}
    .sv-workshop .svw-warning{color:#ffd6a0}
    .sv-workshop .svw-error{color:#ff9f9f}
    .sv-workshop .svw-success{color:#9dffcf}
    .sv-workshop .svw-summary{font-size:12px;color:#c1cfe0}
    .sv-workshop .svw-status{min-height:20px;margin:8px 0}
    .sv-workshop #svw-map-desc{font-size:12px;color:#b2c6da;margin-top:5px}
    .sv-workshop .svw-help{font-size:12px;color:#b2c6da}
    .sv-workshop .svw-toolbar button[aria-pressed=true]{background:#245365;border-color:#acfdff}
    .sv-workshop .svw-room-header{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .sv-workshop #svw-audit{max-height:190px;overflow:auto;white-space:pre-wrap;color:#c6d6e5}
    .sv-workshop [hidden]{display:none!important}
    @media(max-width:740px){.sv-workshop .svw-columns{grid-template-columns:1fr}
       .sv-workshop button,.sv-workshop select{min-height:42px}.sv-workshop .svw-row{gap:5px}}
    @media(prefers-reduced-motion:reduce){.sv-workshop *{scroll-behavior:auto!important;transition:none!important}}
  `;
  const WORKSHOP_TEMPLATE=`
    <div class="svw-row"><strong>Local Puzzle Workshop</strong><span class="svw-summary">Optional editor · your official campaign and saves are separate</span></div>
    <div class="svw-row" role="group" aria-label="Workshop project files">
      <button id="svw-new">New draft</button><button id="svw-export">Export .json</button>
      <button id="svw-import">Import .json</button><button id="svw-save">Save this device</button>
      <button id="svw-undo">Undo</button><button id="svw-redo">Redo</button>
      <button id="svw-compare">Compare saved draft</button><button id="svw-patch">Export change patch</button><button id="svw-diagnostics">Analyze room</button><button id="svw-gates">Inspect gate sequence</button><button id="svw-timing">Inspect scanner timing</button><button id="svw-fix-suggest">Review safe repairs</button>
      <input id="svw-file" type="file" accept=".json,application/json" aria-label="Import workshop project">
    </div>
    <div class="svw-row">
      <label>Project name<input id="svw-name" type="text" maxlength="100" autocomplete="off"></label>
      <label>Room<select id="svw-room"></select></label>
      <button id="svw-add-room">Add room</button><button id="svw-copy-room">Duplicate room</button>
      <button id="svw-remove-room">Delete room</button><label>Starter geometry<select id="svw-template"></select></label><button id="svw-use-template">Use starter in this room</button>
      <label>Reality<select id="svw-phase"><option value="0">Prime</option><option value="1">Inverse</option><option value="2">Chrono</option></select></label>
      <label>Room title<input id="svw-title" type="text" maxlength="100" autocomplete="off"></label>
      <label>Grid<select id="svw-grid"><option value="1">1px</option><option value="8">8px</option><option value="16" selected>16px</option><option value="24">24px</option><option value="32">32px</option></select></label>
      <label><input type="checkbox" id="svw-inactive" checked> Show other realities</label>
    </div>
    <div class="svw-row"><label style="flex:1 1 280px">Room clue<textarea id="svw-hint" rows="2" maxlength="1000"></textarea></label><button id="svw-set-meta">Apply room details</button></div>
    <div class="svw-columns">
      <div class="svw-card">
        <div class="svw-room-header"><strong id="svw-room-title">Room blueprint</strong><span id="svw-mode" class="svw-summary">Edit mode</span></div>
        <canvas id="svw-canvas" width="960" height="540" tabindex="0" aria-label="Interactive room blueprint; use the object list for a text alternative"></canvas>
        <p id="svw-map-desc" aria-live="off"></p>
        <div class="svw-row svw-toolbar" role="group" aria-label="Workshop map tool">
          <button id="svw-select-tool" aria-pressed="true">Select</button>
          <button id="svw-place-tool" aria-pressed="false">Place</button>
          <button id="svw-spawn-tool" aria-pressed="false">Move spawn</button>
          <button id="svw-exit-tool" aria-pressed="false">Move exit</button>
          <label>Object<select id="svw-layer"></select></label>
          <button id="svw-add-object">Add object</button>
        </div>
        <div class="svw-row">
          <label>Challenge<select id="svw-challenge"></select></label><button id="svw-play">Playtest</button><button id="svw-pause" disabled>Pause</button>
          <button id="svw-restart" disabled>Restart</button><button id="svw-stop" disabled>Stop</button>
          <span id="svw-play-stats" class="svw-summary"></span>
          <button id="svw-observation-report">Playtest insights</button>
          <button id="svw-observation-export">Export playtest observations</button>
        </div>
        <details class="svw-card" id="svw-guidance-panel"><summary>Optional instructional cue planner</summary>
          <p class="svw-help">Review contextual cues for the selected draft room. This is a local authoring preview, not a walkthrough or a claim of puzzle solvability. No live gameplay controls are interrupted.</p>
          <div class="svw-row"><label>Mode<select id="svw-guidance-mode"><option value="gentle">Gentle</option><option value="guided">Guided</option><option value="off">Off</option></select></label>
            <label>Preview event<select id="svw-guidance-trigger"><option value="entry">Room entry</option><option value="first-shift">First shift</option><option value="first-inverse">Inverse</option><option value="first-chrono">Chrono</option><option value="first-jump">Jump</option><option value="blocked-shift">Blocked shift</option><option value="first-collect">Collect</option><option value="first-relay">Relay</option><option value="first-echo">Echo</option><option value="first-fault">Fault</option><option value="idle">Idle</option><option value="all-objectives">Objectives complete</option><option value="exit-won">Room completed</option></select></label>
            <button id="svw-guidance-generate">Create cues for selected room</button><button id="svw-guidance-review">Review cues</button>
            <button id="svw-guidance-preview">Preview selected event</button></div>
          <div class="svw-row"><button id="svw-guidance-export">Export cues as JSON</button><button id="svw-guidance-import">Import cue file</button><input id="svw-guidance-file" type="file" accept=".json,application/json" aria-label="Import workshop instructional cues"></div>
          <pre id="svw-guidance-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-feedback-panel"><summary>Private playtester feedback and triage</summary>
          <p class="svw-help">Capture observations locally without accounts, analytics, or remote posts. Feedback may include personal details you type; review it before sharing. If you edit room geometry, start a fresh board for the new revision.</p>
          <div class="svw-row"><label>Kind<select id="svw-feedback-kind"><option value="confusion">Confusing puzzle</option><option value="defect">Defect</option><option value="accessibility">Accessibility</option><option value="balance">Difficulty balance</option><option value="suggestion">Suggestion</option><option value="praise">Positive feedback</option></select></label>
            <label>Priority<select id="svw-feedback-priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="blocking">Blocks completion</option></select></label>
            <label>Summary<input id="svw-feedback-title" maxlength="120" placeholder="What happened, not a conclusion"></label>
            <button id="svw-feedback-add">Add observation</button></div>
          <label>Details (optional)<textarea id="svw-feedback-details" maxlength="1200" rows="2" placeholder="Reproduction steps and expected vs. observed result"></textarea></label>
          <div class="svw-row"><label>Review ID<input id="svw-feedback-id" maxlength="15" placeholder="fb-1"></label>
            <label>Review status<select id="svw-feedback-status"><option value="new">New</option><option value="reviewing">Reviewing</option><option value="addressed">Addressed</option><option value="deferred">Deferred</option><option value="not-reproducible">Not reproduced</option></select></label>
            <label>Resolution (if addressed)<input id="svw-feedback-resolution" maxlength="500" placeholder="Evidence for closure"></label>
            <button id="svw-feedback-update">Record manual review</button></div>
          <div class="svw-row"><button id="svw-feedback-report">Summarize reports</button><button id="svw-feedback-export">Export private board</button>
            <button id="svw-feedback-anonymous">Export anonymized counts</button><button id="svw-feedback-import">Import board</button>
            <input id="svw-feedback-file" type="file" accept=".json,application/json" aria-label="Import playtester feedback">
            <button id="svw-feedback-reset">Start new feedback board</button></div>
          <pre id="svw-feedback-report-text" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-review-panel"><summary>Offline proposal review queue</summary>
          <p class="svw-help">Bundle a local draft difference for review. Record schema and geometry checks, decisions, and comments before applying. This is not a GitHub PR or remote approval. All changes remain local until you manually publish them.</p>
          <div class="svw-row"><label>Proposal title<input id="svw-review-title" maxlength="120" value="Refine puzzle draft"></label>
            <label>Creator<input id="svw-review-creator" maxlength="100" value="Workshop author"></label>
            <label>Reason<input id="svw-review-reason" maxlength="300" value="Review the latest local room changes."></label>
            <button id="svw-review-propose">Propose changes since baseline</button></div>
          <div class="svw-row"><label>Proposal ID<input id="svw-review-id" maxlength="24" placeholder="proposal-1"></label>
            <label>Decision<select id="svw-review-state"><option value="proposed">Submit for review</option><option value="changes-requested">Request changes</option><option value="approved">Approve locally</option><option value="rejected">Reject</option><option value="draft">Return to draft</option></select></label>
            <label>Reviewer<input id="svw-review-reviewer" maxlength="100" value="Human reviewer"></label>
            <label>Review note<input id="svw-review-note" maxlength="500" placeholder="Observed rationale"></label>
            <button id="svw-review-decision">Record decision</button></div>
          <div class="svw-row"><label>Check<select id="svw-review-check"><option value="schema">Schema</option><option value="geometry">Geometry</option><option value="replay">Verified replay</option><option value="keyboard">Keyboard</option><option value="touch">Touch</option><option value="reduced-motion">Reduced motion</option><option value="high-contrast">High contrast</option><option value="performance">Performance</option><option value="credits">Credits</option><option value="licensing">Licensing</option></select></label>
            <label>Status<select id="svw-review-result"><option value="not-run">Not checked</option><option value="pass">Pass</option><option value="fail">Fail</option></select></label>
            <button id="svw-review-check-set">Record check with review note</button></div>
          <div class="svw-row"><button id="svw-review-preview">Preview merge</button><button id="svw-review-apply">Apply approved patch after confirmation</button>
            <button id="svw-review-report">Summarize</button><button id="svw-review-export">Export queue</button><button id="svw-review-import">Import queue</button>
            <input id="svw-review-file" type="file" accept=".json,application/json" aria-label="Import offline review queue"></div>
          <pre id="svw-review-report-text" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-controls-panel"><summary>Alternative workshop keyboard layouts</summary>
          <p class="svw-help">Choose secondary keys for the optional sandbox. These bindings do not change the official campaign. Original keyboard and touch controls remain available as fallbacks.</p>
          <div class="svw-row"><label>Preset<select id="svw-controls-preset"><option value="standard">Standard</option><option value="one-handed">One-handed alternative</option><option value="arrow-centric">Arrow-centric</option><option value="compact">Compact ZXCV</option></select></label>
            <button id="svw-controls-load">Load preset</button>
            <label>Action<select id="svw-controls-action"><option value="left">Move left</option><option value="right">Move right</option><option value="jump">Jump</option><option value="shift">Shift reality</option><option value="echo">Echo</option><option value="prime">Prime</option><option value="inverse">Inverse</option><option value="chrono">Chrono</option></select></label>
            <label>KeyboardEvent.code<input id="svw-controls-code" maxlength="12" placeholder="KeyQ"></label>
            <button id="svw-controls-bind">Add secondary binding</button></div>
          <div class="svw-row"><button id="svw-controls-report">Show mappings</button><button id="svw-controls-export">Export profile</button>
            <button id="svw-controls-import">Import profile</button><input id="svw-controls-file" type="file" accept=".json,application/json" aria-label="Import alternative workshop controls"></div>
          <pre id="svw-controls-report-text" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-tuning-panel"><summary>Recorded-route parameter tuning</summary>
          <p class="svw-help">Compare bounded geometry variants using the same observed input sequence. This tests a specific recording only; it cannot prove that a room is balanced or universally solvable. Work runs in small user-initiated batches.</p>
          <div class="svw-row"><label>Parameter<select id="svw-tuning-parameter"><option value="laser-period">Laser period multiplier</option><option value="laser-distance">Laser travel multiplier</option><option value="platform-period">Platform period multiplier</option><option value="platform-distance">Platform travel multiplier</option><option value="hazard-offset">Hazard X offset</option><option value="shard-offset">Fragment X offset</option></select></label>
            <label>Object index<input id="svw-tuning-index" type="number" min="0" max="239" value="0"></label>
            <label>Variants (comma-separated)<input id="svw-tuning-steps" maxlength="90" value="0.75,1,1.25"></label>
            <button id="svw-tuning-start">Compare on last playtest</button><button id="svw-tuning-next">Simulate next 240 frames</button></div>
          <div class="svw-row"><button id="svw-tuning-preview">Preview recorded best variant</button><button id="svw-tuning-apply">Apply reviewed variant to draft</button>
            <button id="svw-tuning-export">Export comparison</button></div>
          <pre id="svw-tuning-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-divergence-panel"><summary>Deterministic before/after replay comparison</summary>
          <p class="svw-help">Replay the last workshop recording through the current draft and the saved baseline. Compare position, reality, goals, gates, faults, and events at fixed simulation frames. Changes are observations, not evidence of a defect by themselves.</p>
          <div class="svw-row"><label>Coordinate tolerance<input id="svw-divergence-tolerance" type="number" min="0" max="10" step="0.001" value="0.001"></label>
            <label>Checkpoint interval<input id="svw-divergence-checkpoint" type="number" min="1" max="1200" value="120"></label>
            <label><input id="svw-divergence-stop" type="checkbox"> Stop on first difference</label>
            <button id="svw-divergence-start">Start A/B simulation</button><button id="svw-divergence-next">Compare 240 more frames</button>
            <button id="svw-divergence-export">Export divergence report</button></div>
          <pre id="svw-divergence-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-locales-panel"><summary>Translator-owned puzzle text</summary>
          <p class="svw-help">Author optional translated text for this draft. No automatic translation is performed. Untranslated fields fall back to English; this preview does not modify the official campaign or confirm that any translation has been reviewed.</p>
          <div class="svw-row"><label>Language<select id="svw-locale-language"><option value="hi">हिन्दी · Hindi</option><option value="es">Español</option><option value="fr">Français</option><option value="de">Deutsch</option><option value="pt-BR">Português (Brasil)</option><option value="ja">日本語</option><option value="ko">한국어</option><option value="ar">العربية</option></select></label>
            <label>Field<select id="svw-locale-field"><option value="roomTitle">Room title</option><option value="roomName">Room name</option><option value="hint">Clue</option><option value="objective">Objective</option><option value="story">Story</option><option value="controlHint">Controls</option></select></label>
            <label>Credited translator<input id="svw-locale-author" maxlength="100" value="Human translator"></label>
            <button id="svw-locale-preview">Preview language</button><button id="svw-locale-complete">Mark fully translated language reviewed</button></div>
          <label>Translated copy<textarea id="svw-locale-text" rows="3" maxlength="1400" placeholder="Write the translation yourself"></textarea></label>
          <div class="svw-row"><button id="svw-locale-set">Save translated field</button><button id="svw-locale-remove">Restore English fallback</button>
            <button id="svw-locale-export">Export translations</button><button id="svw-locale-import">Import translations</button>
            <input id="svw-locale-file" type="file" accept=".json,application/json" aria-label="Import puzzle translations">
            <button id="svw-locale-reset">Start new translation catalog</button></div>
          <pre id="svw-locale-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-notes-panel"><summary>Frame-linked human playtest notes</summary>
          <p class="svw-help">Attach private notes to a completed or stopped Workshop observation. Notes are bound to that exact input recording. They are not automatically submitted, shared, or proof of a bug.</p>
          <div class="svw-row"><label>Review kind<select id="svw-note-kind"><option value="confusion">Player confusion</option><option value="physics">Physics</option><option value="input">Input</option><option value="visual">Visual</option><option value="accessibility">Accessibility</option><option value="idea">Suggestion</option><option value="verified">Personally verified</option></select></label>
            <label>Start frame<input id="svw-note-start" type="number" min="0" value="0"></label>
            <label>End frame<input id="svw-note-end" type="number" min="0" value="0"></label>
            <label>Credited author<input id="svw-note-author" maxlength="100" value="Playtester"></label></div>
          <div class="svw-row"><label>Short title<input id="svw-note-title" maxlength="120" placeholder="Observed behavior"></label>
            <label>Tags (comma separated)<input id="svw-note-tags" maxlength="200" placeholder="pacing, accessibility"></label>
            <button id="svw-note-create">Add frame note</button></div>
          <label>Observed detail<textarea id="svw-note-body" rows="2" maxlength="2000" placeholder="What you witnessed, not an assumed fix"></textarea></label>
          <div class="svw-row"><label>Review ID<input id="svw-note-id" maxlength="15" placeholder="note-1"></label>
            <label>Review state<select id="svw-note-state"><option value="open">Open</option><option value="reviewing">Reviewing</option><option value="addressed">Addressed</option><option value="wont-fix">Will not change</option></select></label>
            <label>Resolution<input id="svw-note-resolution" maxlength="1000" placeholder="Evidence for closure"></label>
            <button id="svw-note-review">Record human review</button></div>
          <div class="svw-row"><button id="svw-note-summary">Review notebook</button><button id="svw-note-export">Export private notebook</button>
            <button id="svw-note-import">Import for this recording</button><input id="svw-note-file" type="file" accept=".json,application/json" aria-label="Import frame review notebook">
            <button id="svw-note-new">Start empty notebook</button></div>
          <pre id="svw-note-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-evidence-panel"><summary>Local engineering evidence archive</summary>
          <p class="svw-help">Bundle selected regression cases, benchmarks, risk reviews, observed routes and authored story drafts with their review provenance. Everything stays local unless you explicitly export it. Imported archives never replace the project or official game progress.</p>
          <div class="svw-row"><label>Artifact type<select id="svw-evidence-kind"><option value="regressions">Regression suite</option>
              <option value="benchmark">Performance report</option><option value="risk">Hazard review</option>
              <option value="story">Story draft</option><option value="observation">Recorded playtest</option></select></label>
            <label>Credited author<input id="svw-evidence-author" maxlength="100" value="Playtest author"></label>
            <button id="svw-evidence-add">Attach local artifact</button>
            <button id="svw-evidence-audit">Audit archive</button></div>
          <div class="svw-row"><label>Artifact ID<input id="svw-evidence-id" placeholder="evidence-1" maxlength="60"></label>
            <label>Human review note<input id="svw-evidence-review-note" maxlength="1000" placeholder="What did you actually verify?"></label>
            <button id="svw-evidence-review">Record review</button><button id="svw-evidence-discard">Discard artifact</button></div>
          <div class="svw-row"><button id="svw-evidence-export">Export archive</button>
            <button id="svw-evidence-import">Import archive</button>
            <input id="svw-evidence-file" type="file" accept=".json,application/json" aria-label="Import local evidence bundle">
            <button id="svw-evidence-new">Create empty archive</button></div>
          <pre id="svw-evidence-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-benchmark-panel"><summary>Fixed-step simulation performance benchmark</summary>
          <p class="svw-help">Repeat a recorded room run in detached instances, measure simulation step latency and verify sampled state. This is not a rendering FPS benchmark. Results are device-dependent and should be compared only under similar conditions.</p>
          <div class="svw-row"><label>Repeat runs<input id="svw-benchmark-repeats" type="number" min="1" max="12" value="3"></label>
            <label>Sample every N steps<input id="svw-benchmark-stride" type="number" min="1" max="240" value="1"></label>
            <label>Step budget (ms)<input id="svw-benchmark-budget" type="number" min="0.1" max="1000" step="0.1" value="8.3"></label></div>
          <div class="svw-row"><button id="svw-benchmark-run">Benchmark recorded inputs</button>
            <button id="svw-benchmark-stop">Cancel timing</button><button id="svw-benchmark-export">Export local metrics</button>
            <button id="svw-benchmark-baseline">Compare with prior report</button>
            <input id="svw-benchmark-file" type="file" accept=".json,application/json" aria-label="Import prior performance report"></div>
          <pre id="svw-benchmark-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-story-panel"><summary>Room transmissions and captioned narrative</summary>
          <p class="svw-help">Author original, non-blocking story transmissions with explicit triggers, reviewable dependencies and captions. The draft is optional, does not change the base game, and is not automatically inserted into official campaign dialogue.</p>
          <div class="svw-row"><label>Credited story author<input id="svw-story-author" maxlength="100" value="Creator"></label>
            <button id="svw-story-generate">Generate editable structure</button>
            <button id="svw-story-review">Review narrative</button>
            <button id="svw-story-preview">Preview recorded events</button></div>
          <label>Story document (local JSON)<textarea id="svw-story-json" rows="6" spellcheck="false" aria-label="Editable room story document"></textarea></label>
          <div class="svw-row"><button id="svw-story-export">Export narrative</button>
            <button id="svw-story-import">Import narrative</button><input id="svw-story-file" type="file" accept=".json,application/json" aria-label="Import room narrative">
          </div><pre id="svw-story-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-pacing-panel"><summary>Observed puzzle pacing review</summary>
          <p class="svw-help">Inspect real recorded input frames for objective gaps, repeated blocked shifts, fault clusters and periods without input. These clues are not proof that a puzzle is confusing or impossible. Comparisons require recordings of the same authored room.</p>
          <div class="svw-row"><label>Idle review threshold (frames)<input id="svw-pacing-idle" type="number" min="30" max="7200" value="120"></label>
            <label>Objective gap threshold<input id="svw-pacing-gap" type="number" min="60" max="100000" value="1440"></label>
            <button id="svw-pacing-run">Analyze last playtest</button><button id="svw-pacing-export">Export pacing report</button></div>
          <div class="svw-row"><button id="svw-pacing-compare">Compare with prior report</button>
            <input id="svw-pacing-file" type="file" accept=".json,application/json" aria-label="Import earlier Workshop pacing report"></div>
          <pre id="svw-pacing-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-input-audit-panel"><summary>Observed input and control-usage review</summary>
          <p class="svw-help">Check contradictory directions, held one-shot controls, simultaneous reality requests, and which mechanics were witnessed. The recording does not identify physical devices, so keyboard, touch, and gamepad parity still require real tests.</p>
          <div class="svw-row"><label>Long hold (frames)<input id="svw-input-hold" type="number" min="10" max="200000" value="120"></label>
            <label>Input sampling window<input id="svw-input-window" type="number" min="10" max="200000" value="600"></label>
            <button id="svw-input-run">Audit last playtest</button><button id="svw-input-export">Export input audit</button></div>
          <div class="svw-row"><button id="svw-input-compare">Compare with prior audit</button>
            <input id="svw-input-file" type="file" accept=".json,application/json" aria-label="Import earlier Workshop input audit"></div>
          <pre id="svw-input-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-risk-panel"><summary>Recorded-route hazard exposure</summary>
          <p class="svw-help">Replay a witnessed custom-room route against moving lasers, spikes and closed gates. Reports proximity intervals and diverging physics checkpoints; an exposure is not a guaranteed collision and does not prove the room is safe or unsafe.</p>
          <div class="svw-row"><label>Critical distance (px)<input id="svw-risk-critical" type="number" value="10" min="0" max="100"></label>
            <label>Near distance (px)<input id="svw-risk-near" type="number" value="30" min="0" max="200"></label>
            <label>Caution distance (px)<input id="svw-risk-caution" type="number" value="68" min="0" max="300"></label></div>
          <div class="svw-row"><label><input id="svw-risk-gates" type="checkbox" checked> Include closed gates</label>
            <label><input id="svw-risk-gaps" type="checkbox"> Include approximate floor gaps</label>
            <button id="svw-risk-run">Review recorded route</button>
            <button id="svw-risk-stop">Stop analysis</button>
            <button id="svw-risk-export">Export exposure report</button></div>
          <pre id="svw-risk-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-regression-panel"><summary>Verified room regression suite</summary>
          <p class="svw-help">Turn a witnessed local playtest into a repeatable acceptance case. The runner replays inputs on detached engine instances, checks exact room geometry and sampled checkpoints, and reports physics changes without changing saved progress. A passing run does not prove a room is universally solvable.</p>
          <div class="svw-row"><label>Case title<input id="svw-regression-title" maxlength="120" value="Recorded player route"></label>
            <button id="svw-regression-capture">Capture latest playtest</button>
            <button id="svw-regression-run">Run regression suite</button>
            <button id="svw-regression-cancel">Cancel checks</button></div>
          <div class="svw-row"><button id="svw-regression-export">Export suite</button>
            <button id="svw-regression-import">Import suite</button><input id="svw-regression-file" type="file" accept=".json,application/json" aria-label="Review regression suite from a JSON file">
            <button id="svw-regression-report-export">Export verification report</button>
            <button id="svw-regression-clear">Start empty suite</button></div>
          <pre id="svw-regression-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-motif-panel"><summary>Campaign puzzle variety review</summary>
          <p class="svw-help">Compare structural silhouettes and mechanics across your authored rooms. Similarity is neither plagiarism detection nor a quality or difficulty verdict; confirm with genuine playtests.</p>
          <div class="svw-row"><label>Sampling grid<input id="svw-motif-grid" type="number" min="12" max="96" value="24"></label>
            <label>Near-duplicate threshold<input id="svw-motif-threshold" type="number" min="0.6" max="0.99" step="0.01" value="0.86"></label>
            <button id="svw-motif-run">Review room variety</button><button id="svw-motif-export">Export survey</button></div>
          <pre id="svw-motif-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-reach-panel"><summary>Optimistic objective reachability</summary>
          <p class="svw-help">Inspect a conservative three-phase grid model with relay dependencies. This is deliberately NOT a physics solver. Vertical traversal is optimistic, machine timing is approximate, and results cannot prove a room is completable or impossible.</p>
          <div class="svw-row"><label>Grid resolution (pixels)<input id="svw-reach-cell" type="number" min="8" max="96" step="1" value="24"></label>
            <label>State budget<input id="svw-reach-budget" type="number" min="100" max="100000" step="100" value="50000"></label>
            <label><input id="svw-reach-hazards" type="checkbox" checked> Treat hazards as blocked</label>
            <label><input id="svw-reach-platforms" type="checkbox"> Treat moving platforms as static</label>
            <button id="svw-reach-run">Probe selected room</button><button id="svw-reach-export">Export local report</button></div>
          <pre id="svw-reach-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-stress-panel"><summary>Deterministic physics stress testing</summary>
          <p class="svw-help">Test bounded seeded inputs in an isolated copy of the selected room. Failed invariants can be replayed or reduced into short bug reproductions. A passing suite does not prove every route is safe or a puzzle is solvable.</p>
          <div class="svw-row"><label>Test seed<input id="svw-stress-seed" type="number" min="0" max="4294967295" value="2026"></label>
            <label>Cases<input id="svw-stress-cases" type="number" min="1" max="40" value="10"></label>
            <label>Frames per case<input id="svw-stress-frames" type="number" min="1" max="1200" value="360"></label>
            <button id="svw-stress-start">Start stress suite</button><button id="svw-stress-next">Run two more cases</button></div>
          <div class="svw-row"><button id="svw-stress-verify">Reproduce first failure</button>
            <button id="svw-stress-minimize">Reduce failure input</button>
            <button id="svw-stress-export">Export witnessed failure</button></div>
          <pre id="svw-stress-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-release-panel"><summary>Evidence-backed puzzle release review</summary>
          <p class="svw-help">No publishing actions occur here. Record only checks you actually performed. Structural checks cannot prove a room can be completed. Use an independently reproduced route and a human decision before any release.</p>
          <div class="svw-row"><label>Credited creator<input id="svw-release-author" maxlength="100" value="Unspecified author"></label>
            <label>License<input id="svw-release-license" maxlength="80" value="MIT"></label>
            <label>Source URL<input id="svw-release-source" maxlength="250" value=""></label>
            <label><input id="svw-release-assisted" type="checkbox" checked> Tool assistance used</label></div>
          <label>Accurate assistance disclosure<textarea id="svw-release-disclosure" maxlength="2000" rows="2">Workshop code and tools were used in development; review actual asset provenance and human contributions.</textarea></label>
          <label>Human review record<textarea id="svw-release-review" maxlength="500" rows="2" placeholder="After testing, describe the review performed (not a publishing command)"></textarea></label>
          <div class="svw-row"><button id="svw-release-update">Update credits in review</button>
            <label>Manual check<select id="svw-release-check"></select></label>
            <label>Result<select id="svw-release-result"><option value="not-run">Not run</option><option value="pass">Passed</option><option value="fail">Failed</option></select></label>
            <label>Observed result<input id="svw-release-note" maxlength="500" placeholder="Actual test conditions and finding"></label>
            <button id="svw-release-check-set">Record check</button></div>
          <div class="svw-row"><button id="svw-release-route">Add independently verified route</button>
            <button id="svw-release-audit">Run release review</button><button id="svw-release-export">Export review evidence</button>
            <button id="svw-release-import">Import review evidence</button><input id="svw-release-file" type="file" accept=".json,application/json" aria-label="Import release review evidence"></div>
          <pre id="svw-release-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-analytics-panel"><summary>Private local playtest analytics</summary>
          <p class="svw-help">Collect manually selected observations from one authored room. Compare before/after playtests, flag confusing mechanics, and export a private notebook. Runs are descriptive, not proof of a fair or solvable puzzle. No analytics are uploaded.</p>
          <div class="svw-row"><label>Group<select id="svw-analytics-group"><option value="before">Before change</option><option value="after">After change</option><option value="baseline">Baseline</option><option value="independent">Independent</option></select></label>
            <label>Note<input id="svw-analytics-note" maxlength="200" value="Local playtest"></label>
            <button id="svw-analytics-add">Add last playtest</button><button id="svw-analytics-view">Summarize runs</button>
            <button id="svw-analytics-compare">Compare before/after</button><button id="svw-analytics-new">New notebook</button></div>
          <div class="svw-row"><button id="svw-analytics-export">Export private notebook</button>
            <button id="svw-analytics-import">Import notebook</button>
            <input id="svw-analytics-file" type="file" accept=".json,application/json" aria-label="Import playtest notebook"></div>
          <pre id="svw-analytics-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-generate-panel"><summary>Seeded room designer · experimental</summary>
          <p class="svw-help">Generate deterministic, validated room drafts for playtesting. These are sketches, not proven solutions. Preview before replacing your selected room. Exporting a portfolio never modifies the current workshop.</p>
          <div class="svw-row"><label>Theme<select id="svw-generate-theme"><option value="fundamentals">Fundamentals</option><option value="inversion">Inversion</option><option value="chronostasis">Chronostasis</option><option value="phase-walls">Phase walls</option><option value="relay">Relays</option><option value="echo">Echo plates</option><option value="mixed">Mixed reality</option></select></label>
            <label>Seed<input id="svw-generate-seed" type="number" min="0" max="4294967295" value="2026"></label>
            <label>Difficulty<select id="svw-generate-difficulty"><option value="1">1 · tutorial</option><option value="2">2 · introductory</option><option value="3">3 · intermediate</option><option value="4">4 · complex</option><option value="5">5 · expert</option></select></label>
            <label>Scanner<select id="svw-generate-scanner"><option value="auto">Automatic</option><option value="yes">Include</option><option value="no">Exclude</option></select></label>
            <label>Lift<select id="svw-generate-platform"><option value="auto">Automatic</option><option value="yes">Include</option><option value="no">Exclude</option></select></label></div>
          <div class="svw-row"><button id="svw-generate-preview">Preview room design</button><button id="svw-generate-apply">Replace current room after review</button>
            <label>Portfolio size<input id="svw-generate-count" type="number" min="1" max="12" value="3"></label>
            <button id="svw-generate-export">Export separate portfolio</button></div>
          <pre id="svw-generate-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-group-panel"><summary>Group transforms and local stencils</summary>
          <p class="svw-help">Select objects with the map or object list, add them to your group, then preview an atomic transform or copy a portable stencil. Group members must belong to one room. Paste requires explicit approval and is undoable.</p>
          <div class="svw-row"><button id="svw-group-add">Add selected object</button><button id="svw-group-clear">Clear group</button>
            <button id="svw-group-copy">Copy as stencil</button><button id="svw-group-export">Export stencil</button>
            <button id="svw-group-import">Import stencil</button><input id="svw-group-file" type="file" accept=".json,application/json" aria-label="Import selected-object stencil"></div>
          <div class="svw-row"><label>Shift X<input id="svw-group-x" type="number" min="-960" max="960" value="8"></label>
            <label>Shift Y<input id="svw-group-y" type="number" min="-540" max="540" value="0"></label>
            <button id="svw-group-translate">Preview and move group</button><button id="svw-group-flipx">Mirror horizontally</button>
            <button id="svw-group-flipy">Mirror vertically</button><button id="svw-group-snap">Snap group to grid</button></div>
          <div class="svw-row"><label>Paste at X<input id="svw-group-px" type="number" min="0" max="960" value="300"></label>
            <label>Paste at Y<input id="svw-group-py" type="number" min="0" max="540" value="200"></label>
            <button id="svw-group-paste">Review stencil paste</button></div>
          <pre id="svw-group-report" class="svw-summary" role="status" aria-live="polite">Select an object, then choose Add selected object.</pre>
        </details>
        <details class="svw-card" id="svw-a11y-panel"><summary>Accessible room inventory</summary>
          <p class="svw-help">Explore geometry and objectives as text without depending on color. This is an inventory, not yet a full nonvisual way to complete puzzles.</p>
          <div class="svw-row"><button id="svw-a11y-review">Review accessibility cues</button>
            <button id="svw-a11y-open">Build text scene</button>
            <button id="svw-a11y-prev">Previous item</button><button id="svw-a11y-next">Next item</button>
            <label><input id="svw-a11y-visible" type="checkbox"> Active reality only</label></div>
          <p id="svw-a11y-focus" role="status" aria-live="polite" class="svw-summary"></p>
          <pre id="svw-a11y-report-text" class="svw-summary"></pre>
        </details>
        <pre id="svw-observation-text" class="svw-summary" hidden aria-label="Local playtest observations"></pre>
        <details class="svw-card" id="svw-scripts-panel"><summary>Scripted room tests (advanced)</summary>
          <p class="svw-help">Run a deterministic JSON input plan in a separate simulation. Passing checks do not guarantee the exit was reached.</p>
          <div class="svw-row"><button id="svw-script-example">Example plan</button><button id="svw-script-run">Run plan</button><button id="svw-script-export">Export plan</button></div>
          <label>Script JSON<textarea id="svw-script-json" spellcheck="false" rows="5" maxlength="98304"></textarea></label>
          <div class="svw-row"><button id="svw-route-start">Start bounded route search</button>
            <button id="svw-route-next">Try 5 more candidates</button>
            <button id="svw-route-export">Copy witnessed route into script editor</button></div>
          <pre id="svw-route-report" class="svw-summary" aria-live="polite"></pre>
          <pre id="svw-script-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <details class="svw-card" id="svw-debug-panel"><summary>Time-travel room debugging</summary>
          <p class="svw-help">Reconstruct the last local playtest with independent fixed-step simulation. Rewind, seek, inspect checkpoints, and export data without changing official progress. Long runs are limited to the first 2,400 frames.</p>
          <div class="svw-row"><button id="svw-debug-load">Reconstruct last playtest</button>
            <button id="svw-debug-back">Back 1</button><button id="svw-debug-next">Next 1</button>
            <label>Frame<input id="svw-debug-frame" type="number" min="0" max="2400" value="0"></label>
            <button id="svw-debug-seek">Go to frame</button><button id="svw-debug-checkpoint">Mark checkpoint</button>
            <button id="svw-debug-audit">Verify checkpoints</button><button id="svw-debug-export">Export timeline</button></div>
          <pre id="svw-debug-report" class="svw-summary" aria-live="polite"></pre>
        </details>
        <p class="svw-help">Editor: tap an object or choose it from the list. Place mode adds the chosen type. Playtest: A/D or arrows move, Space jumps, Shift cycles worlds, 1/2/3 chooses, E anchors an echo. Custom results never overwrite campaign saves.</p>
      </div>
      <div class="svw-card">
        <strong>Object inspector</strong><p id="svw-selection" class="svw-summary">Nothing selected</p>
        <div class="svw-row"><button id="svw-duplicate" disabled>Duplicate</button>
          <button id="svw-delete" disabled>Delete</button></div>
        <div class="svw-row"><button id="svw-left">←</button><button id="svw-up">↑</button>
          <button id="svw-down">↓</button><button id="svw-right">→</button></div>
        <div id="svw-properties" class="svw-property-grid"></div>
        <div class="svw-row"><button id="svw-apply" disabled>Apply properties</button></div>
        <strong>Objects in this room</strong><div id="svw-object-list" class="svw-object-list" role="group" aria-label="Editable room objects"></div>
        <p id="svw-audit" class="svw-summary" aria-live="polite"></p>
      </div>
    </div>
    <details class="svw-card" id="svw-history-panel"><summary>Local draft snapshots · experimental version history</summary>
      <p class="svw-help">Snapshots and branches stay in memory until exported. Committing a snapshot does not save or publish your draft. A restore always asks for confirmation.</p>
      <div class="svw-row"><label>Revision note<input id="svw-rev-note" type="text" maxlength="250" value="Reviewed workshop edit"></label>
        <button id="svw-rev-commit">Capture snapshot</button>
        <label>Branch<select id="svw-rev-branch"></select></label><button id="svw-rev-new-branch">Create branch</button>
        <label>Revision<select id="svw-rev-select"></select></label></div>
      <div class="svw-row"><button id="svw-rev-preview">Preview restore</button><button id="svw-rev-restore">Restore reviewed snapshot</button>
        <button id="svw-rev-merge-preview">Preview branch merge</button>
        <button id="svw-rev-export">Export archive</button><button id="svw-rev-import">Import archive</button>
        <input id="svw-rev-file" type="file" accept=".json,application/json" aria-label="Import revision archive"></div>
      <pre id="svw-rev-summary" class="svw-summary" aria-live="polite"></pre>
    </details>
    <details class="svw-card" id="svw-pack-panel"><summary>Export or review a portable puzzle pack</summary>
      <p class="svw-help">A pack can contain authored rooms, challenge rules, and a scripted test. Exports are local files; importing never overwrites anything without confirmation. Verify creator credits and AI-assistance disclosure before publishing.</p>
      <div class="svw-row"><label>Creator name<input id="svw-pack-author" type="text" maxlength="100" value="Unspecified author"></label>
        <label>License<input id="svw-pack-license" type="text" maxlength="80" value="MIT"></label>
        <label><input id="svw-pack-assisted" type="checkbox" checked> This pack includes AI/tool assistance</label></div>
      <label>Accurate contribution disclosure<textarea id="svw-pack-disclosure" maxlength="1200" rows="3">Review and disclose actual AI/tool assistance before publishing.</textarea></label>
      <div class="svw-row"><button id="svw-pack-export">Export pack</button><button id="svw-pack-review">Review export</button>
        <label>Import handling<select id="svw-pack-strategy"><option value="append">Append rooms</option><option value="replace">Replace local draft</option></select></label>
        <button id="svw-pack-import">Review and import pack</button>
        <input id="svw-pack-file" type="file" accept=".json,application/json" aria-label="Import a puzzle pack"></div>
      <pre id="svw-pack-status" class="svw-summary" aria-live="polite"></pre>
    </details>
    <details class="svw-card" id="svw-paint-panel"><summary>Brush-paint walls and hazards · experimental</summary>
      <p class="svw-help">This is a scratch overlay. Paint stays separate from existing room geometry until you preview and approve the merge. Use keyboard-accessible controls below.</p>
      <div class="svw-row">
        <label>Paint grid<select id="svw-paint-grid"><option value="10">10 px</option><option value="12">12 px</option><option value="15" selected>15 px</option><option value="20">20 px</option><option value="30">30 px</option></select></label>
        <label>Brush<select id="svw-paint-brush"><option value="pencil">Draw line</option><option value="rectangle">Filled rectangle</option><option value="outline">Rectangle border</option><option value="ellipse">Ellipse</option><option value="fill">Flood fill</option><option value="eraser">Erase cell</option></select></label>
        <label>Layer<select id="svw-paint-layer"><option value="solids">Walls</option><option value="hazards">Hazards</option></select></label>
        <label>Reality mask<select id="svw-paint-mask"><option value="7">All realities</option><option value="1">Prime</option><option value="2">Inverse</option><option value="4">Chrono</option><option value="3">Prime + Inverse</option><option value="5">Prime + Chrono</option><option value="6">Inverse + Chrono</option></select></label>
        <label>Mirror<select id="svw-paint-mirror"><option value="none">None</option><option value="horizontal">Horizontal</option><option value="vertical">Vertical</option><option value="both">Both axes</option></select></label>
      </div>
      <canvas id="svw-paint-canvas" width="960" height="540" tabindex="0" aria-label="Scratch geometry brush canvas; use the text preview for a nonvisual description" style="display:block;width:100%;max-height:65vh;border:1px solid #4b7882;border-radius:5px;touch-action:none;background:#081a28"></canvas>
      <div class="svw-row"><button id="svw-paint-undo">Paint undo</button><button id="svw-paint-redo">Paint redo</button>
        <button id="svw-paint-clear">Clear paint</button><button id="svw-paint-preview">Preview merge</button>
        <button id="svw-paint-apply">Apply to draft</button><button id="svw-paint-export">Export paint</button>
        <button id="svw-paint-import">Import paint</button>
        <input id="svw-paint-file" type="file" accept=".json,application/json" aria-label="Import paint overlay">
      </div>
      <p id="svw-paint-summary" role="status" aria-live="polite" class="svw-summary"></p>
      <pre id="svw-paint-text" class="svw-summary" aria-label="Painted tiles shown as a text grid"></pre>
    </details>
    <p id="svw-status" class="svw-status" role="status" aria-live="polite"></p>
    <pre id="svw-diff" class="svw-summary" hidden aria-label="Workshop draft changes"></pre>
    <pre id="svw-diagnostic-detail" class="svw-summary" hidden aria-label="Detailed puzzle geometry diagnostics"></pre>
    <div class="svw-card" id="svw-fix-panel" hidden>
      <div class="svw-row"><label>Suggested repair<select id="svw-fix-select"></select></label>
        <button id="svw-fix-preview">Preview</button><button id="svw-fix-apply">Apply approved repair</button>
        <button id="svw-fix-reject">Reject</button></div>
      <pre id="svw-fix-detail" class="svw-summary" aria-live="polite"></pre>
    </div>
  `;
  type WorkshopTool='select'|'place'|'spawn'|'exit';
  function workshopDownloadFile(data:string,name:string):void {
    const url=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=name;
    document.body.appendChild(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),1200);
  }
  function workshopNumberValue(input:HTMLInputElement):number {
    if(!input.value.trim())throw new Error('Numeric property cannot be empty.');
    const value=Number(input.value);
    if(!Number.isFinite(value))throw new Error('Numeric property must be finite.');
    return value;
  }
  function workshopSelectOption(value:string,label:string):HTMLOptionElement {
    const option=document.createElement('option');option.value=value;option.textContent=label;return option;
  }
  /** Attach a local-only custom-level editor when the canonical game is at menu. */
  export function installWorkshop(options:WorkshopUIOptions):WorkshopUIController {
    let source=options.storage;
    if(!source){try{source=window.localStorage;}catch{/* Local storage may be denied in embeds. */}}
    const parent=document.querySelector('.backup');
    if(!parent||!parent.parentElement)throw new Error('Workshop requires the ShiftVerse save panel anchor.');
    const css=document.createElement('style');css.textContent=WORKSHOP_CSS;
    css.dataset.module='shiftverse-workshop';document.head.appendChild(css);
    const details=document.createElement('details');details.className='sv-workshop';
    const summary=document.createElement('summary');summary.textContent='Create a custom puzzle · local Workshop (experimental)';
    details.appendChild(summary);
    const content=document.createElement('div');content.innerHTML=WORKSHOP_TEMPLATE;
    details.appendChild(content);
    parent.parentElement.insertBefore(details,parent.nextSibling);
    const $=<T extends HTMLElement>(id:string):T=>{
      const el=content.querySelector<T>(`#${id}`);
      if(!el)throw new Error(`Missing workshop interface control: ${id}`);
      return el;
    };
    const button=(id:string)=>$<HTMLButtonElement>(id);
    const value=(id:string)=>$<HTMLInputElement|HTMLSelectElement>(id).value;
    const confirm=options.confirm??(text=>window.confirm(text));
    let original:WorkshopProject;
    try{
      const raw=source?.getItem(WORKSHOP_STORAGE_KEY);
      original=raw?decodeWorkshop(raw):newWorkshopProject(Date.now());
    }catch{original=newWorkshopProject(Date.now());}
    const history=new WorkshopHistory(original);
    let baseline=cloneWorkshopProject(original);
    let roomId=original.rooms[0].id;
    let phase:Reality=0;
    let selected:WorkshopObjectRef|null=null;
    let tool:WorkshopTool='select';
    let grid=16,showInactive=true;
    let playtest:WorkshopSandbox|null=null;
    let challenge:WorkshopChallenge|null=null;
    let scriptRunner:WorkshopScriptRunner|null=null;
    let playObserver:WorkshopObservation|null=null;
    let lastObserved:WorkshopObservationRecord|null=null;
    let repairReview:WorkshopFixReviewSession|null=null;
    let repairSource='';
    let textNavigator:WorkshopTextNavigator|null=null;
    let painter=new WorkshopTilePainter(15);
    let painterRoom=roomId;
    let revisionLibrary=new WorkshopRevisionLibrary(history.project);
    let routeFinder:WorkshopRouteFinder|null=null;
    let debugTime:WorkshopTimeTravel|null=null;
    let groupRefs:WorkshopObjectRef[]=[];
    let groupStencil:WorkshopStencil|null=null;
    let generatedDraft:WorkshopGeneratedRoom|null=null;
    let generatedFrom='';
    let analyticsNotebook:WorkshopAnalyticsNotebook|null=null;
    let releaseEvidence:WorkshopReleaseEvidence=newWorkshopReleaseEvidence(history.project,Date.now());
    let stressSuite:WorkshopStressSuite|null=null;
    let stressRoom='';
    let stressWitness:WorkshopStressWitness|null=null;
    let guideDraft:WorkshopGuideDocument|null=null;
    let feedbackBoard=new WorkshopFeedbackBoard(history.project);
    let reviewQueue=new WorkshopReviewQueue();
    let tuningSession:WorkshopTuningSession|null=null;
    let tuningSource='';
    let divergenceSession:WorkshopDivergenceSession|null=null;
    let divergenceSource='';
    let localeCatalog=new WorkshopLocalizer(history.project);
    let input=new WorkshopInputDriver();
    const controlMapper=new WorkshopControlMapper();
    let raf=0,frameLast=0,accumulator=0;
    let disposed=false,renderCache:WorkshopScene|null=null;
    const liveRoom=()=>history.project.rooms.find(room=>room.id===roomId)??history.project.rooms[0];
    const status=(message:string,success=true)=>{
      const element=$('svw-status');element.textContent=message;
      element.classList.toggle('svw-error',!success);
      element.classList.toggle('svw-success',success);
    };
    const editing=()=>playtest===null;
    const auditCurrent=()=>{
      const room=liveRoom().room;
      const geometry=auditCampaign([room],{strictBounds:true,maxGeometry:WORKSHOP_MAX_OBJECTS});
      const warnings=geometry.issues.slice(0,5).map(i=>`${i.severity.toUpperCase()}: ${i.message}`);
      const content=geometry.errors?`${geometry.errors} errors, ${geometry.warnings} warnings`:
        geometry.warnings?`${geometry.warnings} warnings`:'No static geometry errors';
      $('svw-audit').textContent=[content,...warnings,'Static checks do not establish that a puzzle is solvable.'].join('\n');
    };
    const renderMap=()=>{
      const canvas=$<HTMLCanvasElement>('svw-canvas');
      const context=canvas.getContext('2d');if(!context)return;
      const current=liveRoom();
      const game=playtest?.game??null;
      const reality=(game?.reality??phase) as Reality;
      renderCache=buildWorkshopScene(current.room,reality,{roomId:current.id,showInactive,
        selected:editing()?selected:null,game});
      renderWorkshopScene(context,renderCache,{grid,contrast:document.documentElement.classList.contains('high-contrast')});
      canvas.setAttribute('aria-label',workshopCanvasAlt(renderCache));
      $('svw-map-desc').textContent=renderCache.description;
    };
    const renderProperties=()=>{
      const container=$('svw-properties');container.replaceChildren();
      const detail=$('svw-selection');
      if(!selected||selected.roomId!==roomId){
        selected=null;detail.textContent='Choose an object from the map or list.';
        button('svw-apply').disabled=true;button('svw-duplicate').disabled=true;
        button('svw-delete').disabled=true;return;
      }
      const current=history.project;
      let object:WorkshopObject;
      try{object=workshopObjectAt(current,selected);}catch{selected=null;renderProperties();return;}
      detail.textContent=workshopSelectionDescription(selected,current);
      const fieldOrder=['x','y','w','h','mask','reality','id','relay','kind','axis','distance','period','phase'];
      for(const field of fieldOrder){
        if(!(field in object))continue;
        const currentValue=(object as unknown as Record<string,unknown>)[field];
        const label=document.createElement('label');label.textContent=field;
        let control:HTMLInputElement|HTMLSelectElement;
        if(field==='reality'||field==='mask'||field==='axis'||field==='kind'){
          const select=document.createElement('select');
          if(field==='reality'){
            for(const [i,name] of ['Prime','Inverse','Chrono'].entries())select.append(workshopSelectOption(String(i),name));
          }else if(field==='mask'){
            select.append(workshopSelectOption('','Common (all 3)'));
            for(let i=1;i<=7;i++)select.append(workshopSelectOption(String(i),
              ['Prime','Inverse','Chrono'].filter((_,k)=>(i&(1<<k))!==0).join(' + ')));
          }else if(field==='axis'){
            select.append(workshopSelectOption('x','Horizontal'));select.append(workshopSelectOption('y','Vertical'));
          }else{
            select.append(workshopSelectOption('laser','Laser hazard'));select.append(workshopSelectOption('platform','Platform'));
          }
          select.value=currentValue===undefined?'':String(currentValue);
          control=select;
        }else{
          const input=document.createElement('input');
          input.type=typeof currentValue==='number'?'number':'text';
          input.value=String(currentValue);
          if(input.type==='number'){input.step=field==='period'||field==='phase'?'0.1':'1';input.min='-1000';input.max='1000';}
          else input.maxLength=48;
          control=input;
        }
        control.dataset.field=field;control.disabled=!editing();
        label.append(control);container.appendChild(label);
      }
      button('svw-apply').disabled=!editing();
      button('svw-duplicate').disabled=!editing();
      button('svw-delete').disabled=!editing();
    };
    const renderObjectList=()=>{
      const target=$('svw-object-list');target.replaceChildren();
      const room=liveRoom();
      for(const layer of workshopLayers()){
        const objects=(room.room[layer]??[]) as WorkshopObject[];
        objects.forEach((obj,index)=>{
          const control=document.createElement('button');control.type='button';
          control.textContent=`${layer} ${index+1} · ${Math.round(obj.x)},${Math.round(obj.y)}`;
          control.title=`${layer} ${index+1}`;
          control.setAttribute('aria-pressed',String(!!selected&&selected.layer===layer&&selected.index===index));
          control.onclick=()=>{if(!editing())return;selected={roomId:room.id,layer,index};
            renderProperties();renderObjectList();renderMap();};
          target.append(control);
        });
      }
      if(!target.children.length)target.textContent='No objects in this room.';

    };
    const renderRooms=()=>{
      const select=$<HTMLSelectElement>('svw-room');select.replaceChildren();
      const project=history.project;
      for(const [index,room] of project.rooms.entries())select.append(workshopSelectOption(room.id,`${index+1} · ${room.title}`));
      if(!project.rooms.some(r=>r.id===roomId))roomId=project.rooms[0].id;
      select.value=roomId;
      $<HTMLInputElement>('svw-name').value=project.name;
      $('svw-room-title').textContent=liveRoom().room.name;
      $<HTMLInputElement>('svw-title').value=liveRoom().room.name;
      $<HTMLTextAreaElement>('svw-hint').value=liveRoom().room.hint;
    };
    const renderButtons=()=>{
      const canEdit=editing();
      button('svw-undo').disabled=!canEdit||history.status.undo===0;
      button('svw-redo').disabled=!canEdit||history.status.redo===0;
      button('svw-remove-room').disabled=!canEdit||history.project.rooms.length===1;
      button('svw-add-room').disabled=!canEdit||history.project.rooms.length>=WORKSHOP_MAX_ROOMS;
      button('svw-copy-room').disabled=!canEdit||history.project.rooms.length>=WORKSHOP_MAX_ROOMS;
      for(const id of ['svw-challenge','svw-new','svw-import','svw-save','svw-export','svw-room','svw-name',
        'svw-compare','svw-patch','svw-fix-suggest','svw-title','svw-hint','svw-set-meta','svw-template','svw-use-template','svw-add-object','svw-layer','svw-select-tool','svw-place-tool','svw-spawn-tool',
        'svw-exit-tool','svw-grid','svw-inactive']){
        const element=$<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>(id);
        element.disabled=!canEdit;
      }
      for(const id of ['svw-fix-select','svw-fix-preview','svw-fix-apply','svw-fix-reject']){
        $<HTMLButtonElement|HTMLSelectElement>(id).disabled=!canEdit||!repairReview;
      }
      button('svw-script-run').disabled=!canEdit;
      button('svw-script-example').disabled=!canEdit;
      button('svw-script-export').disabled=!canEdit;
      $<HTMLTextAreaElement>('svw-script-json').disabled=!canEdit;
      button('svw-pause').disabled=!playtest||!!scriptRunner;
      button('svw-restart').disabled=!playtest;
      button('svw-stop').disabled=!playtest;
      button('svw-play').disabled=!!playtest;
      for(const t of ['select','place','spawn','exit'] as const){
        button(`svw-${t}-tool`).setAttribute('aria-pressed',String(tool===t));
      }
      $('svw-mode').textContent=playtest?challenge?.stage==='failed'?'Challenge failed':
        playtest.stage==='won'?'Puzzle completed':
        playtest.stage==='playing'?'Sandbox running':'Sandbox paused':
        history.status.dirty?'Unsaved changes':'Edit mode';
    };
    const renderAll=()=>{renderRooms();renderButtons();renderProperties();renderObjectList();auditCurrent();renderMap();};
    const persist=():boolean=>{
      try{source?.setItem(WORKSHOP_STORAGE_KEY,encodeWorkshop(history.project));
        if(!source)throw new Error('No storage available');
        history.markSaved();baseline=history.project;return true;
      }catch{return false;}
    };
    const activeRepair=()=>{
      if(!repairReview)return null;
      if(JSON.stringify(history.project)!==repairSource){
        repairReview=null;$('svw-fix-panel').hidden=true;
        status('Workshop changed since the repair review. Re-run suggestions.',false);
        return null;
      }
      const id=value('svw-fix-select');
      return repairReview.candidates.find(p=>p.id===id&&p.status==='candidate')??null;
    };
    const commit=(action:WorkshopEditAction):void=>{
      if(!editing()){status('Stop the sandbox before editing.',false);return;}
      try{const result=history.commit(action);
        if(result.changed){routeFinder=null;renderAll();status(`${result.summary}. Changes are local until saved or exported.`);}
        else status('Nothing changed.');
      }catch(error){status(error instanceof Error?error.message:'Unable to apply edit.',false);}
    };
    const createSelected=(layer:WorkshopLayer,x:number,y:number)=>{
      const preset=workshopObjectPreset(layer,phase);
      preset.x=workshopSnap(x,grid);preset.y=workshopSnap(y,grid);
      const room=liveRoom();
      if(layer==='relays'||layer==='plates'){
        const item=preset as Relay|Plate;
        const ids=new Set([...(room.room.relays??[]),...(room.room.plates??[])].map(r=>r.id));
        if(ids.has(item.id)){
          let suffix=2,candidate=`${item.id}-${suffix}`;
          while(ids.has(candidate)&&suffix<1000)candidate=`${item.id}-${++suffix}`;
          item.id=candidate;
        }
      }
      if(layer==='gates'&&!(room.room.relays?.length||room.room.plates?.length)){
        status('Create a relay or pressure plate before adding a linked gate.',false);return;
      }
      if(layer==='gates')(preset as Gate).relay=(room.room.relays?.[0]?.id??room.room.plates?.[0]?.id??'relay-a');
      const index=((room.room[layer]??[]) as WorkshopObject[]).length;
      commit({kind:'object-add',roomId:room.id,layer,object:preset});
      const after=history.project;
      if(((after.rooms.find(r=>r.id===room.id)?.room[layer]??[]) as WorkshopObject[]).length>index){
        selected={roomId:room.id,layer,index};renderProperties();renderObjectList();renderMap();
      }

    };
    const stopSandbox=()=>{
      if(playObserver){playObserver.stop();lastObserved=playObserver.export();playObserver=null;}
      challenge?.dispose();challenge=null;scriptRunner?.stop();scriptRunner=null;
      playtest?.dispose();playtest=null;input.reset();accumulator=0;frameLast=0;
      $<HTMLCanvasElement>('svw-canvas').blur();renderAll();
    };
    const tick=(time:number)=>{
      if(disposed||!details.open||options.getMode()!=='menu'){
        if(playtest){challenge?.pause();input.reset();}
        raf=0;return;
      }
      const elapsed=frameLast?Math.min(.08,Math.max(0,(time-frameLast)/1000)):0;
      frameLast=time;
      if(playtest?.stage==='playing'){
        accumulator+=elapsed;
        let budget=8;
        while(accumulator>=STEP&&budget-->0&&playtest.stage==='playing'){
          if(scriptRunner){scriptRunner.tick(1);}
          else {const data=input.frame();challenge?.step(data);
            if(playObserver&&challenge&&challenge.sandbox.frames===playObserver.frames+1){
              playObserver.record(data,challenge.sandbox.summary());
            }
          }
          accumulator-=STEP;
        }
        if(budget<=0)accumulator=Math.min(accumulator,STEP*2);
        const summary=playtest.summary();
        $('svw-play-stats').textContent=`${challenge?.stage??summary.stage} · ${summary.remaining} fragments · ${summary.outstanding} relays · `+
          `${summary.deaths} faults · ${Math.floor(summary.elapsed)}s`;
        if(challenge?.stage==='failed'){status(challenge.summary().description,false);input.reset();renderButtons();}
        if(scriptRunner?.stage==='failed'||scriptRunner?.stage==='passed'){
          const r=scriptRunner.report();
          $('svw-script-report').textContent=`${r.status.toUpperCase()} · ${r.frames} frames · ${r.checks.length} checks · exit won: ${r.won}\n${r.message}`;
          status(r.won?'Script completed a custom-room playtest.':
            `Script ${r.status}; this is not evidence of a solved puzzle.`,r.status==='passed');
          input.reset();renderButtons();
        }
        if(challenge?.stage==='completed'){
          $('svw-play-stats').textContent+=` · ${challenge.summary().stars} stars`;
        }
        if(summary.stage==='won'){
          status('Custom puzzle completed. Progress is not part of the official campaign.');
          input.reset();renderButtons();
        }
      }
      if(playtest?.stage==='playing')renderMap();
      raf=requestAnimationFrame(tick);
    };
    const ensureFrame=()=>{if(!raf){frameLast=0;raf=requestAnimationFrame(tick);}};

    button('svw-new').onclick=()=>{
      if(history.status.dirty&&!confirm('Discard unsaved workshop changes and create a new draft?'))return;
      history.replace(newWorkshopProject(Date.now()));roomId=history.project.rooms[0].id;
      selected=null;baseline=history.project;stopSandbox();renderAll();status('New local draft created. Export it to keep a portable copy.');
    };
    button('svw-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshop(history.project),'shiftverse-workshop.json');
        status('Workshop exported as JSON. No files were uploaded.');
      }catch(error){status(String(error),false);}
    };
    button('svw-save').onclick=()=>{
      const saved=persist();
      status(saved?'Workshop saved to this browser. Export JSON for a portable backup.':
        'Local storage is not available. Export JSON instead.',saved);
    };
    const updateNavigator=()=>{
      const room=liveRoom().room;const reality=(playtest?.game?.reality??phase) as Reality;
      const scene=workshopSemanticScene(room,reality,{game:playtest?.game??null});
      if(!textNavigator)textNavigator=new WorkshopTextNavigator(scene);
      else textNavigator.setScene(scene);
      textNavigator.filter({visibleOnly:$<HTMLInputElement>('svw-a11y-visible').checked});
    };
    button('svw-a11y-open').onclick=()=>{
      try{updateNavigator();const focus=textNavigator!.next();
        $('svw-a11y-focus').textContent=focus.label;
        $('svw-a11y-report-text').textContent=workshopSemanticText(workshopSemanticScene(liveRoom().room,
          (playtest?.game?.reality??phase) as Reality,{game:playtest?.game??null}),
          {visibleOnly:$<HTMLInputElement>('svw-a11y-visible').checked});
        status('Text object list is ready for keyboard and screen-reader navigation.');
      }catch(error){status(String(error),false);}
    };
    button('svw-a11y-prev').onclick=()=>{
      updateNavigator();$('svw-a11y-focus').textContent=textNavigator!.previous().label;
    };
    button('svw-a11y-next').onclick=()=>{
      updateNavigator();$('svw-a11y-focus').textContent=textNavigator!.next().label;
    };
    $<HTMLInputElement>('svw-a11y-visible').onchange=()=>{
      updateNavigator();$('svw-a11y-focus').textContent=textNavigator!.snapshot().label;
    };
    button('svw-a11y-review').onclick=()=>{
      const review=workshopAccessibilityReview(liveRoom().room);
      $('svw-a11y-report-text').textContent=[review.summary,...review.findings.map(f=>
        `[${f.level}] ${f.target}: ${f.message} Recommendation: ${f.suggestion}`),
        'Manual device checks:',...review.manualChecks.map(x=>'• '+x)].join('\n');
      status(`${review.findings.length} accessibility review cues; human testing is still necessary.`);
    };
    const renderRevisionChoices=()=>{
      const select=$<HTMLSelectElement>('svw-rev-select');select.replaceChildren();
      const branch=$<HTMLSelectElement>('svw-rev-branch');branch.replaceChildren();
      for(const name of Object.keys(revisionLibrary.branches))branch.append(workshopSelectOption(name,name));
      branch.value=revisionLibrary.currentBranch;
      for(const item of revisionLibrary.list())select.append(workshopSelectOption(item.id,
        `${item.id} · ${item.branch} · ${item.message}`));
      select.value=revisionLibrary.headId;
    };
    renderRevisionChoices();
    button('svw-rev-commit').onclick=()=>{
      if(!editing()){status('Stop the sandbox before recording a snapshot.',false);return;}
      try{const note=value('svw-rev-note');const info=revisionLibrary.commit(history.project,note);
        renderRevisionChoices();$('svw-rev-summary').textContent=
          `Captured ${info.id}: ${info.message}. Archive is local and must be exported separately.`;
        status('Snapshot captured in this tab; no GitHub action occurred.');
      }catch(error){status(error instanceof Error?error.message:'Snapshot failed.',false);}
    };
    button('svw-rev-new-branch').onclick=()=>{
      if(!editing())return;
      const name=window.prompt('Choose a local branch name (lowercase letters, digits, dashes):');if(!name)return;
      try{revisionLibrary.branch(name.trim());revisionLibrary.switch(name.trim());renderRevisionChoices();
        status('Local version branch created; no remote branch was created.');}
      catch(error){status(error instanceof Error?error.message:'Branch failed.',false);}
    };
    $<HTMLSelectElement>('svw-rev-branch').onchange=()=>{
      try{revisionLibrary.switch(value('svw-rev-branch'));renderRevisionChoices();
        status('Selected local snapshot branch. Draft editor is unchanged until a confirmed restore.');}
      catch(error){status(error instanceof Error?error.message:'Branch selection failed.',false);}
    };
    button('svw-rev-preview').onclick=()=>{
      try{const result=revisionLibrary.previewRestore(value('svw-rev-select'));
        $('svw-rev-summary').textContent=result.summary+'\n'+describeWorkshopDiff(result.changes);
        status('Revision comparison displayed. No draft was overwritten.');}
      catch(error){status(error instanceof Error?error.message:'Unable to preview revision.',false);}
    };
    button('svw-rev-restore').onclick=()=>{
      if(!editing())return;
      try{const result=revisionLibrary.previewRestore(value('svw-rev-select'));
        if(!confirm(`Restore ${result.target} into the current unsaved workshop draft? `+
          `${result.changes.changes.length} changes. Export the current draft or snapshot archive first.`))return;
        history.replace(result.restored);roomId=history.project.rooms[0].id;selected=null;
        painter=new WorkshopTilePainter(Number(value('svw-paint-grid')));painterRoom=roomId;
        drawPaint();renderAll();status('Draft restored from archive; no saved data was replaced automatically.');
      }catch(error){status(error instanceof Error?error.message:'Unable to restore snapshot.',false);}
    };
    button('svw-rev-merge-preview').onclick=()=>{
      const name=window.prompt('Which local branch should be merged into the selected branch?');if(!name)return;
      try{const merge=revisionLibrary.mergePreview(name.trim());
        $('svw-rev-summary').textContent=merge.merged.description+'\n'+
          merge.merged.conflicts.map(c=>c.message).join('\n')+'\n'+merge.warnings.join('\n');
        status('Merge is a preview only. Resolve conflicts and accept manually in a future revision.');}
      catch(error){status(error instanceof Error?error.message:'Merge preview failed.',false);}
    };
    button('svw-rev-export').onclick=()=>{
      workshopDownloadFile(revisionLibrary.export(),'shiftverse-local-revisions.json');
      status('Local revision archive downloaded; no files uploaded.');
    };
    button('svw-rev-import').onclick=()=>$<HTMLInputElement>('svw-rev-file').click();
    $<HTMLInputElement>('svw-rev-file').onchange=async()=>{
      const el=$<HTMLInputElement>('svw-rev-file'),file=el.files?.[0];el.value='';if(!file)return;
      if(file.size>16*1024*1024){status('Revision archive exceeds size limit.',false);return;}
      try{const next=WorkshopRevisionLibrary.import(await file.text());
        if(!confirm(`Replace the local in-memory revision archive with ${next.revisionCount} imported snapshots? `+
          'The current unsaved editor geometry will remain unchanged.'))return;
        revisionLibrary=next;renderRevisionChoices();
        status('Local archive replaced. Current workshop draft is unchanged.');
      }catch(error){status(error instanceof Error?error.message:'Unable to import archive.',false);}
    };
    const makePack=():WorkshopPack=>{
      const author=$<HTMLInputElement>('svw-pack-author').value.trim();
      const assisted=$<HTMLInputElement>('svw-pack-assisted').checked;
      const disclosure=$<HTMLTextAreaElement>('svw-pack-disclosure').value;
      const rules:[WorkshopPackChallenge]=[{roomId,rule:workshopRule(value('svw-challenge') as WorkshopChallengePreset)}];
      const scripts:WorkshopPackScript[]=[];
      const raw=$<HTMLTextAreaElement>('svw-script-json').value.trim();
      if(raw)try{const script=decodeWorkshopScript(raw);scripts.push({roomId,script});}
        catch{ /* Invalid script is not included: explicitly note in the review. */ }
      return createWorkshopPack(history.project,{metadata:{author,license:value('svw-pack-license'),assisted,
        disclosure,credits:[{name:author,role:'creator'},
          ...(assisted?[{name:'Tool-assisted development',role:'tool-assistance' as const}]:[])]},
        challenges:rules,scripts});
    };
    button('svw-pack-review').onclick=()=>{
      try{const pack=makePack(),report=reviewWorkshopPack(pack);
        const scriptText=$<HTMLTextAreaElement>('svw-script-json').value.trim();
        $('svw-pack-status').textContent=workshopPackReviewText(report)+(scriptText&&!pack.scripts.length?
          '\nReview: The current script is invalid and was NOT included.':'');
        status('Portable pack reviewed; no file has been published.');
      }catch(error){status(error instanceof Error?error.message:'Pack review failed.',false);}
    };
    button('svw-pack-export').onclick=()=>{
      try{const pack=makePack(),report=reviewWorkshopPack(pack);
        $('svw-pack-status').textContent=workshopPackReviewText(report);
        workshopDownloadFile(encodeWorkshopPack(pack),'shiftverse-puzzle-pack.json');
        status('Portable puzzle pack downloaded locally. Read the credits and disclosure before sharing.');
      }catch(error){status(error instanceof Error?error.message:'Unable to export pack.',false);}
    };
    button('svw-pack-import').onclick=()=>$<HTMLInputElement>('svw-pack-file').click();
    $<HTMLInputElement>('svw-pack-file').onchange=async()=>{
      const input=$<HTMLInputElement>('svw-pack-file'),file=input.files?.[0];input.value='';
      if(!file)return;
      if(file.size>WORKSHOP_PACK_MAX_BYTES){status('The pack exceeds its 1 MiB limit.',false);return;}
      try{
        const pack=decodeWorkshopPack(await file.text()),review=reviewWorkshopPack(pack);
        const strategy=value('svw-pack-strategy') as 'append'|'replace';
        const merge=planWorkshopPackMerge(history.project,pack,strategy);
        $('svw-pack-status').textContent=workshopPackReviewText(review)+'\n'+merge.conflicts.join('\n');
        const attachments=merge.challenges.length+merge.scripts.length;
        const note=attachments?` ${attachments} challenge/script attachments are preserved in the source pack but are not installed into the editor; re-enter them manually if needed.`:'';
        if(!confirm(`${strategy==='replace'?'Replace current draft':'Append '+merge.importedRooms+' rooms'} from '${review.title}'? `+
          'The file checksum is not an authenticity guarantee. Review creator credits and room geometry.'+note))return;
        history.replace(merge.merged);roomId=history.project.rooms[0].id;
        selected=null;painter=new WorkshopTilePainter(Number(value('svw-paint-grid')));painterRoom=roomId;
        stopSandbox();drawPaint();renderAll();
        status('Pack rooms loaded into the local unsaved editor. Export or save them explicitly.'+note);
      }catch(error){status(error instanceof Error?error.message:'Pack import failed.',false);}
    };
    const paintCanvas=$<HTMLCanvasElement>('svw-paint-canvas');
    const resetPaintIfRoomChanged=()=>{
      if(painterRoom!==roomId){painter=new WorkshopTilePainter(Number(value('svw-paint-grid')));painterRoom=roomId;}
    };
    const drawPaint=()=>{
      resetPaintIfRoomChanged();
      const ctx=paintCanvas.getContext('2d');if(!ctx)return;
      ctx.clearRect(0,0,W,H);ctx.fillStyle='#071a27';ctx.fillRect(0,0,W,H);
      const colors=['#53e8f4','#c2a0ff','#ffca70'];
      for(const layer of ['solids','hazards'] as const){
        const rects=painter.rectangles(layer);
        for(const r of rects){
          const selected=([0,1,2] as Reality[]).find(k=>(r.mask??0)&(1<<k))??0;
          ctx.globalAlpha=layer==='hazards'?.70:.36;
          ctx.fillStyle=layer==='hazards'?'#ff5264':colors[selected];
          ctx.fillRect(r.x,r.y,r.w,r.h);
          ctx.strokeStyle='#c8ebff';ctx.lineWidth=1;ctx.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1);
        }
      }
      ctx.globalAlpha=1;ctx.strokeStyle='#ffffff15';ctx.lineWidth=.8;
      for(let x=0;x<W;x+=painter.grid){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
      for(let y=0;y<H;y+=painter.grid){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
      const stats=workshopPaintStats(painter);$('svw-paint-summary').textContent=stats.text;
      $('svw-paint-text').textContent='First 30 columns × 12 rows ('+
        value('svw-paint-layer')+', Prime):\n'+workshopPaintTextMap(painter,
          value('svw-paint-layer') as WorkshopPaintLayer,0,{maxWidth:30,maxHeight:12});
    };
    const paintPoint=(event:PointerEvent):WorkshopPaintPoint=>{
      const bounds=paintCanvas.getBoundingClientRect();
      const px=Math.min(W-.001,Math.max(0,(event.clientX-bounds.left)*W/bounds.width));
      const py=Math.min(H-.001,Math.max(0,(event.clientY-bounds.top)*H/bounds.height));
      return {col:Math.floor(px/painter.grid),row:Math.floor(py/painter.grid)};
    };
    let paintStart:WorkshopPaintPoint|null=null;
    paintCanvas.addEventListener('pointerdown',event=>{
      if(!editing())return;
      event.preventDefault();resetPaintIfRoomChanged();
      paintCanvas.setPointerCapture(event.pointerId);paintStart=paintPoint(event);
    });
    paintCanvas.addEventListener('pointerup',event=>{
      if(!paintStart||!editing())return;
      const start=paintStart;paintStart=null;
      try{
        const brush=value('svw-paint-brush') as WorkshopPaintBrush;
        const end=paintPoint(event);
        const result=painter.stroke({start,end,brush:brush==='pencil'?'line':brush,
          layer:value('svw-paint-layer') as WorkshopPaintLayer,
          mask:Number(value('svw-paint-mask')),
          symmetry:value('svw-paint-mirror') as 'none'|'horizontal'|'vertical'|'both'});
        drawPaint();status(result.summary);
      }catch(error){status(String(error),false);}
    });
    paintCanvas.addEventListener('pointercancel',()=>{paintStart=null;});
    $<HTMLSelectElement>('svw-paint-grid').onchange=()=>{
      if(painter.paintedCells&&!confirm('Changing grid size discards unmerged paint. Continue?')){
        $<HTMLSelectElement>('svw-paint-grid').value=String(painter.grid);return;
      }
      painter=new WorkshopTilePainter(Number(value('svw-paint-grid')));painterRoom=roomId;drawPaint();
    };
    $<HTMLSelectElement>('svw-paint-layer').onchange=drawPaint;
    button('svw-paint-undo').onclick=()=>{if(painter.undo())drawPaint();status('Paint undo applied; draft room unchanged.');};
    button('svw-paint-redo').onclick=()=>{if(painter.redo())drawPaint();status('Paint redo applied; draft room unchanged.');};
    button('svw-paint-clear').onclick=()=>{
      if(painter.paintedCells&&!confirm('Clear only the scratch paint, keeping the room unchanged?'))return;
      painter.clear();drawPaint();status('Scratch paint cleared.');
    };
    button('svw-paint-preview').onclick=()=>{
      try{const preview=painter.preview(liveRoom().room);
        $('svw-paint-summary').textContent=`${preview.added.solids} walls and ${preview.added.hazards} hazards would be added, `+
          `${preview.beforeObjects} → ${preview.afterObjects} room objects. ${preview.warnings.join(' ')}`;
        status('Merge preview only; the draft room has not changed.');
      }catch(error){status(error instanceof Error?error.message:'Paint preview failed.',false);}
    };
    button('svw-paint-apply').onclick=()=>{
      if(!editing()){status('Stop the sandbox before applying paint.',false);return;}
      try{const preview=painter.preview(liveRoom().room);
        if(!preview.added.solids&&!preview.added.hazards){status('No scratch paint to add.');return;}
        if(!confirm(`Append ${preview.added.solids} walls and ${preview.added.hazards} hazards to ${liveRoom().title}? This can be undone.`))return;
        const before=history.project.updated;
        commit({kind:'room-replace',roomId,title:liveRoom().title,room:preview.room});
        if(history.project.updated!==before){painter=new WorkshopTilePainter(painter.grid);drawPaint();}
      }catch(error){status(error instanceof Error?error.message:'Paint application failed.',false);}
    };
    button('svw-paint-export').onclick=()=>{
      workshopDownloadFile(painter.encode(),'shiftverse-paint.json');status('Scratch paint exported locally.');
    };
    button('svw-paint-import').onclick=()=>$<HTMLInputElement>('svw-paint-file').click();
    $<HTMLInputElement>('svw-paint-file').onchange=async()=>{
      const el=$<HTMLInputElement>('svw-paint-file'),file=el.files?.[0];el.value='';if(!file)return;
      if(file.size>WORKSHOP_MAX_BYTES){status('Paint file too large.',false);return;}
      try{const next=WorkshopTilePainter.decode(await file.text());
        if(painter.paintedCells&&!confirm('Replace unsaved scratch paint with the imported overlay?'))return;
        painter=next;painterRoom=roomId;$<HTMLSelectElement>('svw-paint-grid').value=String(painter.grid);
        drawPaint();status('Scratch paint imported; project room remains unchanged.');
      }catch(error){status(error instanceof Error?error.message:'Paint import failed.',false);}
    };
    drawPaint();
    const refreshRepairChoices=()=>{
      if(!repairReview)return;
      const select=$<HTMLSelectElement>('svw-fix-select');select.replaceChildren();
      for(const item of repairReview.candidates.filter(p=>p.status==='candidate')){
        select.append(workshopSelectOption(item.id,`${item.title} (${item.risk})`));
      }
      for(const id of ['svw-fix-preview','svw-fix-apply','svw-fix-reject'])button(id).disabled=!select.options.length;
      if(!select.options.length)$('svw-fix-detail').textContent='No undecided suggestions remain.';
    };
    button('svw-fix-suggest').onclick=()=>{
      try{repairReview=new WorkshopFixReviewSession(history.project);repairSource=JSON.stringify(history.project);
        $('svw-fix-panel').hidden=false;refreshRepairChoices();
        $('svw-fix-detail').textContent=repairReview.report();
        status('Repairs are only proposed. Preview, approve or reject each individually.');
      }catch(error){status(error instanceof Error?error.message:'Repair review unavailable.',false);}
    };
    button('svw-fix-preview').onclick=()=>{
      try{const item=activeRepair();if(!item||!repairReview)return;
        const preview=repairReview.preview(item.id);
        $('svw-fix-detail').textContent=`${item.title}\nWhy: ${item.reason}\nImpact: ${item.impact}\n`+
          `Risk: ${item.risk}; safe structural preview: ${preview.safe}\n`+
          `Static errors: ${preview.beforeGeometry.errors} → ${preview.afterGeometry.errors}\n`+
          `Review findings: ${preview.beforeFindings} → ${preview.afterFindings}\n`+
          [...preview.warnings,'No automatic edits are made.'].join('\n');
      }catch(error){status(error instanceof Error?error.message:'Repair preview unavailable.',false);}
    };
    button('svw-fix-apply').onclick=()=>{
      try{const item=activeRepair();if(!item||!repairReview)return;
        const preview=repairReview.preview(item.id);
        if(!preview.safe){status('This repair did not pass preview and cannot be applied.',false);return;}
        if(!confirm(`Apply '${item.title}'? This changes local workshop geometry, not the official campaign. Undo remains available.`))return;
        commit({kind:'bulk',actions:item.actions});
        const changed=JSON.stringify(history.project)!==repairSource;
        if(changed){repairReview.apply(item.id,true);repairSource=JSON.stringify(history.project);
          refreshRepairChoices();status('Reviewed repair applied locally. Check and playtest the revised room.');}
      }catch(error){status(error instanceof Error?error.message:'Repair could not be applied.',false);}
    };
    button('svw-fix-reject').onclick=()=>{
      try{const item=activeRepair();if(!item||!repairReview)return;
        repairReview.reject(item.id);refreshRepairChoices();status('Suggested repair rejected; no changes made.');
      }catch(error){status(error instanceof Error?error.message:'Repair decision unavailable.',false);}
    };
    button('svw-diagnostics').onclick=()=>{
      try{
        const analyzed=analyzeWorkshopRoom(liveRoom().room,{grid:24});
        const summary=describeWorkshopAnalysis({project:history.project.name,rooms:[analyzed],critical:analyzed.findings.filter(f=>f.risk==='critical').length,warnings:analyzed.findings.filter(f=>f.risk==='warning').length,indicativeComplexity:analyzed.complexity.estimatedInteractionUnits,recommendations:[],ok:analyzed.ok});
        $('svw-diagnostic-detail').textContent=summary;
        $('svw-diagnostic-detail').hidden=false;
        status(`${analyzed.findings.length} review findings; detailed room analysis shown below.`);
      }catch(error){status(error instanceof Error?error.message:'Room analysis failed.',false);}
    };
    button('svw-timing').onclick=()=>{
      try{
        const room=liveRoom().room;
        const r={x:Math.min(W-60,Math.max(0,room.spawn.x+40)),y:Math.min(H-34,Math.max(0,room.spawn.y)),w:60,h:34};
        const scan=inspectWorkshopTiming(room,r,{horizon:12,timestep:1/60});
        const detail=$('svw-diagnostic-detail');
        detail.textContent=`Sampled laser corridor at ${Math.round(r.x)},${Math.round(r.y)} (60×34)\n`+
          workshopTimingStrip(scan,70)+'\n'+workshopTimingText(scan);
        detail.hidden=false;
        status('Scanner timing sampled near spawn; select a different corridor with a playtest script for detailed verification.');
      }catch(error){status(error instanceof Error?error.message:'Timing analysis unavailable.',false);}
    };
    button('svw-gates').onclick=()=>{
      try{
        const graph=analyzeWorkshopDependencies(liveRoom().room,{cellSize:24,maxDependencies:20});
        const detail=$('svw-diagnostic-detail');detail.textContent=workshopDependencyPlanText(graph);
        detail.hidden=false;
        status(`${graph.unresolved.length} possibly inaccessible controls and ${graph.loops.length} circular-looking dependencies. This is not a playability proof.`);
      }catch(error){status(error instanceof Error?error.message:'Dependency review unavailable.',false);}
    };
    button('svw-compare').onclick=()=>{
      try{
        const result=diffWorkshops(baseline,history.project);
        const element=$('svw-diff');element.hidden=false;
        element.textContent=describeWorkshopDiff(result);
        status('Draft compared with the most recently loaded or saved workshop.');
      }catch(error){status(String(error),false);}
    };
    button('svw-patch').onclick=()=>{
      try{
        const patch=makeWorkshopPatch(baseline,history.project,'Locally authored workshop changes');
        workshopDownloadFile(JSON.stringify(patch,null,2)+'\n','shiftverse-workshop.patch.json');
        status('Patch exported. It applies only to the matching saved draft.');
      }catch(error){status(String(error),false);}
    };
    button('svw-import').onclick=()=>$<HTMLInputElement>('svw-file').click();
    $<HTMLInputElement>('svw-file').onchange=async()=>{
      const fileInput=$<HTMLInputElement>('svw-file');const file=fileInput.files?.[0];fileInput.value='';
      if(!file)return;
      if(file.size>WORKSHOP_MAX_BYTES){status('Workshop file exceeds 256 KiB.',false);return;}
      try{
        const raw=await file.text();
        let candidate:WorkshopProject;
        let parsed:unknown;
        try{parsed=JSON.parse(raw);}catch{throw new Error('Workshop import is not valid JSON.');}
        if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)&&
           (parsed as {format?:unknown}).format==='shiftverse-workshop-patch'){
          candidate=applyWorkshopPatch(history.project,parsed as WorkshopPatch);
        }else candidate=decodeWorkshop(raw);
        const message=`Replace the current unsaved workshop with '${candidate.name}' (${candidate.rooms.length} rooms)? This does not change the official campaign.`;
        if(!confirm(message)){status('Workshop import cancelled.');return;}
        history.replace(candidate);baseline=cloneWorkshopProject(candidate);roomId=candidate.rooms[0].id;selected=null;
        stopSandbox();renderAll();status('Workshop imported locally. Review geometry before playtesting.');
      }catch(error){status(error instanceof Error?error.message:'Unable to import workshop.',false);}
    };
    button('svw-undo').onclick=()=>{history.undo();selected=null;renderAll();status('Undid the last workshop edit.');};
    button('svw-redo').onclick=()=>{history.redo();selected=null;renderAll();status('Redid the workshop edit.');};
    $<HTMLInputElement>('svw-name').onchange=e=>{
      const input=e.currentTarget as HTMLInputElement;
      commit({kind:'project-field',field:'name',value:input.value});renderRooms();
    };
    button('svw-set-meta').onclick=()=>{
      const current=liveRoom();
      const title=value('svw-title').trim();const hint=$<HTMLTextAreaElement>('svw-hint').value.trim();
      try{
        history.commit({kind:'bulk',actions:[
          {kind:'room-field',roomId:current.id,field:'name',value:title},
          {kind:'room-field',roomId:current.id,field:'title',value:title},
          {kind:'room-field',roomId:current.id,field:'hint',value:hint}
        ]});
        renderAll();status('Room title and clue updated locally.');
      }catch(error){status(error instanceof Error?error.message:'Invalid room details.',false);}
    };
    $<HTMLSelectElement>('svw-room').onchange=()=>{roomId=value('svw-room');selected=null;renderAll();};
    button('svw-add-room').onclick=()=>{const previous=roomId;commit({kind:'add-room',afterId:previous});
      const project=history.project;const index=project.rooms.findIndex(r=>r.id===previous);
      if(index>=0&&project.rooms[index+1]){roomId=project.rooms[index+1].id;selected=null;renderAll();}
    };
    button('svw-copy-room').onclick=()=>{const previous=roomId;commit({kind:'duplicate-room',roomId:previous});
      const project=history.project;const index=project.rooms.findIndex(r=>r.id===previous);
      if(index>=0&&project.rooms[index+1]){roomId=project.rooms[index+1].id;selected=null;renderAll();}
    };
    const templateSelect=$<HTMLSelectElement>('svw-template');
    for(const item of workshopTemplateCatalog())templateSelect.append(workshopSelectOption(item.key,item.title));
    button('svw-use-template').onclick=()=>{
      if(!editing())return;
      const template=workshopTemplate(templateSelect.value as WorkshopTemplateKey);
      const others=history.project.rooms.filter(entry=>entry.id!==roomId).map(entry=>entry.room.name);
      const replacement=copyWorkshopRoom(template.room);
      let suffix=2;
      while(others.includes(replacement.name))replacement.name=`${template.room.name} (${suffix++})`;
      if(!confirm(`Replace the current room geometry with the draft starter '${template.title}'? This can be undone. Starter rooms are not certified solutions.`))return;
      selected=null;commit({kind:'room-replace',roomId,room:replacement,title:template.title});
    };
    button('svw-remove-room').onclick=()=>{
      if(!confirm('Delete this workshop room? You can undo until you close the editor.'))return;
      commit({kind:'remove-room',roomId});roomId=history.project.rooms[0].id;selected=null;renderAll();
    };
    $<HTMLSelectElement>('svw-phase').onchange=()=>{phase=Number(value('svw-phase')) as Reality;renderMap();};
    $<HTMLSelectElement>('svw-grid').onchange=()=>{grid=Number(value('svw-grid'));renderMap();};
    $<HTMLInputElement>('svw-inactive').onchange=()=>{showInactive=$<HTMLInputElement>('svw-inactive').checked;renderMap();};
    const layerSelect=$<HTMLSelectElement>('svw-layer');
    workshopLayers().forEach(layer=>layerSelect.append(workshopSelectOption(layer,layer)));
    layerSelect.value='solids';
    for(const t of ['select','place','spawn','exit'] as const){
      button(`svw-${t}-tool`).onclick=()=>{tool=t;renderButtons();status(`Map tool: ${t}.`);};
    }
    button('svw-add-object').onclick=()=>createSelected(value('svw-layer') as WorkshopLayer,450,250);
    button('svw-duplicate').onclick=()=>{
      if(selected)commit({kind:'object-duplicate',ref:selected});
    };
    button('svw-delete').onclick=()=>{
      if(selected){const ref=selected;selected=null;commit({kind:'object-remove',ref});}
    };
    const nudge=(dx:number,dy:number)=>{
      if(selected)commit({kind:'object-move',ref:selected,dx,dy,grid});
    };
    button('svw-left').onclick=()=>nudge(-grid,0);button('svw-right').onclick=()=>nudge(grid,0);
    button('svw-up').onclick=()=>nudge(0,-grid);button('svw-down').onclick=()=>nudge(0,grid);
    button('svw-apply').onclick=()=>{
      if(!selected)return;
      try{
        const obj=workshopObjectAt(history.project,selected);
        const target=obj as unknown as Record<string,unknown>;
        for(const control of Array.from($('svw-properties').querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-field]'))){
          const field=control.dataset.field!;
          if(field==='mask'&&!control.value){delete target.mask;continue;}
          if(['x','y','w','h','mask','reality','distance','period','phase'].includes(field)){
            target[field]=workshopNumberValue(control as HTMLInputElement);
          }else target[field]=control.value;
        }
        commit({kind:'object-replace',ref:selected,object:obj});
      }catch(error){status(error instanceof Error?error.message:'Invalid object property.',false);}
    };
    $<HTMLCanvasElement>('svw-canvas').addEventListener('click',e=>{
      if(!editing())return;
      const canvas=$<HTMLCanvasElement>('svw-canvas');
      const bounds=canvas.getBoundingClientRect();
      const position=workshopCanvasCoords(e.clientX,e.clientY,bounds,{width:W,height:H});
      if(!position.inside)return;
      const x=workshopSnap(position.x,grid),y=workshopSnap(position.y,grid);
      if(tool==='place'){createSelected(value('svw-layer') as WorkshopLayer,x,y);return;}
      if(tool==='spawn'){commit({kind:'set-spawn',roomId,position:{x,y}});return;}
      if(tool==='exit'){
        const room=liveRoom().room;
        commit({kind:'set-exit',roomId,rectangle:{...room.exit,x,y}});return;
      }
      const hit=renderCache&&workshopHitTest(renderCache,position.x,position.y,roomId);
      selected=hit?.ref??null;renderProperties();renderObjectList();renderMap();
    });
    const showObservations=()=>{
      try{
        const record=playObserver?.export()??lastObserved;
        if(!record){status('Start a normal workshop playtest to record local observations.',false);return;}
        $('svw-observation-text').textContent=workshopObservationText(record.summary);
        $('svw-observation-text').hidden=false;
        status('Playtest insights are local. No telemetry is uploaded.');
      }catch(error){status(error instanceof Error?error.message:'Unable to analyze playtest.',false);}
    };
    button('svw-observation-report').onclick=showObservations;
    button('svw-observation-export').onclick=()=>{
      try{
        const record=playObserver?.export()??lastObserved;
        if(!record){status('No local playtest recording is available.',false);return;}
        workshopDownloadFile(encodeWorkshopObservation(record),'shiftverse-workshop-observation.json');
        status('Local playtest observation exported.');
      }catch(error){status(error instanceof Error?error.message:'Observation export failed.',false);}
    };
    const debugReadout=()=>{
      if(debugTime){$('svw-debug-report').textContent=workshopDebugReportText(debugTime.report());
        $<HTMLInputElement>('svw-debug-frame').max=String(debugTime.totalFrames);
        $<HTMLInputElement>('svw-debug-frame').value=String(debugTime.frame);}
    };
    const guidanceReview=()=>{
      if(!guideDraft)throw new Error('Create a cue plan for the selected room first.');
      const warnings=reviewWorkshopGuide(liveRoom().room,guideDraft);
      $('svw-guidance-report').textContent=workshopGuideText(guideDraft)+'\n\nReview: '+
        (warnings.length?warnings.map(w=>`${w.severity}: ${w.code}: ${w.message}`).join('\n'):
          'No static guide warnings. Human review is still required.');
      status(`${guideDraft.cards.length} optional cues reviewed · ${warnings.length} advisory findings.`,!warnings.some(w=>w.severity==='error'));
    };
    button('svw-guidance-generate').onclick=()=>{
      try{if(!editing())throw new Error('Stop the playtest before editing guide data.');
        guideDraft=generateWorkshopGuide(liveRoom().room,Date.now());guidanceReview();
      }catch(e){status(String(e),false);}
    };
    button('svw-guidance-review').onclick=()=>{try{guidanceReview();}catch(e){status(String(e),false);}};
    button('svw-guidance-preview').onclick=()=>{
      try{
        if(!guideDraft)throw new Error('Generate a cue plan first.');
        const trigger=value('svw-guidance-trigger') as WorkshopGuideTrigger;
        const mode=value('svw-guidance-mode') as WorkshopGuideMode;
        const run=new WorkshopGuideSession(guideDraft,mode);
        const state=(frame:number,reality:Reality,event='',completed=false,won=false):WorkshopGuideEvent=>({
          frame,reality,x:72,y:466,event,completed,won,faults:0,collected:0,relays:0});
        const first=run.step(state(0,0));
        const reality:Reality=trigger==='first-inverse'?1:trigger==='first-chrono'?2:0;
        const events:Partial<Record<WorkshopGuideTrigger,string>>={
          'first-shift':'shift','first-jump':'jump','blocked-shift':'blocked',
          'first-collect':'collect','first-relay':'relay','first-echo':'echo-set','first-fault':'death'};
        const preview=trigger==='entry'?first:run.step(state(520,reality,events[trigger]??'',
          trigger==='all-objectives',trigger==='exit-won'));
        $('svw-guidance-report').textContent=preview?
          `Suggested cue [${mode}]\n${preview.card.title}\n${preview.card.body}\nTrigger: ${preview.reason}\n\nNo official room or save is changed.`:
          'No cue shown under these mode, cooldown, reality, and trigger conditions. This is expected for unavailable mechanics.';
        status('Instructional cue simulation ran locally without modifying gameplay.');
      }catch(e){status(String(e),false);}
    };
    button('svw-guidance-export').onclick=()=>{
      try{if(!guideDraft)throw new Error('No guide plan available to export.');
        workshopDownloadFile(encodeWorkshopGuide(guideDraft),'shiftverse-optional-cues.json');
        status('Local optional cue plan exported.');
      }catch(e){status(String(e),false);}
    };
    button('svw-guidance-import').onclick=()=>$<HTMLInputElement>('svw-guidance-file').click();
    $<HTMLInputElement>('svw-guidance-file').onchange=async e=>{
      const input=e.currentTarget as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;
      try{if(!editing())throw new Error('Stop the playtest before importing guide data.');
        if(file.size>128*1024)throw new Error('Guide file exceeds 128 KiB.');
        const draft=decodeWorkshopGuide(await file.text());
        if(draft.room!==liveRoom().room.name)throw new Error('Cue plan belongs to a different room.');
        if(!confirm(`Review and replace the current local cue plan with ${draft.cards.length} cards?`))return;
        guideDraft=draft;guidanceReview();
      }catch(e){status(String(e),false);}
    };
    const feedbackRevision=()=>{
      if(feedbackBoard.fingerprint!==workshopFingerprint(history.project))
        throw new Error('The room draft has changed. Export your previous feedback and start a new board before collecting further observations.');
    };
    const feedbackReport=()=>{
      const report=feedbackBoard.summary();
      $('svw-feedback-report-text').textContent=workshopFeedbackText(report)+
        (feedbackBoard.fingerprint!==workshopFingerprint(history.project)?
          '\nDraft changed: feedback belongs to an earlier revision.':'');
      return report;
    };
    button('svw-feedback-add').onclick=()=>{
      try{
        feedbackRevision();
        const entry=feedbackBoard.add({roomId,kind:value('svw-feedback-kind') as WorkshopFeedbackKind,
          priority:value('svw-feedback-priority') as WorkshopFeedbackPriority,
          summary:value('svw-feedback-title'),details:$<HTMLTextAreaElement>('svw-feedback-details').value},Date.now());
        $<HTMLInputElement>('svw-feedback-id').value=entry.id;feedbackReport();
        status(`Feedback ${entry.id} saved locally in this session. Export a copy to keep it.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-feedback-update').onclick=()=>{
      try{feedbackRevision();
        const item=feedbackBoard.update(value('svw-feedback-id'),{
          status:value('svw-feedback-status') as WorkshopFeedbackStatus,
          resolution:value('svw-feedback-resolution')},Date.now());
        feedbackReport();status(`${item.id} review updated locally. No issue was posted.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-feedback-report').onclick=()=>{feedbackReport();status('Feedback triage report prepared locally.');};
    button('svw-feedback-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopFeedback(feedbackBoard.snapshot()),'shiftverse-private-feedback.json');
        status('Private feedback exported. Review its text for personal information before sharing.');
      }catch(error){status(String(error),false);}
    };
    button('svw-feedback-anonymous').onclick=()=>{
      try{workshopDownloadFile(feedbackBoard.anonymousSummary(),'shiftverse-feedback-counts.json');
        status('Aggregate-only feedback counts exported.');
      }catch(error){status(String(error),false);}
    };
    button('svw-feedback-import').onclick=()=>$<HTMLInputElement>('svw-feedback-file').click();
    $<HTMLInputElement>('svw-feedback-file').onchange=async e=>{
      const input=e.currentTarget as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;
      try{
        if(file.size>192*1024)throw new Error('Feedback file exceeds 192 KiB.');
        const candidate=decodeWorkshopFeedback(await file.text(),history.project);
        if(!confirm(`Replace the current private feedback board with ${candidate.entries.length} imported reports? Export existing feedback first.`))return;
        feedbackBoard=new WorkshopFeedbackBoard(history.project,candidate);
        feedbackReport();status('Private feedback imported after schema and revision checks.');
      }catch(error){status(String(error),false);}
    };
    button('svw-feedback-reset').onclick=()=>{
      try{
        if(!confirm('Start a new empty feedback board for the current workshop revision? Export the existing board first.'))return;
        feedbackBoard=new WorkshopFeedbackBoard(history.project);feedbackReport();
        status('New empty feedback board created for this revision.');
      }catch(error){status(String(error),false);}
    };
    const reviewId=()=>value('svw-review-id').trim();
    const reviewSummary=()=>{
      $('svw-review-report-text').textContent=workshopReviewQueueText(reviewQueue.summary());
    };
    button('svw-review-propose').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop playtesting before creating a change proposal.');
        const item=reviewQueue.propose(baseline,history.project,value('svw-review-title'),
          value('svw-review-creator'),value('svw-review-reason'),Date.now());
        $<HTMLInputElement>('svw-review-id').value=item.id;reviewSummary();
        status(`${item.id} added locally with ${item.patch.changes} changes for review.`);
      }catch(e){status(String(e),false);}
    };
    button('svw-review-decision').onclick=()=>{
      try{
        const item=reviewQueue.transition(reviewId(),value('svw-review-state') as WorkshopReviewState,
          value('svw-review-reviewer'),value('svw-review-note'),Date.now());
        reviewSummary();status(`${item.id}: ${item.state}. This is an offline annotation only.`);
      }catch(e){status(String(e),false);}
    };
    button('svw-review-check-set').onclick=()=>{
      try{
        reviewQueue.recordCheck(reviewId(),value('svw-review-check') as WorkshopReviewCheck,
          value('svw-review-result') as 'pass'|'fail'|'not-run',value('svw-review-note'),Date.now());
        reviewSummary();status('Review check recorded as a local manual observation.');
      }catch(e){status(String(e),false);}
    };
    button('svw-review-preview').onclick=()=>{
      try{
        const p=reviewQueue.preview(reviewId(),history.project);
        $('svw-review-report-text').textContent=[p.reason,describeWorkshopDiff(p.changes),
          ...p.warnings,...p.conflicts.map(c=>`Conflict: ${c.path}`),
          p.compatible?'The approved patch can be applied after confirmation.':'No patch is ready to apply.'].join('\n');
        status(p.compatible?'Local patch preview is valid.':'Patch needs explicit review or conflict resolution.',p.compatible);
      }catch(e){status(String(e),false);}
    };
    button('svw-review-apply').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop playtesting before changing a draft.');
        const preview=reviewQueue.preview(reviewId(),history.project);
        if(!preview.compatible)throw new Error('A fully approved, conflict-free preview is required.');
        if(!confirm(`Apply reviewed ${reviewId()} to the current local workshop? This creates an undoable history state, not a GitHub commit.`))return;
        const candidate=reviewQueue.applyReviewed(reviewId(),history.project,Date.now());
        history.replace(candidate);roomId=history.project.rooms[0].id;selected=null;renderAll();reviewSummary();
        status('Approved local patch applied. Export or save the workshop separately.');
      }catch(e){status(String(e),false);}
    };
    button('svw-review-report').onclick=()=>{reviewSummary();status('Offline proposal summary updated.');};
    button('svw-review-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopReviewQueue(reviewQueue.snapshot()),'shiftverse-local-review-queue.json');
        status('Offline review queue exported; no PR was created.');
      }catch(e){status(String(e),false);}
    };
    button('svw-review-import').onclick=()=>$<HTMLInputElement>('svw-review-file').click();
    $<HTMLInputElement>('svw-review-file').onchange=async e=>{
      const input=e.currentTarget as HTMLInputElement,file=input.files?.[0];input.value='';if(!file)return;
      try{
        if(file.size>3*1024*1024)throw new Error('Review file exceeds 3 MiB.');
        const candidate=new WorkshopReviewQueue(decodeWorkshopReviewQueue(await file.text()));
        if(!confirm(`Replace current offline review queue with ${candidate.count} proposals? Export the existing queue first.`))return;
        reviewQueue=candidate;reviewSummary();status('Offline review queue imported. No GitHub activity occurred.');
      }catch(e){status(String(e),false);}
    };
    const controlReadout=()=>{$('svw-controls-report-text').textContent=controlMapper.describe();};
    button('svw-controls-load').onclick=()=>{
      try{controlMapper.setProfile(makeWorkshopControlProfile(value('svw-controls-preset') as WorkshopControlPreset,Date.now()));
        input.reset();controlReadout();status('Workshop keyboard layout selected; original game controls unchanged.');
      }catch(e){status(String(e),false);}
    };
    button('svw-controls-bind').onclick=()=>{
      try{controlMapper.bind(value('svw-controls-action') as WorkshopControlAction,
        value('svw-controls-code'),Date.now());input.reset();controlReadout();
        status('Alternative workshop binding validated and applied.');
      }catch(e){status(String(e),false);}
    };
    button('svw-controls-report').onclick=()=>{controlReadout();status('Workshop key mappings refreshed.');};
    button('svw-controls-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopControls(controlMapper.settings),'shiftverse-workshop-controls.json');
        status('Alternative key profile exported locally.');
      }catch(e){status(String(e),false);}
    };
    button('svw-controls-import').onclick=()=>$<HTMLInputElement>('svw-controls-file').click();
    $<HTMLInputElement>('svw-controls-file').onchange=async e=>{
      const inputFile=e.currentTarget as HTMLInputElement,file=inputFile.files?.[0];inputFile.value='';if(!file)return;
      try{if(file.size>8192)throw new Error('Workshop controls file exceeds 8192 characters.');
        const parsed=decodeWorkshopControls(await file.text());
        if(!confirm('Replace your local Workshop secondary key bindings?'))return;
        controlMapper.setProfile(parsed);input.reset();controlReadout();
        status('Workshop secondary controls imported.');
      }catch(e){status(String(e),false);}
    };
    const tuningOptions=()=>({createGame:options.createGame,campaignSize:options.campaignSize});
    const tuningCurrent=()=>{
      if(!tuningSession||workshopFingerprint(history.project)!==tuningSource)
        throw new Error('Start a new tuning session for this draft revision.');
      return tuningSession;
    };
    const tuningReport=()=>{$('svw-tuning-report').textContent=workshopTuningText(tuningCurrent().report());};
    button('svw-tuning-start').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop the active playtest before tuning.');
        if(!lastObserved)throw new Error('Complete or stop a local playtest to collect input evidence first.');
        const steps=value('svw-tuning-steps').split(',').map(item=>Number(item.trim()));
        const parameter=value('svw-tuning-parameter') as WorkshopTuningParameter;
        const limit=Math.min(lastObserved.frames,2400);
        const candidate=new WorkshopTuningSession(liveRoom().room,lastObserved,{
          parameter,steps,objectIndex:Number(value('svw-tuning-index')),
          maxFrames:limit,allowWarnings:true},tuningOptions());
        tuningSession?.dispose();tuningSession=candidate;
        tuningSource=workshopFingerprint(history.project);tuningReport();
        status('Recorded-route comparison started. Use small simulation batches; the actual room is unchanged.');
      }catch(e){status(String(e),false);}
    };
    button('svw-tuning-next').onclick=()=>{
      try{const runner=tuningCurrent(),r=runner.advance(240);tuningReport();
        status(`${r.processed}/${r.candidateCount} candidates reviewed · ${r.bestId?'at least one witnessed win':'no witnessed win yet'}.`);
      }catch(e){status(String(e),false);}
    };
    button('svw-tuning-preview').onclick=()=>{
      try{const runner=tuningCurrent(),r=runner.report();
        if(!r.complete||!r.bestId)throw new Error('No completed witnessed winning variant is ready to review.');
        const choice=runner.candidatesPreview().find(c=>c.id===r.bestId);
        if(!choice||!choice.valid)throw new Error('Winning variant is no longer available.');
        const old=newWorkshopProject();old.rooms[0].room=liveRoom().room;
        const target=cloneWorkshopProject(old);target.rooms[0].room=choice.room;
        $('svw-tuning-report').textContent=workshopTuningText(r)+'\n\n'+
          describeWorkshopDiff(diffWorkshops(old,target))+'\nPreview only; no edits have been made.';
        status('Winning variant previewed against the same recorded inputs. Human testing remains necessary.');
      }catch(e){status(String(e),false);}
    };
    button('svw-tuning-apply').onclick=()=>{
      try{if(!editing())throw new Error('Stop playtest before applying a variant.');
        const runner=tuningCurrent(),r=runner.report();
        if(!r.complete||!r.bestId)throw new Error('Only a completed comparison with a witnessed win may be applied.');
        const candidate=runner.candidatesPreview().find(x=>x.id===r.bestId);
        if(!candidate||!candidate.valid)throw new Error('Winning candidate failed geometry validation.');
        if(!confirm(`Apply ${candidate.id} (${candidate.parameter} ${candidate.value}) to this local draft? The recording is not a substitute for a full playtest.`))return;
        commit({kind:'room-replace',roomId,room:candidate.room,title:liveRoom().title});
        tuningSession=null;tuningSource='';renderAll();status('Reviewed candidate applied to the local undo history.');
      }catch(e){status(String(e),false);}
    };
    button('svw-tuning-export').onclick=()=>{
      try{workshopDownloadFile(tuningCurrent().export(),'shiftverse-route-tuning.json');
        status('Recorded-route comparison exported without changing any save.');
      }catch(e){status(String(e),false);}
    };
    const divergenceCurrent=()=>{
      if(!divergenceSession||divergenceSource!==workshopFingerprint(history.project))
        throw new Error('A/B comparison is stale. Start a fresh session for this draft.');
      return divergenceSession;
    };
    const divergenceShow=()=>{$('svw-divergence-report').textContent=
      workshopDivergenceText(divergenceCurrent().report());};
    button('svw-divergence-start').onclick=()=>{
      try{if(!editing())throw new Error('Stop the active room playtest before comparing recordings.');
        if(!lastObserved)throw new Error('Record a local workshop playtest before comparing two rooms.');
        const previous=baseline.rooms.find(r=>r.id===roomId);
        if(!previous)throw new Error('Current room is not present in the saved baseline.');
        const session=new WorkshopDivergenceSession(liveRoom().room,previous.room,
          lastObserved,{tolerance:Number(value('svw-divergence-tolerance')),
            maxFrames:Math.min(lastObserved.frames,7200),
            checkpointEvery:Number(value('svw-divergence-checkpoint')),
            stopOnFirst:$<HTMLInputElement>('svw-divergence-stop').checked},
          {createGame:options.createGame,campaignSize:options.campaignSize});
        divergenceSession?.dispose();divergenceSession=session;
        divergenceSource=workshopFingerprint(history.project);divergenceShow();
        status('Independent A/B simulations started; compare in bounded user-requested batches.');
      }catch(e){status(String(e),false);}
    };
    button('svw-divergence-next').onclick=()=>{
      try{const r=divergenceCurrent().advance(240);divergenceShow();
        status(`Compared ${r.frames} frames · ${r.firstDifference===null?'no difference observed':'first difference at '+r.firstDifference}.`);
      }catch(e){status(String(e),false);}
    };
    button('svw-divergence-export').onclick=()=>{
      try{workshopDownloadFile(divergenceCurrent().export(),'shiftverse-room-divergence.json');
        status('A/B comparison exported. No room or save was modified.');
      }catch(e){status(String(e),false);}
    };
    const activeLocale=()=>value('svw-locale-language') as WorkshopLocale;
    const localeCurrent=()=>{
      if(workshopFingerprint(history.project)!==localeCatalog.sourceFingerprint)
        throw new Error('Translation catalog belongs to an earlier draft. Export it before starting a catalog for the new revision.');
      return localeCatalog;
    };
    const localePreview=()=>{
      const localizer=localeCurrent(),language=activeLocale();
      const preview=localizer.get(language,roomId),coverage=localizer.coverage(language);
      const output=$('svw-locale-report');output.textContent=workshopLocaleText(preview,coverage);
      output.setAttribute('dir',preview.direction);
      status(`${language}: ${coverage.translated}/${coverage.possible} fields translated; quality still needs human review.`);
    };
    button('svw-locale-preview').onclick=()=>{try{localePreview();}catch(e){status(String(e),false);}};
    button('svw-locale-set').onclick=()=>{
      try{
        localeCurrent().set(activeLocale(),roomId,value('svw-locale-field') as WorkshopLocaleField,
          $<HTMLTextAreaElement>('svw-locale-text').value,value('svw-locale-author'),Date.now());
        localePreview();status('Manual translation stored only in this local session. Export to preserve it.');
      }catch(e){status(String(e),false);}
    };
    button('svw-locale-remove').onclick=()=>{
      try{localeCurrent().remove(activeLocale(),roomId,value('svw-locale-field') as WorkshopLocaleField,
        Date.now());localePreview();
        status('Selected field will use source English copy.');
      }catch(e){status(String(e),false);}
    };
    button('svw-locale-complete').onclick=()=>{
      try{if(!confirm('Mark this fully translated language as manually reviewed? Only do this after checking all strings.'))return;
        localeCurrent().markReviewed(activeLocale(),true,value('svw-locale-author'),Date.now());
        localePreview();status('Human review acknowledgment saved locally; device testing is still required.');
      }catch(e){status(String(e),false);}
    };
    button('svw-locale-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopLocales(localeCurrent().archive,history.project),'shiftverse-workshop-translations.json');
        status('Translator-authored locale catalog exported locally.');
      }catch(e){status(String(e),false);}
    };
    button('svw-locale-import').onclick=()=>$<HTMLInputElement>('svw-locale-file').click();
    $<HTMLInputElement>('svw-locale-file').onchange=async e=>{
      const inputFile=e.currentTarget as HTMLInputElement,file=inputFile.files?.[0];inputFile.value='';if(!file)return;
      try{if(file.size>512*1024)throw new Error('Translation file exceeds 512 KiB.');
        const clean=decodeWorkshopLocales(await file.text(),history.project);
        if(!confirm(`Replace your private catalog with ${clean.languages.length} translated languages?`))return;
        localeCatalog=new WorkshopLocalizer(history.project,clean);localePreview();
        status('Translator catalog imported after revision validation.');
      }catch(e){status(String(e),false);}
    };
    button('svw-locale-reset').onclick=()=>{
      try{if(!confirm('Start a new empty translation catalog for this draft? Export the old one first.'))return;
        localeCatalog=new WorkshopLocalizer(history.project);localePreview();
      }catch(e){status(String(e),false);}
    };
    let noteBook:WorkshopAnnotationNotebook|null=null;
    let noteSource='';
    const observedForNotes=():WorkshopObservationRecord=>{
      if(!lastObserved)throw new Error('Stop a Workshop playtest before annotating its recording.');
      return lastObserved;
    };
    const noteCurrent=():WorkshopAnnotationNotebook=>{
      const observed=observedForNotes(),source=workshopAnnotationSource(observed);
      if(!noteBook||noteSource!==source.fingerprint){
        if(noteBook)throw new Error('The recording changed. Export your previous notebook and start a new one.');
        noteBook=new WorkshopAnnotationNotebook(observed);noteSource=source.fingerprint;
      }
      return noteBook;
    };
    const noteDisplay=()=>{$('svw-note-report').textContent=
      workshopAnnotationSummaryText(noteCurrent().summary());};
    button('svw-note-create').onclick=()=>{
      try{
        const book=noteCurrent();
        const entry=book.add({
          kind:value('svw-note-kind') as WorkshopAnnotationKind,
          title:value('svw-note-title'),note:value('svw-note-body'),author:value('svw-note-author'),
          frameStart:Number(value('svw-note-start')),frameEnd:Number(value('svw-note-end')),
          tags:value('svw-note-tags').split(',').map(t=>t.trim()).filter(Boolean)},Date.now());
        $<HTMLInputElement>('svw-note-id').value=entry.id;
        noteDisplay();status(`Private frame note ${entry.id} added to the selected observed run.`);
      }catch(e){status(String(e),false);}
    };
    button('svw-note-review').onclick=()=>{
      try{
        const note=noteCurrent().edit(value('svw-note-id'),{
          state:value('svw-note-state') as WorkshopAnnotationState,
          resolution:value('svw-note-resolution')},Date.now());
        noteDisplay();status(`Manual annotation state recorded for ${note.id}.`);
      }catch(e){status(String(e),false);}
    };
    button('svw-note-summary').onclick=()=>{try{noteDisplay();}catch(e){status(String(e),false);}};
    button('svw-note-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopAnnotations(noteCurrent().archive),
        'shiftverse-playtest-frame-notes.json');status('Private review notebook exported locally.');
      }catch(e){status(String(e),false);}
    };
    button('svw-note-import').onclick=()=>$<HTMLInputElement>('svw-note-file').click();
    $<HTMLInputElement>('svw-note-file').onchange=async e=>{
      const inputFile=e.currentTarget as HTMLInputElement,file=inputFile.files?.[0];inputFile.value='';
      if(!file)return;
      try{if(file.size>512*1024)throw new Error('Note file exceeds 512 KiB.');
        const record=observedForNotes(),source=workshopAnnotationSource(record);
        const archive=decodeWorkshopAnnotations(await file.text(),source);
        if(!confirm(`Replace private note notebook with ${archive.annotations.length} notes from this recording?`))return;
        noteBook=new WorkshopAnnotationNotebook(record,archive);noteSource=source.fingerprint;
        noteDisplay();status('Imported frame notes for the matching recorded run.');
      }catch(e){status(String(e),false);}
    };
    button('svw-note-new').onclick=()=>{
      try{const record=observedForNotes();
        if(!confirm('Begin an empty private notebook? Export old notes first.'))return;
        noteBook=new WorkshopAnnotationNotebook(record);noteSource=workshopAnnotationSource(record).fingerprint;
        noteDisplay();status('New local note notebook started.');
      }catch(e){status(String(e),false);}
    };
    let benchmark:WorkshopBenchmarkSession|null=null;
    let benchmarkReport:WorkshopBenchmarkReport|null=null;
    let benchmarkFrame=0;
    const benchmarkStop=()=>{
      if(benchmarkFrame){cancelAnimationFrame(benchmarkFrame);benchmarkFrame=0;}
      benchmark?.cancel();benchmark=null;
    };
    const benchmarkAdvance=()=>{
      benchmarkFrame=0;
      if(!benchmark||!details.open||options.getMode()!=='menu'){benchmarkStop();return;}
      try{
        benchmarkReport=benchmark.advance(240);
        $('svw-benchmark-report').textContent=workshopBenchmarkReportText(benchmarkReport);
        if(benchmark.state==='running')benchmarkFrame=requestAnimationFrame(benchmarkAdvance);
        else{benchmark=null;status('Local performance benchmark finished; inspect deterministic state checks.');}
      }catch(error){benchmarkStop();status(error instanceof Error?error.message:'Benchmark failed.',false);}
    };
    button('svw-benchmark-run').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop the active playtest before benchmarking.');
        if(!lastObserved)throw new Error('Record a custom-room run before benchmarking.');
        benchmarkStop();benchmarkReport=null;
        const config:Partial<WorkshopBenchmarkConfig>={
          repetitions:Number(value('svw-benchmark-repeats')),
          sampleEvery:Number(value('svw-benchmark-stride')),
          budgetMs:Number(value('svw-benchmark-budget')),
          maxFrames:Math.max(1,lastObserved.frames)};
        benchmark=new WorkshopBenchmarkSession(liveRoom().room,lastObserved,
          {createGame:options.createGame,campaignSize:options.campaignSize},
          config,()=>performance.now(),'this browser session');
        $('svw-benchmark-report').textContent='Running independent fixed-step simulations…';
        benchmarkFrame=requestAnimationFrame(benchmarkAdvance);
        status('Benchmark started locally; rendered frames and audio are excluded from timings.');
      }catch(error){benchmarkStop();status(error instanceof Error?error.message:'Benchmark unavailable.',false);}
    };
    button('svw-benchmark-stop').onclick=()=>{
      benchmarkStop();status('Benchmark cancelled. No save or draft was changed.');
    };
    button('svw-benchmark-export').onclick=()=>{
      if(!benchmarkReport){status('Complete a local benchmark before exporting.',false);return;}
      try{workshopDownloadFile(encodeWorkshopBenchmarkReport(benchmarkReport),
        'shiftverse-workshop-benchmark.json');status('Local benchmark exported.');}
      catch(error){status(error instanceof Error?error.message:'Benchmark export failed.',false);}
    };
    button('svw-benchmark-baseline').onclick=()=>$<HTMLInputElement>('svw-benchmark-file').click();
    $<HTMLInputElement>('svw-benchmark-file').onchange=async e=>{
      const source=e.currentTarget as HTMLInputElement,file=source.files?.[0];source.value='';
      if(!file)return;
      try{
        if(!benchmarkReport)throw new Error('Run the current benchmark before importing a comparison.');
        if(file.size>1024*1024)throw new Error('Comparison report exceeds 1 MiB.');
        const before=decodeWorkshopBenchmarkReport(await file.text());
        const comparison=compareWorkshopBenchmarkReports(before,benchmarkReport);
        $('svw-benchmark-report').textContent=workshopBenchmarkReportText(benchmarkReport)+'\n\n'+
          `Comparison compatible: ${comparison.compatible}. `+
          `p95 ratio: ${comparison.p95Ratio===null?'unavailable':comparison.p95Ratio.toFixed(3)}.\n`+
          comparison.warnings.join('\n');
        status('Prior local report compared; performance numbers require human interpretation.');
      }catch(error){status(error instanceof Error?error.message:'Benchmark comparison failed.',false);}
    };
    const currentStory=()=>decodeWorkshopStoryDocument(
      $<HTMLTextAreaElement>('svw-story-json').value);
    button('svw-story-generate').onclick=()=>{
      try{
        const doc=generateWorkshopStoryDraft(liveRoom().room,
          value('svw-story-author'),Date.now());
        $<HTMLTextAreaElement>('svw-story-json').value=encodeWorkshopStoryDocument(doc);
        $('svw-story-report').textContent=workshopStoryReviewText(workshopStoryReview(liveRoom().room,doc));
        status('Editable narrative draft generated; credit and review original wording before sharing.');
      }catch(error){status(error instanceof Error?error.message:'Story draft failed.',false);}
    };
    button('svw-story-review').onclick=()=>{
      try{
        $('svw-story-report').textContent=workshopStoryReviewText(
          workshopStoryReview(liveRoom().room,currentStory()));
        status('Reviewed narrative dependencies and accessibility checklist.');
      }catch(error){status(error instanceof Error?error.message:'Story review failed.',false);}
    };
    button('svw-story-preview').onclick=()=>{
      try{
        if(!lastObserved)throw new Error('Record a local playtest before previewing event-linked story.');
        if(lastObserved.room!==liveRoom().room.name)throw new Error('Recorded route belongs to a different room.');
        const doc=currentStory(),director=new WorkshopStoryDirector(doc);
        for(const point of lastObserved.points){
          director.tick({frame:point.frame,reality:point.reality,event:point.event??'',
            fragments:point.collected,relays:point.relays,
            remaining:Math.max(0,liveRoom().room.shards.length+
              (liveRoom().room.relays?.length??0)-point.collected-point.relays),
            faults:point.deaths,won:lastObserved.finished&&point.frame===lastObserved.frames,
            grounded:true,idleFrames:0});
        }
        const snapshot=director.close();
        $('svw-story-report').textContent=`Observed event preview: ${snapshot.transmissions.length} optional captions.\n`+
          snapshot.transmissions.map(line=>`Frame ${line.frame}: ${line.role.toUpperCase()} · ${line.title} — ${line.text}`).join('\n')+
          '\nSampled observations do not contain every event; this is only a narrative preview.';
        status('Previewed optional transmissions without modifying gameplay or official story.');
      }catch(error){status(error instanceof Error?error.message:'Story preview unavailable.',false);}
    };
    button('svw-story-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopStoryDocument(currentStory()),
        'shiftverse-workshop-story.json');status('Story document exported locally.');}
      catch(error){status(error instanceof Error?error.message:'Story export failed.',false);}
    };
    button('svw-story-import').onclick=()=>$<HTMLInputElement>('svw-story-file').click();
    $<HTMLInputElement>('svw-story-file').onchange=async e=>{
      const f=(e.currentTarget as HTMLInputElement).files?.[0];
      (e.currentTarget as HTMLInputElement).value='';if(!f)return;
      try{
        if(f.size>256*1024)throw new Error('Narrative file is larger than 256 KiB.');
        const doc=decodeWorkshopStoryDocument(await f.text());
        if(doc.room!==liveRoom().room.name)throw new Error('Narrative belongs to a different room.');
        if(!confirm(`Replace local narrative draft with ${doc.nodes.length} imported transmissions?`))return;
        $<HTMLTextAreaElement>('svw-story-json').value=encodeWorkshopStoryDocument(doc);
        $('svw-story-report').textContent=workshopStoryReviewText(workshopStoryReview(liveRoom().room,doc));
        status('Imported narrative draft for review; active gameplay is unchanged.');
      }catch(error){status(error instanceof Error?error.message:'Narrative import rejected.',false);}
    };
    let pacingReport:WorkshopPacingReport|null=null;
    const pacingDisplay=(detail='')=>{
      $('svw-pacing-report').textContent=pacingReport?
        workshopPacingReportText(pacingReport)+(detail?'\n\n'+detail:''):'No observation analyzed.';
    };
    button('svw-pacing-run').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop the detached sandbox before reviewing pacing.');
        if(!lastObserved||lastObserved.room!==liveRoom().room.name)
          throw new Error('Record a playtest for the currently selected room first.');
        pacingReport=analyzeWorkshopPacing(lastObserved,{
          idleFrames:Number(value('svw-pacing-idle')),
          objectiveGap:Number(value('svw-pacing-gap'))});
        pacingDisplay();status('Local pacing review completed; official progress unchanged.');
      }catch(error){status(error instanceof Error?error.message:'Pacing review failed.',false);}
    };
    button('svw-pacing-export').onclick=()=>{
      try{
        if(!pacingReport)throw new Error('Analyze a recorded playtest before exporting.');
        workshopDownloadFile(encodeWorkshopPacingReport(pacingReport),'shiftverse-workshop-pacing.json');
        status('Pacing report exported locally.');
      }catch(error){status(error instanceof Error?error.message:'Pacing export failed.',false);}
    };
    button('svw-pacing-compare').onclick=()=>$<HTMLInputElement>('svw-pacing-file').click();
    $<HTMLInputElement>('svw-pacing-file').onchange=async e=>{
      const file=(e.currentTarget as HTMLInputElement).files?.[0];
      (e.currentTarget as HTMLInputElement).value='';if(!file)return;
      try{
        if(!pacingReport)throw new Error('Review a current playtest before comparing.');
        if(file.size>1048576)throw new Error('Prior report exceeds 1 MiB.');
        const prior=decodeWorkshopPacingReport(await file.text());
        const comparison=compareWorkshopPacing(prior,pacingReport);
        pacingDisplay(comparison.observations.join('\n'));
        status('Compared pacing reports; changes are observations, not causal claims.');
      }catch(error){status(error instanceof Error?error.message:'Pacing comparison rejected.',false);}
    };
    let inputAuditReport:WorkshopInputAudit|null=null;
    const inputAuditDisplay=(detail='')=>{
      $('svw-input-report').textContent=inputAuditReport?
        workshopInputAuditText(inputAuditReport)+(detail?'\n\n'+detail:''):'No input trace analyzed.';
    };
    button('svw-input-run').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop the sandbox before reviewing controls.');
        if(!lastObserved||lastObserved.room!==liveRoom().room.name)
          throw new Error('Record a custom-room playtest before reviewing controls.');
        inputAuditReport=analyzeWorkshopInputTrace(lastObserved,liveRoom().room,{
          holdWarning:Number(value('svw-input-hold')),
          windowFrames:Number(value('svw-input-window'))});
        inputAuditDisplay();status('Recorded semantic controls reviewed; no input bindings were changed.');
      }catch(error){status(error instanceof Error?error.message:'Input review failed.',false);}
    };
    button('svw-input-export').onclick=()=>{
      try{
        if(!inputAuditReport)throw new Error('Review a recorded input trace before exporting.');
        workshopDownloadFile(encodeWorkshopInputAudit(inputAuditReport),'shiftverse-workshop-input-audit.json');
        status('Input review exported locally.');
      }catch(error){status(error instanceof Error?error.message:'Input export failed.',false);}
    };
    button('svw-input-compare').onclick=()=>$<HTMLInputElement>('svw-input-file').click();
    $<HTMLInputElement>('svw-input-file').onchange=async e=>{
      const file=(e.currentTarget as HTMLInputElement).files?.[0];
      (e.currentTarget as HTMLInputElement).value='';if(!file)return;
      try{
        if(!inputAuditReport)throw new Error('Review a current trace before comparing.');
        if(file.size>1048576)throw new Error('Input audit exceeds 1 MiB.');
        const prior=decodeWorkshopInputAudit(await file.text());
        const comparison=compareWorkshopInputAudits(prior,inputAuditReport);
        const details=[`Difference in frames: ${comparison.frameDelta}; coverage: ${comparison.coverageDelta}.`,
          ...comparison.pressChanges.map(item=>`${item.action}: ${item.delta} press edges`),
          ...comparison.notes];
        inputAuditDisplay(details.join('\n'));
        status('Compared semantic control traces; verify device-specific behavior separately.');
      }catch(error){status(error instanceof Error?error.message:'Input audit comparison rejected.',false);}
    };
    let riskTask:WorkshopRiskScanner|null=null;
    let riskReport:WorkshopRiskReport|null=null;
    let riskFrame=0;
    const riskStop=()=>{
      if(riskFrame){cancelAnimationFrame(riskFrame);riskFrame=0;}
      riskTask?.dispose();riskTask=null;
    };
    const riskAdvance=()=>{
      riskFrame=0;
      if(!riskTask||!details.open||options.getMode()!=='menu'){
        riskStop();return;
      }
      try{
        riskReport=riskTask.advance(240);
        $('svw-risk-report').textContent=workshopRiskReportText(riskReport);
        if(riskTask.state==='running')riskFrame=requestAnimationFrame(riskAdvance);
        else{riskTask=null;status('Recorded route hazard review completed.');}
      }catch(error){riskStop();status(error instanceof Error?error.message:'Hazard analysis failed.',false);}
    };
    button('svw-risk-run').onclick=()=>{
      try{
        if(!editing())throw new Error('Finish playtesting before analyzing the recording.');
        if(!lastObserved)throw new Error('Record a custom-room playtest before analyzing hazard exposure.');
        riskStop();riskReport=null;
        const config:Partial<WorkshopRiskConfig>={
          critical:Number(value('svw-risk-critical')),near:Number(value('svw-risk-near')),
          caution:Number(value('svw-risk-caution')),
          includeClosedGates:$<HTMLInputElement>('svw-risk-gates').checked,
          includePlatformGaps:$<HTMLInputElement>('svw-risk-gaps').checked};
        riskTask=new WorkshopRiskScanner(liveRoom().room,lastObserved,
          {createGame:options.createGame,campaignSize:options.campaignSize},config);
        $('svw-risk-report').textContent='Checking the observed route in a fresh simulation…';
        riskFrame=requestAnimationFrame(riskAdvance);
        status('Analyzing observed hazard proximity without modifying progress.');
      }catch(error){riskStop();status(error instanceof Error?error.message:'Hazard analysis unavailable.',false);}
    };
    button('svw-risk-stop').onclick=()=>{
      riskStop();status('Hazard review stopped. No draft was modified.');
    };
    button('svw-risk-export').onclick=()=>{
      if(!riskReport){status('Run an observed-route review before exporting.',false);return;}
      try{workshopDownloadFile(encodeWorkshopRiskReport(riskReport),
        'shiftverse-workshop-hazard-review.json');status('Hazard report exported locally.');}
      catch(error){status(error instanceof Error?error.message:'Unable to export hazard review.',false);}
    };
    let regressionSuite=newWorkshopRegressionSuite();
    let regressionRunner:WorkshopRegressionRunner|null=null;
    let regressionReport:WorkshopRegressionReport|null=null;
    let regressionTick=0;
    const regressionDisplay=(message?:string)=>{
      $('svw-regression-report').textContent=message??(regressionReport?
        workshopRegressionReportText(regressionReport):
        `${regressionSuite.cases.length} local cases recorded. Run to independently verify them.`);
    };
    const stopRegression=()=>{
      if(regressionTick){cancelAnimationFrame(regressionTick);regressionTick=0;}
      if(regressionRunner?.state==='running')regressionRunner.cancel();
    };
    const regressionAdvance=()=>{
      regressionTick=0;
      if(!regressionRunner||regressionRunner.state!=='running')return;
      if(!details.open||options.getMode()!=='menu'){
        stopRegression();regressionDisplay('Regression paused: the Workshop is not in the main menu.');return;
      }
      try{
        regressionReport=regressionRunner.advance(240);
        regressionDisplay();
        if(regressionRunner.state==='running')regressionTick=requestAnimationFrame(regressionAdvance);
        else status(`Regression complete: ${regressionReport.passed}/${regressionReport.total} cases passed.`);
      }catch(error){
        stopRegression();status(error instanceof Error?error.message:'Regression failed.',false);
      }
    };
    button('svw-regression-capture').onclick=()=>{
      try{
        if(!editing())throw new Error('Finish the current playtest before capturing a case.');
        if(!lastObserved)throw new Error('Record a custom-room playtest first.');
        const used=new Set(regressionSuite.cases.map(c=>c.id));let id='case-recording-1',i=1;
        while(used.has(id)){i++;id=`case-recording-${i}`;}
        const test=workshopRegressionFromObservation(liveRoom().room,lastObserved,id,
          $<HTMLInputElement>('svw-regression-title').value);
        regressionSuite=appendWorkshopRegressionCase(regressionSuite,test);
        regressionReport=null;regressionDisplay();
        status(`Captured ${test.totalFrames} recorded frames for independent regression verification.`);
      }catch(error){status(error instanceof Error?error.message:'Unable to capture replay.',false);}
    };
    button('svw-regression-run').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop the active playtest before regression verification.');
        if(!regressionSuite.cases.length)throw new Error('Capture or import at least one regression case first.');
        stopRegression();
        regressionRunner=new WorkshopRegressionRunner(regressionSuite,
          history.project.rooms.map(r=>r.room),
          {createGame:options.createGame,campaignSize:options.campaignSize});
        regressionReport=null;regressionRunner.start();regressionDisplay('Starting detached replay verification…');
        regressionTick=requestAnimationFrame(regressionAdvance);
        status('Checking recorded routes without changing the official campaign.');
      }catch(error){status(error instanceof Error?error.message:'Unable to start regressions.',false);}
    };
    button('svw-regression-cancel').onclick=()=>{
      stopRegression();regressionDisplay('Regression execution cancelled. Existing cases are unchanged.');
      status('Regression checks cancelled.');
    };
    button('svw-regression-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopRegressionSuite(regressionSuite),
        'shiftverse-room-regression-suite.json');status('Regression suite exported locally.');}
      catch(error){status(error instanceof Error?error.message:'Suite export failed.',false);}
    };
    button('svw-regression-import').onclick=()=>$<HTMLInputElement>('svw-regression-file').click();
    $<HTMLInputElement>('svw-regression-file').onchange=async e=>{
      const inputFile=e.currentTarget as HTMLInputElement,file=inputFile.files?.[0];inputFile.value='';
      if(!file)return;
      try{
        if(file.size>2*1024*1024)throw new Error('Regression file exceeds 2 MiB.');
        const next=decodeWorkshopRegressionSuite(await file.text());
        if(!confirm(`Replace ${regressionSuite.cases.length} local checks with ${next.cases.length} imported checks? The current project will not be changed.`))return;
        stopRegression();regressionSuite=next;regressionRunner=null;regressionReport=null;
        regressionDisplay();status('Imported regression cases; verify them against your draft before sharing.');
      }catch(error){status(error instanceof Error?error.message:'Suite import rejected.',false);}
    };
    button('svw-regression-report-export').onclick=()=>{
      if(!regressionReport){status('Run the regression suite before exporting a report.',false);return;}
      workshopDownloadFile(JSON.stringify(regressionReport,null,2)+'\n',
        'shiftverse-room-regression-results.json');status('Verification report exported locally.');
    };
    button('svw-regression-clear').onclick=()=>{
      if(!confirm('Discard all current local regression cases? Export first to retain them.'))return;
      stopRegression();regressionSuite=newWorkshopRegressionSuite();regressionRunner=null;
      regressionReport=null;regressionDisplay();status('Started an empty regression suite.');
    };
    regressionDisplay();
    let evidenceBundle=newWorkshopEvidenceBundle(history.project,'Workshop creator',Date.now());
    const evidenceAudit=()=>{
      const report=auditWorkshopEvidenceBundle(evidenceBundle,history.project);
      $('svw-evidence-report').textContent=workshopEvidenceAuditText(report);
      return report;
    };
    button('svw-evidence-add').onclick=()=>{
      try{
        if(!editing())throw new Error('Finish the playtest before attaching evidence.');
        const type=value('svw-evidence-kind') as WorkshopEvidenceType;
        const content:WorkshopEvidenceValue|undefined=type==='regressions'?regressionSuite:
          type==='benchmark'?benchmarkReport??undefined:
          type==='risk'?riskReport??undefined:
          type==='story'?currentStory():lastObserved??undefined;
        if(!content)throw new Error(`No ${type} artifact exists to attach. Run or create it first.`);
        let i=1;const ids=new Set(evidenceBundle.items.map(item=>item.id));
        while(ids.has(`evidence-${i}`))i++;
        evidenceBundle=attachWorkshopEvidence(evidenceBundle,{
          id:`evidence-${i}`,type,label:`${type} ${i}`,room:liveRoom().room.name,
          content,author:value('svw-evidence-author'),source:type==='story'?'authored':'captured'},Date.now());
        $<HTMLInputElement>('svw-evidence-id').value=`evidence-${i}`;
        evidenceAudit();status('Attached the selected local evidence; human review is still required.');
      }catch(error){status(error instanceof Error?error.message:'Evidence attachment rejected.',false);}
    };
    button('svw-evidence-audit').onclick=()=>{
      try{const r=evidenceAudit();status(`Evidence review: ${r.blockers} blockers and ${r.warnings} review cues.`);}
      catch(error){status(error instanceof Error?error.message:'Evidence audit unavailable.',false);}
    };
    button('svw-evidence-review').onclick=()=>{
      try{
        evidenceBundle=reviewWorkshopEvidence(evidenceBundle,
          value('svw-evidence-id'),value('svw-evidence-review-note'),Date.now());
        evidenceAudit();status('Human review note recorded locally.');
      }catch(error){status(error instanceof Error?error.message:'Review note rejected.',false);}
    };
    button('svw-evidence-discard').onclick=()=>{
      try{
        const id=value('svw-evidence-id');
        if(!confirm(`Discard ${id} from the local evidence archive?`))return;
        evidenceBundle=discardWorkshopEvidence(evidenceBundle,id,Date.now());
        evidenceAudit();status('Artifact discarded locally; the original source file is unchanged.');
      }catch(error){status(error instanceof Error?error.message:'Discard rejected.',false);}
    };
    button('svw-evidence-export').onclick=()=>{
      try{
        if(!confirm('Export the local evidence archive? It may contain private playtest notes or input recordings. Review the file before sharing.'))return;
        workshopDownloadFile(encodeWorkshopEvidenceBundle(evidenceBundle),
          'shiftverse-workshop-evidence.json');status('Local evidence archive exported.');
      }catch(error){status(error instanceof Error?error.message:'Evidence export failed.',false);}
    };
    button('svw-evidence-import').onclick=()=>$<HTMLInputElement>('svw-evidence-file').click();
    $<HTMLInputElement>('svw-evidence-file').onchange=async e=>{
      const target=e.currentTarget as HTMLInputElement,file=target.files?.[0];target.value='';
      if(!file)return;
      try{
        if(file.size>6*1024*1024)throw new Error('Evidence file exceeds 6 MiB.');
        const candidate=decodeWorkshopEvidenceBundle(await file.text());
        if(!confirm(`Replace your in-memory evidence archive with ${candidate.items.length} imported items? The game and levels will not change.`))return;
        evidenceBundle=candidate;evidenceAudit();status('Evidence archive imported for manual review.');
      }catch(error){status(error instanceof Error?error.message:'Evidence import was rejected.',false);}
    };
    button('svw-evidence-new').onclick=()=>{
      if(!confirm('Start a new empty evidence archive? Export existing local evidence first.'))return;
      evidenceBundle=newWorkshopEvidenceBundle(history.project,'Workshop creator',Date.now());
      evidenceAudit();status('Started a fresh private evidence archive.');
    };
    evidenceAudit();
    let motifReport:WorkshopMotifSurvey|null=null;
    let motifRevision='';
    button('svw-motif-run').onclick=()=>{
      try{
        if(!editing())throw new Error('Finish playtesting before surveying this revision.');
        const settings:WorkshopMotifOptions={resolution:Number($<HTMLInputElement>('svw-motif-grid').value),
          duplicateThreshold:Number($<HTMLInputElement>('svw-motif-threshold').value),
          hazardWeight:1.25,objectiveWeight:1.5};
        motifReport=surveyWorkshopMotifs(history.project,settings);
        motifRevision=workshopFingerprint(history.project);
        $('svw-motif-report').textContent=workshopMotifSurveyText(motifReport);
        status('Structural variety review complete; playtest to assess real puzzle differences.');
      }catch(e){status(String(e),false);}
    };
    button('svw-motif-export').onclick=()=>{
      try{
        if(!motifReport||motifRevision!==workshopFingerprint(history.project))
          throw new Error('Run the survey for the current draft revision first.');
        workshopDownloadFile(JSON.stringify(motifReport,null,2)+'\n','shiftverse-workshop-motif-survey.json');
      }catch(e){status(String(e),false);}
    };
    let reachReport:WorkshopReachabilityReport|null=null;
    let reachRevision='';
    button('svw-reach-run').onclick=()=>{
      try{
        if(!editing())throw new Error('End the detached playtest before reviewing the draft.');
        const settings:WorkshopReachabilityOptions={
          cell:Number($<HTMLInputElement>('svw-reach-cell').value),
          maxStates:Number($<HTMLInputElement>('svw-reach-budget').value),
          includeHazards:$<HTMLInputElement>('svw-reach-hazards').checked,
          treatMovingPlatformsAsSolid:$<HTMLInputElement>('svw-reach-platforms').checked
        };
        reachReport=probeWorkshopReachability(liveRoom().room,settings);
        reachRevision=workshopFingerprint(history.project)+'/'+roomId;
        $('svw-reach-report').textContent=workshopReachabilityText(reachReport);
        status('Optimistic geometry review complete. No route feasibility has been proven.');
      }catch(e){status(String(e),false);}
    };
    button('svw-reach-export').onclick=()=>{
      try{
        if(!reachReport||reachRevision!==workshopFingerprint(history.project)+'/'+roomId)
          throw new Error('Run a new probe for the current room revision before exporting.');
        workshopDownloadFile(JSON.stringify(reachReport,null,2)+'\n','shiftverse-workshop-reachability.json');
        status('Local optimistic grid report exported; validate conclusions with a real playthrough.');
      }catch(e){status(String(e),false);}
    };
    const stressOpts=()=>({createGame:options.createGame,campaignSize:options.campaignSize});
    const stressShow=()=>{if(stressSuite)$('svw-stress-report').textContent=workshopStressText(stressSuite.report());};
    button('svw-stress-start').onclick=()=>{
      try{
        if(!editing())throw new Error('Stop the active room playtest first.');
        const seed=Number($<HTMLInputElement>('svw-stress-seed').value);
        const cases=Number($<HTMLInputElement>('svw-stress-cases').value);
        const framesPerCase=Number($<HTMLInputElement>('svw-stress-frames').value);
        stressSuite=new WorkshopStressSuite(liveRoom().room,stressOpts(),{
          seed,cases,framesPerCase});stressWitness=null;stressRoom=roomId;stressShow();
        status('Seeded stress suite ready. Run two cases at a time to keep the browser responsive.');
      }catch(error){status(String(error),false);}
    };
    button('svw-stress-next').onclick=()=>{
      try{
        if(!stressSuite||stressRoom!==roomId)throw new Error('Start a stress suite for this room first.');
        const report=stressSuite.advance(2);stressShow();
        stressWitness=report.cases.find(c=>c.witness)?.witness??null;
        status(`${report.cases.length} cases tested · ${report.failing} observed invariant failures.`,report.failing===0);
      }catch(error){status(String(error),false);}
    };
    button('svw-stress-verify').onclick=()=>{
      try{if(!stressWitness||stressRoom!==roomId)throw new Error('No failure from this room is available.');
        const review=verifyWorkshopStressWitness(liveRoom().room,stressWitness,stressOpts());
        $('svw-stress-report').textContent=[...review.notes,
          review.current?`${review.current.code} · frame ${review.current.frame}`:'No failure'].join('\n');
        status(review.verified?'Violation reproduced in a fresh sandbox.':
          'The violation did not reproduce; investigate engine or room changes.',review.verified);
      }catch(error){status(String(error),false);}
    };
    button('svw-stress-minimize').onclick=()=>{
      try{if(!stressWitness||stressRoom!==roomId)throw new Error('No failure to reduce.');
        const result=minimizeWorkshopStressWitness(liveRoom().room,stressWitness,stressOpts(),12);
        if(!result.verified)throw new Error('Reduced failure did not verify.');
        stressWitness=result.witness;
        $('svw-stress-report').textContent=`Witness reduced by ${result.removed} frames after ${result.attempts} reruns.\n`+
          `${result.witness.violation.code} · frame ${result.witness.violation.frame}`;
        status('Reduced failure verified. Export a copy for manual bug reporting.');
      }catch(error){status(String(error),false);}
    };
    button('svw-stress-export').onclick=()=>{
      try{if(!stressWitness)throw new Error('No witnessed failure is available.');
        workshopDownloadFile(encodeWorkshopStressWitness(stressWitness),'shiftverse-stress-repro.json');
        status('Failure witness exported locally. No issue or PR was posted.');
      }catch(error){status(String(error),false);}
    };
    const releaseCheckSelect=$<HTMLSelectElement>('svw-release-check');
    for(const id of WORKSHOP_RELEASE_CHECKS)releaseCheckSelect.append(workshopSelectOption(id,id.replace(/-/g,' ')));
    const releaseText=()=>{
      const report=auditWorkshopRelease(history.project,releaseEvidence,
        {createGame:options.createGame,campaignSize:options.campaignSize});
      $('svw-release-report').textContent=workshopReleaseReportText(report);
      return report;
    };
    button('svw-release-update').onclick=()=>{
      try{
        const previous=releaseEvidence.info;
        releaseEvidence=setWorkshopReleaseInfo(releaseEvidence,{
          ...previous,creator:$<HTMLInputElement>('svw-release-author').value,
          license:$<HTMLInputElement>('svw-release-license').value,
          source:$<HTMLInputElement>('svw-release-source').value,
          assistanceUsed:$<HTMLInputElement>('svw-release-assisted').checked,
          assistanceDisclosure:$<HTMLTextAreaElement>('svw-release-disclosure').value,
          humanReview:$<HTMLTextAreaElement>('svw-release-review').value
        },Date.now());
        releaseText();status('Release credits updated locally; no publishing or GitHub write occurred.');
      }catch(error){status(String(error),false);}
    };
    button('svw-release-check-set').onclick=()=>{
      try{
        const outcome=$<HTMLSelectElement>('svw-release-result').value as WorkshopReleaseCheckStatus;
        const note=$<HTMLInputElement>('svw-release-note').value;
        if(outcome==='pass'&&!confirm('Did you personally perform this specific test and observe it passing?'))return;
        releaseEvidence=recordWorkshopReleaseCheck(releaseEvidence,
          releaseCheckSelect.value as WorkshopReleaseCheckId,outcome,note,Date.now());
        releaseText();status(`Recorded manual ${releaseCheckSelect.value} check as ${outcome}.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-release-route').onclick=()=>{
      try{
        const witness=routeFinder?.report().witness;
        if(!witness)throw new Error('First obtain an actual room win using the bounded route search.');
        const rerun=verifyWorkshopRoute(liveRoom().room,witness,{createGame:options.createGame,
          campaignSize:options.campaignSize,maxFrames:7200});
        if(!rerun.won)throw new Error('The route did not reproduce against the current room.');
        releaseEvidence=setWorkshopReleaseWitness(releaseEvidence,roomId,witness,Date.now());
        releaseText();status('A witnessed win was independently verified and recorded for release review.');
      }catch(error){status(String(error),false);}
    };
    button('svw-release-audit').onclick=()=>{
      try{const report=releaseText();
        status(`Review: ${report.blockers} blockers and ${report.reviews} outstanding checks. `+
          'This does not publish anything.',report.blockers===0);
      }catch(error){status(String(error),false);}
    };
    button('svw-release-export').onclick=()=>{
      try{workshopDownloadFile(encodeWorkshopReleaseEvidence(releaseEvidence),
        'shiftverse-workshop-release-evidence.json');
        status('Release review evidence exported locally.');
      }catch(error){status(String(error),false);}
    };
    const releaseFile=$<HTMLInputElement>('svw-release-file');
    button('svw-release-import').onclick=()=>releaseFile.click();
    releaseFile.onchange=async()=>{
      const file=releaseFile.files?.[0];releaseFile.value='';if(!file)return;
      if(file.size>2*1024*1024){status('Release evidence exceeds 2 MiB.',false);return;}
      try{const imported=decodeWorkshopReleaseEvidence(await file.text());
        if(!confirm('Replace the current local release review evidence with this file?'))return;
        releaseEvidence=imported;releaseText();
        status('Evidence imported; verify the project fingerprint and each check before publication.');
      }catch(error){status(String(error),false);}
    };
    const analyticsReport=()=>{
      $('svw-analytics-report').textContent=analyticsNotebook?
        `${analyticsNotebook.archive.name} · ${analyticsNotebook.size} run(s)\n`+
          workshopAnalyticsText(analyticsNotebook.summary()):'No local notebook. Add a playtest to begin.';
    };
    button('svw-analytics-add').onclick=()=>{
      try{
        const record=playObserver?.export()??lastObserved;
        if(!record)throw new Error('Record a Workshop playtest before collecting analytics.');
        if(!analyticsNotebook)analyticsNotebook=new WorkshopAnalyticsNotebook('Workshop playtest review',record.room,Date.now());
        const entry=analyticsNotebook.add(record,$<HTMLSelectElement>('svw-analytics-group').value as WorkshopRunGroup,
          $<HTMLInputElement>('svw-analytics-note').value,Date.now());
        analyticsReport();status(`Added local observation ${entry.id} to ${entry.group}.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-analytics-view').onclick=analyticsReport;
    button('svw-analytics-compare').onclick=()=>{
      try{if(!analyticsNotebook)throw new Error('Collect playtests in both groups first.');
        $('svw-analytics-report').textContent=workshopGroupComparisonText(analyticsNotebook.comparison());
      }catch(error){status(String(error),false);}
    };
    button('svw-analytics-new').onclick=()=>{
      if(analyticsNotebook&&analyticsNotebook.size&&
        !confirm('Discard this in-memory playtest notebook? Export it first to preserve results.'))return;
      analyticsNotebook=null;analyticsReport();status('New local notebook ready. Add a playtest observation.');
    };
    button('svw-analytics-export').onclick=()=>{
      try{if(!analyticsNotebook)throw new Error('No notebook has been created.');
        workshopDownloadFile(analyticsNotebook.export(),'shiftverse-playtest-analytics.json');
        status('Private notebook exported. No analytics were transmitted.');
      }catch(error){status(String(error),false);}
    };
    const analyticsFile=$<HTMLInputElement>('svw-analytics-file');
    button('svw-analytics-import').onclick=()=>analyticsFile.click();
    analyticsFile.onchange=async()=>{
      const file=analyticsFile.files?.[0];analyticsFile.value='';if(!file)return;
      if(file.size>4*1024*1024){status('Notebook file exceeds 4 MiB.',false);return;}
      try{const imported=WorkshopAnalyticsNotebook.import(await file.text());
        if(analyticsNotebook&&analyticsNotebook.size&&
          !confirm('Replace the current in-memory analytics notebook with this imported file?'))return;
        analyticsNotebook=imported;analyticsReport();status('Private local analytics imported.');
      }catch(error){status(String(error),false);}
    };
    const generatorOptions=():WorkshopGeneratorOptions=>{
      const source=(id:string)=>$<HTMLSelectElement>(id).value;
      const bool=(value:string)=>value==='auto'?undefined:value==='yes';
      return {theme:source('svw-generate-theme') as WorkshopGeneratorTheme,
        difficulty:Number(source('svw-generate-difficulty')) as 1|2|3|4|5,
        seed:Number($<HTMLInputElement>('svw-generate-seed').value),
        includeScanner:bool(source('svw-generate-scanner')),
        includePlatform:bool(source('svw-generate-platform'))};
    };
    button('svw-generate-preview').onclick=()=>{
      try{generatedDraft=generateWorkshopRoom(generatorOptions());
        generatedFrom=JSON.stringify(generatorOptions())+'|'+roomId+'|'+JSON.stringify(liveRoom().room);
        $('svw-generate-report').textContent=workshopGeneratorReview(generatedDraft);
        status('A deterministic room sketch is ready for review. It is not a witnessed solution.');
      }catch(error){generatedDraft=null;status(String(error),false);}
    };
    button('svw-generate-apply').onclick=()=>{
      try{
        if(!editing()||!generatedDraft)throw new Error('Stop playtesting and preview a room first.');
        const source=JSON.stringify(generatorOptions())+'|'+roomId+'|'+JSON.stringify(liveRoom().room);
        if(source!==generatedFrom)throw new Error('Generator settings or room changed since preview. Preview again.');
        if(!confirm('Replace your selected draft room with generated geometry? This is undoable, but still needs a real playthrough.'))return;
        history.commit({kind:'room-replace',roomId,room:generatedDraft.room,title:liveRoom().title});
        selected=null;groupRefs=[];renderAll();
        status('Generated room was applied to the local workshop. Use Playtest to verify solvability.');
      }catch(error){status(String(error),false);}
    };
    button('svw-generate-export').onclick=()=>{
      try{
        const count=Number($<HTMLInputElement>('svw-generate-count').value);
        const project=workshopGeneratorToProject(generatorOptions(),count,Date.now());
        workshopDownloadFile(encodeWorkshop(project),'shiftverse-generated-workshop.json');
        status(`Exported ${count} structurally validated sketches. Your current draft was not changed.`);
      }catch(error){status(String(error),false);}
    };
    const groupReport=(line:string)=>{$('svw-group-report').textContent=line;};
    const cleanGroup=()=>{
      groupRefs=groupRefs.filter(ref=>ref.roomId===roomId&&
        Number.isSafeInteger(ref.index)&&ref.index>=0&&
        ref.index<((liveRoom().room[ref.layer]??[]) as WorkshopObject[]).length);
      return groupRefs.slice();
    };
    const groupAction=(action:WorkshopTransform)=>{
      try{
        if(!editing())throw new Error('Stop local playtesting before editing geometry.');
        const refs=cleanGroup();const preview=previewWorkshopTransform(history.project,refs,action);
        groupReport(workshopCompositionSummary(preview));
        if(!confirm('Apply this group transformation to the local draft? You can undo it.'))return;
        history.commit({kind:'bulk',actions:preview.actions});
        selected=null;groupRefs=[];renderAll();
        status(`Applied ${preview.actions.length} group edits. Undo is available.`);
      }catch(error){status(error instanceof Error?error.message:'Group transform failed.',false);}
    };
    button('svw-group-add').onclick=()=>{
      if(!editing()||!selected){status('Choose an editable object from the inspector first.',false);return;}
      cleanGroup();if(!groupRefs.some(ref=>ref.roomId===selected!.roomId&&ref.layer===selected!.layer&&ref.index===selected!.index))
        groupRefs.push({...selected});
      groupReport(`${groupRefs.length} object(s) selected for a single atomic transform.`);
    };
    button('svw-group-clear').onclick=()=>{groupRefs=[];groupReport('Group selection cleared.');};
    button('svw-group-copy').onclick=()=>{
      try{groupStencil=createWorkshopStencil(history.project,cleanGroup());
        groupReport(`${groupStencil.objects.length} objects copied into local stencil memory.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-group-export').onclick=()=>{
      try{if(!groupStencil)throw new Error('Copy a selected group first.');
        workshopDownloadFile(encodeWorkshopStencil(groupStencil),'shiftverse-stencil.json');
        status('Stencil exported as a local file.');}
      catch(error){status(String(error),false);}
    };
    const groupFile=$<HTMLInputElement>('svw-group-file');
    button('svw-group-import').onclick=()=>groupFile.click();
    groupFile.onchange=async()=>{
      const file=groupFile.files?.[0];groupFile.value='';if(!file)return;
      if(file.size>48*1024){status('Stencil exceeds the 48 KiB limit.',false);return;}
      try{groupStencil=decodeWorkshopStencil(await file.text());
        groupReport(`Imported ${groupStencil.objects.length} stencil objects. Review placement before applying.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-group-translate').onclick=()=>groupAction({kind:'translate',
      dx:Number($<HTMLInputElement>('svw-group-x').value),
      dy:Number($<HTMLInputElement>('svw-group-y').value)});
    button('svw-group-flipx').onclick=()=>groupAction({kind:'reflect-x',anchor:W/2});
    button('svw-group-flipy').onclick=()=>groupAction({kind:'reflect-y',anchor:H/2});
    button('svw-group-snap').onclick=()=>groupAction({kind:'snap',grid});
    button('svw-group-paste').onclick=()=>{
      try{
        if(!editing()||!groupStencil)throw new Error('Import or copy a stencil before pasting.');
        const at={x:Number($<HTMLInputElement>('svw-group-px').value),
          y:Number($<HTMLInputElement>('svw-group-py').value)};
        const preview=previewWorkshopPaste(history.project,roomId,groupStencil,at);
        groupReport(workshopCompositionSummary(preview));
        if(!confirm('Apply this validated stencil paste to your current draft?'))return;
        history.commit({kind:'bulk',actions:preview.actions});renderAll();
        status(`${preview.objects.length} stencil objects inserted. Undo is available.`);
      }catch(error){status(String(error),false);}
    };
    button('svw-debug-load').onclick=()=>{
      const recording=playObserver?.export()??lastObserved;
      if(!recording){status('Record and stop a local workshop playtest first.',false);return;}
      if(recording.room!==liveRoom().room.name){
        status('The last observation belongs to a different room. Select that room first.',false);return;}
      try{
        debugTime?.dispose();debugTime=new WorkshopTimeTravel(liveRoom().room,
          {createGame:options.createGame,campaignSize:options.campaignSize,maxFrames:2400});
        const count=Math.min(2400,recording.inputs.length);
        for(let start=0;start<count;start+=120){
          const block=recording.inputs.slice(start,start+120).map(i=>({
            left:i.left,right:i.right,jump:i.jump,shift:i.shift,echo:i.echo,
            ...(i.select===undefined?{}:{reality:i.select})
          }));
          debugTime.appendMany(block);
          if(debugTime.report().state.stage==='won')break;
        }
        debugReadout();status(recording.inputs.length>count?
          'Time-travel loaded the first 2,400 frames; later frames are not included.':
          'Detached timeline reconstructed. Compare against your original observations before reporting a regression.');
      }catch(error){debugTime?.dispose();debugTime=null;
        status(error instanceof Error?error.message:'Unable to reconstruct timeline.',false);}
    };
    button('svw-debug-back').onclick=()=>{try{debugTime?.rewind();debugReadout();}
      catch(error){status(String(error),false);}};
    button('svw-debug-next').onclick=()=>{try{debugTime?.forward();debugReadout();}
      catch(error){status(String(error),false);}};
    button('svw-debug-seek').onclick=()=>{
      try{if(!debugTime)throw new Error('Load a recorded playtest first.');
        const frame=Number($<HTMLInputElement>('svw-debug-frame').value);
        debugTime.seek(frame);debugReadout();
      }catch(error){status(String(error),false);}
    };
    button('svw-debug-checkpoint').onclick=()=>{
      try{if(!debugTime)throw new Error('Load a recording before marking checkpoints.');
        debugTime.checkpoint(`Reviewed frame ${debugTime.frame}`);debugReadout();
      }catch(error){status(String(error),false);}
    };
    button('svw-debug-audit').onclick=()=>{
      try{if(!debugTime)throw new Error('No timeline loaded.');
        const report=debugTime.audit();debugReadout();
        status(report.summary,report.ok);
      }catch(error){status(String(error),false);}
    };
    button('svw-debug-export').onclick=()=>{
      try{if(!debugTime)throw new Error('No timeline loaded.');
        workshopDownloadFile(debugTime.export(),'shiftverse-debug-timeline.json');
        status('Detached timeline exported. No browser save was modified.');
      }catch(error){status(String(error),false);}
    };
    button('svw-route-start').onclick=()=>{
      if(!editing()){status('Stop the sandbox before inspecting route candidates.',false);return;}
      try{routeFinder=new WorkshopRouteFinder(liveRoom().room,
        {createGame:options.createGame,campaignSize:options.campaignSize,
          maxCandidates:60,maxFrames:900,seed:1701,beamWidth:10,maxMacros:10});
        routeFinder.start();
        $('svw-route-report').textContent=workshopRouteText(routeFinder.report());
        status('Bounded search initialized. No result is a proof until a real win is witnessed.');
      }catch(error){status(error instanceof Error?error.message:'Route search unavailable.',false);}
    };
    button('svw-route-next').onclick=()=>{
      if(!routeFinder||routeFinder.state==='ready'){
        status('Start a room search first.',false);return;
      }
      try{const report=routeFinder.advance(5);
        $('svw-route-report').textContent=workshopRouteText(report);
        status(report.state==='solved'?'A room win was witnessed in a separate simulation. Verify the route before sharing.':
          `Tested ${report.attempted} candidates; search ${report.state}. This does not prove solvability.`);
      }catch(error){status(error instanceof Error?error.message:'Route search stopped.',false);}
    };
    button('svw-route-export').onclick=()=>{
      const witness=routeFinder?.report().witness;
      if(!witness){status('No witnessed solution available to export.',false);return;}
      try{const result=verifyWorkshopRoute(liveRoom().room,witness,
        {createGame:options.createGame,campaignSize:options.campaignSize,maxFrames:900});
        if(!result.won){status('Route verification did not reproduce the win.',false);return;}
        $<HTMLTextAreaElement>('svw-script-json').value=encodeWorkshopScript(workshopRouteToScript(witness));
        status('Verified candidate copied into the script editor. Re-run its assertions before sharing.');
      }catch(error){status(error instanceof Error?error.message:'Unable to export route.',false);}
    };
    button('svw-script-example').onclick=()=>{
      $<HTMLTextAreaElement>('svw-script-json').value=encodeWorkshopScript(workshopScriptExample(liveRoom().room.name));
      status('Example script loaded. Customize it before running; this is not a certified solution.');
    };
    button('svw-script-export').onclick=()=>{
      try{const content=$<HTMLTextAreaElement>('svw-script-json').value;
        workshopDownloadFile(encodeWorkshopScript(decodeWorkshopScript(content)),'shiftverse-script.json');
        status('Script exported locally.');
      }catch(error){status(error instanceof Error?error.message:'Script export failed.',false);}
    };
    button('svw-script-run').onclick=()=>{
      if(!editing())return;
      try{
        const script=decodeWorkshopScript($<HTMLTextAreaElement>('svw-script-json').value);
        const runner=new WorkshopScriptRunner(liveRoom().room,{createGame:options.createGame,campaignSize:options.campaignSize},script);
        scriptRunner=runner;playtest=runner.sandbox;runner.start();input.reset();accumulator=0;frameLast=0;
        renderAll();ensureFrame();status('Running deterministic inputs on a separate, disposable custom room.');
      }catch(error){status(error instanceof Error?error.message:'Unable to start scripted test.',false);}
    };
    const challengeSelect=$<HTMLSelectElement>('svw-challenge');
    for(const preset of workshopChallengePresets())challengeSelect.append(workshopSelectOption(preset.id,preset.label));
    button('svw-play').onclick=()=>{
      try{
        const project=history.project;
        if(inspectWorkshop(project).some(issue=>issue.severity==='error')){
          status('Fix geometry errors before starting a custom-room playtest.',false);return;
        }
        challenge=new WorkshopChallenge(liveRoom().room,{createGame:options.createGame,campaignSize:options.campaignSize},
          workshopRule(challengeSelect.value as WorkshopChallengePreset));
        playtest=challenge.sandbox;challenge.start();
        playObserver=new WorkshopObservation(liveRoom().room.name);playObserver.begin(playtest.summary());
        input.reset();accumulator=0;frameLast=0;renderAll();ensureFrame();
        $<HTMLCanvasElement>('svw-canvas').focus({preventScroll:true});
        status('Playtesting in a separate simulation. Official campaign progress is unchanged.');
      }catch(error){status(error instanceof Error?error.message:'Playtest could not start.',false);}
    };
    button('svw-pause').onclick=()=>{
      if(!playtest)return;
      if(scriptRunner){status('Scripted tests cannot be paused; stop the sandbox instead.',false);return;}
      if(challenge?.stage==='running'){challenge.pause();input.reset();}
      else if(challenge?.stage==='paused')challenge.resume();
      else status('Stop this completed or failed challenge to start another.',false);
      renderButtons();renderMap();
    };
    button('svw-restart').onclick=()=>{if(scriptRunner){status('Stop and rerun the test plan instead of restarting.',false);return;}
      if(!challenge)return;
      try{challenge.restart();input.reset();renderMap();}
      catch(error){status(String(error),false);}
    };
    button('svw-stop').onclick=()=>{stopSandbox();status('Sandbox stopped. Back in local edit mode.');};
    const keydown=(event:KeyboardEvent)=>{
      if(scriptRunner)return;
      if(!details.open||!playtest||playtest.stage!=='playing'||options.getMode()!=='menu')return;
      const active=document.activeElement;
      if(active!==$<HTMLCanvasElement>('svw-canvas'))return;
      const mapped=controlMapper.keyDown(event.code,event.repeat);
      if(mapped.reason==='edge action repeat suppressed'){event.preventDefault();return;}
      if(input.keyDown(mapped.canonical??event.code,event.repeat))event.preventDefault();
    };
    const keyup=(event:KeyboardEvent)=>{if(!details.open)return;input.keyUp(controlMapper.keyUp(event.code).canonical??event.code);};
    const blur=()=>{challenge?.pause();input.reset();controlMapper.reset();renderButtons();};
    window.addEventListener('keydown',keydown);
    window.addEventListener('keyup',keyup);
    window.addEventListener('blur',blur);
    const visibility=()=>{if(document.hidden)blur();};document.addEventListener('visibilitychange',visibility);
    const onToggle=()=>{
      if(details.open){if(options.getMode()!=='menu'){
          details.open=false;status('Open the Workshop from the main menu.',false);return;
        }
        renderAll();ensureFrame();details.dataset.ready='true';
      }else{delete details.dataset.ready;challenge?.pause();input.reset();if(raf){cancelAnimationFrame(raf);raf=0;}}
    };
    details.addEventListener('toggle',onToggle);
    renderAll();
    return {
      get open(){return details.open;},
      get dirty(){return history.status.dirty;},
      get project(){return history.project;},
      show(){if(disposed)return;if(options.getMode()!=='menu')throw new Error('Workshop can only open from the main menu.');
        details.open=true;renderAll();ensureFrame();details.scrollIntoView({block:'nearest',behavior:'auto'});},
      hide(){if(disposed)return;details.open=false;onToggle();},
      dispose(){if(disposed)return;disposed=true;benchmarkStop();riskStop();stopRegression();debugTime?.dispose();stopSandbox();if(raf)cancelAnimationFrame(raf);
        window.removeEventListener('keydown',keydown);window.removeEventListener('keyup',keyup);
        window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);
        details.removeEventListener('toggle',onToggle);details.remove();css.remove();}
    };
  }
}
