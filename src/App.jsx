import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth'
import { collection, doc, setDoc, deleteDoc, getDoc, getDocs, query, orderBy } from 'firebase/firestore'
import { db, auth, googleProvider } from './firebase'
import {
  C, EXERCISE_NAMES, TECHNIQUES, VIDEOS, PROGRAMS,
  getSessionFocus, dayName, dayShort, SLOT_LABELS, exGroup, ALL_GROUPS,
  exClass, EX_CLASS_RANK, GROUP_META, registerCustomEx, unregisterCustomEx,
  BANDS, COLOR_HEX, BAND_BRANDS, GEAR,
  GEAR_TYPES, GEAR_TYPE_LABELS, GEAR_TYPE_CAP, gearTypeCap, inferGearType,
  calcToday, PROG_REPS,
  getTechMap, getWeekTechniques,
  progSplitDays, progLengthWeeks, progBlockWorkouts,
  sessionForIdx, weekForIdx,
  SCHED_PRESETS, WEEKDAY_ABBR, schedKeyForDays, schedLabel,
  SCHED_CYCLE_PRESETS, cyclePatternOf,
  isDeloadWeek, isDeloadWorkout, isDeloadSession, deloadProtocolText,
  saveCustomProgram, deleteCustomProgram, getCustomPrograms, mergeCustomPrograms,
  setCustomPrograms, getCustomProgramTombstones, setCustomProgramTombstones,
  resolveProgIdx,
  getSessionEx, effSplitId, progNativeSplitId, splitsReg,
  splitScheduleCheck, weekdayMapFor,
  focusForWeekSession, focusMuscleOf, orderSlotsByFocus,
  /* progDefaultSets was USED at getOrInit/addEx but never imported — opening
     any exercise in the PWA threw ReferenceError. Introduced 2026-07-30 with
     the 1→3 set seeding change; esbuild does not flag an undeclared global. */
  progDefaultSets, TRAINING_STYLE,
  /* Re-reads TRAINING_STYLE and BODY_MEASURE in place after a cloud adopt
     replaces the profile (finding 10). Without it the running session keeps the
     old rirTarget, which feeds READY / STALLED, for the workout about to be
     logged. */
  refreshProfileHolders,
  /* Belt band path inputs. Mirrored from the profile; no editor here (the HTML
     app owns it), same as defaultSets / volumeModel. */
  /* bodyMeasureNum is imported, not re-derived: the belt-default effect reads a
     landmark out of BODY_MEASURE by key, and a bare truthiness check there would
     accept the string "28" that this guard exists to refuse. */
  BODY_MEASURE, bodyMeasureComplete, bodyMeasureNum,
} from './data'
import RBTS_PHASE1 from './phase1.js'
import RBTS_REPORTS from './reports.js'
import { extractInventory } from './backup.js'
import { unwrapMeta, reconcileBandGeom, reconcileProfiles,
         unwrapCustomPrograms, reconcileCustomPrograms } from './metaReconcile.js'

// ─────────────────────────────────────────────────────────────────────────────
// LOCAL DATE HELPER — avoid toISOString() (UTC), which rolls the date forward
// for afternoon/evening workouts in zones behind UTC (e.g. Hawaii UTC-10).
// ─────────────────────────────────────────────────────────────────────────────
const localISO = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`

// ── Phase 1: ensure profile registry exists (additive · idempotent · non-destructive) ──
try { if (RBTS_PHASE1 && RBTS_PHASE1.migrateToProfiles) RBTS_PHASE1.migrateToProfiles() }
catch (e) { console.warn('RBTS_PHASE1 migrate failed', e) }
const RBTS_AP = (() => { try { return localStorage.getItem('rbts_activeProfile') || 'greg' } catch { return 'greg' } })()
const apk = (base) => (RBTS_PHASE1 ? RBTS_PHASE1.profileKey(base, RBTS_AP) : ('rbts_' + base))

// ── Per-account SETTINGS (Phase 2): start date, schedule, active program ──
// Stored locally under the active profile's namespaced keys (the same keys
// TodayTab used before) AND, when signed in, synced to users/{uid}/meta/settings
// with last-write-wins by `updatedAt` — the same reconcile pattern as the log.
function lsGet(key, def) {
  try { const s = localStorage.getItem(key); return s !== null ? JSON.parse(s) : def } catch { return def }
}
function lsSet(key, val) { try { localStorage.setItem(key, JSON.stringify(val)) } catch { /* storage is best effort */ } }
function getLocalSettings() {
  return {
    startDate: lsGet(apk('startDate'), '2026-06-01'),
    schedule:  lsGet(apk('schedule'),  'MWF'),
    progIdx:   lsGet(apk('progIdx'),   0),
    splitId:   lsGet(apk('splitId'),   ''),   // P6: global split override ('' = program native)
    updatedAt: lsGet(apk('settingsUpdatedAt'), 0),
  }
}
// Write settings to localStorage; when `uid` is given, also push to Firestore.
function persistSettings(s, uid) {
  lsSet(apk('startDate'), s.startDate)
  lsSet(apk('schedule'),  s.schedule)
  lsSet(apk('progIdx'),   s.progIdx)
  lsSet(apk('splitId'),   s.splitId ?? '')
  lsSet(apk('settingsUpdatedAt'), s.updatedAt || 0)
  if (uid) saveSettingsToFirestore(uid, s).catch(e => console.error('Save settings failed:', e))
}

// ─────────────────────────────────────────────────────────────────────────────
// STYLE HELPERS
// ─────────────────────────────────────────────────────────────────────────────
const widget = {
  background:C.bgWidget, border:`1px solid ${C.accentDim}`,
  borderRadius:8, boxShadow:`0 0 12px ${C.accentGlow}`, padding:16,
}
const lbl = { fontSize:10, letterSpacing:'0.12em', textTransform:'uppercase',
  color:C.textSec, display:'block', marginBottom:4 }
const readoutStyle = { fontFamily:'monospace', fontSize:18, color:C.readout,
  textShadow:`0 0 8px rgba(0,212,255,0.5)` }
const pill = (color) => ({
  display:'inline-block', padding:'2px 7px', borderRadius:4, fontSize:9,
  fontFamily:'monospace', letterSpacing:'0.1em', textTransform:'uppercase',
  fontWeight:700, background:`${color}22`, border:`1px solid ${color}66`, color,
})
const btn = (active, color=C.accent) => ({
  background: active ? `${color}22` : 'transparent',
  border:`1px solid ${active ? color : C.dimGray}`,
  color: active ? color : C.textSec,
  borderRadius:4, padding:'4px 10px', fontFamily:'monospace',
  fontSize:11, cursor:'pointer', letterSpacing:'0.08em',
  textTransform:'uppercase', transition:'all 0.15s',
})
const inputStyle = {
  background:C.bgInput, border:`1px solid ${C.accentDim}`, color:C.text,
  borderRadius:4, padding:'5px 8px', fontFamily:'monospace', fontSize:12, outline:'none',
}

const MONTH_NAMES = ['January','February','March','April','May','June','July',
                    'August','September','October','November','December']
/* Today as a LOCAL ISO date. toISOString() is UTC, which in Hawaii is tomorrow
   for most of the day -- and an anchor one day out shifts the whole cycle. */
function todayIsoLocal() {
  const d = new Date(), p2 = x => (x < 10 ? '0' : '') + x
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate())
}
/* data.js keeps unquoteSched private, and widening its exports for one caller
   is not worth it. useLS stringifies a plain string, so the quotes are real. */
function unq(v) {
  return (typeof v === 'string' && v.length >= 2 &&
          v.charAt(0) === '"' && v.charAt(v.length - 1) === '"') ? v.slice(1, -1) : v
}
/* Group scheduleOutlook rows into calendar months. `pad` is the blank cells
   before a month's first day, so dates line up under the right weekday. The
   first month starts at the from-date, and padding by its weekday is right
   for it too. Mirrors outlookMonths in fitness_app.html. */
function outlookMonths(rows) {
  const months = []
  let cur = null
  for (const r of rows) {
    const d = new Date(r.date + 'T00:00:00')
    const key = d.getFullYear() + '-' + d.getMonth()
    if (!cur || cur.key !== key) {
      cur = { key, pad: d.getDay(), cells: [],
              label: MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear() }
      months.push(cur)
    }
    cur.cells.push({ row: r, dom: d.getDate() })
  }
  return months
}
/* The next two months, for EITHER kind of schedule -- "where does my deload
   fall" is a question a Mon/Wed/Fri user has too. Mirrors ScheduleCalendar in
   fitness_app.html. */
function ScheduleCalendar({ prog, sched, startDate }) {
  if (!prog || !startDate) return null
  const today = new Date(); today.setHours(0,0,0,0)
  /* sessionForIdx, weekForIdx and isDeloadWorkout read app state, so the
     module takes them by injection -- an object literal at the call site
     rather than an addition to makeReportCtx, which has no use for them. */
  /* The schedule the CHOOSER holds, not the one storage holds. They differ for
     exactly one render after a mode switch, and that is the render the user
     sees when they tap CYCLE. */
  const calWpw = RBTS_REPORTS.schedWorkoutsPerWeek(sched)
  const rows = RBTS_REPORTS.scheduleOutlook(sched, prog, startDate, today, 2, {
    sessionForIdx,
    weekForIdx: (pr, i) => weekForIdx(pr, i, calWpw),
    isDeloadWorkout: (pr, i) => isDeloadWorkout(pr, i, calWpw),
  })
  const months = outlookMonths(rows)
  const firstDeload = rows.find(r => r.isDeload) || null
  /* One letter for the session, from the split's own day name. */
  /* A SHORT, UNIQUE code per session. A blind first letter collided on the
     very split a fresh install lands on: body_part_5's CHEST, BACK, TRICEPS,
     BICEPS, CORE+LEGS gave C B T B C, so four of the five sessions could not
     be told apart. RBTS_REPORTS.sessionCodes lengthens only what collides, so
     the common splits keep one letter. Built ONCE per split, not per cell, and
     the session NAME is on the tooltip as well -- the tooltip named no session
     at all before. */
  const splitDays = progSplitDays(prog)
  const codeList = RBTS_REPORTS.sessionCodes(
    splitDays.map(k => dayName(prog, k) || k))
  const codeOf = {}
  splitDays.forEach((k, ci) => { codeOf[k] = codeList[ci] })
  const sessionLetter = r => {
    if (!r.isWk) return ''
    return codeOf[r.sKey] || String(r.sKey || '').charAt(0).toUpperCase()
  }
  const cellTitle = r => {
    if (r.isWk) {
      return r.date + '  ' + (dayName(prog, r.sKey) || r.sKey) +
             '  workout #' + r.num + '  week ' + r.week +
             (r.isDeload ? '  DELOAD' : '')
    }
    /* A training day the program has not reached yet is NOT a rest day. */
    return r.date + (r.preStart ? '  before your first workout' : '  rest')
  }
  return (
    <div style={{display:'flex',flexDirection:'column',gap:10,marginTop:4}}>
      <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
        letterSpacing:'0.08em'}}>NEXT 2 MONTHS</span>
      {months.map(m => (
        <div key={m.key} style={{display:'flex',flexDirection:'column',gap:3}}>
          <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,
            letterSpacing:'0.06em'}}>{m.label.toUpperCase()}</span>
          <div style={{display:'grid',gridTemplateColumns:'repeat(7,28px)',gap:2}}>
            {WEEKDAY_ABBR.map(w => (
              <span key={'h'+w} style={{fontFamily:'monospace',fontSize:8,
                color:C.dimGray,textAlign:'center'}}>{w.charAt(0)}</span>
            ))}
            {Array.from({length:m.pad}).map((_, k) => <span key={'p'+k} />)}
            {m.cells.map(c => {
              const r = c.row
              const bg = r.isDeload ? C.deload : (r.isWk ? C.accent : 'transparent')
              const fg = r.isWk ? C.bgDeep : C.dimGray
              return (
                <span key={r.date}
                  title={cellTitle(r)}
                  style={{fontFamily:'monospace',height:30,borderRadius:3,
                    display:'flex',flexDirection:'column',alignItems:'center',
                    justifyContent:'center',lineHeight:1.1,background:bg,color:fg}}>
                  <span style={{fontSize:9}}>{c.dom}</span>
                  <span style={{fontSize:7}}>{sessionLetter(r)}</span>
                </span>
              )
            })}
          </div>
        </div>
      ))}
      <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,lineHeight:1.6}}>
        filled = workout day, with its session code · empty = rest
        {firstDeload ? '  ·  DELOAD begins ' + firstDeload.date
                     : '  ·  no deload in this window'}
      </span>
    </div>
  )
}
// Schedule picker: preset buttons (3–6 day) PLUS a per-weekday toggle row for any
// custom set of training days. The active program's split rotates across whichever
// days are chosen, automatically. Mirrors ScheduleChooser in fitness_app.html.
function ScheduleChooser({ sched, setSched, prog, startDate }) {
  const isCyc = RBTS_REPORTS.schedIsCycle(sched)
  const res = RBTS_REPORTS.schedResolve(sched)
  const days = isCyc ? [] : res.days
  const activeKey = isCyc ? null : schedKeyForDays(days)
  const pattern = isCyc ? res.pattern : []
  const anchor = isCyc ? res.anchor : todayIsoLocal()
  const runs = isCyc ? RBTS_REPORTS.schedSimpleRuns(pattern) : null
  /* Remember the token from the OTHER mode so the toggle is reversible.
     Without this, switching to CYCLE and back throws away a custom weekday
     set the user built by hand. */
  const [lastWeekly, setLastWeekly] = useState(isCyc ? 'MWF' : unq(sched))
  const [lastCycle, setLastCycle] = useState(isCyc ? unq(sched) : null)
  // P2: optional prog/startDate light up the compatibility banner + weekday map
  const chk = prog ? splitScheduleCheck(prog, sched) : null
  const map = (prog && chk && chk.ok && chk.driftFree)
    ? weekdayMapFor(prog, startDate, sched) : null
  const toggleDay = (dn) => {
    const has = days.includes(dn)
    const nd = has ? days.filter(x => x !== dn) : days.concat([dn])
    if (nd.length === 0) return                 // never allow zero training days
    setSched(schedKeyForDays(nd))
  }
  const toWeekdays = () => {
    if (!isCyc) return
    setLastCycle(unq(sched))
    setSched(lastWeekly || 'MWF')
  }
  const toCycle = () => {
    if (isCyc) return
    setLastWeekly(unq(sched))
    /* A new cycle starts TODAY. Setting one up means "my cycle starts now",
       and the CYCLE STARTS field is there for when it does not. */
    setSched(lastCycle || RBTS_REPORTS.schedTokenForCycle([1,1,1,0,0], todayIsoLocal()))
  }
  /* Every cycle edit goes through here, so the refusal of a zero-workout
     pattern is written ONCE. The weekday toggles refuse zero the same way. */
  const writeCycle = (pat, a) => {
    if (!pat.length || !pat.some(x => x === 1)) return
    setSched(RBTS_REPORTS.schedTokenForCycle(pat, a || anchor))
  }
  const setRuns = (on, off) => writeCycle(cyclePatternOf(on, off), anchor)
  const flipDay = (i) => {
    const pat = pattern.slice()
    pat[i] = pat[i] ? 0 : 1
    writeCycle(pat, anchor)
  }
  const growCycle = (delta) => {
    const pat = pattern.slice()
    if (delta > 0) pat.push(0)
    else if (pat.length > 1) pat.pop()
    writeCycle(pat, anchor)
  }
  return (
    <div style={{display:'flex',flexDirection:'column',gap:8,maxWidth:430}}>
      <div style={{display:'flex',gap:6}}>
        <button style={btn(!isCyc)} onClick={toWeekdays}>WEEKDAYS</button>
        <button style={btn(isCyc)} onClick={toCycle}>CYCLE</button>
      </div>
      {!isCyc && (
      <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
        {SCHED_PRESETS.map(p => (
          <button key={p.key} style={btn(activeKey===p.key)} onClick={()=>setSched(p.key)}>
            {p.label} · {p.sub}
          </button>
        ))}
      </div>
      )}
      {!isCyc && (
      <div style={{display:'flex',gap:4,flexWrap:'wrap',alignItems:'center'}}>
        <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
          letterSpacing:'0.08em',marginRight:2}}>CUSTOM</span>
        {[1,2,3,4,5,6,0].map(dn => {
          const on = days.includes(dn)
          return (
            <button key={dn} onClick={()=>toggleDay(dn)}
              style={{...btn(on), padding:'5px 8px', minWidth:30, fontSize:11}}>
              {WEEKDAY_ABBR[dn].charAt(0)}
            </button>
          )
        })}
      </div>
      )}
      {isCyc && (
        <div style={{display:'flex',flexDirection:'column',gap:8}}>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            {SCHED_CYCLE_PRESETS.map(p => (
              <button key={p.label}
                style={btn(!!runs && runs.on === p.on && runs.off === p.off)}
                onClick={()=>setRuns(p.on, p.off)}>{p.label}</button>
            ))}
          </div>
          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
              letterSpacing:'0.08em'}}>ON DAYS</span>
            <input type="number" min="1" max="30" value={runs ? runs.on : ''}
              placeholder="—"
              onChange={e => {
                const v = parseInt(e.target.value, 10)
                if (v >= 1 && v <= 30) setRuns(v, runs ? runs.off : 1)
              }}
              style={{...readoutStyle, width:52, fontSize:12}} />
            <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
              letterSpacing:'0.08em'}}>OFF DAYS</span>
            <input type="number" min="0" max="30" value={runs ? runs.off : ''}
              placeholder="—"
              onChange={e => {
                const v = parseInt(e.target.value, 10)
                if (v >= 0 && v <= 30) setRuns(runs ? runs.on : 1, v)
              }}
              style={{...readoutStyle, width:52, fontSize:12}} />
          </div>
          {!runs && (
            <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,lineHeight:1.5}}>
              this is a free pattern — the two numbers describe a plain
              on-then-off cycle, and typing one rebuilds the pattern
            </span>
          )}
          <div style={{display:'flex',gap:3,flexWrap:'wrap',alignItems:'center'}}>
            {pattern.map((v, i) => (
              <button key={i} onClick={()=>flipDay(i)}
                title={'day ' + (i+1) + ' of the cycle'}
                style={{...btn(v === 1), padding:'5px 6px', minWidth:34, fontSize:9}}>
                {v === 1 ? 'ON' : 'OFF'}
              </button>
            ))}
            <button onClick={()=>growCycle(1)} title="make the cycle one day longer"
              style={{...btn(false), padding:'5px 8px', fontSize:11}}>+</button>
            <button onClick={()=>growCycle(-1)} title="make the cycle one day shorter"
              style={{...btn(false), padding:'5px 8px', fontSize:11}}>−</button>
          </div>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>
            tap any day to flip it
          </span>
          <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
              letterSpacing:'0.08em'}}>CYCLE STARTS</span>
            <input type="date" value={anchor}
              onChange={e => { if (e.target.value) writeCycle(pattern, e.target.value) }}
              style={{...readoutStyle, width:150, fontSize:12}} />
          </div>
        </div>
      )}
      <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,lineHeight:1.5}}>
        {schedLabel(sched)} — your program's split rotates across your training
        days automatically.
      </span>
      {chk && (!chk.ok || !chk.driftFree) && (
        <div style={{border:`1px solid ${C.amber}`,borderRadius:6,padding:'8px 10px',
          display:'flex',flexDirection:'column',gap:6}}>
          <span style={{fontFamily:'monospace',fontSize:10,color:C.amber,lineHeight:1.5}}>
            ⚠ {chk.msg}
          </span>
          {chk.suggestions.length > 0 && (
            <div style={{display:'flex',gap:4,flexWrap:'wrap',alignItems:'center'}}>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
                letterSpacing:'0.08em'}}>TRY:</span>
              {chk.suggestions.map((p,i) => (
                <button key={i} onClick={()=>{
                  /* A weekday suggestion carries `days`; a cycle suggestion
                     carries `on` and `off`. Reading the wrong one writes a
                     schedule of undefined. */
                  if (p.days) setSched(schedKeyForDays(p.days))
                  else writeCycle(cyclePatternOf(p.on, p.off), anchor)
                }}
                  style={{...btn(false),padding:'4px 8px',fontSize:10}}>{p.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {map && (
        <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,lineHeight:1.6}}>
          {map.map(m => WEEKDAY_ABBR[m.dn].toUpperCase()+' '+dayName(prog, m.sKey)).join(' · ')}
        </span>
      )}
      <ScheduleCalendar prog={prog} sched={sched} startDate={startDate} />
    </div>
  )
}

// P3: global split picker — one setting, applies to the active program.
// '' = program's own split; anything else re-derives sessions per muscle.
function SplitChooser({ split, setSplit, prog }) {
  const S = splitsReg()
  const native = progNativeSplitId(prog)
  const cur = split || ''
  const nativeLbl = (S[native] && S[native].label) || native
  return (
    <div style={{display:'flex',flexDirection:'column',gap:6,maxWidth:430}}>
      <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
        <button style={btn(cur==='')} onClick={()=>setSplit('')}>
          PROGRAM DEFAULT · {nativeLbl}</button>
        {Object.keys(S).map(id => (
          <button key={id} style={btn(cur===id)} onClick={()=>setSplit(id)}>{S[id].label}</button>
        ))}
      </div>
      <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,lineHeight:1.5}}>
        Sessions re-derive from the program's per-muscle exercises. Your week and
        workout count are kept when you switch.
      </span>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// PHASE 2: intensifier / segmented-set helpers (registry from phase1.js)
// A set is EITHER a simple set ({reps,bands}) OR a segmented set
// ({intensifier, segments:[{bands,reps}]}). Both may carry an optional `rir`.
// These mirror the helpers in fitness_app.html so both apps read/write the
// identical persisted shape (schemaVersion 2).
// ─────────────────────────────────────────────────────────────────────────────
const INTENS = (RBTS_PHASE1 && RBTS_PHASE1.INTENSIFIERS) ? RBTS_PHASE1.INTENSIFIERS : { straight:{label:'Straight Set',order:0} }
const INTENS_OPTS = Object.keys(INTENS).sort((a,b) => (INTENS[a].order||99)-(INTENS[b].order||99))
const intensLabel = (k) => (INTENS[k] && INTENS[k].label) || k
const setIntensifier = (s) => (s && s.intensifier) ? s.intensifier : ((s && s.drop) ? 'drop_set' : 'straight')
const isPlainSet = (s) => setIntensifier(s) === 'straight'
// Does ANY of these choices log phases? A set may carry more than one
// intensifier (`also`, 2026-11-29); one phased choice makes the row phases.
const listUsesSeg = (list) => list.some(k => !!(INTENS[k] && INTENS[k].usesSegments))
const DEFAULT_RIR = (() => { try {
  const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
  const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
  const p = ps.find(x => x.id === ap)
  return (p && typeof p.rirTarget === 'number') ? p.rirTarget : 1
} catch { return 1 } })()
// ── Phase 3: active-profile-driven progression targets (default to legacy globals) ──
/* Resolved through `population` and `volumeModel`: PROFILE_DEFAULTS <
   POPULATION_DEFAULTS < VOLUME_MODEL_DEFAULTS < whatever the profile set
   explicitly. Neither layer EVER overrides an explicit field — Greg's
   rirTarget of 1 stays 1 under older_adult, which would otherwise suggest 2,
   and under "hit", which would otherwise suggest 0. Mirrors fitness_app.html. */
const _ACTIVE_PROFILE = (() => { try {
  const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
  const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
  const raw = ps.find(x => x.id === ap) || null
  if (!raw) return null
  return (RBTS_PHASE1 && RBTS_PHASE1.resolveProfile) ? RBTS_PHASE1.resolveProfile(raw) : raw
} catch { return null } })()
const PROG_TARGET_REPS = (_ACTIVE_PROFILE && typeof _ACTIVE_PROFILE.progressReps === 'number') ? _ACTIVE_PROFILE.progressReps : PROG_REPS
const RIR_TARGET = (_ACTIVE_PROFILE && typeof _ACTIVE_PROFILE.rirTarget === 'number') ? _ACTIVE_PROFILE.rirTarget : DEFAULT_RIR
/* THE LIVE VALUE, added 2026-09-17, mirrors fitness_app.html's rirTargetNow().
   RIR_TARGET above is snapshotted once at module load, which was fine while
   nothing could edit it -- the TRAINING STYLE panel now has an RIR control
   that writes TRAINING_STYLE.rirTarget (the mutable holder), so a caller that
   kept reading RIR_TARGET would show the old target until the next reload.
   null in the holder means PROFILE, and that branch RE-RESOLVES from storage
   rather than reading the snapshot. Reading the snapshot was wrong for the one
   case the button exists to serve: tapping PROFILE on a HIT profile that
   carried an explicit rirTarget DELETES the stored key, so the resolver
   answers VOLUME_MODEL_DEFAULTS' 0 while the snapshot still holds the old
   explicit value -- PROFILE would seed the number it had just cleared. */
function rirTargetResolved() {
  try {
    const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
    const raw = ps.find(x => x.id === ap) || null
    if (!raw) return RIR_TARGET
    const r = (RBTS_PHASE1 && RBTS_PHASE1.resolveProfile) ? RBTS_PHASE1.resolveProfile(raw) : raw
    return (r && typeof r.rirTarget === 'number') ? r.rirTarget : RIR_TARGET
  } catch { return RIR_TARGET }
}
function rirTargetNow() {
  return (TRAINING_STYLE && typeof TRAINING_STYLE.rirTarget === 'number'
          && TRAINING_STYLE.rirTarget >= 0)
         ? TRAINING_STYLE.rirTarget : rirTargetResolved()
}
/* THE SAME TREATMENT FOR progressReps, added 2026-10-21, and it matters more
   than the RIR one: progressionState reads progressReps and has NOT read
   rirTarget since 2026-09-17, when the bar started sliding on each set's own
   logged rir. So that change gave the live read to the field the module
   stopped reading and left the snapshot on the field it reads.

   PROG_TARGET_REPS is snapshotted at module load. fitness_app.html says that
   is "fine because nothing edits it" and there it is TRUE -- that app has no
   Firestore, and its REPLACE ALL alert tells you to reload. HERE IT IS FALSE:
   a cloud adopt rewrites rbts_profiles mid-session and refreshProfileHolders
   exists precisely so the running session follows it. The comment travelled
   across without the condition that made it true.

   Measured on a genuine discarding adopt with no reload (emulator, same uid,
   older local): set rows went 1 -> 3 and the seeded RIR 0 -> 2, both correct,
   while the printed bar stayed at >=13 with progressReps already 20 in
   storage. A reload then showed >=21.

   There is no holder for this field -- readTrainingStyle does not carry it --
   so this RE-RESOLVES from storage, exactly like rirTargetResolved, and falls
   back to the snapshot on any failure. */
function progTargetRepsNow() {
  try {
    const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
    const raw = ps.find(x => x.id === ap) || null
    if (!raw) return PROG_TARGET_REPS
    const r = (RBTS_PHASE1 && RBTS_PHASE1.resolveProfile) ? RBTS_PHASE1.resolveProfile(raw) : raw
    return (r && typeof r.progressReps === 'number') ? r.progressReps : PROG_TARGET_REPS
  } catch { return PROG_TARGET_REPS }
}

/* ── CADENCE AND TIME-UNDER-LOAD TARGET, RE-RESOLVED LIVE ────────────────────
   Spec: docs/superpowers/specs/2026-11-07-cadence-and-time-under-load-design.md

   THE SAME TREATMENT progTargetRepsNow GOT, AND FOR THE SAME REASON. A cloud
   adopt rewrites rbts_profiles mid-session and refreshProfileHolders exists
   precisely so the running session follows it. fitness_app.html keeps a
   load-time snapshot and there that is correct -- it has no Firestore, so
   nothing can change the value mid-session. THAT ASYMMETRY IS DELIBERATE and
   the parity suite asserts it; do not "fix" it by snapshotting here or by
   re-resolving there.

   ALL THREE RETURN null ON A FRESH INSTALL. A fresh install is neutral: the
   app goes to Daniel, Jaclyn and Mike and none of Greg's numbers are seeded. */
function activeRawProfile() {
  try {
    const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
    const raw = ps.find(x => x.id === ap) || null
    if (!raw) return null
    return (RBTS_PHASE1 && RBTS_PHASE1.resolveProfile)
      ? RBTS_PHASE1.resolveProfile(raw) : raw
  } catch { return null }
}
/* THE LOADER'S OWN VALIDATOR, factored out so the TRAINING STYLE settings
   panel can run a typed candidate through the EXACT SAME check cadenceNow
   applies to a stored one -- never a second copy of the rule. A candidate
   the panel would accept but a reload would refuse is exactly the "screen
   says it worked" defect fixed in fitness_app.html by commit 149571f. */
function cadenceFromCandidate(c) {
  return RBTS_REPORTS.validCadence(c)
    ? { pos: c.pos, hold: c.hold, neg: c.neg, turn: c.turn } : null
}
function cadenceNow() {
  const p = activeRawProfile()
  return cadenceFromCandidate(p && p.cadenceSec)
}
function tulTargetFromCandidate(t) {
  const pos = v => typeof v === 'number' && isFinite(v) && v > 0
  if (!(t && pos(t.lo) && pos(t.hi) && t.hi >= t.lo)) return null
  /* THE OPTIONAL CEILING (SPEC_tul_ceiling.md, 2026-11-10). Absent is a
     valid answer -- HIGH then stays both the READY bar and the TUL_LONG
     ceiling, exactly as before the field existed. Present, it must sit AT
     OR ABOVE HIGH: a ceiling under the floor would complain about the very
     set READY requires, so it is refused the way hi < lo is -- the WHOLE
     window is refused, never a half of it stored. */
  if (t.cap == null) return { lo: t.lo, hi: t.hi }
  if (!(pos(t.cap) && t.cap >= t.hi)) return null
  return { lo: t.lo, hi: t.hi, cap: t.cap }
}
function tulTargetNow() {
  const p = activeRawProfile()
  return tulTargetFromCandidate(p && p.tulTargetSec)
}
function progRepsLowerNow() {
  const p = activeRawProfile()
  return (p && typeof p.progressRepsLower === 'number' && p.progressRepsLower > 0)
    ? p.progressRepsLower : null
}
function secPerRepNow() {
  const c = cadenceNow()
  return c ? RBTS_REPORTS.cadenceSecPerRep(c) : null
}

/* THE RAW STORED VALUE, UNVALIDATED, READ LIVE. Exists for exactly one
   reader: the "cannot read" banner, which must know the difference between
   "no cadence is stored" and "something is stored and this build cannot use
   it". cadenceNow() answers null for both, so it cannot tell them apart.

   WHY IT IS LIVE AND NOT A SNAPSHOT (Task 12's reviewer, 2026-11-09): the
   banner used _ACTIVE_PROFILE.cadenceSec, which is resolved once at page
   load. Every box beside it reads live through cadenceNow, because a cloud
   adopt rewrites rbts_profiles mid-session -- that asymmetry is the whole
   reason progTargetRepsNow exists. So if an adopt pushed an UNREADABLE
   cadence onto a profile that had NONE at load, the snapshot was null, the
   banner stayed silent, and the four boxes simply went empty with nothing on
   screen to say why. That is browser check 31's scenario exactly.

   A SNAPSHOT BESIDE A LIVE READ IS THE 2026-10-21 ctx.progressReps DEFECT in
   miniature: the justification for snapshotting travelled from the HTML app,
   which has no Firestore and therefore cannot change the value mid-session,
   to the PWA, where it can. */
function rawCadenceNow() {
  const p = activeRawProfile()
  return (p && p.cadenceSec != null) ? p.cadenceSec : null
}
/* A MINIMAL ctx, not makeReportCtx(). phaseTul and actualCadence read
   ctx.cadence and nothing else, while makeReportCtx takes the whole log. */
function cadCtx() { return { cadence: cadenceNow() } }

/* --- ONE MERGE RULE FOR THE SETTINGS BOXES ----------------------------------
   Mirrors fitness_app.html (commit 149571f). THE DISPLAY AND THE WRITER MUST
   READ THE SAME VALUES, and for one day in that app they did not. Each box
   displayed `buffer[key] else holder[key]`, but the save handler built its
   candidate object from the HOLDER ALONE and merged in only the single field
   being typed. The holder is null on every real profile and nothing persists
   until all four fields are valid AT ONCE, so there was no order of typing
   that could ever store a cadence: the four boxes read 5 | 1 | 5 | 0 on
   screen while storage held null and the readout still said "- s/rep".

   THAT IS THE WORST SHAPE A DEFECT CAN TAKE HERE: the screen says it worked.
   So the merge lives in ONE place now, and both the box and the handler call
   it. This app has no CADENCE / TUL_TARGET snapshot holder -- cadenceNow() /
   tulTargetNow() re-read storage live -- so cadRaw / tulRaw call those
   directly rather than a module variable, and that is the only difference
   from the HTML app's copy.

   A BLANK PAUSE BOX MEANS ZERO, not missing: 5/0/5/0 is Baye's floor and "no
   pause" is a real answer. A blank LIFT or LOWER box means there is no
   cadence at all, because a rep with no lifting phase is not a rep. */
const CAD_KEYS = ['pos', 'hold', 'neg', 'turn']
/* "cap" rides the same boxes/buffer/seed machinery as lo and hi. It is the
   ONE key that may legitimately be absent from a stored window, which is why
   tulRaw and tulSeed below guard the stored value with != null -- without
   that, a cap-less window renders the string "undefined" in the third box. */
const TUL_KEYS = ['lo', 'hi', 'cap']
/* What the box for `key` currently SHOWS: the raw text being typed if there
   is any, else the stored figure, else empty. */
function cadRaw(buf, key) {
  if (buf && buf[key] != null) return buf[key]
  const c = cadenceNow()
  return c ? String(c[key]) : ''
}
function tulRaw(buf, key) {
  if (buf && buf[key] != null) return buf[key]
  const t = tulTargetNow()
  return (t && t[key] != null) ? String(t[key]) : ''
}
function cadFromBuf(buf) {
  const out = {}
  CAD_KEYS.forEach(k => {
    const t = String(cadRaw(buf, k)).trim()
    if (t === '') { out[k] = (k === 'hold' || k === 'turn') ? 0 : null; return }
    const n = Number(t)
    out[k] = isFinite(n) ? n : null
  })
  return out
}
function tulFromBuf(buf) {
  const out = {}
  TUL_KEYS.forEach(k => {
    const t = String(tulRaw(buf, k)).trim()
    if (t === '') { out[k] = null; return }
    const n = Number(t)
    out[k] = isFinite(n) ? n : null
  })
  return out
}
/* Seed every untyped box from the stored figure BEFORE that figure is
   cleared, so blanking the LIFT box does not also blank the three numbers
   beside it. Without this, one clear costs the user all four values. */
function cadSeed(buf) {
  const out = { ...buf }
  const c = cadenceNow()
  if (c) CAD_KEYS.forEach(k => { if (out[k] == null) out[k] = String(c[k]) })
  return out
}
function tulSeed(buf) {
  const out = { ...buf }
  const t = tulTargetNow()
  if (t) TUL_KEYS.forEach(k => { if (out[k] == null && t[k] != null) out[k] = String(t[k]) })
  return out
}
/* A MINIMAL ctx FOR tulBarReachable, and deliberately NOT makeReportCtx().
   That one calls getLog() and getGear(), so building it inside the settings
   panel read the WHOLE LOG on every keystroke to answer a question about
   five numbers. These five fields are everything tulBarReachable reads. */
function reachCtx() {
  return {
    progressReps: progTargetRepsNow(),
    progressRepsLower: progRepsLowerNow(),
    tulTargetSec: tulTargetNow(),
    cadence: cadenceNow(),
    groupOf: (id) => exGroup(Number(id))
  }
}
const REP_RANGE = (_ACTIVE_PROFILE && Array.isArray(_ACTIVE_PROFILE.repTarget) && _ACTIVE_PROFILE.repTarget.length === 2) ? _ACTIVE_PROFILE.repTarget : [8, PROG_TARGET_REPS]
const setRepsOf  = (s) => (s && Array.isArray(s.segments)) ? s.segments.reduce((a,g)=>a+(g.reps||0),0) : ((s && s.reps) || 0)
const setBandsOf = (s) => RBTS_REPORTS.setBands(s)
// Does this set name a band ANYWHERE? setBandsOf reads only the WORKING phase,
// which is right for the ATTACH AT picker (one rig per set) but wrong as a
// "has any band" test: a drop set whose first phase is still empty would
// report none. The fold button gates on this.
const setHasAnyBand = (s) => {
  if (!s) return false
  if (Array.isArray(s.segments)) return s.segments.some(g => ((g && g.bands) || []).length > 0)
  return ((s.bands) || []).length > 0
}
// ── Per-side (L/R) logging for unilateral exercises (mirrors fitness_app.html) ──
// side is OPTIONAL and set-level (like rir): absent = bilateral, zero migration.
// Coexists with intensifiers/segments — a drop set on the left leg =
// side:"L" + segments, so partial/drop reps can differ per side naturally.
const setSide  = (s) => (s && (s.side === 'L' || s.side === 'R')) ? s.side : null
const nextSide = (cur) => cur == null ? 'L' : (cur === 'L' ? 'R' : null)
// Partial reps (SPEC_partial_reps.md): optional set-level count of partial-ROM
// reps done after the full reps. Display-only — never counted in progression,
// sseReps, or volume-load.
// Takes a SET or a PHASE. "+3p@3/4" when the range was named.
const partialsSfx = (s) => { const t = RBTS_REPORTS.partialsPhrase(s); return t ? ' ' + t : '' }
/* The time-under-load suffix for a LOGGED set, in HISTORY and in the TODAY
   card's LAST preview. One helper so those sites cannot drift -- the reason
   partialsSfx sits beside it.

   SILENT WHEN NOTHING TIMED THE SET, like BodyweightWidget: every set logged
   before 2026-11-07 has no time, and a "0s" on each of them would be a claim
   rather than a blank. The test is `phases.measured`, not the basis string,
   because an untimed set does NOT come back with basis "none" -- measured
   2026-11-08, it comes back DERIVED with a full `sec`, since the cadence
   standard can price any rep count. A basis test of "not none" would print a
   number for three months of history nobody timed.

   IT PRINTS `measuredSec`, NEVER `sec`. A two-phase set with one phase timed
   at 47s returns sec 113: 47 measured plus 66 assumed. The tilde says a phase
   is missing; it does not license putting the assumed seconds inside the
   figure.

   A HOLD IS REFUSED OUTRIGHT. For ids 71, 72, 166, 181, 182 and 184 the reps
   field IS seconds and renders as "30s", so a second seconds figure beside it
   reads "30s 47s" -- two times for one set, meaning different things. Task 11
   withholds the timer from a hold, so the app itself cannot produce this, but
   a hand-edited or imported entry can, and this is the display that would
   show it. */
function tulSfx(s, exId) {
  if (!s) return ''
  if (RBTS_REPORTS.isTimeBased(exId)) return ''
  const t = RBTS_REPORTS.setTul(s, cadCtx(), exId)
  if (!t.phases.measured) return ''
  let out = ' ' + Math.round(t.measuredSec) + 's'
  if (t.phases.derived || t.phases.unresolved) out += '~'
  if (t.gapsRecorded > 0) out += ' (+' + Math.round(t.gapTotalSec) + 's gap)'
  return out
}
/* The per-rep cadence for a LOGGED set, or "". Measured phases only --
   actualCadence returns null for a derived phase on purpose, because a
   derived time IS reps times the standard, so dividing it by the reps
   returns the standard and would report perfect adherence for a set nobody
   timed.

   ONE PHASE ONLY, AND THAT IS DELIBERATE. `workingSetOf` judges an
   intensifier set on its WORKING PHASE (the first with a full rep), so the cadence reported for the set is
   the cadence of the phase the progression judgment is made on. Do not
   average the phases here: the suffix would then disagree with the READY
   badge rendered beside it. */
function cadSfx(s, exId) {
  if (!s) return ''
  if (RBTS_REPORTS.isTimeBased(exId)) return ''
  const a = RBTS_REPORTS.actualCadence(RBTS_REPORTS.workPhase(s), s, cadCtx(), exId)
  if (a == null) return ''
  const std = secPerRepNow()
  const flag = RBTS_REPORTS.cadenceFlag(a, std)
  return ' ' + (Math.round(a * 10) / 10) + 's/rep' +
    (flag === 'fast' ? ' FAST' : flag === 'slow' ? ' SLOW' : '')
}
// ── Per-side (L/R) seeding ──
// The rule lives in RBTS_REPORTS so both apps share ONE copy and node can test
// it — see rbts_reports.js and test_unilateral_gear.cjs. EX_UNILATERAL is
// structural (always L/R). EX_UNILATERAL_BY_GEAR is three-state: a bar means
// the sides operate as one, handles or dumbbells mean they are independent,
// and with nothing recorded the exercise's own default applies — separate for
// the wrist work, where the band is usually held directly in the hands, and
// together for 48 and 165 (Greg, 2026-09-01). Alternating moves (105, 132) are
// excluded from both — both sides happen inside one set.
/* Seed the program's prescribed set count, not one, and a REAL rir value.
   initSets used to seed exactly ONE set, so the analyzer's 10-sets/week
   landmarks could never be satisfied and UNDER fired forever. rir was left
   null with a placeholder, so progressionState skipped the RIR cap entirely
   and READY was decided purely on rep count. Empty sets are still dropped on
   save (setHasData), so seeding three costs nothing.
   gearItems is OPTIONAL — absent, a gear-conditional exercise seeds bilateral. */
const initSets = (id, n, gearItems, carryBands) =>
  RBTS_REPORTS.seedRows(id, n, gearItems,
    /* rirTargetNow(), not RIR_TARGET -- see the 2026-09-17 comment above. A
       fresh exercise seeded through the stale snapshot would ignore the RIR
       control until the page reloaded. */
    () => ({reps:0, bands:(carryBands || []).slice(), rir:rirTargetNow()}))
/* PARTIALS ALONE ARE A LOGGED SET (Greg, 2026-11-29): no full rep was possible
   but a couple of partials were. Without this a bodyweight or dumbbell set of
   0 full reps was dropped on save. */
const setHasData = (s) => (RBTS_REPORTS.setPartials(s) > 0) ? true : (s && Array.isArray(s.segments))
  ? s.segments.some(g => (g.reps||0) > 0 || (g.bands||[]).length > 0)
  : !!(s && ((s.reps||0) > 0 || (s.bands||[]).length > 0))
/* `d` for the fold, matching rbts_reports.js setTopLoad. `doubled` is a
   per-SET flag and this summed band ids without it, so a DOUBLED set reported
   the singled figure -- 29.6% of Greg's logged sets. The 2026-08-04 fold
   migration introduced it; 2x is the vendor's own doubled convention. */
function setTopLoad(st) {
  const d = (st && st.doubled) ? 2 : 1
  if (RBTS_PHASE1 && RBTS_PHASE1.normalizeSet) {
    return RBTS_REPORTS.loadPhases(st).reduce((m,seg) => {
      const sr = d * (seg.bands||[]).reduce((a,id)=>a+bandResById(id), 0)
      return sr > m ? sr : m
    }, 0)
  }
  return d * setLoad(st)
}
function setVol(st) {
  /* volumeLoad already takes the fold; only the no-phase1 fallback needs it. */
  return (RBTS_PHASE1 && RBTS_PHASE1.volumeLoad)
    ? RBTS_PHASE1.volumeLoad(st, bandResById)
    : ((st && st.doubled) ? 2 : 1) * setLoad(st) * (st.reps||0)
}
// Strip empty sets and persist the canonical Phase-2 shape (matches html saveEntry)
function cleanExercises(ex) {
  const out = {}
  Object.entries(ex || {}).forEach(([id, sets]) => {
    if (!sets.some(setHasData)) return
    out[id] = sets.map(s => {
      const o = { reps: s.reps || 0, bands: (s.bands||[]).slice() }
      if (s.drop) o.drop = true
      if (s.intensifier && s.intensifier !== 'straight') {
        o.intensifier = s.intensifier
        const al = RBTS_REPORTS.alsoOf(s)
        if (al.length) o.also = al
      }
      if (s.rir != null && s.rir !== '') o.rir = s.rir
      if (s.partials) {
        o.partials = s.partials
        if (RBTS_REPORTS.partialRomOf(s)) o.partialRom = s.partialRom
      }
      /* This function REBUILDS each set field by field, so anything not named
         here is silently discarded at save time -- the user sees the value on
         screen and it is gone from the entry. Two were:
           doubled -- the belt fold. A doubled band stamps a multiple of the
                      singled load; dropping the flag saves a doubled set as
                      singled, quietly.
           side    -- L/R. addSet auto-alternates it and progressionState
                      evaluates the two sides independently, so losing it
                      collapsed unilateral work into bilateral on every save.
         fitness_app.html keeps whole set objects (it only filters), which is
         why neither showed up there. */
      if (s.doubled) o.doubled = true
      if (s.side === 'L' || s.side === 'R') o.side = s.side
      /* THE IRON was the third, until 2026-11-29: a dumbbell set was saved
         from TODAY with no weight. */
      if (s.dbLb > 0) { o.dbLb = s.dbLb; if (s.dbCount > 0) o.dbCount = s.dbCount }
      const pIds = RBTS_REPORTS.setPartners(s)
      if (pIds.length) o.partners = pIds
      /* CADENCE AND TIME UNDER LOAD (2026-11-07). Named here for exactly the
         reason the comment above gives: this function rebuilds field by
         field, and the two fields that comment is about were lost that way.
         The two new per-phase timing figures are PHASE-level, so on a
         simple set they ride the set itself. */
      if (typeof s.tulSec === 'number' && isFinite(s.tulSec) && s.tulSec > 0) o.tulSec = s.tulSec
      if (s.cadenceSec) o.cadenceSec = s.cadenceSec
      if (Array.isArray(s.segments) && s.segments.length)
        o.segments = s.segments.map(g => {
          const q = { bands:(g.bands||[]).slice(), reps:g.reps||0, secs:g.secs }
          if (typeof g.tulSec === 'number' && isFinite(g.tulSec) && g.tulSec > 0) q.tulSec = g.tulSec
          if (typeof g.gapSec === 'number' && isFinite(g.gapSec) && g.gapSec > 0) q.gapSec = g.gapSec
          if (g.cadenceSec) q.cadenceSec = g.cadenceSec
          if (g.dbLb > 0) { q.dbLb = g.dbLb; if (g.dbCount > 0) q.dbCount = g.dbCount }
          if (g.partials > 0) {
            q.partials = g.partials
            if (RBTS_REPORTS.partialRomOf(g)) q.partialRom = g.partialRom
          }
          return q
        })
      return o
    })
  })
  return out
}

// ─────────────────────────────────────────────────────────────────────────────
// FIRESTORE LOG HELPERS
// ─────────────────────────────────────────────────────────────────────────────
async function loadLogFromFirestore(uid) {
  const snap = await getDocs(query(collection(db, 'users', uid, 'workouts'), orderBy('date','desc')))
  return snap.docs.map(d => d.data())
}

/* Firestore REJECTS undefined field values outright -- setDoc throws
   "Unsupported field value: undefined (found in field load.9.stretchIn)"
   unless the app is initialised with ignoreUndefinedProperties.

   stampLoad deliberately builds a fixed-shape object and leaves the
   inapplicable keys undefined (`deltaIn` XOR `stretchIn`, plus `doubled` /
   `attachIn` / `belowRated` on non-belt sets), so EVERY entry that logged a
   band carries them. localStorage never noticed -- JSON.stringify drops
   undefined -- so the PWA appeared to save while the cloud write threw and was
   swallowed by the caller's catch. The workout survived on that one device and
   silently never synced.

   Stripping here rather than at the call sites because all three entry writes
   (save, merge-import, sign-in push) funnel through this function, and rather
   than in stampLoad because the undefined keys are correct in-memory: they mean
   "not applicable", and JSON already erases them everywhere else. */
function stripUndefined(v) {
  if (Array.isArray(v)) return v.map(stripUndefined)
  if (v && typeof v === 'object') {
    const out = {}
    Object.keys(v).forEach(k => { if (v[k] !== undefined) out[k] = stripUndefined(v[k]) })
    return out
  }
  return v
}

async function saveEntryToFirestore(uid, entry) {
  const docId = `${entry.date}_${entry.session}`
  await setDoc(doc(db, 'users', uid, 'workouts', docId), stripUndefined(entry))
}

/* A failed cloud write is INVISIBLE: localStorage already holds the entry, the
   UI says SAVED, and the only trace is a bare `console.error('Save failed:')`
   with no indication of WHICH workout or that anything is now single-copy.
   That swallow is the actual reason the undefined-field rejection survived the
   whole life of the load model -- stripUndefined fixes today's shape, but the
   next undefined-valued field would regress exactly as quietly.

   Deliberately NOT a retry, a UI banner or a sync-status indicator (out of
   scope). Just enough for a silent failure to be legible in the console: which
   path, which dates, and that this device is now the only copy. */
function logCloudWriteFailure(where, dates, err) {
  const list = (Array.isArray(dates) ? dates : [dates]).filter(Boolean)
  /* Every OTHER call site's failure leaves the entry saved locally but not
     synced. Fold migration's does not: its localStorage write sits in the
     SAME try, after the cloud write this reports on, so a failure here means
     local was never touched either -- the pre-migration data is still what's
     on disk, and it will retry on the next sign-in. */
  const tail = where === 'fold migration'
    ? 'failed to sync their fold migration: ' + (list.join(', ') || '(date unknown)') +
      '. Local storage was NOT updated either, so this device still holds the pre-migration data and will retry on the next sign-in.'
    : 'saved locally but NOT synced: ' + (list.join(', ') || '(date unknown)') +
      '. This device is now the only copy.'
  console.error(
    '[rbts] CLOUD WRITE FAILED (' + where + ') — ' +
    (list.length ? list.length : 'an unknown number of') +
    ' entr' + (list.length === 1 ? 'y' : 'ies') + ' ' + tail,
    err)
}

// Last-write-wins timestamp (ms) for a log entry. Prefers explicit updatedAt
// (stamped on every save / merge-import / edit), falls back to completedAt,
// else 0 (treated as oldest). Used to reconcile localStorage ↔ Firestore so a
// re-imported or edited correction overwrites a stale cloud copy of the same date.
function entryTs(e) {
  if (!e) return 0
  if (typeof e.updatedAt === 'number') return e.updatedAt
  const c = e.completedAt ? Date.parse(e.completedAt) : NaN
  return Number.isNaN(c) ? 0 : c
}

/* One-time conversion of the pre-2026-08-04 fold encoding. The pure function
   lives in rbts_reports.js so both apps share it; see the HTML app's
   ensureFoldMigration for the two-guard rationale (date cutoff bounds scope,
   flag gives idempotency).

   TWO flags, not one, because the PWA has TWO independent stores. A single
   flat flag let whichever path ran first (typically the signed-out
   localStorage path) mark the migration done, so the Firestore path's own
   call returned immediately without ever touching the cloud copy -- and
   because the migration does not bump updatedAt, the sign-in reconciliation
   never pushed the fix either. The cloud data then stayed on the old
   encoding permanently. `flagKey` is passed in per call site so each store
   tracks its own completion: 'rbts_foldMigration' for the two localStorage
   paths (unchanged, so anyone who already ran the old single-flag version is
   unaffected), 'rbts_foldMigration_cloud_<uid>' for Firestore, keyed by uid
   because two accounts on one device are genuinely different datasets.

   Neither flag is the correctness guarantee -- both are short-circuits. A
   localStorage flag records a fact about a DEVICE, and the reworked picker
   can now enter two REAL copies of one band into a pre-cutoff entry, which a
   second device with its own flag unset would then collapse. The guarantee is
   the per-entry `foldMigrated: true` marker migrateFoldEncoding writes, which
   travels through Firestore and through export/import. `flagKey` may be null,
   which means run REGARDLESS of any flag -- what the import path needs, since
   a flag says nothing about a backup file written weeks ago. */
const FOLD_CUTOFF = '2026-08-04'
function migrateFoldOnce(entries, flagKey) {
  // RBTS_REPORTS is a static import (top of file), so it can never itself be
  // falsy -- but reports.js is a GENERATED copy (python sync_phase_module.py)
  // and a stale one predating Task 1 would lack this method, so that half of
  // the guard stays.
  if (!RBTS_REPORTS.migrateFoldEncoding) return { entries, changedDates: [], touchedDates: [] }
  if (flagKey && localStorage.getItem(flagKey) === FOLD_CUTOFF) {
    return { entries, changedDates: [], touchedDates: [] }
  }
  let res
  try {
    res = RBTS_REPORTS.migrateFoldEncoding(entries, FOLD_CUTOFF)
  } catch (e) {
    // This runs on every load over data that can arrive from a user-imported
    // backup JSON -- a throw here must never be able to break the log load.
    // Leave the flag unset so the next load retries, and hand back the
    // entries untouched.
    console.error('[fold migration] threw, will retry next load:', e)
    return { entries, changedDates: [], touchedDates: [] }
  }
  if (res.changed.length || res.skipped.length) {
    console.log(`[fold migration] collapsed ${res.changed.length} set(s), skipped ${res.skipped.length}`)
    res.skipped.forEach(s =>
      console.log(`  SKIPPED ${s.date} ex${s.exId} set${s.set} [${s.shapes}]: ${s.reason}`))
  }
  // touchedDates is the SUPERSET: it includes entries that gained only the
  // marker. Persist by that, not by changedDates -- a marker computed and not
  // written protects nothing. On Greg's log this grows the Firestore write
  // from ~10 entries to ~32, which is the intended cost.
  const dates = [...new Set(res.changed.map(c => c.date))]
  const tDates = [...new Set(res.touched.map(c => c.date))]
  return { entries: res.log, changedDates: dates, touchedDates: tDates }
}

/* Write the whole log, read it back, byte-compare. Mirrors the HTML app's
   saveLog. Ordinarily the PWA's bare setItem is tolerable -- a normal save is
   rewritten next session -- but the migration write is the largest the app
   ever performs and is paired with a RUN-ONCE flag, so a store that truncates
   rather than throwing would set the flag over a corrupt log and the next
   JSON.parse would fall into `catch { setLog([]) }`. Signed in that recovers
   from the cloud; signed out it does not. */
function writeLogVerified(entries) {
  let json
  try { json = JSON.stringify(entries) } catch { return false }
  try {
    localStorage.setItem('rbts_log', json)
    return localStorage.getItem('rbts_log') === json
  } catch { return false }
}

/* ONE resolution of "what is my log right now", shared by the clash DIALOG and
   the merge that APPLIES its answer. They resolved it differently for exactly
   one commit and it cost a Critical: the dialog fell back to React state, the
   merge read an absent `rbts_log` as `[]`. On a freshly signed-in device --
   where React state is full and the key does not exist, which is the ordinary
   state, see logRef -- KEEP MINE therefore computed EVERY incoming entry as
   "fresh" and pushed the file's version of every clashing session to Firestore,
   destroying the user's own copy in the cloud and in localStorage.

   An absent key is NOT an empty log. `fallback` is the caller's live in-memory
   copy; only a stored ARRAY outranks it. */
function logBase(fallback) {
  try {
    const ls = JSON.parse(localStorage.getItem('rbts_log') || 'null')
    if (Array.isArray(ls)) return ls
  } catch { /* unparseable: the in-memory copy is the better answer */ }
  return Array.isArray(fallback) ? fallback : []
}

// ─────────────────────────────────────────────────────────────────────────────
// FIRESTORE GEAR + MY-BANDS HELPERS
//   gear  → users/{uid}/gear/{itemId}   (one doc per equipment item)
//   bands → users/{uid}/meta/myBands    ({ ids: [...] })
// ─────────────────────────────────────────────────────────────────────────────
async function loadGearFromFirestore(uid) {
  const snap = await getDocs(collection(db, 'users', uid, 'gear'))
  return snap.docs.map(d => d.data())
}
async function saveGearItemToFirestore(uid, item) {
  await setDoc(doc(db, 'users', uid, 'gear', item.id), item)
}
async function deleteGearItemFromFirestore(uid, id) {
  await deleteDoc(doc(db, 'users', uid, 'gear', id))
}
async function loadMyBandsFromFirestore(uid) {
  const d = await getDoc(doc(db, 'users', uid, 'meta', 'myBands'))
  return d.exists() ? (d.data().ids || []) : null
}
async function saveMyBandsToFirestore(uid, ids) {
  await setDoc(doc(db, 'users', uid, 'meta', 'myBands'), { ids })
}
async function loadSettingsFromFirestore(uid) {
  const d = await getDoc(doc(db, 'users', uid, 'meta', 'settings'))
  return d.exists() ? d.data() : null
}
async function saveSettingsToFirestore(uid, settings) {
  await setDoc(doc(db, 'users', uid, 'meta', 'settings'), settings)
}
async function loadCustomExFromFirestore(uid) {
  const d = await getDoc(doc(db, 'users', uid, 'meta', 'customExercises'))
  return d.exists() ? d.data() : null   // { list:[...], updatedAt }
}
async function saveCustomExToFirestore(uid, payload) {
  await setDoc(doc(db, 'users', uid, 'meta', 'customExercises'), payload)
}
/* Custom programs. NOT last-write-wins like the three keys around it -- union
   by id with tombstones, because a whole-document rule silently deletes a
   program authored on the other device between syncs. reconcileCustomPrograms
   in metaReconcile.js owns and documents that policy. */
async function loadCustomProgramsFromFirestore(uid) {
  const d = await getDoc(doc(db, 'users', uid, 'meta', 'customPrograms'))
  return d.exists() ? d.data() : null   // { data:{list,tombstones}, updatedAt }
}
async function saveCustomProgramsToFirestore(uid, payload) {
  await setDoc(doc(db, 'users', uid, 'meta', 'customPrograms'), payload)
}

/* Band calibration and the training profile were localStorage-only, so a
   measurement typed on the iPad never reached the iPhone. Same
   users/{uid}/meta/{name} pattern as settings and customExercises above.

   The stored payload is WRAPPED as { data, updatedAt }: neither rbts_bandGeom
   (a bare {bandId: {...}} map) nor a profile carries a timestamp of its own.
   unwrapMeta (metaReconcile.js) treats a document with no `updatedAt` --
   including one written before this wrapper existed -- as updatedAt 0, the
   oldest possible value, so a legacy document can never look newer than a
   freshly-stamped one and discard real measurements on first sync. The
   reconcile decision itself (reconcileMeta) lives in metaReconcile.js so it
   can be unit-tested directly; this file only wires it to Firestore reads
   and localStorage writes. */
async function saveBandGeomToFirestore(uid, payload) {
  await setDoc(doc(db, 'users', uid, 'meta', 'bandGeom'), payload)
}
async function loadBandGeomFromFirestore(uid) {
  const d = await getDoc(doc(db, 'users', uid, 'meta', 'bandGeom'))
  return d.exists() ? d.data() : null
}
async function saveProfileToFirestore(uid, payload) {
  await setDoc(doc(db, 'users', uid, 'meta', 'profile'), payload)
}
async function loadProfileFromFirestore(uid) {
  const d = await getDoc(doc(db, 'users', uid, 'meta', 'profile'))
  return d.exists() ? d.data() : null
}

// ── Local (signed-out) gear + my-bands storage ──
// Phase 1 (multi-user): gear no longer auto-seeds from GEAR. New and signed-out
// users start EMPTY so nobody inherits Greg's personal inventory. Greg's own gear
// lives in his Firestore account (loaded on sign-in) and in already-saved
// localStorage on his existing devices. flattenGearSeed/GEAR are kept for a future
// optional "load starter equipment" prompt.
const GEAR_KEY = 'rbts_gear'
function flattenGearSeed(seed) {
  const out = []; let n = 0; const t = Date.now()
  seed.forEach(g => (g.items || []).forEach(it => {
    out.push({ id:`g${t}_${n++}`, brand:g.brand, name:it.name, qty:it.qty || 1,
      status:(it.status === 'preorder' ? 'inbound' : (it.status || 'owned')), note:it.note || '',
      type: inferGearType(it.name) })
  }))
  return out
}
// Backfill `type` on gear saved before the field existed (applies to both
// Firestore docs and localStorage), and retag belts stuck on "other" from
// before the belt type existed. Recomputed on every load — persisted lazily
// whenever an item is next edited in the GEAR tab.
function withGearTypes(items) {
  return (items || []).map(it => {
    if (!it.type) return { ...it, type: inferGearType(it.name) }
    if (it.type === 'other' && /belt/i.test(it.name || '')) return { ...it, type: 'belt' }
    return it
  })
}
function getLocalGear() {
  try { const raw = localStorage.getItem(GEAR_KEY); if (raw) return JSON.parse(raw) } catch { /* storage is best effort */ }
  return []   // no stored gear yet → start empty (do NOT seed Greg's GEAR_SEED)
}
function saveLocalGear(items) { try { localStorage.setItem(GEAR_KEY, JSON.stringify(items)) } catch { /* storage is best effort */ } }
function getLocalMyBands() { try { return JSON.parse(localStorage.getItem('rbts_myBands') || '[]') } catch { return [] } }
function saveLocalMyBands(ids) { try { localStorage.setItem('rbts_myBands', JSON.stringify(ids)) } catch { /* storage is best effort */ } }

/* Band geometry (rest length + Tension Master readings) and bodyweight.
   Kept in their own keys rather than inside BANDS, which is the synced source
   of truth for four files. Mirrors fitness_app.html.

   Both rbts_bandGeom and rbts_profiles are now ALSO synced to Firestore
   (Task 6) so a measurement or profile change follows the account across
   devices, same as gear/settings/customExercises. Each carries its own
   *UpdatedAt key, stamped on every local write, because unlike a workout log
   entry neither payload has a natural timestamp field of its own — see
   metaReconcile.js for how a document with no timestamp (a legacy write, or
   one from before this feature) is treated as the oldest possible value. */
const BAND_GEOM_KEY    = 'rbts_bandGeom'
const BAND_GEOM_TS_KEY = 'rbts_bandGeomUpdatedAt'
const PROFILES_TS_KEY  = 'rbts_profilesUpdatedAt'
/* WHOSE local copy this is. Finding 11: signing in as a second Google account
   left the first person's calibration in place, stamped and non-empty, so it
   beat their empty cloud and was pushed into their account. Recording the owner
   fixes that WITHOUT clearing on sign-out, which would discard your own work
   every time you signed out on your own device. */
const BAND_GEOM_UID_KEY = 'rbts_bandGeomUid'
const PROFILES_UID_KEY  = 'rbts_profilesUid'
/* One-step undo for a discarding adopt (finding 6) and for a cleared foreign
   copy (finding 11). The rbts_log_prev pattern. There is deliberately no
   RESTORE button: the key makes the data recoverable, recovering it is manual.
   Same scope call already on record for the PWA's missing log undo. */
const BAND_GEOM_PREV_KEY = 'rbts_bandGeom_prev'
const PROFILES_PREV_KEY  = 'rbts_profiles_prev'

function localBandGeomUid() { try { return localStorage.getItem(BAND_GEOM_UID_KEY) || '' } catch { return '' } }
function localProfilesUid() { try { return localStorage.getItem(PROFILES_UID_KEY) || '' } catch { return '' } }
/* Best effort by design: losing the backup must never abort the sync it is
   guarding. A storage failure here is logged and the adopt proceeds. */
function keepPrev(key, data) {
  try { localStorage.setItem(key, JSON.stringify(data)) }
  catch (e) { console.error('Could not keep a previous copy for ' + key + ':', e) }
}
const CUSTOM_PROG_TS_KEY = 'rbts_customProgramsUpdatedAt'
function localCustomProgramsUpdatedAt() {
  try { return Number(localStorage.getItem(CUSTOM_PROG_TS_KEY) || 0) } catch { return 0 }
}
function stampCustomPrograms(ts) {
  try { localStorage.setItem(CUSTOM_PROG_TS_KEY, String(ts)) } catch { /* storage is best effort */ }
}
/* Local edit -> stamp -> push, BEST EFFORT. Offline, the localStorage write
   and the stamp have already happened by the time this runs, and the push is
   retried by the sign-in reconcile. A failed push must never block the UI or
   lose the local edit. */
async function pushCustomPrograms(uid) {
  const ts = Date.now()
  stampCustomPrograms(ts)
  if (!uid) return
  try {
    await saveCustomProgramsToFirestore(uid, {
      data: { list: getCustomPrograms(), tombstones: getCustomProgramTombstones() },
      updatedAt: ts,
    })
  } catch (e) { console.error('Custom program push failed:', e) }
}
/* Profiles travel in the backup file too — see the export builder. Read fresh
   rather than cached: a profile imported mid-session must be exportable. */
function getLocalProfiles() {
  try { const a = JSON.parse(localStorage.getItem('rbts_profiles') || '[]'); return Array.isArray(a) ? a : [] }
  catch { return [] }
}
function localProfilesUpdatedAt() { try { return Number(localStorage.getItem(PROFILES_TS_KEY) || 0) } catch { return 0 } }
// Write the profile list locally (stamping updatedAt) and, when signed in,
// push it to Firestore. localStorage is written first and always succeeds or
// fails independently of the (best-effort) cloud push — mirrors
// saveLocalBandGeom below and persistSettings above.
function saveLocalProfiles(list, uid) {
  try { localStorage.setItem('rbts_profiles', JSON.stringify(list)) } catch { return false }
  const ts = Date.now()
  try { localStorage.setItem(PROFILES_TS_KEY, String(ts)) } catch { /* storage is best effort */ }
  /* Only when signed in. An offline edit leaves the uid as it was, which is
     correct: an unowned copy still pushes on first sign-in. */
  if (uid) { try { localStorage.setItem(PROFILES_UID_KEY, uid) } catch { /* storage is best effort */ } }
  if (uid) saveProfileToFirestore(uid, { data: list, updatedAt: ts }).catch(e => console.error('Save profile failed:', e))
  return true
}
/* Persist a TRAINING STYLE or BODY MEASURE change onto the ACTIVE profile.
   Added 2026-08-27 with the panel; fitness_app.html has had one for a month.

   TWO THINGS HERE ARE LOAD-BEARING AND NEITHER IS VISIBLE IF IT IS MISSING.

   1. It writes through saveLocalProfiles, NOT localStorage.setItem. That is
      what stamps rbts_profilesUpdatedAt. reconcileProfiles treats an UNSTAMPED
      local profile as migrateToProfiles' machine-generated seed and lets the
      cloud win -- so writing directly would mean the user's deliberate choice
      is silently discarded at their next sign-in, with nothing on screen. The
      rule's own justification used to read "the PWA has no profile editor";
      that is no longer true, and it survives only because this path stamps.
   2. It calls refreshProfileHolders, because TRAINING_STYLE and BODY_MEASURE
      are read once at module load. Without it the panel writes the right value
      and goes on showing the old one until a reload.

   The patch/explicitKeys decision itself is RBTS_PHASE1.applyProfilePatch --
   shared with fitness_app.html, so the two cannot drift. */
function saveTrainingStyle(patch, uid) {
  try {
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
    const ps = getLocalProfiles()
    const next = RBTS_PHASE1.applyProfilePatch(ps, ap, patch)
    saveLocalProfiles(next, uid)
    /* cadenceSec / tulTargetSec / progressRepsLower need no refresh here --
       cadenceNow / tulTargetNow / progRepsLowerNow re-read storage live. See
       the comment beside refreshProfileHolders in data.js. */
    refreshProfileHolders()
    return true
  } catch (e) { console.error('Could not save the training style:', e); return false }
}

function getLocalBandGeom() { try { return JSON.parse(localStorage.getItem(BAND_GEOM_KEY) || '{}') || {} } catch { return {} } }
function localBandGeomUpdatedAt() { try { return Number(localStorage.getItem(BAND_GEOM_TS_KEY) || 0) } catch { return 0 } }
// Write band calibration locally (stamping updatedAt) and, when signed in,
// push it to Firestore. localStorage is written first and always succeeds or
// fails independently of the (best-effort) cloud push.
function saveLocalBandGeom(g, uid) {
  try { localStorage.setItem(BAND_GEOM_KEY, JSON.stringify(g)) } catch { return false }
  const ts = Date.now()
  try { localStorage.setItem(BAND_GEOM_TS_KEY, String(ts)) } catch { /* storage is best effort */ }
  /* Only when signed in -- see saveLocalProfiles. */
  if (uid) { try { localStorage.setItem(BAND_GEOM_UID_KEY, uid) } catch { /* storage is best effort */ } }
  if (uid) saveBandGeomToFirestore(uid, { data: g, updatedAt: ts }).catch(e => console.error('Save band calibration failed:', e))
  return true
}
const BW_KEY = 'rbts_bodyweight'
function getLocalBodyweight() {
  try {
    const a = JSON.parse(localStorage.getItem(BW_KEY) || '[]')
    return Array.isArray(a)
      ? a.filter(e => e && e.date && isFinite(e.lb))
         .sort((x, y) => String(x.date).localeCompare(String(y.date)))
      : []
  } catch { return [] }
}
function saveLocalBodyweight(a) { try { localStorage.setItem(BW_KEY, JSON.stringify(a)); return true } catch { return false } }

// ── Custom exercises (GLOBAL key — shared across profiles, mirrors the HTML
// app's rbts_customExercises). Each item: {id(≥1000), name, group, cls, url?,
// start?, end?, custom:true}. Registered into the live catalog at load and
// whenever the list changes; synced to users/{uid}/meta/customExercises with
// doc-level last-write-wins (same pattern as settings).
const CUSTOM_EX_KEY    = 'rbts_customExercises'
const CUSTOM_EX_TS_KEY = 'rbts_customExercisesUpdatedAt'
function getLocalCustomEx() { try { return JSON.parse(localStorage.getItem(CUSTOM_EX_KEY) || '[]') } catch { return [] } }
function saveLocalCustomEx(list) { try { localStorage.setItem(CUSTOM_EX_KEY, JSON.stringify(list)) } catch { /* storage is best effort */ } }
function getLocalCustomExTs() { try { return JSON.parse(localStorage.getItem(CUSTOM_EX_TS_KEY) || '0') } catch { return 0 } }
function saveLocalCustomExTs(ts) { try { localStorage.setItem(CUSTOM_EX_TS_KEY, JSON.stringify(ts)) } catch { /* storage is best effort */ } }
function nextCustomExId(list) { let max = 999; list.forEach(e => { if (e.id > max) max = e.id }); return max + 1 }
// Swap the registered set from `prev` to `next`: unregister removed ids, then
// (re)register everything in next.
function applyCustomExList(prev, next) {
  const keep = new Set(next.map(e => Number(e.id)))
  ;(prev || []).forEach(e => { if (!keep.has(Number(e.id))) unregisterCustomEx(e.id) })
  next.forEach(registerCustomEx)
}
// Register persisted customs immediately so every consumer (Today, History,
// Library, program builder, CSV export) resolves them from the first render.
getLocalCustomEx().forEach(registerCustomEx)

// ─────────────────────────────────────────────────────────────────────────────
// VIDEO HELPERS
// ─────────────────────────────────────────────────────────────────────────────
function resolveVideo(id) {
  const raw = VIDEOS[id]
  if (!raw) return null
  /* THE BARE-STRING FORM IS NOT THE OBJECT FORM WITH DEFAULTS. A string has
     always returned embedUrl null -- so a bare-string YouTube link opens in a
     tab rather than embedding, and most of the catalog is bare strings. That
     is long-standing behaviour and NOT swept up here: `bare` carries the
     distinction past the direct-file check below so it can be honoured
     unchanged. A custom exercise with no clip window is stored as a bare
     string, which is why the check has to see both forms. */
  const bare = typeof raw === 'string'
  const v = bare ? { url:raw } : raw
  /* A DIRECT video file is not an embeddable player URL, and the YouTube
     matcher below returns null for one -- which is why nine athleanx .mp4
     clips offered a plain link instead of playing. The modal plays them
     itself now. mediaUrl and embedUrl are mutually exclusive: one names an
     <iframe> source, the other a <video> source. A clip window becomes a
     media fragment, which is how a direct file expresses start/end. */
  if (/\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i.test(v.url)) {
    const frag = v.start != null
      ? '#t=' + v.start + (v.end != null ? ',' + v.end : '')
      : ''
    return { url:v.url, embedUrl:null, mediaUrl:v.url + frag, label:v.label ?? null }
  }
  if (bare) return { url:v.url, embedUrl:null }
  // Extract the YouTube video id from any common URL shape: watch?v=, /shorts/,
  // youtu.be/, or /embed/. Shorts embed fine via the /embed/ID player.
  const m = v.url.match(/[?&]v=([^&]+)/) || v.url.match(/\/shorts\/([^?&/]+)/)
        || v.url.match(/youtu\.be\/([^?&/]+)/) || v.url.match(/\/embed\/([^?&/]+)/)
  if (!m) return { url:v.url, embedUrl:null }
  const vid = m[1]
  let p = 'autoplay=1&rel=0'
  if (v.start != null) p += '&start=' + v.start
  if (v.end   != null) p += '&end='   + v.end
  return {
    url:      v.start != null ? v.url + '&t=' + v.start + 's' : v.url,
    embedUrl: 'https://www.youtube.com/embed/' + vid + '?' + p,
    label:    v.label ?? null,
  }
}

function VideoModal({ embedUrl, mediaUrl, url, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div onClick={onClose} style={{
      position:'fixed',inset:0,background:'rgba(0,0,0,0.88)',
      display:'flex',alignItems:'center',justifyContent:'center',zIndex:9999,
    }}>
      <div onClick={e=>e.stopPropagation()} style={{position:'relative',width:'min(600px,92vw)'}}>
        <button onClick={onClose} style={{
          position:'absolute',top:-30,right:0,background:'none',border:'none',
          color:'#fff',fontSize:13,cursor:'pointer',fontFamily:'monospace',
          letterSpacing:'0.1em',opacity:0.8,
        }}>✕ CLOSE</button>
        <div style={{position:'relative',paddingBottom:'56.25%',height:0}}>
          {mediaUrl
            ? <video src={mediaUrl} controls autoPlay playsInline
                style={{position:'absolute',top:0,left:0,width:'100%',height:'100%',
                  border:'none',borderRadius:6,background:'#000'}}/>
            : <iframe src={embedUrl}
                style={{position:'absolute',top:0,left:0,width:'100%',height:'100%',
                  border:'none',borderRadius:6}}
                allow="autoplay; encrypted-media"
                allowFullScreen/>}
        </div>
        {/* An ESCAPE HATCH, and only for the direct-file branch. A third-party
            .mp4 can refuse to play in-page where opening it in a tab still
            works -- hotlink protection keys on the Referer, not on the file --
            and a silent black box with no way out would be worse than the
            plain link this replaced. The iframe branch needs no such hatch:
            YouTube either embeds or was never matched in the first place. */}
        {mediaUrl &&
          <a href={url} target="_blank" rel="noreferrer"
            style={{display:'block',marginTop:8,color:C.dimGray,fontSize:10,
              fontFamily:'monospace',letterSpacing:'0.08em',
              textDecoration:'none',textAlign:'right'}}>
            WON'T PLAY? OPEN IN NEW TAB ↗
          </a>}
      </div>
    </div>
  )
}

function WatchDemoButton({ id }) {
  const video = resolveVideo(id)
  const [open, setOpen] = useState(false)
  const base = {fontSize:10,fontFamily:'monospace',letterSpacing:'0.08em'}
  if (!video)
    return <span style={{...base,color:C.dimGray}}>— VIDEO PENDING —</span>
  if (!video.embedUrl && !video.mediaUrl)
    return <a href={video.url} target="_blank" rel="noreferrer"
             style={{...base,color:C.green,textDecoration:'none'}}>▶ WATCH DEMO</a>
  return (
    <>
      <button onClick={()=>setOpen(true)}
        style={{...base,color:C.green,background:'none',border:'none',
          cursor:'pointer',padding:0,textAlign:'left'}}>▶ WATCH DEMO</button>
      {open && <VideoModal embedUrl={video.embedUrl} mediaUrl={video.mediaUrl}
                 url={video.url} onClose={()=>setOpen(false)}/>}
    </>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// EXERCISE CARD (read-only, for Programs/Library tabs)
// ─────────────────────────────────────────────────────────────────────────────
function ExCard({ id, role, techKey }) {
  const name  = EXERCISE_NAMES[id] ?? `Exercise #${id}`
  const group = exGroup(id)
  const tech  = techKey ? TECHNIQUES[techKey]?.split(' — ')[0] : null
  return (
    <div style={{
      background:C.bgInput, borderRadius:6, padding:'10px 12px',
      border:`1px solid ${techKey ? C.amber+'55' : 'rgba(255,255,255,0.06)'}`,
      boxShadow: techKey ? `0 0 8px ${C.amber}22` : 'none',
      display:'flex', flexDirection:'column', gap:5,
    }}>
      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
        <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>#{id}</span>
        <span style={pill(group.color)}>{group.label}</span>
        {role && <span style={pill(C.readout)}>{role}</span>}
      </div>
      <div style={{fontFamily:'monospace',fontSize:12,color:C.text,lineHeight:1.4}}>
        {name}<DumbbellTag id={id}/>
      </div>
      {tech && (
        <div style={{fontSize:10,fontFamily:'monospace',color:C.amber,
          background:`${C.amber}18`,border:`1px solid ${C.amber}44`,
          borderRadius:4,padding:'2px 6px',letterSpacing:'0.06em'}}>
          ⚡ {tech}
        </div>
      )}
      <WatchDemoButton id={id}/>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// SESSION VIEW (read-only, for Programs tab)
// ─────────────────────────────────────────────────────────────────────────────
function SessionView({ prog, sKey, week }) {
  const session  = getSessionEx(prog, sKey)   // P3: native or derived
  const focus    = getSessionFocus(prog, sKey)
  const isDeload = isDeloadSession(prog, week, sKey)
  const techMap  = getTechMap(prog, week, sKey)
  const focusLabel = focusForWeekSession(prog, week, sKey)   // P5 (null for legacy)
  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <span style={{fontFamily:'monospace',fontSize:22,fontWeight:700,
          color:focus.color,textShadow:`0 0 12px ${focus.color}66`}}>{sKey}</span>
        <span style={{fontFamily:'monospace',fontSize:13,color:focus.color,
          letterSpacing:'0.12em'}}>{focus.label}</span>
        {focusLabel && <span style={pill(C.readout)}>FOCUS: {String(focusLabel).toUpperCase()}</span>}
        {isDeload && <span style={pill(C.deload)}>DELOAD ≤50%</span>}
        {!isDeload && Object.keys(techMap).length > 0 &&
          <span style={pill(C.amber)}>{Object.keys(techMap).length} TECHNIQUE{Object.keys(techMap).length>1?'S':''}</span>}
      </div>
      <div>
        <span style={lbl}>PRIMARY — COMPOUND + ISOLATION</span>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          {Object.entries(session.primary).map(([slot,id]) => (
            <ExCard key={slot} id={id} role={SLOT_LABELS[slot]} techKey={techMap[slot]??null}/>
          ))}
        </div>
      </div>
      <div>
        <span style={lbl}>ACCESSORIES</span>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(170px,1fr))',gap:8}}>
          {orderSlotsByFocus(session.accessories, focusMuscleOf(focusLabel)).map(([slot,id]) => (
            <ExCard key={slot} id={id} techKey={techMap[slot]??null}/>
          ))}
        </div>
      </div>
      {isDeload && (
        <div style={{...widget,border:'1px solid rgba(168,85,247,0.3)',boxShadow:'0 0 12px rgba(168,85,247,0.15)'}}>
          <span style={lbl}>DELOAD PROTOCOL</span>
          <p style={{fontFamily:'monospace',fontSize:12,color:C.textSec,margin:0,lineHeight:1.7}}>
            {deloadProtocolText(prog)}
          </p>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// BAND PICKER
// ─────────────────────────────────────────────────────────────────────────────
/* ── THE DUMBBELLS THE USER OWNS ───────────────────────────────────────
   [{lb, qty}], sorted ascending on read. DEFAULTS TO EMPTY AND IS NEVER
   SEEDED: a fresh install must be NEUTRAL, because this app goes to
   Daniel, Jaclyn and Mike, and seeding Greg's rack onto their devices
   would make their readouts quietly describe his gear.

   FILTERED ON READ RATHER THAN TRUSTED. An imported "40" is a string and a
   rack that trusts it would sort it between 4 and 5. The engine's
   dumbbellNextStep guards the same way -- two guards, because each is
   reached by a path the other does not cover. */
const MYDB_KEY = 'rbts_myDumbbells'
function getLocalMyDumbbells() {
  try {
    const raw = JSON.parse(localStorage.getItem(MYDB_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter(e => e && typeof e.lb === 'number' && isFinite(e.lb) && e.lb > 0 &&
                            typeof e.qty === 'number' && isFinite(e.qty) && e.qty > 0)
              .sort((a, b) => a.lb - b.lb)
  } catch { return [] }
}
let _myDumbbells = getLocalMyDumbbells()
function myDumbbellsNow() { return _myDumbbells }
function saveLocalMyDumbbells(list) {
  try { localStorage.setItem(MYDB_KEY, JSON.stringify(list || [])) } catch { /* storage is best effort */ }
  _myDumbbells = getLocalMyDumbbells()
}

/* ── THE DUMBBELL ROW ──────────────────────────────────────────────────
   TWO AXES, ONE CONTROL EACH -- `lb each` is the magnitude, COUNT is how
   many are in your hands. The TOTAL IS SHOWN, NEVER TYPED, so a count of 2
   cannot hide inside a weight figure. Mirrors fitness_app.html's
   DumbbellRow; the two are kept in step by hand, like BandPicker. */
function DumbbellRow({ each, count, owned, onChange }) {
  const n = (count === 1 || count === 2) ? count : 1
  const list = owned || myDumbbellsNow()
  const total = (typeof each === 'number' && isFinite(each) && each > 0)
    ? Math.round(each * n * 10) / 10 : null
  const picks = list.filter(e => (e.qty || 0) >= n)
  /* THE BOX IS type="text" WITH A RAW-TEXT BUFFER, and BOTH halves are
     load-bearing. This is the v3 shape of the 2026-10-31 bench-run fix,
     reached there only after two wrong ones, and this row shipped on
     2026-11-17 in the v2 shape -- three weeks after that lesson was written
     down. MEASURED on the served origin, 2026-11-19:

       typed `5`    -> .value `5`    -> row `= 5 lb`
       typed `52`   -> .value `52`   -> row `= 52 lb`
       typed `52.`  -> .value `""`   -> row `no weight recorded`   <-- the 52 is GONE
       typed `52.5` -> .value `52.5` -> row `= 52.5 lb`

     A `type="number"` input reports `.value === ''` for a half-typed `52.`,
     so a parse-and-store box reads it as CLEARED. Someone who STOPS at `52.`
     sees `52.` in the box with nothing stored, which is the silent wrong load
     this project refuses. And rebuilding the displayed value from the PARSED
     number is the OTHER wrong shape: React writes `52` over the DOM's `52.`
     on the keystroke that typed the point, so `52.5` stores 525.

     So: TEXT, so `.value` is exactly what was typed; a BUFFER, so what is
     DISPLAYED while typing is the raw string rather than a re-parse.
     `.trim()` on the blank test is load-bearing once the field is text: the
     guard above lets surrounding SPACE through so a pasted ` 52.5 ` is not
     silently refused, and a field of nothing but spaces must then read as
     CLEARED rather than as `Number('  ') === 0`, which is 0.

     THE +/- BUTTONS REPLACE THE NATIVE SPINNER, which a text input does not
     have. Greg named those arrows in his 2026-11-19 report, so the
     affordance stays; 2.5 lb is the smallest real dumbbell increment and
     reaches every multiple of 5 in two taps.

     THE BUFFER IS DROPPED whenever this row moves the weight by any route
     other than typing -- a chip tap, a +/- tap -- because a stale buffer
     would keep showing the last thing typed over a weight that has since
     changed underneath it. */
  const [buf, setBuf] = useState(null)
  const shown = (buf !== null) ? buf : (typeof each === 'number') ? String(each) : ''
  const typed = (raw) => {
    /* A letter never reaches the box at all, rather than being parsed away. */
    if (!/^\s*\d*\.?\d*\s*$/.test(raw)) return
    setBuf(raw)
    if (raw.trim() === '') { onChange({ each: undefined, count: n }); return }
    const num = parseFloat(raw)
    /* A bare "." is MID-TYPING: keep whatever is stored and show the dot. */
    if (!isFinite(num)) return
    onChange({ each: Math.min(999, Math.max(0, num)), count: n })
  }
  const bump = (d) => {
    const base = (typeof each === 'number' && isFinite(each)) ? each : 0
    setBuf(null)
    onChange({ each: Math.round(Math.min(999, Math.max(0, base + d)) * 10) / 10, count: n })
  }
  const pick = (lb) => { setBuf(null); onChange({ each: lb, count: n }) }
  return (
    <div style={{display:'flex',alignItems:'center',gap:5,flexWrap:'wrap',margin:'3px 0'}}>
      <span style={{fontFamily:'monospace',fontSize:9,letterSpacing:0.5,
        color:C.amber,minWidth:58,flexShrink:0}}>DUMBBELL</span>
      <button title="2.5 lb lighter"
        style={{...btn(false),padding:'6px 9px',fontSize:13,flexShrink:0}}
        onClick={()=>bump(-2.5)}>−</button>
      <input type="text" inputMode="decimal"
        value={shown} placeholder="lb"
        title="The weight of ONE dumbbell"
        onChange={e => typed(e.target.value)}
        style={{...inputStyle,width:52,textAlign:'right',padding:'6px 4px',fontSize:12}}/>
      <button title="2.5 lb heavier"
        style={{...btn(false),padding:'6px 9px',fontSize:13,flexShrink:0}}
        onClick={()=>bump(2.5)}>+</button>
      <span style={{fontSize:9,color:C.dimGray}}>lb each</span>
      {[1,2].map(k => (
        <span key={k} onClick={() => onChange({ each, count: k })}
          title={k === 1 ? 'one dumbbell' : 'one in each hand'}
          style={{fontFamily:'monospace',fontSize:10,fontWeight:700,cursor:'pointer',
            userSelect:'none',padding:'5px 7px',borderRadius:4,flexShrink:0,
            color: n === k ? C.readout : C.dimGray,
            border:'1px solid '+(n === k ? C.readout+'66' : 'rgba(255,255,255,0.12)')}}>
          x{k}
        </span>
      ))}
      {total !== null
        ? <span style={{fontFamily:'monospace',fontSize:11,color:C.readout}}>= {total} lb</span>
        : <span style={{fontSize:9,color:C.amber}}>no weight recorded</span>}
      {picks.length
        ? <span style={{display:'flex',gap:3,flexWrap:'wrap'}}>
            {/* THE PICKED CHIP LOOKS PICKED, and it does NOT take the
                browser's text selection. Greg, 2026-11-19: "I can double
                click on the numbered boxes ... and they will highlight but
                they do not stay selected." The highlight he saw was the
                browser selecting the digits -- these chips had no
                `userSelect:'none'` where their x1/x2 neighbours did, and no
                picked state at all. Both borrowed from those neighbours. */}
            {picks.map(e => (
              <span key={e.lb} onClick={() => pick(e.lb)}
                title={'you own ' + e.qty + ' x ' + e.lb + ' lb'}
                style={{fontFamily:'monospace',fontSize:9,cursor:'pointer',
                  userSelect:'none',fontWeight:(e.lb === each)?700:400,
                  padding:'3px 5px',borderRadius:3,
                  color:(e.lb === each) ? C.readout : C.dimGray,
                  border:'1px solid '+((e.lb === each) ? C.readout+'66' : 'rgba(255,255,255,0.10)')}}>
                {e.lb}
              </span>
            ))}
          </span>
        : null}
    </div>
  )
}

/* ── THE DUMBBELL TAG ──────────────────────────────────────────────────
   Rendered wherever an exercise is NAMED, and ALWAYS, whatever the
   inventory holds. Greg's ruling, 2026-11-17: hiding dumbbell lifts on an
   empty inventory would hide the feature from its owner the day before he
   fills the rack in. */
function DumbbellTag({ id }) {
  if (!RBTS_REPORTS.isDumbbellLift(id)) return null
  return (
    <span title="Performed with dumbbells"
      style={{fontFamily:'monospace',fontSize:8,fontWeight:700,letterSpacing:0.5,
        padding:'2px 4px',borderRadius:3,marginLeft:5,whiteSpace:'nowrap',
        color:C.amber,border:'1px solid '+C.amber+'55'}}>
      DUMBBELL
    </span>
  )
}

/* ── WHAT LOADED THIS PHASE: bands, iron, or both ──────────────────────
   ONE component for all FOUR editor sites, mirroring the HTML app's
   SetLoadInputs. A dumbbell lift leads with the iron and offers + BAND
   (Greg's rig: a band under the foot, over the handle); every other lift
   leads with the bands and offers + DUMBBELL.

   A CONTROL IS SHOWN WHEN THE DATA IS THERE, not only when it was
   revealed, so the reveal can only ADD a control and never hide logged
   work -- which matters most in the HISTORY editor, where the phase
   arrives from the log. */
function SetLoadInputs({ exId, phase, doubled, onBands, onDumbbell }) {
  const ph = phase || {}
  const isDb = RBTS_REPORTS.isDumbbellLift(exId)
  const [bandOpen, setBandOpen] = useState(false)
  const [dbOpen, setDbOpen] = useState(false)
  const hasBands = (ph.bands || []).length > 0
  const hasIron = typeof ph.dbLb === 'number' && isFinite(ph.dbLb) && ph.dbLb > 0
  const showBands = hasBands || bandOpen || !isDb
  const showIron = hasIron || dbOpen || isDb
  const row = (
    <DumbbellRow each={ph.dbLb}
      count={typeof ph.dbCount === 'number' ? ph.dbCount
             : RBTS_REPORTS.dumbbellCountDefault(exId) || 1}
      onChange={onDumbbell}/>
  )
  const picker = (
    <BandPicker selected={ph.bands || []} doubled={!!doubled} onChange={onBands}/>
  )
  const pill = (label, onClick) => (
    <span onClick={onClick}
      style={{fontFamily:'monospace',fontSize:9,letterSpacing:0.5,cursor:'pointer',
        userSelect:'none',padding:'3px 6px',borderRadius:3,alignSelf:'flex-start',
        color:C.dimGray,border:'1px dashed rgba(255,255,255,0.18)'}}>
      {label}
    </span>
  )
  return (
    <div style={{display:'flex',flexDirection:'column',gap:3}}>
      {isDb ? row : null}
      {showBands ? picker : null}
      {(isDb && !showBands) ? pill('+ BAND', () => setBandOpen(true)) : null}
      {!isDb ? (showIron ? row : pill('+ DUMBBELL', () => setDbOpen(true))) : null}
    </div>
  )
}

function BandPicker({ selected, onChange, doubled }) {
  const [open, setOpen]       = useState(false)
  const [search, setSearch]   = useState('')
  const [bFilter, setBFilter] = useState('All')
  const pickerRef             = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleOut(e) {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOut)
    return () => document.removeEventListener('mousedown', handleOut)
  }, [open])

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return BANDS.filter(b => {
      if (bFilter !== 'All' && b.brand !== bFilter) return false
      if (q) return b.brand.toLowerCase().includes(q) || b.color.toLowerCase().includes(q) ||
                     b.model.toLowerCase().includes(q) || b.res.includes(q) ||
                     (b.resKg||'').includes(q)
      return true
    })
  }, [search, bFilter])

  // Stack model: a MULTISET of band ids. A repeated id is TWO PHYSICAL BANDS of
  // that model, side by side.
  //
  // THE FOLD IS NOT HERE. `bands` (how many) and `doubled` (whether the whole
  // stack is folded on itself) are INDEPENDENT AXES; the fold is owned by the
  // set row's SINGLED/DOUBLED button. This picker used to express the fold by
  // duplicating every id, which lied about the count and handed the belt path
  // d = 1 for a folded band. The `doubled` prop is DISPLAY ONLY.
  const MAX_PER_BAND = 4
  const counts = {}; const distinct = []
  selected.forEach(id => { if (counts[id]==null){counts[id]=0;distinct.push(id)} counts[id]++ })
  const stackBand0 = distinct.length ? BANDS.find(x=>x.id===distinct[0]) : null
  const stackLen = stackBand0 ? stackBand0.lengthIn : null
  /* Delegates to the shared module, same as fitness_app.html. These were
     inline in both apps and both carried the one-or-none defect: the row
     handler called removeBandId whenever the band was already selected, so a
     second tap deleted it rather than adding a copy. */
  const STACK_OPTS = {
    maxPerBand: MAX_PER_BAND,
    lengthOf: (id) => { const b = BANDS.find(x=>x.id===id); return b ? b.lengthIn : null },
  }
  const addBand = (id) => {
    if (!BANDS.find(x=>x.id===id)) return
    onChange(RBTS_REPORTS.stackAdd(selected, id, STACK_OPTS))
  }
  const removeBandId = (id) => onChange(RBTS_REPORTS.stackRemoveAll(selected, id))
  const setCount = (id, n) => {
    if (distinct.indexOf(id) < 0) return
    const want = Math.max(1, Math.min(MAX_PER_BAND, n))
    let out = selected
    while (RBTS_REPORTS.stackCountOf(out, id) > want) out = RBTS_REPORTS.stackRemoveOne(out, id)
    while (RBTS_REPORTS.stackCountOf(out, id) < want) {
      const grown = RBTS_REPORTS.stackAdd(out, id, STACK_OPTS)
      if (grown.length === out.length) break
      out = grown
    }
    if (out !== selected) onChange(out)
  }

  return (
    <div ref={pickerRef} style={{position:'relative'}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:4,alignItems:'center'}}>
        {distinct.map(id => {
          const b = BANDS.find(x => x.id === id)
          if (!b) return null
          const hex = COLOR_HEX[b.color] || '#888'
          const cnt = counts[id]
          const step = {cursor:'pointer',color:C.dimGray,fontSize:12,lineHeight:1,
                        padding:'3px 5px',userSelect:'none'}
          return (
            <span key={id} style={{
              background:hex+'22',border:`1px solid ${hex}66`,borderRadius:4,
              padding:'2px 4px 2px 7px',fontFamily:'monospace',fontSize:9,color:C.text,
              display:'flex',alignItems:'center',gap:2,
            }}>
              <span style={{width:8,height:8,borderRadius:'50%',background:hex,flexShrink:0}}/>
              <span style={{marginRight:2}}>{b.brand.split(' ')[0]} {b.color} {b.model}</span>
              {/* Count is always shown, including at x1. A repeated id is TWO
                  PHYSICAL BANDS -- not the fold, which lives on the set row. */}
              <span title="Remove one of these bands" onClick={() => setCount(id, cnt-1)}
                style={{...step, ...(cnt<=1 ? {opacity:0.3,cursor:'default'} : {})}}>&minus;</span>
              <span title={`${cnt} physical band${cnt===1?'':'s'} of this model, side by side`}
                style={{color:cnt>1?C.amber:C.textSec,fontWeight:700,minWidth:14,textAlign:'center'}}>
                &times;{cnt}
              </span>
              <span title={cnt>=MAX_PER_BAND ? `Maximum ${MAX_PER_BAND} of one band` : 'Add another band of this model'}
                onClick={() => setCount(id, cnt+1)}
                style={{...step, ...(cnt>=MAX_PER_BAND ? {opacity:0.3,cursor:'default'} : {})}}>+</span>
              <span style={{color:C.dimGray,marginLeft:2}}>{b.res}</span>
              <span title="Remove this band" onClick={() => removeBandId(id)}
                style={{cursor:'pointer',color:C.dimGray,fontSize:14,lineHeight:1,padding:'4px 6px',margin:'-4px -2px -4px 2px'}}>&#10005;</span>
            </span>
          )
        })}
        {doubled && (
          /* Display only -- the fold is set on the SET ROW. The band ratings
             above are the PHYSICAL bands unfolded; the EFFECTIVE figure below
             the sets is what accounts for the fold. This app has no
             totalBandRes readout in this row, so the marker sits at the END
             of the tag row rather than beside a lbs range (cf. fitness_app.html). */
          <span title="This set is folded -- see the SINGLED/DOUBLED button on the set row. The band ratings above are for the bands unfolded; the EFFECTIVE figure accounts for the fold."
            style={{fontFamily:'monospace',fontSize:9,color:C.amber,
            padding:'2px 6px',background:C.amber+'18',borderRadius:3,
            border:`1px solid ${C.amber}66`,fontWeight:700}}>
            FOLDED
          </span>
        )}
        <button style={{...btn(false),fontSize:9,padding:'2px 8px'}}
          onClick={() => setOpen(o=>!o)}>
          {selected.length ? '+ STACK' : '+ BAND'}
        </button>
      </div>
      {open && (
        <div style={{
          position:'absolute',zIndex:300,top:'100%',left:0,marginTop:4,
          background:C.bgPanel,border:`1px solid ${C.accentDim}`,borderRadius:6,
          boxShadow:'0 8px 32px rgba(0,0,0,0.75)',padding:10,width:400,
          maxHeight:300,overflow:'auto',
        }}>
          <div style={{display:'flex',gap:6,marginBottom:8}}>
            <input value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Search brand / color / resistance"
              style={{...inputStyle,flex:1,fontSize:11}}/>
            <button style={{...btn(false,C.green),fontSize:10,padding:'4px 10px'}}
              onClick={()=>setOpen(false)}>DONE</button>
          </div>
          <div style={{display:'flex',flexWrap:'wrap',gap:3,marginBottom:8}}>
            {BAND_BRANDS.map(br => (
              <button key={br} style={{...btn(bFilter===br),fontSize:9,padding:'2px 6px'}}
                onClick={()=>setBFilter(br)}>{br}</button>
            ))}
          </div>
          {filtered.map(b => {
            const hex = COLOR_HEX[b.color] || '#888'
            const cnt = counts[b.id] || 0
            const lenMismatch = stackLen != null && b.lengthIn !== stackLen && cnt === 0
            return (
              <div key={b.id} onClick={() => { if(!lenMismatch){addBand(b.id)} }}
                title={cnt>0
                  ? (cnt>=MAX_PER_BAND
                      ? `Maximum ${MAX_PER_BAND} of one band — tap the ✕ to remove`
                      : `Tap to add another (you have ${cnt}) — tap the ✕ to remove`)
                  : (lenMismatch ? `Different length (${b.lengthIn}") — stack only bands of ${stackLen}"` : 'Tap to add')}
                style={{
                display:'flex',alignItems:'center',gap:8,padding:'5px 7px',
                borderRadius:4,cursor:lenMismatch?'not-allowed':'pointer',marginBottom:2,
                opacity:lenMismatch?0.4:1,
                background:cnt>0 ? C.accent+'18' : 'transparent',
                border:`1px solid ${cnt>0 ? C.accent : 'transparent'}`,
              }}>
                <span style={{width:10,height:10,borderRadius:'50%',flexShrink:0,background:hex}}/>
                <span style={{fontFamily:'monospace',fontSize:11,color:C.text,flex:1}}>
                  {b.brand} {b.color} {b.model}
                </span>
                <span style={{fontFamily:'monospace',fontSize:10,color:C.readout,flexShrink:0}}>
                  {b.res} lbs{b.resKg ? <span style={{color:C.dimGray}}> · {b.resKg} kg</span> : null}
                </span>
                <span style={{fontFamily:'monospace',fontSize:9,color:lenMismatch?C.amber:C.dimGray,flexShrink:0}}>
                  {b.lengthIn}"{lenMismatch?' ≠':''}
                </span>
                {/* The badge is the REMOVE control and stops propagation, so
                    it cannot be mistaken for another add. The row body adds. */}
                {cnt>0 && (
                  <span onClick={(e)=>{ e.stopPropagation(); removeBandId(b.id) }}
                    title={`Remove ${cnt>1 ? `all ${cnt} of these bands` : 'this band'} from the stack`}
                    style={{background:C.accent,color:'#000',borderRadius:10,padding:'1px 6px',
                      fontSize:9,fontWeight:'bold',cursor:'pointer',flexShrink:0}}>×{cnt} ✕</span>
                )}
              </div>
            )
          })}
          {filtered.length===0 && (
            <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,padding:'8px 4px'}}>No bands match</div>
          )}
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// LOGGED EXERCISE CARD
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// GEAR PICKER — in-workout equipment selector (port of fitness_app.html's)
// Gear is logged PER EXERCISE, not per set (equipment setup doesn't change
// set-to-set the way band resistance does). Cap-1 types (bar/footplate/belt)
// behave like radios — picking a new one swaps out the old; cap-2 types
// (handle/anchor) grey out once full. Inventory comes in as a prop (App's
// Firestore-synced gear state), unlike the HTML which reads localStorage.
// ─────────────────────────────────────────────────────────────────────────────
/* WHAT A RUNG IMPLIES FOR THE PRESS SETUP, in ONE place -- mirrors
   fitness_app.html's benchRungPressFields exactly. Three editors mount the
   BENCH RUNG row, and three copies of one rule is the trap both apps keep
   falling into.

   STORAGE IS INDEPENDENT; THE TAP IS NOT. benchRung and pressSetup are two
   separate maps and neither is derived from the other: a bench press can be
   done with the band pinned on the plate while the bench is still at a rung.
   What a TAP does is set them together where the press-setup row is actually
   on screen, because leaving the user to say the same thing twice is how the
   two come to disagree.

   THE GATE IS pressSetupOptions(exId).length > 1, which is PRECISELY what
   draws that row -- not "is this a press". Four of the thirteen presses (6, 7,
   8 and 18) offer BAND AROUND THE BODY only and draw no row at all; those
   resolve their setup inside effectiveLoad and must never have one written
   back as though the user had chosen it.

   RUNG 1 IS FLAT and sets no travel: the `bench` setup reads the taped
   setting-1 run itself, and writing an explicit figure would give one
   measurement two homes. */
function benchRungPressFields(exId, n, inches) {
  if (RBTS_REPORTS.pressSetupOptions(exId).length < 2) return null
  if (n == null || inches == null) return null
  return { setup: n === 1 ? 'bench' : 'bench_angled',
           travel: n === 1 ? undefined : inches }
}

function GearPicker({ inv, selected, onChange, bands, doubled, oneSided, attachHeightIn, onAttachChange, exId, opening, onOpeningChange, bandPath, onBandPathChange, pressSetup, onPressSetupChange, pressTravel, onPressTravelChange, benchRung, onBenchRungChange }) {
  /* IRON IS ANCHORED TO NOTHING. ATTACH AT / HIGHEST POINT, the BAND RUN,
     the stamped OPENING, the BAND PATH and PRESS SETUP all describe HOW A
     BAND IS RIGGED, and a dumbbell is not rigged -- it is picked up. Those
     five rows are hidden for a dumbbell lift with no band in play, the way
     the thirteen press exercises already get no ATTACH AT row.

     THE TEST IS ON THE BANDS, NOT ON THE EXERCISE: add a band over the
     handle and every one of those questions applies again.

     THE GEAR LIST ITSELF STAYS. A dumbbell bench press really uses a BENCH,
     and `bench` is already a gear type here; hiding the list would make real
     equipment unrecordable to save a row nobody must fill in. */
  const ironOnly = RBTS_REPORTS.isDumbbellLift(exId) && !((bands || []).length)
  const [open, setOpen]       = useState(false)
  const [tFilter, setTFilter] = useState('All')
  const pickerRef             = useRef(null)
  /* The CUSTOM attach height AS TYPED. Until 2026-08-14 the box was driven by
     the PRICED result, so every keystroke that was not already a valid answer
     blanked it: typing 2 then 4 to reach 24 gave blank, then a fresh 4. The
     field could not be typed into at all, on ANY exercise.

     null means "not being edited", and the box then shows whatever height is
     actually recorded -- priced or not -- which is the second half of the fix:
     a stored height the model cannot price was invisible, so the warning under
     the box referred to a number nothing on screen showed and CLEAR looked
     inert while having something to clear. */
  const [customText, setCustomText] = useState(null)
  /* The CUSTOM band-run buffer, same shape and same reason as customText
     above: null means "not being edited" and the box then shows whatever
     run is actually recorded. */
  const [travelText, setTravelText] = useState(null)

  useEffect(() => {
    if (!open) return
    function handleOut(e) {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOut)
    return () => document.removeEventListener('mousedown', handleOut)
  }, [open])

  const sel  = selected || []
  const all  = inv || []
  const byId = {}; all.forEach(g => { byId[g.id] = g })

  /* Seed the attachment height from the BELT when nothing is recorded yet.
     The landmark is a property of the belt (beltAttachDefault), and leaving it
     blank is not a neutral default — it degrades the exercise to RATED with no
     recomputation possible later, which is exactly what happened to
     2026-08-03's split squat in the HTML app. Only ever fills an EMPTY value,
     so it cannot undo a height the user picked. In an effect, not in render,
     because it calls back up into the log. */
  /* 2026-08-06: when the belt has no opinion (no belt on the rig at all, or a
     withdrawn default), a PLAIN plate rig still has a default -- the per-
     exercise grip height from plateGripDefault. Same "only ever fills an
     EMPTY value" discipline as the belt branch above. */
  /* 2026-08-10: a belt whose landmark is withdrawn by ONE adjustable extender
     is not unknowable -- the strap hangs straight down from the landmark by a
     measured amount, so beltAttachDerived COMPUTES the height instead of asking
     for it. Tried first, because where it answers there is nothing to default. */
  const selKey = sel.slice().sort().join(',')
  const gearOf = id => byId[id]
  const derNow = RBTS_REPORTS.beltAttachDerived
    ? RBTS_REPORTS.beltAttachDerived(sel, gearOf, BODY_MEASURE, opening)
    : null
  const lastDer = useRef(null)
  /* A user pressing CLEAR on a DERIVABLE rig is a deliberate choice -- "an
     explicit height always wins: a choice the user made is never overridden
     by a table" applies to clearing as much as to typing. Without this ref,
     the field goes empty for exactly one tick before the seeding effect sees
     an empty field and refills it on the same render -- CLEAR is inert.
     Records the height that was derived AND actually cleared; the effect below
     refuses to refill while the live derivation still matches it. When the
     opening (or strap) changes, the derivation no longer matches the recorded
     value and seeding resumes on its own -- no separate "resume" logic. */
  const clearedDerRef = useRef(null)
  useEffect(() => {
    if (!RBTS_REPORTS.beltAttachDefault) return
    const setH = onAttachChange || (()=>{})
    /* The whole derived-path decision lives in attachSeedDecision, in
       rbts_reports.js, where node can run it -- this component holds only the
       refs and the setter. Logic left in here is untestable: the harness cannot
       render React, and regex over source text proves nothing about a state
       machine. That is how the CLEAR ordering defect survived a green suite. */
    const dec = RBTS_REPORTS.attachSeedDecision({
      attachIn: attachHeightIn,
      derivedIn: derNow ? derNow.heightIn : null,
      lastDerivedIn: lastDer.current,
      clearedDerivedIn: clearedDerRef.current
    })
    lastDer.current = dec.lastDerivedIn
    clearedDerRef.current = dec.clearedDerivedIn
    if (dec.write != null) setH(dec.write)
    if (derNow) return
    if (attachHeightIn != null) return
    const lm = RBTS_REPORTS.beltAttachDefault(sel, gearOf)
    /* plateGripDefaultFor, not plateGripDefault: something hanging inline
       below the grip (a rope, the X Straps) puts the attachment at a height
       no table entry describes, so the default is WITHDRAWN and the field
       stays blank for the user to fill. Exactly what beltAttachDefault has
       done on the belt side since 2026-08-03. The derivation above is the one
       case where that length is KNOWN; where it is not, this still withdraws.
       The engine calls the same functions, so the seeded value and the
       computed one cannot disagree. */
    const h = lm
      ? bodyMeasureNum(BODY_MEASURE[lm])
      : (RBTS_REPORTS.beltPlateOf(sel, gearOf)
          ? RBTS_REPORTS.plateGripDefaultFor(exId, BODY_MEASURE, sel, gearOf) : null)
    if (h == null) return                      // not measured: stay blank, say so
    setH(h)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- selKey stands for the gear; see above
  }, [selKey, attachHeightIn, opening])

  /* Seeds an EMPTY field only, so a re-render can never undo a choice the
     user made. BENCH is deliberately never seeded -- it is a fact about the
     room, not about the gear list. */
  /* THE PRESS SETUP SEED USED TO LIVE HERE AND IT NEVER WORKED. React runs
     CHILD effects before PARENT ones, so this fired, wrote the default, and
     the parent's own load effect wiped the whole map in the same commit. It
     never recovered either: its deps watched `pressSetup`, which went
     undefined -> undefined, so nothing ever changed and it did not re-run.
     Every press opened unset, and a press logged without tapping the row
     stamped a degraded RATED midpoint.

     Found in a browser 2026-09-15 with the whole suite green. The seed now
     happens in the PARENT load effect, against THE GEAR THAT BRANCH IS ABOUT
     TO SET -- reading gear from state is one render too early and seeds
     "body" even with a footplate present. Do not put it back here. */

  const typeCounts = {}
  sel.forEach(id => {
    const g = byId[id]; const t = g ? (g.type || 'other') : 'other'
    typeCounts[t] = (typeCounts[t] || 0) + 1
  })

  function toggle(id) {
    const g = byId[id]; if (!g) return
    const t = g.type || 'other'
    const cap = gearTypeCap(t)
    if (sel.indexOf(id) >= 0) { onChange(sel.filter(x => x !== id)); return }
    if (cap === 1) {
      // Radio behavior within the type — a bar swaps for a bar, never stacks.
      onChange(sel.filter(x => { const og = byId[x]; return !og || (og.type || 'other') !== t }).concat([id]))
      return
    }
    if ((typeCounts[t] || 0) >= cap) return
    onChange([...sel, id])
  }
  const removeId = (id) => onChange(sel.filter(x => x !== id))

  const filtered = all.filter(g => {
    // Inbound gear stays listed (with its amber pill) — orders arrive and get
    // used before anyone remembers to flip the status dot to owned.
    if (tFilter !== 'All' && (g.type || 'other') !== tFilter) return false
    return true
  }).sort((a, b) => {
    // Group by type (bar → footplate → handle → anchor → belt → other), then
    // brand, so items are findable in the long scrolling list.
    const ta = GEAR_TYPES.indexOf(a.type || 'other'), tb = GEAR_TYPES.indexOf(b.type || 'other')
    if (ta !== tb) return ta - tb
    // "Unknown Brand" items sort by their own name (gearCompare).
    return RBTS_REPORTS.gearCompare(a, b)
  })

  return (
    <div ref={pickerRef} style={{position:'relative'}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:4,alignItems:'center'}}>
        {sel.map(id => {
          const g = byId[id]
          if (!g) return null
          return (
            <span key={id} style={{
              background:`${C.readout}18`,border:`1px solid ${C.readout}55`,borderRadius:4,
              padding:'2px 7px',fontFamily:'monospace',fontSize:9,color:C.text,
              display:'flex',alignItems:'center',gap:4,
            }}>
              <span style={{color:C.dimGray}}>{GEAR_TYPE_LABELS[g.type||'other']}</span>
              {RBTS_REPORTS.gearItemName(g)}
              <span onClick={()=>removeId(id)}
                style={{cursor:'pointer',color:C.dimGray,fontSize:14,lineHeight:1,padding:'4px 6px',margin:'-4px -4px -4px 0'}}>✕</span>
            </span>
          )
        })}
        <button style={{...btn(false),fontSize:9,padding:'2px 8px'}}
          onClick={()=>setOpen(o=>!o)}>
          {sel.length ? '+ MORE GEAR' : '+ GEAR'}
        </button>
      </div>
      {/* ── ATTACH AT ───────────────────────────────────────────────────────
          Only a footplate AND a belt together make this a belt setup, and only
          then is there an attachment height to record. A bar may also be on
          the list — that IS the normal rig (the X3 belt hangs a strap and hook
          below the bar), so it is deliberately not excluded.

          The height is per EXERCISE, not per set: the band and the doubling
          change between sets, where the belt hooks does not.

          Sub-rated options are MARKED, not hidden. A singled 41in band on a
          footplate sits below the vendor's rated span at every landmark up to
          hip height, so hiding them would leave the picker empty and the
          exercise unloggable. */}
      {(() => {
        if (ironOnly) return null
        const gearOf = (id) => byId[id]
        /* ONE reader, shared with effectiveLoad's knownAttach gate since
           2026-09-17 -- see the same comment in fitness_app.html. The old
           gate (attachRowApplies alone -- not a press) was LOOSER than the
           engine's, so a rig with no belt, no table entry and no bar asked
           for a height the engine then discarded.
           Guarded: reports.js is generated and lags between syncs. */
        if (RBTS_REPORTS.attachRowShown) {
          if (!RBTS_REPORTS.attachRowShown(exId, sel, gearOf, BODY_MEASURE)) return null
        } else {
          if (!RBTS_REPORTS.attachRowApplies(exId)) return null
        }
        const plate = RBTS_REPORTS.beltPlateOf(sel, gearOf)
        if (!plate) return null
        const beltOn = RBTS_REPORTS.beltBeltPresent(sel, gearOf)
        /* No guess when a measurement is missing: the belt path degrades to
           RATED and says so, rather than inventing a hip height. A plain
           plate rig (no belt) needs the same body measurements to compute
           beltReach's width term, so the gate is unchanged -- only WHICH
           rigs reach it has widened. */
        if (!bodyMeasureComplete()) return (
          <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginTop:6}}>
            SET BODY MEASUREMENTS IN TODAY → TRAINING STYLE TO COMPUTE {beltOn ? 'BELT' : 'PLATE'} LOAD
          </div>
        )
        const bandId = (bands || [])[0]
        const band = bandId ? BANDS.find(b => b.id === bandId) : null
        if (!band) return (
          <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginTop:6}}>
            PICK A BAND TO CHOOSE AN ATTACHMENT HEIGHT
          </div>
        )
        /* beltAttachOptions wants a RESOLVED dims object, not the gear item —
           resolveGearDims is what turns a PWA-shaped item with no stored dims
           into the table lookup. Passing the raw item fabricates a reach.

           The landmark list comes from what sits at the band's TOP end: a
           BELT is worn at the waist and terminates at neither the chest nor
           the shoulder, every other rig can reach both. One fixed list served
           both rigs until 2026-08-10, which is why a front squat was offered
           three landmarks and none of them the answer; the shoulder was then
           bar-only until 2026-09-07, which is why a hammer curl on HANDLES had
           the same three and the same problem. CHEST joined the same day, when
           135 Drag Curl turned out to end there.
           Guarded: reports.js is generated and lags rbts_reports.js between
           syncs, and an absent list falls back to the belt keys, not a throw. */
        const top = RBTS_REPORTS.plateTopSpan(sel, gearOf)
        /* THE SPAN THE ENGINE WILL USE, not the raw plateTopSpan figure.
           effectiveLoad reads `side` per set and drops the span term to 0 on
           a one-sided set; this picker draws one row of buttons and used to
           hand beltReach a null, which refills from bodyWidthIn. On Greg's
           Qdeck with a singled 41in band that was 8.625in of reach out, on
           exactly the wrist exercises that default to L/R. attachTopSpan is
           the one place the rule now lives.
           Guarded: reports.js is generated and lags rbts_reports.js between
           syncs; the fallback is the pre-2026-09-17 behaviour. */
        const spanIn = RBTS_REPORTS.attachTopSpan
          ? RBTS_REPORTS.attachTopSpan(exId, top, BODY_MEASURE, !!doubled, !!oneSided)
          : top.spanIn
        const lmKeys = RBTS_REPORTS.attachLandmarkKeys
          ? RBTS_REPORTS.attachLandmarkKeys(top.kind) : undefined
        /* `plate` is the gear ITEM; resolveGearDims(plate) is its dims. The
           path resolver wants the item. */
        const bPath = RBTS_REPORTS.plateBandPathOf
          ? RBTS_REPORTS.plateBandPathOf(plate, bandPath) : null
        /* top.spanIn and bPath, both of which effectiveLoad has always used and
           this picker never did. On a singled bar rig the picker priced against
           the lifter's body width (17.25in) while the engine priced against the
           bar's attach span (26in), so the stretch printed on every landmark
           button -- and the "nothing sits above this reach" gate itself -- came
           from a reach the engine did not use. */
        const opts = RBTS_REPORTS.beltAttachOptions(
          band, getLocalBandGeom()[band.id] || null,
          RBTS_REPORTS.resolveGearDims(plate), !!doubled, BODY_MEASURE,
          lmKeys, spanIn, bPath)
        const setAttach = onAttachChange || (()=>{})
        /* CUSTOM, added 2026-08-03 in place of a MID-SHIN landmark: a Harambe
           belt fed through a rope or strap hangs at a VARIABLE height that no
           fixed landmark can express. Priced by beltAttachAt, the same
           arithmetic beltAttachOptions uses, so CUSTOM 28 and MID-THIGH 28 can
           never disagree about one rig. An empty landmark list no longer blocks
           the row — a typed height above the band's reach may still be riggable
           where no landmark is. */
        const isLm = opts.some(o => o.heightIn === attachHeightIn)
        const custom = (attachHeightIn != null && !isLm)
          ? RBTS_REPORTS.beltAttachAt(band, getLocalBandGeom()[band.id] || null,
              RBTS_REPORTS.resolveGearDims(plate), !!doubled, BODY_MEASURE, attachHeightIn,
              spanIn, bPath)
          : null
        const shown = opts.concat(custom ? [custom] : [])
        return (
          <div style={{marginTop:6}}>
            {/* "ATTACH AT" is BELT vocabulary and it leaked -- see the same
                comment in fitness_app.html. On a bar or handles nothing
                attaches to anything; one number is wanted either way, and it is
                how high the band's TOP END is off the floor at the hardest
                point of the rep. */}
            <div style={lbl}>{beltOn ? 'ATTACH AT' : 'HIGHEST POINT'}</div>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginBottom:4}}>
              How high the band's TOP END is off the floor at the HARDEST point of the rep. Not where anything attaches -- on a bar or handles that is simply how high your hands are at the top. Measure it in the position you actually lift in: bent over, the bar is far lower than a standing landmark suggests.
            </div>
            {!opts.length && (() => {
              /* Two very different situations wore one message until
                 2026-08-14. A 20in band folded on a 25.625in path has NO reach
                 at all -- beltReach returns null -- and telling the user no
                 landmark sits above it sends them hunting for a taller
                 landmark that cannot exist. */
              const noReach = RBTS_REPORTS.beltReach(
                band, getLocalBandGeom()[band.id] || null,
                RBTS_REPORTS.resolveGearDims(plate), !!doubled,
                BODY_MEASURE, spanIn, bPath) == null
              return (
                <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginBottom:4}}>
                  {noReach
                    ? "THIS BAND IS TOO SHORT TO BE RIGGED ON THIS PLATE BY THIS PATH — TRY A SHORTER BAND PATH, A LONGER BAND, OR SINGLE IT"
                    : "NO LANDMARK SITS ABOVE THIS BAND'S REACH — TYPE A CUSTOM HEIGHT"}
                </div>
              )
            })()}
            <div style={{display:'flex',gap:4,flexWrap:'wrap',alignItems:'center'}}>
              {opts.map(o => (
                <button key={o.k}
                  title={`${beltOn ? 'Belt hooks at' : "The band's top end is at"} ${o.heightIn} in off the floor — the band stretches `
                        + `${Math.round(o.stretchIn*10)/10} in (strain ${Math.round(o.strain*100)/100})`}
                  onClick={()=>setAttach(o.heightIn)}
                  style={{...btn(attachHeightIn === o.heightIn),fontSize:9,padding:'4px 8px'}}>
                  {o.label} {o.heightIn}&quot; · {Math.round(o.stretchIn*10)/10}&quot;
                  {o.belowRated ? ' !' : ''}{o.aboveRated ? ' ^' : ''}
                </button>
              ))}
              <span style={{display:'flex',alignItems:'center',gap:3,fontFamily:'monospace',
                fontSize:9,color:custom?C.readout:C.dimGray}}>
                CUSTOM
                <input type="number" step="0.25" min="0"
                  title={beltOn
                    ? "Floor-to-hook height, measured STANDING at the top of the rep — not where the band goes slack"
                    : "Floor to the band's top end at the HARDEST point of the rep — not where the band goes slack. On a bar or handles, how high your hands are at the top."}
                  value={customText != null ? customText
                        : (attachHeightIn != null && !isLm ? String(attachHeightIn) : '')}
                  onChange={e => {
                    setCustomText(e.target.value)
                    setAttach(e.target.value === '' ? undefined : Number(e.target.value))
                  }}
                  onBlur={() => setCustomText(null)}
                  style={{...inputStyle,width:56,fontSize:10,padding:'3px 5px'}}/>
                &quot;
                {custom && (
                  <span>· {Math.round(custom.stretchIn*10)/10}&quot;
                    {custom.belowRated ? ' !' : ''}{custom.aboveRated ? ' ^' : ''}</span>
                )}
              </span>
              {attachHeightIn != null && (
                <button title={derNow && attachHeightIn === derNow.heightIn
                  ? "Clear the attachment height — the load falls back to the vendor midpoint. Stays cleared while the strap stays where it is."
                  : "Clear the attachment height — the load falls back to the vendor midpoint"}
                  onClick={()=>{
                    /* Conditioned on what is ACTUALLY in the box, which is the
                       same branch the tooltip above uses. Marking the derivation
                       refused when the field held some OTHER height stranded it
                       blank -- see attachClearMarker. */
                    clearedDerRef.current = RBTS_REPORTS.attachClearMarker(
                      attachHeightIn, derNow ? derNow.heightIn : null)
                    setAttach(undefined)
                  }}
                  style={{...btn(false,C.dimGray),fontSize:9,padding:'4px 8px'}}>CLEAR</button>
              )}
            </div>
            {/* Shows its work rather than presenting a number from nowhere.
                Rendered only while the field STILL holds the derived value, so
                it vanishes the moment the user types over it — the line must
                never claim provenance for a figure it did not produce. */}
            {derNow && attachHeightIn === derNow.heightIn && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginTop:3}}>
                DERIVED: {derNow.landmarkLabel} {derNow.landmarkHeightIn}in − {(derNow.item.name||'').toUpperCase()} #{derNow.openingN} ({derNow.seriesIn}in)
              </div>
            )}
            {attachHeightIn != null && !isLm && !custom && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginTop:3}}>
                THAT HEIGHT IS AT OR BELOW THE BAND&apos;S OWN REACH — THE BAND WOULD BE SLACK
              </div>
            )}
            {shown.some(o => o.belowRated) && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.textSec,marginTop:3}}>
                ! below the vendor&apos;s rated span — estimate only
              </div>
            )}
            {shown.some(o => o.aboveRated) && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.textSec,marginTop:3}}>
                ^ above the vendor&apos;s rated span — the linear fit understates real latex here
              </div>
            )}
          </div>
        )
      })()}
      {/* ── BENCH RUNG ────────────────────────────────────
          WHICH POSITION THE BENCH'S ANGLE ADJUSTMENT WAS SET TO, per exercise.

          IT RENDERS THROUGH `ironOnly`, AND THAT SINGLE EXEMPTION IS THE WHOLE
          REASON THIS ROW EXISTS rather than folding into an existing one.
          `ironOnly` correctly hides the four BAND-GEOMETRY rows from a
          dumbbell lift carrying no band -- those describe how a band is rigged,
          and a dumbbell is not rigged. A bench rung is not band geometry. Greg,
          2026-11-19: "with dumbbell the measurement of that angle is not
          important like it is with bands" -- on iron it is a TRAINING RECORD,
          and the dumbbell presses are exactly the lifts that had nowhere to put
          it.

          ON A BAND PRESS each button also shows its taped run and tapping it
          sets the band run too. ON A DUMBBELL PRESS the number shows ALONE: the
          inches are meaningless there, and printing them beside iron would
          invite a reader to think the angle was priced. */}
      {(() => {
        const bench = RBTS_REPORTS.pressBenchOf(selected, gearOf)
        if (!bench) return null
        const L = RBTS_REPORTS.benchRungList(bench, BODY_MEASURE)
        const cur = benchRung
        const onRung = onBenchRungChange || (()=>{})
        /* THE REFUSAL NAMES THE MISSING INPUT rather than rendering an empty
           row -- a bench with no count and no taped runs cannot say how many
           rungs it has, and offering nothing silently would look like a bug. */
        if (!L.rungs.length) {
          return (
            <div style={{marginTop:6}}>
              <div style={lbl}>BENCH RUNG</div>
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber}}>{L.reason}</div>
            </div>
          )
        }
        return (
          <div style={{marginTop:6}}>
            <div style={lbl}>BENCH RUNG</div>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginBottom:4}}>
              Which position the back pad is set to. 1 is flat; the angle rises from there.
            </div>
            <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
              {L.rungs.map(r => (
                <button key={r.n}
                  title={r.inches != null
                    ? ('taped band run ' + r.inches + 'in at this rung')
                    : 'no band run taped at this rung'}
                  onClick={() => onRung(r.n, r.inches, L.rungs)}
                  style={{...btn(cur === r.n),fontSize:9,padding:'4px 8px'}}>
                  {String(r.n) + (r.n === 1 ? ' FLAT' : '')
                    + ((!ironOnly && r.inches != null) ? ' \u00b7 ' + r.inches : '')}
                </button>
              ))}
              {cur != null && (
                <button onClick={() => onRung(undefined, null, L.rungs)}
                  style={{...btn(false),fontSize:9,padding:'4px 8px'}}>CLEAR</button>
              )}
            </div>
          </div>
        )
      })()}
      {/* ── PRESS SETUP ────────────────────────────────────────────────────
          A chest press is priced by where the band is pinned and how far the
          hands travel, not by a floor height. Three setups; each exercise
          declares which it offers, so an exercise with one option draws no
          row at all -- the X3 plate's single band path, same idea.

          Pre-filled from the gear list and never overwritten: no footplate
          seeds BAND AROUND THE BODY, a footplate seeds LYING ON THE
          FOOTPLATE, and BENCH is only ever chosen. Same rule every seeding
          effect on this screen follows. */}
      {(() => {
        if (ironOnly) return null
        const opts = RBTS_REPORTS.pressSetupOptions(exId)
        if (opts.length < 2) return null
        const cur = pressSetup
        return (
          <div style={{marginTop:6}}>
            <div style={lbl}>PRESS SETUP</div>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginBottom:4}}>
              Where the band is pinned. AROUND THE BODY wraps your back. The other three run the band under the footplate, with you on the plate, or on a bench standing on it — flat, or at an angle whose band run you have taped.
            </div>
            <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
              {opts.map(o => (
                <button key={o.k}
                  onClick={() => (onPressSetupChange || (() => {}))(o.k)}
                  style={{...btn(cur === o.k),fontSize:9,padding:'4px 8px'}}>
                  {o.l}
                </button>
              ))}
            </div>
            {!cur && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginTop:3}}>
                PICK A SETUP — THE LOAD STAYS AT THE VENDOR MIDPOINT UNTIL YOU DO
              </div>
            )}
          </div>
        )
      })()}
      {/* ── BAND RUN (ANGLED BENCH) ──────────────────────────────────────────
          The taped straight-line distance from where the band leaves the
          footplate's top surface to where the band ENDS -- the bar's hook
          point, the handle's bearing point, or the hand -- at full arm
          extension.

          A LINE, NEVER AN ANGLE. pressTerms builds travel as a vertical sum,
          which is the band's real run only while the bench is flat. One tape
          of the finished line absorbs the back angle, the shoulder rise, the
          press direction and the horizontal offset from plate to hands. Same
          ruling as `consumedIn` being the WHOLE path on a footplate and
          `torsoWidthIn` being a path rather than a chord.

          MEASURED AT THE TOP OF THE REP. This is spelled out because reading
          it the other way round has already cost a session: on 2026-08-03 the
          belt path's attachHeightIn was read as the point where tension
          BEGINS and every belt lift came back slack. Where tension begins is
          what the model computes for itself.

          Commits on CHANGE, like the ATTACH AT CUSTOM box above -- the buffer
          exists only to preserve what is being typed, never to defer the
          write to blur. Deferring to blur would mean a value typed and then
          saved without leaving the field never reaches the entry. */}
      {pressSetup === 'bench_angled' && (() => {
        if (ironOnly) return null
        /* benchTravelOptions is DELIBERATELY NOT READ HERE any more -- the
           BENCH RUNG row owns the taped runs. A second reader of one fact
           disagreeing in silence is this project's oldest failure mode. */
        const cur = pressTravel
        return (
          <div style={{marginTop:6}}>
            <div style={lbl}>BAND RUN AT THIS ANGLE (IN)</div>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginBottom:4}}>
              Footplate top surface to where the band ends, straight line, at full arm extension. Measure at the TOP of the rep.
            </div>
            {/* THE SETTING BUTTONS THAT USED TO SIT HERE ARE GONE, moved into
                the BENCH RUNG row above (2026-11-19). They did the same job --
                tap a setting, fill the inches -- while recording NOTHING about
                which setting it was, and two controls for one fact is how the
                two come to disagree. The typed box below stays as the override:
                typing in it CLEARS the rung, which is Greg's ruling. */}
            <span style={{display:'flex',alignItems:'center',gap:3,fontFamily:'monospace',fontSize:9}}>
              {/* type="text", NOT type="number". This box already had the
                    text buffer, which is why it survived a "55"; a number
                    input reports `.value === ""` for a half-typed "49." and
                    the buffer would then hold that empty string, clearing the
                    field under the user mid-decimal. Measured 2026-10-30 on
                    the profile editor, which had the identical pairing. */}
              <input type="text" inputMode="decimal"
                value={travelText != null ? travelText : (cur == null ? '' : String(cur))}
                onChange={e => {
                  const v = e.target.value
                  setTravelText(v)
                  /* An unparseable entry is refused rather than stored as NaN:
                     pressTerms guards with finitePos, but a NaN written here
                     would degrade the card for the wrong stated reason. */
                  const n = v.trim() === '' ? undefined : Number(v)
                  if (n !== undefined && (!isFinite(n) || n <= 0)) return
                  ;(onPressTravelChange||(()=>{}))(n)
                }}
                onBlur={() => setTravelText(null)}
                style={{...inputStyle,width:56,fontSize:10,padding:'3px 5px'}}/>
              &quot;
            </span>
            {cur == null && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginTop:3}}>
                NO BAND RUN RECORDED — THE LOAD STAYS AT THE VENDOR MIDPOINT UNTIL YOU TAPE ONE
              </div>
            )}
          </div>
        )
      })()}
      {/* ── OPENING ─────────────────────────────────────────────────────────
          Adjustable gear: an item whose inline length is a CHOICE. The
          HeavyDutyBar X Straps carry seven numbered positions stamped on the
          strap, #1 FURTHEST from the hook and the longest, spanning 26.38in
          down to 3.94in — so no single recorded length describes them and
          leaving it blank would price 26 inches of strap as zero.

          Per EXERCISE, like ATTACH AT and for the same reason: the band and
          the fold change between sets, where you hooked the strap does not.

          Shown only when something adjustable is actually selected. With
          nothing chosen the engine degrades to RATED and names the item, so
          an unanswered picker is loud rather than silent. */}
      {(() => {
        if (ironOnly) return null
        const gearOf = id => byId[id]
        if (!RBTS_REPORTS.gearHasAdjustable(sel, gearOf)) return null
        const setOpening = onOpeningChange || (()=>{})
        return (
          <div style={{marginTop:6}}>
            {sel.map(id => {
              const g = byId[id]
              const opts = g ? RBTS_REPORTS.gearOpeningOptions(g) : []
              if (!opts.length) return null
              return (
                <div key={'op'+id}>
                  <div style={lbl}>{g.name.toUpperCase()} · OPENING</div>
                  <div style={{display:'flex',gap:4,flexWrap:'wrap',alignItems:'center'}}>
                    {opts.map(o => (
                      <button key={o.n}
                        title={`Position ${o.n} — ${o.seriesIn} in (${o.seriesCm} cm) of inline length. Longer inline length means less band stretch, so a LIGHTER load.`}
                        onClick={()=>setOpening(o.n)}
                        style={{...btn(opening === o.n),fontSize:9,padding:'4px 8px'}}>
                        #{o.n} · {o.seriesIn}&quot;
                      </button>
                    ))}
                    {opening != null && (
                      <button title="Clear the opening — the load falls back to the vendor midpoint"
                        onClick={()=>setOpening(undefined)}
                        style={{...btn(false,C.dimGray),fontSize:9,padding:'4px 8px'}}>CLEAR</button>
                    )}
                  </div>
                </div>
              )
            })}
            {RBTS_REPORTS.gearAdjustableUnset(sel, gearOf, opening) && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginTop:3}}>
                PICK THE POSITION YOU HOOKED — WITHOUT IT THE LOAD STAYS AT THE VENDOR MIDPOINT
              </div>
            )}
          </div>
        )
      })()}
      {/* ── BAND PATH ───────────────────────────────────────────────
          WHICH way the band is rigged on the footplate. A plate is not one
          number: the Clench takes the band lengthwise, widthwise, through one
          of its four outer slots, or between two of them — 25.625in down to
          2.75in of consumed band. Enough that a rig which is impossible one
          way is ordinary another, which is why the 2026-08-11 and 2026-08-14
          RDLs could not be logged: a 20in band folded is a 19.75in loop and
          cannot wrap that plate at all.

          Same row, same wording and same behaviour as fitness_app.html. The
          JSX is duplicated because the shared module is plain ES5 in a
          non-Babel script tag and cannot hold JSX; the PURE part is shared —
          plateBandPathOptions — so neither app builds its own path list. */}
      {(function(){
        if (ironOnly) return null
        if (!RBTS_REPORTS.plateBandPathOptions) return null
        const po = RBTS_REPORTS.plateBandPathOptions(sel, gearOf)
        if (!po) return null
        const setPath = onBandPathChange || (()=>{})
        const active = RBTS_REPORTS.plateBandPathOf(po.item, bandPath)
        return (
          <div style={{marginTop:6}}>
            <div style={lbl}>{(po.item.name||'').toUpperCase()} · BAND PATH</div>
            <div style={{display:'flex',gap:4,flexWrap:'wrap',alignItems:'center'}}>
              {po.paths.map(pth => (
                <button key={pth.k}
                  title={`${pth.l} — ${pth.consumedIn} in of band consumed by the plate `
                        + `(${pth.source}). Less consumed means the band reaches further, `
                        + `so LESS stretch and a LIGHTER load.`}
                  onClick={()=>setPath(pth.k)}
                  style={{...btn(active ? active.k === pth.k : false),fontSize:9,padding:'4px 8px'}}>
                  {pth.l} · {pth.consumedIn}&quot;{pth.source === 'measured' ? '' : ' ~'}
                </button>
              ))}
              {bandPath != null && (
                <button title="Clear the band path — the load falls back to this plate's ordinary lengthwise path"
                  onClick={()=>setPath(undefined)}
                  style={{...btn(false,C.dimGray),fontSize:9,padding:'4px 8px'}}>CLEAR</button>
              )}
            </div>
            {po.paths.length === 1 && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginTop:3}}>
                THIS PLATE TAKES THE BAND ONE WAY ONLY
              </div>
            )}
            {!active && bandPath != null && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,marginTop:3}}>
                THIS PLATE DOES NOT OFFER THE RECORDED PATH — PICK ONE OR CLEAR IT
              </div>
            )}
            {po.paths.some(pth => pth.source !== 'measured') && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.textSec,marginTop:3}}>
                ~ computed from the plate&apos;s dimensions, not measured — cannot reach MEASURED
              </div>
            )}
          </div>
        )
      })()}
      {open && (
        <div style={{
          position:'absolute',zIndex:300,top:'100%',left:0,marginTop:4,
          background:C.bgPanel,border:`1px solid ${C.accentDim}`,borderRadius:6,
          boxShadow:'0 8px 32px rgba(0,0,0,0.75)',padding:10,
          width:'min(360px, calc(100vw - 48px))',
          maxHeight:320,overflow:'auto',
        }}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:8}}>
            <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>EQUIPMENT FOR THIS EXERCISE</span>
            <button style={{...btn(false,C.green),fontSize:10,padding:'4px 10px'}}
              onClick={()=>setOpen(false)}>DONE</button>
          </div>
          <div style={{display:'flex',flexWrap:'wrap',gap:3,marginBottom:8}}>
            <button style={{...btn(tFilter==='All'),fontSize:9,padding:'2px 6px'}}
              onClick={()=>setTFilter('All')}>All</button>
            {GEAR_TYPES.map(t => (
              <button key={t} style={{...btn(tFilter===t),fontSize:9,padding:'2px 6px'}}
                onClick={()=>setTFilter(t)}>
                {GEAR_TYPE_LABELS[t]}{GEAR_TYPE_CAP[t]?` (max ${GEAR_TYPE_CAP[t]})`:''}
              </button>
            ))}
          </div>
          {all.length === 0 && (
            <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,padding:'8px 4px'}}>
              No equipment in your inventory yet — add it in the GEAR tab
              (or tap ⤓ LOAD STARTER EQUIPMENT there).
            </div>
          )}
          {filtered.map(g => {
            const t = g.type || 'other'
            const cap = gearTypeCap(t)
            const isSel = sel.indexOf(g.id) >= 0
            const atCap = !isSel && cap !== Infinity && (typeCounts[t]||0) >= cap
            return (
              <div key={g.id}
                title={isSel ? 'Selected — tap to remove' : (atCap ? `Max ${cap} ${GEAR_TYPE_LABELS[t].toLowerCase()}${cap>1?'s':''} — tap one above to swap` : 'Tap to add')}
                onClick={()=>{ if (isSel || !atCap || cap===1) toggle(g.id) }}
                style={{
                  display:'flex',alignItems:'center',gap:8,padding:'5px 7px',
                  borderRadius:4,cursor:(atCap && cap!==1)?'not-allowed':'pointer',marginBottom:2,
                  opacity:(atCap && cap!==1)?0.4:1,
                  background:isSel ? `${C.accent}18` : 'transparent',
                  border:`1px solid ${isSel ? C.accent : 'transparent'}`,
                }}>
                <span style={pill(C.dimGray)}>{GEAR_TYPE_LABELS[t]}</span>
                <span style={{fontFamily:'monospace',fontSize:11,color:C.text,flex:1}}>{RBTS_REPORTS.gearItemName(g)}</span>
                {g.status==='inbound' && <span style={pill(C.amber)}>inbound</span>}
                {isSel && <span style={{background:C.accent,color:'#000',borderRadius:10,padding:'1px 6px',fontSize:9,fontWeight:'bold'}}>✓</span>}
              </div>
            )
          })}
          {filtered.length === 0 && all.length > 0 && (
            <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,padding:'8px 4px'}}>
              No gear in this category
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* PHASE TIME — the measured time under load for ONE phase, plus its gap.
   Spec: docs/superpowers/specs/2026-11-07-cadence-and-time-under-load-design.md
   Mirrors fitness_app.html's PhaseTime (commit 9da970b).

   ONE TIMER PER PHASE, NOT A LAP BUTTON. You stop phase one's timer, change
   bands, then start phase two's. The unloaded gap between them falls out by
   construction, and there is no lap-to-phase mapping to get wrong.

   `gapSec` is offered only for a phase AFTER the first: there is nothing
   before phase one, so a gap there is meaningless. Greg's point, 2026-11-07:
   a band change is never zero seconds and the time it takes varies with the
   rig, so it is worth recording -- but it is UNLOADED time and must never be
   counted as time under load.

   WRITES ONLY WHOLE SECONDS GREATER THAN ZERO. A stopwatch reads whole
   seconds, and phaseTul's guard is finitePos, so a 0 would be stored and
   then ignored -- which reads on screen as saved and is not. */
function PhaseTime({ phase, set, onChange, showGap, exId }) {
  const [elapsed, setElapsed] = useState(0)
  const [run, setRun] = useState(false)
  /* Raw-text buffers, v3 input pattern: type="text" so `.value` is exactly
     what was typed, and the buffer so a half-typed value is DISPLAYED as
     typed rather than re-parsed. */
  const [tBuf, setTBuf] = useState(null)
  const [gBuf, setGBuf] = useState(null)

  useEffect(() => {
    if (!run) return
    const iv = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(iv)
  }, [run])

  /* A HOLD HAS NO SEPARATE TIME UNDER LOAD. Its reps field already holds
     seconds -- threshOf judges it against PROG_SECS and tulBarState
     refuses to gate it, both for this reason. A timer here would offer a
     second seconds figure that can only agree with the first or
     contradict it. Checked AFTER every hook above so the hook order never
     changes between renders of this component. */
  if (RBTS_REPORTS.isTimeBased(exId)) return null

  const ctx  = cadCtx()
  /* exId passed to BOTH since 2026-11-09, for the reason the HTML copy gives:
     phaseTul prices a hold off its reps field now, and omitting the id gets
     the pre-fix answer with no complaint. */
  const t    = RBTS_REPORTS.phaseTul(phase || {}, set || {}, ctx, exId)
  const act  = RBTS_REPORTS.actualCadence(phase || {}, set || {}, ctx, exId)
  const std  = secPerRepNow()
  const flag = RBTS_REPORTS.cadenceFlag(act, std)
  const basisCol = t.basis === 'measured' ? C.green
                 : t.basis === 'derived'  ? C.dimGray : C.amber
  const mmss = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
  /* TWO parameters, matching the HTML app's copy exactly. An unused
     `field` argument on one side and not the other is how two copies of one
     helper start to drift. */
  const writeNum = (raw, apply) => {
    const v = raw.trim() === '' ? null : Number(raw)
    /* A HALF-TYPED VALUE IS NOT A CLEARED ONE. Only a blank field clears;
       anything unparseable stays in the buffer and is not stored yet. */
    if (v !== null && (!isFinite(v) || v <= 0)) return
    apply(v === null ? undefined : Math.round(v))
  }

  return (
    <div onClick={e => e.stopPropagation()}
      style={{display:'flex',alignItems:'center',gap:5,flexWrap:'wrap',
              marginTop:3,paddingLeft:36}}>
      <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>TUL</span>
      <input type="text" inputMode="numeric" placeholder="—"
        title="Measured seconds the muscle was loaded for this phase"
        value={tBuf != null ? tBuf
               : (typeof phase.tulSec === 'number' ? String(phase.tulSec) : '')}
        onChange={e => { const raw = e.target.value; setTBuf(raw)
                         writeNum(raw, v => onChange('tulSec', v)) }}
        onBlur={() => setTBuf(null)}
        style={{...inputStyle,width:44,textAlign:'center',fontSize:11,padding:'4px 3px'}}/>
      <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>s</span>

      <span style={{fontFamily:'monospace',fontSize:13,color:C.readout,minWidth:42}}>
        {mmss(elapsed)}
      </span>
      <button style={{...btn(run,C.green),fontSize:9,padding:'4px 8px'}}
        onClick={() => setRun(!run)}>{run ? 'STOP' : 'START'}</button>
      {elapsed > 0 && (
        <button style={{...btn(false,C.amber),fontSize:9,padding:'4px 8px'}}
          title="Write the stopwatch reading into this phase's time under load"
          onClick={() => { setRun(false); onChange('tulSec', elapsed); setTBuf(null) }}>
          USE
        </button>
      )}
      {elapsed > 0 && (
        <button style={{...btn(false),fontSize:9,padding:'4px 8px'}}
          onClick={() => { setRun(false); setElapsed(0) }}>RESET</button>
      )}

      {showGap && (
        <>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginLeft:4}}
            title="Unloaded seconds BEFORE this phase - the band change, or a rest-pause interval. Never counted as time under load.">
            GAP
          </span>
          <input type="text" inputMode="numeric" placeholder="—"
            value={gBuf != null ? gBuf
                   : (typeof phase.gapSec === 'number' ? String(phase.gapSec) : '')}
            onChange={e => { const raw = e.target.value; setGBuf(raw)
                             writeNum(raw, v => onChange('gapSec', v)) }}
            onBlur={() => setGBuf(null)}
            style={{...inputStyle,width:40,textAlign:'center',fontSize:11,padding:'4px 3px'}}/>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>s</span>
        </>
      )}

      <span style={{fontFamily:'monospace',fontSize:9,color:basisCol,letterSpacing:'0.06em'}}>
        {t.sec == null ? 'NO TIME' : Math.round(t.sec) + 's ' + t.basis.toUpperCase()}
      </span>
      {act != null && std != null && (
        <span style={{fontFamily:'monospace',fontSize:9,
          color: flag === 'ok' ? C.green : C.amber}}
          title={`Measured ${Math.round(act*10)/10}s per rep against your ${std}s standard`}>
          {Math.round(act*10)/10}s/rep vs {std}s
          {flag === 'fast' ? ' FAST' : flag === 'slow' ? ' SLOW' : ''}
        </span>
      )}
      {t.sec == null && t.why && (
        <span style={{fontFamily:'monospace',fontSize:9,color:C.amber}} title={t.why}>
          ({t.why})
        </span>
      )}
    </div>
  )
}

/* MY BANDS as the App last held it. State, not localStorage: a signed-in user's
   list lives in Firestore and the local copy is not kept current. */
let _ownedBands = getLocalMyBands()
/* What + PHASE / DROP may step down to on RUN THE RACK. */
function rackOpts() {
  return { bands: BANDS, owned: _ownedBands, dumbbells: getLocalMyDumbbells() }
}
/* THE ALSO BOXES: a second, third and fourth intensifier on one set. Shown
   only once the first is chosen; the next empty box appears as each fills.
   Mirrors fitness_app.html. */
function AlsoPicker({ set, onPick }) {
  const list = RBTS_REPORTS.intensAll(set)
  if (!list.length) return null
  const slots = []
  for (let b = 1; b <= Math.min(RBTS_REPORTS.ALSO_MAX, list.length); b++) slots.push(b)
  return (
    <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginTop:6}}>
      <span style={{fontFamily:'monospace',fontSize:9,color:C.amber}}>ALSO</span>
      {slots.map(slot => {
        const cur = list[slot] || 'straight'
        return (
          <select key={slot} value={cur} title="Another intensifier used on this same set (optional)"
            onChange={e => onPick(slot, e.target.value)}
            style={{background:C.bgInput,color:cur==='straight'?C.textSec:C.amber,
              border:`1px solid ${cur==='straight'?'rgba(255,255,255,0.12)':C.amber+'66'}`,
              borderRadius:4,padding:'6px 4px',fontSize:10,fontFamily:'monospace',maxWidth:150}}>
            {INTENS_OPTS.filter(k => k==='straight' || k===cur || list.indexOf(k)<0)
              .map(k => <option key={k} value={k}>{k==='straight'?'— none —':intensLabel(k)}</option>)}
          </select>
        )
      })}
    </div>
  )
}
/* +P AND HOW FAR EACH ONE WENT. Takes a SET or a PHASE as `g`. Always drawn,
   whatever the reps box holds: partials with no full rep are a real result.
   One patch per change, so a caller writes it in one call. */
function PartialsBox({ g, amber, title, onPatch }) {
  const rom = RBTS_REPORTS.partialRomOf(g)
  return (
    <span style={{display:'inline-flex',alignItems:'center',gap:3,flexShrink:0}}>
      <span style={{fontFamily:'monospace',fontSize:10,color:amber?C.amber:C.textSec,marginLeft:6}}>{amber?'PARTIALS':'+P'}</span>
      <input type="number" min="0" max="99" value={g.partials==null?'':g.partials} placeholder="0" title={title}
        onChange={e=>{const v=e.target.value; onPatch({partials: v===''?undefined:Math.max(0,parseInt(v)||0)})}}
        style={{...inputStyle,width:34,textAlign:'center',padding:'6px 3px',fontSize:12}}/>
      <select value={rom||''} title="How much of the full range each partial covered (optional)"
        onChange={e=>onPatch({partialRom: e.target.value||undefined})}
        style={{background:C.bgInput,color:rom?C.text:C.textSec,
          border:'1px solid rgba(255,255,255,0.12)',borderRadius:4,padding:'6px 2px',fontSize:10,fontFamily:'monospace'}}>
        <option value="">ROM</option>
        {RBTS_REPORTS.PARTIAL_ROMS.map(r => <option key={r} value={r}>{r}</option>)}
      </select>
    </span>
  )
}
/* Is a partials technique among this set's choices? Amber label. */
const isPartialsSet = (s) => RBTS_REPORTS.hasIntens(s,'partials') || RBTS_REPORTS.hasIntens(s,'lengthened_partials')
/* THE WITH BOXES of a SUPERSET (one) or a TRISET (two). Optional: the label
   alone is a valid log. Opposing muscles are listed first -- Greg's general
   rule -- and nothing is forbidden. Mirrors fitness_app.html. */
function PartnerPicker({ exId, set, ids, onChange }) {
  const max = RBTS_REPORTS.setPartnerMax(set)
  if (!max) return null
  const chosen = RBTS_REPORTS.setPartners(set)
  const opts = RBTS_REPORTS.partnerOptions(exId, ids || [], set, x => exGroup(Number(x)))
  const nm = (x) => EXERCISE_NAMES[x] || ('#' + x)
  const boxes = []
  for (let b = 0; b < Math.min(max, chosen.length + 1); b++) boxes.push(b)
  return (
    <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginTop:6}}>
      <span style={{fontFamily:'monospace',fontSize:9,color:C.amber}}>WITH</span>
      {boxes.map(slot => {
        const free = (x) => chosen.indexOf(x) < 0 || chosen[slot] === x
        return (
          <select key={slot} value={chosen[slot] == null ? '' : String(chosen[slot])}
            title="The exercise you did back to back with this one (optional)"
            onChange={e => {
              const v = e.target.value
              onChange(RBTS_REPORTS.partnersAfter(set, slot, v === '' ? null : Number(v)))
            }}
            style={{background:C.bgInput,color:C.text,border:`1px solid ${C.amber}66`,
              borderRadius:4,padding:'6px 4px',fontSize:10,fontFamily:'monospace',maxWidth:200}}>
            <option value="">— choose (optional) —</option>
            {opts.opposing.filter(free).length > 0 && (
              <optgroup label="OPPOSING MUSCLE">
                {opts.opposing.filter(free).map(x => <option key={x} value={String(x)}>{nm(x)}</option>)}
              </optgroup>
            )}
            {opts.other.filter(free).length > 0 && (
              <optgroup label="OTHER EXERCISES">
                {opts.other.filter(free).map(x => <option key={x} value={String(x)}>{nm(x)}</option>)}
              </optgroup>
            )}
          </select>
        )
      })}
    </div>
  )
}

function LoggedExCard({ id, role, techKey, sessionIds, sets, onSetsChange, prevSets, progFlag, progSides, gearInv, gear, onGearChange, attachHeightIn, onAttachChange, opening, onOpeningChange, bandPath, onBandPathChange, pressSetup, onPressSetupChange, pressTravel, onPressTravelChange, benchRung, onBenchRungChange, loadStamp, entryDate, scheduledId = null, substituteCtx = null, onSubstitute = null }) {
  const [showPick, setShowPick] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const name  = EXERCISE_NAMES[id] || `Exercise #${id}`
  const group = exGroup(id)
  const tech  = techKey ? (TECHNIQUES[techKey] || '').split(' — ')[0] : null

  function addSet() {
    const last = sets[sets.length-1]
    const lb = last ? setBandsOf(last) : []
    const lr = last ? (Array.isArray(last.segments) ? 0 : (last.reps||0)) : 0
    /* rir is SEEDED, not left absent -- matching fitness_app.html's
       LoggedExCard.addSet, which has always done this. The PWA's did not, and
       from 2026-09-17 that stopped being cosmetic: the progression bar is now
       `reps >= thresh + rir`, and setRir folds an ABSENT rir to 0, which is the
       LOWEST bar there is. So a + SET on the phone was judged as though the set
       had been carried to failure, and the same workout could read READY here
       and not on the desktop.

       Seeding a real, visible, editable value makes the judgment run against
       something the user actually saw. LogPastSession's own addSet below is
       deliberately NOT changed -- the HTML app's equivalent does not seed
       either, and making only this one match is what restores parity rather
       than trading one divergence for another. */
    const n = {reps: lr, bands: [...lb],
               rir: (last && last.rir != null) ? last.rir : rirTargetNow()}
    /* Carry the fold with the stack it belongs to: a new set seeded from a
       doubled band that arrives marked SINGLED stamps a fraction of the real
       load, silently. */
    if (last && last.doubled) n.doubled = true
    /* THE IRON RIDES WITH THE STACK, like the fold above: a new set starts
       with the dumbbell in your hand, because that is EQUIPMENT SELECTION
       and typing reps is logging -- the OPPOSITE of the cadence fields
       below, deliberately. Read through setDumbbell, never off last.dbLb: a
       previous DROP set carries its iron on the PHASES, so a direct read
       returns undefined and the new set would silently start empty. */
    const ldb = last ? RBTS_REPORTS.setDumbbell(last) : null
    if (ldb) { n.dbLb = ldb.each; n.dbCount = ldb.count }
    /* A SEED SITE CARRIES NOTHING. Greg's ruling, 2026-11-08:
         "the cadence is on the set so a new set would start it's own
         cadence". A set with no cadenceSec of its own is not a set with no
         cadence -- cadenceOf resolves phase, then set, then PROFILE, so an
         unset one takes the profile standard, which IS its own cadence
         rather than the previous set's override. Copying the override
         forward would make a one-off slow set silently become the new
         default for everything seeded after it.
         tulSec and gapSec were never carried here and must not be: they are
         MEASUREMENTS of something that happened, and this set has not. */
    // Auto-alternate sides: after a Left set the next defaults to Right.
    const ls = last ? setSide(last) : null
    if (ls === 'L') n.side = 'R'; else if (ls === 'R') n.side = 'L'
    onSetsChange([...sets, n])
  }
  function removeSet(i) { onSetsChange(sets.filter((_,idx)=>idx!==i)) }
  function updateSet(i, field, val) {
    onSetsChange(sets.map((s,idx) => idx===i ? {...s,[field]:val} : s))
  }
  /* TWO FIELDS, ONE WRITE -- and the reason it has to be one write.
     `updateSet` and `updateSeg` each rebuild the whole array from the `sets`
     PROP and hand the result to `onSetsChange`, which takes an ARRAY and not
     a function. Two calls inside one handler therefore BOTH start from the
     same frozen render value, so the second silently discards the first.

     Every other control on this card writes exactly one field. The DUMBBELL
     row writes `dbLb` and `dbCount` together, which is why only it was
     broken: the weight was dropped on every keystroke, every spinner click
     and every owned-weight tap, AND on clear, so the box could neither fill
     in nor empty (Greg, 2026-11-19).

     THE HISTORY EDITOR WAS NEVER AFFECTED -- its `mapSet` takes a FUNCTION,
     so two calls there compose. That is exactly why this shipped: the rule
     cannot be left to the updater's shape. Any future control that writes
     two fields comes through here.

     `test_dumbbell_editor_write.cjs` pins the behaviour AND the one-call
     shape at all four editor sites, in both apps. */
  function updateSetFields(i, patch) {
    onSetsChange(sets.map((s,idx) => idx===i ? {...s,...patch} : s))
  }
  // ── Phase 2: intensifier + segmented-set editing ──
  const usesSeg = (s) => listUsesSeg(RBTS_REPORTS.intensAll(s))
  /* The synthesized phase carries the PHASE-level fields -- a simple set IS
     one phase. Mirrors RBTS_REPORTS.setSegments. */
  const segsOf  = (s) => { if (Array.isArray(s.segments)) return s.segments; const g = {bands:(s.bands||[]).slice(), reps:s.reps||0}; if (typeof s.tulSec === 'number') g.tulSec = s.tulSec; if (s.cadenceSec) g.cadenceSec = s.cadenceSec; if (s.dbLb > 0) { g.dbLb = s.dbLb; if (s.dbCount > 0) g.dbCount = s.dbCount }; return [g] }
  /* COLLAPSING A SEGMENTED SET IS ONE RULE AND IT LIVES IN THE ENGINE.
     RBTS_REPORTS.collapseSegments holds it, and all FOUR editors -- the
     TODAY card and the HISTORY editor in each app -- call it. Written out
     four times it was wrong in all four: the reps were summed and the bands
     taken from phase 0 while `tulSec` and `cadenceSec` were dropped on the
     floor, so a drop set timed at 42s and 26s lost a real 68s measurement
     the moment it went back to "none". See the engine's own comment for the
     three rules and for the stale-value half of the same defect.
     Mirrors fitness_app.html. */
  const applyCollapse = (n) => {
    const cl = RBTS_REPORTS.collapseSegments(n)
    n.bands = cl.bands; n.reps = cl.reps
    if (cl.tulSec != null) n.tulSec = cl.tulSec; else delete n.tulSec
    /* The iron follows the bands. null means "no dumbbell", applied by
       DELETING -- the contract tulSec's null has. */
    if (cl.dbLb != null) n.dbLb = cl.dbLb; else delete n.dbLb
    if (cl.dbCount != null) n.dbCount = cl.dbCount; else delete n.dbCount
    /* PHASE 0'S CADENCE ONLY WHERE THE SET HAS NONE. A set-level override is
       the lifter's own and a phase must not overwrite it. */
    if (cl.cadenceSec && !n.cadenceSec) n.cadenceSec = cl.cadenceSec
    /* Partials sum onto the set, the same DELETE-on-null contract. */
    if (cl.partials != null) n.partials = cl.partials; else delete n.partials
    if (cl.partialRom != null) n.partialRom = cl.partialRom; else delete n.partialRom
    delete n.segments
    return n
  }
  /* A DELETED MEASUREMENT IS A REAL LOSS OF DATA, so the collapse asks
     first -- the same window.confirm this app already puts in front of
     deleting a logged session and of a destructive import. It asks ONLY
     for a PARTIAL measurement: an all-timed set keeps the sum and an
     untimed one never had anything to lose. */
  const collapseOk = (s) => {
    if (!s || !Array.isArray(s.segments)) return true
    const cl = RBTS_REPORTS.collapseSegments(s)
    if (!cl.dropped) return true
    const BR = String.fromCharCode(10) + String.fromCharCode(10)
    return window.confirm(
      'This set has a time on some of its phases and not on others.' + BR +
      'A straight set carries ONE time for the whole set, so a part ' +
      'measurement cannot be kept: the ' + cl.droppedSec + 's already ' +
      'recorded on ' + cl.timedPhases + ' of ' + cl.phases + ' phases ' +
      'will be DELETED.' + BR +
      'Time the remaining phases first if you want to keep it.')
  }
  function changeIntens(i, k, slot) {
    const wantSegK = listUsesSeg(RBTS_REPORTS.intensAfter(sets[i], slot||0, k))
    if (!wantSegK && !collapseOk(sets[i])) return
    onSetsChange(sets.map((ss,idx) => {
      if (idx!==i) return ss
      const n = {...ss}
      /* The FIRST dropdown is slot 0; ALSO boxes are 1 and up. Clearing the
         first promotes the next, and one phased choice makes the row phases. */
      const list = RBTS_REPORTS.intensAfter(n, slot||0, k)
      const wantSeg = listUsesSeg(list)
      RBTS_REPORTS.applyIntens(n, list)
      if (wantSeg && !Array.isArray(n.segments)) {
        /* A simple set IS one phase, so tulSec/cadenceSec on the set are
           that phase's own figure. gapSec is not carried: nothing precedes
           a single phase. Mirrors RBTS_REPORTS.setSegments. */
        const g0 = {bands:(n.bands||[]).slice(), reps:n.reps||0}
        if (typeof n.tulSec === 'number') g0.tulSec = n.tulSec
        if (n.cadenceSec) g0.cadenceSec = n.cadenceSec
        /* PARTIALS MOVE TO PHASE 1, never copied: one home for one count. */
        if (n.partials > 0) { g0.partials = n.partials; if (n.partialRom) g0.partialRom = n.partialRom }
        /* THE IRON MOVES TOO (2026-11-29): it is phase-level, like the bands, and
           was left on the set where no reader of a segmented set looks. */
        if (n.dbLb > 0) { g0.dbLb = n.dbLb; if (n.dbCount > 0) g0.dbCount = n.dbCount }
        n.segments=[g0]; delete n.bands; delete n.reps
      /* THE TIME MOVES, IT IS NOT COPIED. Leaving n.tulSec in place gave
         the figure TWO homes: the phase was then edited while the set
         kept the old value, and collapsing the set later restored it --
         a figure three edits stale, wearing a MEASURED badge. One home
         for one measurement. cadenceSec goes with it for the same
         reason: it is a PHASE-level field, and setSegments reads it off
         the set only when there are no phases to read it from. */
        delete n.tulSec; delete n.cadenceSec
        delete n.partials; delete n.partialRom
        delete n.dbLb; delete n.dbCount
      } else if (!wantSeg && Array.isArray(n.segments)) {
        applyCollapse(n)
      }
      RBTS_REPORTS.prunePartners(n)
      return n
    }))
  }
  function updateSeg(i, segIdx, field, val) {
    onSetsChange(sets.map((ss,idx) => {
      if (idx!==i) return ss
      const n={...ss}; const segs=(n.segments||segsOf(ss)).map(g=>({...g}))
      segs[segIdx]={...segs[segIdx],[field]:val}; n.segments=segs; delete n.bands; delete n.reps; return n
    }))
  }
  /* The same two-fields-one-write rule, for a PHASE. See updateSetFields. */
  function updateSegFields(i, segIdx, patch) {
    onSetsChange(sets.map((ss,idx) => {
      if (idx!==i) return ss
      const n={...ss}; const segs=(n.segments||segsOf(ss)).map(g=>({...g}))
      segs[segIdx]={...segs[segIdx],...patch}; n.segments=segs; delete n.bands; delete n.reps; return n
    }))
  }
  function addSeg(i) {
    onSetsChange(sets.map((ss,idx) => {
      if (idx!==i) return ss
      const n={...ss}; const segs=(n.segments||segsOf(ss)).map(g=>({...g}))
      /* A SEED SITE CARRIES NOTHING. Greg's ruling, 2026-11-08:
         "the cadence is on the set so a new set would start it's own
         cadence". A set with no cadenceSec of its own is not a set with no
         cadence -- cadenceOf resolves phase, then set, then PROFILE, so an
         unset one takes the profile standard, which IS its own cadence
         rather than the previous set's override. Copying the override
         forward would make a one-off slow set silently become the new
         default for everything seeded after it.
         tulSec and gapSec were never carried here and must not be: they are
         MEASUREMENTS of something that happened, and this set has not. */
      /* ONE RULE, in the engine: copies the load, and on RUN THE RACK fills in
         the next lighter one. It carries no time, gap or cadence. */
      const ns=RBTS_REPORTS.nextPhase(n, rackOpts())
      segs.push(ns); n.segments=segs; delete n.bands; delete n.reps; return n
    }))
  }
  function removeSeg(i, segIdx) {
    onSetsChange(sets.map((ss,idx) => {
      if (idx!==i) return ss
      const n={...ss}; const segs=(n.segments||segsOf(ss)).filter((_,gi)=>gi!==segIdx)
      n.segments=segs; delete n.bands; delete n.reps; return n
    }))
  }
  /* The set the ATTACH AT picker describes: the first one that actually names
     a band. The saved stamp uses the HEAVIEST set (bestSetLoad) — the same set
     whenever the stack doesn't change mid-exercise, which is the normal case.
     Returns {} rather than null so callers need no second guard. */
  function refSet() {
    for (let i=0;i<sets.length;i++) { if (setBandsOf(sets[i]).length) return sets[i] }
    return {}
  }
  /* The fold changes the load on BOTH paths since 2026-08-03, so the
     SINGLED/DOUBLED button shows on every set that names a band -- not only on
     a belt rig, which is how it was gated while the fold was a belt-only
     quantity. A fold with no band is meaningless, so an empty set stays clean.
     `beltRig` is still computed: it selects the tooltip wording. */
  const beltRig = (() => {
    const g = gear || []
    if (!g.length) return false
    const inv = {}; (gearInv || []).forEach(x => { inv[x.id] = x })
    const gearOf = (gid) => inv[gid]
    return !!RBTS_REPORTS.beltPlateOf(g, gearOf) && RBTS_REPORTS.beltBeltPresent(g, gearOf)
  })()

  return (
    <div style={{
      background:C.bgInput,borderRadius:6,padding:'10px 12px',
      border:`1px solid ${techKey ? C.amber+'55' : 'rgba(255,255,255,0.06)'}`,
      display:'flex',flexDirection:'column',gap:6,
    }}>
      <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
        <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>#{id}</span>
        <span style={pill(group.color)}>{group.label}</span>
        {role && <span style={pill(C.readout)}>{role}</span>}
        {onSubstitute && (
          <button onClick={()=>setShowPick(!showPick)}
            title="Do a different exercise in this slot, today only"
            style={{...btn(showPick),fontSize:9,padding:'2px 8px',marginLeft:'auto'}}>
            {showPick ? 'CLOSE' : 'SUBSTITUTE'}
          </button>
        )}
      </div>
      <div style={{fontFamily:'monospace',fontSize:12,color:C.text,lineHeight:1.4}}>
        {name}<DumbbellTag id={id}/>
      </div>
      {scheduledId && (
        <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,letterSpacing:'0.08em',
          display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          <span>SUBSTITUTED FOR {EXERCISE_NAMES[scheduledId] || `#${scheduledId}`}</span>
          <button onClick={()=>{ onSubstitute(null); setShowPick(false); setShowAll(false) }}
            title="Put the scheduled exercise back"
            style={{...btn(false),fontSize:9,padding:'1px 7px'}}>REVERT</button>
        </div>
      )}
      {showPick && onSubstitute && substituteCtx && (() => {
        /* Candidates are always for the SCHEDULED exercise, never for whatever
           currently stands in for it -- otherwise a second swap re-keys against
           the wrong slot and drifts further from the program each time. */
        const base = scheduledId != null ? scheduledId : id
        const cand = RBTS_REPORTS.substituteCandidates(base, substituteCtx, { showAll })
        const nothing = !cand.sameGroupSameClass.length && !cand.sameGroup.length && !cand.other.length
        const row = exid => {
          const g = substituteCtx.groupOf(exid)
          return (
            <button key={exid}
              onClick={()=>{ onSubstitute(exid); setShowPick(false); setShowAll(false) }}
              style={{display:'flex',alignItems:'center',gap:6,width:'100%',
                background:C.bgPanel,border:`1px solid ${C.dimGray}55`,borderRadius:4,
                padding:'3px 6px',cursor:'pointer',textAlign:'left'}}>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.text,flex:1}}>
                {substituteCtx.nameOf(exid)}
              </span>
              <span style={pill(g ? g.color : C.dimGray)}>{g ? g.label : '?'}</span>
              <span style={pill(C.dimGray)}>{String(substituteCtx.classOf(exid)).toUpperCase()}</span>
            </button>
          )
        }
        const band = (label, ids) => ids.length ? (
          <div style={{marginTop:6}}>
            <span style={lbl}>{label}</span>
            <div style={{display:'flex',flexDirection:'column',gap:3,marginTop:3}}>{ids.map(row)}</div>
          </div>
        ) : null
        return (
          <div style={{border:`1px solid ${C.amber}55`,borderRadius:4,padding:8,
            maxHeight:260,overflowY:'auto'}}>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,lineHeight:1.5}}>
              Today only. The program keeps prescribing {substituteCtx.nameOf(base)}.
            </div>
            {band('SAME GROUP, SAME TYPE', cand.sameGroupSameClass)}
            {band('SAME GROUP', cand.sameGroup)}
            {band('EVERYTHING ELSE', cand.other)}
            {nothing && (
              <div style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginTop:6}}>
                Nothing else shares this muscle group.
              </div>
            )}
            {!showAll && (
              <button onClick={()=>setShowAll(true)}
                style={{...btn(false),fontSize:9,padding:'2px 8px',marginTop:8}}>
                SHOW ALL EXERCISES
              </button>
            )}
          </div>
        )
      })()}
      {tech && (
        <div style={{fontSize:10,fontFamily:'monospace',color:C.amber,
          background:`${C.amber}18`,border:`1px solid ${C.amber}44`,
          borderRadius:4,padding:'2px 6px'}}>
          ⚡ {tech}
          {RBTS_REPORTS.techCautionOf(techKey) && (
            <div style={{marginTop:4,paddingTop:4,borderTop:`1px solid ${C.amber}33`,lineHeight:1.5}}>
              CAUTION — {RBTS_REPORTS.techCautionOf(techKey)}
            </div>
          )}
        </div>
      )}
      {/* Exercise-level caution. Always visible, never behind a tap: the point
          is that it is read before the set, not looked up after. Sourced from
          the canonical module so both apps carry identical wording. */}
      {RBTS_REPORTS.exCautionOf(id) && (
        <div style={{fontFamily:'monospace',fontSize:10,lineHeight:1.5,color:C.red,
          background:'rgba(239,68,68,0.10)',border:`1px solid ${C.red}55`,
          borderRadius:4,padding:'5px 8px'}}>
          CAUTION — {RBTS_REPORTS.exCautionOf(id)}
        </div>
      )}
      <WatchDemoButton id={id}/>
      {prevSets && prevSets.length > 0 && (
        <div style={{
          fontFamily:'monospace',fontSize:10,lineHeight:1.6,
          color: progFlag ? C.amber : C.textSec,
          background: (progFlag ? C.amber : C.accent)+'11',
          border:`1px solid ${progFlag ? C.amber+'55' : C.accentDim+'44'}`,
          borderRadius:4,padding:'5px 8px',
        }}>
          {progFlag
            ? <span style={{color:C.amber,fontWeight:700}}>READY TO PROGRESS{progSides
                ? ' ('+[progSides.hasL ? 'L '+(progSides.L?'✓':'–') : null,
                        progSides.hasR ? 'R '+(progSides.R?'✓':'–') : null]
                    .filter(Boolean).join(' · ')+')'
                : ''} — last: </span>
            : <span style={{color:C.dimGray}}>LAST: </span>
          }
          {prevSets.map((s,i) => {
            const bNames = (setBandsOf(s)).map(bid => {
              const b = BANDS.find(x=>x.id===bid)
              return b ? `${b.brand.split(' ')[0]} ${b.color} ${b.model} (${b.res}lbs)` : '?'
            }).join(' + ')
            /* THE UNIT, not a bare "r" (fixed 2026-11-09) -- a hold logs
               SECONDS in this field. fitness_app.html's matching line has
               always branched; this one never did. */
            return <span key={i}>{setRepsOf(s)}{RBTS_REPORTS.isTimeBased(id)?'s':'r'}{partialsSfx(s)}{tulSfx(s,id)}{setSide(s)?' '+setSide(s):''}{setIntensifier(s)!=='straight'?' ⚡':''} [{bNames||'no band'}]{i<prevSets.length-1?', ':''}</span>
          })}
        </div>
      )}
      <div style={{borderTop:'1px solid rgba(255,255,255,0.07)',paddingTop:8}}>
        <span style={{...lbl,marginBottom:2}}>LOG SETS</span>
        <div style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginBottom:6}}>
          {/* progTargetRepsNow(), not PROG_TARGET_REPS: this line STATES the
              bar that progressionState judges on, so the two must not be read
              from different places. The ctx below was corrected first and this
              line stayed stale, which is how the second consumer was found --
              a proxy for a badge is not the badge. */}
          {/* A HOLD IS PRESCRIBED IN SECONDS (fixed 2026-11-09). This line had
              NO unit branch at all, so id 71 Banded Plank read
              "TARGET 8-12 REPS/SET - ALL SETS >=13 REPS" -- hold a plank for 8
              to 12 seconds, add a band at 13 -- while fitness_app.html has
              branched on isTimeBased since it was written and says 30s.
              Measured side by side in a browser on 2026-11-09.

              THE NECK GATE WAS ON THIS LINE AND THE UNITS WERE NOT, which is
              what made the miss plausible: noLoadSuggest already switched the
              tail of this very sentence. A gate inside one branch does not
              protect a branch added beside it.

              The hold branch deliberately does NOT consult noLoadSuggest. Ids
              181 and 182 are neck HOLDS and sit outside NO_LOAD_SUGGEST, so
              they are told to MOVE UP A BAND -- the wording this app already
              used for them, and fitness_app.html's wording exactly. Whether
              neck isometrics belong in that set is Greg's ruling, open in
              OPEN_two_questions_from_the_2026-11-09_browser_run.md. */}
          {RBTS_REPORTS.isTimeBased(id)
            ? `TIME-BASED — LOG SECONDS HELD · ALL SETS ≥${RBTS_REPORTS.threshOf(id)}s → MOVE UP A BAND`
            : <>TARGET {REP_RANGE[0]}–{REP_RANGE[1]} REPS/SET · ALL SETS ≥{progTargetRepsNow() + 1} REPS, +1 PER RIR → {RBTS_REPORTS.noLoadSuggest(id) ? 'ADD A REP OR HOLD IT LONGER' : 'MOVE UP A BAND'}</>}
        </div>
        <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:8}}>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>GEAR</span>
          <GearPicker inv={gearInv} selected={gear||[]} onChange={onGearChange||(()=>{})} exId={id}
            bands={setBandsOf(refSet())} doubled={!!refSet().doubled}
            oneSided={RBTS_REPORTS.setsOneSided ? RBTS_REPORTS.setsOneSided(sets) : false}
            attachHeightIn={attachHeightIn} onAttachChange={onAttachChange||(()=>{})}
            opening={opening} onOpeningChange={onOpeningChange||(()=>{})}
            bandPath={bandPath} onBandPathChange={onBandPathChange||(()=>{})}
            pressSetup={pressSetup} onPressSetupChange={onPressSetupChange||(()=>{})}
            pressTravel={pressTravel} onPressTravelChange={onPressTravelChange||(()=>{})}
            benchRung={benchRung} onBenchRungChange={onBenchRungChange||(()=>{})}/>
        </div>
        {sets.map((s,i) => {
          const seg = usesSeg(s)
          const segs = segsOf(s)
          const straight = isPlainSet(s)
          return (
            <div key={i} style={ straight
              ? {marginBottom:8,paddingBottom:2}
              : {border:`1px solid ${C.amber}33`,borderRadius:6,padding:'7px 8px',marginBottom:8,background:`${C.amber}08`} }>
              <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                <span style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,minWidth:20,flexShrink:0}}>S{i+1}</span>
                <span onClick={()=>updateSet(i,'side', nextSide(setSide(s)) || undefined)}
                  title="Which side this set worked — tap to cycle: — bilateral · L left · R right"
                  style={{fontFamily:'monospace',fontSize:10,fontWeight:700,cursor:'pointer',userSelect:'none',
                    color: setSide(s) ? C.readout : C.dimGray,
                    border:`1px solid ${setSide(s) ? C.readout+'66' : 'rgba(255,255,255,0.12)'}`,
                    borderRadius:4,padding:'5px 7px',flexShrink:0,minWidth:12,textAlign:'center'}}>
                  {setSide(s) || '—'}
                </span>
                <select value={setIntensifier(s)} title="Intensifier used on this set"
                  onChange={e=>changeIntens(i,e.target.value)}
                  style={{background:C.bgInput,
                    color:straight?C.dimGray:C.amber,
                    border:`1px solid ${straight?'rgba(255,255,255,0.12)':C.amber+'66'}`,
                    borderRadius:4,padding:'6px 4px',fontSize:10,fontFamily:'monospace',flexShrink:0,maxWidth:150}}>
                  {INTENS_OPTS.map(k => <option key={k} value={k}>{k==='straight'?'— none —':intensLabel(k)}</option>)}
                </select>
                <div style={{display:'flex',alignItems:'center',gap:3,flexShrink:0}}>
                  <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>RIR</span>
                  <input type="number" min="0" max="9"
                    value={s.rir==null?'':s.rir} placeholder={String(DEFAULT_RIR)}
                    title="Reps in reserve for the whole set — how many more you could have done. Pre-filled with your profile target; change it if the set actually went differently."
                    onChange={e=>{const v=e.target.value; updateSet(i,'rir', v===''?undefined:Math.max(0,parseInt(v)||0))}}
                    style={{...inputStyle,width:34,textAlign:'center',padding:'6px 3px',fontSize:12}}/>
                </div>
                {(setHasAnyBand(s) || !!s.doubled) && (
                  <button
                    onClick={()=>updateSet(i,'doubled', s.doubled ? undefined : true)}
                    title={'DOUBLED = the whole stack is folded over on itself. This is a '
                      + 'SEPARATE axis from how many bands you logged: two of the same band '
                      + 'side by side is a count of 2 on the band tag, not a fold. Folding '
                      + 'halves the free length at the same range of motion, so it is a big '
                      + 'jump -- see the EFFECTIVE figure, not the band ratings.'
                      + (beltRig ? " On this belt rig it also halves the loop's rest length." : '')}
                    style={{...btn(!!s.doubled),fontSize:9,padding:'5px 7px',flexShrink:0}}>
                    {s.doubled ? 'DOUBLED' : 'SINGLED'}
                  </button>
                )}
                <span style={{flex:1}}></span>
                {sets.length > 1 && (
                  <button style={{...btn(false,C.red),fontSize:11,padding:'6px 10px',flexShrink:0}}
                    onClick={()=>removeSet(i)}>✕</button>
                )}
              </div>
              <AlsoPicker set={s} onPick={(slot,k) => changeIntens(i, k, slot)}/>
              <PartnerPicker exId={id} set={s} ids={sessionIds}
                onChange={v=>updateSet(i,'partners',v)}/>
              {seg ? (
                <div style={{display:'flex',flexDirection:'column',gap:5,marginTop:6}}>
                  {segs.map((g,gi) => (
                    <div key={gi} style={{display:'flex',flexDirection:'column',gap:0}}>
                     <div style={{display:'flex',alignItems:'flex-start',gap:6,flexWrap:'wrap'}}>
                      <span style={{fontFamily:'monospace',fontSize:10,color:C.amber,minWidth:30,paddingTop:9,flexShrink:0}}
                        title="Resistance phase / drop">▼{gi+1}</span>
                      <div style={{flex:1,minWidth:150}}>
                        <SetLoadInputs exId={id} phase={g} doubled={!!s.doubled}
                          onBands={v=>updateSeg(i,gi,'bands',v)}
                          onDumbbell={v=>{
                            updateSegFields(i,gi,{dbLb:v.each,
                              dbCount:v.each === undefined ? undefined : v.count})
                          }}/>
                      </div>
                      <div style={{display:'flex',alignItems:'center',gap:2,flexShrink:0}}>
                        <button style={{...btn(false),padding:'6px 11px',fontSize:14}}
                          onClick={()=>updateSeg(i,gi,'reps',Math.max(0,(g.reps||0)-1))}>−</button>
                        <input type="number" min="0" max="999" value={g.reps||''} placeholder="0"
                          onChange={e=>updateSeg(i,gi,'reps',Math.max(0,parseInt(e.target.value)||0))}
                          style={{...inputStyle,width:46,textAlign:'center',padding:'6px 4px',fontSize:13}}/>
                        <button style={{...btn(false),padding:'6px 11px',fontSize:14}}
                          onClick={()=>updateSeg(i,gi,'reps',(g.reps||0)+1)}>+</button>
                        <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginLeft:2}}>reps</span>
                        <PartialsBox g={g} amber={isPartialsSet(s)}
                          title="Partial reps in this phase, after its full reps or on their own (blank = none)"
                          onPatch={pt => updateSegFields(i,gi,pt)}/>
                      </div>
                      {segs.length > 1 && (
                        <button style={{...btn(false,C.red),fontSize:11,padding:'6px 10px',flexShrink:0}}
                          onClick={()=>removeSeg(i,gi)}>✕</button>
                      )}
                     </div>
                     <PhaseTime phase={g} set={s} showGap={gi > 0} exId={id}
                       onChange={(f,v) => updateSeg(i,gi,f,v)}/>
                    </div>
                  ))}
                  <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                    <button style={{...btn(false,C.amber),fontSize:10,padding:'5px 10px'}}
                      onClick={()=>addSeg(i)}>+ PHASE / DROP</button>
                    <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>
                      {segs.reduce((a,g)=>a+(g.reps||0),0)} total reps · one RIR for the whole set
                    </span>
                    {/* A set logged before 2026-11-29 holds ONE count for the whole set. */}
                    {s.partials != null && <PartialsBox g={s} amber={isPartialsSet(s)}
                      title="Partial reps at the end of the whole set (blank = none)"
                      onPatch={pt => updateSetFields(i,pt)}/>}
                  </div>
                </div>
              ) : (
                <div style={{display:'flex',flexDirection:'column',gap:0,marginTop:6}}>
                 <div style={{display:'flex',alignItems:'flex-start',gap:6,flexWrap:'wrap'}}>
                  <div style={{flex:1,minWidth:160}}>
                    <SetLoadInputs exId={id} phase={s} doubled={!!s.doubled}
                      onBands={v=>updateSet(i,'bands',v)}
                      onDumbbell={v=>{
                        updateSetFields(i,{dbLb:v.each,
                          dbCount:v.each === undefined ? undefined : v.count})
                      }}/>
                  </div>
                  <div style={{display:'flex',alignItems:'center',gap:2,flexShrink:0}}>
                    <button style={{...btn(false),padding:'6px 11px',fontSize:14}}
                      onClick={()=>updateSet(i,'reps',Math.max(0,(s.reps||0)-1))}>−</button>
                    <input type="number" min="0" max="999" value={s.reps||''} placeholder="0"
                      onChange={e=>updateSet(i,'reps',Math.max(0,parseInt(e.target.value)||0))}
                      style={{...inputStyle,width:46,textAlign:'center',padding:'6px 4px',fontSize:13}}/>
                    <button style={{...btn(false),padding:'6px 11px',fontSize:14}}
                      onClick={()=>updateSet(i,'reps',(s.reps||0)+1)}>+</button>
                    <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginLeft:2}}>reps</span>
                    <PartialsBox g={s} amber={isPartialsSet(s)}
                      title="Partial reps done after the full-ROM reps, or on their own when no full rep was possible (blank = none)"
                      onPatch={pt => updateSetFields(i,pt)}/>
                  </div>
                 </div>
                 <PhaseTime phase={s} set={s} showGap={false} exId={id}
                   onChange={(f,v) => updateSet(i,f,v)}/>
                </div>
              )}
            </div>
          )
        })}
        <button style={{...btn(false,C.green),fontSize:11,padding:'6px 12px'}} onClick={addSet}>+ SET</button>
      </div>
      {(() => {
        // The card can hold sets on different bands (e.g. a lighter warm-up
        // set before the working sets). bestSetLoad picks the HEAVIEST set --
        // the same selection stampLoad uses to decide what this exercise's
        // load means at save time -- rather than merging bands across sets
        // into a stack nobody actually wore. Display only: stampLoad (called
        // at save) is the only thing that persists a `load` value.
        //
        // The attach height goes in as the fourth argument (a BARE NUMBER —
        // stampLoad's fourth is a MAP, effectiveLoad's is an options object)
        // or the card would show a RATED figure while the save stamped a
        // belt-path one, and the two would silently disagree.
        //
        // `id` goes in as the fifth argument (exId) -- bestSetLoad needs it to
        // resolve a per-exercise PLATE_GRIP_DEFAULT. Without it this live card
        // recomputed range-of-motion-blind while the saved stamp (stampLoad,
        // which always passes exId) did not, so the number on screen
        // mid-workout could silently disagree with what got saved.
        const e = RBTS_REPORTS.bestSetLoad(
          makeReportCtx({ log: [], gear: gearInv, myBands: [] }), sets, gear || [], attachHeightIn, id, opening, bandPath, pressSetup, pressTravel)
        if (!e || e.lb == null) return null
        // The chip is not decoration: RATED is a vendor midpoint at an
        // unstated stretch, MODELED is a curve fit evaluated at a gear-derived
        // stretch, and only MEASURED reflects real gauge readings. Showing a
        // number without this would invite reading a vendor guess as fact.
        const PROV_COLOR = { MEASURED: C.green, MODELED: '#7ecfff', RATED: C.dimGray }
        // The fold migration never rewrites a frozen stamp -- it only marks
        // `era: 'pre-fold'` on stamps whose bands it changed. The EFFECTIVE
        // readout above always recomputes under the CURRENT fold model, so a
        // migrated set can show a number that silently disagrees with what
        // was actually saved. Surface the stamp so that disagreement is
        // never invisible. Nothing here reads or writes the stamp otherwise.
        const preFoldLb = (loadStamp && loadStamp.era === 'pre-fold' && loadStamp.lb != null) ? loadStamp.lb : null
        // stampPredatesPlateGeom needs a gearOf lookup over the FULL inventory
        // (gearInv), not just this exercise's selected ids (gear).
        const invById = {}; (gearInv || []).forEach(g => { invById[g.id] = g })
        const gearOf = gid => invById[gid]
        return (
          <div>
            <div style={{display:'flex',alignItems:'baseline',gap:6,marginTop:4,flexWrap:'wrap'}}>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>
                EFFECTIVE {e.lb.toFixed(1)} lb
              </span>
              <span style={{...pill(PROV_COLOR[e.provenance] || C.dimGray), fontSize:9}}
                title={e.basis || ''}>
                {e.provenance}
              </span>
              {/* The stretch is shown beside the number on purpose: an
                  unauditable load is how `seriesIn: 40` survived for months.
                  `doubled` moved OUT of the belt-path branch on 2026-08-04,
                  matching fitness_app.html. The fold has changed the load on
                  both paths since 2026-08-03, so a non-belt doubled set was
                  showing a folded number with nothing on screen saying so --
                  and so were `below rated span` / `above rated span`. */}
              {(e.attachHeightIn != null || e.doubled) && (
                <span style={{fontFamily:'monospace',fontSize:9,color:C.textSec}}>
                  {e.attachHeightIn != null ? ` · ${Math.round(e.stretchIn*10)/10}" stretch` : ''}
                  {e.doubled ? ' · doubled' : ''}
                  {e.belowRated ? ' · below rated span' : ''}
                  {e.aboveRated ? ' · above rated span' : ''}
                </span>
              )}
            </div>
            {/* The figure is a PEAK, not an average across the rep -- the
                omission that let a perceived average across 20 reps get
                compared against a computed peak and read as an overshoot.
                romBlind marks a figure the reference-strain path computed
                with no knowledge of the actual range of motion (it holds
                path length at twice the band's rest length always -- see
                OPEN_load_model_limitations.md). */}
            <div style={{fontSize:9,color:C.dimGray}}>
              peak, at the hardest point of the rep
              {e.romBlind ? ' — computed without a range of motion' : ''}
            </div>
            {RBTS_REPORTS.stampPredatesPlateGeom(entryDate, gear, gearOf, id) && (
              <div style={{fontSize:9,color:C.amber}}>
                stamped before the plate-geometry fix
              </div>
            )}
            {preFoldLb != null && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginTop:2}}
                title="This set was logged when a folded band was recorded as two separate bands. The stamp is frozen at what the app believed that day; the figure above is what the current model computes.">
                stamped {preFoldLb.toFixed(1)} lb before the fold fix
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// LOGGED SESSION VIEW
// ─────────────────────────────────────────────────────────────────────────────
function LoggedSessionView({ prog, sKey, week, exercises, onExercisesChange, todayDate, log, focusLabel, gearInv, gear, onGearChange, attach, onAttachChange, opening, onOpeningChange, bandPath, onBandPathChange, pressSetup, onPressSetupChange, pressTravel, onPressTravelChange, benchRung, onBenchRungChange, subs: subsProp, onSubsChange: onSubsChangeProp }) {
  /* Defaulted in the body, not the signature: several parity assertions match
     these signatures with [^}]*, which a `= {}` default silently breaks. */
  const subs = subsProp || {}
  const onSubsChange = onSubsChangeProp || function(){}
  const session  = getSessionEx(prog, sKey)   // P3: native or derived
  const focus    = getSessionFocus(prog, sKey)
  const isDeload = isDeloadSession(prog, week, sKey)
  const techMap  = getTechMap(prog, week, sKey)

  const [showAdd, setShowAdd] = useState(false)
  const [addSrch, setAddSrch] = useState('')
  /* seedRows needs RESOLVED inventory items — the per-exercise gear map stores
     ids alone, which carry no `type`, and the type is what says handles from a
     bar. Same index LoggedExCard builds at line ~2038. */
  const gearInvById = {}; (gearInv || []).forEach(g => { gearInvById[g.id] = g })
  const gearItemsFor = (id) =>
    ((gear || {})[String(id)] || []).map(k => gearInvById[k]).filter(Boolean)
  /* A prescribed exercise has no stored sets until it is edited, so its seed
     re-runs every render and picking gear reshapes the card live. An ad-hoc
     added one DOES have stored sets — the write is what makes the card appear
     — so re-derive it too while it is still blank. Once a rep is typed
     rowsUntouched goes false and the stored sets come back unchanged, which is
     why a gear change can never disturb logged data. */
  /* Reshape the card when the gear says the sidedness changed -- but only
     while nothing is LOGGED, and carrying the picked bands across. A band is
     equipment selection, not logged work: requiring empty bands here made the
     feature unreachable, because picking a band is the first thing anyone
     does on a card (Greg, in the browser, 2026-09-01). Reps, partials,
     segments, a tapped side chip, a + SET, a removed set or a per-set flag all
     make seedState return null and the stored rows are returned untouched
     forever after -- which is why a gear change can never disturb logged work.
     The want !== have test matters: reshaping when the shape is already right
     would rebuild the rows every render and collapse per-side band choices. */
  function getOrInit(id) {
    const seed = (carryBands) => initSets(id, progDefaultSets(prog), gearItemsFor(id), carryBands)
    const stored = exercises[id]
    if (!stored) return seed()
    /* NOT gated on isGearConditional. That gate was here for "minimal blast
       radius" and it was the bug Greg hit on 2026-09-01: exercise 63 Pallof
       Press is on the UNCONDITIONAL list, so it exited here and a card already
       sitting in the draft from before the rule changed could never pick up
       L/R. Every id is considered; an exercise whose wanted sidedness already
       matches its shape falls through untouched two lines below, which is
       every ordinary bilateral lift. */
    const have = RBTS_REPORTS.seedState(stored, progDefaultSets(prog))
    if (!have) return stored
    const want = RBTS_REPORTS.isUnilateral(id, gearItemsFor(id)) ? 'sided' : 'bilateral'
    if (want === have) return stored
    return seed(RBTS_REPORTS.seedBandsOf(stored))
  }
  function updateEx(id, sets) { onExercisesChange({...exercises, [id]:sets}) }
  function addEx(id) {
    const key = String(id)
    if (exercises && exercises[key]) { setShowAdd(false); setAddSrch(''); return }
    onExercisesChange({...exercises, [key]:initSets(id, progDefaultSets(prog), gearItemsFor(id))})
    setShowAdd(false); setAddSrch('')
  }
  function removeEx(id) {
    const next = {...exercises}; delete next[String(id)]; onExercisesChange(next)
    // Keep the per-exercise gear map scoped to exercises that are actually logged.
    if (gear && gear[String(id)] && onGearChange) {
      const g = {...gear}; delete g[String(id)]; onGearChange(g)
    }
    // Same for the belt attachment height — same shape, same lifecycle.
    if (attach && attach[String(id)] != null && onAttachChange) {
      const a = {...attach}; delete a[String(id)]; onAttachChange(a)
    }
    // And the adjustable-gear opening.
    if (opening && opening[String(id)] != null && onOpeningChange) {
      const o = {...opening}; delete o[String(id)]; onOpeningChange(o)
    }
    // And the footplate band path.
    if (bandPath && bandPath[String(id)] != null && onBandPathChange) {
      const b = {...bandPath}; delete b[String(id)]; onBandPathChange(b)
    }
    // And the press setup.
    if (pressSetup && pressSetup[String(id)] != null && onPressSetupChange) {
      const p = {...pressSetup}; delete p[String(id)]; onPressSetupChange(p)
    }
    // And the taped band run.
    if (pressTravel && pressTravel[String(id)] != null && onPressTravelChange) {
      const t = {...pressTravel}; delete t[String(id)]; onPressTravelChange(t)
    }
    /* And the bench rung. AN ORPHAN IS NOT INERT even though this one prices
       NOTHING: a saved entry would name a rung for a lift the session no longer
       contains, and the printed history would read it. On 2026-10-21 three maps
       were each found orphaned here, each excused by the others' asymmetry; "it
       does not price" is that excuse in a new coat. */
    if (benchRung && benchRung[String(id)] != null && onBenchRungChange) {
      const br = {...benchRung}; delete br[String(id)]; onBenchRungChange(br)
    }
  }
  function updateExGear(id, ids) {
    if (onGearChange) onGearChange({...(gear||{}), [String(id)]: ids})
  }
  /* Belt attachment height per exercise id — one value per exercise, not per
     set (the band and the doubling change set to set; where the belt hooks
     does not). undefined removes the key rather than storing a hole. */
  function updateAttach(id, h) {
    if (!onAttachChange) return
    const next = {...(attach||{})}
    if (h == null) delete next[String(id)]; else next[String(id)] = h
    onAttachChange(next)
  }
  /* Which stamped position an adjustable item is hooked at — same shape and
     lifecycle as the attach map above. */
  function updateOpening(id, n) {
    if (!onOpeningChange) return
    const next = {...(opening||{})}
    if (n == null) delete next[String(id)]; else next[String(id)] = n
    onOpeningChange(next)
  }
  /* The footplate band path, same shape. The guard is a non-empty STRING, not
     isFinite: a path key is a string and isFinite('len') is false, so copying
     the opening's guard would drop every path silently. */
  function updateBandPath(id, k) {
    if (!onBandPathChange) return
    const next = {...(bandPath||{})}
    if (typeof k !== 'string' || !k) delete next[String(id)]; else next[String(id)] = k
    onBandPathChange(next)
  }
  /* The press setup, same shape and same non-empty-STRING guard as the band
     path above. */
  function updatePressSetup(id, k) {
    if (!onPressSetupChange) return
    const next = {...(pressSetup||{})}
    if (typeof k !== 'string' || !k) delete next[String(id)]; else next[String(id)] = k
    onPressSetupChange(next)
  }
  /* The taped band run, same shape -- finitePos in spirit: a number greater
     than zero. NOT isFinite, which accepts null, '' and '55'; and NOT the
     non-empty STRING test updatePressSetup uses above, because this value is
     a NUMBER. Copying either neighbouring guard would be the bug. */
  function updatePressTravel(id, v) {
    if (!onPressTravelChange) return
    const next = {...(pressTravel||{})}
    if (typeof v !== 'number' || !isFinite(v) || v <= 0) delete next[String(id)]; else next[String(id)] = v
    onPressTravelChange(next)
  }
  /* A RUNG IS GUARDED BY A STRICT MATCH against the rungs this bench OFFERS,
     never isFinite and never truthiness: rungs are 1-based so a 0 is never
     valid, and isFinite('3') is true. The caller passes the very list it drew
     the buttons from, so the picker and the store cannot disagree about what is
     offerable -- the 2026-08-14 / 2026-09-07 picker-vs-engine defect class.

     The press fields move with the rung, through the one shared rule. */
  function updateBenchRung(id, v, rungs, inches) {
    if (onBenchRungChange) {
      const next = {...(benchRung||{})}
      if (!RBTS_REPORTS.benchRungValid(v, rungs)) delete next[String(id)]; else next[String(id)] = v
      onBenchRungChange(next)
    }
    const pf = benchRungPressFields(Number(id), v, inches)
    if (pf) { updatePressSetup(id, pf.setup); updatePressTravel(id, pf.travel) }
  }

  function getPrevSets(exerciseId) {
    const found = log
      .filter(e => e.exercises && e.exercises[exerciseId] && e.date < todayDate)
      .sort((a,b) => b.date.localeCompare(a.date))
    return found[0] ? found[0].exercises[exerciseId] : null
  }
  /* The frozen stamp for TODAY'S already-saved entry, keyed by exercise id --
     computed once per render, not once per card. `log` already arrives as a
     prop here, so there's no storage to reach for. Only an entry that was
     already saved (same date + session) carries one; a fresh, unsaved
     session has none, and LoggedExCard degrades that to "render nothing". */
  const savedLoad = (log.find(e => e && e.date === todayDate && e.session === sKey) || {}).load || {}
  /* Recording a substitution MOVES NOTHING: sets, gear, attach, opening and
     band path already logged against the scheduled exercise stay keyed to it,
     so REVERT brings it back intact. */
  function setSub(schedId, perfId) {
    const next = { ...subs }
    if (perfId == null || String(perfId) === String(schedId)) delete next[String(schedId)]
    else next[String(schedId)] = Number(perfId)
    onSubsChange(next)
  }
  /* The lookups substituteCandidates needs, built once per render. */
  const subCtx = {
    allExerciseIds: () => Object.keys(EXERCISE_NAMES).map(Number),
    groupOf: exid => exGroup(Number(exid)),
    classOf: exid => exClass(Number(exid)),
    nameOf:  exid => EXERCISE_NAMES[exid] || `Exercise #${exid}`,
  }
  function renderCard(slot, id, role) {
    /* schedId is what the PROGRAM prescribes; effId is what is actually being
       done. Everything downstream uses effId because it all describes the
       performed lift. Only the header uses schedId. */
    const schedId = Number(id)
    const effId = subs[String(schedId)] != null ? Number(subs[String(schedId)]) : schedId
    const prev = getPrevSets(String(effId))
    // Progression flag lives in RBTS_REPORTS.progressionState so the in-workout
    // card, the printed setup sheet and the HTML app all agree. Same rules:
    // double progression, RIR gate, independent L/R sides, deload entries and
    // drop sets excluded.
    // NOTE: this also FIXES a PWA-only bug. The previous inline version applied
    // PROG_TARGET_REPS to every exercise, so a time-based hold (plank, carry)
    // flagged READY at 12 seconds; the module applies the 30-second threshold to
    // those six ids, matching fitness_app.html.
    const ps = RBTS_REPORTS.progressionState(
      makeReportCtx({ log, gear: gearInv, myBands: [] }), effId, todayDate)
    const progSides = ps.sides
    const progFlag  = ps.ready
    const stalled   = ps.stalled
    return (
      <LoggedExCard key={slot} id={effId} role={role} sessionIds={sessionIds}
        techKey={techMap[slot]||null}
        sets={getOrInit(effId)} onSetsChange={s=>updateEx(effId,s)}
        prevSets={prev} progFlag={progFlag} progSides={progSides} stalled={stalled}
        gearInv={gearInv} gear={(gear||{})[String(effId)]||[]}
        onGearChange={ids=>updateExGear(effId,ids)}
        attachHeightIn={(attach||{})[String(effId)]}
        onAttachChange={h=>updateAttach(effId,h)}
        opening={(opening||{})[String(effId)]}
        bandPath={(bandPath||{})[String(effId)]}
        onBandPathChange={k=>updateBandPath(effId,k)}
        pressSetup={(pressSetup||{})[String(effId)]}
        onPressSetupChange={k=>updatePressSetup(effId,k)}
        benchRung={(benchRung||{})[String(effId)]}
        onBenchRungChange={(v,inches,rungs)=>updateBenchRung(effId,v,rungs,inches)}
        pressTravel={(pressTravel||{})[String(effId)]}
        onPressTravelChange={v=>updatePressTravel(effId,v)}
        onOpeningChange={n=>updateOpening(effId,n)}
        entryDate={todayDate}
        loadStamp={savedLoad[String(effId)]}
        scheduledId={effId === schedId ? null : schedId}
        substituteCtx={subCtx}
        onSubstitute={newId => setSub(schedId, newId)}/>
    )
  }

  const prescribedIds = {}
  Object.values(session.primary).forEach(id => { prescribedIds[String(id)] = true })
  Object.values(session.accessories).forEach(id => { prescribedIds[String(id)] = true })
  /* A substitute's sets are keyed by the PERFORMED id, which is not one of the
     program's slots -- without this it renders TWICE, once in its slot and
     again under ADDED EXERCISES. Conditional on the SCHEDULED id being
     prescribed this session, so a stale key cannot suppress a real addition. */
  Object.keys(subs).forEach(schedId => {
    if (prescribedIds[schedId]) prescribedIds[String(subs[schedId])] = true
  })
  const extraIds = Object.keys(exercises||{}).filter(id => !prescribedIds[id])
  const sessionIds = [...Object.values(session.primary), ...Object.values(session.accessories)]
    .map(b => subs[String(b)] != null ? Number(subs[String(b)]) : Number(b))
    .concat(extraIds.map(Number))
  let srchResults = []
  if (addSrch.trim()) {
    const q = addSrch.toLowerCase()
    srchResults = Object.entries(EXERCISE_NAMES)
      .filter(e => String(e[1]).toLowerCase().indexOf(q) >= 0)
      .map(e => parseInt(e[0])).slice(0,12)
  }
  function renderExtra(id) {
    const prev = getPrevSets(String(id))
    return (
      <div key={'x'+id} style={{position:'relative'}}>
        <button onClick={()=>removeEx(id)} title="Remove exercise"
          style={{position:'absolute',top:4,right:4,zIndex:2,background:C.bgPanel,
            color:C.amber,border:`1px solid ${C.amber}66`,borderRadius:4,
            fontSize:11,lineHeight:1,cursor:'pointer',padding:'2px 6px'}}>✕</button>
        <LoggedExCard id={id} role={'added'} techKey={null} sessionIds={sessionIds}
          sets={getOrInit(id)} onSetsChange={s=>updateEx(id,s)}
          prevSets={prev} progFlag={false}
          gearInv={gearInv} gear={(gear||{})[String(id)]||[]}
          onGearChange={ids=>updateExGear(id,ids)}
          attachHeightIn={(attach||{})[String(id)]}
          onAttachChange={h=>updateAttach(id,h)}
          opening={(opening||{})[String(id)]}
          bandPath={(bandPath||{})[String(id)]}
          onBandPathChange={k=>updateBandPath(id,k)}
          pressSetup={(pressSetup||{})[String(id)]}
          onPressSetupChange={k=>updatePressSetup(id,k)}
          benchRung={(benchRung||{})[String(id)]}
          onBenchRungChange={(v,inches,rungs)=>updateBenchRung(id,v,rungs,inches)}
          pressTravel={(pressTravel||{})[String(id)]}
          onPressTravelChange={v=>updatePressTravel(id,v)}
          onOpeningChange={n=>updateOpening(id,n)}
          entryDate={todayDate}
          loadStamp={savedLoad[String(id)]}/>
      </div>
    )
  }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <span style={{fontFamily:'monospace',fontSize:22,fontWeight:700,
          color:focus.color,textShadow:`0 0 12px ${focus.color}66`}}>{sKey}</span>
        <span style={{fontFamily:'monospace',fontSize:13,color:focus.color,
          letterSpacing:'0.12em'}}>{focus.label}</span>
        {focusLabel && <span style={pill(C.readout)}>FOCUS: {String(focusLabel).toUpperCase()}</span>}
        {isDeload && <span style={pill(C.deload)}>DELOAD 50%</span>}
      </div>
      <div>
        <span style={lbl}>PRIMARY</span>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          {Object.entries(session.primary).map(([slot,id]) => renderCard(slot,id,SLOT_LABELS[slot]))}
        </div>
      </div>
      <div>
        <span style={lbl}>ACCESSORIES</span>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))',gap:8}}>
          {orderSlotsByFocus(session.accessories, focusMuscleOf(focusLabel)).map(([slot,id]) => renderCard(slot,id,null))}
        </div>
      </div>
      {extraIds.length > 0 && (
        <div>
          <span style={lbl}>ADDED EXERCISES</span>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))',gap:8}}>
            {extraIds.map(id => renderExtra(id))}
          </div>
        </div>
      )}
      <div>
        <button style={{...btn(showAdd,C.green),fontSize:9,padding:'3px 10px'}}
          onClick={()=>setShowAdd(v=>!v)}>+ ADD EXERCISE TO THIS SESSION</button>
        {showAdd && (
          <div style={{background:C.bgInput,borderRadius:6,padding:10,marginTop:8,border:`1px solid ${C.accentDim}`}}>
            <input value={addSrch} onChange={e=>setAddSrch(e.target.value)}
              placeholder="Search by name, muscle group..."
              style={{...inputStyle,width:'100%',marginBottom:6,boxSizing:'border-box'}}/>
            <div style={{maxHeight:200,overflow:'auto'}}>
              {srchResults.map(id => {
                const grp = exGroup(id)
                const already = !!(exercises && exercises[String(id)])
                return (
                  <div key={id} onClick={()=>addEx(id)}
                    style={{display:'flex',alignItems:'center',gap:8,padding:'5px 7px',
                      borderRadius:4,cursor:'pointer',marginBottom:2,
                      background:already?`${C.accent}18`:'transparent',
                      border:`1px solid ${already?C.accent+'44':'transparent'}`}}>
                    <span style={pill(grp.color)}>{grp.label}</span>
                    <span style={{fontFamily:'monospace',fontSize:11,color:C.text,flex:1}}>#{id} {EXERCISE_NAMES[id]||id}<DumbbellTag id={id}/></span>
                    {already
                      ? <span style={{color:C.green,fontSize:10}}>✓ added</span>
                      : <span style={{color:C.dimGray,fontSize:10}}>tap to add</span>}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
      {isDeload && (
        <div style={{...widget,border:'1px solid rgba(168,85,247,0.3)'}}>
          <span style={lbl}>DELOAD PROTOCOL</span>
          <p style={{fontFamily:'monospace',fontSize:12,color:C.textSec,margin:0,lineHeight:1.7}}>
            {deloadProtocolText(prog)}
          </p>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// STRENGTH MONITOR — estimated-load + volume tracking
// ─────────────────────────────────────────────────────────────────────────────
let _BAND_RES = null, _BAND_RES_N = -1
// ── Reports: ctx seam + print / markdown / clipboard output ───────────────
// Mirrors fitness_app.html's plumbing. Data arrives as arguments because the
// PWA holds log / gear / myBands in App state rather than reading localStorage.
function makeReportCtx({ log, gear, myBands }) {
  const gearList = gear || []
  const bands = myBands || []
  return {
    log: log || [],
    programs: PROGRAMS,
    /* Profile-driven progression targets, NOT the module's fallbacks.
       progTargetRepsNow(), not PROG_TARGET_REPS -- read LIVE so a cloud
       profile adopt reaches READY / STALLED without a reload. This is the
       field progressionState actually reads; see the comment above
       progTargetRepsNow. */
    progressReps: progTargetRepsNow(),
    // rirTargetNow(), not RIR_TARGET -- read live so a RIR control edit
    // reaches READY / STALLED without a reload. See the 2026-09-17 comment
    // above rirTargetNow's definition.
    /* KEPT, and UNREAD by the module since 2026-09-17. The sliding bar reads
       each set's OWN logged rir, so nothing in rbts_reports.js consults this
       any more. It stays on the ctx because it is the profile's aim, it costs
       one property, and a reader that wants to PRINT the target should find
       it here rather than reach for a global. Do not mistake it for live
       wiring. */
    rirTarget: rirTargetNow(),
    /* "standard" (weekly set landmarks apply) | "hit" (one set to failure —
       landmarks withheld, balance judged on prescribed share). Mirrors
       fitness_app.html; set there, read here. */
    volumeModel: TRAINING_STYLE.volumeModel,
    /* The one-rep-max equation, as a KEY STRING. Not to be confused with
       RBTS_REPORTS.oneRmMethod, the LOOKUP FUNCTION that turns this key into
       a method object. Same word, two different things. */
    oneRmMethod: TRAINING_STYLE.oneRmMethod,
    bandOf: (id) => BANDS.find(b => b.id === id) || null,
    gearOf: (id) => gearList.find(g => g.id === id) || null,
    /* Band calibration -- rest length and Tension Master readings. Without
       this the load model silently falls back to the catalog's NOMINAL loop
       length, so every stretch figure is wrong by however much the band
       differs from its advertised size. Mirrors fitness_app.html. */
    bandGeomOf: (id) => getLocalBandGeom()[id] || null,
    /* Body landmarks for the belt/footplate band path. Without these,
       effectiveLoad degrades every belt exercise to RATED and says why --
       it never guesses a hip height. Mirrors fitness_app.html; set there,
       read here. */
    body: BODY_MEASURE,
    /* LIVE, not snapshotted -- see cadenceNow. Both null on a fresh install,
       which is what makes setTul degrade to basis "none" and the time bar not
       gate, i.e. the pre-feature behaviour. */
    cadence: cadenceNow(),
    tulTargetSec: tulTargetNow(),
    progressRepsLower: progRepsLowerNow(),
    nameOf: (id) => EXERCISE_NAMES[id] || ('#' + id),
    groupOf: (id) => exGroup(Number(id)),
    classOf: (id) => exClass(Number(id)),
    sessionExOf: getSessionEx,
    techMapOf: getTechMap,
    // TECHNIQUES maps key -> one long description STRING, not an object with a
    // .name. Take the part before the em dash as a short label.
    techLabelOf: (k) => {
      const d = TECHNIQUES[k]
      if (typeof d === 'string' && d.length) {
        const cut = d.split(/\s+[\u2014-]\s+/)[0]
        if (cut && cut.length < 40) return cut
      }
      return String(k).replace(/^\d+_/, '').replace(/_/g, ' ')
    },
    intensLabelOf: (k) => (INTENS[k] && INTENS[k].label) || k,
    orderSlots: (obj, focusLabel) => orderSlotsByFocus(obj, focusMuscleOf(focusLabel)),
    initSetsOf: (id) => initSets(id).map(x => (x.side ? { side: x.side } : {})),
    suggestOf: (bandIds) => suggestProgressionPWA(bandIds, bands),
    /* The rack the advice may name a weight from. An ABSENT field means
       an empty rack, which is exactly the neutral default: dumbbellNextStep
       returns kind "none" and the READY verdict falls back to the wording
       that shipped before this feature. */
    dumbbellsOwned: getLocalMyDumbbells(),
    // the PWA has no sessionDisplay; dayName is the equivalent and is imported
    sessionLabelOf: (p, sKey) => dayName(p, sKey),
    deloadOf: (e) => {
      const p = PROGRAMS.find(x => x.id === e.programId)
      return p ? isDeloadSession(p, e.week, e.session) : e.week === 6
    },
    splitDaysOf: progSplitDays,
    blockWorkoutsOf: progBlockWorkouts,
    progOf: (id) => PROGRAMS.find(p => p.id === id) || null,
  }
}

// Smallest concrete next step: stack the lightest owned band, or step up within
// the same brand+length family. Mirrors fitness_app.html's suggestProgression,
// which does not exist in the PWA.
const bandLabel = (b) => `${b.brand.split(' ')[0]} ${b.color}${b.model ? ' ' + b.model : ''}`

/* Next stack to try, ranked toward a +10% step.
   Delegates to RBTS_REPORTS.stackSuggestions — the BandStack engine already
   written for Rails, C and the static /bands page, verified byte-identical to
   the Rails implementation. The previous logic here ("next band up in the same
   brand+length family, or add the lightest band you own") was a MEDIAN +43%
   step across the catalog. Doubling is deliberately not offered: the 2x model
   holds at matched percentage elongation, not at real ROM. */
function suggestProgressionPWA(lastBands, myBands) {
  if (!lastBands || lastBands.length === 0) return null
  const curBands = lastBands.map(id => BANDS.find(b => b.id === id)).filter(Boolean)
  if (!curBands.length) return null

  let owned = myBands.length ? BANDS.filter(b => myBands.includes(b.id)) : BANDS
  if (!owned.length) owned = BANDS
  // Bands only stack when their loop lengths match.
  const pool = owned.filter(b => b.lengthIn === curBands[0].lengthIn)
  if (!pool.length) return null

  const picks = RBTS_REPORTS.stackSuggestions(curBands, pool)
  if (!picks.length) return null

  const curIds = new Set(curBands.map(b => b.id))
  const describe = (p) => {
    const added = p.bands.filter(b => !curIds.has(b.id))
    const kept = p.bands.filter(b => curIds.has(b.id))
    let txt
    if (p.bands.length === 1) txt = `swap to ${bandLabel(p.bands[0])}`
    else if (added.length && kept.length === curBands.length) txt = `add ${added.map(bandLabel).join(' + ')}`
    else txt = `use ${p.bands.map(bandLabel).join(' + ')}`
    return {
      text: `${txt} (${p.min}–${p.max} lbs)`,
      pct: p.pct == null ? null : Math.round(p.pct),
      inWindow: p.inWindow,
      ids: p.bands.map(b => b.id),
    }
  }
  const options = picks.map(describe)
  return {
    best: options[0],
    options,
    // Back-compat with the previous shape for existing call sites.
    add: options[0] ? options[0].text : null,
    swap: options[1] ? options[1].text : null,
  }
}

function printDoc(doc) {
  let el = document.getElementById('rbts-print-root')
  if (!el) {
    el = document.createElement('div')
    el.id = 'rbts-print-root'
    document.body.appendChild(el)
  }
  el.innerHTML = RBTS_REPORTS.renderPrintHTML(doc)
  const cleanup = () => { el.innerHTML = ''; window.removeEventListener('afterprint', cleanup) }
  window.addEventListener('afterprint', cleanup)
  window.print()
}

function downloadMD(doc, filename) {
  const md = RBTS_REPORTS.renderMarkdown(doc)
  try {
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = filename; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (e) { alert('Could not save the file: ' + e.message) }
}

// The reliable path on an installed iOS PWA, where window.print() is a no-op.
function copyMD(doc) {
  const md = RBTS_REPORTS.renderMarkdown(doc)
  const fallback = () => {
    const ta = document.createElement('textarea')
    ta.value = md; document.body.appendChild(ta); ta.select()
    try { document.execCommand('copy') } catch { /* nothing else to try */ }
    document.body.removeChild(ta)
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(md).then(
      () => alert('Markdown copied to the clipboard.'),
      () => { fallback(); alert('Markdown copied to the clipboard.') })
  } else { fallback(); alert('Markdown copied to the clipboard.') }
}

// doc and name are FUNCTIONS, evaluated on click, so nothing is built until the
// user actually asks for output.
function ReportButtons({ label = 'PRINT', doc, name }) {
  const small = { padding: '6px 14px', fontSize: 10 }
  const build = () => {
    try { return doc() }
    catch (e) { alert('Could not build the report: ' + e.message); return null }
  }
  return (
    <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
      <button style={{ ...btn(false, C.accent), ...small }}
        onClick={() => { const d = build(); if (d) printDoc(d) }}>{label}</button>
      <button style={{ ...btn(false, C.green), ...small }}
        onClick={() => { const d = build(); if (d) downloadMD(d, name()) }}>SAVE .md</button>
      <button style={{ ...btn(false, '#7ecfff'), ...small }}
        onClick={() => { const d = build(); if (d) copyMD(d) }}>COPY .md</button>
    </span>
  )
}

/* Estimated load per band id.
   Delegates to the canonical RBTS_REPORTS.bandMid instead of re-parsing the
   range locally. The old private parser stripped "+" and "<" but NOT "~", so a
   "~5-20" HeavyDutyBar Travel band lost its min to parseFloat NaN and fell
   through the single-value branch to its MAX - the STRENGTH readout disagreed
   with ANALYZE by 43-60% on the same workout. Cache keyed on BANDS.length so a
   catalog that grows at runtime cannot leave entries resolving to 0. */
function bandResById(id) {
  const all = (typeof BANDS !== 'undefined') ? BANDS : []
  if (!_BAND_RES || _BAND_RES_N !== all.length) {
    _BAND_RES = {}
    _BAND_RES_N = all.length
    all.forEach(b => { _BAND_RES[b.id] = RBTS_REPORTS.bandMid(b) })
  }
  return _BAND_RES[id] || 0
}
function setLoad(set) { return (set.bands || []).reduce((a,id) => a + bandResById(id), 0) }
/* ONE MEANING FOR "SET" ON THIS SCREEN. `sets` is COUNTABLE sets --
   RBTS_REPORTS.countableSets, the same rule analyzeGroups applies -- not one
   per logged row. An L set and an R set are ONE set of work per side. Until
   2026-10-02 this counted rows, so the TOTAL SETS card, the VS PREVIOUS delta
   and the SETS PER WORKOUT chart counted a one-sided lift twice while the
   WEEKLY SETS BY SECTION table on the SAME SCREEN counted it once -- two
   definitions of one word, side by side, and neither said which it used.
   Counted per EXERCISE, because sidedness is a property of the row set and
   cannot be read off a single row. */
function entryStats(entry) {
  let vol=0, reps=0, top=0, sets=0
  Object.keys(entry.exercises || {}).forEach(exId => {
    (entry.exercises[exId] || []).forEach(st => {
      const l = setTopLoad(st)              // segment-aware: max phase resistance
      vol += setVol(st); reps += setRepsOf(st)
      if (l > top) top = l
    })
    sets += RBTS_REPORTS.countableSets(entry.exercises[exId] || [])
  })
  return { volume:vol, reps:reps, topLoad:top, sets:sets }
}
function fmtNum(n) { n = Math.round(n||0); return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') }
function fmtPct(p) { if (p == null || !isFinite(p)) return '—'; return (p>=0?'+':'') + p.toFixed(0) + '%' }
/* The one-rep-max cells. An em dash for a figure the history cannot support,
   and a trailing `!` where the last session's rep count sat outside the
   method's validated range -- the estimate still prints, MARKED, because
   withholding it there would hide a number the reader can judge for
   themselves. fmtPct is wrong for these: it signs its output, and a
   percentage OF a max is not a change. Mirrors fitness_app.html. */
function fmtRm(v, mark) { if (v == null || !isFinite(v)) return '—'; return fmtNum(v) + (mark ? ' !' : '') }
function fmtRmPct(p) { if (p == null || !isFinite(p)) return '—'; return Math.round(p) + '%' }

// ── ANALYZE TAB ───────────────────────────────────────────────────────────
// Narrative progress analysis. STRENGTH stays the raw-numbers dashboard; this
// is the interpretation layer. Every figure comes from RBTS_REPORTS.analyze, so
// this view, the printed report, and the HTML app cannot disagree.
const ANALYZE_WINDOWS = [
  { key:'block', label:'CURRENT BLOCK' },
  { key:'30',    label:'30 DAYS' },
  { key:'90',    label:'90 DAYS' },
  { key:'365',   label:'1 YEAR' },
  { key:'all',   label:'ALL TIME' },
]
const VERDICT_COLOR = {
  READY: C.green, GROWING: C.green, STALLED: C.amber,
  DECLINING: C.red, NEAR: C.readout, HOLDING: C.dimGray,
  EX_DORMANT: C.deload, EX_UNPRICED: C.dimGray,
}
const BALANCE_COLOR = { UNDER: C.amber, OVER: C.readout, OK: C.green,
                        EXEMPT: C.dimGray, NONE: C.dimGray }
const SEVERITY_COLOR = { 1:C.red, 2:C.red, 3:C.amber, 4:C.amber, 5:C.green, 6:C.dimGray }

/* The verdict codes that name something to DO. BY EXERCISE defaults to these
   because the list is 65-80 rows on Greg's retrospective windows and roughly
   forty of them say "nothing to do here" at full height -- HOLDING 14,
   GROWING 13 and EX_DORMANT 12 on his 90-day window alone. Nothing is hidden:
   the chip row carries every code with its count, and ALL is one tap. */
const ANALYZE_ACTION_CODES = ['DECLINING','STALLED','READY','NEAR','INSUFFICIENT_N']

function AnalyzeTab({ log, gearInv, myBands, settings }) {
  const [win, setWin] = useState('90')
  /* BY EXERCISE's own filter: 'action' (the default), 'all', or one verdict code. */
  const [exFilter, setExFilter] = useState('action')
  const prog = PROGRAMS[Number(settings?.progIdx) || 0] || PROGRAMS[0]

  /* 1 YEAR IS WITHHELD WHILE IT CANNOT DIFFER FROM ALL TIME -- see
     StrengthTab, same engine test so the two tabs and the two apps cannot
     disagree about which windows exist. KEY-BASED fallback, never an index. */
  const aCtx = makeReportCtx({ log, gear: gearInv, myBands })
  const SHOWN_AWINDOWS = ANALYZE_WINDOWS.filter(
    w => !RBTS_REPORTS.windowCoversLog(aCtx, w.key))
  const aWin = SHOWN_AWINDOWS.find(w => w.key === win)
            || SHOWN_AWINDOWS.find(w => w.key === '90')
            || SHOWN_AWINDOWS[SHOWN_AWINDOWS.length - 1]
  const winKey = aWin ? aWin.key : win

  const res = useMemo(() => {
    try {
      return RBTS_REPORTS.analyze(
        makeReportCtx({ log, gear: gearInv, myBands }), { window: winKey, prog })
    } catch (e) { return { error: e.message } }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- prog is derived from settings
  }, [winKey, log, gearInv, myBands, settings])

  if (res.error) return (
    <div style={{...widget, border:'1px solid '+C.red}}>
      <span style={{fontFamily:'monospace',fontSize:12,color:C.red}}>
        Could not analyze the log: {res.error}
      </span>
    </div>
  )

  const R2 = RBTS_REPORTS
  const doc = () => R2.buildAnalysisDoc(res)
  /* winKey, not win: the file must be named for the window the report was
     actually built over. They differ only when a stored `win` names a window
     this log is too short to offer. */
  const docName = () => `analysis_${localISO()}_${winKey}.md`

  const toolbar = (
    <div style={{...widget, display:'flex', flexWrap:'wrap', gap:6, alignItems:'center'}}>
      <span style={{...lbl, marginBottom:0, marginRight:6}}>WINDOW</span>
      {SHOWN_AWINDOWS.map(w => (
        <button key={w.key} style={{...btn(winKey===w.key), fontSize:10, padding:'5px 10px'}}
          onClick={() => setWin(w.key)}>{w.label}</button>
      ))}
      <span style={{marginLeft:'auto'}}>
        <ReportButtons label="PRINT ANALYSIS" doc={doc} name={docName}/>
      </span>
    </div>
  )

  if (!res.totals.sessions) return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      {toolbar}
      <div style={{...widget, textAlign:'center', padding:40}}>
        <span style={{fontFamily:'monospace',fontSize:13,color:C.dimGray}}>
          No sessions logged in this window. Log a workout on the TODAY tab and
          the analysis will fill in.
        </span>
      </div>
    </div>
  )

  const statCard = (label, value, sub, color) => (
    <div style={{...widget, flex:'1 1 150px', minWidth:150}}>
      <span style={lbl}>{label}</span>
      <div style={{...readoutStyle, color: color || C.text}}>{value}</div>
      {sub ? <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>{sub}</span> : null}
    </div>
  )
  /* SETS and REPS, not tonnage. Tonnage still prints in the ANALYSIS doc,
     where the "VOLUME IS AN INDEX, NOT POUNDS" note sits in the same column;
     on screen it was a lb-reps figure labelled VOLUME beside a SETS figure,
     which is the confusion this work exists to remove. */
  const deltaSub = d => d == null ? null : `${R2.fmtDelta(d)} vs previous period`
  const deltaColorOf = d => d == null ? C.text : (d >= 0 ? C.green : C.amber)
  const prCount = res.exercises.filter(r => r.isPR).length

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      {toolbar}

      <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
        {statCard('SESSIONS', res.totals.sessions, res.window.label)}
        {statCard('SETS', R2.fmtNum(res.totals.sets),
                  deltaSub(res.deltas.sets), deltaColorOf(res.deltas.sets))}
        {statCard('REPS', R2.fmtNum(res.totals.reps),
                  deltaSub(res.deltas.reps), deltaColorOf(res.deltas.reps))}
        {statCard('PRs', prCount, 'this window', prCount ? C.green : C.dimGray)}
      </div>

      {/* LOAD COVERAGE — F1. This block exists because the coverage caveat
          reached the PRINTED report and nothing else. loadCaveatNotes feeds
          buildAnalysisDoc, so PRINT ANALYSIS / SAVE .md / COPY .md all carried
          it, while the tab rendered no res.notes at all — and for a reader who
          works from the screen, the one sentence explaining why a long
          window's load figures are partial was invisible. Measured on Greg's
          own log: 30 DAYS is 145 of 145, but 90 DAYS is 290 of 409 and ALL
          TIME 290 of 540, so the windows he uses for retrospectives are
          exactly the ones that were saying nothing.

          Read from res.loadCoverage, which is the SAME function the note
          quotes — never a substring match against the sentence. Silent when
          the window is fully priced, which is the note's own rule. */}
      {res.loadCoverage && res.loadCoverage.priceable &&
       res.loadCoverage.priced < res.loadCoverage.priceable ? (
        <div style={{...widget, borderLeft:'2px solid '+C.amber}}>
          <span style={lbl}>LOAD COVERAGE</span>
          <div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'center',marginTop:4}}>
            <span style={{fontFamily:'monospace',fontSize:13,color:C.amber,fontWeight:700}}>
              {R2.fmtNum(res.loadCoverage.priced)} of {R2.fmtNum(res.loadCoverage.priceable)}
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>
              logged exercises carry a load figure
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.accent,
              letterSpacing:'-0.05em'}}>
              {R2.barText((res.loadCoverage.priced / res.loadCoverage.priceable) * 100, 20)}
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.readout}}>
              {Math.round((res.loadCoverage.priced / res.loadCoverage.priceable) * 100)}%
            </span>
            {res.loadCoverage.earliest ? (
              <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginLeft:'auto'}}>
                earliest {res.loadCoverage.earliest}
              </span>
            ) : null}
          </div>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
            display:'block',marginTop:6,lineHeight:1.6}}>
            Effective load is frozen on each workout at save time, so an exercise logged
            before this app computed one carries no figure and is left out of the load
            figures &mdash; its reps and sets still count. An em dash in a load column
            means no frozen figure, never a measured zero.
          </span>
        </div>
      ) : null}

      {/* Recommendations lead: the actionable part belongs at the top on screen. */}
      <div style={widget}>
        {/* THE COUNT IS THE POINT. REC_CAP is 10 and used to be a FILTER as
            well as a ranking: the overflow went nowhere, with nothing said.
            Measured on Greg's log 2026-10-07 — 30 DAYS generates 21, 90 DAYS
            35, ALL TIME 50, and all 10 slots went to DECLINING (severity 3)
            and EX_DORMANT (4), so on BOTH retrospective windows every one of
            his twelve READY items disappeared. READY is the one that says
            "add the lightest band you own". */}
        <span style={lbl}>
          RECOMMENDATIONS{res.recommendationsTotal > res.recommendations.length
            ? ' — ' + res.recommendations.length + ' OF ' + res.recommendationsTotal
            : ''}
        </span>
        {res.recommendationsTotal === 0 ? (
          <div style={{fontFamily:'monospace',fontSize:11,color:C.green}}>
            Nothing needs attention in this window.
          </div>
        ) : res.recommendations.map((r,i) => (
          <div key={i} style={{display:'flex',gap:8,alignItems:'baseline',
            padding:'5px 0',borderBottom:'1px solid '+C.bgInput}}>
            <span style={{...pill(SEVERITY_COLOR[r.severity]||C.dimGray), fontSize:9, flexShrink:0}}>
              {r.code}
            </span>
            <span style={{fontFamily:'monospace',fontSize:11,color:C.text,lineHeight:1.5}}>
              {r.text}
            </span>
          </div>
        ))}
        {(res.recommendationsMore || []).length ? (
          <details style={{marginTop:10}}>
            <summary style={{...lbl,cursor:'pointer',marginBottom:0}}>
              {/* "BY SEVERITY" alone stopped being true on 2026-11-10: the
                  visible list is ranked by severity AND limited to
                  REC_PER_CODE of any one code until the others have had a
                  turn. A reader trusting the old wording would expect
                  everything below to be less severe than everything above,
                  and it is not. */}
              {res.recommendationsMore.length} MORE, BELOW THE TOP {res.recommendations.length} BY SEVERITY
              {res.recommendationsPerCodeCap ? ` (MAX ${res.recommendationsPerCodeCap} PER CODE)` : ''}
              {(() => {
                /* The CODES are named in the summary, closed. "25 more" says
                   nothing about whether it is worth opening. */
                const by = {}
                res.recommendationsMore.forEach(r => { by[r.code] = (by[r.code]||0)+1 })
                const parts = Object.keys(by).map(k => k + ' ×' + by[k])
                return parts.length ? ' — ' + parts.join(', ') : ''
              })()}
            </summary>
            <div style={{marginTop:6}}>
              {res.recommendationsMore.map((r,i) => (
                <div key={i} style={{display:'flex',gap:8,alignItems:'baseline',
                  padding:'5px 0',borderBottom:'1px solid '+C.bgInput}}>
                  <span style={{...pill(SEVERITY_COLOR[r.severity]||C.dimGray), fontSize:9, flexShrink:0}}>
                    {r.code}
                  </span>
                  <span style={{fontFamily:'monospace',fontSize:11,color:C.textSec,lineHeight:1.5}}>
                    {r.text}
                  </span>
                </div>
              ))}
            </div>
          </details>
        ) : null}
      </div>

      <div style={widget}>
        <span style={lbl}>BY MUSCLE GROUP</span>
        {res.groups.map(g => (
          <div key={g.label} style={{display:'flex',gap:8,alignItems:'center',
            padding:'4px 0',flexWrap:'wrap'}}>
            <span style={{fontFamily:'monospace',fontSize:11,color:C.text,width:100,flexShrink:0}}>
              {g.label}
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.accent,letterSpacing:'-0.05em'}}>
              {R2.barText(g.setsShare, 20)}
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.readout,width:44,textAlign:'right'}}>
              {Math.round(g.share)}%
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
              {g.sets} sets · {g.weeklySets.toFixed(1)}/wk{g.landmark != null ? ` of ${g.landmark}` : ''}
            </span>
            {g.balance !== 'OK' && g.balance !== 'EXEMPT' && g.balance !== 'NONE' && (
              <span style={{...pill(BALANCE_COLOR[g.balance]), fontSize:9}}>{g.balance}</span>
            )}
            {(g.neglect === 'NEGLECTED' || g.neglect === 'DORMANT') && (
              <span style={{...pill(C.red), fontSize:9}}>{g.neglect}</span>
            )}
            <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginLeft:'auto'}}>
              {g.daysSince == null ? 'never' : `${g.daysSince}d ago`}
            </span>
          </div>
        ))}
      </div>

      {/* ── CADENCE AND TIME UNDER LOAD ──────────────────── */}
      {(() => {
        /* SILENT WHEN NOTHING IS TIMED AND NOTHING DERIVES. Every window
           logged before 2026-11-07 is in that state, and a table of em
           dashes is not information -- BodyweightWidget's rule. */
        const rows = (res.exercises||[]).filter(r =>
          r.cadence && r.cadence.n > 0 && r.cadence.meanTul != null)
        if (!rows.length) return null
        /* THE SAME SILENCE RULE, ONE LEVEL DOWN. The table above withholds
           itself when nothing is timed and nothing derives, because a table
           of em dashes is not information -- and then rendered a MEAN GAP
           column that was an em dash on EVERY row, on EVERY window, plus two
           sentences explaining it. Measured across Greg's whole log on
           2026-11-10: 984 phases, 17 carrying a tulSec, and ZERO carrying a
           gapSec. The field has a writer -- the per-phase editor offers it on
           any phase after the first -- and has never been filled once.
           A gap can only exist on a multi-phase set, so most logs will never
           have one; the column appears the moment a drop set or a rest-pause
           is timed. */
        const anyGap = rows.some(r => r.cadence.meanGap != null)
        return (
          <div style={{...widget, marginBottom:12}}>
            <div style={lbl}>CADENCE AND TIME UNDER LOAD</div>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
              margin:'2px 0 8px 0',lineHeight:1.6,maxWidth:520}}>
              ACTUAL CADENCE is the measured time divided by the reps, over
              TIMED phases only — a derived time is the rep count times your
              standard, so averaging it in would report perfect adherence for
              a set nobody timed. MEAN TUL is the whole set and DOES include
              derived phases, which is why TIMED and DERIVED are counted
              beside it.{anyGap ? ' MEAN GAP is unloaded time between the phases of a ' +
              'set and is never counted as time under load; an em dash means ' +
              'none was recorded, which is not a gap of zero.' : ''} BASIS reads
              &ne; when the SPAN disagrees with itself; a bare "mixed" there
              is ONE SET that disagrees with itself, some of its phases timed
              and the rest derived from your standard.
            </div>
            <div style={{overflowX:'auto'}}>
              <table style={{borderCollapse:'collapse',fontFamily:'monospace',fontSize:10}}>
                <thead><tr>
                  {['EXERCISE','SETS','TIMED','DERIVED','MEAN TUL',
                    'ACTUAL CADENCE','VS STANDARD']
                    .concat(anyGap ? ['MEAN GAP'] : [])
                    .concat(['BASIS']).map(h => (
                    <th key={h} style={{textAlign:'left',padding:'3px 8px',
                      color:C.dimGray,borderBottom:'1px solid '+C.dimGray}}>{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {rows.map(r => {
                    const c = r.cadence
                    const fc = c.flag === 'ok' ? C.green
                             : c.flag ? C.amber : C.dimGray
                    return (
                      <tr key={r.id}>
                        <td style={{padding:'3px 8px',color:C.text}}>{r.name}</td>
                        <td style={{padding:'3px 8px',color:C.textSec}}>{c.n}</td>
                        <td style={{padding:'3px 8px',color:c.measured?C.green:C.dimGray}}>{c.measured}</td>
                        <td style={{padding:'3px 8px',color:C.dimGray}}>{c.derived}</td>
                        <td style={{padding:'3px 8px',color:C.readout}}>
                          {/* THE SAME FORMATTER THE PRINTED REPORT USES, not a round of our
                              own. cadenceSummary rounds meanTul and meanGap to TWO
                              DECIMALS, so this cell showed 47.33s where the printed
                              CADENCE AND TIME UNDER LOAD table showed 47s -- two
                              figures for one mean, on two surfaces, which is the
                              defect the SETS column and the BEST SET LOAD card were
                              both fixed for. Calling the engine's own fmtNum means
                              they cannot disagree rather than happening to agree. */}
                        {RBTS_REPORTS.fmtNum(c.meanTul)}s</td>
                        <td style={{padding:'3px 8px',color:fc}}>
                          {c.meanActual == null ? '—'
                            : c.meanActual+'s/rep over '+c.measuredPhases}
                        </td>
                        <td style={{padding:'3px 8px',color:fc}}>
                          {(c.meanActual == null || c.std == null) ? '—'
                            : c.std+'s '+String(c.flag||'').toUpperCase()}
                        </td>
                        {/* The CELL is withheld with its header, never left
                            behind -- a td with no th shifts every column
                            after it by one. */}
                        {anyGap ? (
                          <td style={{padding:'3px 8px',color:C.textSec}}>
                            {c.meanGap == null ? '—'
                              : RBTS_REPORTS.fmtNum(c.meanGap)+'s × '+c.gapsRecorded}
                          </td>
                        ) : null}
                        {/* AMBER FOR A PER-SET MIXTURE TOO. mix.mixed is
                            FALSE for a span of one set whose own basis is
                            "mixed" -- one reading cannot disagree with
                            itself -- so that row used to render the bare
                            word in dim grey with nothing to explain it. The
                            set still disagrees with itself, which is the
                            thing the colour is for. Mirrors
                            fitness_app.html. */}
                        <td style={{padding:'3px 8px',
                          color:(c.mix.mixed||c.mix.bases.indexOf('mixed')>=0)
                                ?C.amber:C.dimGray}}>
                          {c.mix.mixed ? '≠ '+c.mix.bases.join('+')
                                       : (c.mix.bases[0]||'—')}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })()}

      {(() => {
        /* ── BY EXERCISE ──────────────────────────────────────────────────
           An IIFE so the chip counts and the rendered rows come from ONE
           pass. Counting off res.exercises while rendering a filtered subset
           is how a chip comes to promise rows that are not there. */
        const counts = {}
        res.exercises.forEach(r => { counts[r.verdict.code] = (counts[r.verdict.code]||0)+1 })
        const actionN = res.exercises.filter(r => ANALYZE_ACTION_CODES.indexOf(r.verdict.code) >= 0).length
        const shown = res.exercises.filter(r => {
          if (exFilter === 'all') return true
          if (exFilter === 'action') return ANALYZE_ACTION_CODES.indexOf(r.verdict.code) >= 0
          return r.verdict.code === exFilter
        })
        /* Codes in SEVERITY order where they have one, so the chips read the
           way the recommendations do rather than alphabetically. */
        const codeOrder = ['DECLINING','STALLED','READY','NEAR','INSUFFICIENT_N',
                           'GROWING','HOLDING','EX_DORMANT','EX_UNPRICED']
        const codesPresent = codeOrder.filter(c => counts[c])
          .concat(Object.keys(counts).filter(c => codeOrder.indexOf(c) < 0))
        const chip = (key, label, n, color) => {
          const on = exFilter === key
          return (
            <button key={key}
              style={{...btn(on,color||C.accent),fontSize:9,padding:'3px 7px'}}
              onClick={()=>setExFilter(on && key !== 'action' ? 'action' : key)}>
              {label} {n}
            </button>
          )
        }
        return (
      <div style={widget}>
        <div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'baseline'}}>
          <span style={{...lbl,marginBottom:0}}>BY EXERCISE</span>
          <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
            {shown.length === res.exercises.length
              ? res.exercises.length + ' lifts'
              : 'showing ' + shown.length + ' of ' + res.exercises.length}
          </span>
        </div>
        {/* THE VERDICT CHIPS. Every code with its count, so what is filtered
            OUT is as visible as what is in -- a filter whose hidden rows are
            uncounted is the same silence REC_CAP had. */}
        <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:8,marginBottom:4}}>
          {chip('action','NEEDS ACTION',actionN,C.amber)}
          {chip('all','ALL',res.exercises.length,C.accent)}
          {codesPresent.map(c => chip(c, c, counts[c], VERDICT_COLOR[c] || C.dimGray))}
        </div>
        {shown.length === 0 ? (
          <div style={{fontFamily:'monospace',fontSize:11,color:C.green,padding:'8px 0'}}>
            {exFilter === 'action'
              ? 'Nothing needs attention in this window — every lift is holding, growing or dormant.'
              : 'No lift in this window carries that verdict.'}
          </div>
        ) : null}
        {shown.map(r => {
          const basis = basisNote(r.provMix)
          return (
          <div key={r.id} style={{padding:'6px 0',borderBottom:'1px solid '+C.bgInput}}>
            <div style={{display:'flex',gap:8,alignItems:'baseline',flexWrap:'wrap'}}>
              <span style={{...pill(exGroup(Number(r.id)).color), fontSize:9}}>{r.group}</span>
              <span style={{fontFamily:'monospace',fontSize:12,color:C.text}}>{r.name}</span>
              {/* THE REASON REPLACES THE DASH when there is no delta (N7,
                  2026-11-10). STRENGTH carries a start in from before the
                  window and footnotes it; this tab refuses to, because its
                  verdict quotes deltaPct inside a sentence that names the
                  window -- so the same lift read +6% there and a bare dash
                  here, with nothing saying why. The phrase is the ENGINE's,
                  so the two apps and the printed report name one reason. */}
              <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
                {r.n}× · {R2.fmtLb(r.firstTop)}→{R2.fmtLb(r.lastTop)} lb · {r.deltaPct == null ? R2.deltaAbsentPhrase(r) : R2.fmtDelta(r.deltaPct)}
              </span>
              {/* PRICED OF LOGGED, inline. The verdict text already says it for
                  INSUFFICIENT_N, HOLDING and EX_UNPRICED; every other verdict
                  kept it to itself, so a DECLINING row built on 12 of 32 priced
                  sessions read as solidly as one built on 32. */}
              {r.nLoaded < r.n ? (
                <span style={{fontFamily:'monospace',fontSize:10,color:C.amber}}
                  title={r.nLoaded + ' of ' + r.n + ' sessions carry a frozen load figure'}>
                  {r.nLoaded}/{r.n} priced
                </span>
              ) : null}
              {/* THE BASIS. The DECLINING verdict text now names it in full;
                  this marker puts it on EVERY row that has one, and it is the
                  first time era:"pre-fold" has appeared on this tab at all. */}
              {basis ? (
                <span style={{fontFamily:'monospace',fontSize:10,
                  color: basis.mixed ? C.amber : C.dimGray}}
                  title={basis.mixed
                    ? 'This span mixes load bases, so part of the change may be a different kind of load figure rather than a change in strength.'
                    : 'Every figure for this lift was stamped by an earlier version of the load model.'}>
                  {basis.text}
                </span>
              ) : null}
              {/* STALE, NOT WITHHELD (N9, 2026-11-10). On ALL TIME a third of the
                  rows wear a PR and two thirds of those sit on lifts not trained in
                  over a month -- a record set in August, beside a dimmed LAST date
                  and an EX_DORMANT verdict on the other tab. Every badge is correct;
                  what it must stop doing is reading as NEWS. Dimmed past the SAME
                  threshold the LAST column uses, so one lift is never bright in one
                  column and dim in another. The rule is the ENGINE's (prIsStale), so
                  the two apps and the two tabs cannot disagree. */}
              {r.isPR && <span style={{...pill(r.prStale?C.dimGray:C.green), fontSize:9,
                ...(r.prStale?{opacity:0.65}:{})}}
                title={r.prStale
                  ? `Best priced session for this lift, but it was ${r.daysSince} days ago`
                  : 'Best priced session for this lift, and it is the most recent one'}>PR</span>}
              <span style={{...pill(VERDICT_COLOR[r.verdict.code]||C.dimGray), fontSize:9, marginLeft:'auto'}}>
                {r.verdict.code}
              </span>
            </div>
            <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec,marginTop:3,lineHeight:1.5}}>
              {r.verdict.text}
            </div>
          </div>
          )
        })}
      </div>
        )
      })()}

      {res.blocks.length > 0 && (
        <div style={widget}>
          <span style={lbl}>BY PROGRAM BLOCK</span>
          {res.blocks.map((b,i) => (
            <div key={i} style={{display:'flex',gap:10,alignItems:'baseline',
              padding:'5px 0',flexWrap:'wrap',borderBottom:'1px solid '+C.bgInput}}>
              <span style={{fontFamily:'monospace',fontSize:11,color:C.readout}}>
                P{b.programId} {b.name}
              </span>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
                {b.from} → {b.to}
              </span>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.text}}>
                {b.logged}/{b.prescribed == null ? '?' : b.prescribed} sessions
                {b.adherence != null ? ` (${Math.round(b.adherence)}%)` : ''}
              </span>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>
                {b.setsPerSession.toFixed(1)} sets/session
              </span>
              {b.vsPrev && b.vsPrev.setsPerSession != null && (
                <span style={{fontFamily:'monospace',fontSize:10,
                  color: b.vsPrev.setsPerSession >= 0 ? C.green : C.amber}}>
                  {R2.fmtDelta(b.vsPrev.setsPerSession)} vs previous
                </span>
              )}
            </div>
          ))}
          {/* THE NAMED CONSTANT, not res.notes[1]. This was an INDEX into an
              array that this effort reordered twice -- the load/volume note was
              split in two and three caveats were added -- so the widget was one
              push away from captioning program blocks with a sentence about
              something else. The engine emits this very string among its notes,
              which test_coverage_and_gaps.cjs pins, so the tab and the printed
              report cannot word it differently. */}
          <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginTop:8,lineHeight:1.5}}>
            {R2.BLOCK_INFERENCE_NOTE}
          </div>
        </div>
      )}

      {res.unlogged.length > 0 && (
        <div style={widget}>
          <span style={lbl}>PRESCRIBED BUT UNLOGGED</span>
          <div style={{fontFamily:'monospace',fontSize:10,color:C.amber,lineHeight:1.7}}>
            {res.unlogged.map(u => `${u.name} (${u.group})`).join(' · ')}
          </div>
        </div>
      )}
      {/* METHOD NOTES — the rest of F1. Every note analyze() produces, in the
          order the printed report prints them, under the same heading. The
          coverage figure is promoted into its own block above because it is
          the one a reader acts on; the remaining notes are reference, so they
          are collapsed by default rather than pushed off the end of a long
          tab. Collapsed is not hidden: the PEAK caveat and the provenance-era
          caveats have been in the module since 2026-08-06 and reached this
          screen for the first time today. */}
      {res.notes && res.notes.length > 0 ? (
        <details style={widget}>
          <summary style={{...lbl, cursor:'pointer'}}>
            METHOD NOTES ({res.notes.length})
          </summary>
          <div style={{marginTop:8}}>
            {res.notes.map((t,i) => (
              <div key={i} style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
                lineHeight:1.7,paddingBottom:7,marginBottom:7,
                borderBottom:(i === res.notes.length - 1 ? 'none' : '1px solid '+C.bgInput)}}>
                {t}
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  )
}

/* The EXERCISE PROGRESSION table's sort. `key: 'engine'` is the DEFAULT and
   means "leave the module's own order alone" -- n desc, then priced before
   unpriced, then load desc, which exerciseProgressionRows already applies and
   explains. A sentinel rather than replicating that comparator here.
   NULLS ALWAYS SORT LAST, in both directions: an em dash is an absent figure,
   not a small one, so it must never win "smallest first".
   Mirrors fitness_app.html. */
const EX_SORT_VAL = {
  name:    r => String(r.name).toLowerCase(),
  group:   r => String(r.group),
  n:       r => r.n,
  start:   r => r.firstTop,
  latest:  r => r.lastTop,
  delta:   r => r.deltaPct,
  best:    r => r.allTimeBest,
  est:     r => r.oneRm.estMax,
  bestmax: r => r.oneRm.bestMax,
  pct:     r => r.oneRm.pctOfMax,
  last:    r => r.lastDate,
}
function sortExRows(rows, sort) {
  if (!sort || sort.key === 'engine' || !EX_SORT_VAL[sort.key]) return rows
  const get = EX_SORT_VAL[sort.key]
  const dir = sort.dir === 'asc' ? 1 : -1
  const absent = v => v == null || v !== v        // null, undefined, NaN
  return rows.slice().sort((a,b) => {
    const x = get(a), y = get(b)
    if (absent(x) && absent(y)) return 0
    if (absent(x)) return 1
    if (absent(y)) return -1
    if (typeof x === 'string') return dir * x.localeCompare(y)
    return dir * (x - y)
  })
}
/* The per-row basis marker. provMix.mixed means the span DISAGREES WITH ITSELF
   about how its readings were measured; eras are shown whenever present, mixed
   or not, which is what finally puts era:"pre-fold" on these surfaces -- it had
   been on the exercise card and nowhere else since 2026-08-06. */
function basisNote(mix) {
  if (!mix) return null
  if (mix.mixed) {
    const what = []
    if (mix.provenances.length > 1) what.push(mix.provenances.join('+'))
    if (mix.eras.length) what.push(mix.eras.join('+'))
    return { text: '≠ ' + what.join(' · '), mixed: true }
  }
  if (mix.eras.length) return { text: mix.eras.join('+'), mixed: false }
  return null
}

function StrengthTab({ user, log, gearInv, myBands, settings }) {
  const [win, setWin] = useState('30')
  /* EXERCISE PROGRESSION's own filter and sort. Separate from the tab's WINDOW
     because they answer a different question: the window says which sessions
     count, these say which of the resulting rows you are reading. */
  const [exGrp, setExGrp]   = useState('All')
  const [exSort, setExSort] = useState({ key:'engine', dir:'desc' })
  /* The SAME program the ANALYZE tab reads, so the two tabs' section rows
     cannot disagree about what was prescribed. */
  const sProg = PROGRAMS[Number(settings?.progIdx) || 0] || PROGRAMS[0]
  /* TRAINING_STYLE is a mutable module-level holder, not React state, so a
     method change has to announce itself. Same tick the TRAINING STYLE panel
     uses, and for the same reason. */
  const [tsTick, setTsTick] = useState(0)
  /* The 1RM panel's own open state. The method-fit figures cost seven passes
     over the log, and a <details> renders its children even while CLOSED --
     so without this they would be recomputed on every render of this tab,
     for a panel nobody has opened. */
  const [rmOpen, setRmOpen] = useState(false)
  /* ONLY WHILE THE 1RM PANEL IS OPEN. `tsTick` is in the dependency list
     because the fit marks which method is CURRENT, and that changes the
     moment one of those buttons is pressed.
     ABOVE THE EMPTY-LOG RETURN, because a hook must run on every render. The
     log arrives late from the cloud, so this tab can go from empty to full
     while it is open. Below the return, that change made React throw. */
  const rmFit = useMemo(
    () => (rmOpen && log && log.length
      ? RBTS_REPORTS.oneRmMethodFit(makeReportCtx({ log, gear: gearInv, myBands }))
      : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tsTick: see above
    [rmOpen, log, gearInv, myBands, tsTick])
  const data = (log || []).slice().sort((a,b) => a.date.localeCompare(b.date))

  if (data.length === 0) {
    return (
      <div style={{...widget,textAlign:'center',padding:40}}>
        <span style={{fontFamily:'monospace',fontSize:13,color:C.dimGray}}>
          No workouts logged yet. Log a session on the Today tab and your strength trends will appear here.
        </span>
      </div>
    )
  }

  /* The WINDOW KEYS ARE THE MODULE'S, not a second list with its own day
     arithmetic. This tab used to carry `days:` on each entry and cut the log
     itself at `today - days` with a `>=` compare, which spans days+1 -- so
     STRENGTH's 30 DAYS covered 31 while ANALYZE's covered 30. resolveWindow
     owns the span now, in both apps. */
  const WINDOWS = [
    { key:'last', label:'SINCE LAST' },
    { key:'7',    label:'7 DAYS'     },
    { key:'30',   label:'30 DAYS'    },
    { key:'90',   label:'90 DAYS'    },
    { key:'365',  label:'1 YEAR'     },
    { key:'all',  label:'ALL TIME'   },
  ]
  /* ONCE, above everything that needs it -- never inside a map.
     Mirrors fitness_app.html. */
  const rmCtx = makeReportCtx({ log, gear: gearInv, myBands })
  /* 1 YEAR IS WITHHELD WHILE IT CANNOT DIFFER FROM ALL TIME. On a 161-day log
     the two buttons drew identical rows, identical recommendations and
     identical row order -- and 1 YEAR's VS PREVIOUS card vanished, because the
     year before it holds nothing. Same rule the group filter below follows: a
     button that cannot change the answer is not a control. The TEST is the
     engine's, so this tab, ANALYZE and the other app cannot disagree about
     which windows exist. */
  const SHOWN_WINDOWS = WINDOWS.filter(w => !RBTS_REPORTS.windowCoversLog(rmCtx, w.key))
  /* KEY-BASED FALLBACK, never an index. WINDOWS[2] was 30 DAYS only while the
     array was whole; reading a position out of a filtered list is how a
     default silently becomes a different period. */
  const cfg = SHOWN_WINDOWS.find(w => w.key === win)
           || SHOWN_WINDOWS.find(w => w.key === '30')
           || SHOWN_WINDOWS[SHOWN_WINDOWS.length - 1]
  const W = RBTS_REPORTS.resolveWindow(rmCtx, { window: cfg.key })
  const winEntries = W.entries, prevEntries = W.prevEntries

  const agg = entries => {
    let v=0,r=0,top=0,sN=0
    entries.forEach(e => { const st=entryStats(e); v+=st.volume; r+=st.reps; sN+=st.sets; if(st.topLoad>top) top=st.topLoad })
    return { volume:v, reps:r, top:top, sets:sN, sessions:entries.length }
  }
  const A = agg(winEntries)
  const P = prevEntries ? agg(prevEntries) : null
  const pct = (cur,prev) => (prev == null || prev === 0) ? null : ((cur-prev)/prev)*100
  /* SETS, not tonnage, since 2026-10-01. Greg takes "volume" to mean sets, and
     nothing in this app judges on lb-reps -- the group volume share is marked
     INFORMATIONAL ONLY and balance is decided on weekly SETS against a
     landmark, or on the prescribed SLOT share. A tonnage figure wearing the
     name of a count was the confusion, not the cure: on his own 30-day window
     tonnage reports +6% where set count reports +34%, and one program block
     moves -13% in tonnage while moving +13% in sets. Tonnage still prints in
     the ANALYSIS doc, where the index caveat sits in the same column. */
  const setDelta = P ? pct(A.sets, P.sets) : null
  const repDelta = P ? pct(A.reps, P.reps) : null

  /* THE ROWS COME FROM THE MODULE. This tab built them inline until
     2026-10-01 and therefore missed every correctness fix the module's
     equivalent received: deloads were counted toward START/LATEST (so a
     deload first in the window reported the taper ending as a climb, while
     the one-rep-max cells in the SAME row excluded deloads), and the PR test
     read `lastTop >= allTimeBest` against a best that included the session
     being judged -- which any flat lift satisfies by equality, so an
     unchanged stack wore a PR badge in every window.

     `carryIn` replaces the hand-rolled 'previous occurrence' fixup that used
     to run only for SINCE LAST. It applies to EVERY window now.

     See rbts_reports.js exerciseProgressionRows and test_strength_rows.cjs. */
  const exRows = RBTS_REPORTS.exerciseProgressionRows(rmCtx, W, { carryIn: true })

  const series = winEntries.map(e => ({ date:e.date, sets:entryStats(e).sets }))
  /* THE NOTES IN THIS WINDOW. Session-level prose is what makes a volume
     trend readable -- "also did 3x5 deadlift Tuesday" explains a dip the
     numbers alone present as a decline. NEWEST FIRST: resolveWindow hands
     back ascending entries, which is right for the chart below and wrong
     for a list read top-down. */
  const sessionNotes = winEntries.filter(e => !!e.notes).slice().reverse()
  const maxSets = series.reduce((m,x) => Math.max(m,x.sets), 0) || 1
  const deltaColor = setDelta == null ? C.dimGray : (setDelta >= 0 ? C.green : C.amber)

  /* WEEKLY SETS BY SECTION, from the engine's own group aggregation -- the
     figure the balance verdict is actually decided on, rather than a second
     count rolled up here. Ordered by sets, which is how analyzeGroups orders
     since 2026-10-01, so the bars descend. */
  const gRows = RBTS_REPORTS.analyzeGroups(rmCtx, W, sProg).filter(g => g.sets > 0)
  const gHasLandmark = gRows.some(g => g.landmark != null)
  /* The same count the ANALYZE tab and the printed note read. */
  const sCov = RBTS_REPORTS.loadCoverage(winEntries)
  /* THE WINDOW'S HEAVIEST FROZEN STAMP, for the BEST SET LOAD card. Until
     2026-10-07 that card read entryStats().topLoad, which is the VENDOR RATED
     MIDPOINT -- while the EXERCISE PROGRESSION table two widgets below it read
     the stamp. Both printed lb, side by side, with nothing to tell them apart:
     450 against 627 on Greg's own 30-day window. */
  const sTop = RBTS_REPORTS.windowTopLoad(winEntries)
  const gMaxWeekly = gRows.reduce((m,g) => Math.max(m, g.weeklySets), 0) || 1
  const card = (label, value, sub, color) => (
    <div style={{...widget,flex:'1 1 140px',minWidth:140}}>
      <span style={lbl}>{label}</span>
      <div style={{...readoutStyle,color:color||C.text}}>{value}</div>
      {sub ? <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>{sub}</span> : null}
    </div>
  )

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      {/* ── ONE-REP MAX METHOD ──────────────────────────────
          The picker sits here, where the numbers are and where the question
          arises. It ships in BOTH apps, unlike every other profile editor:
          Daniel, Jaclyn and Mike run the PWA, and the seven descriptions
          exist so the reader picks for themselves rather than being handed
          one equation and no way to tell what it assumes. */}
      <details style={widget} open={rmOpen}
        onToggle={e => setRmOpen(!!e.target.open)}>
        <summary style={{...lbl,cursor:'pointer'}}>
          1RM METHOD — {RBTS_REPORTS.oneRmMethodLabel(TRAINING_STYLE.oneRmMethod)}
        </summary>
        <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
          lineHeight:1.6,margin:'8px 0'}}>
          Every one of these equations was fitted on FREE WEIGHTS, where the load is
          the same pound figure at every point of the range. A band is not: its force
          rises as it stretches, and the figure this app reports is the load at the
          HARDEST point of the rep. So an estimated max off band reps is a real,
          trackable number, and it is NOT the same quantity as a barbell one-rep max.
        </div>
        {/* HOW EACH METHOD FITS **THIS LOG**. The panel used to give seven
            prose descriptions and not one figure from the reader's own
            history, which is the single fact that decides the choice.
            Measured on Greg's log 2026-11-10: under Epley, his method, the
            `!` marker fires on 53 of 102 lifts; under Lombardi, validated at
            10-20 reps against his 12/10 rep bars, it fires on SEVEN.
            ALL-TIME ALWAYS, and the note says so -- so it does NOT equal the
            table's `!` count on any window but ALL TIME, and both scopes are
            named rather than left to collide. */}
        <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
          lineHeight:1.6,marginBottom:8}}>
          OUTSIDE RANGE counts your lifts whose latest estimated session sat beyond
          that method's validated rep range &mdash; the estimate still prints, marked
          with a <span style={{color:C.amber}}>!</span> in the table below. REFUSED
          counts lifts where at least one session was too long for the equation to
          answer at all. Both are over your WHOLE LOG, not the window above, so they
          do not move when the window does.
        </div>
        {RBTS_REPORTS.ONE_RM_METHODS.map(m => {
          const on = TRAINING_STYLE.oneRmMethod === m.k
          const f = rmFit ? rmFit.find(x => x.k === m.k) : null
          /* THE BEST SCORE, so "fewest" is a fact rather than something the
             reader has to work out across seven rows. Ties are all marked. */
          const best = rmFit
            ? rmFit.reduce((a,x) => (a == null || x.marked < a) ? x.marked : a, null)
            : null
          return (
            <div key={m.k} style={{marginBottom:10}}>
              <button onClick={()=>{ saveTrainingStyle({oneRmMethod:m.k}, user?.uid); setTsTick(tsTick+1) }}
                style={{...btn(on),fontSize:10,padding:'4px 10px'}}>
                {m.name} ({m.year})
              </button>
              {f ? (
                <span style={{fontFamily:'monospace',fontSize:9,marginLeft:8,
                  color: f.marked === best ? C.green : C.amber}}>
                  {f.marked} of {f.lifts} outside range
                  {f.refusedRows ? ` · ${f.refusedRows} refused` : ''}
                  {f.marked === best && rmFit.length > 1 ? ' · fewest' : ''}
                </span>
              ) : null}
              <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
                marginTop:3,lineHeight:1.6}}>
                {m.equation} · {m.curve} · best at {m.bestAt}<br/>
                GOOD: {m.advantage}<br/>
                BAD: {m.disadvantage}
              </div>
            </div>
          )
        })}
      </details>

      <div style={{...widget,display:'flex',flexWrap:'wrap',gap:6,alignItems:'center'}}>
        <span style={{...lbl,marginBottom:0,marginRight:6}}>WINDOW</span>
        {SHOWN_WINDOWS.map(w => (
          <button key={w.key} style={{...btn(cfg.key===w.key, cfg.key===w.key?C.accent:undefined),fontSize:10,padding:'5px 10px'}}
            onClick={()=>setWin(w.key)}>{w.label}</button>
        ))}
      </div>

      <div style={{display:'flex',flexWrap:'wrap',gap:10}}>
        {card('WORKOUTS', String(A.sessions), cfg.label, C.accent)}
        {card('TOTAL SETS', fmtNum(A.sets), A.sessions?('~'+fmtNum(A.sets/A.sessions)+' / workout · L+R = 1'):'L+R = 1 set', C.text)}
        {card('TOTAL REPS', fmtNum(A.reps), A.sessions?('~'+fmtNum(A.reps/A.sessions)+' / workout'):'', C.text)}
        {/* THE STAMP, on the table's basis. The subtitle names the window
            because the table's BEST column is ALL-TIME on purpose, so the two
            can legitimately differ in SCOPE now that they agree on BASIS. An
            em dash when no session in the window carries a stamp, never a zero. */}
        {card('BEST SET LOAD',
          sTop.lb == null ? '—' : fmtNum(sTop.lb)+' lb',
          sTop.lb == null
            ? 'no frozen load figure in this window'
            : 'heaviest frozen effective load in this window'
              + (sTop.exId != null ? ' · ' + (EXERCISE_NAMES[sTop.exId] || ('#'+sTop.exId)) : ''),
          C.green)}
      </div>

      {P ? (
        <div style={{...widget,display:'flex',flexWrap:'wrap',gap:18,alignItems:'center'}}>
          <span style={lbl}>VS PREVIOUS {cfg.label}</span>
          <span style={{fontFamily:'monospace',fontSize:13,color:deltaColor,fontWeight:700}}>SETS {fmtPct(setDelta)}</span>
          <span style={{fontFamily:'monospace',fontSize:13,color:(repDelta==null?C.dimGray:(repDelta>=0?C.green:C.amber))}}>REPS {fmtPct(repDelta)}</span>
          <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>prior: {P.sessions} workouts · {fmtNum(P.sets)} sets · {fmtNum(P.reps)} reps</span>
        </div>
      ) : null}

      {/* SILENT WHEN THERE ARE NONE -- the BodyweightWidget rule: says
          nothing unless there is something to say. A panel reading
          "no notes" on every window is noise. */}
      {sessionNotes.length > 0 ? (
        <div style={widget}>
          <span style={lbl}>SESSION NOTES — {sessionNotes.length} IN THIS {cfg.label}</span>
          <div style={{display:'flex',flexDirection:'column',gap:7,marginTop:6}}>
            {sessionNotes.map(e => (
              <div key={e.date+'_'+e.session} style={{display:'flex',gap:10,
                alignItems:'flex-start',flexWrap:'wrap'}}>
                <span style={{fontFamily:'monospace',fontSize:10,color:C.readout,
                  minWidth:92,flexShrink:0}}>
                  {e.date} {e.session}
                </span>
                <span style={{fontFamily:'monospace',fontSize:11,color:C.textSec,
                  lineHeight:1.5,whiteSpace:'pre-wrap',flex:1,minWidth:180}}>
                  {e.notes}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {series.length > 0 ? (
        <div style={widget}>
          <span style={lbl}>SETS PER WORKOUT</span>
          <div style={{display:'flex',alignItems:'flex-end',gap:3,height:90,marginTop:6}}>
            {series.map((sx,i) => {
              const h = Math.max(3, Math.round((sx.sets/maxSets)*84))
              return <div key={i} title={sx.date+' · '+sx.sets+' sets'}
                style={{flex:'1 1 0',minWidth:4,maxWidth:22,height:h,background:C.accent,
                  opacity:0.4+0.6*(sx.sets/maxSets),borderRadius:'2px 2px 0 0'}}/>
            })}
          </div>
          <div style={{display:'flex',justifyContent:'space-between',marginTop:4}}>
            <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>{series[0].date}</span>
            <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>{series[series.length-1].date}</span>
          </div>
        </div>
      ) : null}

      {/* WHAT THIS TABLE COULD NOT PRICE — F1 on the STRENGTH surface. This
          is the table that actually shows the em dashes, so it is the one
          place a reader most needs to be told why. Measured on Greg's log:
          SINCE LAST through 30 DAYS are effectively fully priced, 90 DAYS is
          290 of 409 and ALL TIME 290 of 540, so the line appears on exactly
          the retrospective windows where the dashes appear. Same
          loadCoverage the ANALYZE tab and the printed note read. */}
      {sCov.priceable && sCov.priced < sCov.priceable ? (
        <div style={{...widget, borderLeft:'2px solid '+C.amber}}>
          <span style={lbl}>LOAD COVERAGE</span>
          <div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'center',marginTop:4}}>
            <span style={{fontFamily:'monospace',fontSize:12,color:C.amber,fontWeight:700}}>
              {fmtNum(sCov.priced)} of {fmtNum(sCov.priceable)}
            </span>
            <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>
              logged exercises in this window carry a load figure
            </span>
            {sCov.earliest ? (
              <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginLeft:'auto'}}>
                earliest {sCov.earliest}
              </span>
            ) : null}
          </div>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
            display:'block',marginTop:6,lineHeight:1.6}}>
            An em dash in START, LATEST or BEST means no frozen load figure &mdash; never a
            measured zero. Effective load is frozen on each workout at save time, so a
            session logged before this app computed one carries none; its reps and sets
            still count, and the &times; column includes them.
          </span>
        </div>
      ) : null}

      {/* WEEKLY SETS BY SECTION. The work-done readout, in the unit the
          verdicts are actually decided in: balanceOf compares weekly SETS
          against a landmark, and under the HIT volume model it falls through
          to the program's prescribed SLOT share. Both are counts. The figure
          is per CALENDAR week, never per program week -- since cycle schedules
          landed a program week is one turn of the pattern while a volume
          landmark is physiological and per seven days. An L set and an R set
          are ONE set of work per side; the landmarks are calibrated for one. */}
      {gRows.length > 0 ? (
        <div style={widget}>
          <span style={lbl}>WEEKLY SETS BY SECTION{gHasLandmark ? ' (LANDMARK)' : ''}</span>
          <div style={{marginTop:6}}>
            {gRows.map(g => {
              /* Against the landmark where there is one, capped so an
                 over-trained section cannot draw past the end of the bar.
                 Where the landmark is withheld the bar has no absolute
                 meaning, so it is drawn RELATIVE to the most-trained section
                 and the footnote says so -- a bar against a missing target
                 would be a bar against nothing. */
              const frac = g.landmark != null
                ? Math.min(100, (g.weeklySets / g.landmark) * 100)
                : (g.weeklySets / gMaxWeekly) * 100
              return (
                <div key={g.label} style={{display:'flex',gap:8,alignItems:'center',
                  padding:'3px 0',flexWrap:'wrap'}}>
                  <span style={{fontFamily:'monospace',fontSize:11,color:C.text,
                    width:92,flexShrink:0}}>{g.label}</span>
                  <span style={{fontFamily:'monospace',fontSize:11,color:C.readout,
                    width:38,textAlign:'right'}}>{g.weeklySets.toFixed(1)}</span>
                  <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,
                    width:32,textAlign:'right'}}>{g.landmark != null ? '('+g.landmark+')' : ''}</span>
                  <span style={{fontFamily:'monospace',fontSize:10,color:C.accent,
                    letterSpacing:'-0.05em'}}>{RBTS_REPORTS.barText(frac, 16)}</span>
                  <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>
                    {g.sets} sets
                  </span>
                  {g.balance !== 'OK' && g.balance !== 'EXEMPT' && g.balance !== 'NONE' ? (
                    <span style={{...pill(BALANCE_COLOR[g.balance]),fontSize:9}}>
                      {g.balance}
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
            display:'block',marginTop:8,lineHeight:1.6}}>
            {gHasLandmark
              ? 'Sets per CALENDAR week over this window, against the landmark in parentheses. A left set and a right set count as one set of work.'
              : "Your volume model is HIT, so weekly-set landmarks are withheld — one set to failure measured against a 10-sets-a-week landmark would read UNDER forever. The bar is relative to your most-trained section, and balance falls through to your program's prescribed share. A left set and a right set count as one set of work."}
          </span>
        </div>
      ) : null}

      {(() => {
        /* ── EXERCISE PROGRESSION ─────────────────────────────────────────
           An IIFE so the filter, the sort and the footnote tests all read the
           SAME row set. Footnotes driven off `exRows` while the table renders
           a filtered subset would announce a marker that is not on screen. */
        const groupsPresent = []
        exRows.forEach(r => { if (groupsPresent.indexOf(r.group) < 0) groupsPresent.push(r.group) })
        groupsPresent.sort()
        const filtered = exGrp === 'All' ? exRows : exRows.filter(r => r.group === exGrp)
        const shown = sortExRows(filtered, exSort)
        const stranded = exGrp !== 'All' && groupsPresent.indexOf(exGrp) < 0

        const hdr = (label, key, align) => {
          const on = exSort.key === key
          const arrow = on ? (exSort.dir === 'desc' ? ' ▾' : ' ▴') : ''
          return (
            <th style={{padding:0,textAlign:align||'left'}}>
              <button onClick={()=>setExSort(on
                  ? (exSort.dir === 'desc' ? { key, dir:'asc' } : { key:'engine', dir:'desc' })
                  : { key, dir:'desc' })}
                title={on ? 'Sort ascending, then back to default order' : 'Sort by this column'}
                style={{background:'none',border:'none',cursor:'pointer',padding:'4px 6px',
                  width:'100%',textAlign:align||'left',fontFamily:'monospace',fontSize:11,
                  letterSpacing:'0.04em',color:on?C.accent:C.dimGray}}>
                {label}{arrow}
              </button>
            </th>
          )
        }
        const td = {padding:'4px 6px'}

        return (
      <div style={widget}>
        <div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'baseline'}}>
          <span style={{...lbl,marginBottom:0}}>
            EXERCISE PROGRESSION {cfg.key==='last' ? '(LATEST WORKOUT)' : '(WITHIN WINDOW)'}
          </span>
          <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
            {shown.length === exRows.length
              ? exRows.length + ' lifts'
              : 'showing ' + shown.length + ' of ' + exRows.length}
            {exSort.key !== 'engine' ? ' · sorted' : ''}
          </span>
          {exSort.key !== 'engine' ? (
            <button onClick={()=>setExSort({ key:'engine', dir:'desc' })}
              style={{background:'none',border:'none',color:C.dimGray,cursor:'pointer',
                fontFamily:'monospace',fontSize:9,padding:0}}>✕ DEFAULT ORDER</button>
          ) : null}
        </div>
        {/* THE GROUP FILTER. The same affordance the LIBRARY tab has had since
            it was written, which STRENGTH never got -- and ALL TIME is 80 rows
            across 14 sections. Only groups PRESENT in the window are offered:
            a button that can only ever empty the table is not a filter. */}
        {groupsPresent.length > 1 ? (
          <div style={{display:'flex',flexWrap:'wrap',gap:4,marginTop:8}}>
            <button style={{...btn(exGrp==='All',C.accent),fontSize:9,padding:'3px 7px'}}
              onClick={()=>setExGrp('All')}>All</button>
            {groupsPresent.map(g => (
              <button key={g}
                style={{...btn(exGrp===g,(GROUP_META[g]&&GROUP_META[g].color)||C.accent),fontSize:9,padding:'3px 7px'}}
                onClick={()=>setExGrp(exGrp===g?'All':g)}>{g}</button>
            ))}
          </div>
        ) : null}
        <div style={{overflowX:'auto',marginTop:6}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontFamily:'monospace',fontSize:11}}>
            <thead>
              <tr>
                {hdr('EXERCISE','name')}
                {/* SESSIONS, not sets -- `r.n` is one entry per log entry.
                    The PWA header was already the honest `×`; it is spelled out
                    now so the two apps say the same word. */}
                {hdr('SESSIONS','n')}
                {hdr('LAST','last')}
                {hdr('START','start')}
                {hdr('LATEST','latest')}
                {hdr('Δ LOAD','delta')}
                {hdr('BEST','best')}
                {hdr('EST. MAX','est')}
                {hdr('BEST MAX','bestmax')}
                {/* % OF BEST, renamed from % OF MAX 2026-10-07: the figure is
                    the LATEST working load over the best estimated max, and it
                    sat third in a run where a reader divides the first two.
                    329 / 845 / 28, where 329/845 is 39. */}
                {hdr('% OF BEST','pct')}
              </tr>
            </thead>
            <tbody>
              {shown.map(r => {
                const basis = basisNote(r.provMix)
                const partial = r.nLoaded < r.n
                const gMeta = GROUP_META[r.group]
                return (
                <tr key={r.id} style={{borderTop:'1px solid rgba(255,255,255,0.06)',color:C.textSec}}>
                  <td style={{...td,color:C.text}}>
                    <div style={{display:'flex',gap:6,alignItems:'baseline',flexWrap:'wrap'}}>
                      <span style={{...pill((gMeta&&gMeta.color)||C.accent),fontSize:8}}>{r.group}</span>
                      <span>{r.name}</span>
                      {/* STALE, NOT WITHHELD (N9, 2026-11-10). On ALL TIME a third of the
                          rows wear a PR and two thirds of those sit on lifts not trained in
                          over a month -- a record set in August, beside a dimmed LAST date
                          and an EX_DORMANT verdict on the other tab. Every badge is correct;
                          what it must stop doing is reading as NEWS. Dimmed past the SAME
                          threshold the LAST column uses, so one lift is never bright in one
                          column and dim in another. The rule is the ENGINE's (prIsStale), so
                          the two apps and the two tabs cannot disagree. */}
                      {r.isPR ? <span style={{...pill(r.prStale?C.dimGray:C.green),
                        ...(r.prStale?{opacity:0.65}:{})}}
                        title={r.prStale
                          ? `Best priced session for this lift, but it was ${r.daysSince} days ago`
                          : 'Best priced session for this lift, and it is the most recent one'}>PR</span> : null}
                    </div>
                    {/* THE BASIS, named in place rather than footnoted: the
                        reader needs to know WHICH bases before the number means
                        anything, and a bare marker would send them hunting. */}
                    {basis ? (
                      <div title={basis.mixed
                          ? 'This span mixes load bases, so part of the change may be a different kind of load figure rather than a change in strength.'
                          : 'Every figure for this lift was stamped by an earlier version of the load model.'}
                        style={{fontFamily:'monospace',fontSize:9,marginTop:2,
                          color: basis.mixed ? C.amber : C.dimGray}}>
                        {basis.text}
                      </div>
                    ) : null}
                  </td>
                  {/* PRICED OF LOGGED. 46 of 80 rows on Greg's ALL TIME window
                      carry unpriced sessions inside their own span -- #1
                      Standing Band Chest Press is priced in 18 of 37 -- and the
                      row said 37 with nothing to mark the other 19. nLoaded and
                      skippedGaps were both on the row and rendered nowhere. */}
                  <td style={{...td,color:partial?C.amber:C.textSec}}
                    title={partial
                      ? r.nLoaded + ' of ' + r.n + ' sessions carry a frozen load figure; the load columns describe only those.'
                      : r.n + ' sessions, all priced'}>
                    {partial ? r.nLoaded + '/' + r.n : r.n}
                    {r.skippedGaps > 0 ? <span style={{color:C.dimGray}}> *</span> : null}
                  </td>
                  {/* LAST. The engine has returned lastDate all along and
                      neither tab rendered it. Dimmed past DORMANT_DAYS. */}
                  <td style={{...td,whiteSpace:'nowrap',
                      color: r.daysSince != null && r.daysSince >= RBTS_REPORTS.CONST.DORMANT_DAYS
                        ? C.deload : C.dimGray}}
                    title={r.lastDate + (r.daysSince != null ? ' · ' + r.daysSince + 'd ago' : '')}>
                    {r.lastDate ? String(r.lastDate).slice(5) : '—'}
                  </td>
                  <td style={td}>{RBTS_REPORTS.fmtLb(r.firstTop)}{r.carriedFrom ? <span style={{color:C.dimGray}}> &#8249;</span> : null}</td>
                  <td style={td}>{RBTS_REPORTS.fmtLb(r.lastTop)}</td>
                  <td style={{...td,color:(r.deltaPct==null?C.dimGray:(r.deltaPct>=0?C.green:C.amber))}}>{fmtPct(r.deltaPct)}</td>
                  <td style={{...td,color:C.green}}>{RBTS_REPORTS.fmtLb(r.allTimeBest)}</td>
                  <td style={{...td,color:C.text}}>{fmtRm(r.oneRm.estMax, r.oneRm.outOfRange)}</td>
                  <td style={{...td,color:C.green}}>{fmtRm(r.oneRm.bestMax)}</td>
                  <td style={td}>{fmtRmPct(r.oneRm.pctOfMax)}</td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {shown.length === 0 ? (
          <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,
            textAlign:'center',padding:24}}>
            {stranded
              ? 'No ' + exGrp + ' work in this window. Widen the window, or clear the filter.'
              : 'NO LIFTS MATCH FILTER'}
          </div>
        ) : null}
        {/* The carry-in marker. A window holding one session for a lift has
            no START of its own, so the module seeds it from that lift's last
            outing BEFORE the window -- otherwise START and LATEST are the same
            reading and the delta is a meaningless 0%. Marked rather than
            silent, because the figure comes from outside the period named at
            the top of the tab. */}
        {/* THE SCOPE NOTE. Four columns move with the WINDOW button and three
            do not: BEST, EST. MAX and BEST MAX are ALL-TIME on purpose. That
            was documented in the engine and said nowhere on screen. */}
        <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8,lineHeight:1.6}}>
          SESSIONS, START, LATEST and Δ LOAD are WITHIN the window above. BEST,
          EST. MAX and BEST MAX are ALL-TIME and do not move when the window does
          — a demonstrated capacity should not change because you changed the period
          you are looking at. % OF BEST is the LATEST working load against BEST MAX,
          so it is not EST. MAX divided by BEST MAX.
        </span>
        {/* EVERY FOOTNOTE BELOW TESTS `shown`, NOT `exRows`. Driving them off
            the unfiltered set would announce a marker that is not on screen. */}
        {shown.some(r => r.carriedFrom) ? (
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8}}>
            &#8249; START carried in from this lift's previous session, before the window —
            only one session in this period
          </span>
        ) : null}
        {shown.some(r => r.nLoaded < r.n) ? (
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8}}>
            <span style={{color:C.amber}}>18/37</span> in SESSIONS means 18 of 37 sessions
            carry a frozen load figure — the load columns describe only those, while
            SESSIONS counts them all. An em dash is an absent figure, never a measured zero.
          </span>
        ) : null}
        {shown.some(r => r.skippedGaps > 0) ? (
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8}}>
            * the START → LATEST comparison steps over at least one unpriced session
            INSIDE the span, so it compares across a stretch it did not fully measure
          </span>
        ) : null}
        {shown.some(r => r.provMix && r.provMix.mixed) ? (
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8}}>
            <span style={{color:C.amber}}>≠</span> this lift's span MIXES LOAD BASES, so
            part of the change may be a different kind of load figure rather than a change
            in strength. MEASURED is a force-scale reading, MODELED is geometry resolved,
            and RATED is the degraded fallback written when the gear or geometry could not
            be resolved — so a RATED reading between computed ones is a measurement
            artifact. A name with no ≠ is an older model era, uniform across the span.
          </span>
        ) : null}
        {shown.some(r => r.oneRm.outOfRange) ? (
          <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8}}>
            ! beyond this method's validated rep range — the estimate still prints, marked
          </span>
        ) : null}
        {/* WHAT THIS METHOD COULD NOT PRICE. Without this the table shows a
            figure from weeks ago as though it were the latest: a set too long
            for the chosen equation is refused, drops out of the series, and
            EST. MAX silently falls back to the newest session that could be
            estimated. Found in a browser 2026-09-15 on a 24-rep set under
            Brzycki. The reason comes from the engine, so it names the method,
            the rep count, and Lombardi as the way out. */}
        {shown.filter(r => r.oneRm.refusedN).map(r => (
          <span key={r.id} style={{fontFamily:'monospace',fontSize:9,color:C.amber,display:'block',marginTop:8}}>
            NOT ESTIMATED — {r.name}: {r.oneRm.refusedN} session(s) could not be
            estimated, the most recent on {r.oneRm.refusedLastDate}. The EST. MAX
            above is from the last session that could be. {r.oneRm.refusedBasis}
          </span>
        ))}
        {/* THE BASIS NOTE, corrected 2026-10-07. It read "Load = estimated band
            resistance (midpoint of each band's range; doubled/stacked bands
            summed). Volume = load × reps." -- which is the RATED basis these
            columns were moved OFF on 2026-10-01, when START / LATEST / Δ / BEST
            went onto the frozen effectiveLoad stamp to stop disagreeing with
            EST. MAX in the same row. The sentence survived the change and told
            the reader the figures were band midpoints when they are stretch-,
            gear- and fold-resolved stamps -- the two differ by 38% on Greg's own
            30-day window. It also described a volume column this table has not
            had since the same change. */}
        <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,display:'block',marginTop:8}}>
          Load is each workout's FROZEN EFFECTIVE LOAD — the stamp written at save time from
          the bands, the gear, the stretch and the fold, read at the hardest point of the rep.
          It is not the band's rated midpoint, and it is not comparable to a free-weight
          poundage.
        </span>
      </div>
        )
      })()}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// PROGRAM BUILDER (minimal) — author split + length + deload policy + exercises.
// Saves to rbts_customPrograms (merged into PROGRAMS at load). v1 puts every
// picked exercise into that day's accessories; technique editor is omitted.
// ─────────────────────────────────────────────────────────────────────────────
function newProgramId() { return 'c' + Date.now() }

function ProgramBuilder({ onSaved, onCancel }) {
  const SP = RBTS_PHASE1?.SPLITS || {}
  const splitIds = Object.keys(SP)
  const [name, setName] = useState('')
  const [splitId, setSplitId] = useState(splitIds.includes('upper_lower') ? 'upper_lower' : (splitIds[0] || 'body_part_5'))
  const [lengthWeeks, setLengthWeeks] = useState(6)
  const [every, setEvery] = useState(6)
  const [style, setStyle] = useState('intensity')
  const [scope, setScope] = useState('week')
  const [picks, setPicks] = useState({})
  const [activeDay, setActiveDay] = useState(0)
  const [exSearch, setExSearch] = useState('')
  const [exGrp, setExGrp] = useState('All')        // muscle-group filter for the picker
  const [techs, setTechs] = useState({})        // { workingWeek: [{day, exId, technique, primary}] }
  const [issues, setIssues] = useState(null)    // validation results awaiting confirm

  const days = (SP[splitId] && SP[splitId].days) || ['C','D','E','F','G']
  const dayKey = days[activeDay] || days[0]
  const fieldLbl = { fontFamily:'monospace', fontSize:10, color:C.textSec, letterSpacing:'0.08em', display:'flex', flexDirection:'column', gap:3 }
  const techKeys = Object.keys(TECHNIQUES)
  const lenN = Math.max(2, Number(lengthWeeks) || 6)
  const evN = Math.max(0, Number(every) || 0)
  const isDload = w => evN >= 1 && w <= lenN && w % evN === 0
  const workingWeeks = []
  for (let _w = 1; _w <= lenN; _w++) if (!isDload(_w)) workingWeeks.push(_w)
  const mutTech = (wk, fn) => setTechs(prev => {
    const arr = (prev[wk] || []).slice(); fn(arr)
    return { ...prev, [wk]: arr }
  })
  const addTech = wk => mutTech(wk, a => a.push({ day:days[0], exId:'', technique:'none', primary:false }))
  const rmTech  = (wk,i) => mutTech(wk, a => a.splice(i,1))
  const setTech = (wk,i,field,val) => mutTech(wk, a => { a[i] = { ...a[i], [field]:val } })

  const toggleEx = (day, id) => setPicks(prev => {
    const cur = (prev[day] || []).slice()
    const i = cur.indexOf(id)
    if (i >= 0) cur.splice(i, 1); else cur.push(id)
    return { ...prev, [day]: cur }
  })
  const dayLbl = d => (SP[splitId] && SP[splitId].dayLabels && SP[splitId].dayLabels[d]) || String(d).toUpperCase()
  const buildProgram = () => {
    // Day's exercises = union of the day picker + every weekly-plan row naming
    // that day. Sessions are static per day (exercises show every week); only
    // techniques vary by week.
    const priSet = {}, accSet = {}
    days.forEach(d => { priSet[d] = new Set(); accSet[d] = new Set(picks[d] || []) })
    workingWeeks.forEach(wk => (techs[wk] || []).forEach(e => {
      if (e && e.exId !== '' && accSet[e.day]) {
        if (e.primary) priSet[e.day].add(Number(e.exId))
        else           accSet[e.day].add(Number(e.exId))
      }
    }))
    const sessions = {}
    days.forEach(d => {
      const pri = {}, acc = {}
      ;[...priSet[d]].sort((a,b) => EX_CLASS_RANK[exClass(a)] - EX_CLASS_RANK[exClass(b)])  // compound → iso
        .forEach(id => { pri['ex'+id] = id })
      ;[...accSet[d]].forEach(id => { if (!priSet[d].has(id)) acc['ex'+id] = id })
      sessions[d] = { primary:pri, accessories:acc }
    })
    const techniques = {}
    workingWeeks.forEach(wk => {
      const list = (techs[wk] || []).filter(e =>
        e && e.exId !== '' && e.technique && e.technique !== 'none'
      ).map(e => ({ session:e.day, slot:'ex'+e.exId, technique:e.technique }))
      if (list.length) techniques['week'+wk] = list
    })
    return {
      id: newProgramId(), custom: true,
      name: name.trim() || ('Custom ' + ((SP[splitId] && SP[splitId].label) || splitId)),
      splitId, lengthWeeks: lenN,
      deloadPolicy: { every: evN, style, scope },
      sessions, techniques,
    }
  }
  // Validate against the CLAUDE.md rules. Limits are PER WORKOUT (a week+day
  // occurrence), not per week. iso/compound *type* isn't checkable (no per-
  // exercise classification in the runtime) — only the focus-group size is.
  const validateProgram = (prog) => {
    const out = []
    days.forEach(d => {
      const s = prog.sessions[d]
      const prims = Object.values(s.primary)
      const na = Object.keys(s.accessories).length
      if (prims.length + na === 0) out.push({ level:'error', msg:'Day ' + dayLbl(d) + ' has no exercises.' })
      prims.forEach(id => {
        if (exClass(id) === 'other')
          out.push({ level:'error', msg:(EXERCISE_NAMES[id] || ('#'+id)) + ' is a mobility/stretch/carry move — not a primary lift (' + dayLbl(d) + ').' })
      })
      const iso = prims.filter(id => exClass(id) === 'iso').length
      const comp = prims.filter(id => exClass(id) === 'comp').length
      if (prims.length === 1) {
        out.push({ level:'warn', msg:'Day ' + dayLbl(d) + ' primary has 1 lift — a focus group is one isolation + 1–2 compounds.' })
      } else if (prims.length >= 2) {
        if (iso === 0)  out.push({ level:'warn', msg:'Day ' + dayLbl(d) + ' primary has no isolation lift — lead with one isolation.' })
        if (iso > 1)    out.push({ level:'warn', msg:'Day ' + dayLbl(d) + ' primary has ' + iso + ' isolation lifts — use just one.' })
        if (comp === 0) out.push({ level:'warn', msg:'Day ' + dayLbl(d) + ' primary has no compound lift — pair the isolation with 1–2 compounds.' })
        if (comp > 2)   out.push({ level:'warn', msg:'Day ' + dayLbl(d) + ' primary has ' + comp + ' compounds — max 2 (iso/comp/comp triplet).' })
      }
    })
    workingWeeks.forEach(wk => {
      const byDay = {}
      ;(techs[wk] || []).forEach(e => {
        if (e && e.exId !== '' && e.technique && e.technique !== 'none')
          (byDay[e.day] = byDay[e.day] || []).push(e)
      })
      Object.keys(byDay).forEach(d => {
        const rows = byDay[d]
        if (rows.length > 2) out.push({ level:'warn', msg:'Wk ' + wk + ' ' + dayLbl(d) + ' workout has ' + rows.length + ' high-intensity techniques — max 2 per workout.' })
        const exs = rows.map(r => r.exId)
        if (new Set(exs).size < exs.length) out.push({ level:'warn', msg:'Wk ' + wk + ' ' + dayLbl(d) + ' stacks 2 techniques on the same exercise — use different exercises.' })
      })
    })
    const exDays = {}
    days.forEach(d => {
      Object.values(prog.sessions[d].primary).concat(Object.values(prog.sessions[d].accessories)).forEach(id => {
        (exDays[id] = exDays[id] || []).push(d)
      })
    })
    Object.keys(exDays).forEach(id => {
      if (exDays[id].length > 1) out.push({ level:'warn', msg:(EXERCISE_NAMES[id] || ('#'+id)) + ' is used on multiple days (' + exDays[id].map(dayLbl).join(', ') + ').' })
    })
    return out
  }
  const save = (force) => {
    const prog = buildProgram()
    const found = validateProgram(prog)
    if (found.length && !force) { setIssues({ prog, list: found }); return }
    saveCustomProgram(prog)
    onSaved()
  }
  const canSave = days.some(d => (picks[d] || []).length > 0) ||
    workingWeeks.some(wk => (techs[wk] || []).some(e => e.exId !== ''))
  const allExOpts = Object.keys(EXERCISE_NAMES).map(Number)
  const exIds = Object.keys(EXERCISE_NAMES).map(Number).filter(id => {
    const nameOk = !exSearch || (EXERCISE_NAMES[id] || '').toLowerCase().includes(exSearch.toLowerCase())
    const grpOk  = exGrp === 'All' || exGroup(id).label === exGrp
    return nameOk && grpOk
  })

  return (
    <div style={{...widget, border:'1px solid '+C.accentDim, display:'flex', flexDirection:'column', gap:8}}>
      <span style={lbl}>NEW PROGRAM</span>
      <input style={inputStyle} placeholder="Program name" value={name} onChange={e=>setName(e.target.value)} />
      <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
        <label style={fieldLbl}>SPLIT
          <select style={{...inputStyle,width:170}} value={splitId}
            onChange={e=>{setSplitId(e.target.value); setPicks({}); setActiveDay(0)}}>
            {splitIds.map(s=><option key={s} value={s}>{(SP[s] && SP[s].label) || s}</option>)}
          </select>
        </label>
        <label style={fieldLbl}>LENGTH (weeks)
          <input type="number" min="2" max="16" style={{...inputStyle,width:80}}
            value={lengthWeeks} onChange={e=>setLengthWeeks(e.target.value)} />
        </label>
      </div>
      <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
        <label style={fieldLbl}>DELOAD EVERY (0=never)
          <input type="number" min="0" max="16" style={{...inputStyle,width:80}}
            value={every} onChange={e=>setEvery(e.target.value)} />
        </label>
        <label style={fieldLbl}>STYLE
          <select style={{...inputStyle,width:120}} value={style} onChange={e=>setStyle(e.target.value)}>
            <option value="intensity">intensity</option>
            <option value="volume">volume</option>
            <option value="rest">rest</option>
          </select>
        </label>
        <label style={fieldLbl}>SCOPE
          <select style={{...inputStyle,width:110}} value={scope} onChange={e=>setScope(e.target.value)}>
            <option value="week">week</option>
            <option value="session">session</option>
          </select>
        </label>
      </div>
      <span style={lbl}>EXERCISES PER DAY</span>
      <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,lineHeight:1.5}}>
        Pick what you do on each day. These repeat every week — your split rotates
        the days automatically (e.g. Upper, Lower, Upper, Lower across your schedule).
      </span>
      <div style={{display:'flex', gap:6, flexWrap:'wrap'}}>
        {days.map((d,i)=>(
          <button key={d} style={btn(activeDay===i)} onClick={()=>setActiveDay(i)}>
            {((SP[splitId] && SP[splitId].dayLabels && SP[splitId].dayLabels[d]) || d)} ({(picks[d]||[]).length})
          </button>
        ))}
      </div>
      {/* Muscle-group filter — names don't always reveal the primary muscle. */}
      <div style={{display:'flex', gap:4, flexWrap:'wrap'}}>
        {ALL_GROUPS.map(g => (
          <button key={g} style={{...btn(exGrp===g), fontSize:10, padding:'4px 8px'}}
            onClick={()=>setExGrp(g)}>{g}</button>
        ))}
      </div>
      <input style={inputStyle} placeholder={'Search exercises for '+((SP[splitId] && SP[splitId].dayLabels && SP[splitId].dayLabels[dayKey]) || dayKey)+'…'} value={exSearch}
        onChange={e=>setExSearch(e.target.value)} />
      <div style={{maxHeight:200, overflowY:'auto', border:'1px solid '+C.bgInput, borderRadius:4}}>
        {exIds.length === 0 &&
          <div style={{padding:'6px 8px',fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
            No exercises match — try a different group or clear the search.
          </div>}
        {exIds.map(id => {
          const on = (picks[dayKey] || []).includes(id)
          const grp = exGroup(id)
          return (
            <div key={id} onClick={()=>toggleEx(dayKey, id)}
              style={{padding:'4px 8px', fontFamily:'monospace', fontSize:11, cursor:'pointer',
                display:'flex', justifyContent:'space-between', alignItems:'center', gap:8,
                color: on ? '#000' : C.textSec, background: on ? C.accent : 'transparent',
                borderBottom:'1px solid '+C.bgInput}}>
              <span>{on ? '✓ ' : '  '}#{id} {EXERCISE_NAMES[id]}</span>
              <span style={{fontSize:9, color: on ? '#000' : grp.color, opacity: on ? 0.7 : 1,
                whiteSpace:'nowrap'}}>{grp.label}</span>
            </div>
          )
        })}
      </div>

      <span style={lbl}>TECHNIQUES BY WEEK — optional intensifiers (drop sets, rest-pause…)</span>
      <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,lineHeight:1.5}}>
        Optional. Your exercises (above) stay the same every week — this only layers a
        high-intensity technique onto a specific lift on a specific week of the block,
        and lets you mark a lift PRI (primary). Leave it empty for a plain program.
      </span>
      <div style={{display:'flex', flexDirection:'column', gap:8}}>
        {workingWeeks.map(wk => {
          const rows = techs[wk] || []
          return (
            <div key={wk} style={{border:'1px solid '+C.bgInput, borderRadius:4, padding:'6px 8px'}}>
              <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:4}}>
                <span style={{fontFamily:'monospace', fontSize:11, color:C.textSec}}>WEEK {wk} · {rows.length}/12</span>
                {rows.length < 12 &&
                  <button style={{...btn(false),fontSize:10,padding:'3px 8px'}} onClick={()=>addTech(wk)}>+ exercise</button>}
              </div>
              {rows.map((r,i) => (
                <div key={i} style={{display:'flex', gap:4, flexWrap:'wrap', marginBottom:3}}>
                  <select style={{...inputStyle,width:90,fontSize:10}} value={r.day}
                    onChange={e=>setTech(wk,i,'day',e.target.value)}>
                    {days.map(d=><option key={d} value={d}>{d}</option>)}
                  </select>
                  <select style={{...inputStyle,width:160,fontSize:10}} value={r.exId}
                    onChange={e=>setTech(wk,i,'exId',e.target.value)}>
                    <option value="">— exercise —</option>
                    {allExOpts.map(id=><option key={id} value={id}>#{id} {EXERCISE_NAMES[id]}</option>)}
                  </select>
                  <select style={{...inputStyle,width:150,fontSize:10}} value={r.technique}
                    onChange={e=>setTech(wk,i,'technique',e.target.value)}>
                    <option value="none">none</option>
                    {techKeys.map(k=><option key={k} value={k}>{k}</option>)}
                  </select>
                  <button title="Mark as a primary (main) lift for this day"
                    style={{...btn(!!r.primary,C.amber),fontSize:10,padding:'3px 8px'}}
                    onClick={()=>setTech(wk,i,'primary',!r.primary)}>PRI</button>
                  <button style={{...btn(false,C.red),fontSize:10,padding:'3px 8px'}} onClick={()=>rmTech(wk,i)}>✕</button>
                </div>
              ))}
              {rows.length === 0 &&
                <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>no exercises</span>}
            </div>
          )
        })}
      </div>

      {issues &&
        <div style={{border:'1px solid '+C.amber, borderRadius:4, padding:'8px 10px'}}>
          <span style={lbl}>VALIDATION — {issues.list.length} item(s)</span>
          {issues.list.map((it,i) => (
            <div key={i} style={{fontFamily:'monospace', fontSize:11, marginTop:2,
              color: it.level === 'error' ? C.red : C.amber}}>
              {it.level === 'error' ? '✕ ' : '⚠ '}{it.msg}
            </div>
          ))}
          <div style={{display:'flex', gap:8, marginTop:8}}>
            <button style={{...btn(false,C.green),fontSize:11}}
              onClick={()=>{ saveCustomProgram(issues.prog); onSaved() }}>SAVE ANYWAY</button>
            <button style={{...btn(false),fontSize:11}} onClick={()=>setIssues(null)}>BACK TO EDIT</button>
          </div>
        </div>}

      <div style={{display:'flex', gap:8}}>
        <button disabled={!canSave}
          style={{...btn(false,C.green), ...(canSave?{}:{opacity:0.4,cursor:'not-allowed'})}}
          onClick={()=>save(false)}>SAVE PROGRAM</button>
        <button style={btn(false)} onClick={onCancel}>CANCEL</button>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// PROGRAMS TAB
// ─────────────────────────────────────────────────────────────────────────────
function ProgramsTab({ onProgramsChanged }) {
  const [pi, setPi]     = useState(0)
  const [week, setWeek] = useState(1)
  const [sKey, setSKey] = useState('C')
  const [building, setBuilding] = useState(false)
  const [, setVer] = useState(0)
  const safePi = Math.min(pi, PROGRAMS.length - 1)
  const prog            = PROGRAMS[safePi] || PROGRAMS[0]
  const isDeload        = isDeloadSession(prog, week, sKey)
  /* Resolved ONCE per render. The banner below asked six times, and the empty
     state a seventh. progProtocol is a pure lookup, so this is legibility
     rather than speed: one name to read, and the caution test stops being a
     nested call inside its own condition. Mirrors fitness_app.html. */
  const proto        = RBTS_REPORTS.progProtocol(prog)
  const protoCaution = proto ? RBTS_REPORTS.techCautionOf(proto) : null
  const removeCustom = () => {
    if (!prog.custom) return
    /* A deletion is PERMANENT: it is recorded as a tombstone, propagates
       through Firestore, and since 2026-08-31 rides every backup as well, so
       nothing brings the program back except a REPLACE ALL in the HTML app
       from a file that still holds it. This confirm is the only guard in front
       of that, and the button had none. */
    if (!window.confirm(`Delete "${prog.name || 'this program'}"?

This cannot be undone, and the deletion will follow your backups and your cloud sync to your other devices.`)) return
    /* deleteCustomProgram writes the tombstone itself now -- it used to be
       written here, where a second caller could forget it. */
    deleteCustomProgram(prog.id)
    onProgramsChanged && onProgramsChanged()
    setPi(0); setWeek(1); setSKey(progSplitDays(PROGRAMS[0])[0]); setVer(v=>v+1)
  }
  if (building) {
    return <ProgramBuilder onCancel={()=>setBuilding(false)}
      onSaved={()=>{ setBuilding(false); const i = PROGRAMS.length-1
        onProgramsChanged && onProgramsChanged()
        setPi(i); setWeek(1); setSKey(progSplitDays(PROGRAMS[i])[0]); setVer(v=>v+1) }} />
  }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      <div style={widget}>
        <span style={lbl}>BROWSE PROGRAMS — {PROGRAMS.length} BLOCKS</span>
        <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,display:'block',marginBottom:6}}>
          Reference + builder. To change your active program, use Today → SCHEDULE SETTINGS
        </span>
        <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:10}}>
          {PROGRAMS.map((p,i) => (
            <button key={p.id} style={btn(i===safePi, p.custom?C.deload:undefined)}
              onClick={()=>{setPi(i);setWeek(1);setSKey(progSplitDays(PROGRAMS[i])[0]);}}>
              {p.custom ? ('★'+PROGRAMS.slice(0,i+1).filter(x=>x.custom).length) : 'P'+p.id}</button>
          ))}
          <button style={{...btn(false,C.green),fontWeight:700}} onClick={()=>setBuilding(true)}>+ NEW</button>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <span style={{fontFamily:'monospace',fontSize:15,color:C.readout,
            textShadow:`0 0 8px ${C.accentGlow}`,letterSpacing:'0.06em'}}>
            {prog.custom ? '★ ' : 'PROGRAM '+prog.id+' — '}{prog.name.toUpperCase()}
          </span>
          {prog.custom &&
            <button style={{...btn(false,C.red),fontSize:10,padding:'5px 10px'}}
              onClick={removeCustom}>DELETE</button>}
        </div>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
        <div style={widget}>
          <span style={lbl}>WEEK</span>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            {Array.from({length:progLengthWeeks(prog)},(_,i)=>i+1).map(w => {
              const dl = isDeloadWeek(prog, w)
              return <button key={w} style={btn(week===w, dl?C.deload:undefined)}
                onClick={()=>setWeek(w)}>{dl?w+' DL':w}</button>
            })}
          </div>
          <div style={{marginTop:10}}>
            {isDeload
              ? <span style={{fontFamily:'monospace',fontSize:11,color:C.deload}}>
                  {deloadProtocolText(prog)}
                </span>
              : <>
                  {proto && (
                    <div style={{marginBottom:8}}>
                      {/* Indexed WITHOUT `?.` deliberately, unlike the scheduled row
                          below. progProtocol only ever returns a key that is in
                          TECH_KEYS, and test_program_invariants.cjs asserts TECH_KEYS
                          equals both apps' TECHNIQUES maps exactly -- so a miss here is
                          a SOURCE state that fails a suite, never a runtime state.
                          Optional chaining would turn that caught failure into a
                          silently blank pill. */}
                      <span style={pill(C.amber)}>
                        PROTOCOL: {TECHNIQUES[proto].split(' — ')[0]}
                      </span>
                      <div style={{fontFamily:'monospace',fontSize:11,color:C.text,marginTop:4}}>
                        Applies to EVERY exercise, every working week.
                      </div>
                      <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,marginTop:2}}>
                        {TECHNIQUES[proto]}
                      </div>
                      {protoCaution && (
                        <div style={{fontFamily:'monospace',fontSize:11,color:C.amber,marginTop:4}}>
                          CAUTION — {protoCaution}
                        </div>
                      )}
                    </div>
                  )}
                  <span style={lbl}>WEEK {week} INTENSIFIERS (AS SCHEDULED)</span>
                  {getWeekTechniques(prog, week).map((t,i) => (
                    <div key={i} style={{fontFamily:'monospace',fontSize:11,color:C.amber,marginBottom:2}}>
                      ⚡ {t.session}-{SLOT_LABELS[t.slot]??t.slot}:{' '}
                      <span style={{color:C.text}}>{TECHNIQUES[t.technique]?.split(' — ')[0]}</span>
                    </div>
                  ))}
                  {getWeekTechniques(prog, week).length===0 && !proto &&
                    <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray}}>
                      No intensifiers land this week
                    </div>}
                </>
            }
          </div>
        </div>

        <div style={widget}>
          <span style={lbl}>SESSION</span>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            {progSplitDays(prog).map(s => (
              <button key={s} style={btn(sKey===s,getSessionFocus(prog,s).color)}
                onClick={()=>setSKey(s)}>{dayName(prog,s)}</button>
            ))}
          </div>
          <div style={{marginTop:10,display:'flex',flexDirection:'column',gap:3}}>
            {progSplitDays(prog).map(k => {
              const v = getSessionFocus(prog,k);
              return (
                <div key={k} style={{fontFamily:'monospace',fontSize:10,color:k===sKey?v.color:C.dimGray}}>
                  {dayName(prog,k)} — {v.label}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div style={widget}><SessionView prog={prog} sKey={sKey} week={week}/></div>

      {/* Safety card — content from RBTS_REPORTS.SAFETY_DOC, shared with
          fitness_app.html so the two cannot drift. */}
      <details style={{...widget, borderColor:`${C.amber}55`}}>
        <summary style={{fontFamily:'monospace',fontSize:11,color:C.amber,
          letterSpacing:'0.1em',textTransform:'uppercase',cursor:'pointer',userSelect:'none'}}>
          {RBTS_REPORTS.SAFETY_DOC.title}
        </summary>
        <div style={{marginTop:10,fontFamily:'monospace',fontSize:11,color:C.textSec,lineHeight:1.8}}>
          {RBTS_REPORTS.SAFETY_DOC.sections.map((sec, si) => (
            <div key={si}>
              <div style={{color:C.text,letterSpacing:'0.08em',marginTop:si?10:4}}>{sec.heading}</div>
              {sec.items.map((it, ii) => (
                <div key={ii}>
                  {it[0] ? <b style={{color:C.text}}>{it[0]}</b> : null}{it[0] ? ' ' : null}{it[1]}
                </div>
              ))}
            </div>
          ))}
          <div style={{marginTop:12,paddingTop:8,borderTop:`1px solid ${C.amber}33`,
            color:C.amber,lineHeight:1.6}}>
            {RBTS_REPORTS.SAFETY_DOC.disclaimer}
          </div>
        </div>
      </details>

      <details style={widget}>
        <summary style={{fontFamily:'monospace',fontSize:11,color:C.textSec,
          letterSpacing:'0.1em',textTransform:'uppercase',cursor:'pointer',userSelect:'none'}}>
          ▸ HIGH-INTENSITY TECHNIQUES REFERENCE
        </summary>
        <div style={{marginTop:12,display:'grid',
          gridTemplateColumns:'repeat(auto-fill,minmax(250px,1fr))',gap:8}}>
          {Object.entries(TECHNIQUES).map(([key,desc]) => {
            const [name,detail] = desc.split(' — ')
            return (
              <div key={key} style={{background:C.bgInput,borderRadius:6,
                padding:'8px 12px',border:`1px solid ${C.amber}33`}}>
                <div style={{fontFamily:'monospace',fontSize:11,color:C.amber,marginBottom:3}}>{name}</div>
                <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>{detail}</div>
              </div>
            )
          })}
        </div>
      </details>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// LIBRARY TAB
// ─────────────────────────────────────────────────────────────────────────────
// Parse a timestamp typed as seconds ("117") OR mm:ss ("1:57") OR h:mm:ss.
// Returns a number of seconds, or undefined for blank/invalid input.
function parseTs(v) {
  v = String(v == null ? '' : v).trim()
  if (!v) return undefined
  if (v.indexOf(':') < 0) { const n = parseInt(v,10); return isNaN(n) ? undefined : n }
  let s = 0
  v.split(':').forEach(p => { s = s*60 + (parseInt(p,10)||0) })
  return s
}

// The custom-exercise form (Library tab). ONE form, TWO modes:
//   ex absent  -> "+ ADD EXERCISE": onAdd({name,group,cls,url?,start?,end?})
//   ex present -> EDIT #id: onEdit(id, {...}) rewrites that record in place,
//                 keeping the id, because every logged set is keyed by it.
// Then onDone to close. Group/class are stored explicitly (IDs ≥1000 sit
// outside the ID-range group table). Video is optional; start/end accept mm:ss.
// MOUNT IT KEYED BY ex.id -- these useState initialisers run once per mount, so
// moving from one exercise's EDIT to another's without a remount would show the
// first one's values in the second one's form.
function AddExerciseForm({ ex, onAdd, onEdit, onDone }) {
  const editing = ex && ex.id != null ? ex : null
  /* The stored record keeps start/end as SECONDS and the inputs take mm:ss.
     fmtTs(undefined) is '' rather than '0:00' -- an untimed video must not come
     back from an edit carrying a start of zero, which is a real value meaning
     "from the top". */
  const fmtTs = v => {
    if (v == null || !isFinite(v)) return ''
    const n = Math.max(0, Math.round(v)), m = Math.floor(n/60), sec = n%60
    return m + ':' + (sec < 10 ? '0' : '') + sec
  }
  const [name, setName]   = useState(editing ? editing.name  : '')
  const [grp, setGrp]     = useState(editing ? editing.group : 'CHEST')
  const [cls, setCls]     = useState(editing ? (editing.cls || 'iso') : 'iso')
  const [url, setUrl]     = useState(editing && editing.url ? editing.url : '')
  const [start, setStart] = useState(editing ? fmtTs(editing.start) : '')
  const [end, setEnd]     = useState(editing ? fmtTs(editing.end)   : '')
  const [err, setErr]     = useState('')
  const groups = ALL_GROUPS.filter(g => g !== 'All')
  const field = (label, node) => (
    <label style={{display:'flex',flexDirection:'column',gap:4}}>
      <span style={lbl}>{label}</span>{node}
    </label>
  )
  function save() {
    const nm = name.trim()
    if (!nm) { setErr('Name is required.'); return }
    const u = url.trim()
    if ((start.trim() || end.trim()) && !u) { setErr('Add a video URL to use timestamps.'); return }
    const rec = {
      name: nm, group: grp, cls,
      url: u || undefined,
      start: u ? parseTs(start) : undefined,
      end:   u ? parseTs(end)   : undefined,
    }
    if (editing) onEdit(editing.id, rec)
    else         onAdd(rec)
    onDone()
  }
  return (
    <div style={{background:C.bgInput,borderRadius:6,padding:14,
      border:`1px solid ${C.accentDim}`,display:'flex',flexDirection:'column',gap:12}}>
      {editing ? (
        <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec,lineHeight:1.6}}>
          <span style={{color:C.accent}}>EDITING #{editing.id}</span> — the number never
          changes, so your logged history stays attached. Changing the MUSCLE GROUP
          re-files every past set of this exercise under the new section.
        </div>
      ) : null}
      <div style={{display:'flex',flexWrap:'wrap',gap:12}}>
        {field('EXERCISE NAME',
          <input value={name} onChange={e=>setName(e.target.value)}
            placeholder="e.g. Pec Crossover" style={{...inputStyle,width:240}}/>)}
        {field('MUSCLE GROUP',
          <select value={grp} onChange={e=>setGrp(e.target.value)} style={{...inputStyle,width:150}}>
            {groups.map(g=><option key={g} value={g}>{g}</option>)}
          </select>)}
        {field('TYPE',
          <select value={cls} onChange={e=>setCls(e.target.value)} style={{...inputStyle,width:150}}>
            <option value="iso">Isolation</option>
            <option value="comp">Compound</option>
            <option value="other">Other / mobility</option>
          </select>)}
      </div>
      <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'flex-end'}}>
        {field('VIDEO URL (optional)',
          <input value={url} onChange={e=>setUrl(e.target.value)}
            placeholder="youtube.com/watch?v=… or /shorts/…" style={{...inputStyle,width:300}}/>)}
        {field('START (mm:ss)',
          <input value={start} onChange={e=>setStart(e.target.value)}
            placeholder="1:57" style={{...inputStyle,width:90}}/>)}
        {field('END (mm:ss)',
          <input value={end} onChange={e=>setEnd(e.target.value)}
            placeholder="2:42" style={{...inputStyle,width:90}}/>)}
      </div>
      {err && <div style={{fontFamily:'monospace',fontSize:11,color:C.amber}}>{err}</div>}
      <div style={{display:'flex',gap:8}}>
        <button style={btn(true,C.green)} onClick={save}>{editing ? 'SAVE CHANGES' : 'SAVE EXERCISE'}</button>
        <button style={btn(false)} onClick={onDone}>CANCEL</button>
      </div>
    </div>
  )
}

function LibraryTab({ customEx, onAddEx, onEditEx, onDeleteEx }) {
  const [search, setSearch] = useState('')
  const [group, setGroup]   = useState('All')
  const [vidOnly, setVid]   = useState(false)
  const [adding, setAdding] = useState(false)   // add-exercise form open?
  const [editId, setEditId] = useState(null)    // custom exercise being EDITED, or null
  const totalVerified       = Object.keys(VIDEOS).length

  /* The STORED custom records, by id. The card grid is built from
     EXERCISE_NAMES (built-ins and customs alike), but the EDIT form needs the
     record as WRITTEN -- group as the stored string, cls, and the
     url/start/end triple -- not the derived {label,color} exGroup returns. */
  const customById = useMemo(() => {
    const m = {}
    ;(customEx || []).forEach(e => { m[Number(e.id)] = e })
    return m
  }, [customEx])

  const allEx = useMemo(() =>
    Object.entries(EXERCISE_NAMES).map(([id,name]) => ({
      id:Number(id), name, group:exGroup(Number(id)), url:VIDEOS[Number(id)]??null,
      custom:Number(id)>=1000,
    })).sort((a,b)=>a.id-b.id),
  // eslint-disable-next-line react-hooks/exhaustive-deps -- customEx marks a change to EXERCISE_NAMES
  [customEx])

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return allEx.filter(ex => {
      if (group !== 'All' && ex.group.label !== group) return false
      if (vidOnly && !ex.url) return false
      if (q && !ex.name.toLowerCase().includes(q) && !String(ex.id).includes(q)) return false
      return true
    })
  }, [allEx, search, group, vidOnly])

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      <div style={{...widget,display:'flex',gap:28,flexWrap:'wrap',alignItems:'center'}}>
        {[['TOTAL EXERCISES',allEx.length,C.readout],['VIDEOS VERIFIED',totalVerified,C.green],
          ['PENDING',allEx.length-totalVerified,C.amber],['SHOWING',filtered.length,C.text]].map(([label,val,color]) => (
          <div key={label}>
            <span style={lbl}>{label}</span>
            <span style={{...readoutStyle,color}}>{val}</span>
          </div>
        ))}
      </div>
      <div style={{...widget,display:'flex',flexDirection:'column',gap:10}}>
        <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
          <input value={search} onChange={e=>setSearch(e.target.value)}
            placeholder="SEARCH BY NAME OR #"
            style={{...inputStyle,width:220,letterSpacing:'0.04em'}}/>
          <button style={btn(vidOnly,C.green)} onClick={()=>setVid(!vidOnly)}>▶ WITH VIDEO ONLY</button>
          <button style={btn(adding,C.accent)}
            onClick={()=>{ setEditId(null); setAdding(a=>!a) }}>
            {adding ? '✕ CANCEL' : '+ ADD EXERCISE'}
          </button>
        </div>
        {adding && (
          <AddExerciseForm onAdd={onAddEx} onDone={()=>setAdding(false)}/>
        )}
        {/* THE EDIT FORM, here rather than inside the card, because a 190px
            grid cell cannot hold six fields. KEYED BY ID so moving from one
            exercise's EDIT to another's remounts it -- the form reads its
            initial values in useState, which runs once per mount. */}
        {editId != null && customById[editId] && (
          <AddExerciseForm key={editId} ex={customById[editId]}
            onEdit={onEditEx} onDone={()=>setEditId(null)}/>
        )}
        <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
          {ALL_GROUPS.map(g => (
            <button key={g} style={{...btn(group===g,
              g==='All'?C.accent:(allEx.find(e=>e.group.label===g)?.group.color??C.accent)),
              fontSize:9,padding:'3px 7px'}}
              onClick={()=>setGroup(g)}>{g}</button>
          ))}
        </div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(190px,1fr))',gap:8}}>
        {filtered.map(ex => (
          <div key={ex.id} style={{background:C.bgWidget,borderRadius:8,padding:'10px 12px',
            border:`1px solid ${ex.group.color}33`,display:'flex',flexDirection:'column',gap:6}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:6}}>
              <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>
                #{ex.id}{ex.custom ? ' ★' : ''}
              </span>
              <span style={{display:'flex',alignItems:'center',gap:6}}>
                <span style={pill(ex.group.color)}>{ex.group.label}</span>
                {ex.custom && (
                  <button title="Edit custom exercise"
                    style={{background:'none',border:'none',cursor:'pointer',
                      color:editId===ex.id?C.accent:C.dimGray,
                      fontFamily:'monospace',fontSize:11,padding:0,lineHeight:1}}
                    onClick={()=>{ setAdding(false); setEditId(id => id===ex.id ? null : ex.id) }}>✎</button>
                )}
                {ex.custom && (
                  <button title="Delete custom exercise"
                    style={{background:'none',border:'none',color:C.dimGray,cursor:'pointer',
                      fontFamily:'monospace',fontSize:11,padding:0,lineHeight:1}}
                    onClick={()=>{ if (confirm(`Delete "${ex.name}" (#${ex.id})? Logged history keeps the id but will show it as a number.`)) { if (editId===ex.id) setEditId(null); onDeleteEx(ex.id) } }}>✕</button>
                )}
              </span>
            </div>
            <div style={{fontFamily:'monospace',fontSize:12,color:C.text,lineHeight:1.4,flex:1}}>{ex.name}<DumbbellTag id={ex.id}/></div>
            <WatchDemoButton id={ex.id}/>
          </div>
        ))}
      </div>
      {filtered.length===0 && (
        <div style={{fontFamily:'monospace',fontSize:13,color:C.dimGray,textAlign:'center',padding:40}}>
          NO EXERCISES MATCH FILTER
        </div>
      )}
    </div>
  )
}

/* stampLoad now lives in rbts_reports.js, beside effectiveLoad -- one copy
   shared with fitness_app.html instead of two hand-synced ~25-line copies.
   Call site below passes ctx explicitly (RBTS_REPORTS.stampLoad(exercises,
   gearMap, ctx)); the module touches no DOM, no localStorage, no app globals. */

/* The exercise ids a session prescribes, flat. Mirrors fitness_app.html's
   helper of the same name; used only to filter standing substitutions down to
   the slots that exist today. */
function sessionPrescribedIds(prog, sKey) {
  if (!prog) return []
  const s = getSessionEx(prog, sKey)
  if (!s) return []
  return [...Object.values(s.primary || {}), ...Object.values(s.accessories || {})]
}

// ─────────────────────────────────────────────────────────────────────────────
// TODAY TAB
// ─────────────────────────────────────────────────────────────────────────────
function TodayTab({ user, log, onSaveEntry, settings, onChangeSettings, gearInv }) {
  // Phase 2: settings live in App (synced per account). Read from props; change
  // via onChangeSettings, which persists locally and to Firestore (last-write-wins).
  const startDate = settings.startDate, sched = settings.schedule, pi = settings.progIdx
  const setStartDate = v => onChangeSettings({ startDate: v })
  const setSched     = v => onChangeSettings({ schedule:  v })
  const setPi        = v => onChangeSettings({ progIdx:   v })
  const splitSel     = settings.splitId || ''               // P6: synced split override
  const setSplitSel  = v => onChangeSettings({ splitId: v })
  const [exLogs, setExLogs]       = useState({})
  const [gearLogs, setGearLogs]   = useState({})   // per-exercise equipment {exId: [gearItemId,...]}
  const [attachLogs, setAttachLogs] = useState({}) // per-exercise belt attach height {exId: heightIn}
  const [openingLogs, setOpeningLogs] = useState({}) // per-exercise adjustable-gear position {exId: n}
  const [bandPathLogs, setBandPathLogs] = useState({}) // per-exercise footplate band path {exId: k}
  const [pressSetupLogs, setPressSetupLogs] = useState({}) // per-exercise press setup {exId: k}
  const [pressTravelLogs, setPressTravelLogs] = useState({}) // per-exercise taped band run {exId: inches}
  /* WHICH RUNG the bench's angle adjustment was at, per exercise. Same shape
     and lifecycle as the taped band run above; a RECORD, not a price. */
  const [benchRungLogs, setBenchRungLogs] = useState({})
  /* { scheduledExId: performedExId } -- which prescribed exercise was swapped
     for which, this session only. The ONE map keyed by the scheduled exercise;
     every other per-exercise map is keyed by the performed id. */
  const [subsLogs, setSubsLogs] = useState({})
  const [saved, setSaved]         = useState(false)
  /* SESSION NOTES. This app could not author one at all until 2026-10-13 --
     and worse, handleSaveEntry does next[idx] = entry, a wholesale replace,
     against the entry object built below. With no `notes` field there, logging
     a session with a note in fitness_app.html and re-saving it here DESTROYED
     the note silently. Giving this app the field closes that by construction:
     the restore effect seeds it and handleSave writes it back. */
  const [notes, setNotes]         = useState('')
  /* Which day the SETUP SHEET covers: 'today' or 'next'. Deliberately NOT
     persisted -- a remembered 'next' would silently print the wrong day the
     following week, and there is no screen that would show it was still on.
     It affects the printed sheet ONLY; logging is unchanged. */
  const [sheetFor, setSheetFor]   = useState('today')
  /* TRAINING_STYLE and BODY_MEASURE live OUTSIDE React -- they are module
     holders that progDefaultSets and the load model read as plain values.
     refreshProfileHolders updates them in place, which React cannot see, so
     the panel bumps this to force the re-render that shows the new choice.
     Same pattern and same reason as fitness_app.html's tsTick. */
  const [tsTick, setTsTick]       = useState(0)
  /* RAW TEXT per bench-run box while it is being typed, keyed by index.
     Mirror of fitness_app.html: a half-typed "49." lives here and never
     reaches the stored array.

     IT MUST LIVE IN TodayTab, BESIDE THIS tsTick, because the eight inputs
     do. StrengthTab declares a tsTick of its own with different spacing, so
     an exact-string patch aimed at "const [tsTick, setTsTick] = useState(0)"
     lands THERE and still passes a count-of-one uniqueness check -- which is
     how `travelBuf` shipped into the wrong component on 2026-10-31 and took
     the deployed app down with ReferenceError: travelBuf is not defined.
     NEITHER `npm run build` NOR check_jsx.cjs can see an out-of-scope
     identifier; only loading the page can. */
  const [travelBuf, setTravelBuf] = useState({})
  /* RAW TEXT per cadence / time-under-load box, same reason and same
     hazard as travelBuf immediately above -- it MUST live here, beside
     this tsTick, for the same reason travelBuf does. */
  const [cadBuf, setCadBuf] = useState({})
  const [tulBuf, setTulBuf] = useState({})

  // eslint-disable-next-line react-hooks/exhaustive-deps -- calcToday reads the split from storage
  const info       = useMemo(() => calcToday(startDate, sched, Number(pi)), [startDate, sched, pi, splitSel])
  const todayISO   = localISO()
  const todayStr   = new Date().toLocaleDateString('en-US',
    {weekday:'long',month:'long',day:'numeric'}).toUpperCase()
  const focusColor = getSessionFocus(info.prog, info.session).color

  /* ONE resolved target feeds the caption AND the single doc() that PRINT,
     SAVE .md and COPY .md all share, so the sheet, its file name and the line
     on screen cannot disagree. On a rest day `info` already describes the next
     workout, so `tgt = info` is correct there and needs no branch. */
  const useNextSheet = info.isWk && sheetFor === 'next'
  const tgt          = useNextSheet ? info.next : info
  const tgtDate      = info.isWk
    ? (useNextSheet ? localISO(info.next.date) : todayISO)
    : localISO(info.nextDate)
  const tgtGap = Math.round(
    (new Date(tgtDate + 'T00:00:00') - new Date(todayISO + 'T00:00:00')) / 86400000)
  /* Spelled out because 'NEXT' is easy to read as 'tomorrow' and very often is
     not -- MWF gives a 3-day gap every Friday, Mon/Thu a 4-day one. */
  const tgtGapLabel = tgtGap === 0 ? ''
    : (tgtGap === 1 ? ' — tomorrow' : ` — ${tgtGap} days away`)

  useEffect(() => {
    if (info.isWk) {
      const existing = log.find(e => e.date === todayISO && e.session === info.session)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- seeds the form from the saved entry
      setExLogs(existing?.exercises ?? {})
      setGearLogs(existing?.gear ?? {})
      /* Restore the belt attachment heights too, or reopening today's saved
         workout comes back with the picker blank and the next save stamps
         RATED over a belt-path figure. */
      setAttachLogs(existing?.attach ?? {})
      setOpeningLogs(existing?.opening ?? {})
      /* bandPath was MISSING here until 2026-08-20 -- the same defect the
         comment above describes for attach, left behind when the band-path
         model landed. Reopening today's saved workout came back with the path
         blank, and the next save re-stamped without it, silently repricing the
         entry off the plate's default path. */
      setBandPathLogs(existing?.bandPath ?? {})
      /* pressSetup was MISSING here until this task -- the same defect class
         as bandPath above. Reopening today's saved workout came back with the
         setup blank, and the next save re-stamped without it, silently
         repricing the entry off the vendor midpoint. */
      /* Seeded against `existing.gear`, the gear THIS branch is about to set
         -- not the gear state, which is one render behind here. */
      setPressSetupLogs(RBTS_REPORTS.seedPressSetups(
        existing?.pressSetup ?? {},
        Object.keys(existing?.exercises ?? {}),
        existing?.gear ?? {},
        id => (gearInv || []).find(g => g.id === id)))
      /* The taped band run per exercise id -- same lifecycle as pressSetup
         above. No seeding function: a band run is a measurement, never a
         default. */
      setPressTravelLogs(existing?.pressTravel ?? {})
      setBenchRungLogs(existing?.benchRung ?? {})
      /* And the substitution, or reopening a saved session shows the SCHEDULED
         exercise sitting above sets that were logged against the substitute.

         THE FRESH BRANCH IS THE ONLY ONE THAT SEEDS A STANDING SUBSTITUTION.
         `existing` present with no `subs` still yields {} -- an entry saved
         before this feature recorded no substitution, and that is a fact about
         it rather than a gap to fill. This app has no draft mechanism, so
         "fresh" is simply "no existing entry".

         It APPLIES standing subs and never creates one: there is no profile
         editor here, matching rirTarget, defaultSets, volumeModel and the body
         measurements. */
      setSubsLogs(existing
        ? (existing.subs ?? {})
        : RBTS_REPORTS.standingSubsFor(
            (_ACTIVE_PROFILE && _ACTIVE_PROFILE.standingSubs) || {},
            sessionPrescribedIds(info.prog, info.session),
            EXERCISE_NAMES))
      setSaved(!!(existing?.completedAt))
      /* No draft branch, because THIS APP HAS NO DRAFT MECHANISM -- the
         standing-subs comment above says so, and adding one here would mean
         building the whole mechanism the PWA deliberately lacks. The HTML
         app's three-way seed (draft, then entry, then empty) does not apply. */
      setNotes(existing?.notes ?? '')
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a re-seed on any other change would discard typed sets
  }, [info.session, todayISO, log])

  function handleSave() {
    const cleanEx = cleanExercises(exLogs)
    if (Object.keys(cleanEx).length === 0) {
      alert('No exercise data logged yet. Enter at least one set with reps or bands.')
      return
    }
    // Gear rides along per exercise — keep only exercises that survived
    // cleaning, and drop empty selections.
    const cleanGear = {}
    Object.keys(cleanEx).forEach(id => {
      const g = (gearLogs||{})[id]
      if (Array.isArray(g) && g.length) cleanGear[id] = g
    })
    /* The belt attachment height, scoped the same way: an exercise with no
       logged sets carries no height, and a non-finite value is dropped rather
       than persisted. BOTH guards -- isFinite(null) === true is exactly the
       trap that once stored a half-entered reading as a fake 0-lb point. */
    const cleanAttach = {}
    Object.keys(cleanEx).forEach(id => {
      const h = (attachLogs||{})[id]
      if (h != null && isFinite(h)) cleanAttach[id] = h
    })
    /* The adjustable-gear opening, scoped and guarded identically. */
    const cleanOpening = {}
    Object.keys(cleanEx).forEach(id => {
      const n = (openingLogs||{})[id]
      if (n != null && isFinite(n)) cleanOpening[id] = n
    })
    /* The footplate band path, scoped identically. The guard is a non-empty
       STRING, not isFinite: a path key is a string and isFinite('len') is
       false, so copying the opening's guard would drop every one of them. */
    const cleanBandPath = {}
    Object.keys(cleanEx).forEach(id => {
      const k = (bandPathLogs||{})[id]
      if (typeof k === 'string' && k) cleanBandPath[id] = k
    })
    /* The press setup, scoped and guarded identically -- a non-empty STRING,
       never isFinite. */
    const cleanPressSetup = {}
    Object.keys(cleanEx).forEach(id => {
      const k = (pressSetupLogs||{})[id]
      if (typeof k === 'string' && k) cleanPressSetup[id] = k
    })
    /* The taped band run, scoped identically -- finitePos in spirit: a number
       greater than zero. NOT isFinite, which accepts null, '' and '55'; and
       NOT the non-empty STRING test cleanPressSetup above uses, because this
       value is a NUMBER. Copying either neighbouring guard would be the bug. */
    const cleanPressTravel = {}
    Object.keys(cleanEx).forEach(id => {
      const v = (pressTravelLogs||{})[id]
      if (typeof v === 'number' && isFinite(v) && v > 0) cleanPressTravel[id] = v
    })
    /* A RUNG IS A POSITIVE INTEGER. The strict match against the OFFERED list
       lives at the write site, where that list is in hand; the save cannot see
       it, so this is the shape check it can make alone -- and deliberately NOT
       a truthiness test, which would be right only by accident because rungs
       are 1-based. */
    const cleanBenchRung = {}
    Object.keys(cleanEx).forEach(id => {
      const v = (benchRungLogs||{})[id]
      if (typeof v === 'number' && isFinite(v) && v > 0 && v === Math.round(v)) cleanBenchRung[id] = v
    })
    /* The substitution map, scoped by the exercise it points AT rather than by
       its own key -- the PERFORMED exercise is the one that must have real
       sets. A self-referential entry is REVERT's resting state, not a
       substitution, and is dropped. */
    const cleanSubs = {}
    Object.keys(subsLogs||{}).forEach(schedId => {
      const perf = subsLogs[schedId]
      if (perf == null || String(perf) === String(schedId)) return
      if (cleanEx[String(perf)]) cleanSubs[String(schedId)] = Number(perf)
    })
    const entry = {
      date:todayISO, programId:info.prog.id, week:info.week,
      session:info.session, workoutNum:info.num,
      splitId:effSplitId(info.prog),          // P4: which split produced this key
      schemaVersion:2,
      exercises:cleanEx, gear:cleanGear, attach: cleanAttach, opening: cleanOpening,
      bandPath: cleanBandPath,
      pressSetup: cleanPressSetup,
      pressTravel: cleanPressTravel,
      benchRung: cleanBenchRung,
      subs: cleanSubs,
      /* Trimmed, and ABSENT rather than an empty string when there is nothing
         to say -- matching fitness_app.html, so an entry saved in either app
         has the same shape and a cleared note really clears. */
      notes: notes.trim() || undefined,
      completedAt:new Date().toISOString(),
    }
    /* Stamp AFTER cleaning so the load reflects exactly the sets being saved.
       Pure local computation, so it works offline -- which is the point, since
       training away from home is the whole reason this exists.
       Fourth argument is a MAP keyed by exercise id (bestSetLoad's fourth is a
       bare number, effectiveLoad's is an options object -- three deliberately
       different shapes). */
    const load = RBTS_REPORTS.stampLoad(cleanEx, cleanGear,
                           makeReportCtx({ log, gear: gearInv, myBands: [] }), cleanAttach,
                           cleanOpening, cleanBandPath, cleanPressSetup, cleanPressTravel,
                           cleanBenchRung)
    if (load) entry.load = load
    onSaveEntry(entry)
    setSaved(true)
  }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      {!user && (
        <div style={{...widget,border:`1px solid ${C.amber}55`,background:`${C.amber}08`,
          display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
          <span style={{fontFamily:'monospace',fontSize:11,color:C.amber}}>
            ⚠ Sign in with Google to sync workouts across all devices
          </span>
        </div>
      )}
      <div style={{...widget,display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:12}}>
        <div>
          <span style={lbl}>TODAY</span>
          <div style={{fontFamily:'monospace',fontSize:16,color:C.readout}}>{todayStr}</div>
        </div>
        <span style={{...pill(info.isWk ? C.green : C.dimGray),fontSize:12,padding:'4px 14px'}}>
          {info.isWk ? 'WORKOUT DAY' : 'REST DAY'}
        </span>
        {/* Setup sheet. On a rest day the target is the next scheduled workout,
            as it always was. On a workout day the TODAY / NEXT chips choose,
            because setting up in advance for the next session is a real want
            and there was previously no way to ask for it. */}
        <div style={{display:'flex',flexDirection:'column',gap:6,alignItems:'flex-start'}}>
          {info.isWk && (
            <div style={{display:'flex',gap:6,alignItems:'center'}}>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.textSec,
                letterSpacing:'0.08em'}}>FOR</span>
              <button style={{...btn(!useNextSheet),padding:'4px 12px',fontSize:10}}
                onClick={() => setSheetFor('today')}>TODAY</button>
              <button style={{...btn(useNextSheet),padding:'4px 12px',fontSize:10}}
                onClick={() => setSheetFor('next')}>NEXT</button>
            </div>
          )}
          <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,lineHeight:1.5}}>
            {tgtDate} · P{info.prog.id} W{tgt.week}{' '}
            {dayShort(tgt.session)} {getSessionFocus(info.prog, tgt.session).label} #{tgt.num}
            {tgtGapLabel}
          </span>
          <ReportButtons label="PRINT SETUP SHEET"
            doc={() => RBTS_REPORTS.buildSetupDoc(
              makeReportCtx({ log, gear: gearInv, myBands: [] }),
              { date: tgtDate, prog: info.prog, sKey: tgt.session, week: tgt.week,
                workoutNum: tgt.num, focusLabel: tgt.focus || null,
                isDeload: !!tgt.isDeload })}
            name={() => `setup_${tgtDate}_P${info.prog.id}_${tgt.session}.md`}/>
        </div>
      </div>

      <details style={widget}>
        <summary style={{fontFamily:'monospace',fontSize:11,color:C.textSec,
          letterSpacing:'0.1em',textTransform:'uppercase',cursor:'pointer',userSelect:'none'}}>
          SCHEDULE SETTINGS
        </summary>
        <div style={{marginTop:12,display:'flex',flexWrap:'wrap',gap:20}}>
          <div>
            <span style={lbl}>START DATE</span>
            <input type="date" value={startDate} onChange={e=>setStartDate(e.target.value)} style={inputStyle}/>
          </div>
          <div>
            <span style={lbl}>SCHEDULE</span>
            <ScheduleChooser sched={sched} setSched={setSched}
              prog={PROGRAMS[Number(pi)]||PROGRAMS[0]} startDate={startDate}/>
          </div>
          <div>
            <span style={lbl}>SPLIT</span>
            <SplitChooser split={splitSel} setSplit={setSplitSel}
              prog={PROGRAMS[Number(pi)]||PROGRAMS[0]}/>
          </div>
          <div>
            <span style={lbl}>PROGRAM</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
              {PROGRAMS.map((p,i) => (
                <button key={p.id} style={{...btn(Number(pi)===i),fontSize:10,padding:'3px 7px'}}
                  onClick={()=>setPi(i)}>P{p.id}</button>
              ))}
            </div>
          </div>
        </div>
      </details>

      {/* TRAINING STYLE — per-PROFILE, not global. Added 2026-08-27. Until then
          this app had NO editor for these, and two getting-started guides sent
          their readers here anyway. Worse than cosmetic: Daniel has a footplate,
          and without the six body measurements his plate lifts can never leave
          RATED — his guide told him they go in "the local version of the app",
          which he was never given.
          Every control writes through saveTrainingStyle, which STAMPS the
          profile (or reconcileProfiles reads the edit as the seed and the cloud
          silently wins) and refreshes the module holders (or the screen keeps
          showing the old value until a reload). */}
      <details style={widget}>
        <summary style={{fontFamily:'monospace',fontSize:11,color:C.textSec,
          letterSpacing:'0.1em',textTransform:'uppercase',cursor:'pointer',userSelect:'none'}}>
          TRAINING STYLE
        </summary>
        <div style={{marginTop:12,display:'flex',flexWrap:'wrap',gap:20}}>
          <div>
            <span style={lbl}>SETS SEEDED PER EXERCISE</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
              <button style={{...btn(TRAINING_STYLE.defaultSets==null),fontSize:10,padding:'3px 7px'}}
                onClick={()=>{ saveTrainingStyle({defaultSets:null}, user?.uid); setTsTick(tsTick+1) }}>
                PROGRAM
              </button>
              {[1,2,3,4,5].map(n => (
                <button key={n}
                  style={{...btn(TRAINING_STYLE.defaultSets===n),fontSize:10,padding:'3px 7px'}}
                  onClick={()=>{ saveTrainingStyle({defaultSets:n}, user?.uid); setTsTick(tsTick+1) }}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span style={lbl}>VOLUME MODEL</span>
            <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
              {[['standard','STANDARD'],['hit','HIT']].map(o => (
                <button key={o[0]}
                  style={{...btn(TRAINING_STYLE.volumeModel===o[0]),fontSize:10,padding:'3px 7px'}}
                  onClick={()=>{ saveTrainingStyle({volumeModel:o[0]}, user?.uid); setTsTick(tsTick+1) }}>
                  {o[1]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span style={lbl}>REPS IN RESERVE TARGET</span>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
              margin:'2px 0 4px 0',maxWidth:320,lineHeight:1.6}}>
              What a new set row starts at. 0 means carried to failure. It is
              what you AIM for — it does not gate progression. A set that
              leaves reps in reserve simply needs that many more reps before
              READY fires.
            </div>
            <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
              {/* PROFILE writes null, so the value falls through to the
                  resolver: VOLUME_MODEL_DEFAULTS gives a HIT profile 0, and
                  everyone else lands on the population or base default. For a
                  HIT profile PROFILE and 0 therefore do the same thing, which
                  is the same accepted side effect the SETS control carries. */}
              <button style={{...btn(TRAINING_STYLE.rirTarget==null),fontSize:10,padding:'3px 7px'}}
                onClick={()=>{ saveTrainingStyle({rirTarget:null}, user?.uid); setTsTick(tsTick+1) }}>
                PROFILE
              </button>
              {[0,1,2,3].map(n => (
                <button key={n}
                  style={{...btn(TRAINING_STYLE.rirTarget===n),fontSize:10,padding:'3px 7px'}}
                  onClick={()=>{ saveTrainingStyle({rirTarget:n}, user?.uid); setTsTick(tsTick+1) }}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          {/* ── REPETITION CADENCE AND TIME UNDER LOAD, added 2026-11-08 ────
              Spec: docs/superpowers/specs/2026-11-07-cadence-and-time-under-load-design.md
              Mirrors fitness_app.html (commit 149571f) -- see cadRaw / tulRaw
              / cadFromBuf / tulFromBuf / cadSeed / tulSeed above, and the
              "ONE MERGE RULE" comment beside them for the defect this fixes. */}
          <div>
            <span style={lbl}>REPETITION CADENCE (SECONDS)</span>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
              margin:'2px 0 4px 0',maxWidth:340,lineHeight:1.6}}>
              Lifting, hold at the hardest point, lowering, pause at the
              turnaround. Baye recommends at least 5/5 and no more than 15/15.
              Leave these blank and no time under load is derived — the time
              bar then does not gate progression at all.
            </div>
            <div style={{display:'flex',alignItems:'center',gap:4,flexWrap:'wrap'}}>
              {[['pos','LIFT'],['hold','HOLD'],['neg','LOWER'],['turn','TURN']].map(f => {
                const key = f[0]
                /* v3 INPUT PATTERN. type="text" so `.value` is exactly what
                   was typed, plus a per-key buffer so a half-typed "2." is
                   DISPLAYED as typed rather than re-parsed to 2. A
                   type="number" box reports .value === "" for "2." and a
                   parseFloat rebuild turns 2.5 into 25. */
                return (
                  <div key={key} style={{display:'flex',flexDirection:'column',alignItems:'center'}}>
                    <input type="text" inputMode="decimal" placeholder="—"
                      value={cadRaw(cadBuf, key)}
                      onChange={e => {
                        const raw = e.target.value
                        const nb = { ...cadBuf, [key]: raw }
                        setCadBuf(nb)
                        const v = raw.trim() === '' ? null : Number(raw)
                        /* A HALF-TYPED VALUE IS NOT A CLEARED ONE. Only a
                           blank field clears; anything unparseable is simply
                           not stored yet and lives in the buffer meanwhile.

                           OUT OF DOMAIN COUNTS AS STILL TYPING TOO: a stray
                           "-5" must leave a stored cadence alone exactly like
                           an unparseable string does, rather than nulling it.

                           ZERO IS PER-KEY. A pause of 0 is a real answer, so
                           HOLD and TURN accept it; a lifting or lowering
                           phase of 0 is not a rep, so for those it is out of
                           domain and leaves the stored cadence untouched. */
                        const zeroOk = (key === 'hold' || key === 'turn')
                        if (v !== null && (!isFinite(v) || v < 0 ||
                            (v === 0 && !zeroOk))) return
                        /* EVERY BOX, not just this one. cadFromBuf reads the
                           same merge the boxes display, which is the whole
                           fix: building the candidate from the holder alone
                           made this panel impossible to use. */
                        const next = cadFromBuf(nb)
                        /* ONE VALIDITY RULE for load, save and screen.
                           cadenceFromCandidate is the SAME function cadenceNow
                           applies to a stored profile, so the panel cannot
                           accept anything a reload would later refuse. */
                        const ok = cadenceFromCandidate(next)
                        if (ok) {
                          saveTrainingStyle({ cadenceSec: ok }, user?.uid); setTsTick(tsTick+1)
                        } else if (cadenceNow()) {
                          /* This edit broke a cadence that WAS stored. Keep
                             the other three numbers on screen, then clear. */
                          setCadBuf(cadSeed(nb))
                          saveTrainingStyle({ cadenceSec: null }, user?.uid); setTsTick(tsTick+1)
                        }
                      }}
                      onBlur={() => {
                        /* KEEP THE TYPED TEXT while there is nothing stored
                           to fall back on. Once a cadence IS stored the
                           holder shows the same figure, so the buffer can go
                           -- and should, so a blanked HOLD box settles to
                           "0" rather than staying empty. */
                        if (!cadenceNow()) return
                        const nb = { ...cadBuf }; delete nb[key]
                        setCadBuf(nb)
                      }}
                      style={{...inputStyle,width:42,textAlign:'center',fontSize:12,padding:'4px 4px'}}/>
                    <span style={{fontFamily:'monospace',fontSize:8,color:C.dimGray,marginTop:2}}>
                      {f[1]}
                    </span>
                  </div>
                )
              })}
              <span style={{fontFamily:'monospace',fontSize:11,color:C.readout,marginLeft:6}}>
                {secPerRepNow() == null ? '— s/rep' : secPerRepNow()+' s/rep'}
              </span>
            </div>
            {/* A STORED CADENCE THAT DID NOT VALIDATE MUST NOT VANISH
                SILENTLY. An imported or hand-edited profile can carry an
                unusable cadenceSec -- a string, a missing field, a zero
                positive. cadenceNow answers null for it, and the four boxes
                would render EMPTY with nothing on screen to say why.

                THE TEST IS rawCadenceNow(), A LIVE READ, NOT
                _ACTIVE_PROFILE.cadenceSec. It no longer mirrors
                fitness_app.html here and must not be "corrected" back: that
                app resolves its profile once and nothing can change it
                mid-session, while a cloud adopt rewrites this one's. With the
                snapshot, an adopt that pushed an unreadable cadence onto a
                profile which had none at load left this banner silent. */}
            {!cadenceNow() && rawCadenceNow() != null && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,
                marginTop:4,maxWidth:340,lineHeight:1.6}}>
                YOUR PROFILE CARRIES A CADENCE THIS APP CANNOT READ, so no time
                under load is being derived. Type the four figures again to
                replace it.
              </div>
            )}
            {cadenceNow() && RBTS_REPORTS.cadenceWarning(cadenceNow()) !== '' && (
              <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,
                marginTop:4,maxWidth:340,lineHeight:1.6}}>
                {RBTS_REPORTS.cadenceWarning(cadenceNow())}. This is a
                recommendation, not a refusal — the figure is saved.
              </div>
            )}
          </div>
          <div>
            <span style={lbl}>TIME UNDER LOAD TARGET (SECONDS)</span>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
              margin:'2px 0 4px 0',maxWidth:340,lineHeight:1.6}}>
              The window a set should land in. Reaching the HIGH figure is the
              second bar READY has to clear, alongside the rep bar. Leave blank
              and only the rep bar applies. CEILING is where the TUL_LONG
              recommendation starts complaining — it must be at or above HIGH,
              and the gap between them is the landing zone. Leave CEILING blank
              and HIGH is both the bar and the ceiling, as before.
            </div>
            <div style={{display:'flex',alignItems:'center',gap:4,flexWrap:'wrap'}}>
              {[['lo','LOW'],['hi','HIGH'],['cap','CEILING']].map(f => {
                const key = f[0]
                return (
                  <div key={key} style={{display:'flex',flexDirection:'column',alignItems:'center'}}>
                    <input type="text" inputMode="decimal" placeholder="—"
                      value={tulRaw(tulBuf, key)}
                      onChange={e => {
                        const raw = e.target.value
                        const nb = { ...tulBuf, [key]: raw }
                        setTulBuf(nb)
                        const v = raw.trim() === '' ? null : Number(raw)
                        if (v !== null && (!isFinite(v) || v <= 0)) return
                        /* BOTH ends, read the way the boxes display them. The
                           old version merged the one field being typed into a
                           holder that is null on every real profile, so no
                           order of typing could ever store a window. */
                        const next = tulFromBuf(nb)
                        /* The same function the loader uses, so the panel
                           cannot accept a window the loader would refuse:
                           both ends present, both positive, HIGH not below
                           LOW. */
                        const ok = tulTargetFromCandidate(next)
                        if (ok) {
                          saveTrainingStyle({ tulTargetSec: ok }, user?.uid); setTsTick(tsTick+1)
                        } else if (tulTargetNow()) {
                          setTulBuf(tulSeed(nb))
                          saveTrainingStyle({ tulTargetSec: null }, user?.uid); setTsTick(tsTick+1)
                        }
                      }}
                      onBlur={() => {
                        /* As with the cadence boxes: keep what was typed
                           while there is no stored window behind it. */
                        if (!tulTargetNow()) return
                        const nb = { ...tulBuf }; delete nb[key]
                        setTulBuf(nb)
                      }}
                      style={{...inputStyle,width:50,textAlign:'center',fontSize:12,padding:'4px 4px'}}/>
                    <span style={{fontFamily:'monospace',fontSize:8,color:C.dimGray,marginTop:2}}>
                      {f[1]}
                    </span>
                  </div>
                )
              })}
            </div>
            {(() => {
              /* THE BAR THAT CAN NEVER BE CLEARED. Greg's lower-body derived
                 case clears 120s by ONE second (11 reps x 11 s/rep = 121), so
                 a faster cadence, a higher ceiling or a lower rep target each
                 silently stop READY firing on legs. Checked for BOTH halves,
                 using one representative id each, because the two halves can
                 carry different rep targets. Mirrors fitness_app.html. */
              const ctx = reachCtx()
              const bad = []
              ;[[9,'upper'],[217,'lower']].forEach(pair => {
                const r = RBTS_REPORTS.tulBarReachable(ctx, pair[0])
                if (r && !r.reachable) {
                  bad.push(pair[1].toUpperCase()+': '+r.repsAtBar+' reps at '+
                    secPerRepNow()+' s/rep derives '+r.derivedSec+'s, under the '+
                    r.hi+'s target')
                }
              })
              if (!bad.length) return null
              return (
                <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,
                  marginTop:4,maxWidth:340,lineHeight:1.6}}>
                  A SET YOU DO NOT TIME CAN NEVER CLEAR THIS TARGET —
                  {' '}{bad.join('; ')}. READY will stop firing on those lifts
                  unless you time the set. Lower the target, slow the cadence,
                  or raise the rep target.
                </div>
              )
            })()}
            {(() => {
              /* THE MIRROR, added 2026-11-10. The block above warns when the
                 rep bar CANNOT REACH this figure. Nothing warned about the
                 opposite state -- a bar that can only be cleared by passing
                 it -- and that is the one Greg is actually in.

                 ONE STORED NUMBER, TWO OPPOSITE READINGS: tulBarState gates
                 READY on `worst >= hi` (a floor to reach) while TUL_LONG
                 fires on `meanTul > hi` (a ceiling to stay under). At 11
                 s/rep against 120s no WHOLE rep count satisfies both -- 10
                 reps derives 110s and 11 derives 121s -- and the cost on his
                 log is ELEVEN TUL_LONG items each saying "Add a band".

                 THIS CHANGES NO THRESHOLD. The real fix is a separate
                 ceiling field so the two rules stop sharing a number, and
                 that needs its own spec. Mirrors fitness_app.html. */
              const ctx2 = reachCtx()
              const over = []
              let noSafe = false, lastUnder = null, anyCap = false
              ;[[9,'upper'],[217,'lower']].forEach(pair => {
                const o = RBTS_REPORTS.tulBarOvershoots(ctx2, pair[0])
                if (o) {
                  over.push(pair[1].toUpperCase()+': '+o.repsAtBar+' reps at '+
                    o.secPerRep+' s/rep derives '+o.derivedSec+'s, '+o.overBy+
                    's over the '+o.ceiling+'s ceiling')
                  if (o.noSafeReps) { noSafe = true; lastUnder = o.lastUnderReps }
                  if (o.capSet) anyCap = true
                }
              })
              if (!over.length) return null
              /* TWO STATES, TWO SENTENCES (SPEC_tul_ceiling.md). With no
                 CEILING set, hi is still one figure read two ways and the
                 remedy is the box above. With one set, the bar overshoots
                 a ceiling the user chose, and the remedy is to move one of
                 the two numbers. Mirrors fitness_app.html. */
              return (
                <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,
                  marginTop:4,maxWidth:340,lineHeight:1.6}}>
                  {anyCap ? 'THE REP BAR PASSES YOUR CEILING — ' : 'REACHING THIS TARGET ALSO PASSES IT — '}
                  {over.join('; ')}.
                  {anyCap ? '' : ' This one figure is BOTH the bar READY' +
                    ' must reach and the ceiling the TUL_LONG recommendation' +
                    ' says you are over.'}
                  {noSafe ? ` On a set you do not time no whole rep`
                  + ` count satisfies both: ${lastUnder} reps lands under the`
                  + ` ceiling and reaching the bar lands past it.` : ''}
                  {' '}The ceiling only complains once you have timed a set on
                  that lift.{anyCap
                    ? ' Raise the CEILING, lower the rep target, or speed the cadence.'
                    : ' Set a CEILING in the boxes above to separate the two figures.'}
                </div>
              )
            })()}
          </div>
          {/* ── LOWER-BODY REP TARGET ─────────────────────────────────────
              THE THIRD TRAINING STYLE CONTROL, added 2026-11-08. Task 12
              was meant to ship three and shipped two: this app carried
              THREE READERS of progressRepsLower -- progRepsLowerNow,
              reachCtx and makeReportCtx -- and no writer at all, so the
              engine read a field the user could not set. THIS IS THE
              DEPLOYED APP, so that was not "unreachable UI" for Greg alone;
              it was three other people with no lower-body rep target.
              Mirrors fitness_app.html's control: PROFILE / 6 / 8 / 10 / 12.

              THE SELECTED STATE IS A LIVE READ, progRepsLowerNow(), not
              TRAINING_STYLE.progressRepsLower. Every reader of this field in
              this app re-resolves from storage because a cloud adopt
              rewrites rbts_profiles mid-session -- saveTrainingStyle's own
              comment says the three cadence-era fields need no holder
              refresh for exactly that reason. A snapshot here would show the
              pre-adopt choice while the engine used the adopted one. */}
          <div>
            <span style={lbl}>LOWER-BODY REP TARGET</span>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
              margin:'2px 0 4px 0',maxWidth:340,lineHeight:1.6}}>
              Baye's chart targets fewer reps on lower-body lifts than on upper.
              PROFILE means use the same target for everything, which is what
              this app has always done.
            </div>
            <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
              <button style={{...btn(progRepsLowerNow()==null),fontSize:10,padding:'3px 7px'}}
                onClick={()=>{ saveTrainingStyle({progressRepsLower:null}, user?.uid); setTsTick(tsTick+1) }}>
                PROFILE
              </button>
              {[6,8,10,12].map(n => (
                <button key={n}
                  style={{...btn(progRepsLowerNow()===n),fontSize:10,padding:'3px 7px'}}
                  onClick={()=>{ saveTrainingStyle({progressRepsLower:n}, user?.uid); setTsTick(tsTick+1) }}>
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div style={{marginTop:12}}>
          <div style={lbl}>BODY MEASUREMENTS</div>
          <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec,lineHeight:1.6,marginBottom:8}}>
            Floor to each landmark, standing, in inches. The first seven are used by lifts that run a
            band under a footplate or off a belt, to work out how far the band has to
            stretch. Leave them blank and those lifts stay RATED rather than guessed.
            With bands alone, nothing reads these. SHOULDER is MID-shoulder,
            where a racked bar actually bears — about 2in below the top of the shoulder.
            Read by front-squat-pattern lifts and by standing curls, which finish at the
            same height. CHEST is MID-chest, the nipple line — a drag curl ends there, and
            two other curls finish halfway between it and the shoulder. The last six are
            for chest presses, which end at full arm extension rather than at a floor
            landmark. SHOULDER WIDTH is across the shoulders and is the hand span on an
            ordinary press. BACK WRAP is the PATH the band takes across your back: lay the
            tape from one armpit, around your back, to the other armpit, following where
            the band sits. It is a wrap, NOT a straight line across and NOT all the way
            round your chest — and it is not the same as WIDTH above. CHEST
            DEPTH is front to back at chest height. PRESS REACH is mid-shoulder to the
            middle of your closed hand with the arm straight. CLOSE GRIP is hand centre to
            hand centre at lockout on a close-grip press with no bar. SINGLE-ARM HOLD is
            from your back to the middle of the hand that is NOT pressing.
            The last three arrived on 2026-09-17. OVERHEAD REACH is how far above
            mid-shoulder your hands finish at lockout on an overhead press — measure
            the distance, not the height off the floor. SEATED SHOULDER is floor to
            mid-shoulder sitting on the floor in the Z-press position. ROW TOP is
            floor to the bar at the moment it touches your torso while rowing; the
            same number serves a seated row and a bent-over row, because the band
            travels the same way in both.
          </div>
          <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
            {[['kneeHeightIn','KNEE'],['midThighHeightIn','MID-THIGH'],
              ['hipHeightIn','HIP'],['chestHeightIn','CHEST'],
              ['shoulderHeightIn','SHOULDER'],
              ['handsAtRestIn','HANDS AT REST'],
              ['bodyWidthIn','WIDTH'],
              ['shoulderWidthIn','SHOULDER WIDTH'],
              ['torsoWidthIn','BACK WRAP'],
              ['chestThicknessIn','CHEST DEPTH'],
              ['pressReachIn','PRESS REACH'],
              ['closeGripSpanIn','CLOSE GRIP'],
              ['singleArmHoldIn','SINGLE-ARM HOLD'],
              ['overheadReachIn','OVERHEAD REACH'],
              ['seatedShoulderHeightIn','SEATED SHOULDER'],
              ['rowTopHeightIn','ROW TOP']].map(f => (
              <div key={f[0]} style={{display:'flex',flexDirection:'column',gap:2}}>
                <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>{f[1]}</span>
                <input type="number" step="0.25" min="0"
                  value={BODY_MEASURE[f[0]] == null ? '' : BODY_MEASURE[f[0]]}
                  onChange={e => {
                    /* Blank means "not measured" and IS written, as null. A
                       non-finite or non-positive entry is refused outright --
                       same guard as fitness_app.html, asserted over shared
                       hostile inputs in test_pwa_parity_engine.mjs. */
                    const v = e.target.value === '' ? null : Number(e.target.value)
                    if (v !== null && (!isFinite(v) || v <= 0)) return
                    saveTrainingStyle({ [f[0]]: v }, user?.uid); setTsTick(tsTick+1)
                  }}
                  style={{...inputStyle,width:70,fontSize:12,padding:'4px 6px'}}/>
              </div>
            ))}
          </div>
          <div style={{marginTop:8}}>
            <div style={lbl}>BENCH BAND RUN BY SETTING (IN)</div>
            <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginBottom:4}}>
              One taped straight line per bench setting, in setting order, FLAT FIRST.
              Footplate top surface to where the band ends, at full arm extension.
              These are specific to this bench — replace the bench and re-tape all of them.
            </div>
            <div style={{display:'flex',gap:3,flexWrap:'wrap'}}>
              {/* type="text" WITH A TEXT BUFFER -- mirror of
                  fitness_app.html, whose comment carries the full account.
                  A number input reports `.value === ""` for a half-typed
                  "49.", so the previous version wrote null over the stored
                  figure on the keystroke that typed the point. The buffer
                  holds the raw text; only a value that parses is stored. */}
              {[0,1,2,3,4,5,6,7].map(i => (
                /* type="number" and the EARLY RETURN, exactly as the sixteen
                   scalar measurements above do it. The first version was
                   type="text" committing through parseFloat with `value`
                   rebuilt from the PARSED number, so React's controlled-input
                   restoration erased the decimal point on the keystroke that
                   typed it: TYPING 52.5 STORED 525. Six of the eight real
                   figures carry a decimal. Mirror of fitness_app.html. */
                <input key={i} type="text" inputMode="decimal"
                  placeholder={String(i+1)}
                  value={travelBuf[i] != null ? travelBuf[i]
                         : ((BODY_MEASURE.benchTravelOptionsIn||[])[i] == null
                            ? '' : String((BODY_MEASURE.benchTravelOptionsIn||[])[i]))}
                  onChange={e => {
                    const raw = e.target.value
                    setTravelBuf({ ...travelBuf, [i]: raw })
                    const v = raw.trim() === '' ? null : Number(raw)
                    if (v !== null && (!isFinite(v) || v <= 0)) return
                    const a = (BODY_MEASURE.benchTravelOptionsIn||[]).slice()
                    while (a.length < 8) a.push(null)
                    /* NULLED, never dropped -- the buttons are numbered by INDEX. */
                    a[i] = v
                    saveTrainingStyle({ benchTravelOptionsIn: a }, user?.uid); setTsTick(tsTick+1)
                  }}
                  onBlur={() => {
                    const nb = { ...travelBuf }; delete nb[i]; setTravelBuf(nb)
                  }}
                  style={{...inputStyle,width:46,fontSize:10,padding:'4px 6px'}} />
              ))}
            </div>
          </div>
        </div>
      </details>

      {info.isWk ? (
        <div style={{display:'flex',flexDirection:'column',gap:12}}>
          <div style={{...widget,display:'flex',gap:28,flexWrap:'wrap',alignItems:'center'}}>
            <div><span style={lbl}>WORKOUT</span><span style={readoutStyle}>#{info.num}</span></div>
            <div><span style={lbl}>SESSION</span>
              <span style={{fontFamily:'monospace',fontSize:22,fontWeight:700,color:focusColor}}>{info.session}</span>
            </div>
            <div><span style={lbl}>WEEK</span>
              <span style={{...readoutStyle,color:info.isDeload?C.deload:C.readout}}>
                {info.week}{info.isDeload?' DELOAD':''}
              </span>
            </div>
            <div><span style={lbl}>FOCUS</span>
              <span style={{fontFamily:'monospace',fontSize:13,color:focusColor}}>
                {getSessionFocus(info.prog, info.session).label}
                {info.focus ? ' · ' + String(info.focus).toUpperCase() : ''}
              </span>
            </div>
            <div><span style={lbl}>PROGRAM</span>
              <span style={{fontFamily:'monospace',fontSize:12,color:C.textSec}}>
                P{info.prog.id} {info.prog.name.toUpperCase()}
              </span>
            </div>
          </div>
          <div style={widget}>
            <LoggedSessionView
              prog={info.prog} sKey={info.session} week={info.week}
              focusLabel={info.focus}
              exercises={exLogs}
              onExercisesChange={ex=>{setExLogs(ex);setSaved(false);}}
              gearInv={gearInv} gear={gearLogs}
              onGearChange={g=>{setGearLogs(g);setSaved(false);}}
              attach={attachLogs}
              opening={openingLogs}
              bandPath={bandPathLogs}
              onBandPathChange={b=>{setBandPathLogs(b); setSaved(false)}}
              pressSetup={pressSetupLogs}
              onPressSetupChange={p=>{setPressSetupLogs(p); setSaved(false)}}
              benchRung={benchRungLogs}
              onBenchRungChange={setBenchRungLogs}
              pressTravel={pressTravelLogs}
              onPressTravelChange={p=>{setPressTravelLogs(p); setSaved(false)}}
              subs={subsLogs}
              onSubsChange={sb=>{setSubsLogs(sb); setSaved(false)}}
              onOpeningChange={o=>{setOpeningLogs(o); setSaved(false)}}
              onAttachChange={a=>{setAttachLogs(a);setSaved(false);}}
              todayDate={todayISO} log={log}/>
          </div>
          <div style={widget}>
            <span style={lbl}>SESSION NOTES — how it felt, other training, anything to remember</span>
            <textarea value={notes}
              onChange={e=>{setNotes(e.target.value); setSaved(false)}}
              placeholder="e.g. X3 Force Bar · right shoulder tight on OHP · also did 3x5 deadlift Tue"
              style={{...inputStyle,width:'100%',minHeight:44,resize:'vertical',
                boxSizing:'border-box',fontFamily:'monospace',fontSize:11,
                lineHeight:1.5,paddingTop:6}}/>
          </div>
          <div style={{...widget,display:'flex',alignItems:'center',gap:16,flexWrap:'wrap'}}>
            <button style={{...btn(saved,saved?C.green:C.accent),padding:'8px 28px',fontSize:12}}
              onClick={handleSave}>
              {saved ? 'WORKOUT SAVED' : 'SAVE WORKOUT'}
            </button>
            <span style={{fontFamily:'monospace',fontSize:11,color:saved?C.green:C.dimGray}}>
              {saved ? 'Saved — check History tab to review'
                     : 'Log sets and bands above, then save when done'}
            </span>
          </div>
        </div>
      ) : (
        <div style={{...widget,textAlign:'center',padding:40}}>
          <div style={{fontFamily:'monospace',fontSize:22,color:C.dimGray,marginBottom:12}}>REST DAY</div>
          <div style={{fontFamily:'monospace',fontSize:11,color:C.textSec,marginBottom:24}}>
            Recovery is part of the program.
          </div>
          <div style={{display:'flex',justifyContent:'center',gap:32,flexWrap:'wrap'}}>
            <div>
              <span style={lbl}>NEXT WORKOUT</span>
              <span style={{...readoutStyle,fontSize:14}}>
                {info.nextDate.toLocaleDateString('en-US',
                  {weekday:'long',month:'short',day:'numeric'}).toUpperCase()}
              </span>
            </div>
            <div>
              <span style={lbl}>SESSION</span>
              <span style={{fontFamily:'monospace',fontSize:14,color:focusColor}}>
                {dayShort(info.session)} {getSessionFocus(info.prog,info.session).label}
              </span>
            </div>
            <div>
              <span style={lbl}>WEEK</span>
              <span style={{...readoutStyle,fontSize:14}}>
                {info.week}{info.isDeload?' DELOAD':''}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// HISTORY TAB
// ─────────────────────────────────────────────────────────────────────────────
// ── Editable past-session card — correct bands/reps/sets logged earlier ──
function HistoryEntryEditor({ entry, onSave, onDelete, onDone, gearInv, log }) {
  const [ex, setEx] = useState(() => JSON.parse(JSON.stringify(entry.exercises || {})))
  const [gr, setGr] = useState(() => JSON.parse(JSON.stringify(entry.gear || {})))
  /* Belt attachment heights, seeded from the entry. Without its own state the
     editor would re-stamp every belt exercise as RATED on any edit — the
     heights would still sit in the entry (they ride in via the spread below)
     while the load beside them said something else. */
  const [at, setAt] = useState(() => JSON.parse(JSON.stringify(entry.attach || {})))
  /* The adjustable-gear opening, seeded from the entry for the same reason:
     without its own state an edit would re-stamp every strap exercise as the
     degraded RATED while the opening still sat in the entry beside it. */
  const [op, setOp] = useState(() => JSON.parse(JSON.stringify(entry.opening || {})))
  /* The footplate band path, seeded from the entry for the same reason the
     opening is: re-opening a workout must not silently drop a choice that is
     already priced into its stamp. */
  const [bp, setBp] = useState(() => JSON.parse(JSON.stringify(entry.bandPath || {})))
  /* The press setup, seeded from the entry for the same reason the band path
     is: re-opening a workout must not silently drop a choice that is already
     priced into its stamp. */
  const [ps, setPs] = useState(() => JSON.parse(JSON.stringify(entry.pressSetup || {})))
  /* The taped band run, seeded from the entry for the same reason the press
     setup is: re-opening a workout must not silently drop a run already
     priced into its stamp. */
  const [pt, setPt] = useState(() => JSON.parse(JSON.stringify(entry.pressTravel || {})))
  /* Seeded from the entry for the same reason -- re-opening a workout must
     not silently drop which rung the bench was at. */
  const [br, setBr] = useState(() => JSON.parse(JSON.stringify(entry.benchRung || {})))
  /* THE SESSION NOTE, editable here since 2026-10-13. It always survived an
     edit -- the save below spreads `entry` -- but could never be changed, so a
     note written mid-workout was permanent. Named `nt` to match this file's
     two-letter editor-state convention (ex, gr, at, op, bp, ps). */
  const [nt, setNt] = useState(() => entry.notes || '')

  const mapSet = (id, i, fn) => setEx(prev => {
    const n = { ...prev }
    n[id] = (n[id] || []).map((s, idx) => idx === i ? fn({ ...s }) : s)
    return n
  })
  /* DELETE on undefined rather than assigning it. Clearing RIR, cycling side
     back to bilateral, or untoggling DOUBLED all pass undefined, and unlike
     TodayTab this editor hands `ex` straight to the entry without going
     through cleanExercises -- so an assigned undefined would ride into the
     Firestore write, which rejects it. (stripUndefined on the write path is
     the backstop; this keeps the in-memory entry honest too.) */
  const updateSet = (id, i, field, val) => mapSet(id, i, c => {
    if (val === undefined) delete c[field]; else c[field] = val
    return c
  })
  /* TWO FIELDS, ONE WRITE. `mapSet` takes a FUNCTION here, so two calls
     already compose and the DUMBBELL row worked in this editor while it was
     broken on the TodayTab card. That is the argument for the rule rather
     than against it: leaving it to the updater's shape is exactly what let
     the defect ship. All four editor sites make one write now. See
     TodayTab's updateSetFields for the full account.
     The delete-on-undefined rule above applies PER FIELD -- clearing the
     weight box passes undefined for both dbLb and dbCount, and an assigned
     undefined would ride into the Firestore write, which rejects it. */
  const updateSetFields = (id, i, patch) => mapSet(id, i, c => {
    Object.keys(patch).forEach(k => { if (patch[k] === undefined) delete c[k]; else c[k] = patch[k] })
    return c
  })
  const addSet = (id) => setEx(prev => {
    const n = { ...prev }; const arr = (n[id] || []).slice(); const last = arr[arr.length - 1]
    const lb = last ? setBandsOf(last) : []
    const lr = last ? (Array.isArray(last.segments) ? 0 : (last.reps||0)) : 0
    const ns = { reps: lr, bands: lb.slice() }
    // The fold belongs to the stack being copied — see LoggedExCard.addSet.
    if (last && last.doubled) ns.doubled = true
    /* The iron rides with the stack here too -- see the note in
       LoggedExCard.addSet for why it reads through setDumbbell. */
    const ldb2 = last ? RBTS_REPORTS.setDumbbell(last) : null
    if (ldb2) { ns.dbLb = ldb2.each; ns.dbCount = ldb2.count }
    /* A SEED SITE CARRIES NOTHING. Greg's ruling, 2026-11-08:
         "the cadence is on the set so a new set would start it's own
         cadence". A set with no cadenceSec of its own is not a set with no
         cadence -- cadenceOf resolves phase, then set, then PROFILE, so an
         unset one takes the profile standard, which IS its own cadence
         rather than the previous set's override. Copying the override
         forward would make a one-off slow set silently become the new
         default for everything seeded after it.
         tulSec and gapSec were never carried here and must not be: they are
         MEASUREMENTS of something that happened, and this set has not. */
    const lside = last ? setSide(last) : null
    if (lside === 'L') ns.side = 'R'; else if (lside === 'R') ns.side = 'L'
    arr.push(ns); n[id] = arr; return n
  })
  const removeSet = (id, i) => setEx(prev => { const n = { ...prev }; n[id] = (n[id] || []).filter((_, idx) => idx !== i); return n })
  const removeEx = (id) => {
    setEx(prev => { const n = { ...prev }; delete n[id]; return n })
    setGr(prev => { const n = { ...prev }; delete n[id]; return n })
    setAt(prev => { const n = { ...prev }; delete n[id]; return n })
    /* The other THREE maps this editor holds, added 2026-10-21. They were
       orphaned here while this app's in-session removeEx already cleared all
       six. All three are PRICING inputs keyed by exercise id. save() rebuilds
       each map from the exercises left, so an orphan never reached a saved
       entry; clearing it here is parity and a first line of defence.
       THIS COMMENT WAS WRONG UNTIL 2026-11-09. It said the removed exercise
       was "one click away, the ADD form is right there". IT IS NOT. THIS
       EDITOR CANNOT ADD AN EXERCISE AT ALL -- its controls are + SET,
       + PHASE / DROP, REMOVE EX, the two removals, SAVE CHANGES, CANCEL and
       DELETE SESSION, and this app has no LOG PAST SESSION form either. The
       sentence was written for the in-session card, where it is true, and
       copied to a place it does not describe. Greg found it while reading
       browser check 30, which had inherited the same false assumption and
       told him to add an exercise here. The clearing above is still right --
       only the reason given for it was wrong. Mirrors fitness_app.html. */
    setOp(prev => { const n = { ...prev }; delete n[id]; return n })
    setBp(prev => { const n = { ...prev }; delete n[id]; return n })
    setPs(prev => { const n = { ...prev }; delete n[id]; return n })
    /* The taped band run -- a fourth pricing input. Nothing can be re-added
       here, so no exercise can inherit it, and save() drops it anyway. Cleared
       so this editor matches every other removeEx in both apps. */
    setPt(prev => { const n = { ...prev }; delete n[id]; return n })
    /* And the bench rung, 2026-11-30. It prices nothing, and save() already
       drops it because it rebuilds from the exercises left; cleared here so
       this editor matches every other removeEx in both apps. */
    setBr(prev => { const n = { ...prev }; delete n[id]; return n })
  }
  const updateAttach = (id, h) => setAt(prev => {
    const n = { ...prev }
    if (h == null) delete n[id]; else n[id] = h
    return n
  })
  /* Same helper LoggedExCard uses, per exercise: the first set naming a band
     drives the ATTACH AT preview. `beltRigOf` no longer gates the per-set
     SINGLED/DOUBLED toggle -- the fold changes the load on BOTH paths since
     2026-08-03 -- it only selects the tooltip wording, same role as `beltRig`
     in LoggedExCard. */
  const refSetOf = (id) => {
    const arr = ex[id] || []
    for (let i = 0; i < arr.length; i++) { if (setBandsOf(arr[i]).length) return arr[i] }
    return {}
  }
  const beltRigOf = (id) => {
    const g = gr[id] || []
    if (!g.length) return false
    const inv = {}; (gearInv || []).forEach(x => { inv[x.id] = x })
    const gearOf = (gid) => inv[gid]
    return !!RBTS_REPORTS.beltPlateOf(g, gearOf) && RBTS_REPORTS.beltBeltPresent(g, gearOf)
  }
  // ── Phase-aware editing (mirrors LoggedExCard so ✎ EDIT handles segmented/intensifier/RIR sets) ──
  const usesSeg = (s) => listUsesSeg(RBTS_REPORTS.intensAll(s))
  /* The synthesized phase carries the PHASE-level fields -- a simple set IS
     one phase. Mirrors RBTS_REPORTS.setSegments. */
  const segsOf  = (s) => { if (Array.isArray(s.segments)) return s.segments; const g = {bands:(s.bands||[]).slice(), reps:s.reps||0}; if (typeof s.tulSec === 'number') g.tulSec = s.tulSec; if (s.cadenceSec) g.cadenceSec = s.cadenceSec; if (s.dbLb > 0) { g.dbLb = s.dbLb; if (s.dbCount > 0) g.dbCount = s.dbCount }; return [g] }
  /* COLLAPSING A SEGMENTED SET IS ONE RULE AND IT LIVES IN THE ENGINE.
     RBTS_REPORTS.collapseSegments holds it, and all FOUR editors -- the
     TODAY card and the HISTORY editor in each app -- call it. Written out
     four times it was wrong in all four: the reps were summed and the bands
     taken from phase 0 while `tulSec` and `cadenceSec` were dropped on the
     floor, so a drop set timed at 42s and 26s lost a real 68s measurement
     the moment it went back to "none". See the engine's own comment for the
     three rules and for the stale-value half of the same defect.
     Mirrors fitness_app.html. */
  const applyCollapse = (n) => {
    const cl = RBTS_REPORTS.collapseSegments(n)
    n.bands = cl.bands; n.reps = cl.reps
    if (cl.tulSec != null) n.tulSec = cl.tulSec; else delete n.tulSec
    /* The iron follows the bands. null means "no dumbbell", applied by
       DELETING -- the contract tulSec's null has. */
    if (cl.dbLb != null) n.dbLb = cl.dbLb; else delete n.dbLb
    if (cl.dbCount != null) n.dbCount = cl.dbCount; else delete n.dbCount
    /* PHASE 0'S CADENCE ONLY WHERE THE SET HAS NONE. A set-level override is
       the lifter's own and a phase must not overwrite it. */
    if (cl.cadenceSec && !n.cadenceSec) n.cadenceSec = cl.cadenceSec
    /* Partials sum onto the set, the same DELETE-on-null contract. */
    if (cl.partials != null) n.partials = cl.partials; else delete n.partials
    if (cl.partialRom != null) n.partialRom = cl.partialRom; else delete n.partialRom
    delete n.segments
    return n
  }
  /* A DELETED MEASUREMENT IS A REAL LOSS OF DATA, so the collapse asks
     first -- the same window.confirm this app already puts in front of
     deleting a logged session and of a destructive import. It asks ONLY
     for a PARTIAL measurement: an all-timed set keeps the sum and an
     untimed one never had anything to lose. */
  const collapseOk = (s) => {
    if (!s || !Array.isArray(s.segments)) return true
    const cl = RBTS_REPORTS.collapseSegments(s)
    if (!cl.dropped) return true
    const BR = String.fromCharCode(10) + String.fromCharCode(10)
    return window.confirm(
      'This set has a time on some of its phases and not on others.' + BR +
      'A straight set carries ONE time for the whole set, so a part ' +
      'measurement cannot be kept: the ' + cl.droppedSec + 's already ' +
      'recorded on ' + cl.timedPhases + ' of ' + cl.phases + ' phases ' +
      'will be DELETED.' + BR +
      'Time the remaining phases first if you want to keep it.')
  }
  const changeIntens = (id, i, k, slot) => {
    const wantSegK = listUsesSeg(RBTS_REPORTS.intensAfter((ex[id]||[])[i], slot||0, k))
    if (!wantSegK && !collapseOk((ex[id]||[])[i])) return
    return mapSet(id, i, n => {
    /* The FIRST dropdown is slot 0; ALSO boxes are 1 and up. Clearing the
       first promotes the next, and one phased choice makes the row phases. */
    const list = RBTS_REPORTS.intensAfter(n, slot||0, k)
    const wantSeg = listUsesSeg(list)
    RBTS_REPORTS.applyIntens(n, list)
    if (wantSeg && !Array.isArray(n.segments)) {
      /* A simple set IS one phase, so tulSec/cadenceSec on the set are
         that phase's own figure. gapSec is not carried: nothing precedes
         a single phase. Mirrors RBTS_REPORTS.setSegments. */
      const g0 = {bands:(n.bands||[]).slice(), reps:n.reps||0}
      if (typeof n.tulSec === 'number') g0.tulSec = n.tulSec
      if (n.cadenceSec) g0.cadenceSec = n.cadenceSec
      /* PARTIALS MOVE TO PHASE 1, never copied: one home for one count. */
      if (n.partials > 0) { g0.partials = n.partials; if (n.partialRom) g0.partialRom = n.partialRom }
      /* THE IRON MOVES TOO (2026-11-29): it is phase-level, like the bands, and
         was left on the set where no reader of a segmented set looks. */
      if (n.dbLb > 0) { g0.dbLb = n.dbLb; if (n.dbCount > 0) g0.dbCount = n.dbCount }
      n.segments=[g0]; delete n.bands; delete n.reps
      /* THE TIME MOVES, IT IS NOT COPIED. Leaving n.tulSec in place gave
         the figure TWO homes: the phase was then edited while the set
         kept the old value, and collapsing the set later restored it --
         a figure three edits stale, wearing a MEASURED badge. One home
         for one measurement. cadenceSec goes with it for the same
         reason: it is a PHASE-level field, and setSegments reads it off
         the set only when there are no phases to read it from. */
      delete n.tulSec; delete n.cadenceSec
      delete n.partials; delete n.partialRom
      delete n.dbLb; delete n.dbCount
    }
    else if (!wantSeg && Array.isArray(n.segments)) { applyCollapse(n) }
    RBTS_REPORTS.prunePartners(n)
    return n
    })
  }
  const updateSeg = (id, i, segIdx, field, val) => mapSet(id, i, n => {
    const segs=(n.segments||segsOf(n)).map(g=>({...g})); segs[segIdx]={...segs[segIdx],[field]:val}; n.segments=segs; delete n.bands; delete n.reps; return n
  })
  /* The same two-fields-one-write rule, for a PHASE. See updateSetFields. */
  const updateSegFields = (id, i, segIdx, patch) => mapSet(id, i, n => {
    const segs=(n.segments||segsOf(n)).map(g=>({...g})); segs[segIdx]={...segs[segIdx],...patch}; n.segments=segs; delete n.bands; delete n.reps; return n
  })
  const addSeg = (id, i) => mapSet(id, i, n => {
    const segs=(n.segments||segsOf(n)).map(g=>({...g}))
    /* A SEED SITE CARRIES NOTHING. Greg's ruling, 2026-11-08:
         "the cadence is on the set so a new set would start it's own
         cadence". A set with no cadenceSec of its own is not a set with no
         cadence -- cadenceOf resolves phase, then set, then PROFILE, so an
         unset one takes the profile standard, which IS its own cadence
         rather than the previous set's override. Copying the override
         forward would make a one-off slow set silently become the new
         default for everything seeded after it.
         tulSec and gapSec were never carried here and must not be: they are
         MEASUREMENTS of something that happened, and this set has not. */
    /* ONE RULE, in the engine: copies the load, and on RUN THE RACK fills in
       the next lighter one. It carries no time, gap or cadence. */
    const ns=RBTS_REPORTS.nextPhase(n, rackOpts())
    segs.push(ns); n.segments=segs; delete n.bands; delete n.reps; return n
  })
  const removeSeg = (id, i, segIdx) => mapSet(id, i, n => {
    const segs=(n.segments||segsOf(n)).filter((_,gi)=>gi!==segIdx); n.segments=segs; delete n.bands; delete n.reps; return n
  })

  function save() {
    // Keep gear scoped to exercises still in the session; drop empty selections.
    const cleanGear = {}
    Object.keys(ex).forEach(id => {
      const g = gr[id]
      if (Array.isArray(g) && g.length) cleanGear[id] = g
    })
    /* Attachment heights, scoped the same way and guarded the same way. An
       exercise removed in this edit must not keep its height alive in the
       saved entry. */
    const cleanAttach = {}
    Object.keys(ex).forEach(id => {
      const h = at[id]
      if (h != null && isFinite(h)) cleanAttach[id] = h
    })
    /* The adjustable-gear opening, scoped identically. */
    const cleanOpening = {}
    Object.keys(ex).forEach(id => {
      const n = op[id]
      if (n != null && isFinite(n)) cleanOpening[id] = n
    })
    /* The footplate band path, scoped identically. The guard is a non-empty
       STRING, not isFinite: a path key is a string and isFinite('len') is
       false, so copying the opening's guard would drop every one of them. */
    const cleanBandPath = {}
    Object.keys(ex).forEach(id => {
      const k = bp[id]
      if (typeof k === 'string' && k) cleanBandPath[id] = k
    })
    /* The press setup, scoped and guarded identically. */
    const cleanPressSetup = {}
    Object.keys(ex).forEach(id => {
      const k = ps[id]
      if (typeof k === 'string' && k) cleanPressSetup[id] = k
    })
    /* The taped band run, scoped identically -- finitePos in spirit: a number
       greater than zero. NOT isFinite, which accepts null, '' and '55'; and
       NOT the non-empty STRING test cleanPressSetup above uses, because this
       value is a NUMBER. Copying either neighbouring guard would be the bug. */
    const cleanPressTravel = {}
    Object.keys(ex).forEach(id => {
      const v = pt[id]
      if (typeof v === 'number' && isFinite(v) && v > 0) cleanPressTravel[id] = v
    })
    /* A RUNG IS A POSITIVE INTEGER. The strict match against the OFFERED list
       lives at the write site, where that list is in hand; the save cannot see
       it, so this is the shape check it can make alone -- and deliberately NOT
       a truthiness test, which would be right only by accident because rungs
       are 1-based. */
    const cleanBenchRung = {}
    Object.keys(ex).forEach(id => {
      const v = (br||{})[id]
      if (typeof v === 'number' && isFinite(v) && v > 0 && v === Math.round(v)) cleanBenchRung[id] = v
    })
    /* Re-stamp load from the sets actually being saved. The freeze-at-save
       rule exists so a later band re-measurement can't rewrite what a past
       workout meant -- it does not apply here, because the user is
       rewriting this entry right now, so there is no earlier truth being
       protected, only a stale one that would contradict the new sets. If
       the new sets can no longer produce a stamp (e.g. every band was
       removed), drop `load` instead of leaving the old value behind. */
    const loadStamp = RBTS_REPORTS.stampLoad(ex, cleanGear,
                           makeReportCtx({ log, gear: gearInv, myBands: [] }), cleanAttach,
                           cleanOpening, cleanBandPath, cleanPressSetup, cleanPressTravel,
                           cleanBenchRung)
    const updated = RBTS_REPORTS.applyLoadStamp(
      { ...entry, exercises: ex, gear: cleanGear, attach: cleanAttach,
        opening: cleanOpening, bandPath: cleanBandPath, pressSetup: cleanPressSetup,
        pressTravel: cleanPressTravel,
        benchRung: cleanBenchRung,
        /* undefined, not '', so clearing the field really clears it --
           JSON.stringify drops an undefined value on save. */
        notes: nt.trim() || undefined,
        editedAt: new Date().toISOString() },
      loadStamp)
    onSave(updated)
    onDone(true)
  }
  function deleteSession() {
    if (!window.confirm(`Delete this entire logged session (${entry.date} ${entry.session})? This cannot be undone.`)) return
    onDelete(entry)
    onDone(true)
  }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:8}}>
      <div style={{fontFamily:'monospace',fontSize:10,color:C.amber}}>
        ⚡ EDITING — set an intensifier (drop, M-Set…) per set to log phases (▼1, ▼2) + RIR; adjust bands/reps; then SAVE CHANGES.
      </div>
      {Object.keys(ex).length===0 && (
        <div style={{fontFamily:'monospace',fontSize:11,color:C.dimGray}}>
          No exercises left in this session — use DELETE SESSION to remove it entirely.
        </div>
      )}
      {Object.entries(ex).map(([id,sets]) => (
        <div key={id} style={{background:C.bgInput,borderRadius:5,padding:'8px 10px'}}>
          <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:6}}>
            <span style={{fontFamily:'monospace',fontSize:11,color:C.text,flex:1}}>
              <span style={{color:C.dimGray}}>#{id} </span>{EXERCISE_NAMES[id]||id}<DumbbellTag id={id}/>
            </span>
            <button onClick={()=>removeEx(id)} title="Remove this exercise from the session"
              style={{...btn(false,C.red),fontSize:10,padding:'3px 8px'}}>REMOVE EX</button>
          </div>
          <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginBottom:6}}>
            <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>GEAR</span>
            <GearPicker inv={gearInv} selected={gr[id]||[]} exId={id}
              onChange={ids=>setGr(prev=>({...prev,[id]:ids}))}
              bands={setBandsOf(refSetOf(id))} doubled={!!refSetOf(id).doubled}
              oneSided={RBTS_REPORTS.setsOneSided ? RBTS_REPORTS.setsOneSided(ex[id]||[]) : false}
              attachHeightIn={at[id]} onAttachChange={h=>updateAttach(id,h)}
              opening={op[id]}
              onOpeningChange={n=>setOp(prev=>{const x={...prev}; if(n==null) delete x[id]; else x[id]=n; return x})}
              bandPath={bp[id]}
              onBandPathChange={k=>setBp(prev=>{const x={...prev};
                /* Non-empty STRING, not isFinite -- a path key is a string. */
                if (typeof k !== 'string' || !k) delete x[id]; else x[id]=k; return x})}
              pressSetup={ps[id]}
              onPressSetupChange={k=>setPs(prev=>{const x={...prev};
                if (typeof k !== 'string' || !k) delete x[id]; else x[id]=k; return x})}
              pressTravel={pt[id]}
              onPressTravelChange={v=>setPt(prev=>{const x={...prev};
                /* A NUMBER greater than zero, not isFinite -- see cleanPressTravel above. */
                if (typeof v !== 'number' || !isFinite(v) || v <= 0) delete x[id]; else x[id]=v; return x})}
              benchRung={br[id]}
              onBenchRungChange={(v,inches,rungs)=>{
                /* The press fields move with the rung here too; the RULE lives
                   in benchRungPressFields, the writes are inline because this
                   editor holds its maps directly. */
                const pf = benchRungPressFields(Number(id), v, inches)
                if (pf) {
                  setPs(prev=>({...prev, [id]: pf.setup}))
                  setPt(prev=>{const x={...prev};
                    if (pf.travel == null) delete x[id]; else x[id]=pf.travel; return x})
                }
                setBr(prev=>{const x={...prev};
                  /* The strict match against the rungs the picker OFFERED. */
                  if (!RBTS_REPORTS.benchRungValid(v, rungs)) delete x[id]; else x[id]=v; return x})
              }}/>
          </div>
          {(sets||[]).map((s,i) => {
            const seg=usesSeg(s); const segs=segsOf(s); const straight=isPlainSet(s)
            return (
              <div key={i} style={ straight
                ? {marginBottom:8,paddingBottom:2}
                : {border:`1px solid ${C.amber}33`,borderRadius:6,padding:'7px 8px',marginBottom:8,background:`${C.amber}08`} }>
                <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                  <span style={{fontFamily:'monospace',fontSize:11,color:C.dimGray,minWidth:20,flexShrink:0}}>S{i+1}</span>
                  <span onClick={()=>updateSet(id,i,'side', nextSide(setSide(s)) || undefined)}
                    title="Which side this set worked — tap to cycle: — bilateral · L left · R right"
                    style={{fontFamily:'monospace',fontSize:10,fontWeight:700,cursor:'pointer',userSelect:'none',
                      color: setSide(s) ? C.readout : C.dimGray,
                      border:`1px solid ${setSide(s) ? C.readout+'66' : 'rgba(255,255,255,0.12)'}`,
                      borderRadius:4,padding:'5px 7px',flexShrink:0,minWidth:12,textAlign:'center'}}>
                    {setSide(s) || '—'}
                  </span>
                  <select value={setIntensifier(s)} title="Intensifier used on this set"
                    onChange={e=>changeIntens(id,i,e.target.value)}
                    style={{background:C.bgInput,
                      color:straight?C.dimGray:C.amber,
                      border:`1px solid ${straight?'rgba(255,255,255,0.12)':C.amber+'66'}`,
                      borderRadius:4,padding:'6px 4px',fontSize:10,fontFamily:'monospace',flexShrink:0,maxWidth:150}}>
                    {INTENS_OPTS.map(k => <option key={k} value={k}>{k==='straight'?'— none —':intensLabel(k)}</option>)}
                  </select>
                  <div style={{display:'flex',alignItems:'center',gap:3,flexShrink:0}}>
                    <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>RIR</span>
                    <input type="number" min="0" max="9"
                      value={s.rir==null?'':s.rir} placeholder={String(DEFAULT_RIR)}
                      title="Reps in reserve for the whole set (blank = your default)"
                      onChange={e=>{const v=e.target.value; updateSet(id,i,'rir', v===''?undefined:Math.max(0,parseInt(v)||0))}}
                      style={{...inputStyle,width:34,textAlign:'center',padding:'6px 3px',fontSize:12}}/>
                  </div>
                  {(setHasAnyBand(s) || !!s.doubled) && (
                    <button
                      onClick={()=>updateSet(id,i,'doubled', s.doubled ? undefined : true)}
                      title={'DOUBLED = the whole stack is folded over on itself. This is a '
                        + 'SEPARATE axis from how many bands you logged: two of the same band '
                        + 'side by side is a count of 2 on the band tag, not a fold. Folding '
                        + 'halves the free length at the same range of motion, so it is a big '
                        + 'jump -- see the EFFECTIVE figure, not the band ratings.'
                        + (beltRigOf(id) ? " On this belt rig it also halves the loop's rest length." : '')}
                      style={{...btn(!!s.doubled),fontSize:9,padding:'5px 7px',flexShrink:0}}>
                      {s.doubled ? 'DOUBLED' : 'SINGLED'}
                    </button>
                  )}
                  <span style={{flex:1}}></span>
                  {sets.length>1 && (
                    <button style={{...btn(false,C.red),fontSize:11,padding:'6px 10px',flexShrink:0}}
                      onClick={()=>removeSet(id,i)}>✕</button>
                  )}
                </div>
                <AlsoPicker set={s} onPick={(slot,k) => changeIntens(id, i, k, slot)}/>
                <PartnerPicker exId={id} set={s} ids={Object.keys(ex)}
                  onChange={v=>updateSet(id,i,'partners',v)}/>
                {seg ? (
                  <div style={{display:'flex',flexDirection:'column',gap:5,marginTop:6}}>
                    {segs.map((g,gi) => (
                      <div key={gi} style={{display:'flex',flexDirection:'column',gap:0}}>
                       <div style={{display:'flex',alignItems:'flex-start',gap:6,flexWrap:'wrap'}}>
                        <span style={{fontFamily:'monospace',fontSize:10,color:C.amber,minWidth:30,paddingTop:9,flexShrink:0}} title="Resistance phase / drop">▼{gi+1}</span>
                        <div style={{flex:1,minWidth:150}}>
                          <SetLoadInputs exId={id} phase={g} doubled={!!s.doubled}
                            onBands={v=>updateSeg(id,i,gi,'bands',v)}
                            onDumbbell={v=>{
                              updateSegFields(id,i,gi,{dbLb:v.each,
                                dbCount:v.each === undefined ? undefined : v.count})
                            }}/>
                        </div>
                        <div style={{display:'flex',alignItems:'center',gap:2,flexShrink:0}}>
                          <button style={{...btn(false),padding:'6px 11px',fontSize:14}} onClick={()=>updateSeg(id,i,gi,'reps',Math.max(0,(g.reps||0)-1))}>−</button>
                          <input type="number" min="0" max="999" value={g.reps||''} placeholder="0"
                            onChange={e=>updateSeg(id,i,gi,'reps',Math.max(0,parseInt(e.target.value)||0))}
                            style={{...inputStyle,width:46,textAlign:'center',padding:'6px 4px',fontSize:13}}/>
                          <button style={{...btn(false),padding:'6px 11px',fontSize:14}} onClick={()=>updateSeg(id,i,gi,'reps',(g.reps||0)+1)}>+</button>
                          <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginLeft:2}}>reps</span>
                          <PartialsBox g={g} amber={isPartialsSet(s)}
                            title="Partial reps in this phase, after its full reps or on their own (blank = none)"
                            onPatch={pt => updateSegFields(id,i,gi,pt)}/>
                        </div>
                        {segs.length>1 && (
                          <button style={{...btn(false,C.red),fontSize:11,padding:'6px 10px',flexShrink:0}} onClick={()=>removeSeg(id,i,gi)}>✕</button>
                        )}
                       </div>
                       <PhaseTime phase={g} set={s} showGap={gi > 0} exId={id}
                         onChange={(f,v) => updateSeg(id,i,gi,f,v)}/>
                      </div>
                    ))}
                    <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                      <button style={{...btn(false,C.amber),fontSize:10,padding:'5px 10px'}} onClick={()=>addSeg(id,i)}>+ PHASE / DROP</button>
                      <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>{segs.reduce((a,g)=>a+(g.reps||0),0)} total reps · one RIR for the whole set</span>
                      {/* A set logged before 2026-11-29 holds ONE count for the whole set. */}
                      {s.partials != null && <PartialsBox g={s} amber={isPartialsSet(s)}
                        title="Partial reps at the end of the whole set (blank = none)"
                        onPatch={pt => updateSetFields(id,i,pt)}/>}
                    </div>
                  </div>
                ) : (
                  <div style={{display:'flex',flexDirection:'column',gap:0,marginTop:6}}>
                   <div style={{display:'flex',alignItems:'flex-start',gap:6,flexWrap:'wrap'}}>
                    <div style={{flex:1,minWidth:160}}>
                      <SetLoadInputs exId={id} phase={s} doubled={!!s.doubled}
                        onBands={v=>updateSet(id,i,'bands',v)}
                        onDumbbell={v=>{
                          updateSetFields(id,i,{dbLb:v.each,
                            dbCount:v.each === undefined ? undefined : v.count})
                        }}/>
                    </div>
                    <div style={{display:'flex',alignItems:'center',gap:2,flexShrink:0}}>
                      <button style={{...btn(false),padding:'6px 11px',fontSize:14}} onClick={()=>updateSet(id,i,'reps',Math.max(0,(s.reps||0)-1))}>−</button>
                      <input type="number" min="0" max="999" value={s.reps||''} placeholder="0"
                        onChange={e=>updateSet(id,i,'reps',Math.max(0,parseInt(e.target.value)||0))}
                        style={{...inputStyle,width:46,textAlign:'center',padding:'6px 4px',fontSize:13}}/>
                      <button style={{...btn(false),padding:'6px 11px',fontSize:14}} onClick={()=>updateSet(id,i,'reps',(s.reps||0)+1)}>+</button>
                      <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginLeft:2}}>reps</span>
                      <PartialsBox g={s} amber={isPartialsSet(s)}
                        title="Partial reps done after the full-ROM reps, or on their own when no full rep was possible (blank = none)"
                        onPatch={pt => updateSetFields(id,i,pt)}/>
                    </div>
                   </div>
                   <PhaseTime phase={s} set={s} showGap={false} exId={id}
                     onChange={(f,v) => updateSet(id,i,f,v)}/>
                  </div>
                )}
              </div>
            )
          })}
          <button style={{...btn(false,C.green),fontSize:11,padding:'6px 12px'}}
            onClick={()=>addSet(id)}>+ SET</button>
        </div>
      ))}
      <div style={{background:C.bgInput,borderRadius:5,padding:'8px 10px'}}>
        <span style={lbl}>SESSION NOTES</span>
        <textarea value={nt}
          onChange={e=>setNt(e.target.value)}
          placeholder="how it felt, other training that day, anything to remember"
          style={{...inputStyle,width:'100%',minHeight:44,resize:'vertical',
            boxSizing:'border-box',fontFamily:'monospace',fontSize:11,
            lineHeight:1.5,paddingTop:6}}/>
      </div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
        <button style={{...btn(true,C.green),padding:'6px 18px',fontSize:11}} onClick={save}>SAVE CHANGES</button>
        <button style={{...btn(false),padding:'6px 18px',fontSize:11}} onClick={()=>onDone(false)}>CANCEL</button>
        <button style={{...btn(false,C.red),padding:'6px 18px',fontSize:11,marginLeft:'auto'}} onClick={deleteSession}>DELETE SESSION</button>
      </div>
    </div>
  )
}

/* `settings` is here for FOUR fields and `onChangeSettings` for ONE.

   EXPORTED: splitId, startDate, schedule and progIdx -- the four keys that
   decide what a training day prescribes and when the rotation starts. The
   split override has ridden the export since 2026-10-21; the other three were
   added 2026-11-09 on Greg's ruling, after a measured comparison showed this
   app's export carried 11 top-level keys against the HTML app's 18 and
   explained every omission but those three.

   WRITTEN BACK: all four, through onChangeSettings, and this app has only a
   MERGE -- no REPLACE ALL -- so each import has to ASK before it changes a
   prescription. TWO confirms, not one: the split override answers "which
   split", and the other three answer "which days, and which workout on each".
   They are separate decisions and they almost never fire together.

   (This comment claimed ONE field until 2026-11-09, then claimed one field was
   written back, and both were made false by the next commit the same day. A
   prop list is exactly where a stale count misleads the next reader, which is
   why it is being kept current rather than left to rot.) */
function HistoryTab({ log, onMergeImport, onImportCustomEx, onSaveEntry, onDeleteEntry, gearInv, myBands, onImportInventory, invLoaded, user, onProgramsChanged, settings, onChangeSettings }) {
  const uid = user ? user.uid : null
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate]     = useState(() => localISO())
  const [editKey, setEditKey]   = useState(null)

  const entries = useMemo(() =>
    log
      .filter(e => (!fromDate||e.date>=fromDate) && (!toDate||e.date<=toDate))
      .sort((a,b) => b.date.localeCompare(a.date)),
    [log, fromDate, toDate])

  function exportCSV() {
    const header = ['Date','Day','Program','Week','Session','Workout',
      'Exercise ID','Exercise Name','Set','Side','Reps','Partials',
      'Band 1','Band 1 Res','Band 2','Band 2 Res','Band 3','Band 3 Res']
    const rows = [header]
    entries.forEach(e => {
      const dayName = new Date(e.date+'T12:00:00').toLocaleDateString('en-US',{weekday:'long'})
      Object.entries(e.exercises||{}).forEach(([exId,sets]) => {
        ;(sets||[]).forEach((s,si) => {
          const bands = s.bands||[]
          const getBand = i => {
            const b = BANDS.find(x=>x.id===bands[i])
            return b ? [`${b.brand} ${b.color} ${b.model} ${b.lengthIn}in`, b.res] : ['','']
          }
          const b1=getBand(0),b2=getBand(1),b3=getBand(2)
          rows.push([e.date,dayName,e.programId||'',e.week||'',e.session,e.workoutNum||'',
            exId,EXERCISE_NAMES[exId]||exId,si+1,setSide(s)||'',s.reps||0,RBTS_REPORTS.setPartials(s)||'',
            b1[0],b1[1],b2[0],b2[1],b3[0],b3[1]])
        })
      })
    })
    if (rows.length===1) { alert('No logged sets in this date range.'); return }
    const csv = rows.map(r=>r.map(v=>'"'+String(v||'').replace(/"/g,'""')+'"').join(',')).join('\n')
    const a = document.createElement('a')
    a.href = 'data:text/csv;charset=utf-8,'+encodeURIComponent(csv)
    a.download = `workout_log_${fromDate||'all'}_to_${toDate||'all'}.csv`
    a.click()
  }

  function exportJSON() {
    const data = {
      exportedAt: new Date().toISOString(),
      rbts_log: log,
      rbts_customExercises: getLocalCustomEx(),   // definitions travel with the log
      /* A GLOBAL key that reached NO backup of any kind until 2026-08-07 --
         not Firestore, not either app's export. Each app held its own copy on
         its own origin, so clearing site data or iOS evicting PWA storage
         destroyed the program builder's output with nothing to restore from,
         and re-entering it by hand in both apps was the symptom.

         Unconditional, unlike the omit-when-empty fields above: an empty
         array here is harmless because the MERGE path is additive and never
         clears. (rbts_customBands and rbts_hiddenBrands are deliberately
         absent -- this app has no custom-band form and no brand manager, so
         exporting them would write keys nothing here ever reads.) */
      rbts_customPrograms: getCustomPrograms(),
      /* Rides the backup since 2026-08-31. Without it a deletion made HERE can
         reach fitness_app.html by no route at all: that app has no Firestore,
         and the file that travels between them carried only the list. */
      rbts_customProgramsTombstones: getCustomProgramTombstones(),
      rbts_owner: (() => { try { return localStorage.getItem('rbts_owner') || '' }
                           catch { return '' } })(),
      // Inventory only once it has actually loaded — an export taken during the
      // initial cloud sync would otherwise carry empty arrays, which import as
      // a deliberate inventory wipe on another device.
      ...(invLoaded ? { rbts_gear: gearInv || [], rbts_myBands: myBands || [] } : {}),
      /* THE RACK RIDES THIS EXPORT TOO. Unlike the inventory above it is
         read straight from localStorage rather than gated on invLoaded:
         it is not a Firestore-backed list, so there is nothing to wait
         for, and omitting it when a lazy load had not run is exactly how
         the three schedule keys went missing for months. */
      rbts_myDumbbells: getLocalMyDumbbells(),
      /* Measurements are expensive to produce and exist only where they were
         entered — the two apps do not share an origin, so without these the
         gear geometry and band calibration would have to be typed twice.
         Omitted entirely when empty, so an export from a device that has none
         cannot read as a deliberate wipe on import. */
      ...(Object.keys(getLocalBandGeom()).length ? { rbts_bandGeom: getLocalBandGeom() } : {}),
      ...(getLocalBodyweight().length ? { rbts_bodyweight: getLocalBodyweight() } : {}),
      /* THE THREE SCHEDULE KEYS, in this app's export since 2026-11-09 and in
         NONE before it -- GREG'S RULING, after a browser run measured the two
         exports side by side on the same data: 18 top-level keys from
         fitness_app.html against 11 from here. Four of the seven differences
         are explained in the comments around this object and are right; these
         three were absent with no comment at all, which is what made them
         conspicuous next to an export that justifies every other omission.

         THE ARGUMENT IS THE ONE rbts_splitId MAKES DIRECTLY BELOW, word for
         word. These keys sync between THIS app's devices (settings reaches
         users/{uid}/meta/settings), but fitness_app.html has NO Firestore and
         the file is the only route between the two apps -- so without these
         lines, changing your schedule or your program HERE reached that app by
         no route at all. A desktop-to-phone transfer carried all three and a
         phone-to-desktop transfer dropped them; that asymmetry was the shape
         of the problem.

         THE FILE CARRIES THE VALUE, NOT THE STORAGE ENCODING, and here that
         needs no work: these come from getLocalSettings, which reads through
         lsGet and therefore JSON.parses, so the strings are already bare.
         fitness_app.html had to strip its own quotes on 2026-10-23 for the
         same reason -- its export shipped lsGet's RAW result, and a quoted
         value read by the other app is the defect that cost the split
         override. Do not add a stringify step here to "match" that one: the
         two apps now agree on the file format, and it is the bare value.

         `|| '0'` ON progIdx IS NOT COSMETIC AND IS NOT A ZERO-GUARD -- it
         matches fitness_app.html's own export line exactly, because that
         app's REPLACE ALL guard is a bare truthiness test on the value. A
         number 0 is FALSY there, so exporting index 0 as a number would mean
         the first program in the list never restores, silently, while every
         other index does. Its own export writes the string "0" for precisely
         this reason. The value is a BARE ARRAY INDEX into PROGRAMS, so it
         only names the same program when both devices hold the same
         custom-program tail -- rbts_customPrograms rides this same file, and
         REPLACE ALL stores both before it asks for the reload that reads them.

         THE MERGE READS THEM TOO, SINCE 2026-11-09. For one commit this
         comment said the opposite, because the export was built on Greg's
         first ruling and the import on his second two messages later: "ask
         first, name the consequence, and stay silent when the file already
         agrees." The merge block below does exactly that, behind ONE confirm
         for the three. */
      rbts_startDate: settings.startDate || '',
      rbts_schedule:  settings.schedule  || '',
      rbts_progIdx:   settings.progIdx   || '0',
      /* THE SPLIT OVERRIDE, in a backup since 2026-10-21 and in NONE before
         that. It decides which sessions every training day prescribes. It does
         sync between this app's devices (settings reaches
         users/{uid}/meta/settings), but fitness_app.html has NO Firestore, so
         without this line the two apps could hold different overrides and
         prescribe different sessions for the same day with no route between
         them. Unconditional, and `|| ''` is the stored meaning rather than a
         placeholder: '' IS the cleared state, i.e. each program uses its own
         split. */
      rbts_splitId: settings.splitId || '',
      /* The PROFILE carries rirTarget, defaultSets and volumeModel.

         TWO CLAIMS WERE CUT FROM THIS COMMENT ON 2026-10-21, both stale and
         both load-bearing. It said the profile also carries `splitId`, "which
         live[s] nowhere else" -- the profile had that field, it rode this
         export, and NOTHING EVER READ IT; the active split is rbts_splitId
         above. And it claimed this app had no editor for these fields, which
         stopped being true on 2026-08-27 when the TRAINING STYLE panel shipped
         here. A reader who trusted either sentence concluded the split was
         backed up here, which is how finding B stayed invisible. (Neither old
         sentence is quoted verbatim: the parity suite asserts both ABSENT over
         this whole file, and quoting one would defeat its own assertion.)

         The file is still the only way a training-style change crosses
         between the two apps, and without it they quietly disagree about how
         many sets to seed and whether volume landmarks apply. Same
         omit-when-empty rule as above, so an export from a device with no
         profile cannot read as a deliberate wipe. Mirrors fitness_app.html. */
      ...(getLocalProfiles().length
            ? { rbts_profiles: getLocalProfiles(),
                rbts_activeProfile: localStorage.getItem('rbts_activeProfile') || '' }
            : {}),
    }
    const a = document.createElement('a')
    a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data, null, 2))
    a.download = `rbts_backup_${new Date().toISOString().slice(0,10)}.json`
    a.click()
  }

  function mergeFile(e) {
    const file = e.target.files[0]; if (!file) return
    const reader = new FileReader()
    reader.onload = async ev => {
      try {
        const state = JSON.parse(ev.target.result)
        const fileOwner = (state && typeof state.rbts_owner === 'string') ? state.rbts_owner : ''
        let myOwner = ''
        try { myOwner = localStorage.getItem('rbts_owner') || '' } catch { /* storage is best effort */ }
        const verdict = RBTS_REPORTS.ownerMatches(fileOwner, myOwner)
        if (verdict === 'mismatch') {
          alert('This backup belongs to ' + fileOwner.toUpperCase() + '.\n' +
                'Your log belongs to ' + myOwner.toUpperCase() + '.\n\n' +
                'MERGE IMPORT is for your own devices. Merging another person\'s ' +
                'sessions into your log would mix their training into your ' +
                'history and your analyzer figures.\n\nNothing was changed.')
          return
        }
        /* THE ONLY MESSAGE OF THE THREE THAT IS DELIBERATELY *NOT* IDENTICAL TO
           fitness_app.html's. This app has no TRAINING STYLE panel, and typing
           a name in the HTML app would not help either: that writes ownerName
           into rbts_profiles on a DIFFERENT ORIGIN, while this app reads
           localStorage['rbts_owner'], which only signing in writes. So
           `unknown-mine` here means exactly "signed out", and the HTML app's
           wording would be wrong 100% of the time it fired. */
        if (verdict === 'unknown-mine') {
          alert('This backup belongs to ' + fileOwner.toUpperCase() + '.\n\n' +
                'This device has no owner set, so I cannot tell whether that is ' +
                'you.\n\nSign in with your Google account to set it, then try ' +
                'the merge again.\n\nNothing was changed.')
          return
        }
        const incoming = Array.isArray(state.rbts_log) ? state.rbts_log
                       : (Array.isArray(state) ? state : null)
        // Custom exercise definitions (from the HTML app or another PWA device)
        // ride along in the same backup file — merge them first so imported log
        // entries referencing ids ≥1000 (or 216/217) resolve to names.
        const customs = Array.isArray(state && state.rbts_customExercises) ? state.rbts_customExercises : []
        const addedEx = customs.length && onImportCustomEx ? onImportCustomEx(customs) : 0
        /* Custom PROGRAMS merge by id, file wins. PROGRAMS is read at module
           load, so a reload is needed before a newly arrived program appears in
           the picker; same posture as the profile below.

           NO LONGER PURELY ADDITIVE (2026-08-31): a tombstone the file brings
           removes a program held here, so the count of removals is carried to
           both alerts below rather than left silent. */
        const mergedProgs = mergeCustomPrograms(
          state && state.rbts_customPrograms,
          state && state.rbts_customProgramsTombstones)
        const progsGone = mergedProgs ? mergedProgs.removed.length : 0
        /* An imported program has to reach the cloud too, or it lives on this
           device only and the next reconcile from another device merges it
           away as absent. */
        if (mergedProgs && onProgramsChanged) onProgramsChanged()
        /* THE SPLIT OVERRIDE, behind a confirm, and the confirm is the whole
           design. This app has no REPLACE ALL, so the merge is the only door
           -- but the split decides WHICH SESSIONS every training day
           prescribes, and a merge changing that silently would be the loudest
           possible change arriving through the quiet, additive door. The HTML
           app can restore it without asking because there it sits on the
           REPLACE ALL path, which already means "make this device look like
           the file". Same shape as the inventory confirm below, this file's
           established pattern for "the file wins, but say so first".

           THE GUARD IS A typeof TEST, NOT A TRUTHINESS TEST. '' is a REAL
           value here -- it means "each program uses its own split" -- so a
           truthy check would silently refuse to restore a deliberately
           CLEARED override. A file written before 2026-10-21 carries no such
           key and this does nothing, the rule the measurements follow.

           SKIPPED ENTIRELY when the file agrees with this device, so an
           ordinary same-owner merge asks nothing. */
        let splitMsg = ''
        if (typeof (state && state.rbts_splitId) === 'string') {
          const SPL = RBTS_PHASE1?.SPLITS || {}
          /* unq, BECAUSE THE FILE MAY CARRY THE STORAGE ENCODING RATHER THAN
             THE VALUE. fitness_app.html writes this key through useLS, which
             JSON.stringifies, and its export shipped lsGet's RAW result until
             2026-10-23 -- so every backup that app has ever written carries
             `"upper_lower_4"` WITH ITS QUOTE CHARACTERS, 15 of them, not 13.
             Compared bare, the two sides always differed: the confirm fired on
             an ordinary same-owner merge claiming a change that did not exist,
             printed the raw key where the label belongs (nameOf cannot find a
             quoted key, so it falls through to v), and on OK stored a
             DOUBLY-encoded value that unquoteSched only half unwraps, leaving
             userSplitId's splitsReg lookup to miss and answer "" -- the
             override silently CLEARED, and pushed to Firestore and the phone.
             The quotes are stripped here rather than only at the source,
             because the files that already exist cannot be rewritten. */
          const fileSplit = unq(state.rbts_splitId)
          const mySplit = (settings && settings.splitId) || ''
          const nameOf = v => v ? ((SPL[v] && SPL[v].label) || v)
                                : "cleared \u2014 each program's own split"
          if (fileSplit !== mySplit) {
            if (window.confirm(
                  `File sets the SPLIT OVERRIDE to ${nameOf(fileSplit)}. `
                + `This device currently uses ${nameOf(mySplit)}. `
                + `That changes which sessions every training day prescribes. Continue?`)) {
              onChangeSettings({ splitId: fileSplit })
              splitMsg = ` Split override: ${nameOf(fileSplit)}.`
            } else splitMsg = ' Split override: skipped.'
          }
        }
        /* THE THREE SCHEDULE KEYS, behind ONE confirm. Greg's ruling,
           2026-11-09: "ask first, name the consequence, and stay silent when
           the file already agrees" -- the precedent rbts_splitId set directly
           above. His export ruling came first; this is the other half of the
           same question, answered two messages later.

           ONE CONFIRM FOR THREE KEYS, NOT THREE. persistSettings writes them
           together, they travel out of one settings object, and between them
           they answer ONE question: which days are training days, and which
           workout each one is. A PARTIAL ANSWER IS INCOHERENT -- startDate is
           what countWkDays counts from, so it drives the session rotation and
           the program week, and taking a new schedule while keeping the old
           start date prescribes a day NEITHER device would have prescribed.
           Asking three times for one decision also teaches the reader to press
           OK without reading, which is the opposite of a confirm's purpose.

           THE EMPTY STRING IS ABSENCE HERE, NOT A VALUE -- the exact OPPOSITE
           of rbts_splitId above, so copying that block's typeof guard would be
           the defect. "" IS the cleared state for the split override; for a
           start date or a schedule it only means the exporting device held
           nothing, because both apps write `|| ''`. progIdx needs a third
           guard again: a FINITE test that ACCEPTS 0, since 0 is the first
           program and a real index that a truthiness test would silently drop.
           Three keys, three guards, each the shape its own value's domain asks
           for. Same lesson as pressSetup, for the third time.

           unq() FIRST, for the reason the split override block states at
           length: every backup fitness_app.html wrote before 2026-10-23
           carries the storage encoding rather than the value, so comparing
           bare reports a difference that does not exist and prints the raw
           form where a label belongs.

           progIdx IS A BARE ARRAY INDEX, so it names the same program only
           when both devices hold the same custom-program tail. This block sits
           AFTER the customPrograms merge for that reason -- the ordering the
           sign-in reconcile uses deliberately. It does not close the gap:
           PROGRAMS is read at module load, so a program that arrived in THIS
           file is not in the picker until a reload, and the confirm says so
           rather than naming a program it cannot resolve. */
        let schedMsg = ''
        {
          const str = v => (typeof v === 'string' ? v.trim() : '')
          const fileSd = str(unq(state && state.rbts_startDate)) || null
          const fileSc = str(unq(state && state.rbts_schedule)) || null
          const rawPi = state ? state.rbts_progIdx : undefined
          const nPi = (rawPi === '' || rawPi === null || rawPi === undefined)
                        ? NaN : Number(unq(rawPi))
          const filePi = (Number.isFinite(nPi) && nPi >= 0) ? Math.floor(nPi) : null
          const myPi = Number(settings && settings.progIdx)
          /* schedLabel parses the token, so a hand-edited or future token must
             not take the whole merge down with it -- the raw token is a worse
             label but an honest one. */
          const schedName = v => { try { return schedLabel(v) } catch { return v } }
          const progName = i => (PROGRAMS && PROGRAMS[i])
            ? `P${i + 1} ${PROGRAMS[i].name}`
            : `P${i + 1} (not loaded on this device yet -- reload after the merge)`
          const rows = []
          if (fileSd !== null && fileSd !== str(settings && settings.startDate))
            rows.push(`  START DATE  ${str(settings && settings.startDate) || '(none)'}`
                      + `  ->  ${fileSd}`)
          if (fileSc !== null && fileSc !== str(settings && settings.schedule))
            rows.push(`  SCHEDULE    ${schedName(str(settings && settings.schedule))}`
                      + `\n              ->  ${schedName(fileSc)}`)
          if (filePi !== null && filePi !== myPi)
            rows.push(`  PROGRAM     ${progName(myPi)}  ->  ${progName(filePi)}`)
          /* SILENT WHEN THE FILE AGREES, which is the ordinary same-owner
             merge and must ask nothing. A key the file does not carry is left
             alone entirely -- the rule the measurements, the profile and the
             split override all follow, so a backup written before 2026-11-09
             cannot blank a schedule. */
          if (rows.length) {
            if (window.confirm('File changes WHEN AND WHAT YOU TRAIN:\n\n'
                  + rows.join('\n') + '\n\n'
                  + 'That decides which days are training days and which workout '
                  + 'each one is. Cancel keeps this device\'s schedule and merges '
                  + 'everything else. Continue?')) {
              const patch = {}
              if (fileSd !== null) patch.startDate = fileSd
              if (fileSc !== null) patch.schedule = fileSc
              if (filePi !== null) patch.progIdx = filePi
              onChangeSettings(patch)
              schedMsg = ` Schedule: ${rows.length} setting`
                       + (rows.length === 1 ? '' : 's') + ' changed.'
            } else schedMsg = ' Schedule: skipped.'
          }
        }
        // Inventory (gear + MY BANDS) is independent of the log merge.
        const invMsg = onImportInventory ? await onImportInventory(state) : ''
        /* Measurements ride along too — the two apps do not share an origin,
           so this file is the only way gear geometry and band calibration
           reach the other one. Only ever applied when the file actually
           carries them, so an older backup cannot wipe newer measuring.
           saveLocalBandGeom stamps updatedAt and, when signed in, pushes to
           Firestore (best-effort) — same as an in-app edit in BandCalibration. */
        let measMsg = ''
        /* PER FIELD, file wins on what it carries. This was a wholesale
           replace until 2026-08-10: a file naming 25 bands left rbts_bandGeom
           holding exactly those 25 keys, so every other band lost its entire
           entry -- rest length, width, thickness, the measured[] force curve
           and the note. saveLocalBandGeom then pushed that truncated map to
           Firestore, so the loss propagated to the other device rather than
           staying here. Nothing on screen would have reported it: a band with
           no geometry reads exactly like one that was never measured. */
        if (state && state.rbts_bandGeom && typeof state.rbts_bandGeom === 'object') {
          const bg = RBTS_REPORTS.mergeBandGeom(getLocalBandGeom(), state.rbts_bandGeom)
          saveLocalBandGeom(bg.map, uid)
          measMsg += ` Band calibration: ${bg.added} new, ${bg.updated} updated.`
        }
        if (Array.isArray(state && state.rbts_bodyweight) && state.rbts_bodyweight.length) {
          saveLocalBodyweight(state.rbts_bodyweight)
          measMsg += ` ${state.rbts_bodyweight.length} bodyweight entries.`
        }
        /* THE RACK: REPLACES, BEHIND ONE CONFIRM THAT NAMES THE CONSEQUENCE.
           A union cannot express "I sold the 3s", so an additive merge would
           keep a weight that is gone and put it in the advice forever. Greg's
           rule for the three schedule keys applies: ask first, name what is
           lost, and STAY SILENT WHEN THE FILE AGREES with what is stored --
           a prompt with nothing to decide trains people to click OK.

           Array.isArray, never truthiness: an EMPTY list is a real value
           meaning "I own none", and a truthy test would refuse to restore a
           rack somebody deliberately emptied. */
        if (Array.isArray(state && state.rbts_myDumbbells)) {
          const haveDb = getLocalMyDumbbells()
          const sameDb = JSON.stringify(haveDb) ===
            JSON.stringify(state.rbts_myDumbbells.slice().sort((a, b) => a.lb - b.lb))
          if (sameDb) {
            saveLocalMyDumbbells(state.rbts_myDumbbells)
          } else if (confirm(
              `File lists ${state.rbts_myDumbbells.length} dumbbell weight(s). ` +
              `This REPLACES this device's ${haveDb.length}. Continue?`)) {
            saveLocalMyDumbbells(state.rbts_myDumbbells)
            measMsg += ` Dumbbells replaced (${state.rbts_myDumbbells.length}).`
          } else {
            measMsg += ' Dumbbells: skipped.'
          }
        }
        /* Profile: only ever restored from a file that actually carries one, so
           an older backup cannot wipe it. TRAINING_STYLE is read at module load,
           so say plainly that a reload is needed rather than leaving the app
           running on the old profile. Mirrors fitness_app.html. saveLocalProfiles
           stamps updatedAt and pushes to Firestore when signed in, same as
           saveLocalBandGeom above; rbts_activeProfile is a device-local pointer
           (which profile is active here), not part of the synced document. */
        if (Array.isArray(state && state.rbts_profiles) && state.rbts_profiles.length) {
          try {
            saveLocalProfiles(state.rbts_profiles, uid)
            if (state.rbts_activeProfile) localStorage.setItem('rbts_activeProfile', state.rbts_activeProfile)
            /* "split" was in this list until 2026-10-21 and was never true: the
               profile had a splitId field and nothing ever read it. The split
               override is reported by splitMsg, from the key that decides it. */
            measMsg += ' Profile restored (RIR, set seeding, volume model) — RELOAD for it to take effect.'
          } catch { /* storage full: the rest of the import still stands */ }
        }
        if (!incoming) {
          if (customs.length || invMsg || measMsg || splitMsg || schedMsg || mergedProgs) {
            /* A file carrying ONLY tombstones has no log and no list, and
               lands here. It must still report what it removed. */
            alert('No rbts_log in file.' +
              (customs.length ? ` Imported ${customs.length} custom exercise definition(s) (${addedEx} new).` : '') +
              (mergedProgs ? ` Custom programs: ${mergedProgs.list.length} total.` : '') +
              (progsGone ? ` ${progsGone} program${progsGone === 1 ? ' was' : 's were'} deleted elsewhere and REMOVED here.` : '') +
              invMsg + measMsg + splitMsg + schedMsg)
            return
          }
          alert('Invalid file — expected an rbts_log array.'); return
        }
        /* The clash list must be computed from the SAME copy the merge is
           applied to. handleMergeImport applies against localStorage; `log` is
           React state, and if the two ever disagree (a failed write, a render
           mid-sync) the dialog would describe something other than what
           happens. fitness_app.html reads getLog() for both. */
        const split = RBTS_REPORTS.splitLogMerge(logBase(log), incoming)
        let policy = 'mine'
        if (split.clashes.length) {
          const lines = split.clashes.slice(0, 12).map(c =>
            `   ${c.key}  (${Object.keys(c.mine.exercises || {}).length} exercises here, ` +
            `${Object.keys(c.theirs.exercises || {}).length} in the file)`).join('\n')
          const more = split.clashes.length > 12
                     ? `\n   ...and ${split.clashes.length - 12} more` : ''
          if (!window.confirm(`Merging ${incoming.length} session(s).\n\n` +
                `${split.fresh.length} are new and will be added.\n\n` +
                `${split.clashes.length} already exist in your log:\n${lines}${more}` +
                '\n\nOK to decide what happens to those, or Cancel to abandon ' +
                'the whole merge.')) {
            /* "Nothing was changed" was FALSE. By the time this dialog runs the
               inventory has been replaced wholesale and the custom exercises,
               programs and band calibration have all been merged. Cancelling
               abandons the LOG merge and nothing else. This whole item exists
               because an alert misdescribed what a merge did to the log; the
               same sentence one layer out is the same defect. */
            alert('Log merge cancelled. Your log is unchanged.' + invMsg + splitMsg + schedMsg +
                  '\n\nAnything else this file carried -- custom exercises, ' +
                  'programs, band calibration, the split override -- was ' +
                  'already merged before this point.')
            return
          }
          policy = window.confirm(`Use the FILE'S version of those ` +
                `${split.clashes.length} session(s)?\n\n` +
                'OK  = use the file\'s (replaces them)\n' +
                `Cancel = keep mine (the ${split.fresh.length} ` +
                'new session(s) still merge)\n\n' +
                'Nothing is removed either way.') ? 'file' : 'mine'
        }
        const res = await onMergeImport(incoming, policy)
        /* A storage failure reports itself instead of dressing up as a merge
           of zero sessions. `result` is initialised to zeroes and is only
           filled inside the try block, so without this the alert read
           "Added 0 session(s), kept 0 of yours" on a full quota -- while React
           state HAD merged, so the screen disagreed with the message. */
        if (res && res.stored === false) {
          alert('Could not save the merged log on this device — storage is ' +
                'probably full.\n\nWhat you see on screen has merged, but it ' +
                'will be lost on reload. Nothing was sent to the cloud.' +
                invMsg + measMsg + splitMsg + schedMsg)
          return
        }
        alert(`Added ${res ? res.added : '?'} session(s), ` +
          (policy === 'file' ? `replaced ${res ? res.replaced : '?'}`
                             : `kept ${res ? res.kept : '?'} of yours`) + '.' +
          ((verdict === 'unknown-file' || verdict === 'unknown-both')
             ? '\n\nNOTE: this file carries no owner name, so I could not check ' +
               'whose log it is.' : '') +
          (customs.length ? ` Custom exercises: ${customs.length} in file, ${addedEx} new.` : '') +
          (mergedProgs ? ` Custom programs: ${mergedProgs.list.length} total — RELOAD to see them.` : '') +
          (progsGone ? ` ${progsGone} program${progsGone === 1 ? ' was' : 's were'} deleted elsewhere and REMOVED here.` : '') +
          (res && res.synced ? ' Synced to the cloud.' : ' Saved locally (sign in to sync).') +
          invMsg + measMsg + splitMsg + schedMsg)
      } catch (err) { alert('Could not read file: ' + err.message) }
    }
    reader.readAsText(file); e.target.value = ''
  }

  return (
    <div style={{display:'flex',flexDirection:'column',gap:12}}>
      <div style={{...widget,display:'flex',flexWrap:'wrap',gap:16,alignItems:'flex-end'}}>
        <div>
          <span style={lbl}>FROM</span>
          <input type="date" value={fromDate} onChange={e=>setFromDate(e.target.value)} style={inputStyle}/>
        </div>
        <div>
          <span style={lbl}>TO</span>
          <input type="date" value={toDate} onChange={e=>setToDate(e.target.value)} style={inputStyle}/>
        </div>
        <div><span style={lbl}>SESSIONS</span><span style={readoutStyle}>{entries.length}</span></div>
        <button style={{...btn(false,C.green),padding:'6px 18px',fontSize:11}} onClick={exportCSV}>EXPORT CSV</button>
        <button style={{...btn(false,'#7ecfff'),padding:'6px 18px',fontSize:11}} onClick={exportJSON}>EXPORT JSON</button>
        {/* Prints exactly what the FROM/TO filter shows: `entries` is the same
            memo the cards below render from. */}
        <ReportButtons label="PRINT RANGE"
          doc={() => RBTS_REPORTS.buildHistoryDoc(
            makeReportCtx({ log, gear: gearInv, myBands }),
            { entries, fromDate, toDate, single: false })}
          name={() => `history_${fromDate || 'all'}_to_${toDate || 'all'}.md`}/>
        <label style={{...btn(false,C.green),padding:'6px 18px',fontSize:11,cursor:'pointer'}}
          title="Add or replace sessions by date — syncs to the cloud when signed in">
          MERGE IMPORT
          <input type="file" accept=".json" style={{display:'none'}} onChange={mergeFile}/>
        </label>
      </div>

      {entries.length===0 ? (
        <div style={{...widget,textAlign:'center',padding:40}}>
          <div style={{fontFamily:'monospace',color:C.dimGray}}>No entries in this date range.</div>
          <div style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,marginTop:8}}>
            Log a workout on the Today tab and hit Save Workout.
          </div>
        </div>
      ) : entries.map(e => {
        const focusCol = getSessionFocus(PROGRAMS.find(p=>p.id===e.programId),e.session)?.color ?? C.accent
        const exCount  = Object.keys(e.exercises||{}).length
        const setCount = Object.values(e.exercises||{}).reduce((n,s)=>n+(s?s.length:0),0)
        const entKey    = e.date+'|'+e.session
        const isEditing = editKey===entKey
        return (
          <div key={e.date+e.session} style={widget}>
            <div style={{display:'flex',alignItems:'center',gap:14,marginBottom:12,flexWrap:'wrap'}}>
              <span style={{fontFamily:'monospace',fontSize:15,color:C.readout}}>{e.date}</span>
              <span style={{...pill(focusCol),fontSize:11,padding:'3px 10px'}}>
                {dayShort(e.session)} {getSessionFocus(PROGRAMS.find(p=>p.id===e.programId),e.session)?.label ?? ''}
              </span>
              <span style={{fontFamily:'monospace',fontSize:11,color:C.textSec}}>
                P{e.programId} Wk{e.week} #{e.workoutNum||'?'}
              </span>
              <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
                {exCount} exercises {setCount} sets
              </span>
              {e.completedAt && (
                <span style={{fontFamily:'monospace',fontSize:10,color:C.green,marginLeft:'auto'}}>
                  {new Date(e.completedAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}
                </span>
              )}
              <button style={{...btn(isEditing,C.amber),fontSize:10,padding:'3px 12px',marginLeft:e.completedAt?0:'auto'}}
                onClick={()=>setEditKey(isEditing?null:entKey)}>
                {isEditing ? '▾ EDITING' : '✎ EDIT'}
              </button>
              <ReportButtons label="PRINT"
                doc={() => RBTS_REPORTS.buildHistoryDoc(
                  makeReportCtx({ log, gear: gearInv, myBands }),
                  { entries: [e], single: true })}
                name={() => `session_${e.date}_${e.session}.md`}/>
            </div>
            {/* THE SESSION NOTE, on the card rather than only in the printed
                report. buildHistoryDoc has rendered e.notes since it was
                written; nothing on screen in either app did until 2026-10-13.
                pre-wrap because the field is multi-line and a collapsed note
                is barely more use than a hidden one. Silent when absent.
                Hidden while EDITING since 2026-10-13: the editor carries its
                own editable notes field, and showing the saved copy above it
                displayed the same note twice with the upper one looking live
                when it is not. */}
            {!isEditing && e.notes ? (
              <div style={{background:C.bgInput,borderRadius:5,padding:'7px 10px',
                marginBottom:8,borderLeft:'2px solid '+C.accentDim}}>
                <span style={{...lbl,marginBottom:3}}>SESSION NOTES</span>
                <div style={{fontFamily:'monospace',fontSize:11,color:C.textSec,
                  lineHeight:1.5,whiteSpace:'pre-wrap'}}>{e.notes}</div>
              </div>
            ) : null}
            {isEditing ? (
              <HistoryEntryEditor entry={e} onSave={onSaveEntry} onDelete={onDeleteEntry}
                onDone={()=>setEditKey(null)} gearInv={gearInv} log={log}/>
            ) : (
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:6}}>
              {(() => {
              /* PERFORMED id -> SCHEDULED id, built once per entry rather than
                 per exercise: a session has a handful of substitutions and a
                 per-exercise rebuild is quadratic across a multi-year log. */
              const subBack = {}
              Object.keys(e.subs||{}).forEach(schedId => {
                subBack[String(e.subs[schedId])] = Number(schedId)
              })
              return Object.entries(e.exercises||{}).map(([exId,sets]) => (
                <div key={exId} style={{background:C.bgInput,borderRadius:5,padding:'7px 10px'}}>
                  <div style={{fontFamily:'monospace',fontSize:11,color:C.text,marginBottom:5}}>
                    <span style={{color:C.dimGray}}>#{exId} </span>{EXERCISE_NAMES[exId]||exId}
                  </div>
                  {subBack[String(exId)] != null && (
                    <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,
                      letterSpacing:'0.08em',marginTop:-2,marginBottom:5}}>
                      SUBSTITUTED FOR {EXERCISE_NAMES[subBack[String(exId)]] || `#${subBack[String(exId)]}`}
                    </div>
                  )}
                  {e.gear && Array.isArray(e.gear[exId]) && e.gear[exId].length > 0 && (
                    <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginBottom:4}}>
                      ⚙ {e.gear[exId].map(gid => {
                        const g = (gearInv||[]).find(x=>x.id===gid)
                        return g ? RBTS_REPORTS.gearItemName(g) : null
                      }).filter(Boolean).join(' + ') || '(gear no longer in inventory)'}
                    </div>
                  )}
                  {(sets||[]).map((s,i) => {
                    const nameBands=(arr)=>(arr||[]).map(bid=>{
                      const b=BANDS.find(x=>x.id===bid)
                      return b?`${b.brand.split(' ')[0]} ${b.color} (${b.res}lbs)`:bid
                    }).join(' + ')
                    const reps=setRepsOf(s); const intens=setIntensifier(s)
                    const segs=Array.isArray(s.segments)?s.segments:null
                    return (
                      <div key={i} style={{marginBottom:segs?4:2}}>
                        <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec}}>
                          <span style={{color:C.dimGray}}>S{i+1} </span>
                          {/* THE UNIT (fixed 2026-11-09). A 45-second plank read `45r`
                              here, in both apps. The PHASE line below needs no branch:
                              a hold cannot carry segments. */}
                          <span style={{color:reps>=PROG_REPS?C.green:C.text}}>{reps}{RBTS_REPORTS.isTimeBased(exId)?'s':'r'}{partialsSfx(s)}{setSide(s)?' '+setSide(s):''}</span>
                          {tulSfx(s,exId) && (
                            <span style={{fontFamily:'monospace',fontSize:10,color:C.readout}}
                              title="Measured time under load. A tilde means a phase of this set was not timed and its seconds are NOT included. A gap is unloaded time between phases and is never counted as time under load.">
                              {tulSfx(s,exId)}
                            </span>
                          )}
                          {cadSfx(s,exId) && (
                            <span style={{fontFamily:'monospace',fontSize:10,
                              color:/FAST|SLOW/.test(cadSfx(s,exId))?C.amber:C.green}}
                              title="Measured seconds divided by reps, for the working phase of the set (the first with a full rep) -- the phase the progression judgment is made on.">
                              {cadSfx(s,exId)}
                            </span>
                          )}
                          {intens!=='straight' && <span style={{color:C.amber}}> ⚡{RBTS_REPORTS.intensAll(s).map(intensLabel).join(' + ')}{RBTS_REPORTS.setPartners(s).length ? ' '+RBTS_REPORTS.partnerPhrase(s, x => EXERCISE_NAMES[x]) : ''}</span>}
                          {!segs && nameBands(setBandsOf(s)) && <span style={{color:C.dimGray}}> {nameBands(setBandsOf(s))}</span>}
                          {/* The iron, 2026-11-24. Matches fitness_app.html's history
                              line; a drop set names its iron per phase below. */}
                          {!segs && RBTS_REPORTS.dumbbellSetPhrase(s) && <span style={{color:C.readout}}> {RBTS_REPORTS.dumbbellSetPhrase(s)}</span>}
                          {/* The fold, 2026-09-21. Matches fitness_app.html's
                              history line. No !segs guard: foldLabel walks every
                              segment, so a drop set names its fold too. */}
                          {RBTS_REPORTS.foldLabel(s) && (
                            <span title="Whether the whole band stack was folded over on itself"
                              style={{color:C.textSec,fontSize:9,letterSpacing:'0.06em'}}>
                              {' '}{RBTS_REPORTS.foldLabel(s)}</span>
                          )}
                        </div>
                        {segs && segs.map((g,j) => (
                          <div key={j} style={{fontFamily:'monospace',fontSize:10,color:C.dimGray,paddingLeft:18}}>
                            <span style={{color:C.amber}}>{j===0?'└':'·'} </span>
                            <span style={{color:C.textSec}}>{g.reps||0}r{partialsSfx(g)}</span>
                            {nameBands(g.bands) && <span> {nameBands(g.bands)}</span>}
                            {RBTS_REPORTS.dumbbellSetPhrase(g) && <span style={{color:C.readout}}> {RBTS_REPORTS.dumbbellSetPhrase(g)}</span>}
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              ))
              })()}
            </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

/* Gear dimensions -- the numbers that decide how hard a band actually pulls.
   Ported from fitness_app.html. A value the user types IS the measurement, so
   it sets source/verified AND userEdited, which pins it against any future
   GEAR_DIMS revision. Reads through resolveGearDims so an item that arrived
   from Firestore with no stored dims still shows the table's figures. */
function GearDims({ it, onChange }) {
  const [open, setOpen] = useState(false)
  const d = RBTS_REPORTS.resolveGearDims(it) || {}
  const fields = RBTS_REPORTS.gearDimFieldsFor(it.type)
  const src = RBTS_REPORTS.gearDimSource({ dims: d })
  /* `catalog` and `computed` added 2026-08-27 (finding 9b) -- same maps as
     fitness_app.html. An unlabelled tier renders as `undefined` on the badge. */
  const SRC_COLOR = { measured: C.green, catalog: C.amber, computed: C.dimGray,
                      vendor: '#7ecfff', estimated: C.amber, none: C.dimGray }
  const SRC_LABEL = { measured: 'MEASURED', catalog: 'CATALOG', computed: 'COMPUTED',
                      vendor: 'VENDOR', estimated: 'ESTIMATE', none: 'NO DIMS' }
  /* Same already-resolved shape the gearDimSource call above uses. */
  const attribution = RBTS_REPORTS.gearDimAttribution({ dims: d })

  function setField(k, raw) {
    /* A value the user typed is measured by definition -- and userEdited pins
       it, so a later GEAR_DIMS revision can never overwrite their number.
       Shared with fitness_app.html via applyGearDimEdit in rbts_reports.js. */
    const next = RBTS_REPORTS.applyGearDimEdit(d, k, raw)
    onChange({ ...it, dims: next })
  }

  if (!fields.length) return null
  return (
    <div style={{paddingLeft:26}}>
      <span onClick={() => setOpen(!open)}
        title="Dimensions that change how hard the band actually pulls"
        style={{...pill(SRC_COLOR[src]), cursor:'pointer', fontSize:9}}>
        {open ? '▾' : '▸'} DIMS · {SRC_LABEL[src]}
      </span>
      {/* Finding 9b: a figure that reached this device through the shared table
          says whose tape it is, rather than presenting itself as a measurement
          taken here. Absent for a number typed in this panel -- that one IS the
          user's own. */}
      {attribution && (
        <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,marginLeft:6}}>
          taped by {attribution.by}, {attribution.span}
        </span>
      )}
      {open && (
        <div style={{marginTop:6,padding:'8px 10px',background:C.bgInput,borderRadius:4,
          border:`1px solid ${C.accentDim}55`}}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:8}}>
            {fields.map(f => (
              <div key={f.k} style={{display:'flex',flexDirection:'column',gap:2}}>
                <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>
                  {f.l.toUpperCase()}{f.hint ? ` · ${f.hint}` : ''}
                </span>
                <div style={{display:'flex',alignItems:'center',gap:4}}>
                  <input type="number" step="0.125" min="0"
                    value={d[f.k] == null ? '' : d[f.k]}
                    onChange={e => setField(f.k, e.target.value)}
                    style={{...inputStyle, width:70, fontSize:12, padding:'4px 6px'}}/>
                  <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>in</span>
                </div>
              </div>
            ))}
          </div>
          {d.note && (
            <div style={{marginTop:6,fontFamily:'monospace',fontSize:9,color:C.amber,lineHeight:1.5}}>
              {d.note}
            </div>
          )}
          <div style={{marginTop:6,fontFamily:'monospace',fontSize:9,color:C.dimGray,lineHeight:1.5}}>
            {src === 'measured'
              ? 'You measured these. The load model may treat them as real.'
              : src === 'vendor'
                ? 'Published by the vendor but not confirmed on your unit. Overwrite with a tape measure when you can.'
                : 'An estimate, not a measurement. Measure it and type the number here.'}
          </div>
        </div>
      )}
    </div>
  )
}

/* Band calibration -- rest length and Tension Master readings, the physical
   measurements the effective-load model needs (see CLAUDE.md "Effective Load
   Model"). Without a real rest length the model falls back to the catalog's
   nominal loop length, and every stretch figure is wrong by however much the
   band actually differs from its advertised size.

   Ported from fitness_app.html's BandCalibration. The parsing/validation --
   what a typed rest length means, how one Tension Master reading gets added,
   edited or cleared, and the "fewer than 2 readings never claims MEASURED"
   floor -- all live once in rbts_reports.js (applyBandRestLengthEdit /
   applyBandMeasuredPointEdit / bandCalibrationLabel) so both apps share
   exactly the same behaviour instead of a hand-duplicated inline copy; this
   component only renders and wires up state.

   rbts_bandGeom works the same signed in or signed out -- writes always go
   to localStorage first (saveLocalBandGeom below never touches the network)
   and, since Task 6, also sync to users/{uid}/meta/bandGeom when signed in
   (best-effort; a rejected cloud write never blocks or undoes the local
   save). Before Task 6 this was local-only and round-tripped only through a
   backup export/import; that path still works unchanged for signed-out use
   and for carrying calibration between the two apps, which do not share an
   origin. */
/* ── MY DUMBBELLS ──────────────────────────────────────────────────────
   The dumbbells the user owns, so "progress the load" can name a weight
   they actually have. [{lb, qty}] in rbts_myDumbbells. Mirrors the HTML
   app's MyDumbbells panel.

   IT STARTS EMPTY AND IS NEVER SEEDED, for the same reason the GEAR
   inventory stopped being seeded on 2026-08-21: an inventory is a claim
   about a room, and this app goes to four rooms.

   TWO OF A WEIGHT MAKES A PAIR. The qty is what lets the advice tell a
   pair from a single bell: a qty of 1 can be the next step for a
   one-handed lift and can never be the next pair. */
function MyDumbbells() {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState(getLocalMyDumbbells())
  const [newLb, setNewLb] = useState('')
  const [newQty, setNewQty] = useState('2')

  const commit = next => { saveLocalMyDumbbells(next); setList(getLocalMyDumbbells()) }
  const removeAt = lb => commit(list.filter(e => e.lb !== lb))
  const setQty = (lb, q) => {
    const n = parseInt(q, 10)
    if (!isFinite(n) || n < 1) return
    commit(list.map(e => e.lb === lb ? { lb: e.lb, qty: n } : e))
  }
  const add = () => {
    const lb = parseFloat(newLb)
    let q = parseInt(newQty, 10)
    if (!isFinite(lb) || lb <= 0) return
    if (!isFinite(q) || q < 1) q = 1
    /* A WEIGHT ALREADY IN THE LIST REPLACES ITS QTY rather than appearing
       twice: two rows for 40 lb would make the rack ambiguous. */
    commit([...list.filter(e => e.lb !== lb), { lb, qty: q }])
    setNewLb('')
  }

  const total = list.reduce((a, e) => a + e.lb * e.qty, 0)
  return (
    <div style={widget}>
      <div onClick={() => setOpen(!open)}
        style={{cursor:'pointer',display:'flex',alignItems:'center',gap:8}}>
        <span style={lbl}>MY DUMBBELLS</span>
        <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
          {open ? '\u25be' : '\u25b8'} {list.length
            ? `${list.length} weight(s), ${Math.round(total)} lb of iron`
            : 'none recorded'}
        </span>
      </div>
      {open && (
        <div style={{marginTop:10}}>
          <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec,lineHeight:1.6,marginBottom:10}}>
            What you own, so READY can name the next pair instead of saying
            &quot;add load&quot;. TWO of a weight makes a PAIR: a single dumbbell can
            still be the next step for a one-handed lift, and can never be the next
            pair. The app never suggests a weight you have not entered here.
          </div>
          {list.length ? (
            <div style={{display:'flex',flexDirection:'column',gap:4,marginBottom:10}}>
              {list.map(e => (
                <div key={e.lb} style={{display:'flex',alignItems:'center',gap:8}}>
                  <span style={{fontFamily:'monospace',fontSize:12,color:C.readout,minWidth:58}}>
                    {e.lb} lb
                  </span>
                  <span style={{fontSize:9,color:C.dimGray}}>qty</span>
                  <input type="number" min="1" max="20" value={e.qty}
                    onChange={ev => setQty(e.lb, ev.target.value)}
                    style={{...inputStyle,width:46,textAlign:'center',padding:'5px 4px',fontSize:12}}/>
                  <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,flex:1}}>
                    {e.qty >= 2 ? 'pair available' : 'single bell only'}
                  </span>
                  <button onClick={() => removeAt(e.lb)}
                    title={`Remove ${e.lb} lb from your inventory`}
                    style={{...btn(false),padding:'4px 9px',fontSize:11}}>
                    {'\u2715'}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
            <input type="number" inputMode="decimal" step="0.5" min="0" max="999"
              value={newLb} placeholder="lb" title="The weight of ONE dumbbell"
              onChange={e => setNewLb(e.target.value)}
              style={{...inputStyle,width:62,textAlign:'right',padding:'6px 5px',fontSize:12}}/>
            <span style={{fontSize:9,color:C.dimGray}}>lb</span>
            <input type="number" min="1" max="20" value={newQty}
              onChange={e => setNewQty(e.target.value)}
              title="How many of this weight you own"
              style={{...inputStyle,width:46,textAlign:'center',padding:'6px 4px',fontSize:12}}/>
            <span style={{fontSize:9,color:C.dimGray}}>qty</span>
            <button onClick={add} style={{...btn(true),padding:'6px 12px',fontSize:11}}>ADD</button>
          </div>
        </div>
      )}
    </div>
  )
}

function BandCalibration({ myBands, user }) {
  const [open, setOpen] = useState(false)
  const [geom, setGeom] = useState(() => getLocalBandGeom())
  const pool = myBands.length ? BANDS.filter(b => myBands.indexOf(b.id) >= 0) : []
  const uid = user ? user.uid : null

  /* `geom` is what this panel RENDERS; it is never what an edit is computed
     from. Both setters rebuild the whole map, and they read it through
     getLocalBandGeom at the moment of the edit (bandGeomRestEdit /
     bandGeomPointEdit take the reader, not a map, so a snapshot cannot be
     passed by accident). The sign-in reconcile writes localStorage without
     touching component state, and it runs last in a long serial await chain
     — so on a cold start there is a window in which adopted calibration is
     in storage and not in this component. Computing an edit from `geom`
     there wrote the pre-adopt map back over every other band, locally and
     to Firestore. */
  function setRest(id, raw) {
    const next = RBTS_REPORTS.bandGeomRestEdit(getLocalBandGeom, id, raw)
    saveLocalBandGeom(next, uid)
    setGeom(next)
  }
  function setPoint(id, i, field, raw) {
    const next = RBTS_REPORTS.bandGeomPointEdit(getLocalBandGeom, id, i, field, raw)
    saveLocalBandGeom(next, uid)
    setGeom(next)
  }
  /* ...and re-read on sign-in/out so the panel SHOWS adopted calibration
     rather than the values it happened to mount with. The data itself is
     safe without this (the setters read fresh); this is so the numbers on
     screen are the numbers in storage. */
  // eslint-disable-next-line react-hooks/set-state-in-effect -- storage is the source; see above
  useEffect(() => { setGeom(getLocalBandGeom()) }, [uid])

  return (
    <div style={widget}>
      {/* Re-read on OPEN as well as on sign-in: the uid effect fires when the
          user object changes, which is before the async reconcile that may
          adopt remote calibration has finished. Opening the panel is the
          deliberate action that follows, so it is the reliable moment to
          show what is actually in storage. */}
      <div onClick={() => { if (!open) setGeom(getLocalBandGeom()); setOpen(!open) }}
        style={{cursor:'pointer',display:'flex',alignItems:'center',gap:8}}>
        <span style={lbl}>BAND CALIBRATION</span>
        <span style={{fontFamily:'monospace',fontSize:10,color:C.dimGray}}>
          {open ? '▾' : '▸'} {pool.length ? `${pool.length} bands in MY BANDS` : 'set MY BANDS first'}
        </span>
      </div>
      {open && (
        <div style={{marginTop:10}}>
          <div style={{fontFamily:'monospace',fontSize:10,color:C.textSec,lineHeight:1.6,marginBottom:10}}>
            Rest length is the loop laid flat with the slack just taken out, inside tip to
            tip — a "41 inch" band often is not 41 inches, and every stretch figure
            depends on it. The three readings need a HANGING FORCE SCALE — a fishing,
            luggage or crane scale with a hook at each end, rated well above the band.
            Anchor one end of the loop, hook the scale to the other, pull until the gap
            between the bearing points reaches a distance you marked out beforehand, and
            record the force. STRETCH is how far BEYOND the rest length you pulled, not
            the total gap: pull a 41in band to a 66in gap and type 25. Two readings are
            enough to replace the assumed curve with a real one; three is better, and
            spread them wide — between your readings the figure is MEASURED;
            outside them it is modeled from the nearest one (above the top
            reading it climbs at the vendor's rated rate from your reading;
            below the lowest it runs a straight line down to zero force at
            zero stretch) and is reported as MODELED, not MEASURED.
            The three TARGET STRETCH figures beside each band are the points
            the app's own curve is anchored on — the vendor's minimum, a
            normal working lift, and the vendor's maximum. Readings taken
            anywhere else still count; readings that bracket all three make
            the curve exact where the app actually evaluates it. If a band is
            too strong to reach the third figure, take the two you can and
            make sure they straddle the middle one.
            Leave it all blank and the app keeps using the
            vendor's rated range, reported as MODELED rather than MEASURED.
          </div>
          {!pool.length && (
            <div style={{fontFamily:'monospace',fontSize:11,color:C.amber}}>
              Nothing to calibrate yet — pick the bands you own in MY BANDS.
            </div>
          )}
          {pool.map(b => {
            const g = geom[b.id] || {}
            const pts = g.measured || []
            /* A LOGGED LIFT SITS BELOW THIS BAND'S READINGS (Greg's call,
               SPEC_low_side_force.md 2026-11-10). Below the lowest reading
               the figure is a modeled line to zero -- it shrinks the old
               overstatement, but only a reading taken where the lift
               operates removes it, and only the lifter can take one. So the
               panel names the exact stretch. Reads rbts_log from storage the
               way the merge path does; the panel is collapsed by default,
               so the scan runs only while it is open. */
            const lowGap = RBTS_REPORTS.bandLowSideGap(
              JSON.parse(localStorage.getItem('rbts_log') || 'null') || [], b.id, g)
            const status = RBTS_REPORTS.bandCalibrationLabel(pts)
            /* bandTargetStretches treats an empty object exactly as it treats
               null, so `g` needs no extra guard here. */
            const tgt = RBTS_REPORTS.bandTargetStretches(b, g)
            return (
              <div key={b.id} style={{padding:'8px 0',borderTop:`1px solid ${C.accentDim}`}}>
                <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:6}}>
                  <span style={{fontFamily:'monospace',fontSize:11,color:C.text,minWidth:170}}>
                    {bandLabel(b)} <span style={{color:C.dimGray}}>{b.lengthIn}" · {b.res}</span>
                  </span>
                  <span style={{...pill(status === 'MEASURED' ? C.green : C.dimGray),fontSize:9}}>
                    {status}
                  </span>
                </div>
                {tgt && (
                  <div style={{fontFamily:'monospace',fontSize:9,color:C.dimGray,
                    marginBottom:6,letterSpacing:'0.04em'}}>
                    TARGET STRETCH&nbsp;&nbsp;
                    <span style={{color:C.textSec}}>
                      {tgt.lo} / {tgt.ref} / {tgt.hi} in
                    </span>
                    {tgt.fromRest
                      ? '  — from your taped rest length of ' + tgt.rest + ' in'
                      : "  — from the band's nominal " + tgt.rest +
                        ' in; tape the rest length to make these exact'}
                  </div>
                )}
                {lowGap && (
                  <div style={{fontFamily:'monospace',fontSize:9,color:C.amber,
                    marginBottom:6,maxWidth:420,lineHeight:1.6}}>
                    A LOGGED LIFT SITS BELOW YOUR READINGS — you have used this
                    band at {lowGap.minEffIn}in of stretch and your lowest reading
                    is at {lowGap.lowestReadingIn}in. Below a reading the figure is
                    modeled, not measured. Take a reading near {lowGap.suggestIn}in
                    to replace the model where this lift actually operates.
                  </div>
                )}
                <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'flex-end'}}>
                  <div style={{display:'flex',flexDirection:'column',gap:2}}>
                    <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>REST LENGTH</span>
                    <input type="number" step="0.125" min="0"
                      value={g.restLengthIn == null ? '' : g.restLengthIn}
                      placeholder={String(b.lengthIn)}
                      onChange={e => setRest(b.id, e.target.value)}
                      style={{...inputStyle, width:66, fontSize:12, padding:'4px 6px'}}/>
                  </div>
                  {[0,1,2].map(i => {
                    const p = pts[i] || {}
                    return (
                      <div key={i} style={{display:'flex',flexDirection:'column',gap:2}}>
                        <span style={{fontFamily:'monospace',fontSize:9,color:C.dimGray}}>
                          READING {i+1} — STRETCH PAST REST / LB
                        </span>
                        <div style={{display:'flex',gap:3,alignItems:'center'}}>
                          <input type="number" step="0.25" min="0"
                            placeholder={tgt ? String([tgt.lo, tgt.ref, tgt.hi][i]) : ''}
                            value={p.stretchIn == null ? '' : p.stretchIn}
                            onChange={e => setPoint(b.id, i, 'stretchIn', e.target.value)}
                            style={{...inputStyle, width:56, fontSize:12, padding:'4px 6px'}}/>
                          <span style={{color:C.dimGray,fontSize:10}}>/</span>
                          <input type="number" step="0.5" min="0"
                            value={p.lb == null ? '' : p.lb}
                            onChange={e => setPoint(b.id, i, 'lb', e.target.value)}
                            style={{...inputStyle, width:56, fontSize:12, padding:'4px 6px'}}/>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// GEAR TAB
// ─────────────────────────────────────────────────────────────────────────────
// Editable equipment inventory + MY BANDS. Controlled by App (Firestore-synced
// when signed in, localStorage when signed out) via props.
function GearTab({ gear, myBands, onSaveGear, onRemoveGear, onSetMyBands, onRestoreGear, user }) {
  const [open, setOpen]   = useState({})
  const isOpen   = k => !!open[k]
  const toggle   = k => setOpen(o => ({ ...o, [k]: !o[k] }))
  const openBrand = k => setOpen(o => ({ ...o, [k]: true }))

  // group equipment by brand. An item whose brand is a placeholder ("Unknown
  // Brand") gets no brand group: it is listed by its own name, sorted in
  // among the brand groups alphabetically (2026-12-15).
  const gByBrand = {}, gLoose = []
  gear.forEach(it => {
    if (RBTS_REPORTS.gearBrandShown(it.brand)) (gByBrand[it.brand] = gByBrand[it.brand] || []).push(it)
    else gLoose.push(it)
  })
  const gBrands = Object.keys(gByBrand).sort()
  /* One equipment row: inside a brand group, or on its own for an item with
     a placeholder brand. */
  const gearRow = it => (
                        <div key={it.id} style={{display:'flex',flexDirection:'column',gap:4}}>
                          <div style={{display:'flex',alignItems:'center',gap:8,
                            padding:'6px 8px',background:C.bgWidget,borderRadius:4}}>
                            <span title="Toggle owned / inbound"
                              onClick={() => onSaveGear({...it, status: it.status==='owned'?'inbound':'owned'})}
                              style={{width:10,height:10,borderRadius:'50%',background:SC[it.status]||C.dimGray,
                                flexShrink:0,cursor:'pointer',border:'1px solid rgba(255,255,255,0.25)'}}/>
                            <span style={{fontFamily:'monospace',fontSize:12,color:C.text,flex:1}}>
                              {it.qty>1?it.qty+'× ':''}{it.name}
                              {it.note?<span style={{color:C.dimGray,fontSize:10}}> ({it.note})</span>:null}
                            </span>
                            <span title="Equipment type — drives the in-workout GEAR picker's selection caps. Tap to change if the guess is wrong."
                              onClick={() => {
                                const i = GEAR_TYPES.indexOf(it.type||'other')
                                onSaveGear({...it, type: GEAR_TYPES[(i+1)%GEAR_TYPES.length]})
                              }}
                              style={{...pill(C.dimGray),cursor:'pointer',userSelect:'none'}}>
                              {GEAR_TYPE_LABELS[it.type||'other']}
                            </span>
                            {it.status==='inbound' && <span style={pill(C.amber)}>inbound</span>}
                            <span onClick={() => onRemoveGear(it.id)}
                              title="Remove item"
                              style={{cursor:'pointer',color:C.red,fontWeight:700}}>✕</span>
                          </div>
                          <GearDims it={it} onChange={onSaveGear}/>
                        </div>
  )
  const gEntries = gBrands.map(br => ({ br, k: br.toLowerCase() }))
    .concat(gLoose.map(it => ({ it, k: RBTS_REPORTS.gearSortKey(it)[0] })))
    .sort((a, b) => a.k < b.k ? -1 : a.k > b.k ? 1 : 0)

  // group owned bands by brand
  const owned = BANDS.filter(b => myBands.indexOf(b.id) >= 0)
  const bByBrand = {}
  owned.forEach(b => { (bByBrand[b.brand] = bByBrand[b.brand] || []).push(b) })
  const bBrands = Object.keys(bByBrand).sort()

  // Per-band count = duplicate ids in MY BANDS. Some exercises (wide anchored
  // chest flies, X squats, …) need two IDENTICAL bands or the load is unbalanced,
  // so the same id may appear up to BAND_QTY_MAX times. Default 1.
  const BAND_QTY_MAX = 5
  const bandCnt = {}
  myBands.forEach(id => { bandCnt[id] = (bandCnt[id]||0)+1 })
  let totalUnits = 0
  owned.forEach(b => { totalUnits += bandCnt[b.id]||1 })
  function bumpBand(id, d) {
    const cnt = bandCnt[id]||0
    if (d > 0) { if (cnt >= BAND_QTY_MAX) return; onSetMyBands([...myBands, id]) }
    else if (cnt > 1) {
      const idx = myBands.indexOf(id); if (idx < 0) return
      const next = myBands.slice(); next.splice(idx, 1); onSetMyBands(next)
    }
  }

  // add-gear form
  const [addingGear, setAddingGear] = useState(false)
  const [gf, setGf] = useState({ brand:'', newBrand:'', name:'', qty:1, status:'owned', type:'other' })
  const gfSet = (k, v) => setGf(p => ({ ...p, [k]: v }))
  /* Picking a catalog NAME also sets the TYPE, because the type is not a
     cosmetic tag: it caps how many of that kind the workout GEAR picker
     accepts (1 bar, 1 footplate, 2 handles) and decides which branch of
     gearPathDelta prices the item. A footplate left on the default "other"
     falls through to the catch-all branch, which reads a thickness as an
     elevation and doubles it -- the Foam Block defect, through the door of a
     dropdown nobody changed. Typing a name the catalog does not know leaves
     whatever type is already selected. */
  function gfSetName(v) {
    setGf(p => {
      const n = { ...p, name: v }
      const brand = (p.brand === '__new__' ? p.newBrand : p.brand).trim()
      const hit = RBTS_REPORTS.gearCatalogItem(brand, v.trim())
      if (hit) n.type = hit.type
      return n
    })
  }
  const gCatalog = RBTS_REPORTS.gearCatalog()
  /* Catalog brands UNION the brands already in the inventory, so the dropdown
     keeps offering a brand the user typed themselves. Before 2026-08-24 this
     list was the inventory brands ALONE -- empty on a fresh install, which is
     every install since the seed was emptied on 2026-08-21. */
  const gFormBrands = (() => {
    const out = gCatalog.map(g => g.brand)
    gear.forEach(it => { if (it.brand && out.indexOf(it.brand) < 0) out.push(it.brand) })
    return out.sort()
  })()
  const gCatalogNames = (() => {
    const brand = (gf.brand === '__new__' ? gf.newBrand : gf.brand).trim()
    const hit = gCatalog.find(g => g.brand === brand)
    return hit ? hit.items : []
  })()
  function addGearItem() {
    const brand = (gf.brand === '__new__' ? gf.newBrand : gf.brand).trim()
    const name  = gf.name.trim()
    if (!brand || !name) return
    onSaveGear({ id:`g${Date.now()}`, brand, name,
      qty:Math.max(1, parseInt(gf.qty,10)||1), status:gf.status, note:'',
      type:gf.type||inferGearType(name) })
    setGf({ brand:'', newBrand:'', name:'', qty:1, status:'owned', type:'other' })
    setAddingGear(false); openBrand('gear:'+brand)
  }

  // add-band form
  const [addingBand, setAddingBand] = useState(false)
  const allBandBrands = []
  BANDS.forEach(b => { if (allBandBrands.indexOf(b.brand) < 0) allBandBrands.push(b.brand) })
  allBandBrands.sort()
  const [bf, setBf] = useState({ brand: allBandBrands[0] || '', bandId:'' })
  const bfChoices = BANDS.filter(b => b.brand === bf.brand && (bandCnt[b.id]||0) < BAND_QTY_MAX)
    .sort((a,b) => a.lengthIn - b.lengthIn || RBTS_REPORTS.bandMid(a) - RBTS_REPORTS.bandMid(b))
  function addBandSel() {
    if (!bf.bandId) return
    const br = (BANDS.find(b => b.id === bf.bandId) || {}).brand
    if ((bandCnt[bf.bandId]||0) < BAND_QTY_MAX) onSetMyBands([...myBands, bf.bandId])
    setBf({ brand: bf.brand, bandId:'' }); setAddingBand(false)
    if (br) openBrand('band:'+br)
  }

  const SC = { owned:C.green, inbound:C.amber }
  const brandHeader = (key, name, right) => (
    <div onClick={() => toggle(key)}
      style={{display:'flex',alignItems:'center',gap:8,cursor:'pointer',
        padding:'8px 10px',background:C.bgInput,borderRadius:5}}>
      <span style={{color:C.accent,fontFamily:'monospace',fontSize:12,width:12}}>{isOpen(key)?'▾':'▸'}</span>
      <span style={{color:C.text,fontWeight:700,fontSize:12,letterSpacing:'0.06em',
        textTransform:'uppercase',flex:1}}>{name}</span>
      {right}
    </div>
  )

  return (
    <div style={{display:'flex',flexDirection:'column',gap:18}}>
      <div style={widget}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}>
          <span style={lbl}>MY BANDS{owned.length?' · '+owned.length:''}{totalUnits>owned.length?' ('+totalUnits+' PCS)':''}</span>
          <button style={{...btn(addingBand),fontSize:10,padding:'4px 10px'}}
            onClick={() => setAddingBand(!addingBand)}>{addingBand?'✕ CANCEL':'+ ADD BAND'}</button>
        </div>
        {addingBand && (
          <div style={{display:'flex',flexWrap:'wrap',gap:6,alignItems:'center',
            marginBottom:12,padding:10,background:C.bgInput,borderRadius:5}}>
            <select value={bf.brand} onChange={e => setBf({brand:e.target.value,bandId:''})}
              style={{...inputStyle,minWidth:130}}>
              {allBandBrands.map(br => <option key={br} value={br}>{br}</option>)}
            </select>
            <select value={bf.bandId} onChange={e => setBf({...bf,bandId:e.target.value})}
              style={{...inputStyle,minWidth:210}}>
              <option value="">— select band —</option>
              {bfChoices.map(b => (
                <option key={b.id} value={b.id}>{b.color+' '+b.model+' · '+b.lengthIn+'" · '+b.res+(b.resKg?' lb / '+b.resKg+' kg':'')+((bandCnt[b.id]||0)>0?' · owned ×'+bandCnt[b.id]:'')}</option>
              ))}
            </select>
            <button style={{...btn(true,C.green),fontSize:11}} onClick={addBandSel}>ADD</button>
            {bfChoices.length===0 && <span style={{fontSize:10,color:C.dimGray}}>all {bf.brand} bands owned at max ×{BAND_QTY_MAX}</span>}
          </div>
        )}
        {bBrands.length===0 ? (
          <span style={{fontFamily:'monospace',fontSize:12,color:C.dimGray}}>
            No bands marked yet. Use + ADD BAND to start your list.
          </span>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {bBrands.map(br => {
              const key = 'band:'+br; const list = bByBrand[br]
              return (
                <div key={key}>
                  {brandHeader(key, br, (() => { let u = 0; list.forEach(b => { u += bandCnt[b.id]||1 })
                    return <span style={pill(C.amber)}>{u>list.length ? list.length+' ('+u+')' : list.length}</span> })())}
                  {isOpen(key) && (
                    <div style={{display:'flex',flexWrap:'wrap',gap:6,padding:'8px 6px 2px 24px'}}>
                      {list.slice().sort((a,b) => a.lengthIn-b.lengthIn || RBTS_REPORTS.bandMid(a)-RBTS_REPORTS.bandMid(b)).map(b => {
                        const hex = COLOR_HEX[b.color] || '#888'
                        return (
                          <span key={b.id} style={{display:'inline-flex',alignItems:'center',gap:6,
                            background:C.bgWidget,border:'1px solid '+C.dimGray,borderRadius:4,
                            padding:'4px 8px',fontFamily:'monospace',fontSize:11,color:C.text}}>
                            <span style={{width:9,height:9,borderRadius:'50%',background:hex,
                              border:'1px solid rgba(255,255,255,0.3)',flexShrink:0}}/>
                            {b.color} {b.model}
                            <span style={{color:C.dimGray}}>{b.lengthIn}"</span>
                            <span style={{color:C.readout+'cc'}}>{b.res}{b.resKg ? ' / '+b.resKg+'kg' : ''}</span>
                            <span style={{display:'inline-flex',alignItems:'center',gap:2,marginLeft:2}}>
                              <span onClick={() => bumpBand(b.id,-1)}
                                title="One fewer of this band"
                                style={{cursor:(bandCnt[b.id]||1)>1?'pointer':'default',fontWeight:700,padding:'0 3px',
                                  color:(bandCnt[b.id]||1)>1?C.accent:C.dimGray+'66'}}>−</span>
                              <span title="How many of this exact band you own"
                                style={{fontSize:10,color:(bandCnt[b.id]||1)>1?C.amber:C.dimGray}}>×{bandCnt[b.id]||1}</span>
                              <span onClick={() => bumpBand(b.id,1)}
                                title={'One more of this band (max '+BAND_QTY_MAX+')'}
                                style={{cursor:(bandCnt[b.id]||1)<BAND_QTY_MAX?'pointer':'default',fontWeight:700,padding:'0 3px',
                                  color:(bandCnt[b.id]||1)<BAND_QTY_MAX?C.accent:C.dimGray+'66'}}>+</span>
                            </span>
                            <span onClick={() => onSetMyBands(myBands.filter(x => x !== b.id))}
                              title="Remove from My Bands (all copies)"
                              style={{cursor:'pointer',color:C.red,fontWeight:700,marginLeft:2}}>✕</span>
                          </span>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      <MyDumbbells/>
      <BandCalibration myBands={myBands} user={user}/>
      <div style={widget}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:10}}>
          <span style={lbl}>EQUIPMENT{gear.length?' · '+gear.length:''}</span>
          <button style={{...btn(addingGear),fontSize:10,padding:'4px 10px'}}
            onClick={() => setAddingGear(!addingGear)}>{addingGear?'✕ CANCEL':'+ ADD GEAR'}</button>
        </div>
        {addingGear && (
          <div style={{display:'flex',flexWrap:'wrap',gap:6,alignItems:'center',
            marginBottom:12,padding:10,background:C.bgInput,borderRadius:5}}>
            <select value={gf.brand} onChange={e => gfSet('brand',e.target.value)}
              title="The catalog brands carry measured dimensions. Pick one if your item is on it — the spelling has to match exactly for the app to find the measurements."
              style={{...inputStyle,minWidth:130}}>
              <option value="">— brand —</option>
              {gFormBrands.map(br => <option key={br} value={br}>{br}</option>)}
              <option value="__new__">+ New brand…</option>
            </select>
            {gf.brand==='__new__' && (
              <input value={gf.newBrand} placeholder="new brand"
                onChange={e => gfSet('newBrand',e.target.value)}
                style={{...inputStyle,minWidth:120}}/>
            )}
            {/* A datalist, not a select: the catalog is a strong SUGGESTION,
                never a restriction. Picking an entry spells brand|name exactly
                as GEAR_DIMS is keyed and brings its measurements with it;
                anything else can still be typed straight in. */}
            <input value={gf.name} placeholder="item name" list="gear-catalog-names"
              title={gCatalogNames.length
                ? 'Pick from the list to get this item’s measured dimensions, or type your own.'
                : 'Type the item name.'}
              onChange={e => gfSetName(e.target.value)}
              style={{...inputStyle,minWidth:150}}/>
            <datalist id="gear-catalog-names">
              {gCatalogNames.map(it => <option key={it.name} value={it.name}/>)}
            </datalist>
            <input type="number" min="1" value={gf.qty}
              onChange={e => gfSet('qty',e.target.value)}
              style={{...inputStyle,width:60}}/>
            <select value={gf.status} onChange={e => gfSet('status',e.target.value)}
              style={{...inputStyle,minWidth:100}}>
              <option value="owned">Owned</option>
              <option value="inbound">Inbound</option>
            </select>
            <select value={gf.type} title="Used to cap selections in the workout GEAR picker (1 bar, 1 footplate, up to 2 handles/anchors)"
              onChange={e => gfSet('type',e.target.value)}
              style={{...inputStyle,minWidth:110}}>
              {GEAR_TYPES.map(t => <option key={t} value={t}>{GEAR_TYPE_LABELS[t]}</option>)}
            </select>
            <button style={{...btn(true,C.green),fontSize:11}} onClick={addGearItem}>ADD</button>
          </div>
        )}
        {gEntries.length===0 ? (
          <div style={{display:'flex',flexDirection:'column',gap:10}}>
            <span style={{fontFamily:'monospace',fontSize:12,color:C.dimGray}}>
              No equipment yet. Use + ADD GEAR to start your inventory{onRestoreGear?', or load the full starter set below.':'.'}
            </span>
            {onRestoreGear && (
              <button style={{...btn(false,C.green),fontSize:11,padding:'7px 14px',alignSelf:'flex-start'}}
                onClick={onRestoreGear}>⤓ LOAD STARTER EQUIPMENT</button>
            )}
          </div>
        ) : (
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {gEntries.map(en => {
              if (en.it) return gearRow(en.it)
              const br = en.br; const key = 'gear:'+br; const list = gByBrand[br]
              const ownedN   = list.filter(i => i.status==='owned').length
              const inboundN = list.filter(i => i.status==='inbound').length
              return (
                <div key={key}>
                  {brandHeader(key, br,
                    <span style={{display:'flex',gap:6,alignItems:'center'}}>
                      <span style={pill(C.green)}>{ownedN}</span>
                      {inboundN>0 && <span style={pill(C.amber)}>{inboundN} in</span>}
                    </span>)}
                  {isOpen(key) && (
                    <div style={{display:'flex',flexDirection:'column',gap:4,padding:'8px 6px 2px 24px'}}>
                      {list.map(it => gearRow(it))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [tab, setTab]                 = useState('today')
  const [user, setUser]               = useState(null)
  const [log, setLog]                 = useState([])
  /* THE LOG'S BASE COPY, for callbacks that must not re-identify on every
     log change. `rbts_log` being ABSENT while `log` holds the full history is
     a NORMAL state on a signed-in device, not a corrupt one: the sign-in path
     calls setLog(mig.entries) unconditionally but only calls writeLogVerified
     when the fold migration TOUCHED something, which it does not once the
     cloud entries are already migrated -- i.e. on every device now. (Do not
     name that condition in prose here: a parity assertion counts its
     occurrences in this file.) Only handleSaveEntry
     maintains the key, incrementally, when a workout is logged HERE. So a
     fresh install that signs in and merges a file has React state full and
     localStorage empty, and anything that treats the missing key as "no
     sessions" is reasoning from a blank slate that is not blank. */
  const logRef = useRef([])
  useEffect(() => { logRef.current = log }, [log])
  const [gear, setGear]               = useState([])
  const [myBands, setMyBands]         = useState([])
  // eslint-disable-next-line react-hooks/globals -- children read it through rackOpts in this same render
  _ownedBands = myBands
  const [settings, setSettings]       = useState(() => getLocalSettings())
  const [customEx, setCustomEx]       = useState(() => getLocalCustomEx())
  /* Set when a cloud adopt found the SELECTED program gone -- deleted on
     another device. The index falls back to 0, and this is what stops that
     being silent: a workout quietly derived from a different program is the
     class of wrong answer this project keeps rooting out. */
  const [programLostNotice, setProgramLostNotice] = useState(false)
  const [authLoading, setAuthLoading] = useState(true)
  const [logLoading, setLogLoading]   = useState(false)
  const [invLoaded, setInvLoaded]     = useState(false)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setInvLoaded(false)   // re-gate export until this session's inventory loads
      setUser(u)
      /* WHO THIS LOG BELONGS TO, free from the account -- no typing, and the
         same value on every device this person signs in on. displayName is
         already used for the header chip; the email local part is a fallback
         for an account that has none.

         DELIBERATELY NOT CLEARED ON SIGN-OUT. The write is guarded (`if (who)`),
         so signing out leaves the last known owner in place rather than blanking
         it. That is the safer of the two: an owner-less device resolves
         `unknown-mine`, which REFUSES any file that names an owner -- so
         clearing would mean signing out on your phone and no longer being able
         to merge your own desktop export. A remembered name can only ever make
         the gate stricter, never looser: it cannot turn a mismatch into a match.
         (An earlier version of this comment claimed it WAS cleared. It never
         was; the comment was wrong, not the code.) */
      try {
        const who = u ? ((u.displayName || '').trim()
                         || (u.email || '').split('@')[0] || '') : ''
        if (who) localStorage.setItem('rbts_owner', who)
      } catch { /* storage full or blocked: the merge simply cannot owner-check */ }
      setAuthLoading(false)
      if (u) {
        setLogLoading(true)
        try {
          // Reconcile localStorage ↔ Firestore by last-write-wins (entryTs):
          // push any local entry that is NEW or NEWER than its Firestore copy.
          // This lets a merge-imported / edited correction (freshly stamped
          // updatedAt) overwrite a stale cloud copy of the same date, instead of
          // being silently skipped just because the date already existed.
          const local = JSON.parse(localStorage.getItem('rbts_log') || '[]')
          if (local.length > 0) {
            const existing = await loadLogFromFirestore(u.uid)
            const fsByKey = new Map(existing.map(e => [`${e.date}_${e.session}`, e]))
            const toSync = local.filter(e => {
              const fs = fsByKey.get(`${e.date}_${e.session}`)
              return !fs || entryTs(e) > entryTs(fs)
            })
            try {
              await Promise.all(toSync.map(e => saveEntryToFirestore(u.uid, e)))
            } catch (e) {
              logCloudWriteFailure('sign-in push', toSync.map(x => x.date), e)
              /* Rethrow so control flow is UNCHANGED: the outer catch still
                 skips the cloud load below, and a local entry that failed to
                 push is not displaced by an older cloud copy. */
              throw e
            }
          }
          const entries = await loadLogFromFirestore(u.uid)
          const cloudFoldFlag = `rbts_foldMigration_cloud_${u.uid}`
          const mig = migrateFoldOnce(entries, cloudFoldFlag)
          if (mig.touchedDates.length) {
            // touchedDates, not changedDates: an entry that gained only the
            // foldMigrated marker must reach Firestore too, or the next
            // device to sign in re-migrates it.
            const touched = mig.entries.filter(e => mig.touchedDates.includes(e.date))
            try {
              await Promise.all(touched.map(e => saveEntryToFirestore(u.uid, e)))
              // Verified write. Throwing here lands in the catch below, which
              // sets NEITHER flag -- the same discipline as a partial cloud write.
              if (!writeLogVerified(mig.entries)) throw new Error('rbts_log write did not verify')
              localStorage.setItem(cloudFoldFlag, FOLD_CUTOFF)
              /* Mark the LOCAL flag too, not just cloud. This is safe (not just
                 convenient): 'rbts_log' was just overwritten, above, with
                 mig.entries, which has passed through migrateFoldOnce by
                 construction. The sign-in push a few lines up either succeeds
                 or throws and aborts this whole try before reaching here, so
                 there is no path where 'rbts_log' ends up holding anything
                 else. Setting the local flag here just skips a redundant,
                 no-op re-scan on the next sign-out instead of leaving it to
                 happen once more. */
              localStorage.setItem('rbts_foldMigration', FOLD_CUTOFF)
            } catch (err) {
              /* Do NOT set either flag. A partial cloud write, or a local
                 write that did not verify, must be retried on the next
                 sign-in, not recorded as done. */
              logCloudWriteFailure('fold migration', mig.touchedDates, err)
            }
          }
          setLog(mig.entries)
        } catch (e) { console.error('Error loading log:', e) }
        // Gear: backfill local → Firestore when empty, then load
        try {
          let fsGear = await loadGearFromFirestore(u.uid)
          if (fsGear.length === 0) {
            const localGear = getLocalGear()   // seeds defaults if nothing stored
            await Promise.all(localGear.map(g => saveGearItemToFirestore(u.uid, g)))
            fsGear = localGear
          }
          setGear(withGearTypes(fsGear))
        } catch (e) { console.error('Error loading gear:', e); setGear(withGearTypes(getLocalGear())) }
        // My bands: backfill local → Firestore when absent, then load
        try {
          let fsBands = await loadMyBandsFromFirestore(u.uid)
          if (fsBands === null) {
            const localBands = getLocalMyBands()
            await saveMyBandsToFirestore(u.uid, localBands)
            fsBands = localBands
          }
          setMyBands(fsBands)
        } catch (e) { console.error('Error loading my bands:', e); setMyBands(getLocalMyBands()) }
        setInvLoaded(true)
        /* Custom programs — union by id with tombstones (metaReconcile.js).
           DELIBERATELY BEFORE the settings reconcile below: rbts_progIdx is a
           bare array INDEX into PROGRAMS and custom programs sit at that
           array's tail, so a progIdx arriving from the cloud must land against
           a PROGRAMS that already reflects the cloud's program list. Running
           settings first points the index at this device's old tail. */
        try {
          const remote = unwrapCustomPrograms(await loadCustomProgramsFromFirestore(u.uid))
          const local  = { data: { list: getCustomPrograms(),
                                   tombstones: getCustomProgramTombstones() },
                           updatedAt: localCustomProgramsUpdatedAt() }
          const decision = reconcileCustomPrograms(local, remote)
          if (decision.action !== 'noop') {
            /* Capture the ACTIVE program's identity before the rebuild, and
               restore it after. Without this an adopt reorders the tail and
               today's workout silently comes from a different program. */
            const before = PROGRAMS.slice()
            const beforeIdx = Number(getLocalSettings().progIdx) || 0
            if (decision.action !== 'push-local') {
              setCustomPrograms(decision.data.list)
              setCustomProgramTombstones(decision.data.tombstones)
            }
            stampCustomPrograms(decision.updatedAt)
            /* 'merged' means the result matches NEITHER side, so it has to be
               written locally AND pushed -- adopting without pushing would
               leave the other device permanently missing a program. */
            if (decision.action === 'push-local' || decision.action === 'merged') {
              await saveCustomProgramsToFirestore(u.uid,
                { data: decision.data, updatedAt: decision.updatedAt })
            }
            const r = resolveProgIdx(before, PROGRAMS, beforeIdx)
            if (r.lost && beforeIdx !== 0) setProgramLostNotice(true)
            if (r.idx !== beforeIdx) persistSettings({ ...getLocalSettings(), progIdx: r.idx }, null)
          }
        } catch (e) { console.error('Custom program sync failed:', e) }
        // Settings (start date / schedule / program): last-write-wins vs cloud.
        try {
          const localS = getLocalSettings()
          const fsS    = await loadSettingsFromFirestore(u.uid)
          if (!fsS) {
            // First sign-in for this account → seed cloud from local settings.
            const seed = { ...localS, updatedAt: localS.updatedAt || Date.now() }
            await saveSettingsToFirestore(u.uid, seed)
            persistSettings(seed, null); setSettings(seed)
          } else if ((localS.updatedAt || 0) > (fsS.updatedAt || 0)) {
            // Local edited more recently → push to cloud.
            await saveSettingsToFirestore(u.uid, localS); setSettings(localS)
          } else {
            // Cloud is newer (or same) → adopt it locally.
            persistSettings(fsS, null); setSettings(fsS)
          }
        } catch (e) { console.error('Error loading settings:', e) }
        // Custom exercises: last-write-wins vs cloud (same pattern as settings).
        try {
          const localList = getLocalCustomEx()
          const localTs   = getLocalCustomExTs()
          const fsDoc     = await loadCustomExFromFirestore(u.uid)
          if (!fsDoc) {
            // First sign-in for this account → seed cloud from local.
            const ts = localTs || Date.now()
            await saveCustomExToFirestore(u.uid, { list: localList, updatedAt: ts })
            saveLocalCustomExTs(ts)
            setCustomEx(localList)
          } else if (localTs > (fsDoc.updatedAt || 0)) {
            await saveCustomExToFirestore(u.uid, { list: localList, updatedAt: localTs })
            setCustomEx(localList)
          } else {
            const cloudList = fsDoc.list || []
            applyCustomExList(localList, cloudList)
            saveLocalCustomEx(cloudList); saveLocalCustomExTs(fsDoc.updatedAt || 0)
            setCustomEx(cloudList)
          }
        } catch (e) { console.error('Error loading custom exercises:', e) }
        // Band calibration: whole-document last-write-wins via reconcileMeta
        // (metaReconcile.js). unwrapMeta reads a legacy (unwrapped) document
        // as updatedAt 0, so it can never look newer than this device's real
        // measurements and discard them on first sync — see that module's
        // header comment for the full reasoning and its test file for the
        // behavioural proof.
        /* Collected across both meta documents and reported ONCE, after both
           have settled. Sign-in is not a moment to interrupt twice, and the
           data is already recoverable by the time this is read. Declared here,
           BEFORE either block that pushes to it -- it is a const in this scope,
           so a reference above the declaration is a temporal-dead-zone error,
           not a hoist. */
        const adoptMsgs = []
        try {
          const remote = unwrapMeta(await loadBandGeomFromFirestore(u.uid))
          const local  = { data: getLocalBandGeom(), updatedAt: localBandGeomUpdatedAt(),
                           uid: localBandGeomUid() }
          const decision = reconcileBandGeom(local, remote, Date.now, u.uid)
          /* Back the losing copy up BEFORE acting, on every branch that loses
             one. Both findings land here: a newer remote replacing real work
             (6), and a copy belonging to somebody else (11). */
          if (decision.discarded) {
            keepPrev(BAND_GEOM_PREV_KEY, decision.discarded)
            adoptMsgs.push('Band calibration on this device was replaced. A copy was kept.')
          }
          if (decision.action === 'adopt-remote') {
            localStorage.setItem(BAND_GEOM_KEY, JSON.stringify(decision.data))
            localStorage.setItem(BAND_GEOM_TS_KEY, String(decision.updatedAt))
            try { localStorage.setItem(BAND_GEOM_UID_KEY, u.uid) } catch { /* storage is best effort */ }
          } else if (decision.action === 'push-local') {
            localStorage.setItem(BAND_GEOM_TS_KEY, String(decision.updatedAt))
            try { localStorage.setItem(BAND_GEOM_UID_KEY, u.uid) } catch { /* storage is best effort */ }
            await saveBandGeomToFirestore(u.uid, { data: decision.data, updatedAt: decision.updatedAt })
          } else if (decision.action === 'clear-local') {
            /* Someone else's calibration, and no cloud copy to replace it with.
               Remove all three keys together -- a stranded timestamp or uid
               would make the next sign-in reason about a map that is gone. */
            try {
              localStorage.removeItem(BAND_GEOM_KEY)
              localStorage.removeItem(BAND_GEOM_TS_KEY)
              localStorage.removeItem(BAND_GEOM_UID_KEY)
            } catch { /* storage is best effort */ }
          }
        } catch (e) { console.error('Band calibration sync failed:', e) }
        /* Profile (RIR target, set seeding, volume model): the same
           whole-document rule as band calibration.

           THE SPLIT WAS IN THAT LIST UNTIL 2026-10-21 and was never carried by
           this document. The profile had a splitId field that nothing read;
           the active split is settings.splitId, which reaches
           users/{uid}/meta/settings by its own path. This was the FIFTH place
           to repeat the claim -- found by the parity assertion written for the
           other four, which is the argument for absence tests over source. */
        // The one difference from band calibration, which
        // whole-document rule as band calibration with ONE difference, which
        // reconcileProfiles owns and documents — an unstamped local profile
        // is treated as empty, because phase1.migrateToProfiles manufactures
        // one at module load on any device that has none. Without that, a
        // fresh install pushed a machine-generated default over every other
        // device's real profile.
        try {
          const remote = unwrapMeta(await loadProfileFromFirestore(u.uid))
          const local  = { data: getLocalProfiles(), updatedAt: localProfilesUpdatedAt(),
                           uid: localProfilesUid() }
          const decision = reconcileProfiles(local, remote, Date.now, u.uid)
          if (decision.discarded) {
            keepPrev(PROFILES_PREV_KEY, decision.discarded)
            adoptMsgs.push('Your training profile was replaced by another device. A copy was kept.')
          }
          if (decision.action === 'adopt-remote') {
            localStorage.setItem('rbts_profiles', JSON.stringify(decision.data))
            localStorage.setItem(PROFILES_TS_KEY, String(decision.updatedAt))
            try { localStorage.setItem(PROFILES_UID_KEY, u.uid) } catch { /* storage is best effort */ }
            /* Finding 10: the holders are read once at module load, so without
               this the session keeps the OLD rirTarget, defaultSets and volume
               model -- for the workout about to be logged, and rirTarget feeds
               progressionState's READY / STALLED. */
            refreshProfileHolders()
          } else if (decision.action === 'push-local') {
            localStorage.setItem(PROFILES_TS_KEY, String(decision.updatedAt))
            try { localStorage.setItem(PROFILES_UID_KEY, u.uid) } catch { /* storage is best effort */ }
            await saveProfileToFirestore(u.uid, { data: decision.data, updatedAt: decision.updatedAt })
          } else if (decision.action === 'clear-local') {
            try {
              localStorage.removeItem('rbts_profiles')
              localStorage.removeItem(PROFILES_TS_KEY)
              localStorage.removeItem(PROFILES_UID_KEY)
            } catch { /* storage is best effort */ }
            refreshProfileHolders()
          }
        } catch (e) { console.error('Profile sync failed:', e) }
        if (adoptMsgs.length) {
          alert(adoptMsgs.join('\n') +
                '\n\nThis happens when another of your devices synced more ' +
                'recently, or when a different account signed in here.')
        }
        setLogLoading(false)
      } else {
        try {
          const local = JSON.parse(localStorage.getItem('rbts_log') || '[]')
          const mig = migrateFoldOnce(local, 'rbts_foldMigration')
          if (mig.touchedDates.length) {
            // Write failed or did not verify (quota, private mode, a store
            // that truncates rather than throwing) -- do NOT set the flag: a
            // flag set over an unwritten log would strand the old encoding
            // forever with nothing reporting it.
            if (writeLogVerified(mig.entries)) {
              try { localStorage.setItem('rbts_foldMigration', FOLD_CUTOFF) } catch { /* retry next load */ }
            } else {
              console.error('[fold migration] localStorage write failed or did not verify, will retry next load')
            }
          }
          setLog(mig.entries)
        } catch { setLog([]) }
        setGear(withGearTypes(getLocalGear()))
        setMyBands(getLocalMyBands())
        setInvLoaded(true)
        setSettings(getLocalSettings())
        setCustomEx(getLocalCustomEx())
      }
    })
    return unsub
  }, [])

  async function handleSignIn() {
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (e) { console.error(e) }
  }

  async function handleSignOut() {
    await signOut(auth)
    setUser(null)
    try {
      const local = JSON.parse(localStorage.getItem('rbts_log')||'[]')
      const mig = migrateFoldOnce(local, 'rbts_foldMigration')
      if (mig.touchedDates.length) {
        if (writeLogVerified(mig.entries)) {
          try { localStorage.setItem('rbts_foldMigration', FOLD_CUTOFF) } catch { /* retry next load */ }
        } else {
          console.error('[fold migration] localStorage write failed or did not verify, will retry next load')
        }
      }
      setLog(mig.entries)
    } catch { setLog([]) }
    setGear(withGearTypes(getLocalGear()))
    setMyBands(getLocalMyBands())
    setSettings(getLocalSettings())
    setCustomEx(getLocalCustomEx())
  }

  const handleSaveEntry = useCallback(async (entry) => {
    // Stamp updatedAt so this write wins last-write-wins reconciliation later.
    entry = { ...entry, updatedAt: Date.now() }
    setLog(prev => {
      const idx = prev.findIndex(e => e.date===entry.date && e.session===entry.session)
      if (idx >= 0) { const next=[...prev]; next[idx]=entry; return next }
      return [...prev, entry]
    })
    // Keep localStorage in sync in BOTH cases so signed-out/signed-in reconcile
    // always sees the latest copy.
    try {
      const local = JSON.parse(localStorage.getItem('rbts_log')||'[]')
      const idx   = local.findIndex(e=>e.date===entry.date&&e.session===entry.session)
      if (idx>=0) local[idx]=entry; else local.push(entry)
      localStorage.setItem('rbts_log', JSON.stringify(local))
    } catch { /* storage is best effort */ }
    if (user) {
      try { await saveEntryToFirestore(user.uid, entry) }
      catch (e) { logCloudWriteFailure('save', entry.date, e) }
    }
  }, [user])

  const handleMergeImport = useCallback(async (incoming, policy) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return { added:0, replaced:0, kept:0, synced:false }
    // Stamp every imported entry with a fresh updatedAt so it authoritatively
    // overwrites any stale Firestore copy of the same date on the next sign-in
    // reconcile (this is what was previously dropping re-imported corrections).
    const now = Date.now()
    incoming = incoming.map(e => ({ ...e, updatedAt: now }))
    // A backup written before 2026-08-04 carries the duplicate-id fold
    // encoding. Run the migration UNCONDITIONALLY (flagKey null): a flag says
    // this device has migrated ITS log, which tells you nothing about a file
    // written weeks ago, and without this an import re-introduces the old
    // encoding permanently. Already-migrated entries carry foldMigrated and
    // are skipped.
    incoming = migrateFoldOnce(incoming, null).entries
    /* Keyed on date + session -- the entry's REAL identity, and the Firestore
       document id. The old rule dropped by DATE alone.
       THE deleteDoc LOOP IS GONE, not conditioned: a replacement is a setDoc
       over the same `${date}_${session}` document, which overwrites in place,
       so no path needs a delete. That loop hard-removed a signed-in user's
       sessions from the cloud, in the app with no undo of any kind. */
    let result = { added: 0, replaced: 0, kept: 0 }
    /* WHAT REACHES THE CLOUD IS DECIDED BEFORE THE LOCAL WRITE. Under policy
       "mine" only the FRESH entries were stored, and splitting against an
       ALREADY-MERGED log finds none of them -- every incoming key is present by
       then -- so this pushed NOTHING and still reported "Synced to the cloud".
       "mine" is not an edge case: it is the policy whenever there are zero
       clashes, i.e. the ordinary merge of a desktop export onto a phone. */
    /* NULL until decided, never a hopeful default. `let write = incoming`
       before a block that may throw means a storage failure silently pushes
       EVERY incoming entry -- overriding a KEEP MINE the user chose, in the
       one branch where localStorage was never written either, so the cloud and
       the device end up disagreeing outright. Undecided means DO NOT PUSH. */
    let write = null
    let stored = false
    /* `result` is assigned OUTSIDE the state updater. React may defer or
       double-invoke an updater, so a side effect inside one is not a place to
       compute a number the caller then reports to the user. */
    setLog(prev => RBTS_REPORTS.applyLogMerge(prev, incoming, policy).merged)
    try {
      /* The SAME base the clash dialog split against -- logBase, not an
         absent-key-means-empty read. See logBase. */
      const local = logBase(logRef.current)
      write = policy === 'file'
        ? incoming
        : RBTS_REPORTS.splitLogMerge(local, incoming).fresh
      const r = RBTS_REPORTS.applyLogMerge(local, incoming, policy)
      localStorage.setItem('rbts_log', JSON.stringify(r.merged))
      result = { added: r.added, replaced: r.replaced, kept: r.kept }
      stored = true
    } catch { /* storage is best effort */ }
    let synced = false
    if (user && write) {
      try {
        await Promise.all(write.map(e => saveEntryToFirestore(user.uid, e)))
        synced = true
      } catch (err) { logCloudWriteFailure('merge import', incoming.map(e => e.date), err) }
    }
    return { added: result.added, replaced: result.replaced, kept: result.kept,
             synced, stored }
  }, [user])

  const handleDeleteEntry = useCallback(async (entry) => {
    setLog(prev => prev.filter(e => !(e.date===entry.date && e.session===entry.session)))
    if (user) {
      try { await deleteDoc(doc(db,'users',user.uid,'workouts',`${entry.date}_${entry.session}`)) }
      catch (e) { console.error('Delete failed:', e) }
    } else {
      try {
        const local = JSON.parse(localStorage.getItem('rbts_log')||'[]')
        localStorage.setItem('rbts_log', JSON.stringify(
          local.filter(e => !(e.date===entry.date && e.session===entry.session))))
      } catch { /* storage is best effort */ }
    }
  }, [user])

  // Gear: add or update one item (status toggle reuses this with a new status)
  const handleSaveGear = useCallback(async (item) => {
    const idx  = gear.findIndex(g => g.id === item.id)
    const next = idx >= 0 ? gear.map(g => g.id === item.id ? item : g) : [...gear, item]
    setGear(next)
    if (user) { try { await saveGearItemToFirestore(user.uid, item) } catch (e) { console.error('Save gear failed:', e) } }
    else saveLocalGear(next)
  }, [user, gear])

  const handleRemoveGear = useCallback(async (id) => {
    const next = gear.filter(g => g.id !== id)
    setGear(next)
    if (user) { try { await deleteGearItemFromFirestore(user.uid, id) } catch (e) { console.error('Remove gear failed:', e) } }
    else saveLocalGear(next)
  }, [user, gear])

  // One-time recovery: rebuild the full inventory from the bundled GEAR master
  // list and persist it (cloud when signed in, else local). Offered only when
  // gear is empty so it never silently re-seeds an account that has its own gear.
  const handleRestoreGear = useCallback(async () => {
    const items = flattenGearSeed(GEAR)
    setGear(items)
    if (user) { try { await Promise.all(items.map(g => saveGearItemToFirestore(user.uid, g))) } catch (e) { console.error('Restore gear failed:', e) } }
    else saveLocalGear(items)
  }, [user])

  // Backup-file inventory (gear + MY BANDS): file wins wholesale, behind one
  // confirm. Returns a fragment for the import alert ('' = no inventory in file).
  const handleImportInventory = useCallback(async (state) => {
    const inv = extractInventory(state)
    if (!inv.gearPresent && !inv.bandsPresent) return ''
    const parts = [], cur = []
    if (inv.gearPresent)  { parts.push(`${inv.gear.length} gear item(s)`);    cur.push(`${gear.length} gear item(s)`) }
    if (inv.bandsPresent) { parts.push(`${inv.myBands.length} band unit(s)`); cur.push(`${myBands.length} band unit(s)`) }
    if (!window.confirm(`File contains ${parts.join(' and ')}. This will REPLACE this device's current inventory (${cur.join(', ')}). Continue?`))
      return ' Inventory: skipped.'
    const done = []
    if (inv.gearPresent) {
      const items = withGearTypes(inv.gear)
      setGear(items)
      let cloudOk = true
      if (user) {
        try {
          const existing = await loadGearFromFirestore(user.uid)
          await Promise.all(existing.map(g => deleteGearItemFromFirestore(user.uid, g.id)))
          await Promise.all(items.map(g => saveGearItemToFirestore(user.uid, g)))
        } catch (e) { cloudOk = false; console.error('Import gear failed:', e) }
      }
      saveLocalGear(items)
      done.push(cloudOk ? `gear replaced (${items.length})`
                        : `gear cloud sync FAILED — check connection and re-import`)
    }
    if (inv.bandsPresent) {
      setMyBands(inv.myBands)
      let cloudOk = true
      if (user) { try { await saveMyBandsToFirestore(user.uid, inv.myBands) } catch (e) { cloudOk = false; console.error('Import my bands failed:', e) } }
      saveLocalMyBands(inv.myBands)
      done.push(cloudOk ? `MY BANDS replaced (${inv.myBands.length})`
                        : `MY BANDS cloud sync FAILED — check connection and re-import`)
    }
    return ` Inventory: ${done.join(', ')}.`
  }, [user, gear, myBands])

  const handleSetMyBands = useCallback(async (next) => {
    setMyBands(next)
    if (user) { try { await saveMyBandsToFirestore(user.uid, next) } catch (e) { console.error('Save my bands failed:', e) } }
    else saveLocalMyBands(next)
  }, [user])

  // Custom exercises: persist a new list locally (+ cloud when signed in),
  // stamping updatedAt for last-write-wins reconciliation.
  const persistCustomEx = useCallback((next) => {
    const ts = Date.now()
    saveLocalCustomEx(next); saveLocalCustomExTs(ts)
    if (user) saveCustomExToFirestore(user.uid, { list: next, updatedAt: ts })
      .catch(e => console.error('Save custom exercises failed:', e))
  }, [user])

  /* Authoring or deleting a custom program: stamp locally, then push
     best-effort. Signed out, the stamp alone is enough -- the next sign-in
     reconcile sees a local list newer than the cloud's and pushes it. */
  const handleProgramsChanged = useCallback(() => {
    pushCustomPrograms(user?.uid)
  }, [user])

  const handleAddCustomEx = useCallback((ex) => {
    const item = { ...ex, id: nextCustomExId(customEx), custom: true }
    const next = [...customEx, item]
    registerCustomEx(item)
    persistCustomEx(next)
    setCustomEx(next)
    return item
  }, [customEx, persistCustomEx])

  /* EDIT one custom exercise in place. The ID NEVER MOVES: every logged set,
     gear map, attach height and program slot is keyed by it, so renumbering on
     edit would orphan the history. The record is REBUILT from the patch rather
     than merged into it -- a merge leaves a removed url in place, because
     {...old, url: undefined} still carries the old url through JSON.
     Group changes are RETROACTIVE by design: exGroup reads EX_GROUP_OVERRIDE at
     render time, so correcting a misfiled exercise re-buckets every past set of
     it in STRENGTH, ANALYZE and the printed reports.
     Mirrors fitness_app.html's updateCustomExercise. */
  const handleEditCustomEx = useCallback((id, patch) => {
    const n = Number(id)
    if (!(n >= 1000)) return null          // never edit a built-in
    if (!customEx.some(e => Number(e.id) === n)) return null
    const item = { id: n, custom: true,
      name: patch.name, group: patch.group, cls: patch.cls || 'iso' }
    if (patch.url) item.url = patch.url
    if (patch.start != null) item.start = patch.start
    if (patch.end   != null) item.end   = patch.end
    const next = customEx.map(e => (Number(e.id) === n ? item : e))
    registerCustomEx(item)                 // this copy clears VIDEOS when url is absent
    persistCustomEx(next)
    setCustomEx(next)
    return item
  }, [customEx, persistCustomEx])

  const handleDeleteCustomEx = useCallback((id) => {
    const next = customEx.filter(e => Number(e.id) !== Number(id))
    unregisterCustomEx(id)
    persistCustomEx(next)
    setCustomEx(next)
  }, [customEx, persistCustomEx])

  // Merge-imported definitions (from the HTML app's EXPORT JSON): union by id,
  // import wins on conflict. Returns how many were new.
  const handleImportCustomEx = useCallback((incoming) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return 0
    const prev = getLocalCustomEx()
    const byId = new Map(prev.map(e => [Number(e.id), e]))
    let added = 0
    incoming.forEach(e => {
      if (!e || e.id == null || !e.name) return
      if (!byId.has(Number(e.id))) added++
      byId.set(Number(e.id), { ...e, id: Number(e.id), custom: true })
    })
    const next = [...byId.values()].sort((a,b) => a.id - b.id)
    applyCustomExList(prev, next)
    persistCustomEx(next)
    setCustomEx(next)
    return added
  }, [persistCustomEx])

  // Settings change: merge the patch, stamp updatedAt, persist locally + to cloud.
  const handleChangeSettings = useCallback((patch) => {
    setSettings(prev => {
      const next = { ...prev, ...patch, updatedAt: Date.now() }
      persistSettings(next, user ? user.uid : null)
      return next
    })
  }, [user])

  function tabStyle(active) {
    return {
      background: active ? `${C.accent}18` : 'transparent',
      borderBottom: `2px solid ${active ? C.accent : 'transparent'}`,
      color: active ? C.accent : C.textSec,
      padding:'10px 20px', cursor:'pointer', fontFamily:'monospace',
      fontSize:12, letterSpacing:'0.12em', textTransform:'uppercase',
      border:'none', outline:'none', transition:'all 0.15s',
    }
  }

  if (authLoading) return (
    <div style={{background:C.bgDeep,minHeight:'100vh',display:'flex',alignItems:'center',
      justifyContent:'center',fontFamily:'monospace',color:C.readout,fontSize:18}}>
      LOADING…
    </div>
  )

  return (
    <div style={{background:C.bgDeep,minHeight:'100vh',fontFamily:'monospace',color:C.text}}>
      {/* Header */}
      <div style={{background:C.bgPanel,borderBottom:`1px solid ${C.accentDim}`,
        boxShadow:`0 2px 20px ${C.accentGlow}`,padding:'12px 20px',
        display:'flex',alignItems:'center',gap:16,flexWrap:'wrap'}}>
        <div>
          <div style={{fontSize:16,fontWeight:700,color:C.readout,letterSpacing:'0.08em'}}>
            RESISTANCE BAND TRAINING SYSTEM
          </div>
          <div style={{fontSize:9,color:C.textSec,letterSpacing:'0.15em',marginTop:2}}>
            12 PROGRAMS  215 EXERCISES  LOOP BANDS ONLY
          </div>
        </div>
        <div style={{marginLeft:'auto',display:'flex',gap:20,alignItems:'center',flexWrap:'wrap'}}>
          {[['PROGRAMS','12'],['WEEKS','72'],['EXERCISES','215']].map(([label,val]) => (
            <div key={label} style={{textAlign:'center'}}>
              <div style={lbl}>{label}</div>
              <div style={readoutStyle}>{val}</div>
            </div>
          ))}
          <div style={{marginLeft:8}}>
            {user ? (
              <div style={{display:'flex',alignItems:'center',gap:8}}>
                <span style={{fontFamily:'monospace',fontSize:10,color:C.green}}>
                  ● {user.displayName?.split(' ')[0] || 'Signed in'}
                </span>
                <button style={{...btn(false,C.dimGray),fontSize:9,padding:'2px 8px'}}
                  onClick={handleSignOut}>SIGN OUT</button>
              </div>
            ) : (
              <button style={{...btn(false,C.accent),fontSize:10,padding:'5px 12px'}}
                onClick={handleSignIn}>SIGN IN WITH GOOGLE</button>
            )}
          </div>
        </div>
      </div>

      {/* Nav */}
      <div style={{background:C.bgPanel,borderBottom:'1px solid rgba(255,255,255,0.06)',display:'flex'}}>
        {['today','history','strength','analyze','programs','library','gear'].map(t => (
          <button key={t} style={tabStyle(tab===t)} onClick={()=>setTab(t)}>
            {t.charAt(0).toUpperCase()+t.slice(1)}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{padding:16,maxWidth:1200,margin:'0 auto'}}>
        {logLoading && (
          <div style={{fontFamily:'monospace',fontSize:11,color:C.textSec,marginBottom:12,textAlign:'center'}}>
            Syncing workouts from cloud…
          </div>
        )}
        {programLostNotice && (
          <div style={{fontFamily:'monospace',fontSize:11,color:C.amber,marginBottom:12,
            padding:'8px 12px',border:`1px solid ${C.amber}55`,borderRadius:4,
            display:'flex',alignItems:'center',gap:10}}>
            <span style={{flex:1}}>
              THE PROGRAM YOU HAD SELECTED WAS DELETED ON ANOTHER DEVICE — SWITCHED TO THE FIRST PROGRAM.
              CHECK THE PROGRAMS TAB BEFORE YOU TRAIN.
            </span>
            <button onClick={()=>setProgramLostNotice(false)}
              style={{...btn(false,C.amber),fontSize:9,padding:'3px 8px'}}>DISMISS</button>
          </div>
        )}
        {tab==='today'    && <TodayTab user={user} log={log} onSaveEntry={handleSaveEntry} settings={settings} onChangeSettings={handleChangeSettings} gearInv={gear}/>}
        {tab==='history'  && <HistoryTab log={log} onMergeImport={handleMergeImport} onImportCustomEx={handleImportCustomEx} onSaveEntry={handleSaveEntry} onDeleteEntry={handleDeleteEntry} gearInv={gear} myBands={myBands} onImportInventory={handleImportInventory} invLoaded={invLoaded} user={user} onProgramsChanged={handleProgramsChanged} settings={settings} onChangeSettings={handleChangeSettings}/>}
        {/* settings and onChangeSettings for the FOUR keys that decide what a
            training day prescribes: the split override since 2026-10-21, and
            startDate / schedule / progIdx since 2026-11-09. The export carries
            all four and the merge can restore them, each behind a confirm,
            because this app has no REPLACE ALL. (This said "the SPLIT OVERRIDE
            alone" until 2026-11-09.)
            gearInv and myBands because makeReportCtx REQUIRES all three, and
            `gear: []` would pass every test while being wrong: the load a
            1RM is read off was frozen on the entry at save time, so an empty
            inventory changes nothing TODAY and everything later. `user`
            because saveTrainingStyle without a uid skips the Firestore push
            AND the profile-uid stamp, and reconcileProfiles then treats an
            unstamped local profile as the machine seed -- so a method chosen
            here would be discarded at the next sign-in, silently. */}
        {tab==='strength' && <StrengthTab user={user} log={log} gearInv={gear} myBands={myBands} settings={settings}/>}
        {tab==='analyze'  && <AnalyzeTab log={log} gearInv={gear} myBands={myBands} settings={settings}/>}
        {tab==='programs' && <ProgramsTab onProgramsChanged={handleProgramsChanged}/>}
        {tab==='library'  && <LibraryTab customEx={customEx} onAddEx={handleAddCustomEx} onEditEx={handleEditCustomEx} onDeleteEx={handleDeleteCustomEx}/>}
        {tab==='gear'     && <GearTab gear={gear} myBands={myBands} onSaveGear={handleSaveGear} onRemoveGear={handleRemoveGear} onSetMyBands={handleSetMyBands} onRestoreGear={handleRestoreGear} user={user}/>}
      </div>
    </div>
  )
}
