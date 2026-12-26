/* ===================== SPLIT SELECTION ===================== */
function chooseSplit(days, goal, exp){
  const strengthy = (goal==='strength'||goal==='muscle');
  if(goal==='endurance'){
    return {2:['Full Body','Conditioning'],3:['Full Body','Conditioning','Full Body'],
            4:['Upper Body','Conditioning','Lower Body','Conditioning'],
            5:['Push','Conditioning','Pull','Conditioning','Legs'],
            6:['Push','Conditioning','Pull','Conditioning','Legs','Conditioning']}[days];
  }
  if(days===2) return ['Full Body','Full Body'];
  if(days===3) return (strengthy && exp!=='beginner') ? ['Push','Pull','Legs'] : ['Full Body','Full Body','Full Body'];
  if(days===4) return ['Upper Body','Lower Body','Upper Body','Lower Body'];
  if(days===5) return goal==='fatloss' ? ['Upper Body','Lower Body','Conditioning','Push','Pull'] : ['Push','Pull','Legs','Upper Body','Lower Body'];
  if(days===6) return ['Push','Pull','Legs','Push','Pull','Legs'];
}
function muscleSplit(days){
  return {2:['Chest & Back','Legs & Shoulders'],
          3:['Chest & Triceps','Back & Biceps','Legs & Shoulders'],
          4:['Chest','Back','Shoulders & Arms','Legs'],
          5:['Chest','Back','Shoulders','Arms','Legs'],
          6:['Chest','Back','Shoulders','Arms','Legs','Chest & Arms']}[days];
}

/* ===================== PROGRESSION ===================== */
function weekAdjust(base, week, compound){
  if(base.sets==='') return {sets:'',reps:base.reps,rest:base.rest,tag:base.tag};
  let sets = parseInt(base.sets,10);
  if(week===3 && compound) sets += 1;
  if(week===5) sets = Math.max(2, Math.round(sets*0.5));
  return {sets:String(sets), reps:base.reps, rest:base.rest, tag:base.tag};
}

/* ===================== WEIGHTS + PERSONALISATION ===================== */
/* Estimated max for an exercise, from the last time it was logged — nudged by
   how that session felt, so "easy" pushes the next suggestion up and a missed
   set pulls it back. */
function exE1RM(name){
  const e=lastForName(name);
  if(!e || !e.e1rm) return null;
  const d = e.diff && DIFF_BY[e.diff];
  return d ? e.e1rm*d.f : e.e1rm;
}
/* Next target for lifts logged in reps or seconds — same idea, no load to scale. */
function nextReps(r, diff){ const d=diff&&DIFF_BY[diff]; return Math.max(1, r+(d?d.rep:0)); }
function nextSecs(s, diff){ const d=diff&&DIFF_BY[diff];
  if(!d || !d.rep) return s;
  return Math.max(5, Math.round(s*(d.rep>0?1.1:0.9)/5)*5);
}
function anchorMaxes(){
  const bw=parseFloat(state.bw)||0, ef=EXP_F[state.exp], out={};
  for(const a in BW_MULT){
    const logged=exE1RM(ANCHOR_LIFT[a]);
    const entered=parseFloat(state.max[a]);
    out[a]= logged || (entered>0?entered:(bw>0?bw*BW_MULT[a]*ef:null));
  }
  return out;
}
function pctForReps(reps){
  const nums=(reps.match(/\d+/g)||['10']).map(Number);
  const mid = nums.length>1 ? (nums[0]+nums[1])/2 : nums[0];
  return 1/(1 + mid/30);
}
function repTop(reps){ const n=(reps.match(/\d+/g)||['10']).map(Number); return n[n.length-1]; }
function fmt(n){ return Number.isInteger(n)?String(n):n.toFixed(1).replace(/\.0$/,''); }
function suggestLoad(l, reps, week, anchors, unit){
  const w=l.w;
  let base=exE1RM(l.name);                       // personal number wins
  if(base===null && w){ const [a,k]=w; base = (anchors&&anchors[a]) ? anchors[a]*k : null; }
  if(base===null) return w ? null : {txt:'bodyweight', bw:true};
  const type = w? w[2] : 'barbell';
  const val = base*pctForReps(reps)*LOAD_FACTOR[week];
  const step = unit==='lb'?5:2.5;
  const round = v=>Math.max(step, Math.round(v/step)*step);
  if(type==='dumbbell'){ const ph=round(val/2); return {txt:`${fmt(ph)} ${unit}/hand`, num:ph, type}; }
  const r=round(val); return {txt:`${fmt(r)} ${unit}`, num:r, type};
}

/* ===================== GENERATION ===================== */
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]];}return a;}
function getPool(group,equip){
  let pool = EX[group].filter(x=>x.eq.includes(equip));
  if(!pool.length) pool = EX[group].filter(x=>x.eq.includes('bodyweight'));
  return pool;
}
/* Which muscle group a move belongs to (V-taper slots can draw across groups). */
function groupOfName(name){ for(const g in EX){ if(EX[g].some(x=>x.n===name)) return g; } return null; }
/* A V-taper slot's moves that your equipment can do — or, failing that, the
   slot's whole muscle group (unless the slot says to skip). */
function vgPool(vg, equip){
  const V=VGROUPS[vg];
  let out=[];
  if(V.all) out=getPool(V.g, equip);
  else V.n.forEach(n=>{ const g=groupOfName(n); const x=g && EX[g].filter(e=>e.n===n)[0]; if(x && x.eq.includes(equip)) out.push(x); });
  if(!out.length && !V.skip) out=getPool(V.g, equip);
  if(V.load){ const loaded=out.filter(x=>x.w); if(loaded.length) out=loaded; }
  return out;
}
function buildQueues(equip){
  const q={},idx={};
  for(const g in EX){ q[g]=shuffle(getPool(g,equip)); idx[g]=0; }
  for(const v in VGROUPS){ q[v]=shuffle(vgPool(v,equip)); idx[v]=0; }
  return { take(group){ const pool=q[group]; if(!pool||!pool.length) return null;
    if(idx[group]>=pool.length){ q[group]=shuffle(pool); idx[group]=0; } return pool[idx[group]++]; }};
}
function targetCount(length, exp){
  const base={30:4,45:5,60:6,75:7}[length];
  const adj={beginner:-1,intermediate:0,advanced:1}[exp];
  return Math.max(3,Math.min(8,base+adj));
}
/* A hold is prescribed in seconds, not reps — "3 × 30–45 s", not "3 × 10–12". */
const HOLD_RX='30–45 s';
function isHold(name){ return typeof isTimedExercise==='function' && isTimedExercise(name); }
function liftBase(ex,group,goal){
  if(ex.rx) return {sets:ex.rx.s, reps:ex.rx.r, rest:ex.rx.rest, tag:ex.rx.tag};
  if(group!=='cardio' && isHold(ex.n)){
    const sp=(SCHEME[goal]||SCHEME.general).iso;
    return {sets:sp.s, reps:HOLD_RX, rest:sp.rest, tag:ex.c?'compound':'accessory'};
  }
  if(group==='cardio') return {sets:'',reps:CARDIO_RX[Math.floor(Math.random()*CARDIO_RX.length)],rest:'—',tag:'metcon'};
  const sp=(SCHEME[goal]||SCHEME.general)[ex.c?'comp':'iso'];
  return {sets:sp.s,reps:sp.r,rest:sp.rest,tag:ex.c?'compound':'accessory'};
}
function mkLift(ex,group,goal,finisher){ return {name:ex.n,group,compound:ex.c,w:ex.w,base:liftBase(ex,group,goal),finisher:!!finisher}; }
/* The prescription a move gets in a V-taper slot or on a day with its own
   scheme. A move's own rx and timed holds keep theirs. */
function slotBase(ex, base, vg, dayType){
  if(ex.rx || isHold(ex.n) && !(vg && VGROUPS[vg] && VGROUPS[vg].rx)) return base;
  const V=vg && VGROUPS[vg];
  if(V && V.rx) return {sets:V.rx.s, reps:V.rx.r, rest:V.rx.rest, tag:base.tag};
  const D=DAY_SCHEME[dayType];
  if(D){ const sp=D[ex.c?'comp':'iso']; return {sets:sp.s, reps:sp.r, rest:sp.rest, tag:base.tag}; }
  return base;
}
function mkSlotLift(ex, slot, goal, dayType){
  const vg = VGROUPS[slot] ? slot : null;
  const l=mkLift(ex, vg ? (groupOfName(ex.n)||VGROUPS[vg].g) : slot, goal);
  if(vg) l.vg=vg;
  l.base=slotBase(ex, l.base, vg, dayType);
  return l;
}
function pickLifts(dayType,count,queues,goal){
  const template=TEMPLATES[dayType]||['chest','back','quads','shoulders'];
  const lifts=[],used=new Set();
  let i=0, misses=0, maxMiss=template.length*4;
  while(lifts.length<count && misses<maxMiss){
    const group=template[i%template.length]; i++;
    let ex=null,tries=0;
    do{ ex=queues.take(group); tries++; }while(ex && used.has(ex.n) && tries<10);
    if(!ex || used.has(ex.n)){ misses++; continue; }
    used.add(ex.n); misses=0; lifts.push(mkSlotLift(ex,group,goal,dayType));
  }
  return {lifts,used};
}
function absFinisher(usedNames, equip, goal, skip){
  const pool=getPool('core',equip).filter(x=>!usedNames.has(x.n) && !(skip||[]).includes(x.n));
  return shuffle(pool).slice(0,2).map(ex=>{ const l=mkLift(ex,'core',goal,true); l.base={sets:'3',reps:isHold(ex.n)?HOLD_RX:'12–15',rest:'30 s',tag:'abs'}; return l; });
}
function dayIntensity(lifts, goal){
  if(!lifts.length) return 0;
  const cr = lifts.filter(l=>l.compound).length / lifts.length;
  const size = Math.min(1, lifts.length/8);
  const bump = {strength:.18,muscle:.12,fatloss:.1,endurance:.1,general:.04}[goal]||0;
  return Math.max(.28, Math.min(1, size*.45 + cr*.4 + bump));
}
function intensityLabel(v){ return v<0.5?'Light':v<0.72?'Moderate':'Hard'; }
/* Build one week of training days for a fixed structure. The queues are shared
   across weeks and keep advancing, so each week draws different exercises for
   the same day focus — cycling through the library rather than repeating. */
function buildWeekdays(layout, slots, count, queues, goal, equip, abs, absSkip){
  const weekdays=WEEKDAYS.map(l=>({label:l,rest:true}));
  layout.forEach((type,k)=>{
    // a custom day starts empty — you build it from blocks
    const custom = type==='Custom';
    const {lifts,used} = custom ? {lifts:[], used:new Set()} : pickLifts(type,count,queues,goal);
    if(abs && type!=='Conditioning'){ absFinisher(used,equip,goal,absSkip).forEach(l=>lifts.push(l)); }
    const slot=slots[k];
    weekdays[slot]={label:WEEKDAYS[slot],rest:false,type,lifts,inten:dayIntensity(lifts,goal)};
    if(custom) weekdays[slot].custom=true;
  });
  return weekdays;
}
const PROG_WEEKS = 5;

/* Cardio is one switch. Saved briefs from when it was a pick-one of four aims
   (longevity, bone, hike, joints) read as on — each of those is now covered. */
function cardioOn(){ return !!state.cardio && state.cardio!=='none'; }

/* ===================== CARDIO =====================
   The chosen aim is a weekly dose of sessions. Easy work takes the off days
   first — that is the point of zone 2, a day that costs you nothing else —
   and the hard session sits with a lifting day so the week still has room to
   recover. The movement rotates week to week, like the lifts do. */
function cardioPool(names, equip){
  const byName={}; EX.cardio.forEach(x=>{ byName[x.n]=x; });
  const pool=names.map(n=>byName[n]).filter(x=>x && x.eq.indexOf(equip)!==-1);
  return pool.length ? pool : getPool('cardio',equip);
}
function mkCardioLift(sess, ex){
  return {name:ex.n, group:'cardio', compound:0, cardio:sess.kind, cue:sess.cue, pool:sess.pool,
          base:{sets:'', reps:sess.rx, rest:'—', tag:sess.tag}};
}
function cardioSessions(aim, equip, week){
  const A=CARDIO_AIMS[aim];
  if(!A || !A.sessions || !A.sessions.length) return [];
  const out=[];
  A.sessions.forEach((s,si)=>{
    const pool=cardioPool(s.pool, equip);
    for(let i=0;i<s.n;i++){
      const ex=pool[(i + (week-1)*s.n) % pool.length];
      out.push({kind:s.kind, tag:s.tag, rx:s.rx, cue:s.cue, covers:s.covers||[], hard:!!s.hard, long:!!s.long, lift:mkCardioLift(s,ex)});
    }
  });
  return out;
}
/* A rest day that picks up cardio becomes a light day of its own; a training
   day just gets the session appended after the lifting. */
function attachCardio(weekdays, i, sess){
  const d=weekdays[i];
  if(d.rest) weekdays[i]={label:d.label, rest:false, cardioDay:true, type:sess.kind, lifts:[sess.lift], inten:0.3};
  else d.lifts.push(sess.lift);
  return weekdays[i].label;
}
function applyCardio(weekdays, aim, equip, week){
  let sessions=cardioSessions(aim, equip, week);
  if(!sessions.length) return [];
  if(week===PROG_WEEKS) sessions=sessions.filter(s=>!s.hard);   // deload keeps the easy work
  const rest=[], train=[];
  weekdays.forEach((d,i)=>{ (d.rest?rest:train).push(i); });
  const summary={};
  const note=(s,day)=>{
    const k=s.kind;
    if(!summary[k]) summary[k]={kind:k, tag:s.tag, rx:s.rx, cue:s.cue, covers:s.covers, n:0, days:[], moves:[]};
    summary[k].n++; summary[k].days.push(day);
    if(summary[k].moves.indexOf(s.lift.name)===-1) summary[k].moves.push(s.lift.name);
  };
  /* Hard sessions sit with a lifting day, spread as far apart as the week
     allows rather than stacked at the end of it. */
  const hard=sessions.filter(s=>s.hard), slots=train.length?train:rest, taken=[];
  hard.forEach((s,k)=>{
    let i = hard.length>1 ? Math.round(k*(slots.length-1)/(hard.length-1)) : slots.length-1;
    while(taken.indexOf(i)!==-1 && taken.length<slots.length) i=(i+1)%slots.length;
    taken.push(i);
    note(s, attachCardio(weekdays, slots[i], s));
  });
  /* Easy sessions take the off days: the long one (the loaded climb) from the
     end of the week, where a weekend usually is, the rest from the front. Any
     that don't fit go on lifting days that aren't already carrying a hard
     session, spread out, and only then double up. */
  const restQ=rest.slice(), overflow=[];
  sessions.filter(s=>!s.hard).sort((a,b)=>(b.long?1:0)-(a.long?1:0)).forEach(s=>{
    if(restQ.length) note(s, attachCardio(weekdays, s.long ? restQ.pop() : restQ.shift(), s));
    else overflow.push(s);
  });
  if(overflow.length){
    const hardDays=taken.map(i=>slots[i]);
    const free=train.filter(i=>hardDays.indexOf(i)===-1);
    const pool=free.length ? free : train.length ? train : rest;
    overflow.forEach((s,k)=>{
      note(s, attachCardio(weekdays, pool[Math.floor(k*pool.length/overflow.length)], s));
    });
  }
  const order=CARDIO_AIMS[aim].sessions.map(x=>x.kind);           // list in plan order
  return Object.keys(summary).sort((a,b)=>order.indexOf(a)-order.indexOf(b)).map(k=>{
    const s=summary[k];
    s.days.sort((a,b)=>WEEKDAYS.indexOf(a)-WEEKDAYS.indexOf(b));
    return s;
  });
}
function generate(){
  const {goal,days,exp,equip,length,split,abs}=state;
  const aim = cardioOn() ? 'all' : 'none';
  const vtaper = split==='vtaper';
  const layout = split==='custom' ? Array(days).fill('Custom')
               : vtaper ? vtaperSplit(days)
               : split==='muscle' ? muscleSplit(days) : chooseSplit(days,goal,exp);
  const queues=buildQueues(equip);           // shared across weeks -> week-to-week variation
  const count=targetCount(length,exp);
  const slots=DAY_SLOTS[days];
  const weeks={};
  let cardioSummary=[];
  for(let w=1; w<=PROG_WEEKS; w++){
    weeks[w]=buildWeekdays(layout, slots, count, queues, goal, equip, abs, vtaper?VT_ABS_SKIP:null);
    const placed=applyCardio(weeks[w], aim, equip, w);
    if(w===1) cardioSummary=placed;
  }
  const uniq=[...new Set(layout)];
  const splitName = split==='custom' ? 'Custom split' : vtaper ? 'V-taper · leg health' : split==='muscle' ? 'Body-part split'
      : (uniq.length<=2 ? uniq.join(' / ') : (days===6?'Push · Pull · Legs ×2':uniq.slice(0,3).join(' · ')));
  const A=CARDIO_AIMS[aim];
  const cardio = cardioSummary.length ? {aim, label:A.label, sub:A.sub, note:A.note, sessions:cardioSummary} : null;
  return {meta:GOAL_META[goal], weeks, weekdays:weeks[1], days, length, splitName, goal, equip, abs, cardio,
          custom: split==='custom', vtaper};
}
