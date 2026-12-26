/* The deployed version, shown in the footer so you can tell which build is
   running. Keep in step with VERSION in sw.js. */
const APP_VERSION = 'split-v35';
/* ============================ STATE ============================ */
const state = { goal:'muscle', split:'auto', days:4, exp:'intermediate', equip:'gym', length:45,
                abs:false, cardio:'all', unit:'kg', bw:'',
                max:{bench:'',squat:'',deadlift:'',press:'',row:''} };
/* Each log is stored against the specific occurrence you did it on
   (week + day + slot + exercise), so it never bleeds onto other days or
   weeks. History for the same exercise drives suggestions for next time. */
const LOG = { sets:{} };  // `${week}:${di}:${li}:${name}` (or `hist:name`) -> entry
let PROGRAM = null, WEEK = 1, EDIT = null;
/* Difficulty picked before any set of that lift is logged — held here until
   there is an entry to attach it to. */
const PENDING_DIFF = {};
/* Which set row to focus after the next render: null = the first one,
   {row:-1} = leave focus where it is. */
let FOCUS = null;
/* Whether the movement demo is shown large — stays as you leave it. */
let BIGDEMO = false;

function occKey(di,li,name){ return `${WEEK}:${di}:${li}:${name}`; }
/* Most recent logged entry for an exercise, across every day/week — used to
   suggest a starting weight/reps the next time it comes up. */
function lastForName(name){
  let best=null;
  for(const k in LOG.sets){ const e=LOG.sets[k];
    if(e && e.name===name && (!best || (e.ts||0)>=(best.ts||0))) best=e; }
  return best;
}
function loggedNames(){ const s=new Set(); for(const k in LOG.sets){ const e=LOG.sets[k]; if(e&&e.name) s.add(e.name); } return s; }

/* persistence — survives reloads on a served page (https or localhost);
   silent no-op if storage is blocked (e.g. opened directly as a file://). */
function saveStore(){ try{ localStorage.setItem('split_log_v2', JSON.stringify(LOG.sets)); }catch(e){} }
/* Sets are positional: `null` marks a set that hasn't been logged yet, so a
   lift logged one set at a time keeps every set on its own slot. Trailing
   blanks are trimmed. */
function trimSets(a){ let n=a.length; while(n>0 && a[n-1]==null) n--; return a.slice(0,n); }
/* Bring any stored entry up to the per-set shape {unit,type,sets:[{w,r}],diff,
   e1rm}. Older logs held a single {weight,reps,...}; convert them to one set. */
function normalizeEntry(e){
  if(!e || typeof e!=='object') return null;
  if(Array.isArray(e.sets)){
    const first=e.sets.filter(s=>s)[0];
    const diff=(e.diff && DIFF_BY[e.diff]) ? e.diff : null;
    if(e.metric==='mins' || (first && first.min!=null)){
      const sets=trimSets(e.sets.map(s=> s && s.min>0 ? {min:s.min} : null));
      return sets.some(s=>s) ? {unit:e.unit||'kg', metric:'mins', sets, diff, e1rm:null} : null;
    }
    if(e.metric==='time' || (first && first.sec!=null)){
      const sets=trimSets(e.sets.map(s=> s && s.sec>0 ? {sec:s.sec} : null));
      return sets.some(s=>s) ? {unit:e.unit||'kg', metric:'time', sets, diff, e1rm:null} : null;
    }
    const sets=trimSets(e.sets.map(s=> s && s.r>0 ? {w:s.w>0?s.w:0, r:s.r} : null));
    if(!sets.some(s=>s)) return null;
    const metric = e.metric || (sets.some(s=>s&&s.w>0)||e.type ? 'weight' : 'reps');
    const out={unit:e.unit||'kg', type:e.type, sets, metric, diff, e1rm:null};
    out.e1rm = metric==='weight' ? (e.e1rm!=null?e.e1rm:bestE1RM(out)) : null;
    return out;
  }
  const r=parseInt(e.reps,10); if(!(r>0)) return null;
  const w=e.weight>0?e.weight:0;
  const metric = (w>0||e.type) ? 'weight' : 'reps';
  const out={unit:e.unit||'kg', type:e.type, sets:[{w,r}], metric, diff:null, e1rm:null};
  out.e1rm = metric==='weight' ? (e.e1rm!=null?e.e1rm:bestE1RM(out)) : null;
  return out;
}
function loadStore(){ try{
  const r2=localStorage.getItem('split_log_v2');
  if(r2){ const o=JSON.parse(r2);
    if(o&&typeof o==='object'){ const out={};
      for(const k in o){ const n=normalizeEntry(o[k]); if(n){ n.name=o[k].name; n.ts=o[k].ts||0; if(o[k].addon) n.addon=o[k].addon; out[k]=n; } }
      LOG.sets=out; }
    return; }
  // migrate the old name-keyed store: those become history-only suggestions
  const r1=localStorage.getItem('split_log_v1');
  if(r1){ const o=JSON.parse(r1);
    if(o&&typeof o==='object'){ for(const name in o){ const n=normalizeEntry(o[name]); if(n){ n.name=name; n.ts=0; LOG.sets['hist:'+name]=n; } } } }
}catch(e){} }

/* Whole-session persistence: the brief, the generated program and the current
   week — so a reload drops you back exactly where you left off. */
function saveSession(){
  try{ localStorage.setItem('split_session_v1', JSON.stringify({state, program:PROGRAM, week:WEEK})); }catch(e){}
}
function loadSession(){
  try{ const r=localStorage.getItem('split_session_v1'); if(!r) return null;
       const o=JSON.parse(r); return (o && o.state) ? o : null; }catch(e){ return null; }
}

/* Reflect the current `state` back onto the brief controls (after a restore). */
function syncBriefUI(){
  document.querySelectorAll('.chips').forEach(group=>{
    const val=String(state[group.dataset.key]);
    group.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed', c.dataset.val===val?'true':'false'));
  });
  document.getElementById('bw').value = state.bw || '';
  document.querySelectorAll('input[data-max]').forEach(inp=>{ inp.value = (state.max&&state.max[inp.dataset.max]) || ''; });
  absBtn.setAttribute('aria-checked', state.abs?'true':'false');
  cardioBtn.setAttribute('aria-checked', cardioOn()?'true':'false');
}

document.querySelectorAll('.chips').forEach(group=>{
  const key = group.dataset.key;
  group.addEventListener('click', e=>{
    const btn = e.target.closest('.chip'); if(!btn) return;
    group.querySelectorAll('.chip').forEach(c=>c.setAttribute('aria-pressed','false'));
    btn.setAttribute('aria-pressed','true');
    const v = btn.dataset.val;
    state[key] = (key==='days'||key==='length') ? parseInt(v,10) : v;
    saveSession();
  });
});
document.getElementById('bw').addEventListener('input',e=>{ state.bw=e.target.value; saveSession(); });
document.querySelectorAll('input[data-max]').forEach(inp=>{
  inp.addEventListener('input',e=>{ state.max[e.target.dataset.max]=e.target.value; saveSession(); });
});
const absBtn=document.getElementById('absToggle');
absBtn.addEventListener('click',()=>{ state.abs=!state.abs; absBtn.setAttribute('aria-checked', state.abs?'true':'false'); saveSession(); });
const cardioBtn=document.getElementById('cardioToggle');
cardioBtn.addEventListener('click',()=>{
  state.cardio = cardioOn() ? 'none' : 'all';
  cardioBtn.setAttribute('aria-checked', cardioOn()?'true':'false');
  saveSession();
});

/* ===================== RENDER ===================== */
/* Estimated 1RM of a single set (Epley). Dumbbell weight is per-hand, so the
   working load is doubled. Returns null for a set with no external load. */
function setE1RM(entry, s){
  const total = entry.type==='dumbbell' ? s.w*2 : s.w;
  return total>0 ? total*(1+s.r/30) : null;
}
function bestE1RM(entry){
  let best=null;
  entry.sets.forEach(s=>{ if(!s) return; const e=setE1RM(entry,s); if(e!=null && (best===null||e>best)) best=e; });
  return best;
}
function doneSets(entry){ return entry && entry.sets ? entry.sets.filter(Boolean).length : 0; }
function lastBanked(entry){ const a=(entry&&entry.sets||[]).filter(Boolean); return a.length?a[a.length-1]:null; }
function logMode(l){
  if(l.cardio) return 'mins';                                // a cardio session
  if(l.w) return 'weight';                                   // external load
  if(typeof isTimedExercise==='function' && isTimedExercise(l.name)) return 'time'; // holds and carries
  return 'reps';                                             // bodyweight reps
}
/* Minutes to start from for a session that has never been logged: read them off
   the prescription, but only when it is a plain duration — "5 × 3 min hard"
   is not 3 minutes of work. */
function rxMinutes(rx){
  if(!rx || /[×x]/.test(rx)) return '';
  const m=String(rx).match(/(\d+)\s*(?:–\s*\d+\s*)?min/);
  return m ? m[1] : '';
}
/* Seconds to start a hold from, read off a timed prescription ("30–45 s"
   starts at 30). Anything else starts blank. */
function rxSeconds(rx){
  const m=String(rx||'').match(/^(\d+)(?:\s*–\s*\d+)?\s*s(?:\s*\/\s*side)?$/);
  return m ? m[1] : '';
}
function nextMins(m, diff){
  const d=diff&&DIFF_BY[diff];
  if(!d || !d.rep) return m;
  return Math.max(5, Math.round(m*(d.rep>0?1.1:0.9)/5)*5);
}
function loggedText(l, entry){
  const u=entry.unit, dh=entry.type==='dumbbell'?'/hand':'';
  const join=parts=>parts.join(' · ');                 // “—” marks a set not logged yet
  if(entry.metric==='mins'){
    const m=entry.sets.filter(Boolean).reduce((n,s)=>n+s.min,0);
    return `logged ${m} min`;
  }
  if(entry.metric==='time'){
    return `logged ${join(entry.sets.map(s=> s ? s.sec : '—'))} s`;
  }
  if(entry.metric==='weight' || l.w){
    const parts=entry.sets.map(s=> !s ? '—' : (s.w>0 ? `${fmt(s.w)}×${s.r}` : `bw×${s.r}`));
    return `logged ${join(parts)} ${u}${dh}`;
  }
  // bodyweight reps — show added weight only if the lifter used some
  const weighted = entry.sets.some(s=>s && s.w>0);
  if(weighted){
    const parts=entry.sets.map(s=> !s ? '—' : (s.w>0 ? `+${fmt(s.w)}×${s.r}` : `bw×${s.r}`));
    return `logged ${join(parts)} reps (+${u})`;
  }
  return `logged ${join(entry.sets.map(s=> s ? s.r : '—'))} reps`;
}
function diffChip(entry, cls){
  const d = entry && entry.diff && DIFF_BY[entry.diff];
  return d ? ` <span class="diff d-${d.k} ${cls||''}">${d.short}</span>` : '';
}
/* The current week's training days (each week has its own exercise picks over
   the same fixed structure). Falls back to the single-week shape for sessions
   saved before week-to-week variation existed. */
function curWeekdays(){ return (PROGRAM.weeks && PROGRAM.weeks[WEEK]) || PROGRAM.weekdays; }
function renderProgram(animate){
  const p=PROGRAM, wi=WEEK_INFO[WEEK], factor=WEEK_FACTOR[WEEK];
  const anchors=anchorMaxes(), unit=state.unit;
  const logNames=loggedNames(), anyLog=logNames.size>0;
  const anchorsAvail=Object.values(anchors).some(v=>v);
  const prog=document.getElementById('program');
  const today=(new Date().getDay()+6)%7;          // WEEKDAYS starts on Monday
  let totalSets=0, daysHTML='', delay=0;

  curWeekdays().forEach((d,di)=>{
    if(d.rest){
      daysHTML+=`<div class="day rest${di===today?' today':''}"><span class="dow">${d.label}</span><span class="rfocus">Rest</span>
        <span class="rnote">${restNotes[d.label.charCodeAt(0)%restNotes.length]}</span></div>`;
      return;
    }
    delay+=0.06; let finisherShown=false, blockShown=null, cardioShown=null, secShown=null, liftsHTML='';
    d.lifts.forEach(l=>{ const v=weekAdjust(l.base,WEEK,l.compound); if(v.sets) totalSets+=parseInt(v.sets,10); });
    const folds=foldBlocks(d);                        // stretching blocks: folded, at the bottom
    const renderLift=(l,li)=>{
      if(l.finisher && !finisherShown){ liftsHTML+=`<div class="finisher-label">＋ Abs finisher</div>`; finisherShown=true; }
      if(l.cardio && !d.cardioDay && l.cardio!==cardioShown){
        cardioShown=l.cardio;
        liftsHTML+=`<div class="finisher-label cardio-label">＋ ${l.cardio}</div>`;
      }
      if(l.addon && l.addon!==blockShown){
        blockShown=l.addon;
        liftsHTML+=`<div class="finisher-label addon-label">＋ ${l.addon}
          <button class="blockrm" data-di="${di}" data-title="${l.addon}" title="Remove this block" aria-label="Remove the ${l.addon} block">✕</button></div>`;
        secShown=null;
      }
      // a routine's own sections (A · Mobility, B · Active control …)
      if(l.addon && l.sec && l.sec!==secShown){ secShown=l.sec; liftsHTML+=`<div class="sec-label">${l.sec}</div>`; }
      const v=weekAdjust(l.base,WEEK,l.compound);
      const mode = logMode(l);
      const rxTxt = v.sets ? (mode==='time' ? `${v.sets} × ${/\d\s*s(\s*\/\s*side)?$/.test(v.reps) ? v.reps : 'hold'}` : `${v.sets} × ${v.reps}`) : v.reps;
      const done = LOG.sets[occKey(di,li,l.name)];       // logged on THIS day/week
      const suggest = done ? null : lastForName(l.name);  // else: last time you did it
      const src = done || suggest;                        // prefill source for the logger
      let metaTxt=v.rest, num='';
      if(v.sets!==''){
        const load=suggestLoad(l, v.reps, WEEK, anchors, unit);
        if(load && !(load.bw && l.group==='mobility')){ metaTxt=`<span class="load">${load.txt}</span> · ${v.rest}`; if(load.num!=null) num=load.num; }
        else if(l.group==='mobility') metaTxt = v.rest && v.rest!=='—' ? `${v.rest} rest` : '';
      }
      const key=`${di}:${li}`;
      const loggable = v.sets!=='' || mode==='mins';
      const open = EDIT===key;
      let loggedLine='';
      if(done){
        const be=bestE1RM(done);
        const beTxt = be!=null ? ` <span class="e1rm">e1RM ${fmt(Math.round(be))} ${done.unit}</span>` : '';
        const nWant=parseInt(v.sets,10)||0, nDone=doneSets(done);
        const partTxt = (nWant && nDone<nWant) ? ` <span class="part">${nDone}/${nWant} sets</span>` : '';
        loggedLine = `<div class="logged">✓ ${loggedText(l,done)}${beTxt}${partTxt}${diffChip(done)}</div>`;
      } else if(suggest){
        loggedLine = `<div class="suggest">↝ last: ${loggedText(l,suggest).replace(/^logged /,'')}${diffChip(suggest)}</div>`;
      }
      const chevron = `<span class="liftexp" aria-hidden="true">${open?'▾':'▸'}</span>`;
      liftsHTML+=`<div class="lift expandable${open?' open':''}${l.cardio?' cardio-row':''}" data-k="${key}" data-di="${di}" data-li="${li}" role="button" tabindex="0" aria-expanded="${open}">
        <div class="nm">${l.name}<em>${v.tag}</em>${l.side?`<span class="side-chip${l.side==='right'?' r':''}">${l.side==='right'?'Right side':'Both sides'}</span>`:''}</div>
        <div class="prescribe"><div class="rx">${rxTxt}</div><div class="meta">${metaTxt}</div></div>
        ${chevron}
        <label class="swap" title="Pick another exercise"><span aria-hidden="true">⇄</span>
          <select class="swapsel" data-di="${di}" data-li="${li}" aria-label="Swap ${l.name} for another exercise">${swapOptionsHTML(d,l)}</select></label>
        ${loggedLine}
      </div>`;
      if(open){
        let logHTML='';
        if(loggable){
          const nSets=mode==='mins' ? 1 : (parseInt(v.sets,10)||1);
          const rows=Math.max(nSets, src?src.sets.length:0);
          const dh = l.w && l.w[2]==='dumbbell' ? ' /hand' : '';
          const targetR=repTop(v.reps);
          /* Prefills come from this occurrence's own log if it has one; otherwise
             from last time, shifted by how that session felt. */
          const lastDiff = suggest ? suggest.diff : null;
          const carry = done ? lastBanked(done) : null;   // most recent set banked today
          let head, rowsHTML='';
          for(let i=0;i<rows;i++){
            const s = done ? done.sets[i] : null;          // this row, already banked
            const last = suggest ? suggest.sets[i] : null; // the same set last time
            const isDone = !!s;
            const what = mode==='mins' ? 'session' : 'set';
            const tick = `<button class="lb-done${isDone?' on':''}" type="button" data-i="${i}"
              title="${isDone?'Update this '+what:'Log this '+what+' now'}" aria-label="Log ${mode==='mins'?'this session':'set '+(i+1)}" aria-pressed="${isDone}">✓</button>`;
            const cls = `lb-set${isDone?' is-done':''}`;
            /* An unlogged row starts from whatever is most useful: the set you
               just banked (so the working weight carries down the list), else
               the suggestion for a fresh occurrence, else last time's numbers. */
            if(mode==='mins'){
              const pv = s ? s.min : (last ? nextMins(last.min,lastDiff) : rxMinutes(v.reps));
              rowsHTML+=`<div class="${cls}">
                <span class="lb-n">Session</span>
                <input class="lm" type="number" inputmode="numeric" value="${pv}" placeholder="—" aria-label="Minutes done">
                <span class="lb-u">min</span>${tick}
              </div>`;
            } else if(mode==='time'){
              const pv = s ? s.sec : carry ? carry.sec : (last ? nextSecs(last.sec,lastDiff) : rxSeconds(v.reps));
              rowsHTML+=`<div class="${cls}">
                <span class="lb-n">Set ${i+1}</span>
                <input class="lt" type="number" inputmode="numeric" value="${pv}" placeholder="—" aria-label="Set ${i+1} hold seconds">
                <span class="lb-u">sec</span>${tick}
              </div>`;
            } else if(mode==='weight'){
              // a fresh occurrence starts from the suggested load, which already
              // carries last session's difficulty
              const ref = s || carry;
              const pw = ref ? (ref.w>0?ref.w:'') : (num!=='' ? num : (last && last.w>0 ? last.w : ''));
              const pr = ref ? ref.r : (last ? last.r : targetR);
              rowsHTML+=`<div class="${cls}">
                <span class="lb-n">Set ${i+1}</span>
                <input class="lw" type="number" inputmode="decimal" value="${pw}" placeholder="—" aria-label="Set ${i+1} weight ${unit}${dh}">
                <span class="lb-x">×</span>
                <input class="lr" type="number" inputmode="numeric" value="${pr}" placeholder="reps" aria-label="Set ${i+1} reps">${tick}
              </div>`;
            } else { // reps (bodyweight) — reps first, added weight optional/hidden
              const ref = s || carry;
              const pr = ref ? ref.r : (last ? nextReps(last.r,lastDiff) : targetR);
              const pw = ref ? (ref.w>0?ref.w:'') : (last && last.w>0 ? last.w : '');
              rowsHTML+=`<div class="${cls}">
                <span class="lb-n">Set ${i+1}</span>
                <input class="lr" type="number" inputmode="numeric" value="${pr}" placeholder="—" aria-label="Set ${i+1} reps">
                <span class="lb-u">reps</span>
                <input class="lw opt" type="number" inputmode="decimal" value="${pw}" placeholder="+${unit}" aria-label="Set ${i+1} added weight ${unit}">${tick}
              </div>`;
            }
          }
          head = mode==='mins' ? 'Log the session — minutes done'
               : mode==='time' ? 'Log each set — hold time in seconds'
               : mode==='weight' ? `Log each set — weight ${unit}${dh} × completed reps`
               : 'Log each set — completed reps';
          const curDiff = PENDING_DIFF[key] || (done && done.diff) || '';
          const dchips = DIFF_LEVELS.map(d=>{
            // "missed reps" means nothing on a 40-minute walk
            const lab = ((mode==='mins' || mode==='time') && d.k==='fail') ? 'Cut it short' : d.label;
            return `<button class="dchip${curDiff===d.k?' on':''}" type="button" data-diff="${d.k}" aria-pressed="${curDiff===d.k}">${lab}</button>`;
          }).join('');
          const dNote = curDiff && DIFF_BY[curDiff] ? DIFF_BY[curDiff].note
                      : (mode==='mins' ? 'Sets the starting point for the next session of this kind.'
                                       : 'Sets the starting point for the next time this lift comes up.');
          const diffHTML = `<div class="lb-diff">
            <div class="lb-dlab">How did it feel?</div>
            <div class="lb-dchips" role="group" aria-label="How did that feel">${dchips}</div>
            <div class="lb-dnote">${dNote}</div>
          </div>`;
          const showWeight = mode==='reps' && src && src.metric!=='time' && src.sets.some(s=>s && s.w>0);
          const addWtBtn = mode==='reps' ? `<button class="addwt" type="button">＋ Add weight (vest / belt)</button>` : '';
          logHTML=`<div class="logbox${showWeight?' show-weight':''}" data-di="${di}" data-li="${li}">
            <div class="lb-head">${head}</div>
            <div class="lb-sub">${mode==='mins' ? 'Tick it off when the session is done.' : mode==='time' && rxSeconds(v.reps) ? 'Start the hold timer and the set banks itself when time is up, or enter seconds and hit ✓.' : 'Hit ✓ on a set to bank it mid-workout — or fill them all in and save at the end.'}</div>
            <div class="lb-sets">${rowsHTML}</div>
            ${addWtBtn}
            ${diffHTML}
            <div class="lb-foot">
              ${mode==='time' && rxSeconds(v.reps) ? `<button class="holdnow" type="button">▶ Start ${rxSeconds(v.reps)} s hold</button>` : ''}
              ${parseRest(v.rest)?`<button class="restnow" type="button" data-sec="${parseRest(v.rest)}" data-name="${l.name}">⏱ Rest ${v.rest}</button>`:''}
              ${done?`<button class="logclear" data-di="${di}" data-li="${li}">Clear</button>`:'<span></span>'}
              <div class="lb-btns">
                <button class="logcancel" type="button">Close</button>
                <button class="logsave" type="button">${mode==='mins'?'Save':'Save all'}</button>
              </div>
            </div>
          </div>`;
        }
        const cueHTML = l.cue ? `<div class="cardio-cue">${l.cue}</div>` : '';
        liftsHTML+=`<div class="expando">${cueHTML}${howtoBlock(l, BIGDEMO)}${logHTML}</div>`;
      }
    };
    d.lifts.forEach((l,li)=>{ if(!(l.addon && folds.has(l.addon))) renderLift(l,li); });
    /* Stretching and mobility blocks get done away from the gym, so they sit
       under the training as a header you can open and close. Gym days start
       them closed, stretch-only days open; each remembers what you chose. */
    if(folds.size){
      const lifting=d.lifts.some(l=>!(l.addon && folds.has(l.addon)));
      if(lifting) liftsHTML+=`<div class="finisher-label fold-label">Stretching &amp; mobility · at home</div>`;
      folds.forEach(label=>{
        const ctx=lifting?'gym':'home', open=foldOpen(label, ctx);
        const idx=d.lifts.map((l,li)=>l.addon===label?li:-1).filter(i=>i>=0);
        const nDone=idx.filter(li=>LOG.sets[occKey(di,li,d.lifts[li].name)]).length;
        liftsHTML+=`<div class="fold-head${open?' open':''}${nDone===idx.length?' all-done':''}">
          <button class="foldbtn" type="button" data-label="${label}" data-ctx="${ctx}" aria-expanded="${open}">
            <span class="fold-car" aria-hidden="true">${open?'▾':'▸'}</span>
            <span class="fold-t">${label}</span>
            <span class="fold-n">${nDone===idx.length?'✓ ':''}${nDone}/${idx.length} done</span></button>
          <button class="blockrm" data-di="${di}" data-title="${label}" title="Remove this block" aria-label="Remove the ${label} block">✕</button></div>`;
        if(open){
          blockShown=label; secShown=null;
          idx.forEach(li=>renderLift(d.lifts[li], li));
        }
      });
    }
    const pct=Math.round(Math.max(.2,Math.min(1,d.inten*factor))*100);
    const style = animate ? `style="animation-delay:${delay.toFixed(2)}s"` : '';
    /* A custom day you haven't built yet says so, and every custom day keeps
       a way to add the next block right where you're looking. */
    let customHTML='';
    if(d.custom){
      const built=d.lifts.some(l=>l.addon);
      customHTML = built
        ? `<button class="dayadd more" type="button" data-di="${di}">＋ Add another block to ${d.label}</button>`
        : `<div class="dayempty"><span>Nothing here yet — build ${d.label} from blocks.</span>
             <button class="dayadd" type="button" data-di="${di}">＋ Add a block</button></div>`;
    }
    daysHTML+=`<div class="day train${di===today?' today':''}${d.custom?' custom':''}" ${style}>
      <div class="day-top"><span class="dow">${d.label}</span><span class="focus${(d.custom||d.mobilityDay)?' custom':''}">${d.type}</span>
        <span class="intensity"><div class="lab">${intensityLabel(d.inten*factor)}</div>
          <div class="bar"><i data-w="${pct}"></i></div></span></div>
      ${d.custom && !d.lifts.some(l=>l.addon) ? customHTML : ''}
      <div class="lifts">${liftsHTML}</div>
      ${d.custom && d.lifts.some(l=>l.addon) ? customHTML : ''}</div>`;
  });

  const weekPills=[1,2,3,4,5].map(w=>`<button class="wk${w===5?' deload':''}" data-wk="${w}" aria-pressed="${w===WEEK}">${w===5?'Deload':'Wk '+w}</button>`).join('');
  const wtNote = anyLog ? `weights <span class="wt">personalised from your logged sets</span>`
      : (anchorsAvail ? `<span class="wt">≈ weights</span> from your numbers, scaled per week`
      : `tap a lift to <span class="wt">log your sets</span>, or add a max in the brief, for suggested weights`);
  const logCount=logNames.size;
  /* The cardio schedule for the chosen aim: what each session is for, how
     often, and which days it landed on. */
  let cardioHTML='';
  if(p.cardio){
    const goalName=g=>(CARDIO_GOALS[g]||{label:g}).label;
    const rows=p.cardio.sessions.map(s=>`<li>
      <div class="cs-top"><b>${s.n} × ${s.kind}</b><span class="cs-rx">${s.rx}</span></div>
      <div class="cs-days">${s.days.join(' · ')} &nbsp;—&nbsp; ${s.moves.join(', ')}</div>
      ${(s.covers||[]).length?`<div class="cs-covers">${s.covers.map(g=>`<span class="cov cov-${g}">${goalName(g)}</span>`).join('')}</div>`:''}
    </li>`).join('');
    /* Check the week against each goal: what it asks for, and what delivers it. */
    const cover=Object.keys(CARDIO_GOALS).map(g=>{
      const by=p.cardio.sessions.filter(s=>(s.covers||[]).indexOf(g)!==-1);
      return `<li class="${by.length?'ok':'miss'}">
        <div class="cg-top"><span class="cg-tick">${by.length?'✓':'—'}</span><b>${CARDIO_GOALS[g].label}</b></div>
        <div class="cg-asks">${CARDIO_GOALS[g].asks}</div>
        <div class="cg-by">${by.length ? '→ '+by.map(s=>`${s.n} × ${s.kind}`).join(' · ') : 'not covered this week'}</div>
      </li>`;
    }).join('');
    const total=p.cardio.sessions.reduce((n,s)=>n+s.n,0);
    cardioHTML=`<div class="cardio-plan">
      <div class="cp-head">Cardio schedule<span class="cp-aim">${total} sessions / wk · all four goals</span></div>
      <p class="cp-note">${p.cardio.note}</p>
      <ul class="cp-list">${rows}</ul>
      <div class="cp-sub">What it covers</div>
      <ul class="cp-goals">${cover}</ul>
      <p class="cp-foot">Tap any session in the week for how to pace it, and log the minutes when it's done. The deload week keeps the easy sessions and drops the two hard ones.</p>
    </div>`;
  }

  prog.innerHTML=`
    <div class="prog-head">
      <div class="rail"></div>
      <div class="prog-eyebrow">${p.days}-day week · ${p.splitName}${p.abs?' · +abs':''}</div>
      <h2 class="prog-title">${p.meta.title}</h2>
      <p class="prog-sub">${p.meta.sub}</p>
      ${p.vtaper?`<p class="vt-note"><b>V-taper focus.</b> Lats, side delts, upper chest and arms get the most sets — side and rear delts run high reps, and every upper day has direct biceps and triceps work${p.days>=4?', plus a dedicated arms day':''}. Leg Health days train for durable knees, hips and ankles: single-leg work, hamstrings, tibialis, carries, moderate loads. Waist: no loaded twists or side bends — the abs work is bracing.</p>`:''}
      <div class="stats">
        <div class="stat"><div class="k">Sessions</div><div class="v">${p.days}<small>/wk</small></div></div>
        <div class="stat"><div class="k">Working sets</div><div class="v">${totalSets}<small>/wk</small></div></div>
        <div class="stat"><div class="k">Logged lifts</div><div class="v">${logCount}</div></div>
        ${p.cardio?`<div class="stat"><div class="k">Cardio</div><div class="v">${p.cardio.sessions.reduce((n,s)=>n+s.n,0)}<small>/wk</small></div></div>`:''}
      </div>
      <div class="weeks" role="group" aria-label="Progression week">${weekPills}</div>
      <div class="wknote"><b>${wi.tag}</b><span>${wi.note}</span></div>
    </div>
    <div class="hint">↻ regenerate · ⇄ swap · tap a lift to log sets as you go · tap a week — same split, fresh exercises<br>${wtNote}</div>
    <div class="week${animate?'':' static'}">${daysHTML}</div>
    ${cardioHTML}
    <div class="actions">
      <button class="ghost" id="regen">↻ ${p.custom?'Reshuffle exercises':'Regenerate exercises'}</button>
      <button class="ghost" id="edit">↑ Change brief</button>
      ${anyLog?`<button class="ghost" id="clearlog">⌫ Clear all logs (${logCount})</button>`:''}
    </div>
    <div class="datarow">
      Your logs live in this browser only.
      <button class="linkbtn" id="expdata" type="button">⭳ Export a backup</button>
      <button class="linkbtn" id="impdata" type="button">⭱ Restore one</button>
    </div>`;

  prog.classList.remove('hidden');
  document.getElementById('empty').classList.add('hidden');
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    prog.querySelectorAll('.bar i').forEach(el=>{ el.style.width=el.dataset.w+'%'; });
  }));
  if(EDIT){
    const rows=prog.querySelectorAll('.logbox .lb-set');
    const want = FOCUS ? FOCUS.row : 0;
    if(want>=0 && rows.length){
      const inp=(rows[Math.min(want,rows.length-1)]).querySelector('input');
      if(inp) inp.focus();
    }
  }
  FOCUS=null;
  if(typeof refreshAddonUI==='function') refreshAddonUI();   // optional AI add-on panel
  if(typeof irRender==='function') irRender();               // right-hip progress panel
  saveSession();
}

/* Which of a day's blocks fold away: the ones made only of stretches and
   mobility drills. */
function foldBlocks(d){
  const by={};
  d.lifts.forEach(l=>{ if(l.addon) (by[l.addon]=by[l.addon]||[]).push(l); });
  return new Set(Object.keys(by).filter(k=>by[k].every(l=>l.group==='mobility')));
}
/* Open or closed, per block, separately for gym days and stretch-only days.
   A per-browser convenience, so it lives outside the saved session. */
let FOLD={};
try{ FOLD=JSON.parse(localStorage.getItem('split_fold_v1')||'{}')||{}; }catch(e){ FOLD={}; }
function foldOpen(label, ctx){ const k=label+'|'+ctx; return k in FOLD ? !!FOLD[k] : ctx==='home'; }
function setFold(label, ctx, open){
  FOLD[label+'|'+ctx]=open;
  try{ localStorage.setItem('split_fold_v1', JSON.stringify(FOLD)); }catch(e){}
}

/* ===================== LOGGING + INTERACTIONS ===================== */
/* Read every set row in the open log box and store them against THIS
   occurrence (week + day + slot + exercise). A set counts only if reps (or
   seconds) were entered. Saving with nothing clears this occurrence's log. */
function readSetRow(row, mode){
  if(mode==='mins'){
    const min=parseInt(row.querySelector('.lm').value,10);
    return min>0 ? {min} : null;
  }
  if(mode==='time'){
    const sec=parseInt(row.querySelector('.lt').value,10);
    return sec>0 ? {sec} : null;
  }
  const r=parseInt(row.querySelector('.lr').value,10);
  if(!(r>0)) return null;
  const wi=row.querySelector('.lw');
  const w=wi?parseFloat(wi.value):NaN;
  return { w:w>0?w:0, r };
}
/* Write a set list against this occurrence. An all-null list clears it. */
function commitSets(di,li,l,mode,sets){
  const key=occKey(di,li,l.name);
  sets=trimSets(sets);
  if(!sets.some(s=>s)){ delete LOG.sets[key]; saveStore(); return null; }
  const prev=LOG.sets[key];
  const entry={ unit:state.unit, type: l.w?l.w[2]:undefined, sets, metric:mode, name:l.name, addon:l.addon||undefined,
                diff: PENDING_DIFF[key] || (prev&&prev.diff) || null, ts:Date.now() };
  entry.e1rm = mode==='weight' ? bestE1RM(entry) : null;
  LOG.sets[key]=entry; saveStore();
  return entry;
}
/* Save every row at once — the fill-it-in-afterwards path. */
function logSets(box){
  const di=+box.dataset.di, li=+box.dataset.li;
  const l=curWeekdays()[di].lifts[li];
  const mode=logMode(l);
  const sets=[...box.querySelectorAll('.lb-set')].map(row=>readSetRow(row,mode));
  commitSets(di,li,l,mode,sets);
  EDIT=null; renderProgram(false);
}
/* Bank a single set mid-workout, leaving the panel open on the next one. */
function logOneSet(box, idx){
  const di=+box.dataset.di, li=+box.dataset.li;
  const l=curWeekdays()[di].lifts[li];
  const mode=logMode(l);
  const rows=[...box.querySelectorAll('.lb-set')];
  const prev=LOG.sets[occKey(di,li,l.name)];
  const sets=prev ? prev.sets.slice() : [];
  while(sets.length<=idx) sets.push(null);
  const val=readSetRow(rows[idx],mode);
  sets[idx]=val;
  const entry=commitSets(di,li,l,mode,sets);
  FOCUS={row: Math.min(idx+1, rows.length-1)};
  renderProgram(false);
  /* Straight into the rest between sets — but not after the last one, and
     never for a cardio session, which has no sets to rest between. */
  if(val && entry && mode!=='mins'){
    const v=weekAdjust(l.base,WEEK,l.compound);
    const nWant=parseInt(v.sets,10)||0;
    if(!nWant || doneSets(entry)<nWant) startRest(parseRest(v.rest), l.name);
  }
}
/* Rate the lift. Applies to the stored entry right away when there is one. */
function setDiff(box, val){
  const di=+box.dataset.di, li=+box.dataset.li;
  const l=curWeekdays()[di].lifts[li];
  const key=occKey(di,li,l.name);
  const cur = PENDING_DIFF[key] || (LOG.sets[key] && LOG.sets[key].diff) || '';
  const next = cur===val ? '' : val;                 // tap the active one to clear it
  PENDING_DIFF[key]=next;
  if(LOG.sets[key]){
    LOG.sets[key].diff = next||null;
    LOG.sets[key].ts = Date.now();
    saveStore();
  }
  FOCUS={row:-1};
  renderProgram(false);
}
function clearLog(di,li){
  const l=curWeekdays()[di].lifts[li], key=occKey(di,li,l.name);
  delete LOG.sets[key]; delete PENDING_DIFF[key];
  saveStore(); renderProgram(false);
}
/* Every week's copy of a given day — an AI block may span all weeks. */
function allWeekDays(di){
  const out=[];
  if(PROGRAM.weeks){ for(const w in PROGRAM.weeks){ const d=PROGRAM.weeks[w][di]; if(d && !d.rest) out.push(d); } }
  else if(PROGRAM.weekdays[di] && !PROGRAM.weekdays[di].rest) out.push(PROGRAM.weekdays[di]);
  return out;
}
function removeBlock(di,title){
  const daily = curWeekdays()[di] && curWeekdays()[di].lifts.some(l=>l.addon===title && (l.daily || l.spread));
  if(daily){
    const weeks = PROGRAM.weeks ? Object.values(PROGRAM.weeks) : [PROGRAM.weekdays];
    weeks.forEach(days=>days.forEach((d,i)=>{
      if(d.rest || !d.lifts) return;
      d.lifts = d.lifts.filter(l=>l.addon!==title);
      if(d.mobilityDay && !d.lifts.length) days[i]={label:d.label, rest:true};   // back to a rest day
      else retitle(d);
    }));
  } else {
    allWeekDays(di).forEach(day=>{
      day.lifts = day.lifts.filter(l=>l.addon!==title);
      if(day.mobilityDay && !day.lifts.length) Object.assign(day,{rest:true});
      else retitle(day);
    });
  }
  EDIT=null; renderProgram(false);
}
/* What a lift can be swapped for: the same category, filtered by your
   equipment. A cardio session offers its own modalities, an added block its
   target's movements, and a regular lift its muscle group — split into
   compound and accessory. Anything already on the day is listed but can't be
   picked twice. */
function swapChoices(day, l){
  const eq=PROGRAM.equip;
  if(l.cardio) return [{label:l.cardio+' options', items:cardioPool(l.pool||[], eq)}];
  if(l.addon){
    const t=findTarget(l.addon);
    const slot = t && t.slots && l.lever!=null ? t.slots[l.lever] : null;
    if(t) return [{label:l.addon, items:targetPool(slot ? slot.names : t.names, eq).map(f=>f.ex)}];
  }
  let pool=getPool(l.group, eq);
  if(l.finisher) return [{label:'Core', items:pool.filter(x=>!(PROGRAM.vtaper && VT_ABS_SKIP.includes(x.n)) || x.n===l.name)}];
  /* A V-taper slot lists the moves that do its job first. */
  const best = l.vg && VGROUPS[l.vg] ? vgPool(l.vg, eq) : [];
  if(best.length){ const b=new Set(best.map(x=>x.n)); pool=pool.filter(x=>!b.has(x.n)); }
  return [{label:best.length?VG_LABEL[l.vg]||'Best for this slot':'', items:best},
          {label:'Compound', items:pool.filter(x=>x.c)},
          {label:'Accessory', items:pool.filter(x=>!x.c)}].filter(g=>g.items.length);
}
function swapOptionsHTML(day, l){
  const taken=new Set(day.lifts.map(x=>x.name));
  return swapChoices(day,l).map(g=>`<optgroup label="${g.label}">${g.items.map(x=>{
    const cur=x.n===l.name, dup=!cur && taken.has(x.n);
    return `<option value="${x.n}"${cur?' selected':''}${dup?' disabled':''}>${x.n}${dup?' — already today':''}</option>`;
  }).join('')}</optgroup>`).join('');
}
/* Put the chosen exercise in this slot, for the week you're viewing. It keeps
   whatever role the slot had — an abs-finisher set, an added block's scheme
   and label, a cardio session's prescription — and otherwise takes the
   sets and reps that suit the new exercise. */
function replaceLift(di, li, name){
  const day=curWeekdays()[di]; if(!day||day.rest) return;
  const cur=day.lifts[li]; if(!cur || cur.name===name) return;
  let nl;
  if(cur.cardio){
    nl=Object.assign({}, cur, {name});
  } else {
    const found=findExercise(name); if(!found) return;
    nl=mkLift(found.ex, found.group, PROGRAM.goal, cur.finisher);
    if(cur.vg && !cur.addon && !cur.finisher){ nl.vg=cur.vg; nl.base=slotBase(found.ex, nl.base, cur.vg, day.type); }
    else if(!cur.addon && !cur.finisher) nl.base=slotBase(found.ex, nl.base, null, day.type);
    if(cur.finisher) nl.base={sets:'3',reps:isHold(name)?HOLD_RX:'12–15',rest:'30 s',tag:'abs'};
    if(cur.addon){
      const iso=(SCHEME[PROGRAM.goal]||SCHEME.general).iso;
      if(found.ex.rx || day.custom) { /* own hold / reps, or the full scheme on a custom day */ }
      else if(found.group!=='cardio') nl.base={sets:iso.s, reps:isHold(found.ex.n)?HOLD_RX:iso.r, rest:iso.rest, tag:'added'};
      else nl.base.tag='added';
      nl.addon=cur.addon;
      if(cur.lever!=null){ nl.lever=cur.lever; nl.cue=cur.cue; }
    }
  }
  day.lifts[li]=nl; day.inten=dayIntensity(day.lifts,PROGRAM.goal);
  EDIT=null; renderProgram(false);
}
document.getElementById('program').addEventListener('click', e=>{
  const br=e.target.closest('.blockrm'); if(br){ removeBlock(+br.dataset.di, br.dataset.title); return; }
  const fb=e.target.closest('.foldbtn');
  if(fb){ const open=fb.getAttribute('aria-expanded')==='true'; setFold(fb.dataset.label, fb.dataset.ctx, !open); EDIT=null; renderProgram(false); return; }
  const aw=e.target.closest('.addwt'); if(aw){ aw.closest('.logbox').classList.toggle('show-weight'); return; }
  const sd=e.target.closest('.lb-done'); if(sd){ logOneSet(sd.closest('.logbox'), +sd.dataset.i); return; }
  const dc=e.target.closest('.dchip'); if(dc){ setDiff(dc.closest('.logbox'), dc.dataset.diff); return; }
  const sv=e.target.closest('.logsave'); if(sv){ logSets(sv.closest('.logbox')); return; }
  const cc=e.target.closest('.logcancel'); if(cc){ EDIT=null; renderProgram(false); return; }
  const rn=e.target.closest('.restnow'); if(rn){ startRest(+rn.dataset.sec, rn.dataset.name); return; }
  const hn=e.target.closest('.holdnow'); if(hn){ startHold(hn.closest('.logbox')); return; }
  const cl=e.target.closest('.logclear'); if(cl){ clearLog(+cl.dataset.di,+cl.dataset.li); return; }
  const wk=e.target.closest('.wk'); if(wk){ EDIT=null; WEEK=parseInt(wk.dataset.wk,10); renderProgram(false); return; }
  if(e.target.closest('.swap')) return;            // the picker opens; the row stays as it is
  const dm=e.target.closest('.demo');
  if(dm){
    BIGDEMO=!BIGDEMO;
    document.querySelectorAll('#program .howto').forEach(h=>h.classList.toggle('big', BIGDEMO));
    dm.setAttribute('aria-label', (BIGDEMO?'Shrink':'Enlarge')+' the demo');
    return;
  }
  const lift=e.target.closest('.lift'); if(lift && lift.dataset.k){ const k=lift.dataset.k; EDIT=(EDIT===k?null:k); renderProgram(false); return; }
  if(e.target.closest('#regen')){
    EDIT=null;
    if(PROGRAM.custom) reshuffleBlocks(); else { PROGRAM=generate(); WEEK=1; }
    renderProgram(!PROGRAM.custom); return;
  }
  const da=e.target.closest('.dayadd');
  if(da){ startBlockFor(+da.dataset.di); return; }
  if(e.target.closest('#edit')){ document.querySelector('.brief').scrollIntoView({behavior:'smooth',block:'start'}); return; }
  if(e.target.closest('#expdata')){ exportData(); return; }
  if(e.target.closest('#impdata')){ document.getElementById('impfile').click(); return; }
  if(e.target.closest('#clearlog')){ if(confirm('Clear all logged sets? This cannot be undone.')){ LOG.sets={}; for(const k in PENDING_DIFF) delete PENDING_DIFF[k]; saveStore(); renderProgram(false); } return; }
});
document.getElementById('program').addEventListener('change', e=>{
  const sel=e.target.closest('.swapsel'); if(!sel) return;
  replaceLift(+sel.dataset.di, +sel.dataset.li, sel.value);
});
/* Keyboard: Enter/Space toggles a focused lift row (but not while typing in it). */
document.getElementById('program').addEventListener('keydown', e=>{
  // Enter inside a set row banks that set, so you can log without reaching for ✓
  if(e.key==='Enter' && e.target.tagName==='INPUT'){
    const row=e.target.closest('.lb-set');
    if(row){
      e.preventDefault();
      const box=row.closest('.logbox');
      logOneSet(box, [...box.querySelectorAll('.lb-set')].indexOf(row));
      return;
    }
  }
  if(e.key!=='Enter' && e.key!==' ') return;
  if(e.target.closest('input,button,select')) return;
  const lift=e.target.closest('.lift'); if(!lift || !lift.dataset.k) return;
  e.preventDefault();
  const k=lift.dataset.k; EDIT=(EDIT===k?null:k); renderProgram(false);
});
document.getElementById('build').addEventListener('click',()=>{
  const built = PROGRAM && PROGRAM.custom && Object.values(PROGRAM.weeks||{}).some(w=>w.some(d=>d.lifts && d.lifts.some(l=>l.addon)));
  if(built && !confirm('Rebuild the week? Your custom days start over empty — the blocks you added are cleared. Logged sets are kept.')) return;
  EDIT=null; PROGRAM=generate(); WEEK=1; renderProgram(true);
  requestAnimationFrame(()=>document.getElementById('program').scrollIntoView({behavior:'smooth',block:'start'}));
});

/* ===================== ADD A BLOCK =====================
   Appends a short extra block to one training day, targeting a specific muscle
   region picked from a dropdown. Draws from the same exercise library, so the
   added moves keep their how-to cues, demo, suggested loads and per-set
   logging. Works offline — no API key involved. */

const addonSec   = document.getElementById('addon');
const addonTarget= document.getElementById('addonTarget');
const addonDay   = document.getElementById('addonDay');
const addonEvery = document.getElementById('addonEvery');
const addonBuild = document.getElementById('addonBuild');
const addonStatus= document.getElementById('addonStatus');

let addonAllWeeks = true;
addonTarget.addEventListener('change', ()=>{ refreshAddonNote(); refreshDayOptions(); });
/* The day list: training days, plus "Every day" when the target is a daily
   routine — which is then the default. */
function refreshDayOptions(){
  if(!PROGRAM) return;
  const prev=addonDay.value;
  const t=findTarget(addonTarget.value), daily=!!(t && t.daily);
  if(t && t.routine){
    addonDay.innerHTML=`<option value="routine">A + B every day · C on 3 days (leg / pull days first)</option>`;
    addonDay.value='routine'; addonDay.dataset.daily='r'; return;
  }
  if(t && t.perWeek){
    addonDay.innerHTML=`<option value="spread">${t.perWeek} days a week (leg / pull days first)</option>`;
    addonDay.value='spread'; addonDay.dataset.daily='s'; return;
  }
  addonDay.innerHTML = (daily ? `<option value="all">Every day (rest days too)</option>` : '') + curWeekdays()
    .map((d,di)=> (d.rest || d.cardioDay || d.mobilityDay) ? '' : `<option value="${di}">${d.label} · ${d.type}</option>`).join('');
  if(daily && addonDay.dataset.daily!=='1') addonDay.value='all';
  else if(prev && addonDay.querySelector(`option[value="${prev}"]`)) addonDay.value=prev;
  addonDay.dataset.daily = daily ? '1' : '';
}
addonEvery.addEventListener('click', ()=>{
  addonAllWeeks=!addonAllWeeks;
  addonEvery.setAttribute('aria-pressed', addonAllWeeks?'true':'false');
});
function addonSetStatus(msg,kind){ addonStatus.textContent=msg||''; addonStatus.className='addon-status'+(kind?' '+kind:''); }

function findExercise(name){
  for(const g in EX){ const hit=EX[g].filter(x=>x.n===name)[0]; if(hit) return {ex:hit, group:g}; }
  return null;
}
/* Movements for a target that the user's equipment can actually do. */
function targetPool(names, equip){
  return names.map(findExercise).filter(f=>f && f.ex.eq.indexOf(equip)!==-1);
}
const addonNote = document.getElementById('addonNote');
const TARGET_NOTES = {
  hip:'Hip pain has a few common sources, and where it hurts points to which — pick the option that matches. These are general strengthening and mobility moves, not a diagnosis or treatment; work in a pain-free range. See a doctor or physical therapist if the pain is severe, wakes you at night, follows a fall or injury, comes with numbness, tingling or pain down the leg, makes the hip lock or give way, or isn\u2019t improving after a few weeks.',
  toe:'Habitual toe walking usually comes from tight calves and Achilles holding the heel up, plus a toes-first habit. These stretch the calf and Achilles, open up ankle bend, and strengthen the shins that lift your toes. Hold stretches without bouncing. Toe walking that is persistent, one-sided, or comes with pain, stiffness or weakness can have other causes — have a physical therapist or doctor look at it.',
  desk:'Supportive strengthening for muscles that commonly weaken with desk work. This is general fitness guidance, not treatment — see a clinician for pain that is severe, persistent, or follows an injury.',
  nb:'Neck and back trouble from sitting usually comes from stiffness and muscles that tire, not damage. The neck does better with endurance in the deep neck muscles and a strong upper back holding the head over the shoulders. Back popping or cracking without pain is common and generally harmless: it\u2019s gas releasing as a stiff joint moves, not something slipping out of place. Daily movement and a steadier trunk usually make it feel looser. General fitness guidance, not treatment. See a doctor or physical therapist for pain that is severe or follows an injury; for numbness, tingling or weakness in the arms or legs; for headaches or dizziness with neck movement; or if popping comes with pain, swelling or locking.',
  irhip:'For limited internal rotation in the right hip: A + B every day (about 14 minutes, best in the evening), C on three days a week, for four weeks. Check your seated rotation angle each Sunday in the progress panel below the week. Stretch to a firm but comfortable end range and never force a pop or click. General fitness guidance, not a diagnosis. See a physical therapist or doctor for groin pain, catching, locking or clicking that hurts, pain at night, or if the gap between sides hasn\u2019t narrowed by week 4.',
  apt:'Anterior pelvic tilt is a balance problem: hip flexors and the lower back pull the pelvis forward, and glutes, hamstrings and the deep core don\u2019t pull it back enough. These moves build the side that pulls back, with a cue on each for doing them in a posterior tilt — pair them with hip-flexor stretching. General fitness guidance, not treatment; see a clinician for back pain that is severe, persistent, or follows an injury.',
};
function targetNote(label){
  const t=findTarget(label);
  return !t ? '' : t.irhip ? TARGET_NOTES.irhip : t.hip ? TARGET_NOTES.hip : t.nb ? TARGET_NOTES.nb : t.toe ? TARGET_NOTES.toe : t.apt ? TARGET_NOTES.apt : t.desk ? TARGET_NOTES.desk : '';
}
function refreshAddonNote(){
  const note=targetNote(addonTarget.value);
  addonNote.textContent=note;
  addonNote.classList.toggle('hidden', !note);
}

function findTarget(label){
  for(const cat in MUSCLE_TARGETS){
    const t=MUSCLE_TARGETS[cat].filter(x=>x.label===label)[0];
    if(t) return t;
  }
  return null;
}

/* Populate both dropdowns; only show targets trainable with this equipment. */
function startBlockFor(di){
  refreshAddonUI();
  if(addonDay.querySelector(`option[value="${di}"]`)) addonDay.value=String(di);
  addonSec.scrollIntoView({behavior:'smooth', block:'start'});
  setTimeout(()=>{ try{ addonTarget.focus({preventScroll:true}); }catch(e){} }, 350);
}
const ADDON_COPY = {
  add:{ head:'＋ Add a block', step:'optional',
        sub:'Your weekly plan stays as it is — this appends a short extra block to one day, like the abs finisher. Pick what you want to hit and SPLIT adds movements for it, complete with how-to, suggested weights and per-set logging.' },
  build:{ head:'＋ Build your days', step:'custom split',
          sub:'Pick a muscle, pick a day, add it — and repeat until each day is the session you want. Each block brings up to three movements with full working sets, how-to, suggested weights and per-set logging. Stack as many as you like; a block of the same target replaces the old one.' },
};
function refreshAddonUI(){
  if(!PROGRAM){ addonSec.classList.add('hidden'); return; }
  addonSec.classList.remove('hidden');
  const copy = PROGRAM.custom ? ADDON_COPY.build : ADDON_COPY.add;
  document.getElementById('addonHead').textContent=copy.head;
  document.getElementById('addonStep').textContent=copy.step;
  document.getElementById('addonSub').textContent=copy.sub;

  refreshDayOptions();

  const prevTarget=addonTarget.value;
  let html='';
  for(const cat in MUSCLE_TARGETS){
    const opts=MUSCLE_TARGETS[cat]
      .filter(t=>!t.part && (t.routine || t.fixed || targetPool(t.names, PROGRAM.equip).length))
      .map(t=>`<option value="${t.label}">${t.label}</option>`).join('');
    if(opts) html+=`<optgroup label="${cat}">${opts}</optgroup>`;
  }
  addonTarget.innerHTML=html;
  if(prevTarget && addonTarget.querySelector(`option[value="${prevTarget}"]`)) addonTarget.value=prevTarget;
  refreshAddonNote();
}

/* What a custom day is called: the blocks it's built from. */
function customTitle(day){
  const labels=[...new Set(day.lifts.filter(l=>l.addon).map(l=>l.addon))]
    .map(x=>x.replace(/^(APT|Toe walking|Hip pain|Right hip IR) · /,'').replace(/ — daily$/,''));
  if(!labels.length) return 'Custom';
  return labels.length<=2 ? labels.join(' + ') : labels.slice(0,2).join(' + ')+` +${labels.length-2}`;
}
function retitle(day){
  if(day.custom || day.mobilityDay) day.type=customTitle(day);
  day.inten=dayIntensity(day.lifts, PROGRAM.goal);
}
/* Put one block onto one day (replacing a block of the same target). It goes
   in ahead of the abs finisher and any cardio, which belong at the end. On a
   custom day the block *is* the workout, so each move takes its proper
   sets and reps — compound or accessory — rather than the add-on scheme. */
function placeBlock(day, label, target){
  const iso=(SCHEME[PROGRAM.goal]||SCHEME.general).iso;
  day.lifts = day.lifts.filter(l=>l.addon!==label);
  // don't repeat what the day already programs — unless it's a set routine,
  // where every move is placed as written
  const already = new Set(target.fixed ? [] : day.lifts.map(l=>l.name));
  const pool = names => target.fixed ? names.map(findExercise).filter(Boolean) : targetPool(names, PROGRAM.equip);
  const picked=[];
  const add=(f, lever, cue)=>{
    const l=mkLift(f.ex, f.group, PROGRAM.goal, false);
    if(f.ex.rx || day.custom) { /* own hold / reps, or the full scheme on a custom day */ }
    else if(f.group!=='cardio') l.base={sets:iso.s, reps:isHold(f.ex.n)?HOLD_RX:iso.r, rest:iso.rest, tag:'added'};
    else l.base.tag='added';
    l.addon=label;
    if(lever!=null){ l.lever=lever; l.cue=cue; }
    const sl = lever!=null && target.slots ? target.slots[lever] : null;
    if(sl && sl.rx) l.base={sets:sl.rx.s, reps:sl.rx.r, rest:sl.rx.rest, tag:sl.rx.tag};   // the routine's dose
    if(sl && sl.sec) l.sec=sl.sec;
    if(sl && sl.side) l.side=sl.side;
    if(target.daily) l.daily=true;
    if(target.perWeek) l.spread=true;
    picked.push(l); already.add(f.ex.n);
  };
  if(target.slots && target.slots.length>1){
    // One move from each lever, so the block is balanced. Levers with the
    // fewest options for your equipment choose first, so a move that's the
    // only one left for a lever isn't taken by another; a lever with nothing
    // fresh left is skipped rather than repeating a move.
    const order=target.slots.map((slot,si)=>({slot,si,n:pool(slot.names).length}))
      .sort((a,b)=>a.n-b.n);
    order.forEach(({slot,si})=>{
      const fresh=pool(slot.names).filter(f=>!already.has(f.ex.n));
      const pick=shuffle(fresh)[0];
      if(pick) add(pick, si, slot.cue);
    });
    picked.sort((a,b)=>a.lever-b.lever);                        // back in lever order
  } else {
    const slot = target.slots ? target.slots[0] : null;
    let pool = targetPool(target.names, PROGRAM.equip).filter(f=>!already.has(f.ex.n));
    if(!pool.length) pool = targetPool(target.names, PROGRAM.equip);
    shuffle(pool).slice(0,3).forEach(f=>add(f, slot?0:null, slot?slot.cue:null));
  }
  // heavy compound moves first within a block (a multi-lever block keeps its lever order)
  if(!(target.slots && target.slots.length>1)) picked.sort((a,b)=>(b.compound?1:0)-(a.compound?1:0));
  let at=day.lifts.findIndex(l=>l.finisher || l.cardio);
  if(at<0) at=day.lifts.length;
  day.lifts.splice(at, 0, ...picked);
  retitle(day);
  return picked.length;
}
/* A daily routine goes on all seven days. A rest day that picks it up becomes
   a light day of its own (it's still a rest day from lifting); removing the
   routine turns it back into a rest day. */
function addDaily(label, everyWeek){
  const target=findTarget(label); if(!target) return 0;
  const weeks = PROGRAM.weeks ? (everyWeek ? Object.values(PROGRAM.weeks) : [PROGRAM.weeks[WEEK]]) : [PROGRAM.weekdays];
  let added=0;
  weeks.forEach(days=>days.forEach((d,i)=>{
    if(d.rest) days[i]={label:d.label, rest:false, mobilityDay:true, type:'', lifts:[], inten:0.2};
    added=Math.max(added, placeBlock(days[i], label, target));
  }));
  return added;
}
/* A block that belongs on N days a week: the days whose focus matches the
   target's `prefer` first, spread out as evenly as the week allows. If there
   aren't enough training days it takes rest days that already carry a daily
   routine. Returns the day indexes it chose. */
function spreadDays(days, n, prefer){
  const train=[], light=[];
  days.forEach((d,i)=>{ if(!d.rest && !d.cardioDay && !d.mobilityDay) train.push(i); else if(d.mobilityDay) light.push(i); });
  let cand=train.slice();
  if(cand.length<n) cand=cand.concat(light);
  if(cand.length<=n) return cand.sort((a,b)=>a-b);
  const pref=i=>prefer && prefer.test(days[i].type||'') ? 1 : 0;
  let best=null, bestScore=-Infinity;
  const pick=(start, chosen)=>{
    if(chosen.length===n){
      const gaps=chosen.map((x,k)=>((chosen[(k+1)%n]-x+7)%7)||7);
      const score=chosen.reduce((s,i)=>s+pref(i)*100,0) + Math.min(...gaps)*10 - chosen.filter(i=>light.includes(i)).length*50;
      if(score>bestScore){ bestScore=score; best=chosen.slice(); }
      return;
    }
    for(let k=start;k<cand.length;k++){ chosen.push(cand[k]); pick(k+1, chosen); chosen.pop(); }
  };
  pick(0, []);
  return best.sort((a,b)=>a-b);
}
function addSpread(label, everyWeek){
  const target=findTarget(label); if(!target) return {n:0, days:[]};
  const weeks = PROGRAM.weeks ? (everyWeek ? Object.values(PROGRAM.weeks) : [PROGRAM.weeks[WEEK]]) : [PROGRAM.weekdays];
  let n=0, chosen=[];
  weeks.forEach(days=>{
    days.forEach(d=>{ if(d.lifts) d.lifts=d.lifts.filter(l=>l.addon!==label); });
    const at=spreadDays(days, target.perWeek, target.prefer);
    if(days===curWeekdays()) chosen=at;
    at.forEach(i=>{ n=Math.max(n, placeBlock(days[i], label, target)); });
  });
  if(!chosen.length) chosen=spreadDays(curWeekdays(), target.perWeek, target.prefer);
  return {n, days:chosen};
}
/* A routine installs each of its blocks the way that block belongs: daily
   blocks on every day, N-a-week blocks spread over the week. */
function installRoutine(label, everyWeek){
  const t=findTarget(label); if(!t || !t.routine) return null;
  const out=[];
  t.routine.forEach(pl=>{
    const pt=findTarget(pl); if(!pt) return;
    if(pt.daily) out.push({label:pl, n:addDaily(pl, everyWeek), where:'every day'});
    else if(pt.perWeek){ const r=addSpread(pl, everyWeek); out.push({label:pl, n:r.n, where:r.days.map(i=>curWeekdays()[i].label).join(', ')}); }
  });
  if(t.irhip && typeof irStart==='function') irStart();
  return out;
}
function addBlock(label, di, everyWeek){
  const target=findTarget(label); if(!target) return 0;
  const targets=[];
  if(PROGRAM.weeks){
    if(everyWeek){ for(const w in PROGRAM.weeks) targets.push(PROGRAM.weeks[w]); }
    else targets.push(PROGRAM.weeks[WEEK] || PROGRAM.weekdays);
  } else targets.push(PROGRAM.weekdays);
  let added=0;
  targets.forEach(days=>{
    const day=days[di]; if(!day || day.rest) return;
    added=Math.max(added, placeBlock(day, label, target));
  });
  return added;
}
/* A custom week's "regenerate": keep every block where you put it and draw
   fresh moves for each, week by week — instead of wiping the days you built. */
function reshuffleBlocks(){
  for(const w in PROGRAM.weeks) PROGRAM.weeks[w].forEach(day=>{
    if(!day || day.rest || !day.lifts) return;
    [...new Set(day.lifts.filter(l=>l.addon).map(l=>l.addon))].forEach(label=>{
      const t=findTarget(label); if(t) placeBlock(day, label, t);
    });
  });
}

addonBuild.addEventListener('click', ()=>{
  if(!PROGRAM){ addonSetStatus('Build your week first.','err'); return; }
  const label=addonTarget.value;
  if(!label){ addonSetStatus('Pick a muscle to target.','err'); return; }
  if(addonDay.value==='routine'){
    const parts=installRoutine(label, addonAllWeeks);
    if(!parts || !parts.some(x=>x.n)){ addonSetStatus('Could not place that routine.','err'); return; }
    saveSession(); EDIT=null; renderProgram(false);
    addonSetStatus(`Added “${label}”: `+parts.map(x=>`${x.label.replace(/^Right hip IR · /,'')} (${x.n} moves) on ${x.where}`).join('; ')+`${addonAllWeeks?', every week':', this week'}. Track your angle in the progress panel below.`,'ok');
    return;
  }
  if(addonDay.value==='spread'){
    const r=addSpread(label, addonAllWeeks);
    if(!r.n){ addonSetStatus('Could not place that block.','err'); return; }
    saveSession(); EDIT=null; renderProgram(false);
    addonSetStatus(`Added “${label}” on ${r.days.map(i=>curWeekdays()[i].label).join(', ')}${addonAllWeeks?', every week':', this week'}.`,'ok');
    return;
  }
  if(addonDay.value==='all'){
    const n=addDaily(label, addonAllWeeks);
    if(!n){ addonSetStatus('No movements available for that routine with your equipment.','err'); return; }
    saveSession(); EDIT=null; renderProgram(false);
    addonSetStatus(`Added “${label}” — ${n} moves on every day${addonAllWeeks?', every week':' this week'}. The ✕ on it removes it from every day.`,'ok');
    return;
  }
  const di=parseInt(addonDay.value,10);
  const day=curWeekdays()[di];
  if(!day || day.rest){ addonSetStatus('Pick a training day.','err'); return; }

  const n=addBlock(label, di, addonAllWeeks);
  if(!n){ addonSetStatus('No movements available for that target with your equipment.','err'); return; }
  saveSession(); EDIT=null; renderProgram(false);
  addonSetStatus(`Added “${label}” — ${n} move${n>1?'s':''} on ${day.label}${addonAllWeeks?', every week':' (this week only)'}. Remove it with the ✕ on the block.`,'ok');
});

/* ===================== REST TIMER =====================
   Lives outside #program, so re-rendering the week never interrupts a running
   countdown. Starts itself when you bank a set, using that lift's prescribed
   rest, and can be started by hand from the log panel. */
const restEl=document.getElementById('rest'), restTimeEl=document.getElementById('restTime'),
      restFill=document.getElementById('restFill'), restLabelEl=document.getElementById('restLabel');
let restEnd=0, restTotal=0, restTick=null, restDone=null;
/* '2 min' | '75 s' | '90 s' | '—'  ->  seconds */
function parseRest(txt){
  const m=String(txt||'').match(/(\d+(?:\.\d+)?)\s*(min|s)\b/i);
  if(!m) return 0;
  return Math.round(parseFloat(m[1]) * (m[2].toLowerCase()==='min' ? 60 : 1));
}
function fmtClock(sec){ return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0'); }
function drawRest(){
  const left=Math.max(0, Math.ceil((restEnd-Date.now())/1000));
  restTimeEl.textContent=fmtClock(left);
  restFill.style.width=(restTotal ? Math.max(0,left/restTotal)*100 : 0)+'%';
  if(left<=0 && !restEl.classList.contains('done')){
    restEl.classList.add('done');
    restLabelEl.textContent = restEl.classList.contains('hold') ? 'Hold done' : 'Next set';
    restChime();
    clearInterval(restTick); restTick=null;
    const cb=restDone; restDone=null;
    if(cb) cb();
  }
}
function startRest(sec, label, onDone, hold){
  sec=Math.round(sec);
  if(!(sec>0)) return;
  restTotal=sec; restEnd=Date.now()+sec*1000; restDone=onDone||null;
  restLabelEl.textContent=label||'Rest';
  restEl.classList.remove('hidden','done');
  restEl.classList.toggle('hold', !!hold);
  drawRest();
  clearInterval(restTick); restTick=setInterval(drawRest,250);
}
function stopRest(){
  clearInterval(restTick); restTick=null; restEnd=0; restDone=null;
  restEl.classList.add('hidden'); restEl.classList.remove('done');
}
/* A short tone and a buzz — both best-effort, both silent if the platform
   says no. */
function restChime(){
  try{ if(navigator.vibrate) navigator.vibrate([140,70,140]); }catch(e){}
  try{
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
    const c=new AC(), o=c.createOscillator(), g=c.createGain();
    o.connect(g); g.connect(c.destination);
    o.type='sine'; o.frequency.value=880;
    g.gain.setValueAtTime(0.0001,c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.22,c.currentTime+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+0.6);
    o.start(); o.stop(c.currentTime+0.62);
    setTimeout(()=>{ try{ c.close(); }catch(e){} },900);
  }catch(e){}
}
/* A timed hold on the same bar: counts down the next unlogged set's seconds
   (what's in its box, else the prescription), then banks that set and rolls
   into the rest before the next one. */
function startHold(box){
  const di=+box.dataset.di, li=+box.dataset.li, wk=WEEK;
  const l=curWeekdays()[di].lifts[li];
  const v=weekAdjust(l.base,WEEK,l.compound);
  const rows=[...box.querySelectorAll('.lb-set')];
  const done=LOG.sets[occKey(di,li,l.name)];
  let idx=rows.findIndex((r,i)=>!(done && done.sets[i]));
  if(idx<0) idx=rows.length-1;
  const typed=parseInt((rows[idx] && rows[idx].querySelector('.lt') || {}).value,10);
  const sec=typed>0 ? typed : parseInt(rxSeconds(v.reps),10);
  if(!(sec>0)) return;
  const side = l.side==='right' ? ' · right' : '';
  startRest(sec, `Hold · ${l.name}${side} · set ${idx+1}`, ()=>{
    if(WEEK!==wk) return;
    const day=curWeekdays()[di]; if(!day || !day.lifts[li] || day.lifts[li].name!==l.name) return;
    const prev=LOG.sets[occKey(di,li,l.name)];
    const sets=prev ? prev.sets.slice() : [];
    while(sets.length<=idx) sets.push(null);
    sets[idx]={sec};
    const entry=commitSets(di,li,l,'time',sets);
    FOCUS={row:-1}; renderProgram(false);
    const nWant=parseInt(v.sets,10)||0;
    if(entry && (!nWant || doneSets(entry)<nWant)) setTimeout(()=>startRest(parseRest(v.rest), l.name), 900);
  }, true);
}
document.getElementById('restSkip').addEventListener('click', stopRest);
document.getElementById('restAdd').addEventListener('click', ()=>{
  if(!restEnd) return;
  const left=Math.max(0, Math.ceil((restEnd-Date.now())/1000)) + 30;
  const cb=restDone, hold=restEl.classList.contains('hold') && !restEl.classList.contains('done');
  startRest(left, /^(Next set|Hold done)$/.test(restLabelEl.textContent) ? 'Rest' : restLabelEl.textContent, hold?cb:null, hold);
});

/* ===================== BACKUP =====================
   Everything lives in this browser's localStorage, which a cleared cache or a
   new phone takes with it. Export writes the lot to a file; restore reads one
   back. */
function exportData(){
  const payload={app:'SPLIT', format:1, exportedAt:new Date().toISOString(),
                 state, week:WEEK, program:PROGRAM, logs:LOG.sets,
                 irhip: typeof IR!=='undefined' ? IR : undefined};
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url; a.download='split-backup-'+new Date().toISOString().slice(0,10)+'.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 2000);
}
function importData(file){
  const reader=new FileReader();
  reader.onload=()=>{
    let o=null;
    try{ o=JSON.parse(reader.result); }catch(e){}
    if(!o || typeof o!=='object' || (!o.logs && !o.program)){
      alert('That does not look like a SPLIT backup.'); return;
    }
    const incoming=o.logs ? Object.keys(o.logs).length : 0;
    const have=Object.keys(LOG.sets).length;
    const when=o.exportedAt ? new Date(o.exportedAt).toLocaleDateString() : 'an unknown date';
    if(!confirm(`Restore the backup from ${when}?\n\nIt replaces what is in this browser — ${have} logged lift${have===1?'':'s'} and your current week — with ${incoming} logged lift${incoming===1?'':'s'}. This cannot be undone.`)) return;
    if(o.logs && typeof o.logs==='object'){
      const out={};
      for(const k in o.logs){ const n=normalizeEntry(o.logs[k]); if(n){ n.name=o.logs[k].name; n.ts=o.logs[k].ts||0; if(o.logs[k].addon) n.addon=o.logs[k].addon; out[k]=n; } }
      LOG.sets=out; saveStore();
    }
    if(o.irhip && typeof irRestore==='function') irRestore(o.irhip);
    if(o.state) Object.assign(state, o.state);
    if(!state.max) state.max={bench:'',squat:'',deadlift:'',press:'',row:''};
    syncBriefUI();
    EDIT=null;
    if(o.program){ PROGRAM=o.program; WEEK=o.week||1; refreshFixedBlocks(PROGRAM); saveStore(); }
    if(PROGRAM){ saveSession(); renderProgram(false); }
  };
  reader.readAsText(file);
}
document.getElementById('impfile').addEventListener('change', e=>{
  const f=e.target.files && e.target.files[0];
  if(f) importData(f);
  e.target.value='';                       // so the same file can be picked twice
});

/* The AI coach was removed — clear any API key it left in this browser. */
try{ localStorage.removeItem('split_anthropic_key_v1'); localStorage.removeItem('split_anthropic_model_v1'); }catch(e){}

/* Abs work now lives only in the finisher (and in blocks you add yourself), so
   a week saved before that change still has core exercises sitting in its main
   list. Drop them and slide the logs of everything below them up a slot, rather
   than making you regenerate and lose the week you've been training. */
function stripCoreFromMain(program){
  if(!program) return false;
  const weeks = program.weeks ? Object.keys(program.weeks) : [];
  const map = {}; let changed = false;
  const strip = (week, w)=>{
    if(!Array.isArray(week)) return;
    week.forEach((day,di)=>{
      if(!day || day.rest || !Array.isArray(day.lifts)) return;
      const keep=[];
      day.lifts.forEach((l,li)=>{
        if(l && l.group==='core' && !l.finisher && !l.addon){ changed=true; return; }
        if(keep.length!==li) map[`${w}:${di}:${li}:${l.name}`] = `${w}:${di}:${keep.length}:${l.name}`;
        keep.push(l);
      });
      day.lifts=keep;
      if(typeof dayIntensity==='function') day.inten = dayIntensity(keep, program.goal);
    });
  };
  weeks.forEach(w=>strip(program.weeks[w], w));
  if(!weeks.length) strip(program.weekdays, 1);
  if(!changed) return false;
  const out={}; for(const k in LOG.sets) out[map[k]||k]=LOG.sets[k];
  LOG.sets=out;
  if(program.weeks && program.weeks[1]) program.weekdays = program.weeks[1];
  return true;
}

/* A set routine (`fixed`) is placed exactly as written, so when its moves,
   doses or cues change, a week saved under the old version is rebuilt to the
   new one, in place. Logged sets follow their exercise to its new slot. */
function refreshFixedBlocks(program){
  if(!program || !program.weeks) return false;
  let changed=false; const map={};
  for(const w in program.weeks) program.weeks[w].forEach((day,di)=>{
    if(!day || day.rest || !Array.isArray(day.lifts)) return;
    const origin=day.lifts.slice(), repl=new Map();
    [...new Set(day.lifts.filter(l=>l.addon).map(l=>l.addon))].forEach(label=>{
      const t=findTarget(label); if(!t || !t.fixed || !t.slots) return;
      const cur=day.lifts.filter(l=>l.addon===label);
      const same = cur.length===t.slots.length && cur.every((l,i)=>{ const sl=t.slots[i];
        return l.name===sl.names[0] && l.lever===i && l.cue===sl.cue && (!sl.rx || (l.base && l.base.sets===sl.rx.s && l.base.reps===sl.rx.r)); });
      if(same) return;
      const temp={label:day.label, lifts:[], custom:day.custom, inten:0};
      placeBlock(temp, label, t);
      const at=day.lifts.findIndex(l=>l.addon===label);
      const before=day.lifts.slice(0,at).filter(l=>l.addon!==label), after=day.lifts.slice(at).filter(l=>l.addon!==label);
      // pair old moves with new ones by name (and which occurrence of it)
      const seen={};
      cur.forEach(o=>{ const k=seen[o.name]=(seen[o.name]||0)+1;
        const nl=temp.lifts.filter(x=>x.name===o.name)[k-1]; if(nl) repl.set(o, nl); });
      day.lifts=before.concat(temp.lifts, after);
      changed=true;
    });
    if(!repl.size) return;
    origin.forEach((o,i)=>{
      const now=day.lifts.indexOf(repl.get(o)||o);
      if(now!==i) map[`${w}:${di}:${i}:${o.name}`] = now>=0 ? `${w}:${di}:${now}:${o.name}` : null;
    });
    retitle(day);
  });
  if(!changed) return false;
  const out={};
  for(const k in LOG.sets){ if(k in map){ if(map[k]) out[map[k]]=LOG.sets[k]; } else if(!(k in out)) out[k]=LOG.sets[k]; }
  LOG.sets=out;
  if(program.weeks[1]) program.weekdays=program.weeks[1];
  return true;
}

try{ document.getElementById('appver').textContent = APP_VERSION.replace('split-','version '); }catch(e){}

/* On load: restore logs, then the last session (brief + program + week). */
loadStore();
(function restore(){
  const sess = loadSession();
  if(!sess) return;
  Object.assign(state, sess.state);
  if(!state.max) state.max = {bench:'',squat:'',deadlift:'',press:'',row:''};
  syncBriefUI();
  if(sess.program){
    PROGRAM = sess.program; WEEK = sess.week || 1;
    if(stripCoreFromMain(PROGRAM)){ saveSession(); saveStore(); }
    if(refreshFixedBlocks(PROGRAM)){ saveSession(); saveStore(); }
    renderProgram(false);
  }
})();
