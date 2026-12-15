/* Reports & progress analyzer - ESM wrapper (generated from rbts_reports.js).
   CommonJS branch removed; always assigns globalThis.RBTS_REPORTS.
   DO NOT EDIT - regenerate with: python sync_phase_module.py */
/* ============================================================================
 * fitness_app - Reports & Progress Analyzer (canonical module)
 * ----------------------------------------------------------------------------
 * Owns ALL derived calculation for the three report features:
 *   1. Workout setup sheet   (next session, last-used bands + gear, pull list)
 *   2. History report        (one session, or a date range)
 *   3. Progress analyzer     (program block / exercise / muscle group)
 *
 * Hard rules this file obeys (see SPEC_reports_analyzer.md):
 *   1. NO app globals. No window, document, localStorage, BANDS, PROGRAMS,
 *      React. Everything arrives through the injected `ctx` object. This is
 *      what makes the whole thing testable under node.
 *   2. ES5 syntax only (var / function). It is inlined into fitness_app.html
 *      under Babel-in-browser AND bundled by Vite for the PWA; both paths must
 *      accept it unchanged.
 *   3. Builders return a dumb DOC MODEL, never a string. Markdown and print
 *      HTML are two renderers over that one model, so they cannot drift.
 *
 * Synced into both apps by sync_phase_module.py. Do not edit the copies.
 * ==========================================================================*/
(function (root) {
  "use strict";

  /* ---- tunable constants ------------------------------------------------ */
  var CONST = {
    /* PROG_REPS is a FALLBACK ONLY. Both apps override it per profile
       (_ACTIVE_PROFILE.progressReps), and every rep judgment reads
       ctx.progressReps first - see threshOf() and progressionState().

       RIR_TARGET HAS NO READER SINCE 2026-09-17 and is kept only so that
       CONST stays a stable exported shape. It was the fallback for a CAP:
       sideReady used to refuse any set whose logged RIR exceeded
       ctx.rirTarget. That cap is gone - a logged RIR now RAISES the rep bar
       instead (reps >= thresh + rir), so nothing needs a fallback for it.
       ctx.rirTarget is still supplied by both apps and is still what a new
       set row SEEDS from; it simply no longer decides anything here. */
    PROG_REPS:    12,   // fallback rep threshold for progression-ready
    PROG_SECS:    30,   // time-based (seconds) threshold - not profile-tunable
    RIR_TARGET:    2,   // UNUSED since 2026-09-17 - see the note above
    STALL_N:       3,   // consecutive working sessions with no gain = stalled
    TREND_BAND:    1,   // +/- percent per session that still counts as FLAT
    NEAR_REPS:     2,   // "close to threshold" window, in reps
    NEGLECT_DAYS: 10,
    DORMANT_DAYS: 21,
    UNDER_FACTOR: 0.75, // weekly sets below this x the landmark = UNDER
    OVER_FACTOR:  1.5,  // weekly sets above this x the landmark = OVER
    REC_CAP:      10,   // max recommendations surfaced
    /* Max slots ONE code may take of those ten before every other code has
       had its turn. The backfill then refills any slack, so this binds only
       when there is something else to show. 2 because the data picked it --
       see visibleSlice. */
    REC_PER_CODE:  2,
    /* Minimum sessions before a direction is asserted. A 3x/week trainee on the
       5-session rotation gets n=3 per exercise per 6-week block and n=2 at the
       30-day window. At n=3 the least-squares slope is exactly
       (last - first)/2 - the middle point carries zero weight, so [100,300,100]
       and [100,100,100] both report FLAT. Below this, report the trend as
       provisional rather than asserting GROWING or DECLINING. */
    TREND_MIN_N:   4,
    /* ---- repetition cadence (2026-11-07) ------------------------------
       Baye's recommended window is at least 5/5 and no more than 15/15.
       Below 5/5 the movement is too fast for most trainees to keep good
       form; above 15/15 most cannot move smoothly without segmenting.
       These are RECOMMENDATIONS: cadenceWarning warns and never refuses.
       CADENCE_TOL_PCT is how far a MEASURED cadence may fall from the
       standard before it is flagged. At 20 an 11 s/rep standard brackets
       as 8.8 to 13.2. CHOSEN rather than confirmed by Greg -- revisit it
       against real measured data. */
    CADENCE_MIN_SEC: 5,
    CADENCE_MAX_SEC: 15,
    CADENCE_TOL_PCT: 20
  };

  /* Weekly working-set landmarks per muscle group. Tunable in one place.
     MOBILITY and FULL BODY deliberately have no landmark - see isExempt(). */
  var SET_LANDMARKS = {
    CHEST: 10, BACK: 10, SHOULDERS: 10, QUADS: 10, HAMSTRINGS: 10, GLUTES: 10,
    BICEPS: 6, TRICEPS: 6, CORE: 6,
    NECK: 4, FOREARMS: 4, CALVES: 4,
    /* Tibialis anterior split out of CALVES 2026-07-30 (panel rec 20). It is
       the calves' antagonist, and it is the muscle that governs toe clearance
       and therefore trip risk - worth measuring separately rather than hiding
       inside a calf total that was already running at twice its landmark. */
    TIBIALIS: 4,
  };

  /* Groups excluded from balance + neglect flags. MOBILITY is stretch/carry
     work with no meaningful load; FULL BODY volume credits no single group. */
  var BALANCE_EXEMPT = { MOBILITY: true, "FULL BODY": true };
  function isExempt(label) { return !!BALANCE_EXEMPT[label]; }

  /* Which half of the body a muscle group belongs to, for the SEPARATE rep
     targets Baye's chart carries: 6-12 upper, 5-10 lower (2026-11-07).

     ALL FIFTEEN GROUPS IN GROUP_META ARE NAMED EXPLICITLY. bodyHalfOf falls
     an unlisted label to "upper", which keeps a group added later working
     rather than throwing -- but the right fix for a new group is an entry
     here, not the fallback.

     CORE SITS ON UPPER, AND IT IS THE ONE COMPROMISE IN THE TABLE. Baye's
     own sample chart marks Ab Flexion "U" and Trunk Extension "L", so CORE
     really splits PER EXERCISE and not per group. Splitting it would need a
     FIFTH table keyed by exercise id, and a table keyed by id cannot tell
     that an id changed meaning underneath it -- no suite, grep or build step
     can catch that going stale, which is why check_caution_ids.cjs had to be
     written by hand. Greg accepted the mismatch on 2026-11-07: Trunk
     Extension carries the upper target. Reversible on request.

     FULL BODY and MOBILITY fall to upper. They are exempt from the balance
     and neglect flags (isExempt) but they are not exempt from progression,
     so they need some target, and the upper one is the app's existing
     single target -- which keeps their behaviour exactly as it is today. */
  var BODY_HALF = {
    CHEST: "upper", BACK: "upper", SHOULDERS: "upper", BICEPS: "upper",
    TRICEPS: "upper", FOREARMS: "upper", NECK: "upper", CORE: "upper",
    GLUTES: "lower", QUADS: "lower", HAMSTRINGS: "lower",
    CALVES: "lower", TIBIALIS: "lower",
    "FULL BODY": "upper", MOBILITY: "upper"
  };
  function bodyHalfOf(label) {
    return (BODY_HALF[label] === "lower") ? "lower" : "upper";
  }

  /* ---- time-based exercises (logged in seconds, not reps) --------------- */
  /* Time-based movements progress on SECONDS (CONST.PROG_SECS), never on the
     rep threshold, and never earn a "add a heavier band" suggestion from the
     rep rule.

     177-179 (Neck Flexion / Extension / Lateral Flexion) WERE ON THIS LIST
     from 2026-07-30 to 2026-11-07, and they do not belong on it. They are
     MOVING exercises; this list means "the number in `reps` is SECONDS".
     Greg confirmed 2026-11-07 that his logged 12 on Neck Flexion is twelve
     REPETITIONS, so the app had been displaying and judging 14 of his sets
     in the wrong unit for three months.

     THE 2026-07-30 REASON WAS REAL AND IS NOT DISCARDED. They were moved
     here to stop the rep rule proposing a heavier band for dynamic cervical
     loading, which at 66 is the wrong advice whether or not there are
     symptoms. A unit is not a safety mechanism -- lying about the unit to
     suppress a suggestion made every other reading of those sets wrong too.
     That concern now lives in NO_LOAD_SUGGEST below, which the engine
     actually reads. (This comment first said it lived in EX_CAUTION; that
     was wrong -- EX_CAUTION is display text only and gates nothing. See
     NO_LOAD_SUGGEST's comment.)

     DO NOT PUT THEM BACK. What remains here is six genuine HOLDS. */
  /* 276 Dumbbell Farmer's Carry joined 2026-11-17, approved by Greg. A carry
     is measured in seconds, and 166 Band Farmer's Carry Hold is already
     here. SEVEN now, not six -- and the membership is deliberate in both
     directions: ids 177, 178 and 179 came OFF this list on 2026-11-07 when
     Greg confirmed his logged "12" meant twelve REPETITIONS. This list means
     one thing only: THE REP FIELD IS SECONDS. It is not the safety gate --
     that is NO_LOAD_SUGGEST, below. */
  var TIME_BASED = [71, 72, 166, 181, 182, 184, 276];
  function isTimeBased(id) { return TIME_BASED.indexOf(Number(id)) >= 0; }

  /* ---- EXERCISES THAT MUST NEVER BE TOLD TO ADD LOAD -------------------
     Panel finding 5, July 2026, PRESERVED THROUGH THE 2026-11-07 UNIT FIX.

     THIS LIST EXISTS BECAUSE TIME_BASED WAS DOING TWO JOBS. For 177-179 it
     named the unit (wrongly -- those are reps) AND suppressed the load
     suggestion (rightly). Taking them off that list fixed the unit and
     silently reverted the safety rule, because EX_CAUTION -- which the spec
     claimed would carry it -- is DISPLAY TEXT ONLY and gates nothing.

     Dynamic cervical loading progresses by REPS or by TIME, never by a
     heavier band. At 66 cervical degenerative change is near-universal even
     when asymptomatic, and these three are programmed ~70 times.

     SEPARATE FROM TIME_BASED ON PURPOSE. One list, one job. A later id that
     needs the unit but not the suppression -- or the reverse -- must not
     have to pick the wrong list. */
  var NO_LOAD_SUGGEST = [177, 178, 179];
  function noLoadSuggest(id) { return NO_LOAD_SUGGEST.indexOf(Number(id)) >= 0; }

  /* ---- DUMBBELL LIFTS -------------------------------------------------
     THE FIFTH ID-KEYED TABLE. The four named everywhere else are
     EX_GROUP_OVERRIDE, EX_CLASS_OVERRIDE, EX_UNILATERAL and EX_CAUTION;
     this is the fifth, and CLAUDE.md plus the exercise-catalog skill were
     updated in the same branch to say so. A table keyed by id cannot tell
     that an id changed meaning underneath it, so nothing automated can
     catch a stale entry here.

     IT DOES TWO JOBS ON PURPOSE. Membership means "this lift is performed
     with dumbbells", and the VALUE is the default number of dumbbells in
     the lifter's hands. Two tables would be two things to keep in step.

     THE VALUE IS A SEED, NEVER A LIMIT. The card seeds this count and the
     lifter may change it per set: a goblet squat is one bell, until the
     day it is two. Nothing in the load path reads this table -- it reads
     the SET's own dbCount. The only readers are the card's seed and the
     UI's "is this a dumbbell lift" question.

     COUNT AND SIDEDNESS ARE INDEPENDENT AXES. 271-273 hold a dumbbell in
     each hand (count 2) while working one leg (L/R rows), so a reader that
     derives one from the other halves the load on every lunge. */
  var EX_DUMBBELL = {
    /* THE 2026-11-19 PASS MOVED SEVEN OF THESE FROM 2 TO 1 -- 255, 256, 260,
       262, 263, 264, 265 -- because Greg ruled each of them L/R that day and
       ONE ARM HOLDS ONE BELL. The count is not derived from the sidedness and
       must never be (see the lunges below), but on an ARM lift the two move
       together, and an L/R card seeding 2 would say each hand holds two bells
       and DOUBLE the load. Every sided arm lift here seeds 1. */
    249: 2, 250: 2, 251: 2, 252: 2,          // chest: press, incline press, flies
    253: 2, 254: 2,                          // shoulders: OHP, Arnold press
    255: 1, 256: 1,                          // lateral raises -- L/R, one bell
    257: 1,                                  // one bell in two hands, overhead
    258: 1, 259: 2,                          // kickback (per side), skull crusher
    260: 1, 261: 1,                          // both rows are L/R, one bell each
    262: 1,                                  // rear delt flies -- L/R, one bell
    /* curls. ALL FIVE ARE L/R SINCE 2026-11-19 and so all five seed ONE bell.
       Greg: "All of these curls 263 Bicep curl, 264 drag curl, 267 preacher
       curl if with a bar then it's together if dumbbells L/R for the 265
       hammer curl and 266 zottman curl always L/R." Every id here IS the
       dumbbell version, so the bar half of that sentence selects a different
       exercise, not a different shape of this one. */
    263: 1, 264: 1, 265: 1, 266: 1, 267: 1,
    268: 1, 269: 1,                          // goblet and sumo squat: one bell held
    270: 2,                                  // RDL
    271: 2, 272: 2, 273: 2,                  // lunges and split squat: BOTH hands, ONE leg
    274: 2, 275: 1,                          // calf raise, one-leg calf raise
    276: 2,                                  // farmer's carry -- also on TIME_BASED
    277: 1, 278: 1, 279: 1,                  // russian twist, leg raise, crunch
    280: 1                                   // alternating toe taps: one bell, both hands
  };
  function isDumbbellLift(id) {
    return Object.prototype.hasOwnProperty.call(EX_DUMBBELL, String(Number(id)));
  }
  function dumbbellCountDefault(id) {
    return isDumbbellLift(id) ? EX_DUMBBELL[Number(id)] : 0;
  }
  /* ONE WORDING, used by every surface that would otherwise say "add a band",
     so they cannot drift. NO_LOAD_TAIL is the half that is a PROHIBITION
     rather than a suggestion, split out 2026-11-09 because a FIFTH surface
     needed the prohibition without the "add a rep" half: READY_BUT_FAST is
     about a set that ran too FAST, where "add a rep" is not the remedy.
     Two spellings of one rule is the defect this project keeps paying for,
     so the two constants are built from one string and not typed twice. */
  var NO_LOAD_TAIL = "do not add load to dynamic neck work";
  var NO_LOAD_ADVICE = "add a rep or hold it longer -- " + NO_LOAD_TAIL;

  /* ---- THE NEXT PAIR UP ------------------------------------------------
     "Progress the load" is the most actionable thing this app says, and for
     a band it can name the band. For iron it must name a weight the lifter
     OWNS -- the app goes to four people with four racks, so this cannot be
     a constant in the code. The inventory arrives as ctx.dumbbellsOwned,
     and an absent one means an empty rack, which is the neutral default a
     fresh install must have.

     THE WINDOW IS THE BAND STACK CALCULATOR'S: +5-15% on the top end, +10%
     ideal. Both kinds of load progress by one standard rather than two.

     THE COUNT IS HELD FIXED. Going from one 40 to two 25s is a different
     exercise setup, not a load step, and an advice line that changed the
     setup under the lifter would be telling them to do something else.

     A PAIR NEEDS TWO PHYSICAL DUMBBELLS. An entry with qty 1 can be the
     next SINGLE bell and can never be the next pair -- the rack is what it
     is, and advice that assumes otherwise sends somebody to a shelf.

     FOUR ANSWERS, and "none" is a real one:
       next  a step inside the window: name it.
       gap   the only step owned is over 15%: name it AS a jump, and offer
             reps or a band instead. Greg's own rack has this between the
             30s and the 40s -- 60 lb to 80 lb is 33%, and nobody
             progresses a working set by a third.
       top   nothing heavier is owned: say so plainly. Never invent a 45.
       none  no inventory, or an unusable current weight: the caller falls
             back to the wording it used before this existed. */
  var DB_STEP_MAX_PCT = 15;
  function dumbbellNextStep(inventory, each, count) {
    var NONE = { kind: "none", each: null, total: null, pct: null,
                 text: "progress the load" };
    if (!finitePosNum(each)) return NONE;
    var n = finitePosNum(count) ? Math.round(count) : 1;
    var list = [];
    (inventory || []).forEach(function (e) {
      /* finitePosNum on BOTH fields: an imported "50" is a string, and a
         rack that trusts it would sort "50" between 5 and 6. */
      if (e && finitePosNum(e.lb) && finitePosNum(e.qty) && e.qty >= n) {
        list.push(e.lb);
      }
    });
    if (!list.length) return NONE;
    list.sort(function (a, b) { return a - b; });
    var cur = each * n, i, nextEach = null;
    for (i = 0; i < list.length; i++) {
      if (list[i] * n > cur) { nextEach = list[i]; break; }
    }
    if (nextEach === null) {
      return { kind: "top", each: null, total: null, pct: null,
               text: n + " x " + each + " lb is the heaviest you own - " +
                     "add reps, slow the cadence, or add a band to the dumbbell" };
    }
    var total = nextEach * n;
    var pct = ((total - cur) / cur) * 100;
    var pairPhrase = n + " x " + nextEach + " lb";
    /* THE NOUN FOLLOWS THE COUNT (2026-11-26). A one-hand lift moves ONE
       dumbbell, and "your next pair is 1 x 20 lb" printed on Greg's one-arm
       row told him to fetch two bells he does not use. Count 1 is a
       dumbbell, 2 a pair, anything more a set. */
    var noun = n === 1 ? "dumbbell" : (n === 2 ? "pair" : "set");
    if (pct > DB_STEP_MAX_PCT) {
      return { kind: "gap", each: nextEach, total: total, pct: pct,
               text: "your next " + noun + " is " + pairPhrase + ", a " +
                     Math.round(pct) + "% jump - hold " + n + " x " + each +
                     " lb and add reps, or add a band to the dumbbell" };
    }
    return { kind: "next", each: nextEach, total: total, pct: pct,
             text: "next up: " + pairPhrase + " (" + total + " lb, +" +
                   Math.round(pct) + "%)" };
  }

  /* CAPITALISE A SHARED PHRASE THAT MUST START A SENTENCE.
     NO_LOAD_ADVICE is written lowercase because its first two call sites join
     it with a dash -- "READY TO PROGRESS - add a rep ..." and "Hit the 12r
     target - add a rep ...". TUL_SHORT's gated branch starts a NEW sentence
     with it, and read "... under your 60s floor. add a rep or hold it
     longer", which looks like a typo in advice Greg reads on a recommendation
     row (found in Task 13's review, 2026-11-08).
     THE TWO ALTERNATIVES ARE BOTH WORSE. Capitalising the constant breaks the
     two dash sites. Spelling the phrase out again at the third site is how two
     copies of one sentence come to disagree -- the whole reason NO_LOAD_TAIL
     was split out of NO_LOAD_ADVICE in the first place. */
  function capFirst(t) {
    return t ? (t.charAt(0).toUpperCase() + t.slice(1)) : t;
  }
  /* progressReps is the PROFILE's target (ctx.progressReps). Omit it and the
     CONST fallback applies. Time-based exercises always use PROG_SECS. */
  function threshOf(id, progressReps) {
    if (isTimeBased(id)) return CONST.PROG_SECS;
    return (typeof progressReps === "number") ? progressReps : CONST.PROG_REPS;
  }
  function repUnit(id) { return isTimeBased(id) ? "sec" : "r"; }
  /* ONE wording for the bar, used by every verdict line so they cannot drift.
     At rirAdd 0 the WORDING is byte-identical to what shipped before the
     sliding bar existed. The NUMBER still moved for everyone, because the
     base bar went from the range top to one rep above it. */
  function barPhrase(bar, target, rirAdd, unit) {
    if (!rirAdd) return target + unit + " target";
    return bar + unit + " bar (" + target + unit + " target, +" + rirAdd +
           " for the reps you left in reserve)";
  }

  /* ---- band resistance math -------------------------------------------- */
  /* Mirrors fitness_app.html's parseResRange exactly: strips + < ~ decorations,
     splits on the dash, keeps the "+" as an open-ended flag. */
  function parseResRange(res) {
    if (res == null) return { min: 0, max: 0, plus: false };
    var s = String(res);
    var plus = s.indexOf("+") >= 0;
    var parts = s.replace(/[+<~]/g, "").split("-");
    return {
      min: parseFloat(parts[0]) || 0,
      max: parseFloat(parts[1]) || 0,
      plus: plus,
    };
  }

  /* Sums a band stack's resistance range. Duplicate ids are intentional -
     the same band doubled over itself contributes twice. Returns null for an
     empty stack so callers can omit the line entirely. */
  function sumRes(bandIds, bandOf) {
    if (!bandIds || bandIds.length === 0) return null;
    var min = 0, max = 0, plus = false;
    for (var i = 0; i < bandIds.length; i++) {
      var b = bandOf(bandIds[i]);
      if (!b) continue;
      var r = parseResRange(b.res);
      min += r.min; max += r.max; plus = plus || r.plus;
    }
    return min + "\u2013" + max + (plus ? "+" : "") + " lbs";
  }

  /* Mid-point of a band's range - the single number used for load math. */
  function bandMid(b) {
    if (!b) return 0;
    var r = parseResRange(b.res);
    return (r.min + r.max) / 2;
  }


  /* ---- safety content ---------------------------------------------------
     Per-exercise and per-technique cautions. These live in the CANONICAL
     module, not in either app, for two reasons: both apps need them and there
     is no generator to keep hand-copies in step, and the printed setup sheet
     is built here -- a caution you only see on screen is not much use on a
     sheet of paper beside the anchor.
     The app contained ZERO words about pain, injury or contraindication
     before 2026-07-30 (panel finding 5). */
  var TECH_CAUTION = {
    "forced_reps":         "Training solo: there is no spotter. Get the extra reps from your non-working limb or by shortening the range — not by adding momentum to a loaded spine. Skip the momentum cue entirely on squats, deadlifts, RDLs, good mornings and any overhead press.",
    "mechanical_drop_set": "Change position before you are unsteady, not after. Set the easier variation up before the set starts so you are not improvising past failure.",
    "rest_pause":          "Keep the band under control during the pause — a loaded band that slips at rest snaps toward you.",
    "drop_set":            "Have the lighter band already laid out. Do not unhook a loaded band with one hand mid-set.",
    "run_the_rack":        "Lay out every weight or band before the set starts, heaviest to lightest. Set each one down under control; do not drop it or unhook a loaded band with one hand because you are rushing to the next.",
    "lengthened_partials": "These reps load the joint at its full stretch. Keep the band under control there, and stop the set if you feel it in the joint and not in the muscle.",
    "30_10_30":            "Two 30-second eccentrics under band tension is a long time to hold position. Have a way to bail out that does not involve letting the band go.",
    "negative_accentuated":"Only useful if you can control the whole lowering phase. If the last third gets away from you, the band is too heavy.",
  };

  /* The canonical technique keys. TECH_CAUTION above covers only the EIGHT
     techniques that are dangerous, so it cannot answer "is this a real
     technique" -- which is what progProtocol needs. Carried here as data
     because this is the one file whose contents reach the PWA automatically;
     test_program_invariants.cjs asserts it equals both apps' TECHNIQUES maps
     exactly, so the two cannot drift in silence. */
  var TECH_KEYS = ["1_quarter_reps", "super_slow", "negative_accentuated",
    "forced_reps", "drop_set", "rest_pause", "partials", "isometric_hold",
    "pre_exhaustion", "mechanical_drop_set", "m_set", "30_10_30",
    "run_the_rack", "superset", "triset", "lengthened_partials"];

  /* The technique a program applies to EVERY exercise, or null.
     A PROTOCOL is not an intensifier scattered through a block -- it is how
     the program is performed. 30-10-30 IS Darden's program. It never enters
     buildTechSchedule, whose slots hold ONE technique per WORKOUT and could
     not represent this; getTechMap expands it instead.
     An UNKNOWN key resolves to NOTHING rather than to itself, so a typo
     produces no tag instead of a card labelled with a key nobody can read. */
  function progProtocol(prog) {
    var k = prog && prog.protocol;
    return (typeof k === "string" && TECH_KEYS.indexOf(k) >= 0) ? k : null;
  }

  var EX_CAUTION = {
    // Cervical spine. Programmed ~70 times across the library.
    177: "Sub-maximal only, and slow. Stop immediately for tingling, numbness, or pain radiating into the shoulder, arm or hand — that is a nerve symptom, not a training symptom.",
    178: "Sub-maximal only, and slow. Never force end-range extension. Stop for any radiating or electric sensation.",
    /* 180 (the Right half) retired 2026-11-03 into 179, which is now
       unilateral and carries both sides. The caution text was identical
       on the two, so nothing was lost. */
    179: "Sub-maximal only. Keep the movement small and controlled; do not let the head drop into the end range.",
    181: "Build the hold gradually. Breathe through it — do not brace against a held breath.",
    182: "Build the hold gradually. Breathe through it — do not brace against a held breath.",
    183: "This is a low-load positional drill. If it is ever making noise or pinching, reduce the range.",
    184: "Build the hold gradually. Stop for any radiating symptom.",
    // Loaded hip hinge / axial spine.
    37:  "Hinge from the hips with a neutral spine. The band pulls hardest at the top, which is exactly where form breaks — stop the set when the back rounds, not when the reps run out.",
    /* THE WORDS BELOW MOVED FROM 38 TO 127 ON 2026-11-03, UNCHANGED, and they
       had been filed against the wrong exercise since the 2026-11-02 collapse.
       That collapse moved 38's seven program slots onto 127 and left the
       caution behind, so the id the library actually PRESCRIBES carried no
       caution at all, while 38 carried a warning about a movement it had
       stopped being. 127 IS the Good Morning, so the text needed no edit --
       only a different key. Greg's call, 2026-11-03.

       WORTH KNOWING: nothing could have caught this. A caution is reached by
       id, and both ids resolved to a real exercise with real text, so no
       suite, grep or build step had anything to object to. It was found by
       printing every EX_CAUTION id beside the name, group and class that id
       holds TODAY -- which is the check this table had never had. */
    127: "Good mornings load the spine at the longest lever in the library. Stay conservative on band choice and stop the set at the first loss of a neutral back.",
    /* 38 is Standing Back Extension since 2026-11-03 (BACK, iso). It earns a
       place in this group on its own account, because it loads spinal
       extension -- but it is not a hinge and the lever is short, so it gets
       its own words rather than inheriting the ones above. A promotion that
       had carried the old text across would have been the defect this entry
       exists to undo. */
    38:  "Loaded spinal extension. Keep the range short and the tempo slow; stop the set at the first pinch in the low back rather than at the rep count.",
    185: "Set your back before the band loads. If you cannot start the pull with a neutral spine, the stack is too heavy.",
    186: "Two movements loaded at once. Finish the hinge before starting the row — do not let the row pull you out of position.",
    217: "Anchor the belt and test the band tension before loading the split position. Losing balance under a stretched band is the failure mode here.",
    // Overhead / shoulder.
    187: "Overhead under band tension. Do not press into a shrug, and stop if the shoulder pinches at the top.",
    56:  "Upright rows can impinge the shoulder. Keep the pull below chest height and stop for any pinching.",
    // Dumbbell lifts, 2026-11-17. DISPLAY TEXT ONLY -- this table gates
    // nothing, and no dumbbell lift belongs in NO_LOAD_SUGGEST: all 31
    // progress by load, which is the whole feature.
    259: "The dumbbells pass over your face on every rep, so control the bottom of the range rather than the rep count. Lower to beside the head, not behind it, and end the set when the elbows begin to drift outward.",
    /* The closing clause deliberately echoes 37, the band hip hinge: it is
       the same failure mode, and 37's words were written for exactly it. */
    270: "Hinge from the hips with a neutral spine and keep the dumbbells against your legs. A weight that drifts forward loads the back hardest exactly where form breaks — stop the set when the back rounds, not when the reps run out.",
    /* GREG CORRECTED THIS HAZARD, 2026-11-17. The first draft warned that
       the dumbbells drop on the lifter's feet. His words: "wait is beside
       the body not directly over the feet ... However it's a grip for a
       long period of time you should feel the grip loosening and deal with
       it before it just drops." So the words name the failure he will
       actually meet -- a grip that gives way gradually and is felt first --
       and the instruction acts on that. Kept as a lesson: the draft was
       plausible enough to read past, and would have taught the wrong thing
       about a movement he does. */
    276: "A carry is a long grip, and a grip gives way gradually. Set the dumbbells down when you feel it loosening rather than holding on for the time. They land beside your feet rather than on them, but they still land.",
    277: "Loaded rotation at the lumbar spine. Turn from the ribs with the hips quiet, keep the range short, and stop for any pinch or ache in the low back rather than at the rep count.",
  };
  function exCautionOf(id) { return EX_CAUTION[Number(id)] || null; }
  function techCautionOf(k) { return TECH_CAUTION[k] || null; }


  /* The safety card's content, as a doc model so both apps and the printed
     sheet render the same words. Prose lives here rather than in either app
     because there is no generator to keep two hand-copies in step. */
  var SAFETY_DOC = {
    title: "SAFETY - WARM-UP, GEAR CHECK, WHEN TO STOP",
    sections: [
      { heading: "BEFORE THE FIRST SET", items: [
        ["Warm up.", "Five minutes of easy movement to raise your temperature, then one set of 12-15 easy reps with a band two steps lighter than your working stack, on the first exercise of the session. Repeat the light set for the first exercise of each new movement pattern. Warm-up sets are not working sets - log them only if you want them counted, because everything you log counts toward progression and volume."],
        ["Check the band.", "Run the whole loop through your hands, stretched slightly, and look at both faces. Retire it for surface cracks, nicks in the edge, a milky or chalky patch that does not wipe off, or any spot that feels thinner or stickier than the rest. Latex degrades from ozone, UV and oil - a band that has lived in sunlight or near a motor is suspect regardless of how it looks."],
        ["Check the anchor.", "Inspect the door anchor strap, the stitching, and every carabiner and hook you are about to load. Confirm the door opens AWAY from you and is latched. A band or anchor that fails under load travels back along its own line - toward your face. Never set up so that your head is in that path, and never look directly down the line of a stretched band while hooking or unhooking it."]
      ] },
      { heading: "STOP THE SET - AND THE SESSION", items: [
        ["", "Stop immediately and do not push through: chest pain or pressure, unusual shortness of breath, dizziness or light-headedness, a cold sweat, or an irregular or racing heartbeat. Any of those warrant medical attention, not a rest and a retry."],
        ["", "Stop the exercise for: sharp or stabbing joint pain, pain that is one-sided, anything that tingles, burns, goes numb or feels electric, or pain that radiates into an arm or leg. Nerve symptoms are never a training effect to work through. Muscular burn and breathlessness are expected; joint and nerve pain are not."],
        ["", "Losing your neutral spine, your balance, or control of the band on the way down ends the set - that is the rep to stop on, not the one after."]
      ] },
      { heading: "BETWEEN SESSIONS", items: [
        ["", "Muscle soreness peaking a day or two later and easing is normal. Soreness that is sharp, one-sided, joint-centred, or still worsening after 72 hours is not - back off and let it settle."],
        ["", "Sleep and protein do the actual adapting; training only provides the signal. Persistent poor sleep, unusual resting heart rate, or strength dropping across several sessions means take the deload early rather than late."]
      ] }
    ],
    disclaimer: "This app is a training log, not medical advice. Clear resistance training with your physician before starting, and again after any new symptom, injury, procedure, or change in medication - particularly anything affecting blood pressure, heart rate, bone density, or balance."
  };

  /* ---- returning from a layoff ------------------------------------------
     Panel recommendation 28. The program's week is derived from the START
     DATE, not from what was logged, so two weeks away silently advances it —
     and can deposit a returning trainee straight into a <=50% deload week, or
     worse, into week 5 at full intensifier density after a fortnight of
     complete rest. Neither is a sane place to restart.

     Detraining is not linear: strength holds up far better than work capacity,
     and connective tissue re-adapts more slowly than muscle. The guidance below
     scales with the gap and deliberately errs toward too little. */
  var RETURN_DAYS = 10;
  function returningState(ctx, asOfISO) {
    var all = sortedLog(ctx.log);
    if (!all.length) return null;
    var last = all[all.length - 1];
    var asOf = asOfISO || localISO();
    var days = daysBetween(last.date, asOf);
    if (days <= RETURN_DAYS) return null;

    var band, headline, advice;
    if (days <= 20) {
      band = "SHORT";
      headline = "You have been away " + days + " days.";
      advice = "Pick up where you left off, but take the first session at about " +
               "80% of your usual stack and stop 2-3 reps short on every set. " +
               "If that feels easy, you are back to normal next session.";
    } else if (days <= 41) {
      band = "MEDIUM";
      headline = "You have been away " + days + " days — about " +
                 Math.round(days / 7) + " weeks.";
      advice = "Restart one step lighter than you remember and keep 3-4 reps in " +
               "reserve for a full week. Expect soreness out of proportion to the " +
               "effort; that is normal after a break and is not a reason to add load. " +
               "Skip intensifiers entirely this week.";
    } else {
      band = "LONG";
      headline = "You have been away " + days + " days — about " +
                 Math.round(days / 7) + " weeks.";
      advice = "Treat this as a restart, not a resumption. Two weeks at roughly " +
               "half your previous stacks, every set stopped well short of failure, " +
               "no intensifiers. Tendons and connective tissue re-adapt more slowly " +
               "than muscle, and this is the window where people hurt themselves " +
               "trying to prove they have not lost anything.";
    }
    return {
      days: days, lastDate: last.date, band: band,
      headline: headline, advice: advice,
      /* A returning session must never be a deload session: the point of a
         deload is to recover from accumulated fatigue that no longer exists. */
      suppressDeload: true
    };
  }

  /* ---- effective load model ---------------------------------------------
     Panel finding 1, found by all five reviewers: the app measures WHICH
     SPRING and then reports POUNDS. bandMid reduces a band to the midpoint of
     its rated range and that constant drives volume, top load, PRs, slopePct
     and every trend verdict - while band force is a function of ELONGATION,
     which the log never recorded. One identical entry spans a 9:1 force range
     between a short seated row and a deadlift lockout.

     Three layers, each degrading into the one below:

       RATED    the vendor midpoint. Always available, including for every
                historical entry logged before geometry existed.
       MODELED  a force curve fitted from the vendor's rated range using ONE
                explicit strain assumption (below), evaluated at a stretch
                derived from the gear actually used.
       MEASURED the same, but the curve is interpolated through real Tension
                Master readings instead of assumed. Requires >= 2 points.

     The honest part is Layer 1: a RATIO between two setups needs only that
     force rises monotonically with elongation, which is true of every band
     regardless of how badly the curve is fitted. Absolute pounds need the
     curve to be right; a ratio does not. That is why the gear-change warning
     is quantitative even while the absolute figure stays an estimate. */
  var LOAD_MODEL = {
    /* The single strain assumption this whole model rests on, stated once.
       Loop bands are conventionally rated with the maximum figure at about
       2.5x the loop's rest length (strain 1.5) and the minimum at a light
       working stretch (strain 0.5).

       The fit is THREE SEGMENTS and continuous:

         strain <= 0            0 lb. A slack band pulls on nothing.
         0 < strain < 0.5       a straight ramp from the origin up to the
                                vendor's rated MINIMUM at strain 0.5.
         strain >= 0.5          the LINEAR fit between rated min and rated
                                max, extended above 1.5.

       Only the middle segment is new, and it is an EXTRAPOLATION BELOW
       ANYTHING THE VENDOR PUBLISHES: no manufacturer rates a band under its
       rated minimum, so nothing anchors that ramp except the two facts that a
       band at zero stretch makes zero force and the curve must meet the rated
       minimum where the rated range begins. Sub-rated figures are therefore
       the least reliable numbers this model produces -- report them, flag
       them (`belowRated`), do not treat them as measurements. What they are
       NOT is what preceded them: running the upper line backwards past its
       own lower anchor produced negative force, which `f < 0 ? 0 : f` then
       hid as a confident 0 lb.

       Above strain 0.5 the fit is linear: real latex stiffens toward the top
       of its range, so modeled figures understate load at high stretch.
       Measured points remove the assumption entirely, which is the whole
       reason for taking force-scale readings. */
    STRAIN_AT_RATED_MIN: 0.5,
    STRAIN_AT_RATED_MAX: 1.5,
    /* Assumed working strain of a REFERENCE setup - the strain at which a
       band produces its rated midpoint, i.e. exactly what the app has always
       implicitly assumed. Gear deltas move away from this point. */
    REF_STRAIN: 1.0,
    MIN_MEASURED_POINTS: 2
  };

  /* Force in lb at a given absolute stretched-past-rest distance.
     stretchIn is how far BEYOND its rest length the loop has been pulled.

     With >= 2 force-scale readings this interpolates them and never
     reaches the fitted curve at all. Otherwise it evaluates the three-segment
     fit described on LOAD_MODEL:

       s <= 0        0 -- a slack band makes no force.
       0 < s < lo    r.min * (s / lo) -- a straight ramp from the origin,
                     meeting the rated minimum exactly at s === lo so the two
                     segments join continuously. THIS SEGMENT IS AN
                     EXTRAPOLATION BELOW THE VENDOR'S PUBLISHED RANGE and is
                     the least reliable output of the whole model; callers
                     surface it as `belowRated`.
       s >= lo       the linear rated fit, unchanged.

     Before this ramp existed the upper line was simply run BACKWARDS below
     strain 0.5, went negative, and was clamped to 0 -- so a genuinely light
     but real setup reported a confident zero pounds. */
  function bandForceAt(band, stretchIn, geom) {
    if (!band) return 0;
    var rest = (geom && isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
      ? geom.restLengthIn : (band.lengthIn || 0);
    if (!rest) return bandMid(band);
    var pts = (geom && Array.isArray(geom.measured)) ? sanitizeMeasuredPoints(geom.measured) : [];

    if (pts.length >= LOAD_MODEL.MIN_MEASURED_POINTS) {
      /* Piecewise-linear through real readings. Outside the span: above,
         the vendor-rate extrapolation below; BELOW, a straight line from
         the origin to the lowest reading (Greg's option B,
         SPEC_low_side_force.md, 2026-11-10).

         IT HELD AT THE LOWEST READING UNTIL THAT DAY, which made the
         reading a FLOOR: every lighter set was overstated, and a SLACK band
         priced as the reading. The line is the existing sub-rated ramp
         re-anchored -- the no-readings fit already draws origin -> vendor
         minimum at strain 0.5; this draws origin -> HIS reading, the same
         "start from his reading" principle that chose option C above.
         Continuous at both ends, never negative, never above the old hold.

         Vendor-rate DESCENT (option C) was rejected: it crosses zero and a
         floor of 0 is the "confident 0 lb" defect the ramp was built to
         kill. Switching to the vendor fit down here (option D) was rejected
         for the same discontinuity that killed it on the top side.

         Incidence when built: TWO uses in 95 entries, both under a pound
         of overstatement (`measure_lowside.cjs`). The real remedy is still
         a reading taken further IN -- bandLowSideGap names the stretch. */
      if (stretchIn <= pts[0].stretchIn) {
        if (stretchIn <= 0) return 0;
        return pts[0].lb * (stretchIn / pts[0].stretchIn);
      }
      var last = pts[pts.length - 1];
      if (stretchIn >= last.stretchIn) {
        /* ABOVE THE TOP READING: EXTRAPOLATE AT THE VENDOR'S OWN RATE, never
           HOLD. Greg's ruling 2026-11-04, option C of four that were measured
           against his real log and his 32 real readings.

           It HELD until that day, and the honest label said so -- but a held
           figure is a FLOOR, and on his log 9 priced exercise-uses sat on one.
           The fold is why it is not an edge case: `d` multiplies the stretch,
           so a band measured to its own REF_STRAIN brackets every singled set
           and NO doubled one. Measured: singled MEASURED 16/16, doubled 0/16.

           WHY THE VENDOR'S RATE AND NOT HIS OWN TWO READINGS' SLOPE (option
           B). All 16 of his measured bands top out at strain 1.0 or BELOW, so
           every slope he can currently measure comes from the SOFT part of the
           curve. Latex stiffens as it stretches, so that slope understates
           what comes next. The vendor's rate is taken across 0.5 -> 1.5 and so
           already includes the stiff region. Measured against a
           bias-corrected vendor maximum at strain 1.5, B ran median x1.05 with
           a x0.54-x1.83 spread and C median x1.11 with a x0.85-x1.67 spread --
           neither separable on evidence, which is why this was Greg's call and
           not a derivation.

           KNOWN COST, accepted: the vendor curve reads median x1.32 HIGH at
           the 32 points he has actually measured, and its rate is median x1.68
           steeper than his own. So this rate carries the vendor's bias. What
           it does NOT carry is the vendor's OFFSET -- the climb starts from
           HIS reading, so the curve is continuous and option D's 80% jump at
           the crossing point cannot happen.

           THE START POINT IS HIS READING, WHICH IS THE WHOLE DESIGN. Switching
           to the vendor curve outright was option D and was rejected for
           exactly that discontinuity: on b133 the vendor says 111 lb where his
           scale says 61.7 at the same 38in.

           STILL HELD BELOW THE LOWEST READING, deliberately and unchanged.
           Extrapolating downward at this rate crosses zero, and a slack band
           making negative force is not a figure; the sub-rated ramp from the
           origin already exists for a band with no readings at all. A stretch
           below the lowest reading also means the readings were taken further
           out than the lift reaches, which is the opposite problem and wants a
           reading further IN, not a model. See TODO_open_items.md.

           A RATED RANGE THAT CANNOT GIVE A RATE FALLS BACK TO HOLDING -- a
           vendor-less band, a single-valued range, an unparseable `res`.
           parseResRange answers {min:0,max:0} rather than throwing, so the
           guard is max > min, and `rest` is already known non-zero here.

           THE `isFinite` LINE BELOW IS UNREACHABLE and is kept as a second
           line of defence only. Measured by mutation 2026-11-04: deleting it
           fails NOTHING, because the ternary already answers 0 for every
           unusable range and `last.lb + 0 * x` IS the hold. It earns its place
           if `perIn`'s expression ever grows a term that can go negative or
           NaN; it is not evidence of anything today. What IS pinned is that
           the rate comes from the RATED RANGE at all -- swapping in the
           lifter's own measured slope fails that assertion. */
        var rx = parseResRange(band.res);
        var vLo = LOAD_MODEL.STRAIN_AT_RATED_MIN,
            vHi = LOAD_MODEL.STRAIN_AT_RATED_MAX;
        var perIn = (rx && rx.max > rx.min && vHi > vLo)
          ? (rx.max - rx.min) / ((vHi - vLo) * rest) : 0;
        if (!(isFinite(perIn) && perIn > 0)) return last.lb;
        return last.lb + perIn * (stretchIn - last.stretchIn);
      }
      for (var i = 1; i < pts.length; i++) {
        if (stretchIn <= pts[i].stretchIn) {
          var a = pts[i - 1], b2 = pts[i];
          var span = b2.stretchIn - a.stretchIn;
          if (span <= 0) return b2.lb;
          return a.lb + (b2.lb - a.lb) * ((stretchIn - a.stretchIn) / span);
        }
      }
      return last.lb;
    }

    var r = parseResRange(band.res);
    var s = stretchIn / rest;                                   // strain
    var lo = LOAD_MODEL.STRAIN_AT_RATED_MIN, hi = LOAD_MODEL.STRAIN_AT_RATED_MAX;
    if (hi <= lo) return bandMid(band);
    if (s <= 0) return 0;                       // slack: no force, not a fit
    if (s < lo) return r.min * (s / lo);        // sub-rated ramp from the origin
    var f = r.min + (r.max - r.min) * ((s - lo) / (hi - lo));
    return f < 0 ? 0 : f;                                       // never negative
  }

  /* The three stretches at which a force reading is worth taking, in inches.

     They are the strains the model itself is anchored on: the vendor's rated
     minimum is produced at STRAIN_AT_RATED_MIN, the rated maximum at
     STRAIN_AT_RATED_MAX, and REF_STRAIN is where any lift that does not take
     the absolute-stretch path is priced. A reading taken somewhere else is not
     wrong, but a set that brackets these three makes the fitted curve exact
     where the app actually evaluates it.

     Computed, never written down, so a change to a constant moves the panel
     and the printed guide along with the force model.

     Falls back to the band's nominal lengthIn when no rest length is stored,
     and reports which it used -- a band with no tape still has a useful
     target, and a blank line teaches nothing, but the two must not look
     identical on screen.

     STRETCH IS THE ELONGATION PAST REST, never the gap between the bearing
     points. bandForceAt divides stretchIn by the rest length to get strain,
     so a span entered here would put every real lift below the lowest
     reading, where the model HOLDS rather than extrapolates -- every set
     would report the lightest reading while wearing a MEASURED badge. */
  function bandTargetStretches(band, geom) {
    var rest = (geom && isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
      ? geom.restLengthIn : 0;
    var fromRest = rest > 0;
    if (!fromRest) rest = (band && isFinite(band.lengthIn) && band.lengthIn > 0)
      ? band.lengthIn : 0;
    if (!rest) return null;
    function at(strain) { return Math.round(strain * rest * 10) / 10; }
    return {
      lo: at(LOAD_MODEL.STRAIN_AT_RATED_MIN),
      ref: at(LOAD_MODEL.REF_STRAIN),
      hi: at(LOAD_MODEL.STRAIN_AT_RATED_MAX),
      rest: rest,
      fromRest: fromRest
    };
  }

  /* ---- band calibration: rest length + force-scale readings ------------
     BandCalibration (both apps) is a physical-measurement form, not a
     report, but the arithmetic under it -- parsing a typed number, rejecting
     garbage, and keeping the "fewer than 2 points is never MEASURED" floor
     (LOAD_MODEL.MIN_MEASURED_POINTS) in exactly one place -- is exactly the
     kind of thing a UI-only implementation would duplicate twice and drift.
     Storage (rbts_bandGeom, keyed by band id) stays entirely in each app;
     this module only ever sees one band's { restLengthIn, measured } entry
     and hands back a new one. Nothing here touches the DOM or localStorage. */

  /* Filter to complete points and sort ascending by stretch -- the same
     filter+sort bandForceAt above needed for interpolation, now shared so the
     calibration panel's own MEASURED/RATED badge can never disagree with what
     the load model actually does with the same points. */
  function sanitizeMeasuredPoints(points) {
    /* > 0, not just isFinite: isFinite(null) is true (null coerces to 0), so a
       plain isFinite check would treat a padded-but-half-filled slot -- one
       field typed, the other still literally `null` -- as a complete "0 lb"
       reading and feed a fabricated data point into the interpolation. */
    return (points || []).filter(function (p) {
      return p && isFinite(p.stretchIn) && p.stretchIn > 0 &&
                  isFinite(p.lb) && p.lb > 0;
    }).slice().sort(function (a, b) { return a.stretchIn - b.stretchIn; });
  }

  /* WHERE a stretch sits relative to a band's readings. ONE helper, because
     all three of effectiveLoad's branches need the same answer and had three
     copies of it -- and from 2026-11-04 they need a FINER answer than
     "brackets or not": above the top reading the figure is EXTRAPOLATED and
     below the bottom one it runs a line from the origin, and calling both
     "clamped" would be a false label on the new half. Two readers of one fact
     disagreeing in silence is this model's most repeated defect.

     `enough` is reported separately from `brackets` so a caller can tell "no
     readings to speak of" from "readings that miss this stretch" -- the
     distinction `allMeasured` and `anyClamped` already drew between them. */
  function readingSpanOf(geom, stretchIn) {
    var pts = sanitizeMeasuredPoints(geom && geom.measured);
    if (pts.length < LOAD_MODEL.MIN_MEASURED_POINTS) {
      return { enough: false, brackets: false, below: false, above: false };
    }
    var lo = pts[0].stretchIn, hi = pts[pts.length - 1].stretchIn;
    return { enough: true,
             brackets: lo <= stretchIn && hi >= stretchIn,
             below: stretchIn < lo,
             above: stretchIn > hi };
  }

  /* MEASURED/RATED for display, routed through the one MIN_MEASURED_POINTS
     constant so the calibration panel's badge and the load model's
     provenance can never disagree about where the floor sits. */
  function bandCalibrationLabel(points) {
    return sanitizeMeasuredPoints(points).length >= LOAD_MODEL.MIN_MEASURED_POINTS
      ? "MEASURED" : "RATED";
  }

  /* HAS THIS BAND BEEN USED BELOW ITS OWN READINGS -- and if so, where
     should the next reading be taken (SPEC_low_side_force.md, Greg's call
     2026-11-10). Below the lowest reading the force is now a modeled line
     to the origin, which SHRINKS the old overstatement; a reading taken
     where the lift actually operates REMOVES it, and only the lifter can
     take one. This names the stretch so the calibration panel can ask for
     exactly the reading that would retire the model.

     THE SCAN READS THE FROZEN STAMPS, not a recomputation: `stretchIn` is
     what the load model actually evaluated at save time, and the FOLD
     doubles the strain, so the per-band figure is stretchIn * (doubled ?
     2 : 1) -- the same arithmetic the 2026-11-04 top-side measurement used.
     The band list is the entry's first set via setBands (the working-stack
     convention), so a band swapped in on a later drop-down is not scanned;
     this is a PROMPT, and a missed exotic case costs one un-asked-for
     suggestion, never a wrong load figure.

     Null when there is nothing to say: fewer than two readings (no span to
     be below), no logged use of the band, or every use at or above the
     lowest reading. */
  function bandLowSideGap(log, bandId, geom) {
    var pts = sanitizeMeasuredPoints(geom && geom.measured);
    if (pts.length < LOAD_MODEL.MIN_MEASURED_POINTS) return null;
    var minEff = null;
    (log || []).forEach(function (e) {
      var loads = (e && e.load) || {};
      Object.keys(loads).forEach(function (ex) {
        var st = loads[ex];
        if (!st || !finitePosNum(st.stretchIn)) return;
        var sets = ((e.exercises || {})[ex]) || [];
        if (!sets.length) return;
        var bands = setBands(sets[0]) || [];
        if (bands.indexOf(bandId) < 0) return;
        var eff = st.stretchIn * (st.doubled ? 2 : 1);
        if (minEff === null || eff < minEff) minEff = eff;
      });
    });
    if (minEff === null || !(minEff < pts[0].stretchIn)) return null;
    return {
      /* Rounded DOWN to the quarter inch the reading inputs step by, so the
         suggested reading sits at or below every logged use. */
      suggestIn: Math.floor(minEff * 4) / 4,
      minEffIn: minEff,
      lowestReadingIn: pts[0].stretchIn
    };
  }

  /* A typed rest length. `entry` is the band's current geom entry (or
     null/undefined for a band with none yet); `raw` is the input's string
     value. "" clears the field -- a band can go back to "not yet measured".
     A non-numeric or non-positive value is REJECTED: a 0in or negative rest
     length is not a usable measurement, so `entry` comes back as an
     unmodified copy rather than storing a number that would just get
     silently treated as "no rest length" by bandForceAt's `if (!rest)` guard
     anyway. Never mutates `entry`; always returns a new object. */
  function applyBandRestLengthEdit(entry, raw) {
    var e = assign(entry || {}, {});
    if (raw === "" || raw === null || raw === undefined) {
      delete e.restLengthIn;
      return e;
    }
    var v = Number(raw);
    if (!isFinite(v) || v <= 0) return assign(entry || {}, {});
    e.restLengthIn = v;
    return e;
  }

  /* One force-scale reading, edited by UI slot index -- the panel shows a
     fixed set of READING 1/2/3 rows, so `index` addresses a slot rather than
     an array position. `points` is the band's current measured array (may be
     short or have incomplete entries); `field` is "stretchIn" or "lb"; `raw`
     is the input's string value.

     Padding keeps an earlier slot addressable even when a later one is
     filled first (READING 2 before READING 1 is a normal thing to do while
     measuring). "" clears that one field, which drops the point back to
     incomplete. A non-numeric or non-positive raw is REJECTED and the point
     at that index is left exactly as it was.

     Deliberately does NOT filter or sort -- it returns the slots exactly as
     the three visible rows would show them, including a row with only one
     field filled in. Reordering or dropping a half-filled row here would
     make a value the user just typed vanish or jump to a different visible
     row the moment they filled the OTHER field of a different reading.
     sanitizeMeasuredPoints (called by the load model and the calibration
     badge) is what decides what counts as a real, usable reading; this
     function only ever decides what one row's edit does to that row.
     Never mutates `points`; always returns a new array. */
  function applyBandMeasuredPointEdit(points, index, field, raw) {
    var pts = (points || []).slice();
    while (pts.length <= index) pts.push({ stretchIn: null, lb: null });
    pts[index] = assign(pts[index] || {}, {});
    if (raw === "" || raw === null || raw === undefined) {
      pts[index][field] = null;
      return pts;
    }
    var v = Number(raw);
    if (!isFinite(v) || v <= 0) return pts;               // reject silently
    pts[index][field] = v;
    return pts;
  }

  /* The two whole-map calibration edits. Editing ONE band rebuilds the WHOLE
     rbts_bandGeom map, so where that map is read from decides what happens to
     every OTHER band -- and that is not a detail either app should be free to
     answer for itself.

     Both take a READER rather than a map. That is the point: a caller cannot
     hand over a stale copy it captured earlier, because it has nothing to
     hand over but a way to fetch the current one. The PWA's BandCalibration
     held the map in useState from mount and rebuilt from that snapshot, while
     the sign-in reconcile writes localStorage only -- last in a long serial
     await chain, so on a cold start there are seconds where adopted
     calibration is in storage and not in the panel. One rest-length edit in
     that window wrote the pre-adopt map back over every other band, locally
     and to Firestore. fitness_app.html never had it: its setters always read
     getBandGeom() fresh. This is that behaviour, made shared and testable.

     Neither mutates what the reader returns -- the caller decides what to
     save, and a rejected edit must not have already changed storage. */
  function bandGeomRestEdit(readGeom, id, raw) {
    var g = assign(readGeom() || {}, {});
    g[id] = applyBandRestLengthEdit(g[id], raw);
    return g;
  }

  function bandGeomPointEdit(readGeom, id, index, field, raw) {
    var g = assign(readGeom() || {}, {});
    var pts = (g[id] || {}).measured || [];
    g[id] = assign(g[id] || {}, {
      measured: applyBandMeasuredPointEdit(pts, index, field, raw)
    });
    return g;
  }

  /* MERGE IMPORT for band calibration. Both apps call this and neither keeps
     its own rule.

     Before this existed, `rbts_bandGeom` was empty in EVERY export on disk:
     fitness_app.html carried the key only on REPLACE ALL, so there was no
     additive path at all, and the PWA's MERGE IMPORT replaced the whole map
     wholesale -- then pushed the truncated result to Firestore, so a file
     naming 25 bands deleted every other band's calibration on every signed-in
     device. Calibration is the one kind of data here that accumulates band by
     band across many sessions, and it was the one kind with no way to add to
     it.

     PER FIELD, file wins on what it carries. A band id absent from `incoming`
     is untouched. Within a band, a field absent from the incoming entry keeps
     its local value. That is the whole point: a rest-length-only file must
     never destroy a `measured[]` force curve that cost a force-scale
     session to produce -- the shape of the customPrograms loss rejected on
     2026-08-07, arriving through a different door.

     Clearing a field stays REPLACE ALL's job. MERGE IMPORT is additive by
     definition, there is no way to express a deletion through it, and it does
     not pretend to offer one.

     Numbers go through finitePos, matching stampLoad and the attach map:
     isFinite(null) and isFinite("36.5") are both true, so a bare isFinite
     guard would accept an empty input box and a string that came back from an
     import -- which is how a half-entered reading once stored a fake 0-lb
     point in a force curve. `measured` is taken only as an array, and replaces
     wholesale rather than unioning: two readings at the same stretch from
     different sessions have no timestamp to break the tie with.

     Never mutates either argument. */
  function mergeBandGeom(local, incoming) {
    var own = Object.prototype.hasOwnProperty;
    var out = {}, k;
    var base = (local && typeof local === "object") ? local : {};
    for (k in base) {
      if (own.call(base, k)) out[k] = assign(base[k] || {}, {});
    }
    var added = 0, updated = 0, fields = 0;
    if (!incoming || typeof incoming !== "object") {
      return { map: out, added: 0, updated: 0, fields: 0 };
    }
    var NUM = ["restLengthIn", "widthIn", "thicknessIn"];
    for (k in incoming) {
      if (!own.call(incoming, k)) continue;
      var inc = incoming[k];
      /* A number or a string where an entry belongs is not a calibration --
         storing it would put a shape into the map that every reader of
         geom.restLengthIn would then have to defend against. */
      if (!inc || typeof inc !== "object") continue;
      var existed = own.call(out, k);
      var e = out[k] || {};
      var wrote = 0, i;
      for (i = 0; i < NUM.length; i++) {
        if (finitePos(inc[NUM[i]])) { e[NUM[i]] = inc[NUM[i]]; wrote++; }
      }
      if (Array.isArray(inc.measured)) { e.measured = inc.measured.slice(); wrote++; }
      if (typeof inc.note === "string" && inc.note) { e.note = inc.note; wrote++; }
      /* Nothing usable arrived for this band. Leave the local entry exactly as
         it was, and do not conjure an empty one for a band that had none. */
      if (!wrote) continue;
      out[k] = e;
      fields += wrote;
      if (existed) updated++; else added++;
    }
    return { map: out, added: added, updated: updated, fields: fields };
  }

  /* ── Custom-program tombstones ───────────────────────────────────────────
     Spec: docs/superpowers/specs/2026-08-31-custom-program-tombstones-design.md

     A deletion has to survive an IMPORT, not only a sync. reconcileCustomPrograms
     (metaReconcile.js) has carried tombstones on the Firestore path since
     2026-08-07, but fitness_app.html merged by id with the file winning
     unconditionally, so MERGE IMPORT of any backup taken before a deletion
     brought the program back. The two apps disagreed about what "deleted"
     means. These three functions are the shared rule both apps now call.

     THE INVARIANT, and it is the one thing to assert on any change here:

         no program in `list` is ever named in `tombstones`

     which falls out of one sentence: ON A MERGE THE DELETION WINS, ON A
     REPLACE THE FILE WINS. A merge unions the tombstones and drops every
     tombstoned id from the merged list. A replace takes the file's list and
     drops any tombstone that list contradicts -- which is what makes REPLACE
     ALL of a pre-deletion backup a real undo, and it is the only undo offered.

     Pure: no DOM, no localStorage, no app globals, and no argument is ever
     mutated. Each app supplies its own storage.

     No per-program timestamps are needed, for the reason reconcileCustomPrograms
     already records: ids are "c" + Date.now() and there is NO edit path
     (saveCustomProgram only appends, deleteCustomProgram only removes), so a
     given id's content is immutable and a tombstone wins unconditionally. IF AN
     EDIT PATH IS EVER ADDED, THIS IS THE FIRST THING THAT HAS TO CHANGE. */

  /* Object.create(null), not {}. Program ids are user-influenced data arriving
     from imported files, so "constructor" and "__proto__" must be answered by
     THIS map and not by Object.prototype -- otherwise `String(id) in tombs`
     reports a tombstone for an id nobody deleted and silently removes it.
     Same reason reconcileCustomPrograms gives for its own byId map.

     finitePos, not isFinite: isFinite(null) and isFinite("100") are both true.
     A tombstone with no usable date is not evidence of a deletion. */
  function tombMap(m) {
    var out = Object.create(null);
    if (!m || typeof m !== "object" || Array.isArray(m)) return out;
    var own = Object.prototype.hasOwnProperty, k;
    for (k in m) {
      if (own.call(m, k) && finitePos(m[k])) out[k] = m[k];
    }
    return out;
  }

  /* Union. On a shared id the LATER deletion wins: the two sides are two
     devices, and the newer stamp is the more recent statement of intent. */
  function mergeProgramTombstones(a, b) {
    var out = tombMap(a), inc = tombMap(b), k;
    for (k in inc) {
      if (!(k in out) || inc[k] > out[k]) out[k] = inc[k];
    }
    return out;
  }

  /* MERGE IMPORT. Additive on programs, file wins on a shared id -- unchanged
     -- and then the deletions apply, from EITHER side.

     Returns { list, tombstones, added, removed, changed }. `added` and
     `removed` exist so the alert can say what happened: this path can now REMOVE a program,
     which the old comment ("adding a definition can never destroy one") was
     right to say it could not, and a removal the user is not told about is the
     failure mode this project has already paid for twice.

     NOTE FOR THE CALLERS: both apps used to open with
       if (!Array.isArray(incoming) || !incoming.length) return null;
     That guard is correct only while the list is the sole input. A device that
     deletes its ONLY custom program exports an empty list and a NON-EMPTY
     tombstone map, so the early return would discard the deletion -- the exact
     resurrection this work exists to stop. The guard must mean "nothing to do",
     never "no list". */
  function programMergeImport(localList, localTombs, fileList, fileTombs) {
    var tombs = mergeProgramTombstones(localTombs, fileTombs);
    var mine = Array.isArray(localList) ? localList : [];
    var theirs = Array.isArray(fileList) ? fileList : [];
    var byId = Object.create(null), order = [], i, p, id;
    var srcs = [mine, theirs], s;
    for (s = 0; s < srcs.length; s++) {
      for (i = 0; i < srcs[s].length; i++) {
        p = srcs[s][i];
        if (!p || p.id == null) continue;
        id = String(p.id);
        if (id in tombs) continue;            // deleted anywhere = deleted
        if (!(id in byId)) order.push(id);
        byId[id] = p;                         // second source (the file) wins
      }
    }
    var list = order.map(function (k) { return byId[k]; });
    var had = Object.create(null);
    for (i = 0; i < mine.length; i++) {
      if (mine[i] && mine[i].id != null) had[String(mine[i].id)] = true;
    }
    var added = order.filter(function (k) { return !(k in had); });
    var removed = Object.keys(had).filter(function (k) { return !(k in byId); });
    /* `changed` is the whole of "is there anything to write". BOTH apps return
       null from their wrapper when it is false, and both callers depend on
       that: it keeps the import alert quiet and, in the PWA, skips the cloud
       push. It lives here rather than in each app because two functions
       resolving one question in two places will drift -- the explicitKeys
       defect and the gearPathDeltaIn divergence both started that way.

       Compared on the DEFINITIONS, not on the id list. A shared id resolves
       file-wins, which replaces the object while leaving the ids identical, so
       an id-only fingerprint would call a real content change "unchanged" and
       skip the write. A NEW tombstone for a program this device never held
       counts too: the map still has to be stored and pushed. */
    var sameList = JSON.stringify(mine.filter(function (p) {
      return p && p.id != null;
    })) === JSON.stringify(list);
    var sameTombs = JSON.stringify(tombMap(localTombs)) === JSON.stringify(tombs);
    return { list: list, tombstones: tombs, added: added, removed: removed,
             changed: !(sameList && sameTombs) };
  }

  /* REPLACE ALL, which means "make this device look like the file".

     fileCarriesTombs is a separate boolean rather than a null check, because
     "the file carries an empty map" and "the file carries no map at all" are
     different facts and only the caller can tell them apart. A device that has
     never deleted anything exports {} and must be believed; a backup written
     before this key existed carries nothing and must NOT wipe tombstones
     written since. That is the same rule rbts_customBands, rbts_customPrograms
     and rbts_hiddenBrands already follow on this path.

     Then every tombstone the file's own list contradicts is dropped: the file
     asserts that program exists. Without this the program would come back in
     the list while the map still named it deleted, and the next merge would
     remove it again with nothing on screen saying why.

     fitness_app.html only -- the PWA has no REPLACE ALL. Its import paths are
     handleMergeImport, handleImportInventory and handleImportCustomEx. */
  function programReplaceAll(fileList, fileTombs, localTombs, fileCarriesTombs) {
    var list = (Array.isArray(fileList) ? fileList : []).filter(function (p) {
      return p && p.id != null;
    });
    var tombs = tombMap(fileCarriesTombs ? fileTombs : localTombs);
    list.forEach(function (p) { delete tombs[String(p.id)]; });
    return { list: list, tombstones: tombs };
  }

  /* Total inches this gear set adds to (+) or removes from (-) the stretch the
     band must cover. Mirrors gearPathDeltaIn in fitness_app.html; kept here so
     the module stays self-contained and testable. */
  function gearPathDelta(gearIds, gearOf, opening) {
    if (!gearIds || !gearIds.length || !gearOf) return 0;
    /* IS A BAR IN THIS RIG? A Harambe rope hangs from a rod, and the rod hangs
       from the bar's bushing, so the whole assembly's drop is ALREADY the
       bar's hookOffsetIn -- that figure was taped WITH a rope on the bar (T
       Bar with a yellow rope, CyberBar with a black one). The rope's own
       seriesIn is Harambe's KNOT-TO-TAIL catalog length, a contour, not a
       drop, as every rope note in GEAR_DIMS already said. Subtracting both
       removed 9in of band path where the tape says 3in and read the load
       about 11% LIGHT. Greg approved zeroing the rope's half on 2026-09-25.
       Computed ONCE here rather than inside the reduce, because it is a fact
       about the RIG and not about the item being summed. */
    var hasBar = false, ropeDrop = null;
    for (var i = 0; i < gearIds.length; i++) {
      var gb = gearOf(gearIds[i]);
      if (!gb) continue;
      if (gb.type === "bar") hasBar = true;
      var gd = resolveGearDims(gb);
      if (gd && gd.dropOnBar && finitePos(gd.dropIn) && ropeDrop == null) ropeDrop = gd.dropIn;
    }
    return gearIds.reduce(function (a, id) {
      var g = gearOf(id);
      if (!g) return a;
      var d = resolveGearDims(g), t = g.type;
      /* Some gear is never in the load path AT ALL -- the Harambe Foam Block
         is somewhere to rest a bar during setup, and Greg's ruling is that it
         must never figure in any calculation of any kind. This is deliberately
         a FLAG rather than a `type` and rather than a deleted measurement: the
         block really is 6in thick and the GEAR tab should still say so, and
         the catch-all branch at the bottom would otherwise read that thickness
         as an elevation and add +12in for anyone who logged it. Checked FIRST,
         before every branch, so one field settles the next such item instead
         of another special case in the sum. */
      if (d.neverInPath) return a;
      /* A FLAG, not a type and not a deleted measurement -- the same posture
         neverInPath takes one line up, so the next such item is one field
         rather than another special case in the sum. The rope really is 5in
         long and the GEAR tab should still say so.

         WITH A BAR, the rope states the DROP if it has been taped (dropIn)
         and contributes nothing if it has not, leaving the bar's default to
         stand. WITH NO BAR THE ROPE STILL COUNTS, and that is deliberate. On HANDLES
         there is no hookOffsetIn to hold the drop, so zeroing here would lose
         the assembly entirely and read the load HEAVY -- the one direction
         this model refuses to err in. That case stays as wrong as it was
         until the typed rope drop exists; see TODO_open_items.md. Off a BELT
         nothing reaches this function at all. */
      if (d.dropOnBar && hasBar) return a - (finitePos(d.dropIn) ? d.dropIn : 0);
      /* An ADJUSTABLE item's inline length is whichever stamped position was
         hooked. With no position chosen this contributes NOTHING -- which is
         a silent zero, and a silent zero on a 26in strap is the belt bug in a
         smaller coat. This function stays a pure sum on purpose; it is
         effectiveLoad that REFUSES, via gearAdjustableUnset, before it ever
         gets here. Do not "fix" the zero by picking a representative value. */
      var adj = gearOpeningSeriesIn(g, opening);
      if (adj != null) return a - adj;
      if (t === "footplate") return a + 2 * (d.thicknessIn || 0) + (d.channelIn || 0);
      /* THE ROPE WINS WHEN IT KNOWS. hookOffsetIn on a Harambe bar is only a
         DEFAULT for the drop -- the assembly it describes is the same on
         either bar (Greg, 2026-09-25: same bushings, same rods, same ropes),
         so a logged rope carrying its own measured drop is the better figure
         and the bar must not add a second one on top. A bar the ropes do not
         touch (X3, Clench, HeavyDutyBar) is unaffected: no rope in the rig
         means no ropeDrop, and hookOffsetIn is a real hook there. */
      if (t === "bar")       return a - (ropeDrop != null ? 0 : (d.hookOffsetIn || 0));
      if (t === "handle" || t === "anchor") return a - (d.seriesIn || 0);
      /* A belt is a loop AROUND the body, not a length in series with the
         band. Its recorded 40in was the waist circumference and it drove every
         belt exercise to 0 lb. Belt setups are modelled by beltReach /
         beltStretch, which need nothing from the belt at all. */
      if (t === "belt")      return a;
      /* A bench is an elevation in the PRESS path and nowhere else. Its pad
         height is consumed by pressTerms explicitly, so leaving it on the
         catch-all branch below would apply it a second time as a thickness.
         Same reasoning as the belt, one line up. */
      if (t === "bench")     return a;
      return a + 2 * (d.thicknessIn || 0) - (d.seriesIn || 0);
    }, 0);
  }

  /* ---- adjustable gear ---------------------------------------------------
     Some gear has no single inline length: the HeavyDutyBar X Straps carry
     SEVEN stamped positions spanning 3.94in to 26.38in, and which one is
     hooked is a per-exercise choice, not a property of the item. A table can
     hold the options; only the log can hold the answer.

     The whole discipline here is that an UNANSWERED choice degrades the load
     rather than defaulting. A missing dimension that quietly reads as zero is
     precisely how a belt's 40in waist circumference produced a confident 0 lb
     on every belt lift for three weeks. */

  /* The positions an item offers, numbered 1..n AS STAMPED on the item --
     not 0-based, because the number the user reads off the strap is the
     number they will look for on screen. Empty for everything else.

     Reads through resolveGearDims, so a PWA item that arrived from Firestore
     with no `dims` at all resolves its options from the table by brand|name
     exactly as a seeded HTML item does. */
  function gearOpeningOptions(it) {
    if (!it) return [];
    var d = resolveGearDims(it);
    var inch = d.seriesOptionsIn;
    if (!Array.isArray(inch) || !inch.length) return [];
    var cm = Array.isArray(d.seriesOptionsCm) ? d.seriesOptionsCm : [];
    var out = [];
    for (var i = 0; i < inch.length; i++) {
      if (!finitePos(inch[i])) continue;
      out.push({ n: i + 1, seriesIn: inch[i],
                 seriesCm: finitePos(cm[i]) ? cm[i] : null });
    }
    return out;
  }

  function gearIsAdjustable(it) {
    return gearOpeningOptions(it).length > 0;
  }

  /* The inline length of ONE chosen position, or null.

     Strict === against the option's own `n` is doing real work: it refuses
     the "3" an imported log hands back (isFinite("3") is true), a fractional
     3.5, a 0 and an out-of-range 9 -- all without a separate guard. A
     non-adjustable item has no position to price and returns null, which is
     what lets gearPathDelta ask every item unconditionally. */
  function gearOpeningSeriesIn(it, n) {
    var opts = gearOpeningOptions(it);
    for (var i = 0; i < opts.length; i++) {
      if (opts[i].n === n) return opts[i].seriesIn;
    }
    return null;
  }

  /* The first item in this rig that is adjustable and has NO usable position
     chosen, returned BY IDENTITY so a caller can name it on screen. null when
     every adjustable item has an answer, or when there are none.

     This is the gate effectiveLoad degrades on. It is deliberately separate
     from gearPathDelta: the sum must stay a sum, and the refusal must be a
     refusal, or the two get confused the way a zero-length belt once was. */
  function gearAdjustableUnset(gearIds, gearOf, opening) {
    if (!gearIds || !gearIds.length || !gearOf) return null;
    for (var i = 0; i < gearIds.length; i++) {
      var g = gearOf(gearIds[i]);
      if (!g || !gearIsAdjustable(g)) continue;
      if (gearOpeningSeriesIn(g, opening) == null) return g;
    }
    return null;
  }

  /* Is there anything adjustable in this rig at all? -- i.e. should a picker
     be shown, and can an opening mean anything here. Expressed through
     gearAdjustableUnset with NO opening supplied, so the two can never
     disagree about what counts as adjustable. */
  function gearHasAdjustable(gearIds, gearOf) {
    return gearAdjustableUnset(gearIds, gearOf, undefined) !== null;
  }

  /* ---- footplate band paths (2026-08-14) --------------------------------
     A footplate is not one number. The same plate takes the band lengthwise,
     widthwise, through a slot, or through a centre hole, and those differ by
     more than 20in of consumed band -- enough to make a rig that is impossible
     one way perfectly ordinary another. Greg's 2026-08-11 and 2026-08-14 RDLs
     were unloggable for exactly this reason: a 20in band folded cannot wrap
     the Clench plate at all, and does not have to.

     Same posture as the X Straps: a list of discrete, named, MEASURED options
     declared by the item itself, chosen per exercise. An unmeasured path is
     simply absent, so it is never offered and never contributes a silent zero.

     `consumedIn` is the WHOLE path (Greg's ruling 2026-08-14): from where the
     band leaves the top surface on one side, down, under, up, to where it
     leaves the top surface on the other. It therefore already contains both
     edge crossings and any channel drop, which is why beltReach uses it whole
     instead of adding 2*thickness and channelIn to it. That also retires the
     question of whether a plate's groove is oriented lengthwise or widthwise:
     the tape followed the groove or it did not.

     `source` is measured | computed | derived, and ONLY `measured` may reach
     MEASURED provenance -- the same refusal that removed the Acacia's
     interpolated bandSpanIn on 2026-07-31. Interpolating and saying so is
     allowed; interpolating and calling it tape is not.

     Reads through resolveGearDims, so a PWA item that arrived from Firestore
     with no `dims` resolves its paths from the table by brand|name exactly as
     a seeded HTML item does. */
  function plateBandPaths(it) {
    if (!it) return [];
    var d = resolveGearDims(it);
    var out = [];
    if (Array.isArray(d.bandPaths)) {
      d.bandPaths.forEach(function (p) {
        if (!p || p.k == null || p.k === "" || !finitePos(p.consumedIn)) return;
        out.push({ k: String(p.k), l: p.l || String(p.k), consumedIn: p.consumedIn,
                   source: (p.source === "measured" || p.source === "derived")
                     ? p.source : "computed" });
      });
      if (out.length) return out;
    }
    /* A footplate the table has never heard of -- a hand-added item, or one
       whose brand|name does not match. Generate the legacy arithmetic so it
       behaves exactly as it did before this existed, plus the derived
       widthwise counterpart. Both are labelled, and neither can reach
       MEASURED. */
    var span = finitePos(d.bandSpanIn) ? d.bandSpanIn
             : (finitePos(d.lengthIn) ? d.lengthIn : null);
    if (span == null) return [];
    var base = 2 * (finitePos(d.thicknessIn) ? d.thicknessIn : 0)
             + (finitePos(d.channelIn) ? d.channelIn : 0);
    out.push({ k: "len", l: "UNDER - LENGTHWISE",
               consumedIn: span + base, source: "computed" });
    if (finitePos(d.widthIn)) {
      /* That plate's OWN edge delta, not a ratio borrowed from other plates --
         which is precisely what made the removed Acacia 20.5 indefensible. */
      var delta = (finitePos(d.bandSpanIn) && finitePos(d.lengthIn))
        ? (d.bandSpanIn - d.lengthIn) : 0;
      out.push({ k: "wid", l: "UNDER - WIDTHWISE",
                 consumedIn: d.widthIn + delta + base, source: "derived" });
    }
    return out;
  }

  /* The chosen path, or the default.

     An UNSET key means "the ordinary way", which is the first declared path --
     so every rig logged before this existed prices unchanged and the default
     is never a guess about which of several paths was used.

     A key this plate does NOT offer returns null and the caller degrades. It
     must not silently substitute a different path: swapping the plate on a
     saved exercise would then reprice it confidently against geometry the
     user never chose. */
  function plateBandPathOf(it, k) {
    var paths = plateBandPaths(it);
    if (!paths.length) return null;
    if (k == null || k === "") return paths[0];
    for (var i = 0; i < paths.length; i++) {
      if (paths[i].k === k) return paths[i];
    }
    return null;
  }

  /* What both apps' pickers ask for: the footplate in this rig and the paths
     it declares, or null when there is no footplate or it declares none.
     Singular on purpose -- gearHasDims and gearDimSource each read `it.dims`
     raw once and disagreed with the engine in silence; a second reader of one
     fact is how that happens. */
  function plateBandPathOptions(gearIds, gearOf) {
    var it = beltPlateOf(gearIds, gearOf);
    if (!it) return null;
    var paths = plateBandPaths(it);
    return paths.length ? { item: it, paths: paths } : null;
  }

  /* ---- belt / footplate band path ---------------------------------------
     A belt exercise is not a series-length problem. The band goes UNDER a
     footplate, both strands come up, and whatever they attach to -- a belt
     clip, a rod under a rope, a threaded strap -- sits at some height. Greg's
     ruling 2026-08-02: the model terminates AT THE BAND. No belt dimension is
     an input, because the connector above the band is a rope, rod or
     adjustable strap of arbitrary length, threaded anywhere, on one or both
     sides of the body.

     What the plate and body absorb is known; what is left is the band's reach
     above the plate; the one supplied number is how high the attachment sits.
     See docs/superpowers/specs/2026-08-02-belt-footplate-band-path-design.md */

  /* Body landmarks, in ascending order. Each is a plain floor-to-landmark
     measurement on the profile.

     SHOULDER is MID-shoulder, where a racked bar bears -- not the top of the
     shoulder, which is ~2in higher. It is added 2026-08-10 for the racked-squat
     family and is deliberately NOT offered on a belt rig: a belt never sits
     there, and one fixed list served both paths until this change, which is why
     a front squat was offered three landmarks and none of them the answer.

     It serves the STANDING CURLS too since 2026-09-07 -- the same number, read
     for a different reason: a racked squat terminates there because the bar
     rides on the shoulder all rep, a curl because that is where the hands
     finish. The 2in matters equally on both, so the profile field is labelled
     SHOULDER with the mid-shoulder meaning spelled out, not "SHOULDER (BAR)" as
     it read while squats were the only reader.

     CHEST is MID-chest, the nipple line. It arrived 2026-09-07 as a TABLE INPUT
     ONLY -- 140 Waiter's and 141 Cross-Body interpolate from it, and the
     handsAtRestIn rule applied: offering a button nothing terminates at would
     always be a little wrong. It became a BUTTON later the same day, when Greg
     ruled that 135 Drag Curl ends AT the chest: something does terminate there
     now, so withholding it would reproduce the very defect this day's work
     started from -- a rig whose real answer is not among the options. Like the
     shoulder it is NOT offered on a belt rig. */
  var BODY_LANDMARKS = [
    { k: "kneeHeightIn",     l: "KNEE" },
    { k: "midThighHeightIn", l: "MID-THIGH" },
    { k: "hipHeightIn",      l: "HIP" },
    { k: "chestHeightIn",    l: "CHEST" },
    { k: "shoulderHeightIn", l: "SHOULDER" }
  ];

  /* What a BELT rig may attach at, and the default for every caller that does
     not say otherwise -- so adding the shoulder above moved no existing call. */
  var BELT_LANDMARK_KEYS = ["kneeHeightIn", "midThighHeightIn", "hipHeightIn"];

  /* Which landmarks a rig may attach at, from what sits at the band's TOP end
     (plateTopSpan's `kind`). Everything except a BELT gets all four ON PURPOSE:
     a deadlift on a bar terminates at the hip and a front squat on the same bar
     at the shoulder, so the EXERCISE decides via PLATE_GRIP_DEFAULT, not the
     gear. A belt is the one rig with a STRUCTURAL reason to be excluded -- a
     belt is worn at the waist and never sits at the shoulder, whatever the
     movement.

     INVERTED 2026-09-07, from the same reasoning that added the shoulder in the
     first place. It was written as "bar only" when the only exercises that
     needed it were racked squats, so `handles` and `none` returned the belt
     three. Greg reported 131 Hammer Curl, which runs off HANDLES: the top of
     every standing curl is the shoulder, and the picker was not offering it, so
     the height stayed blank and the set stamped a degraded RATED. Excluding
     handles was never a fact about handles -- it was the bar list not yet
     having been generalised. */
  function attachLandmarkKeys(topKind) {
    if (topKind === "belt") return BELT_LANDMARK_KEYS;
    return BELT_LANDMARK_KEYS.concat(["chestHeightIn", "shoulderHeightIn"]);
  }

  function beltPlateOf(gearIds, gearOf) {
    if (!gearIds || !gearIds.length || !gearOf) return null;
    for (var i = 0; i < gearIds.length; i++) {
      var g = gearOf(gearIds[i]);
      if (g && g.type === "footplate") return g;
    }
    return null;
  }

  /* A bench in the rig. Its own gear type since 2026-09-14: a bench is an
     elevation in the PRESS path only, consumed there explicitly. Left on
     gearPathDelta's catch-all branch its pad height would be read as a
     series length and applied a second time -- the belt's 40in waist
     circumference all over again. */
  function pressBenchOf(gearIds, gearOf) {
    if (!gearIds || !gearOf) return null;
    for (var i = 0; i < gearIds.length; i++) {
      var g = gearOf(gearIds[i]);
      if (g && g.type === "bench") return g;
    }
    return null;
  }

  function beltBeltPresent(gearIds, gearOf) {
    if (!gearIds || !gearIds.length || !gearOf) return false;
    return gearIds.some(function (id) {
      var g = gearOf(id);
      return !!(g && g.type === "belt");
    });
  }

  /* What the band's TOP end wraps around. This is the last term in beltReach's
     `consumed`, and it is consulted ONLY when the band is singled -- doubled,
     the top end is the FOLD and encircles nothing.

       belt     the lifter. bodyWidthIn, the original rule, unchanged.
       bar      the bar's attachSpanIn. Greg 2026-08-06: a singled band is
                hooked at TWO POINTS ACROSS the bar, so it spans the bar's
                attach width -- not the lifter, and not the bar's girth. Those
                three readings give 42 / 31 / 15 lb on the same rig, which is
                why this is recorded rather than inferred.
       handles  NOT MODELLED, deliberately. On handle exercises the handles
                travel AWAY FROM THE BODY through the rep, so the span between
                them is not constant and no single number describes it. A
                handle carries seriesIn and gripDiaIn, never an attachSpanIn.
                Guessing would produce a plausible number, which is the exact
                failure this model exists to remove.
       none     nothing recorded that the band could terminate in.

     A belt wins outright: a belt rig is priced by the belt rule whatever else
     is in the setup, which is what keeps the belt path bit-identical. */
  function plateTopSpan(gearIds, gearOf) {
    var none = { kind: "none", spanIn: null };
    if (!gearIds || !gearIds.length || !gearOf) return none;
    var bar = null, handles = false;
    for (var i = 0; i < gearIds.length; i++) {
      var g = gearOf(gearIds[i]);
      if (!g) continue;
      if (g.type === "belt") return { kind: "belt", spanIn: null };
      if (g.type === "bar" && !bar) bar = g;
      if (g.type === "handle") handles = true;
    }
    if (bar) {
      var dims = resolveGearDims(bar);
      return { kind: "bar",
               spanIn: finitePos(dims.attachSpanIn) ? dims.attachSpanIn : null };
    }
    if (handles) return { kind: "handles", spanIn: null };
    return none;
  }

  /* How far the band's own end reaches above the TOP of the plate, unstretched.

       usableC  = 2 * restLength / d      the loop circumference in play; a
                                          doubled band is a half-length loop
       consumed = the plate's under-run, both edge crossings, the channel, and
                  -- SINGLED ONLY -- the user's width, because singled the loop
                  runs up both sides of the body and its top has to cross
                  between them. Doubled the band ends inches above the plate
                  and never spans anything.
       reach    = (usableC - consumed) / 2 because two strands go up.

     `plate` is a RESOLVED dims object (resolveGearDims output), not a gear
     item. Returns null when the band is too short to be rigged this way --
     never a negative reach, and never a fabricated load. */
  function beltReach(band, geom, plate, doubled, body, topSpanIn, path) {
    if (!band || !plate || !body) return null;
    var rest = (geom && isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
      ? geom.restLengthIn : (band.lengthIn || 0);
    if (!rest) return null;
    var d = doubled ? 2 : 1;
    var usableC = 2 * rest / d;
    /* topSpanIn === 0 is an EXPLICIT zero -- a one-sided set on handles,
       where the loop's top has no span at all (2026-09-17) -- and must be
       used as 0, not treated the same as "not supplied" and refilled from
       body width. finitePos alone can't tell the two apart: it rejects 0
       along with null and undefined. Only a caller that means "unset"
       passes null, so the fallback still applies there exactly as before. */
    var width = doubled ? 0
              : ((topSpanIn === 0 || finitePos(topSpanIn)) ? topSpanIn
                                                            : (body.bodyWidthIn || 0));
    /* `path.consumedIn` is the WHOLE path Greg taped -- top edge, down, under,
       up, top edge -- so it already contains both edge crossings and any
       channel drop, and must NOT have 2*thickness and channelIn added to it.
       Adding them would double-count roughly 2in on every plate, in the
       direction that overstates stretch and so overstates load.

       Omitted, this is byte-identical to the pre-2026-08-14 arithmetic, which
       is what keeps every existing call site and assertion unmoved. */
    var consumed = (path && finitePos(path.consumedIn))
      ? path.consumedIn
      : ((plate.bandSpanIn || plate.lengthIn || 0)
         + 2 * (plate.thicknessIn || 0)
         + (plate.channelIn || 0));
    var reach = (usableC - consumed - width) / 2;
    return reach > 0 ? reach : null;
  }

  /* The gap between the band's own top and the attachment, which IS the
     elongation. The plate's thickness is deliberately NOT subtracted: the
     lifter stands on the plate, so it raises the body and the band's top by
     the same amount and cancels. attachHeightIn is therefore the plain
     floor-to-landmark body measurement, used as measured.

     Returns null at or below the band's own top -- there is no elongation
     there, and reporting 0 lb as though it were a load is the exact failure
     this model replaces. */
  function beltStretch(reach, attachHeightIn) {
    if (reach == null || !isFinite(reach)) return null;
    if (!isFinite(attachHeightIn)) return null;
    var s = attachHeightIn - reach;
    return s > 0 ? s : null;
  }

  /* The landmarks this band can actually be attached to, each with the strain
     it implies and whether that strain falls outside the vendor's rated span.
     Sub-rated options are MARKED, not hidden: a singled 41in band on a
     footplate never reaches strain 0.5 at any landmark up to the hip, so
     hiding them would leave the picker empty. */
  /* `topSpanIn` and `path` are TRAILING OPTIONAL parameters, added 2026-08-14,
     for the same reason attachLandmarkKeys took its shape when the SHOULDER
     landmark arrived: every call site that predates them stays byte-identical
     and no prior assertion moves.

     topSpanIn is not cosmetic. effectiveLoad has always passed it and these
     two never did, so on a singled bar rig the picker priced against the
     lifter's body width (17.25in) while the engine priced against the bar's
     attach span (26in) -- an 8.4in difference in reach. The stretch figures
     printed on every landmark button, and the "no landmark sits above this
     band's reach" gate itself, were computed from a reach the engine did not
     use. Greg's ruling 2026-08-14 confirms the engine's semantics are the
     right ones: for a bar, bar span; for handles, body width. */
  function beltAttachOptions(band, geom, plate, doubled, body, keys, topSpanIn, path) {
    var reach = beltReach(band, geom, plate, doubled, body, topSpanIn, path);
    if (reach == null) return [];
    var rest = (geom && isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
      ? geom.restLengthIn : (band.lengthIn || 0);
    var d = doubled ? 2 : 1;
    var effRest = rest / d;
    var allow = keys || BELT_LANDMARK_KEYS;
    var out = [];
    BODY_LANDMARKS.forEach(function (lm) {
      if (allow.indexOf(lm.k) < 0) return;
      var h = body[lm.k];
      if (!isFinite(h)) return;
      var s = beltStretch(reach, h);
      if (s == null) return;
      var strain = effRest ? (s / effRest) : 0;
      out.push({
        k: lm.k, label: lm.l, heightIn: h, stretchIn: s, strain: strain,
        belowRated: strain < LOAD_MODEL.STRAIN_AT_RATED_MIN,
        aboveRated: strain > LOAD_MODEL.STRAIN_AT_RATED_MAX
      });
    });
    return out;
  }

  /* Which landmark a BELT determines, keyed `brand|name`.

     Greg's ruling 2026-08-03, from doing the lift rather than from the model:
     the attachment landmark is a property of the BELT, not a free per-exercise
     choice. The picker used to default to nothing, so a field with exactly one
     right answer sat blank and the exercise stamped RATED -- nothing was
     mis-measured, nothing was mis-modelled, a required input was simply never
     supplied and no code noticed.

       fixed:true    structurally determined; no other gear can move it. The X3
                     hangs a bar off the belt with one leg in front of it and one
                     behind, so on the ascent the bar meets the hamstring and
                     stops there.
       fixed:false   true only when the band runs STRAIGHT from plate to belt. A
                     rope or handle in the path hangs the attachment lower by an
                     adjustable amount no landmark describes, so the default is
                     WITHDRAWN and the user types a CUSTOM height instead. */
  var BELT_ATTACH_DEFAULT = {
    "X3 Bar|Squat Belt (Medium)": { landmark: "midThighHeightIn", fixed: true },
    "Harambe|Split Squat Belt":   { landmark: "hipHeightIn",      fixed: false }
  };
  /* Gear that sits INLINE between the band and the belt, hanging the attachment
     lower than the belt itself by an adjustable amount.

     CURATED, keyed brand|name, deliberately NOT inferred. Two heuristics were
     tried and both were wrong inside a day:

       `type` in [handle, anchor]   Every rope in GEAR_SEED is typed "other", so
                                    the Harambe hip default survived the exact
                                    gear that invalidates it.
       positive `seriesIn`          Greg's correction 2026-08-03: an ANCHOR
                                    carries a series length but sits at the
                                    band's FIXED end, not between band and belt
                                    -- the RBT Band Utility Strap is an anchor
                                    and was being flagged -- and you do not hold
                                    a HANDLE in a belt setup at all.

     No property of a gear item says "this hangs below a belt". It is a fact
     about how the item is USED, so it is written down per item rather than
     guessed from a field that happens to correlate.

     The failure mode of an omission is mild and visible: a default that stays
     HIP when it should have been withdrawn, shown on screen as a landmark the
     user can see and change. That is why a curated list is acceptable here and
     would not be in the load arithmetic. */
  var BELT_EXTENDERS = {
    "Harambe|Black Ropes":   true,
    "Harambe|Yellow Ropes":  true,
    "Harambe|White Ropes":   true,
    "Harambe|Blue Ropes":    true,
    /* heavydutybar.com/collections/accessories - a pair; usable with the belt,
       a bar, handles or a footplate, and in combination. Greg's, added
       2026-08-03. Its own seriesIn is not recorded yet, and is not needed to
       classify it: whether an item extends the belt path and how long it is are
       separate facts. */
    "HeavyDutyBar|X Straps": true
  };
  function beltSlackens(g) {
    if (!g) return false;
    return BELT_EXTENDERS[(g.brand || "") + "|" + (g.name || "")] === true;
  }

  /* Where the rep ENDS on a plate rig, keyed by EXERCISE id.

     BELT_ATTACH_DEFAULT keys off the belt because the landmark is a property of
     the belt. This keys off the exercise, because with a bar or handles it is
     the movement pattern that decides where the hands finish.

     Greg, 2026-08-06: for a deadlift and a Romanian deadlift the point of
     maximum stretch sits between MID-THIGH and HIP, closer to mid-thigh, one
     third of the way up. 117 and 119 share that endpoint.
     SUPERSEDED 2026-08-14: Greg corrected this to MID-THIGH itself while
     reporting the exercise-37 ATTACH AT bug -- the band is between the ankle
     and mid-calf at the bottom of an RDL and at mid-thigh at the top, and
     attachHeightIn is the top of the rep. All five hinge entries are `at`
     now. The 2026-08-06 reasoning is kept because it is the record of what
     the table meant for the eight days it was live.

     201 is the same hinge plus a shrug. `plusIn` is the height the HANDS rise
     -- 1.5in, confirmed directly. Greg also said the shrug "effectively adds
     3in", and that is the LOOP PATH, not this field: beltReach already halves
     for the two strands, so a 1.5in rise produces 3in of path on its own.
     Putting 3 here would double the real change. Same class as the belt defect
     that started this work, where a 40in waist circumference was consumed as an
     inline length.

     An exercise ABSENT from this table gets NO default and the height stays
     blank. A wrong default is silent -- it yields a plausible number instead of
     a degradation -- so nothing here is guessed. */
  var PLATE_GRIP_DEFAULT = {
    /* THE HINGE FAMILY. These five sat {from: midThigh, to: hip, frac: 1/3}
       from 2026-08-06 until 2026-08-14 -- 30.83in on Greg's measurements. He
       corrected it while reporting the exercise-37 ATTACH AT bug: on a band
       RDL the band is loaded somewhere between the ankle and mid-calf at the
       BOTTOM (which is beltReach, and the model computes it), and "as you
       unhinge to perform the lift the band is mid-thigh". attachHeightIn is
       the TOP of the rep, so mid-thigh is the answer.

       One movement pattern, so one rule rather than an exception for 37.
       `at` rather than a degenerate frac:0 between two copies of one field,
       for the same reason the racked squats use it: writing a single
       termination as an interpolation is a lie about the movement. It also
       means these five now need ONE measured landmark instead of two -- an
       unmeasured hip no longer withholds the default. */
    37:  { at: "midThighHeightIn" },              // Band Romanian Deadlift
    117: { at: "midThighHeightIn" },              // Romanian Deadlift (RDL)
    119: { at: "midThighHeightIn" },              // Stiff-Leg Deadlift
    185: { at: "midThighHeightIn" },              // Band Deadlift
    /* plusIn is the height the HANDS rise, NOT the loop path. beltReach
       already halves for the two strands, so 3 here would double the real
       change -- the same failure class as the belt bug, where a 40in waist
       circumference was consumed as an inline extension. */
    201: { at: "midThighHeightIn", plusIn: 1.5 }, // Band Deadlift + Shrug
    /* THE SHRUG, on its own. Greg, 2026-08-14: "you're standing upright and
       holding the bar with your arms straight down (wherever that happens to
       be on the individual), and all you're doing is shrugging your shoulders
       up -- about 1 1/2 to 2 inches."

       So the base is HANDS AT REST, not a leg landmark. Mid-thigh is where
       Greg's hands happen to hang and would have been right for him by
       coincidence of arm length -- a proxy, and a wrong default is SILENT,
       which is the failure this whole model exists to prevent. handsAtRestIn
       is a real measurement instead: floor to the hands, standing, arms
       straight down.

       plusIn 1.5 is the height the HANDS rise, exactly as on 201 -- beltReach
       already halves for the two strands, so 3 here would double the real
       change. */
    41:  { at: "handsAtRestIn", plusIn: 1.5 },     // Band Shrug with Hold
    /* The RACKED-SQUAT family, added 2026-08-10. The bar rides on the
       shoulders for the whole rep, so the band's top end at the hardest point
       is mid-shoulder -- one landmark, not an interpolation, hence `at`.
       Confirmed by Greg for exactly these four. 114 Box Squat was offered and
       NOT taken; nothing is guessed for an exercise absent from this table. */
    97:  { at: "shoulderHeightIn" },   // Band Squat
    98:  { at: "shoulderHeightIn" },   // Front Squat (Band)
    101: { at: "shoulderHeightIn" },   // Narrow-Stance Band Squat
    113: { at: "shoulderHeightIn" },   // Cyclist Squat (Heels Elevated)
    /* THE STANDING-CURL family, added 2026-09-07. Greg reported 131 Hammer
       Curl: the top of the rep is the shoulder, the picker was not even
       offering that landmark (see attachLandmarkKeys, inverted the same day),
       and with no default the height sat blank and the set stamped RATED.

       The SAME `shoulderHeightIn` the racked squats read -- MID-shoulder, not
       the top of the shoulder. A curl and a front squat terminate at the same
       height for different reasons: the squat because the bar rides there all
       rep, the curl because that is where the hands finish.

       SEVEN exercises terminate at the shoulder: SIX named by Greg 2026-09-07,
       plus 138 Zottman confirmed the same day on a second pass. */
    129: { at: "shoulderHeightIn" },   // Standing Bicep Curl
    130: { at: "shoulderHeightIn" },   // Alternating Curl
    131: { at: "shoulderHeightIn" },   // Hammer Curl
    132: { at: "shoulderHeightIn" },   // Alternating Hammer Curl
    134: { at: "shoulderHeightIn" },   // Reverse Curl
    138: { at: "shoulderHeightIn" },   // Zottman Curl
    142: { at: "shoulderHeightIn" },   // Supinated Straight-Bar Curl
    /* TWO finish HALFWAY BETWEEN CHEST AND SHOULDER -- Greg, 2026-09-07, for
       both. This is the first use of the interpolating {from,to,frac} shape
       outside the hinge family, and the reason chestHeightIn exists at all:
       there was no landmark between the hip and the shoulder, so "halfway to
       the chest" was not expressible and the only candidates were the shoulder
       (too high) or nothing.

       frac 0.5 reads FROM chest TO shoulder, so it needs BOTH measured. An
       unmeasured chest withholds the default rather than falling back to the
       shoulder -- the usual rule: a missing input degrades visibly instead of
       substituting a plausible wrong one. */
    140: { from: "chestHeightIn", to: "shoulderHeightIn", frac: 0.5 }, // Waiter's Curl
    141: { from: "chestHeightIn", to: "shoulderHeightIn", frac: 0.5 }, // Cross-Body Curl
    /* AT the chest, not between it and anything -- Greg, 2026-09-07, once the
       measurement existed to say it with. The elbows drive BACK and the bar
       drags up the torso, so the hands finish at mid-chest and stop.

       This is the FIRST rule to terminate exactly at chestHeightIn, and that
       fact moved the landmark into the picker: CHEST was a table input only
       while nothing ended there (the handsAtRestIn rule -- offering a button
       nothing terminates at would always be a little wrong). A drag curl ends
       there exactly, so withholding the button would reproduce the original
       2026-09-07 defect one landmark down: a default the picker cannot
       express, unfixable by hand once cleared. */
    135: { at: "chestHeightIn" },       // Drag Curl

    /* ── ADDED 2026-09-17, after Greg reported six exercises being asked for a
       HIGHEST POINT the question could not answer. The row's gate never
       consulted the exercise beyond the press list, and the engine's bar
       avenue treated "a bar is present" as proof the lift ends at a floor
       landmark -- which it is not for a row, a seated row or an overhead press.
       Spec: 2026-09-17-rir-progression-and-grip-heights-design.md ───────── */

    /* THE ROWS. Greg: the band runs under the plate, up the side of the leg,
       to the bar, and stops when the bar meets the torso. The SEATED row
       stands the footplate on its side -- an orientation the plate's own
       bandPaths already declares -- so the band travel is the same as a
       bent-over row's and one measurement serves all of them.

       21 Standing Band Row is measured BENT OVER like the rest. Greg ruled
       31.75 close enough for it standing; a decision, not an oversight. */
    21:  { at: "rowTopHeightIn" },   // Standing Band Row
    22:  { at: "rowTopHeightIn" },   // Seated Band Row
    23:  { at: "rowTopHeightIn" },   // Bent-Over Band Row
    24:  { at: "rowTopHeightIn" },   // Single-Arm Band Row
    25:  { at: "rowTopHeightIn" },   // Wide-Grip Band Row
    26:  { at: "rowTopHeightIn" },   // Close-Grip Band Row
    27:  { at: "rowTopHeightIn" },   // Meadows Row

    /* THE OVERHEAD PRESSES. plusField, not plusIn: the distance past
       mid-shoulder is a fact about the LIFTER. Greg's is 16-20in depending on
       what his right shoulder allows that day; 18 is the working figure and
       the +/-2in spread is worth about 2.5 lb on his rig, well inside an error
       the fitted curve already admits to. */
    43:  { at: "shoulderHeightIn", plusField: "overheadReachIn" }, // Standing Band Overhead Press
    44:  { at: "shoulderHeightIn", plusField: "overheadReachIn" }, // Single-Arm Overhead Press
    45:  { at: "shoulderHeightIn", plusField: "overheadReachIn" }, // Arnold Press with Band
    46:  { at: "shoulderHeightIn", plusField: "overheadReachIn" }, // Push Press with Band

    /* THE Z PRESS is done sitting on the floor, so the same overhead reach is
       added to the SEATED shoulder instead. Greg measured that directly --
       21 7/8 -- rather than deriving it from (shoulder - hip) + 3, which
       predicted 22. Two inferences replaced by one tape reading. */
    236: { at: "seatedShoulderHeightIn", plusField: "overheadReachIn" }, // Z Press

    /* 133 CONCENTRATION CURL finishes at the seated shoulder -- the same
       measurement the Z press reads, for a different reason: the Z press
       because that is where the press starts, this because the torso is
       upright over the thigh and the hand finishes there. Greg reported it
       asking for a height on 2026-09-17; he had a footplate on it. The
       absence note below used to name 133 and now names only the other
       three.

       IT NEEDS A SHORT BAND, and the entry is right even though a long one
       degrades. A seated shoulder is roughly 22in off the floor, which is
       BELOW a singled 41in band's own reach on a Qdeck (26.5in) -- the band
       is already slack there and the model refuses rather than reporting a
       fabricated load. That is the physics, not a table error: the lift is
       done seated, low to the floor, so it wants a short band or a folded
       one. Worth knowing because the one-sided refusal reads "no band in
       this stack can be rigged on this footplate", which sounds like a band
       fault and is really a height fault. Flagged by the 2026-09-17
       whole-branch review. */
    133: { at: "seatedShoulderHeightIn" },  // Concentration Curl

    /* THE WRIST GROUP is NOT the press case. Greg: there IS travel, about
       3-4in, and the band's top end sits at the hand -- roughly hip height
       standing with the band under the foot or on the plate. The model wants
       the HEIGHT at the hardest point, not the travel, so the small range of
       motion does not make the question unanswerable. */
    157: { at: "hipHeightIn" },   // Wrist Curl
    158: { at: "hipHeightIn" },   // Reverse Wrist Curl
    159: { at: "hipHeightIn" },   // Radial Deviation
    160: { at: "hipHeightIn" },   // Ulnar Deviation
    161: { at: "hipHeightIn" },   // Wrist Pronation
    162: { at: "hipHeightIn" },   // Wrist Supination
    163: { at: "hipHeightIn" },   // Finger Extension
    164: { at: "hipHeightIn" },   // Grip Crush

    /* 165 IS A CURL, filed under forearms for the muscle it targets. The hands
       travel from the hip to the shoulder, exactly as on 134 Reverse Curl,
       which already reads shoulderHeightIn. Hip height would price the bottom
       of the rep and nothing else. Greg, 2026-09-17. */
    165: { at: "shoulderHeightIn" }  // Reverse Curl (Forearm Focus)

    /* STILL ABSENT, each for its own reason, all asserted in
       test_plate_geometry.cjs so adding one is a deliberate act:
         136 Incline, 137 Preacher, 143 Spider -- seated or prone, each in a
             DIFFERENT position from 133, and none of them ruled on.
         166 Band Farmer's Carry Hold -- a static hold. Nothing travels.
         139 21s -- structurally inexpressible, unchanged (see above).
         114 Box Squat -- offered to Greg 2026-08-10 and declined. */

    /* THE REST OF THE BICEPS RANGE IS ABSENT ON PURPOSE, and each absence is
       its own fact rather than one blanket "unconfirmed":

         139 21s -- STRUCTURALLY inexpressible, not merely unconfirmed. Greg,
             2026-09-07: "by design [it] starts and stops at different points
             during the exercise". The lift is three ranges in one set -- bottom
             half, top half, then full -- so there is no single top of the rep
             for attachHeightIn to be. A default here would not be a guess that
             might be wrong; it would be a category error, pricing one of three
             ranges as though it were the set. Left blank so the user picks the
             range they care about, or takes the honest RATED degradation.
         136 Incline, 137 Preacher, 143 Spider -- seated or prone (Greg
             confirmed 2026-09-07). No plate rig exists for a default to
             answer, and each sits in a DIFFERENT position from the others,
             so none of them inherits 133's answer.
             133 Concentration was the fourth name on this line until
             2026-09-17, when Greg reported it asking for a height -- he had a
             footplate on it. It now terminates at the seated shoulder, above.
             The other three are untouched: one of four turning out to have a
             plate rig says nothing about the remaining three.

       135 Drag Curl was the fifth absence until the chest landmark arrived. It
       is the case that justifies enumerating this list rather than taking the
       BICEPS id range 129-143: three different answers came out of ten standing
       curls -- shoulder, chest, and the midpoint between them -- and a range
       would have given all ten the first one. */
  };

  function plateGripDefault(exId, body) {
    if (!body) return null;
    var rule = PLATE_GRIP_DEFAULT[String(exId)];
    if (!rule) return null;
    /* The OFFSET, resolved before either shape uses it.

       plusIn is a CONSTANT and is right where the number is a fact about the
       MOVEMENT -- a shrug raises the hands about 1.5in whoever is doing it
       (41, 201). plusField names a profile field instead, for a number that is
       a fact about the LIFTER: Greg's overhead reach past mid-shoulder is 18in
       and it varies 16-20 even for him, so a constant here would be wrong for
       everybody else and silently so.

       A declared plusField that is not measured WITHHOLDS the default -- it
       never falls back to the base landmark. Pricing a standing overhead press
       at the shoulder would be 18in of stretch short and perfectly plausible
       on screen, which is the exact failure this table exists to prevent. Same
       rule the two interpolated curls already follow for their landmarks.

       A RULE CARRIES ONE OR THE OTHER, NEVER BOTH. If one ever carried both,
       plusField wins and plusIn is ignored in silence -- stated here because
       the table keeps growing and nothing enforces it. */
    var plus = 0;
    if (rule.plusField) {
      var pv = body[rule.plusField];
      if (!finitePos(pv)) return null;
      plus = pv;
    } else if (rule.plusIn) {
      plus = rule.plusIn;
    }
    if (rule.at) {
      var at = body[rule.at];
      if (!finitePos(at)) return null;
      var ha = at + plus;
      return finitePos(ha) ? ha : null;
    }
    var from = body[rule.from], to = body[rule.to];
    if (!finitePos(from) || !finitePos(to)) return null;
    var h = from + (to - from) * rule.frac + plus;
    return finitePos(h) ? h : null;
  }

  /* The same default, WITHDRAWN when something hangs inline below the grip.

     beltAttachDefault has withdrawn the Harambe HIP landmark since 2026-08-03
     whenever a BELT_EXTENDERS item is in the rig, because a rope or strap
     hangs the attachment lower by an adjustable amount no fixed landmark can
     express. The plate/grip default has exactly the same exposure and had no
     such guard: a table height that is silently wrong yields a plausible
     number instead of a degradation, which is the failure mode this whole
     model exists to remove.

     Greg's ruling 2026-08-07. Both apps' pickers and effectiveLoad call THIS,
     never plateGripDefault directly, so the engine and the seeded field can
     never disagree about whether a default applies. plateGripDefault stays
     exported: it is the pure exercise+body rule, and the tests pin it. */
  function plateGripDefaultFor(exId, body, gearIds, gearOf) {
    if (gearIds && gearIds.length && gearOf) {
      for (var i = 0; i < gearIds.length; i++) {
        if (beltSlackens(gearOf(gearIds[i]))) return null;
      }
    }
    return plateGripDefault(exId, body);
  }

  /* WHAT THE LOOP'S TOP CROSSES ON A SINGLED HANDLE RIG, keyed by EXERCISE id.

     This closes limitation 6 for the exercises listed and ONLY those.

     THE MISSING INPUT WAS NEVER THE ARITHMETIC. `beltReach` needs one number
     for the top end: a belt supplies bodyWidthIn, a bar supplies its
     attachSpanIn, and handles supplied nothing -- so effectiveLoad refused with
     "a singled band on handles is not modelled". That refusal was correct as a
     blanket rule and wrong for a whole family: the original reasoning is that
     handles "travel AWAY FROM THE BODY through the rep, so the span between
     them is not constant", which is true of a fly or a lateral raise and NOT
     true of a curl, where the hands stay at the sides for the whole rep.

     Greg, 2026-09-07: on a standing curl the band runs up both sides with a
     handle in each hand, so the loop's top crosses the BODY -- the identical
     geometric case the belt path has always modelled. Hence `at: "bodyWidthIn"`
     rather than a new measurement: nothing new to tape, and the two paths
     cannot drift because they read the same field.

     Sensitivity, measured before this was written: sweeping the span from 10in
     to 30in moves strain only 0.805 -> 1.049 on Greg's rig, every value inside
     the rated window. One inch of span costs half an inch of stretch, because
     the term is halved for the two strands. So this wants a right number, not
     a precise one -- but the 30% spread across that sweep is the same error
     class as the belt bug, which is why it is confirmed rather than assumed.

     SAME POSTURE AS PLATE_GRIP_DEFAULT: absent means REFUSE, not guess. A fly,
     a lateral raise and an upright row genuinely do change width mid-rep and
     stay refused, which is the behaviour this table preserves rather than
     overrides. The ten here are exactly the ten standing curls that resolve a
     grip default -- 139 21s is deliberately in neither table. */
  var HANDLE_TOP_SPAN = {
    129: { at: "bodyWidthIn" },   // Standing Bicep Curl
    130: { at: "bodyWidthIn" },   // Alternating Curl
    131: { at: "bodyWidthIn" },   // Hammer Curl
    132: { at: "bodyWidthIn" },   // Alternating Hammer Curl
    134: { at: "bodyWidthIn" },   // Reverse Curl
    135: { at: "bodyWidthIn" },   // Drag Curl
    138: { at: "bodyWidthIn" },   // Zottman Curl
    140: { at: "bodyWidthIn" },   // Waiter's Curl
    141: { at: "bodyWidthIn" },   // Cross-Body Curl
    142: { at: "bodyWidthIn" },   // Supinated Straight-Bar Curl

    /* ── ADDED 2026-09-17. Only the genuinely TWO-HANDED movements need an
       entry: a one-sided set has no span at all and effectiveLoad handles it
       before this table is ever consulted. That is why 24, 27, 44, 133, 163
       and the whole 157-165 wrist group are absent -- 24/27/44/133/163 are
       structurally one-sided and the wrist group defaults to sided on
       handles. On a BAR those wrist exercises read TOGETHER, and a bar
       supplies its own attachSpanIn, so there is no gap there either. */
    21:  { at: "bodyWidthIn" },     // Standing Band Row
    22:  { at: "bodyWidthIn" },     // Seated Band Row
    23:  { at: "bodyWidthIn" },     // Bent-Over Band Row
    25:  { at: "bodyWidthIn" },     // Wide-Grip Band Row
    26:  { at: "bodyWidthIn" },     // Close-Grip Band Row

    /* SHOULDER width, not body width: the hands NARROW as they travel
       overhead, so the loop's top crosses the shoulders rather than the
       waist. The field already exists -- it arrived with the press model on
       2026-09-14 as the ordinary press hand span. */
    43:  { at: "shoulderWidthIn" }, // Standing Band Overhead Press
    45:  { at: "shoulderWidthIn" }, // Arnold Press with Band
    46:  { at: "shoulderWidthIn" }, // Push Press with Band
    236: { at: "shoulderWidthIn" }  // Z Press
  };

  /* The span for one exercise, or null when this rig is still not modelled.

     Returns null two different ways ON PURPOSE, and the caller tells them apart
     so the user is never sent to re-measure something that was fine:
       exercise absent   -> the rig genuinely is not modelled (unchanged)
       field unmeasured  -> the rig IS modelled, an input is missing
     `has` exists for exactly that, because a null return cannot carry a reason. */
  function handleTopSpan(exId, body) {
    if (!body) return null;
    var rule = HANDLE_TOP_SPAN[String(exId)];
    if (!rule) return null;
    var v = body[rule.at];
    return finitePos(v) ? v : null;
  }
  function handleTopSpanKnown(exId) {
    return HANDLE_TOP_SPAN[String(exId)] != null;
  }

  /* ── THE PICKER'S TOP SPAN ─────────────────────────────────────────────
     Added 2026-09-17, after the whole-branch review.

     `effectiveLoad` reads the span term per SET, because `side` is a per-set
     field. The HIGHEST POINT picker draws ONE row of buttons for the whole
     exercise and so needs ONE answer, and until now it simply handed
     `plateTopSpan().spanIn` to `beltReach` -- which refills a null from
     `bodyWidthIn`. On a one-sided set the engine uses 0 instead, and on
     Greg's own rig (Qdeck, 41in Serious Steel Red, singled, bodyWidthIn
     17.25) the two disagreed by 8.625in of REACH: every stretch figure on
     every button was out by that much, every `!` / `^` rated-span marker was
     computed off the wrong strain, and the picker OFFERED a KNEE landmark
     the engine then refused with a message that blames the band.

     That is the THIRD time the picker and the engine have priced the same
     rig differently (2026-08-14, 2026-09-07, now). So the arithmetic moves
     here, where one function answers for both, rather than being mirrored a
     third time in two apps.

     `null` means "not supplied, fall back" and is returned in exactly two
     kinds of case: where the engine also ignores the term (doubled, or a
     belt at the top), and where the engine REFUSES outright. In a refusal
     the load degrades to RATED and no picker figure describes anything the
     engine computed, so the old body-width fallback is left alone there. */
  function setsOneSided(sets) {
    var arr = sets || [], i, s;
    if (!arr.length) return false;
    for (i = 0; i < arr.length; i++) {
      s = arr[i] || {};
      /* EVERY row must carry a side. A card with one bilateral row still has
         a set whose two hands hold the two strands apart, and that wider
         span -- the one the picker already drew -- is the honest one to show
         for a row of buttons that has to serve both. */
      if (s.side !== "L" && s.side !== "R") return false;
    }
    return true;
  }

  function attachTopSpan(exId, top, body, doubled, oneSided) {
    if (doubled) return null;              /* the top end is the FOLD */
    if (!top) return null;
    if (top.kind === "belt") return null;  /* the belt rule owns the width */
    if (top.kind === "bar") {
      /* NOT side-dependent, and this is the branch it is easy to get wrong:
         a bar is rigid, so a singled band is hooked at two points ACROSS it
         whether one hand or two are on it. The engine does not consult
         `side` here either. */
      return finitePos(top.spanIn) ? top.spanIn : null;
    }
    if (top.kind === "handles") {
      if (oneSided) return 0;
      return handleTopSpanKnown(exId) ? handleTopSpan(exId, body) : null;
    }
    /* Nothing recorded at the top end. One hand converges both strands, so
       the term is a real 0; bilateral, the engine refuses. */
    return oneSided ? 0 : null;
  }

  /* ── THE PRESS BAND PATH ───────────────────────────────────────────────
     A chest press ends at full arm extension, not at a height above the
     floor. Greg reported exercise 3 asking for a HIGHEST POINT on
     2026-09-14; the row's only gate was "a footplate is present" and it
     never consulted the exercise.

     The geometry is beltReach's, with three terms supplied differently:
     what pins the band, what spans the top, and how far the top travels.
     See docs/superpowers/specs/2026-09-14-press-band-path-design.md.

     `strands: 1` is exercise 5 ALONE and it is not a detail. Every other
     press has two strands travelling, which is why reach divides by two.
     With one strand the division is wrong and the PINNED strand's length
     becomes a term nothing else needs.

     ABSENT MEANS REFUSE. 16 Band Squeeze Press, the flies and 13 Pullover
     sweep the arms in an arc, so the hand span moves through the rep and
     the model has no term for it -- the same exclusion HANDLE_TOP_SPAN
     already makes. The overhead presses 43-46 are simply out of scope and
     nothing is guessed for them. */
  /* `bench` MEANS FLAT and is priced from benchPadHeightIn exactly as it
     always was. `bench_angled` is priced from a TAPED STRAIGHT-LINE BAND RUN
     and refuses without one.

     WHY A TAPED LINE AND NOT AN ANGLE. pressTerms builds travel as a VERTICAL
     sum, which is the band's real run only while the bench is flat. Angle the
     back and the shoulders rise while the press direction tilts, so the run
     becomes a diagonal the sum understates -- understating stretch, and so
     understating load, which is the direction this model already errs in.
     One tape of the finished line absorbs the back angle, the shoulder rise,
     the press direction and the horizontal offset from plate to hands, and
     needs no field, table or assumption for any of them. Same ruling as
     `consumedIn` being THE WHOLE PATH on a footplate (2026-08-14) and
     `torsoWidthIn` being a PATH rather than a chord (2026-09-24). Both of
     those were settled after building a figure out of parts went wrong.

     THE LIST CAN GROW, which is why pressSetup is a stable STRING and never
     an index. Greg's bench has EIGHT settings and SETTING 1 IS FLAT; the
     20-degree decline is not one of them and has no taped line, so it must be
     logged as bench_angled and will refuse until one exists. */
  var PRESS_SETUPS_ALL  = ["body", "plate", "bench", "bench_angled"];
  var PRESS_SETUPS_BODY = ["body"];
  var PRESS_SETUP_LABELS = {
    body:         "BAND AROUND THE BODY",
    plate:        "LYING ON THE FOOTPLATE",
    bench:        "BENCH ON THE FOOTPLATE",
    bench_angled: "BENCH ON THE FOOTPLATE, ANGLED"
  };
  var PRESS_EXERCISES = {
    1:  { setups: PRESS_SETUPS_ALL,  span: "shoulderWidthIn", strands: 2 },
    2:  { setups: PRESS_SETUPS_ALL,  span: "shoulderWidthIn", strands: 2 },
    3:  { setups: PRESS_SETUPS_ALL,  span: "shoulderWidthIn", strands: 2 },
    4:  { setups: PRESS_SETUPS_ALL,  span: "shoulderWidthIn", strands: 2 },
    5:  { setups: PRESS_SETUPS_ALL,  span: null,              strands: 1,
          pinned: "singleArmHoldIn" },
    6:  { setups: PRESS_SETUPS_BODY, span: "shoulderWidthIn", strands: 2 },
    7:  { setups: PRESS_SETUPS_BODY, span: "shoulderWidthIn", strands: 2 },
    8:  { setups: PRESS_SETUPS_BODY, span: "shoulderWidthIn", strands: 2 },
    14: { setups: PRESS_SETUPS_ALL,  span: "closeGripSpanIn", strands: 2 },
    /* No wideGripSpanIn field exists. A wide-grip press always carries a
       bar, so the span is the bar's attachSpanIn and a hand measurement
       would never be read (Greg, 2026-09-14). With no bar it REFUSES --
       shoulder width is not a wide grip, and a plausible wrong number is
       worse than a refusal that names itself. */
    15: { setups: PRESS_SETUPS_ALL,  span: null,              strands: 2,
          barOnly: true },
    18: { setups: PRESS_SETUPS_BODY, span: "shoulderWidthIn", strands: 2 },
    19: { setups: PRESS_SETUPS_ALL,  span: "shoulderWidthIn", strands: 2 },
    20: { setups: PRESS_SETUPS_ALL,  span: "shoulderWidthIn", strands: 2 }
  };

  function pressExercise(exId) {
    return PRESS_EXERCISES[String(exId)] || null;
  }
  function pressSetupOptions(exId) {
    var rule = pressExercise(exId);
    if (!rule) return [];
    return rule.setups.map(function (k) {
      return { k: k, l: PRESS_SETUP_LABELS[k] };
    });
  }
  /* The ONE reader both the picker and effectiveLoad consult, so they can
     never disagree about whether this exercise has a floor height. Two
     readers of one fact is the 2026-08-14 defect and the 2026-09-07 one. */
  /* Fill an EMPTY press setup for each id, from the gear that id carries:
     no footplate means the band wraps the body, a footplate means the lifter
     is on it. A BENCH is never seeded -- that is a fact about the room, not
     about the gear list.

     NEVER OVERWRITES. A value already present is a choice the user made, or
     one restored from a draft or a saved entry, and must survive. Returns the
     SAME object when nothing was added, so a functional setState is a no-op
     and this cannot loop.

     CALL IT WITH THE GEAR MAP THE CALLER IS ABOUT TO SET, NOT WITH GEAR READ
     FROM STATE. An effect reading the gear state runs one render too early --
     the load effect has only QUEUED its update, so the closure still holds the
     previous, empty map and every press seeds "body" even with a footplate in
     the draft. It never self-corrects, because this function does not
     overwrite. Measured in a browser 2026-09-15; both the too-early read and
     the child-effect version before it produced exactly that. */
  function seedPressSetups(prev, ids, gearMap, gearOf) {
    var base = prev || {};
    var next = null;
    (ids || []).forEach(function (rawId) {
      var id = String(rawId);
      if (base[id]) return;
      if (pressSetupOptions(id).length < 2) return;
      var picked = (gearMap || {})[id] || [];
      var k = beltPlateOf(picked, gearOf) ? "plate" : "body";
      if (!next) next = shallowCopy(base);
      next[id] = k;
    });
    return next || base;
  }

  function shallowCopy(o) {
    var out = {}, k;
    for (k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k]; }
    return out;
  }

  function attachRowApplies(exId) {
    return pressExercise(exId) == null;
  }

  /* THE AVENUE CHECK -- is there any known way to price a floor/grip height
     for this rig at all? Shared by attachRowShown below and by
     effectiveLoad's knownAttach, so the two can never derive different
     answers. Deliberately body-independent on its own terms: a missing
     `body` only reaches this through plateGripDefaultFor, which already
     returns null with none supplied, exactly as it always did. Kept
     unexported -- effectiveLoad calls it directly so a caller with no body
     measurements can still enter the branch below and get the named
     degradation ("...body measurements not set") instead of silently
     falling through to the reference-strain path. */
  function attachAvenueKnown(exId, gearIds, gearOf, body) {
    if (!attachRowApplies(exId)) return false;
    if (!gearIds || !gearIds.length || !gearOf) return false;
    if (!beltPlateOf(gearIds, gearOf)) return false;
    if (beltBeltPresent(gearIds, gearOf)) return true;
    if (plateGripDefaultFor(exId, body, gearIds, gearOf) != null) return true;
    return plateTopSpan(gearIds, gearOf).kind === "bar";
  }

  /* DOES THE PICKER HAVE A QUESTION WORTH ASKING? The same condition
     effectiveLoad's knownAttach gate applies, exported so both apps' pickers
     read it instead of re-deriving a looser one.

     Until 2026-09-17 the picker asked whenever the exercise was not a press
     and a footplate was in the rig -- and the engine then DISCARDED the answer
     for any rig with no belt, no PLATE_GRIP_DEFAULT entry and no bar. Measured
     on exercise 23 with a Qdeck and handles, Serious Steel Red singled: 33.2 lb
     at h=null, h=40 and h=20 alike. The user typed a number into a field that
     could not reach the arithmetic.

     Two readers of one fact is the 2026-08-14 and 2026-09-07 defect class.
     This is the third instance and the last one in this row.

     NOTE the deliberate asymmetry with effectiveLoad: this takes `body` only
     to refuse when nothing is measured, because the picker has a separate
     message for that case. It does NOT repeat effectiveLoad's per-field
     degradations -- those produce a named RATED result the user can read, and
     hiding the row would hide the reason. effectiveLoad's own knownAttach
     calls attachAvenueKnown directly rather than this wrapper, precisely so
     the `!body` refusal here never suppresses that named degradation. */
  function attachRowShown(exId, gearIds, gearOf, body) {
    if (!body) return false;
    return attachAvenueKnown(exId, gearIds, gearOf, body);
  }

  var PRESS_FIELD_LABELS = {
    shoulderWidthIn:  "shoulder width",
    /* "the back wrap", not "torso width": the field is consumed as the band's
       PATH across the back, and a refusal that names a WIDTH sent Greg to
       measure a straight line across (16.25), then a full chest circumference
       (43.75), before the tape that the arithmetic actually wants -- armpit,
       round the back, to armpit -- which is 24.5. The key stays
       `torsoWidthIn`: a profile field is referenced by name forever and
       renaming it orphans every stored value, the band-id stability rule
       through a different door. Only what the user READS changes. */
    torsoWidthIn:     "the back wrap (armpit to armpit, around the back)",
    chestThicknessIn: "chest depth",
    pressReachIn:     "press reach",
    closeGripSpanIn:  "close grip span",
    singleArmHoldIn:  "single-arm hold"
  };

  /* The taped band runs for one bench's stamped settings, numbered 1..n AS
     STAMPED, so the number on screen is the number on the bench. Greg's
     Yoleo has EIGHT and SETTING 1 IS FLAT.

     ON THE PROFILE, NOT ON THE BENCH ITEM. These describe one bench PLUS one
     plate band path PLUS one top end PLUS one body, and only the profile
     holds all four. Putting them in GEAR_DIMS under the bench would repeat
     the hookOffsetIn misfiling of 2026-09-25, where two ROPE readings sat on
     two BARS because the hardware looked like the obvious home for them.

     A CONVENIENCE, NOT A CLAIM. These fill the typed pressTravel field; the
     typed INCHES are the only thing stored, and nothing on the log entry
     records which button was tapped. An INDEX on a log entry would silently
     repoint if the array were ever re-taped -- the band-id stability rule
     through a different door, and why bandPaths keys are stable strings.

     `n` IS THE ARRAY INDEX PLUS ONE, so the array order IS the numbering
     printed on the bench. Keep it in setting order, FLAT FIRST. The X Straps
     shipped with their seven readings reversed for exactly this reason and
     every button named the position at the opposite end.

     A DROPPED entry does not renumber its successors, which is why the loop
     reads `i` rather than pushing a running counter: a half-typed array must
     offer FEWER buttons, never buttons pointing at the wrong setting.

     The property is `inches`, not `in`. `in` is a reserved word, legal as an
     unquoted property name in ES5 and a needless hazard in a file that is
     inlined into two other places.

     ONE LIST PER PROFILE, SO IT DESCRIBES ONE BENCH -- a KNOWN LIMITATION, left
     written down rather than solved (Greg's call, 2026-11-19: "leave the
     limitation written down"). If a second bench is owned, tapping rung 3 on
     the new one fills the FIRST bench's inches. The RUNG itself is still
     recorded correctly; only the inches would be wrong, and only on a band
     press, and only on the second bench.

     Keying the runs per gear item is a profile-field migration for a bench
     nobody owns yet. The rung COUNT is already per-item (`benchRungs` in
     GEAR_DIMS), which is the half that bites on day one: a new bench with its
     own rung count and no tape at all still records a rung. See
     TODO_open_items.md and
     docs/superpowers/specs/2026-11-19-bench-rung-design.md. */
  function benchTravelOptions(body) {
    var arr = body && body.benchTravelOptionsIn;
    if (!Array.isArray(arr)) return [];
    var out = [];
    arr.forEach(function (v, i) {
      if (finitePos(v)) out.push({ n: i + 1, inches: v });
    });
    return out;
  }

  /* THE RUNGS THIS BENCH OFFERS, and the ONE reader both apps and the guard
     call. Added 2026-11-19. Greg: "when using the yoleo bench press i should be
     able to specify which rung on the angle of the bench adjustment i'm using."

     TWO RULES, ANSWERING TWO DIFFERENT DECISIONS, and neither replaces the
     other:

       the bench's own `benchRungs`  ->  a FUTURE bench, his or Mike's or
                                         Daniel's, has its own number of rungs
                                         and may have NO tape at all
       the count of TAPED RUNS       ->  Greg's eight taped figures ARE his eight
                                         rungs, one to one, so he gets the right
                                         list today with nothing to do

     THE HARDWARE IS THE AUTHORITY ON HOW MANY RUNGS EXIST. A declared count
     SMALLER than the tape truncates it: the extra readings describe a bench
     this is not. A count LARGER than the tape offers the extra rungs carrying
     `inches: null` -- a rung you have not taped is still a rung you can sit at,
     which is the whole dumbbell case.

     WITH NEITHER IT REFUSES AND NAMES THE MISSING INPUT. An empty list returned
     silently would leave a row that does nothing, and blaming the wrong input
     is how someone re-measures a figure that was fine.

     `finitePos` ON THE DECLARED COUNT, never isFinite: a count that came back
     from an import as the STRING "8" must fall back to the tape rather than
     drive the row. Pinned directly in test_bench_rung.cjs, because the obvious
     mutation of this guard changes no other outcome.

     ONE SHAPE, ALWAYS -- `rungs`, `source` and `reason` are present on every
     return, so no caller tests for undefined. */
  function benchRungList(benchItem, body) {
    /* NO BENCH AT ALL REFUSES, even when taped runs exist. A bench that is
       present but unmeasured falls back to the tape -- that is Greg's case and
       assertion 2 pins it -- but handing back eight rungs for a bench that is
       not in the rig would be a confident answer about nothing, and the taped
       runs describe a bench rather than being evidence one is present. The
       row never renders without one anyway (pressBenchOf gates it), so this
       is the contract rather than a live path. An earlier draft fell through
       to the tape here and the suite caught it. */
    if (!benchItem) {
      return { rungs: [], source: "none",
               reason: "no bench is recorded for this exercise" };
    }
    var taped = benchTravelOptions(body);
    var dims = resolveGearDims(benchItem);
    var declared = dims ? dims.benchRungs : null;
    var counted = finitePos(declared);
    var n = counted ? Math.round(declared) : taped.length;
    if (!n) {
      return { rungs: [], source: "none",
               reason: "set the number of settings on this bench in GEAR" };
    }
    var inchesByRung = {};
    taped.forEach(function (o) { inchesByRung[o.n] = o.inches; });
    var out = [];
    for (var i = 1; i <= n; i++) {
      out.push({ n: i,
                 inches: finitePos(inchesByRung[i]) ? inchesByRung[i] : null });
    }
    return { rungs: out, source: counted ? "count" : "taped", reason: null };
  }

  /* THE GUARD, and it is ONE comparison on purpose -- the same shape
     `gearOpeningSeriesIn` uses for a strap position. A strict `===` against the
     rungs actually offered refuses, with no separate checks to keep in step:
     the "3" an import hands back, a fractional 3.5, a 0 (rungs are 1-based, so
     0 is never valid), a rung past the end of THIS bench, and null, undefined
     and NaN. NOT isFinite -- isFinite("3") is true. */
  function benchRungValid(n, rungs) {
    if (!rungs) return false;
    for (var i = 0; i < rungs.length; i++) {
      if (rungs[i].n === n) return true;
    }
    return false;
  }

  /* What spans the top. A bar WINS: the band ends on the bar's hook points,
     not in the palms, so the grip is irrelevant whenever one is in the rig
     (Greg, 2026-09-14). Only with no bar does the exercise's own hand span
     apply. Returns spanIn null with a basis naming the reason, never a
     substituted number. */
  function pressSpan(exId, body, gearIds, gearOf) {
    var rule = pressExercise(exId);
    if (!rule) return { spanIn: null, basis: "not a press" };
    if (rule.strands === 1) return { spanIn: 0, basis: "one strand: nothing spans the top" };
    var top = plateTopSpan(gearIds, gearOf);
    if (top.kind === "bar") {
      if (finitePos(top.spanIn)) return { spanIn: top.spanIn, basis: "the bar's attach span" };
      return { spanIn: null, basis: "press setup: this bar's attach span is not measured" };
    }
    if (rule.barOnly) {
      return { spanIn: null,
               basis: "press setup: a wide grip with no bar is not modelled" };
    }
    if (!body) return { spanIn: null, basis: "press setup: body measurements not set" };
    var v = body[rule.span];
    if (!finitePos(v)) {
      return { spanIn: null,
               basis: "press setup: " + PRESS_FIELD_LABELS[rule.span] + " not measured" };
    }
    return { spanIn: v, basis: "the hand span" };
  }


  /* What pins the band, and how far the top travels. Either may be null,
     and the basis names the SPECIFIC field that is missing -- blaming the
     wrong input is how someone re-measures a band that was fine. */
  function pressTerms(exId, setupK, body, plateDims, bandPath, benchDims,
                      travelOverrideIn) {
    var rule = pressExercise(exId);
    var out = { consumedIn: null, travelIn: null,
                strands: rule ? rule.strands : 2, basis: "" };
    if (!rule) { out.basis = "not a press"; return out; }
    if (!body) { out.basis = "press setup: body measurements not set"; return out; }

    /* consumed */
    if (setupK === "body") {
      if (!finitePos(body.torsoWidthIn)) {
        out.basis = "press setup: " + PRESS_FIELD_LABELS.torsoWidthIn + " not measured";
        return out;
      }
      out.consumedIn = body.torsoWidthIn;
    } else {
      if (!plateDims) { out.basis = "press setup: no footplate in this rig"; return out; }
      if (!bandPath || !finitePos(bandPath.consumedIn)) {
        out.basis = "press setup: this footplate does not offer the recorded band path";
        return out;
      }
      out.consumedIn = bandPath.consumedIn;
    }

    /* travel */
    /* A TAPED LINE WINS ON EVERY SETUP. It is placed ABOVE the chest-depth
       and press-reach guards deliberately: with a measured run in hand those
       two fields are not inputs at all, so refusing for want of them would
       refuse a rig this model can describe exactly.

       finitePos, NOT isFinite: isFinite(null), isFinite("") and
       isFinite("55") are all true, which is how an empty input box and an
       imported string have twice passed for a measurement here. */
    if (finitePos(travelOverrideIn)) {
      out.travelIn = travelOverrideIn;
      out.basis = "press geometry, on your measured band run";
      return out;
    }
    /* An angled bench has no computable travel. The vertical sum below
       describes a FLAT bench and nothing else, so returning it here would be
       a plausible, confident, silent wrong number -- the exact failure this
       model exists to remove. Task 2 lets a taped run satisfy this (above).
       This check must run BEFORE the chestThicknessIn / pressReachIn guards
       below: for bench_angled those two body fields are not inputs to this
       setup at all, so letting either guard fire first blames a measurement
       that has nothing to do with the actual missing input -- the
       wrong-field-blame failure this model exists to prevent. */
    if (setupK === "bench_angled") {
      out.basis = "press setup: no measured band run recorded for this bench angle";
      out.consumedIn = null; return out;
    }
    /* A FLAT BENCH PREFERS THE TAPED SETTING-1 RUN to the vertical sum.
       Greg's ruling 2026-11-04, and THE FLAT BUTTON ONLY -- `bench_angled` is
       deliberately untouched above and still requires an explicit run, because
       naming which setting you used is the whole point of that setup. A
       setting-1 tape must never satisfy an angled press; that is asserted.

       WHY THE TAPE WINS OVER THE PAD HEIGHT when both exist. The run is a
       DIRECT measurement of the quantity this function returns, while the pad
       route SUMS THREE separate measurements to reach the same line. One tape
       of the finished line beating a figure built out of parts is this model's
       standing ruling -- the same one that made `consumedIn` the WHOLE
       footplate path (2026-08-14) and `torsoWidthIn` a PATH rather than a
       chord (2026-09-24), both settled after building a figure out of parts
       went wrong. On Greg's own numbers the two agree to the decimal: chest
       depth 10 + press reach 22.25 + pad 17.25 = 49.5, which IS his setting-1
       tape. A disagreement therefore means one of those four inputs is wrong,
       and the single direct reading is the one to trust.

       IT SITS ABOVE THE chestThicknessIn / pressReachIn GUARDS for exactly the
       reason the override above gives: with a measured run in hand neither
       field is an input to this setup, so refusing for want of them would
       blame a measurement that has nothing to do with the result.

       THE SETTING WHOSE `n` IS 1, never the first option RETURNED.
       benchTravelOptions numbers by ARRAY INDEX and skips blank slots while
       keeping that numbering, so a bench with slot 1 empty and slot 2 filled
       returns an option numbered 2 first -- and that one is not flat. Reading
       [0] would price a flat press off an angled run, silently. */
    if (setupK === "bench") {
      var flatRun = null;
      benchTravelOptions(body).forEach(function (o) {
        if (o.n === 1) flatRun = o.inches;
      });
      if (finitePos(flatRun)) {
        out.travelIn = flatRun;
        out.basis = "press geometry, on your taped band run for bench setting 1 (flat)";
        return out;
      }
    }
    if (!finitePos(body.chestThicknessIn)) {
      out.basis = "press setup: " + PRESS_FIELD_LABELS.chestThicknessIn + " not measured";
      out.consumedIn = null; return out;
    }
    if (!finitePos(body.pressReachIn)) {
      out.basis = "press setup: " + PRESS_FIELD_LABELS.pressReachIn + " not measured";
      out.consumedIn = null; return out;
    }
    var travel = body.chestThicknessIn + body.pressReachIn;
    if (setupK === "bench") {
      var pad = benchDims ? benchDims.benchPadHeightIn : null;
      if (!finitePos(pad)) {
        out.basis = "press setup: the bench pad height is not measured, and "
                  + "no band run is taped for bench setting 1";
        out.consumedIn = null; return out;
      }
      travel += pad;
    }
    out.travelIn = travel;
    out.basis = "press geometry";
    return out;
  }

  /* The band's own top at zero stretch. Two strands divide by two, exactly
     as beltReach does. ONE strand does not, and instead subtracts the
     length of the strand that never moves. */
  function pressReach(band, geom, exId, setupK, doubled, body, gearIds, gearOf,
                      plateDims, bandPath, benchDims, travelOverrideIn) {
    var rule = pressExercise(exId);
    if (!rule || !band || !body) return null;
    var rest = (geom && isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
      ? geom.restLengthIn : (band.lengthIn || 0);
    if (!rest) return null;
    var d = doubled ? 2 : 1;
    var usableC = 2 * rest / d;
    /* The override is passed through ONLY so that bench_angled resolves its
       consumedIn. This function reads consumedIn and nothing else from
       pressTerms, so the override cannot move the reach -- which is what
       keeps this whole change small, and is asserted directly. */
    var terms = pressTerms(exId, setupK, body, plateDims, bandPath, benchDims,
                           travelOverrideIn);
    if (terms.consumedIn == null) return null;

    if (rule.strands === 1) {
      var pinned = body[rule.pinned];
      if (!finitePos(pinned)) return null;
      var r1 = usableC - terms.consumedIn - pinned;
      return r1 > 0 ? r1 : null;
    }
    /* Doubled, the fold is what the hands hold, so nothing spans the top --
       the same zero beltReach already applies. */
    var span = 0;
    if (!doubled) {
      var sp = pressSpan(exId, body, gearIds, gearOf);
      if (sp.spanIn == null) return null;
      span = sp.spanIn;
    }
    var r = (usableC - terms.consumedIn - span) / 2;
    return r > 0 ? r : null;
  }

  /* The elongation. Null at or below reach: there is no stretch there, and
     reporting 0 lb as though it were a load is the failure this whole model
     replaces. */
  function pressStretch(reach, travelIn) {
    if (reach == null || !isFinite(reach)) return null;
    if (!finitePos(travelIn)) return null;
    var s = travelIn - reach;
    return s > 0 ? s : null;
  }

  /* The day the plate/grip path shipped. Stamps are frozen at save time, so a
     workout logged before this carries a number the current model would not
     produce -- exactly like era:"pre-fold", except that nothing needs
     REWRITING here, so this is derived from the entry's own date and NOTHING
     is written to the log. Strictly less machinery than migrateFoldEncoding,
     and no write path to get wrong. */
  var PLATE_GEOM_CUTOFF = "2026-08-06";

  function stampPredatesPlateGeom(dateISO, gearIds, gearOf, exId) {
    if (!dateISO || String(dateISO) >= PLATE_GEOM_CUTOFF) return false;
    /* Only rigs this work actually reprices. A belt rig took the absolute
       stretch path already, and a rig with no plate still does not. */
    if (!beltPlateOf(gearIds, gearOf)) return false;
    if (beltBeltPresent(gearIds, gearOf)) return false;
    /* Mirrors effectiveLoad's `knownAttach` gate: a plain footplate, or a
       footplate+handles rig on an exercise absent from PLATE_GRIP_DEFAULT, is
       STILL on the reference-strain path today, exactly as it was before this
       cutoff -- recomputing it gives the identical number. A footplate is
       also the ordinary elevation gear gearPathDelta has always treated it
       as (a riser under an unrelated lift), so flagging every plate-carrying
       entry would mislabel a large share of history with a reprice that
       never happens. Body measurements are deliberately NOT checked here --
       whether or not the profile currently has them, a rig with a known
       avenue is a genuinely different code path than before, even if it now
       degrades to a "body not set" RATED instead of a computed number. */
    var top = plateTopSpan(gearIds, gearOf);
    return top.kind === "bar" || PLATE_GRIP_DEFAULT[String(exId)] != null;
  }

  /* The day footplate band paths shipped. Same posture as PLATE_GEOM_CUTOFF:
     DERIVED from the entry's own date, gear and exercise every time it is
     read, so nothing is written to the log and there is no write path to get
     wrong. History is NOT restamped -- frozen stamps stay frozen, and this is
     how one that no longer matches the live card explains itself. */
  var BAND_PATH_CUTOFF = "2026-08-14";

  function stampPredatesBandPath(dateISO, gearIds, gearOf, exId) {
    if (!dateISO || String(dateISO) >= BAND_PATH_CUTOFF) return false;
    var plateItem = beltPlateOf(gearIds, gearOf);
    if (!plateItem) return false;
    /* Only rigs that actually took the absolute-stretch path -- the only one
       that consults `consumed`. A footplate is ALSO the ordinary elevation
       gear gearPathDelta has always treated it as (a riser under an unrelated
       lift), and such a rig was on the reference-strain path before AND after,
       so recomputing it gives the identical number.

       Unlike stampPredatesPlateGeom, a BELT rig is NOT excluded: the belt path
       calls beltReach too, so it reprices along with everything else. */
    var known = beltBeltPresent(gearIds, gearOf) ||
                plateTopSpan(gearIds, gearOf).kind === "bar" ||
                PLATE_GRIP_DEFAULT[String(exId)] != null;
    if (!known) return false;
    /* Would this rig's price ACTUALLY have changed? The Cyberplate and the
       Acacia's whole-plate paths are still the legacy arithmetic -- neither
       plate could be taped -- so their history prices identically and flagging
       it would report a change that never happened.

       Derived by comparing the default path against the formula it replaced,
       rather than listing the affected plates, so a plate taped LATER starts
       being flagged with no code edit and a plate whose figure never moves is
       never flagged at all. */
    var d = resolveGearDims(plateItem);
    var legacy = (d.bandSpanIn || d.lengthIn || 0)
               + 2 * (d.thicknessIn || 0) + (d.channelIn || 0);
    var p = plateBandPathOf(plateItem, null);
    return !!p && Math.abs(p.consumedIn - legacy) > 1e-9;
  }

  /* The day the press band path shipped. Same posture as PLATE_GEOM_CUTOFF
     and BAND_PATH_CUTOFF: DERIVED from the entry's own date and exercise id
     every time it is read, so nothing is written to the log and there is no
     write path to get wrong.

     Unlike the plate cutoff this needs no gear check. Every one of the
     thirteen presses reprices -- there is no sub-case that computes
     identically before and after -- so the exercise id alone is the whole
     test. */
  /* 2026-09-15, NOT the 14th, and the extra day is deliberate. The test is
     `>=`, so a cutoff of the 14th does not flag a press logged EARLIER THAT
     DAY -- which was priced by the old model. Greg reported this bug while
     logging on the 14th, so his own session is the likely case. A day of
     over-flagging costs a caveat line; a day of under-flagging hides a stamp
     that no longer matches the model. */
  var PRESS_MODEL_CUTOFF = "2026-09-15";

  function stampPredatesPressModel(dateISO, exId) {
    if (!dateISO || String(dateISO) >= PRESS_MODEL_CUTOFF) return false;
    return pressExercise(exId) != null;
  }

  /* Adding a PLATE_GRIP_DEFAULT entry makes knownAttach newly true, so these
     22 exercises move from the ROM-blind reference-strain path onto real
     geometry whenever a footplate was in the rig. Saved stamps therefore
     reprice on a HISTORY re-save, and a reader deserves to be told.

     THE 18th, NOT THE 17th, for the same reason PRESS_MODEL_CUTOFF is the
     15th: the test is `>=`, so a cutoff of the 17th would not flag a session
     logged earlier that day -- and Greg logged the 2026-09-17 workout that
     produced this report under the old model. A day of over-flagging costs a
     caveat line; a day of under-flagging hides a stamp that no longer matches
     the model.

     DERIVED from the entry every time it is read. Nothing is written, so
     there is no write path to get wrong -- the same posture as
     stampPredatesPlateGeom, stampPredatesBandPath and
     stampPredatesPressModel. */
  var GRIP_TABLE_CUTOFF = "2026-09-18";
  var GRIP_TABLE_ADDED_2026_09_17 = {
    21: 1, 22: 1, 23: 1, 24: 1, 25: 1, 26: 1, 27: 1,
    43: 1, 44: 1, 45: 1, 46: 1, 236: 1, 133: 1,
    157: 1, 158: 1, 159: 1, 160: 1, 161: 1, 162: 1, 163: 1, 164: 1, 165: 1
  };

  function stampPredatesGripTable(dateISO, exId) {
    if (!dateISO || String(dateISO) >= GRIP_TABLE_CUTOFF) return false;
    return GRIP_TABLE_ADDED_2026_09_17[String(exId)] === 1;
  }

  /* The exercise card (item q + this task) surfaces three things about a
     load figure that a printed report was silently omitting: it is a PEAK,
     not an average; some figures were computed with no range of motion at
     all (romBlind); and some frozen stamps predate a model fix, either
     era:"pre-fold" or a plate/bar rig stamped before PLATE_GEOM_CUTOFF.
     Shared by buildSetupDoc, buildHistoryDoc and analyze() so the three
     doc models cannot drift on the wording -- exactly the reason this
     module exists (rendered by renderMarkdown/renderPrintHTML from one
     doc model each).

     The PEAK note is unconditional -- true of every effective-load figure.
     The other three fire only when an entry actually being reported carries
     the condition: a caveat that always appears is a caveat nobody reads. */
  /* IS THERE ANYTHING TO PRICE on this exercise-use? ONE rule, because three
     callers ask it: the coverage count, the skipped-gap count, and the note.
     A use with no bands is not a gap -- there is nothing to price, which is a
     different fact from failing to price it. */
  function exUseHasBand(e, exId) {
    var sets = ((e || {}).exercises || {})[String(exId)] || [];
    return sets.some(function (s) {
      return setSegments(s).some(function (g) {
        return ((g.bands) || []).length > 0;
      });
    });
  }

  /* COVERAGE AS DATA, not as a sentence.

     COUNTED rather than DATED. The stamp boundary in a real log is RAGGED --
     Greg's carries stamps from 2026-07-20, gaps until 07-28 and is clean only
     from 07-30 -- so any single "figures start on X" either over-claims
     (inviting trust across the gap zone) or under-claims (discarding the real
     stamps before it). Counts are true either way.

     COUNTED PER EXERCISE-USE, NOT PER SESSION, since 2026-10-01. The first
     version asked "does this session carry any stamp at all", which made it go
     silent in exactly the shape it was written for. A stamp is per exercise per
     session, so a session can be half priced -- and the transition zone is
     full of those: 8 to 10 gaps per session ALONGSIDE real stamps means every
     one of those sessions has at least one stamp and counted as fully priced.
     The result was a window where no note appeared while the rows inside it
     said "only 2 of 5 session(s) carry a load figure". `nLoaded` on a row has
     always been per-exercise, so counting uses is what makes the two agree.

     RETURNED AS A STRUCTURE since 2026-10-01 so the SCREEN can render it.
     loadCaveatNotes quotes these very numbers, so the tab and the printed
     report cannot disagree -- and the tab needs no substring match against a
     sentence to find them. */
  function loadCoverage(entries) {
    var priced = 0, priceable = 0, earliest = null;
    (entries || []).forEach(function (e) {
      if (!e) return;
      Object.keys((e.exercises || {})).forEach(function (exId) {
        if (!exUseHasBand(e, exId)) return;
        priceable++;
        if (entryLoadOf(e, exId)) {
          priced++;
          if (earliest == null || String(e.date) < earliest) {
            earliest = String(e.date);
          }
        }
      });
    });
    return { priced: priced, priceable: priceable, earliest: earliest };
  }

  /* GAPS THE COMPARISON STEPPED OVER.

     DECLINING and ORM_DECLINING both compare consecutive STAMPED sessions --
     slopePct runs over the non-null tops and exerciseMaxSeries drops unpriced
     entries outright -- so the comparison was already correct and completely
     SILENT. A lift that fell across four priced sessions with three unpriced
     ones in between was told its load is falling over a span it never measured.

     STRICTLY BETWEEN the first and last priced session, deliberately. A gap
     BEFORE the first priced session or AFTER the last was never stepped over:
     the comparison does not span it. Counting those would fire the clause on
     every lift with unpriced history -- the common case on a long window --
     and a disclosure that fires unconditionally carries no information.

     A BAND-LESS USE IS NOT A GAP, the same rule exUseHasBand carries for
     loadCoverage and unpricedBetween -- which is why the rows carry
     `hasBand`. This function decided a gap on `top == null` alone until
     2026-10-02, so a lift logged with no bands between two priced sessions
     was reported as a session the comparison had failed to price. There is
     nothing to price there, which is a different fact.

     A row that does NOT carry the field is still counted, so a caller that
     knows nothing about bands keeps the old behaviour rather than silently
     losing every gap. Both builders in this module set it. */
  function skippedGapCount(rows) {
    var first = -1, last = -1, i;
    for (i = 0; i < (rows || []).length; i++) {
      if (rows[i] && rows[i].top != null) { if (first < 0) first = i; last = i; }
    }
    if (first < 0 || last <= first) return 0;
    var gaps = 0;
    for (i = first + 1; i < last; i++) {
      if (!rows[i] || rows[i].top != null) continue;
      if (rows[i].hasBand === false) continue;
      gaps++;
    }
    return gaps;
  }

  /* The same rule over a DATE RANGE of the log, for ORM_DECLINING -- whose
     series has already discarded the unpriced entries, so it cannot count them
     from what it holds. Deloads are excluded here exactly as exerciseMaxSeries
     excludes them, or a taper would read as a gap. */
  function unpricedBetween(ctx, exId, fromISO, toISO) {
    var key = String(exId), gaps = 0;
    ((ctx || {}).log || []).forEach(function (e) {
      if (!e || !e.date) return;
      if (String(e.date) <= String(fromISO) || String(e.date) >= String(toISO)) return;
      if (ctx.deloadOf && ctx.deloadOf(e)) return;
      if (!exUseHasBand(e, key)) return;
      if (!entryLoadOf(e, key)) gaps++;
    });
    return gaps;
  }

  /* ONE SENTENCE, two readers. Both apps rendered this note by INDEX
     (`res.notes[1]`) into an array this effort reordered twice -- a split of
     the load/volume note and three new caveats all landed after it. A named
     export means a reword or a reorder can never make a tab print a different
     note than the one its heading promises. */
  var BLOCK_INFERENCE_NOTE =
    "Blocks are inferred from programId changes and workoutNum restarts; " +
    "a past session logged out of order can split one.";

  function loadCaveatNotes(entries, gearOf) {
    var notes = [];
    notes.push("Every effective-load figure is a PEAK: the load at the hardest " +
      "point of the rep, never an average over the range of motion. A band is " +
      "near-slack at the bottom of a hinge and hardest at lockout, so a set can " +
      "feel far lighter than its peak.");
    var sawRomBlind = false, sawPreFold = false, sawPrePlate = false,
        sawPreBandPath = false, sawPrePress = false, sawPreGrip = false;
    /* The counts come from loadCoverage, which the ANALYZE tab also reads --
       one rule, so the sentence and the on-screen readout cannot disagree. */
    var cov = loadCoverage(entries);
    (entries || []).forEach(function (e) {
      if (!e) return;
      Object.keys(e.load || {}).forEach(function (exId) {
        var ld = e.load[exId];
        if (!ld || typeof ld !== "object") return;
        if (ld.romBlind) sawRomBlind = true;
        if (ld.era === "pre-fold") sawPreFold = true;
        if (stampPredatesPlateGeom(e.date, (e.gear || {})[exId], gearOf, exId)) {
          sawPrePlate = true;
        }
        if (stampPredatesBandPath(e.date, (e.gear || {})[exId], gearOf, exId)) {
          sawPreBandPath = true;
        }
        if (stampPredatesPressModel(e.date, exId)) sawPrePress = true;
        if (stampPredatesGripTable(e.date, exId)) sawPreGrip = true;
      });
    });
    if (cov.priceable && cov.priced < cov.priceable) {
      /* "logged exercises", not "sessions" -- the count is per exercise per
         session now, and naming it wrongly would restate the bug this fixed.

         "left out of the load figures" rather than naming START / LATEST /
         the change / the best, because this same note is emitted on the setup
         sheet and the history report, neither of which HAS those columns. One
         sentence has to be true on all three surfaces. */
      notes.push("Load figures cover " + cov.priced + " of " + cov.priceable +
        " logged exercises here" +
        (cov.earliest ? ", the earliest on " + cov.earliest : "") +
        ". Effective load is frozen on each workout at save time, so an " +
        "exercise logged before this app computed one carries no figure and is " +
        "left out of the load figures -- its reps and sets still count. " +
        "Comparing a figure against a session that has none is the one thing " +
        "this cannot do.");
    }
    if (sawRomBlind) {
      notes.push("Some figures here were computed WITHOUT A RANGE OF MOTION: " +
        "a rig with no footplate still prices the band at a fixed reference " +
        "stretch, so its load is the same whatever the lifter's actual ROM.");
    }
    if (sawPreFold) {
      notes.push("Some stamps here were frozen before the fold fix and describe " +
        "a band list that no longer matches them.");
    }
    if (sawPrePlate) {
      notes.push("Some stamps here were frozen before the plate-geometry fix " +
        "(" + PLATE_GEOM_CUTOFF + ") and came from a path that could not see " +
        "the grip height. The current model would price those sets lower.");
    }
    if (sawPreBandPath) {
      notes.push("Some stamps here were frozen before the footplate " +
        "band-path fix (" + BAND_PATH_CUTOFF + ") and priced the band over " +
        "the WHOLE plate whether or not it was rigged that way. The current " +
        "model consumes about 2in less band on the plates that have since " +
        "been measured, so it prices those sets LIGHTER.");
    }
    if (sawPrePress) {
      notes.push("Some chest-press figures here were frozen before the press " +
        "band path existed. Those stamps priced the band at a fixed reference " +
        "stretch, or degraded for want of a floor height a press does not have.");
    }
    if (sawPreGrip) {
      notes.push("Some figures here are for exercises that had no grip height " +
        "before " + GRIP_TABLE_CUTOFF + " -- rows, overhead presses, the Z " +
        "press, the concentration curl and the wrist group. Those stamps " +
        "priced the band at a fixed reference stretch, or degraded for want " +
        "of a height the app could not then work out.");
    }
    return notes;
  }

  function beltAttachDefault(gearIds, gearOf) {
    if (!gearIds || !gearIds.length || !gearOf) return null;
    /* A belt with no footplate is not a belt setup, and effectiveLoad would not
       take the belt path for it -- offering a default here would put a height on
       an entry the engine prices by another route entirely. */
    if (!beltPlateOf(gearIds, gearOf)) return null;
    var rule = null;
    gearIds.forEach(function (id) {
      var g = gearOf(id);
      if (!g || g.type !== "belt" || rule) return;
      rule = BELT_ATTACH_DEFAULT[(g.brand || "") + "|" + (g.name || "")] || null;
    });
    if (!rule) return null;
    if (!rule.fixed && gearIds.some(function (id) {
      return beltSlackens(gearOf(id));
    })) return null;
    return rule.landmark;
  }

  /* The band's top-end height, DERIVED rather than asked for.

     Greg, 2026-08-10: "I thought all we would ask for on this one would be the
     height of opening on the strap." The Harambe belt's landmark is HIP, a
     property of the belt, and the X Straps hang STRAIGHT DOWN from it by an
     amount that is now measured -- seven stamped positions. Asking for the
     opening AND the height is asking the same question twice.

     Returns the height AND the arithmetic that produced it, so the picker can
     show its work instead of presenting a number from nowhere. */
  function beltAttachDerived(gearIds, gearOf, body, opening) {
    if (!gearIds || !gearIds.length || !gearOf || !body) return null;
    /* Not a belt setup without a footplate -- effectiveLoad would price it by
       another route entirely, and a height here would describe nothing. */
    if (!beltPlateOf(gearIds, gearOf)) return null;

    var rule = null, i;
    for (i = 0; i < gearIds.length; i++) {
      var g = gearOf(gearIds[i]);
      if (g && g.type === "belt" && !rule) {
        rule = BELT_ATTACH_DEFAULT[(g.brand || "") + "|" + (g.name || "")] || null;
      }
    }
    if (!rule) return null;
    /* A FIXED landmark cannot be moved by other gear: the X3 bar hooks off the
       belt with one leg in front and one behind and meets the hamstring on the
       ascent, whatever hangs there. There is nothing to derive -- the default
       already answers, and was never withdrawn. */
    if (rule.fixed) return null;

    var lmH = body[rule.landmark];
    if (!finitePos(lmH)) return null;

    /* EXACTLY ONE extender. Nothing has measured a strap-plus-rope assembly,
       and the Harambe rods precedent -- a 6in rod plus a 5in rope measures
       2.75in, not 11in -- says an assumed sum would be badly wrong. */
    var ext = [];
    for (i = 0; i < gearIds.length; i++) {
      var e = gearOf(gearIds[i]);
      if (beltSlackens(e)) ext.push(e);
    }
    if (ext.length !== 1) return null;

    /* Only an ADJUSTABLE extender. A Harambe rope carries a measured seriesIn,
       but that is not a vertical drop below a belt: the ropes hang in the
       DIRECTION OF THE PULL, and their working length is always LESS than the
       rated figure because the rope comes off the ends of RODS, which come in
       different lengths (Greg, 2026-08-10). Subtracting it would put the band's
       top end too low, understating stretch and so understating load. */
    var item = ext[0];
    if (!gearIsAdjustable(item)) return null;
    var seriesIn = gearOpeningSeriesIn(item, opening);
    if (!finitePos(seriesIn)) return null;

    var h = lmH - seriesIn;
    if (!finitePos(h)) return null;          // refuses zero and negative alike

    var label = "";
    for (i = 0; i < BODY_LANDMARKS.length; i++) {
      if (BODY_LANDMARKS[i].k === rule.landmark) label = BODY_LANDMARKS[i].l;
    }
    return { heightIn: h, landmarkKey: rule.landmark, landmarkLabel: label,
             landmarkHeightIn: lmH, item: item, openingN: opening,
             seriesIn: seriesIn };
  }

  /* WHICH HEIGHT THE ATTACH AT FIELD SHOULD HOLD -- the whole decision both
     apps' seeding effects make on the derived path, in one place that node can
     run. It lived inside two React components until 2026-08-10, where the only
     coverage possible was regex over source text: six such assertions said the
     wiring existed and could say nothing about the state machine, which is
     exactly where a defect was sitting (see attachClearMarker below).

     Three rules, and they are in tension, which is why the decision is worth
     a name:

       - a DERIVED height must FOLLOW the strap: move the strap and the number
         moves with it, or the field describes the wrong rig;
       - a height the USER typed is never overwritten -- "an explicit height
         always wins: a choice the user made is never overridden by a table";
       - a deliberate CLEAR sticks, and resumes when the strap moves.

     Resolved statelessly, with no "was this derived" flag stored anywhere: we
     may write when the field is EMPTY, or when it still holds exactly the
     number we last derived. So there is no write path to get wrong and nothing
     to migrate.

     st: { attachIn, derivedIn, lastDerivedIn, clearedDerivedIn }
     -> { write, lastDerivedIn, clearedDerivedIn }

     `write` is the height to set, or null for "leave the field alone". null is
     unambiguous here: derivedIn is a finitePos height whenever there is one at
     all, so a real write is never null. The two returned markers are what the
     caller stores back into its refs -- returning them rather than mutating
     anything is what keeps this pure. */
  function attachSeedDecision(st) {
    var s = st || {};
    var attachIn = s.attachIn;
    var derivedIn = (s.derivedIn === undefined) ? null : s.derivedIn;
    var lastDerivedIn = (s.lastDerivedIn === undefined) ? null : s.lastDerivedIn;
    var clearedDerivedIn = (s.clearedDerivedIn === undefined) ? null : s.clearedDerivedIn;

    /* Nothing derivable on this rig. There is no derivation to follow, so the
       last-derived marker is dropped: leaving a stale one behind would let a
       later, unrelated derivation treat a height the user typed in the interim
       as one of ours and overwrite it. The CLEARED marker is left ALONE -- it
       is only ever read against a live derivation, and expiring it here would
       mean a clear silently lapsed because the strap was briefly unselected. */
    if (derivedIn == null) {
      return { write: null, lastDerivedIn: null, clearedDerivedIn: clearedDerivedIn };
    }

    var derCleared = clearedDerivedIn != null && clearedDerivedIn === derivedIn;
    var mayFill = !derCleared && (attachIn == null ||
                  (lastDerivedIn != null && attachIn === lastDerivedIn));
    var write = (mayFill && attachIn !== derivedIn) ? derivedIn : null;

    /* Clearing the marker ON A WRITE is what stops a clear from outliving the
       strap position it was made at. Without it: clear at #3, move to #5 (which
       fills #5's height), move back to #3 -- the marker still holds #3, so the
       field KEEPS #5's height while the strap sits at #3, a plausible number
       describing the wrong rig. A clear itself never writes, so this can never
       undo one; a typed height still fails the lastDerivedIn test regardless. */
    return { write: write,
             lastDerivedIn: derivedIn,
             clearedDerivedIn: (write == null) ? clearedDerivedIn : null };
  }

  /* What CLEAR records, so attachSeedDecision knows whether to refill.

     Conditioned on what was ACTUALLY in the box, not merely on what the rig
     could derive. Until 2026-08-10 both apps recorded the derivable height
     unconditionally, which made CLEAR order-dependent: on a rig holding a
     STALE height (a saved 36.5 reopened in HISTORY, then a strap position
     chosen), pressing CLEAR marked the derivation refused and the field
     stranded BLANK -- degrading the entry to RATED, the opposite of what the
     press asked for. Pressing CLEAR first, before choosing the position,
     worked. A field whose behaviour depends on the order two unrelated
     controls were touched is a field nobody can reason about, and the spec's
     own remedy for the entries that motivated this work is "re-editable in
     HISTORY" -- in the natural order, that re-edit did not work.

     Returns null when the box held something else: nothing derived was
     refused, so nothing is recorded and seeding proceeds normally. */
  function attachClearMarker(attachIn, derivedIn) {
    return (derivedIn != null && attachIn === derivedIn) ? derivedIn : null;
  }

  /* One arbitrary attachment height, priced EXACTLY as beltAttachOptions prices
     a landmark, so CUSTOM 28 and MID-THIGH 28 can never disagree about the same
     rig. Returns null when the height is unusable or sits at or below the band's
     own reach -- never a 0, which is the whole discipline of this path.

     Added 2026-08-03 for the CUSTOM option, chosen over a MID-SHIN landmark
     because the Harambe-with-a-strap case is a VARIABLE length and no fixed
     landmark can express it. */
  function beltAttachAt(band, geom, plate, doubled, body, heightIn, topSpanIn, path) {
    /* finitePos, not isFinite: the picker's number input hands back "" while it
       is being typed into and an imported profile can hand back "28". isFinite
       says true to both. */
    if (!finitePos(heightIn)) return null;
    var reach = beltReach(band, geom, plate, doubled, body, topSpanIn, path);
    if (reach == null) return null;
    var s = beltStretch(reach, heightIn);
    if (s == null) return null;
    var rest = (geom && isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
      ? geom.restLengthIn : (band.lengthIn || 0);
    var effRest = rest / (doubled ? 2 : 1);
    var strain = effRest ? (s / effRest) : 0;
    return {
      k: "custom", label: "CUSTOM", heightIn: heightIn, stretchIn: s, strain: strain,
      belowRated: strain < LOAD_MODEL.STRAIN_AT_RATED_MIN,
      aboveRated: strain > LOAD_MODEL.STRAIN_AT_RATED_MAX
    };
  }

  /* True only when every dimension in play was measured by the user. A vendor
     spec is not a measurement of THIS unit. Routes through resolveGearDims
     so that PWA-shaped gear (no stored dims, resolved from table) is handled
     identically to HTML-shaped gear (dims stored on item). */
  function gearDimsVerified(gearIds, gearOf) {
    if (!gearIds || !gearIds.length || !gearOf) return false;
    return gearIds.every(function (id) {
      var g = gearOf(id);
      if (!g) return false;
      var d = resolveGearDims(g);
      return !!(d && d.verified === true);
    });
  }

  /* A REAL, USABLE number -- the guard CLAUDE.md's "isFinite(null) === true"
     hazard exists for. isFinite coerces before testing, so isFinite(null),
     isFinite("") and isFinite("36.5") are ALL true; a bare isFinite check
     therefore accepts a missing measurement (null), an empty input box ("")
     and a string that came back from an import as though the user had typed a
     number. 0 is rejected too: a floor-level attachment or a zero body width
     is not a measurement, it is an unset field wearing one's clothes.

     Byte-identical in semantics to bodyMeasureNum in both apps, deliberately
     -- a value that one of them refuses must not be computed on by the other.
     Used wherever a wrong answer here would show up as a confident number with
     a `basis` blaming the wrong thing. */
  function finitePos(v) {
    return typeof v === "number" && isFinite(v) && v > 0;
  }

  /* ── ESTIMATED ONE-REP MAX ─────────────────────────────────────────────
     Requested by Greg 2026-09-14. Spec:
     docs/superpowers/specs/2026-09-14-one-rep-max-design.md

     EVERY ONE OF THESE WAS FITTED ON FREE WEIGHTS, where the load is the
     same pound figure at every point of the range. A band is not: its force
     rises as it stretches, and the stamped `lb` is the load at the HARDEST
     point. So a band max is a real, trackable number and is NOT the same
     quantity as a barbell one-rep max. Every surface that prints it says so.

     Constants verified against two independent sources. LOMBARDI'S EXPONENT
     IS 0.10, from Lombardi's own 1989 book. An academic listing gives 0.13
     and is NOT used -- at 10 reps that is 1.259 against 1.349, about seven
     percent, so the difference is real and the choice is recorded. */
  var ONE_RM_DEFAULT = "epley";
  /* A CHOSEN threshold, not a literature value. Two of the seven are
     asymptotic: Brzycki's denominator (37 - r) and Lander's
     (101.3 - 2.67123r) both reach zero, so at 30 and 32 reps they return
     5.14x and 6.33x the load. A figure like that wearing a small
     out-of-range mark is precisely the confident wrong number this project
     refuses to ship. No credible single-set estimate reaches twice the
     load, so 2.5 catches the runaway tails -- but NOT only those two: it
     also catches the two straight lines that keep climbing forever. Epley
     crosses 2.5x at 46 reps to failure and O'Conner at 61. Mayhew and
     Wathen flatten toward a fixed ceiling below 2.5x and never reach it at
     any rep count. Lombardi grows slower still, r^0.10, but it is
     unbounded and does eventually cross 2.5x too -- just past 9536 reps,
     where it refuses on its own terms rather than reading as sane. */
  var ONE_RM_MAX_RATIO = 2.5;

  var ONE_RM_METHODS = [
    { k: "epley", name: "Epley", year: "1985",
      equation: "w x (1 + r/30)", curve: "straight line", bestAt: "2-10 reps",
      advantage: "The most widely used. Simple, steady through the middle of " +
                 "the range, and it never runs away.",
      disadvantage: "Reads high as reps climb: a straight line keeps rising " +
                    "after real strength loss has levelled off.",
      ceilingReps: 10,
      fn: function (w, r) { return w * (1 + r / 30); } },

    { k: "brzycki", name: "Brzycki", year: "1993",
      equation: "w x 36/(37 - r)", curve: "ratio", bestAt: "3-8 reps",
      advantage: "The default in most other calculators, so your figure " +
                 "matches what you read elsewhere. Well validated on bench " +
                 "and squat.",
      disadvantage: "The denominator shrinks toward zero as reps climb, so " +
                    "it runs away above about 12 reps and is refused on long sets.",
      /* 8, not 10: bestAt says "3-8 reps", and a ceiling past the stated
         range let 9 and 10 print unmarked while 11 got the same "BEYOND
         its validated range of 3-8 reps" sentence that was equally true
         two reps earlier. Marking more is the safe direction here -- the
         mark is informational, never a refusal. */
      ceilingReps: 8,
      fn: function (w, r) { return w * 36 / (37 - r); } },

    { k: "lander", name: "Lander", year: "1985",
      equation: "100w / (101.3 - 2.67123r)", curve: "ratio", bestAt: "2-10 reps",
      advantage: "Balanced and consistent across the main lifts. Sits between " +
                 "Epley and Brzycki.",
      disadvantage: "The same runaway denominator as Brzycki, reaching zero " +
                    "near 38 reps.",
      ceilingReps: 10,
      fn: function (w, r) { return 100 * w / (101.3 - 2.67123 * r); } },

    { k: "lombardi", name: "Lombardi", year: "1989",
      equation: "w x r^0.10", curve: "power", bestAt: "10-20 reps",
      advantage: "The only one of the seven that stays sane on long sets, " +
                 "which suits band work.",
      disadvantage: "Reads low at low reps. It is the conservative estimate " +
                    "of the group.",
      ceilingReps: 20,
      fn: function (w, r) { return w * Math.pow(r, 0.10); } },

    { k: "mayhew", name: "Mayhew et al.", year: "1992",
      equation: "100w / (52.2 + 41.9 x e^(-0.055r))", curve: "exponential",
      bestAt: "3-10 reps",
      advantage: "Research-backed. The curve levels off the way real " +
                 "performance does, across bench, squat and deadlift.",
      disadvantage: "Flattens toward a fixed ceiling, so very long sets all " +
                    "read much the same.",
      ceilingReps: 10,
      fn: function (w, r) {
        return 100 * w / (52.2 + 41.9 * Math.exp(-0.055 * r)); } },

    { k: "oconner", name: "O'Conner et al.", year: "1989",
      equation: "w x (1 + r/40)", curve: "straight line", bestAt: "2-10 reps",
      advantage: "The most conservative straight line. Useful if you would " +
                 "rather under-call your max.",
      disadvantage: "Least used of the seven, so your figure will sit below " +
                    "most other calculators.",
      ceilingReps: 10,
      fn: function (w, r) { return w * (1 + r / 40); } },

    { k: "wathen", name: "Wathen", year: "1994",
      equation: "100w / (48.8 + 53.8 x e^(-0.075r))", curve: "exponential",
      bestAt: "2-10 reps",
      advantage: "Well regarded at low reps and common in athletic settings.",
      disadvantage: "Flattens like Mayhew, and it is unfamiliar, so a " +
                    "disagreement with another calculator needs explaining.",
      ceilingReps: 10,
      fn: function (w, r) {
        return 100 * w / (48.8 + 53.8 * Math.exp(-0.075 * r)); } }
  ];

  function oneRmMethod(k) {
    for (var i = 0; i < ONE_RM_METHODS.length; i++) {
      if (ONE_RM_METHODS[i].k === k) return ONE_RM_METHODS[i];
    }
    return null;
  }

  /* One estimate. `rir` null or undefined means none was recorded, which is
     MARKED rather than assumed -- ignoring RIR understates the max by about
     three percent per rep held back, consistently and invisibly, however
     low the profile's rirTarget is set.

     RIR 0 IS A RECORDED VALUE. A falsy check here would treat a set taken
     to true failure as an unrecorded one, which is backwards. */
  function oneRepMax(lb, reps, rir, methodK) {
    var out = { lb: null, methodK: methodK, repsToFailure: null,
                outOfRange: false, noRir: false, refused: true, basis: "" };
    var m = oneRmMethod(methodK);
    if (!m) {
      out.basis = "no such one-rep-max method: " + String(methodK);
      return out;
    }
    if (!finitePos(lb)) {
      out.basis = "no effective load recorded for this set";
      return out;
    }
    /* Guarded on `reps` ALONE, before it ever meets the RIR sum. The old
       guard tested `finitePos(reps-or-0 + rir-or-0)`, so a seeded row with
       reps:0 and a recorded RIR (TODAY seeds every row this way the moment
       a band is picked) summed to a positive number and produced a
       confident estimate for a set that was never done. `isFinite(reps)`
       alone was also too loose the other way: isFinite("12") is true, so
       "12" + 0 concatenated to the STRING "120", which finitePos correctly
       rejected but for a `basis` that blamed missing reps instead of a
       type that was never a number to begin with. Two refusals, so the
       message names the actual problem. */
    var repsIsNum = typeof reps === "number" && isFinite(reps);
    if (!repsIsNum) {
      out.basis = (reps === null || reps === undefined)
        ? "no reps recorded for this set"
        : "the reps for this set are not a usable number";
      return out;
    }
    if (reps <= 0) {
      out.basis = "no reps recorded for this set";
      return out;
    }
    /* Guarded exactly like reps above, and for the same reason: a recorded
       RIR must be a real number, finite, and >= 0. RIR 0 IS a recorded
       value -- the set was taken to true failure -- so the test is
       `rir >= 0`, never a truthy check.

       `rir === null || rir === undefined` means NONE was recorded, which
       is the ordinary case: it is not a refusal, it is marked `noRir`
       below and the estimate proceeds on the logged reps alone. Any OTHER
       value that fails the numeric test -- a string, a boolean, NaN, a
       negative number -- is a value that EXISTS but is unusable, and it
       is refused here rather than folded into `noRir`. That fold was the
       exact lie this fix removes: `rir:false` is not "none recorded", it
       is "a bad value was recorded", and reporting it as a clean set
       taken to failure is worse than refusing outright. */
    if (rir !== null && rir !== undefined) {
      var rirIsNum = typeof rir === "number" && isFinite(rir);
      if (!rirIsNum || rir < 0) {
        out.basis = "the reps-in-reserve for this set are not a usable number";
        return out;
      }
    }
    var hasRir = (rir !== null && rir !== undefined);
    out.noRir = !hasRir;
    var r = reps + (hasRir ? rir : 0);
    /* Belt-and-braces, not a live guard: `reps` is already confirmed a
       finite positive number above, and by this point `rir` is either
       absent (adds 0) or a confirmed finite number >= 0, so `r` cannot
       fail `finitePos` in practice. Kept in case a future edit loosens
       either guard above. */
    if (!finitePos(r)) {
      out.basis = "no reps recorded for this set";
      return out;
    }
    /* Set as soon as reps and RIR have resolved to a real number, whether
       the estimate below is refused or not -- a refusal still knows how
       many reps to failure it was refusing, and callers that print
       repsToFailure alongside a refusal basis need that number too. Only
       the earlier returns above (no method, no load, no usable reps or
       RIR) leave it at its default null, because in those cases reps and
       RIR never resolved to anything. */
    out.repsToFailure = r;
    var v = m.fn(lb, r);
    /* !isFinite(v) is belt-and-braces, not a live guard: it cannot fire
       once lb and r are both confirmed finite and positive above -- the
       ratio clause right after it (v > lb * ONE_RM_MAX_RATIO) catches
       every Infinity a runaway equation can produce, and no input here
       yields NaN. Kept for the same reason as the `finitePos(r)` guard
       above: cheap insurance against a future change upstream. */
    if (!isFinite(v) || v <= 0 || v > lb * ONE_RM_MAX_RATIO) {
      out.basis = m.name + " cannot estimate a max from " + r + " reps to " +
        "failure - the equation runs away past its own range." +
        (methodK !== "lombardi"
          ? " Lombardi is the one method here that handles long sets."
          : "");
      return out;
    }
    out.lb = v;
    out.refused = false;
    out.outOfRange = r > m.ceilingReps;
    out.basis = m.name + " (" + m.year + "), " + m.equation +
      (out.outOfRange ? " - BEYOND its validated range of " + m.bestAt : "") +
      (out.noRir ? " - no reps-in-reserve recorded, so the reps as logged " +
                   "were used" : "");
    return out;
  }

  /* Effective load for one set, with its provenance.
       bandIds   the stack
       gearIds   the gear used for this exercise (may be empty)
       ctx       needs bandOf, and optionally gearOf / bandGeomOf / body
       opts      optional { doubled: Boolean, attachHeightIn: Number }
     Returns { lb, rated, ratio, provenance, stretchIn, basis, doubled,
     attachHeightIn, belowRated, aboveRated }. provenance is MEASURED /
     MODELED / RATED and callers MUST surface it - the number means something
     different in each case.

     Two paths. A footplate COMMITS to the first one whenever there is also a
     KNOWN AVENUE to a termination height (2026-08-06 -- used to require a
     belt specifically; see below):
       - ABSOLUTE-STRETCH (plate/belt path): taken when the exercise has a
         footplate AND (a belt, OR a bar, OR an `opts.exId` whose
         PLATE_GRIP_DEFAULT resolves against ctx.body). A plate consumes band
         identically whatever sits at the top -- a bar, handles, a belt, or
         nothing -- but a BARE footplate with none of those three is still
         the ordinary reference-strain elevation gear it has always been (a
         riser under an unrelated exercise), so it is deliberately left on
         the second path rather than forced here to degrade for lack of a
         height nobody was ever going to supply. The band's geometry fixes
         where it reaches; the attachment/grip height fixes the gap.
         REF_STRAIN is never consulted here and gearPathDelta is never
         called - this stretch is real, not a nudge off an assumption.
         Wording only distinguishes a belt rig from a plain plate rig
         ("belt setup: " vs "plate setup: " in `basis`); the arithmetic is
         one path. Missing ctx.body, a missing/non-finite height (a belt's
         from opts, a plain plate's from `plateGripDefault` unless opts
         overrides it), a missing top-end term on a SINGLED set (a belt
         needs ctx.body.bodyWidthIn; a bar needs its own attachSpanIn; bare
         handles or nothing at all are refused outright, each with its own
         reason), or a footplate whose dimensions cannot be resolved all
         degrade to RATED with a `basis` naming the reason. They do NOT fall
         through to the reference-strain path: that path returns the SAME
         number at any grip height and on either plate, which is the defect
         this path replaces -- for a belt specifically it used to subtract
         the belt's whole waist circumference as inline series length and
         report a confident 0 lb.
       - REFERENCE-STRAIN (every exercise with no footplate, plus a footplate
         with no known avenue to a height): unchanged from before this path
         existed, with one addition (2026-08-02): if series gear (a rope,
         handle, or anchor pair) is long enough to push any one band's
         modelled stretch to zero or below, that is the SAME confident-zero
         failure mode as the belt bug, arriving by a different route -- the
         model's path-length assumption has broken down for this setup, not
         the band. It degrades the WHOLE stack to RATED with a `basis`
         naming the reason, rather than let bandForceAt's correct 0-at-slack
         floor read as a real answer. */
  /* ---- THE BAND HALF OF THE LOAD ---------------------------------------
     THIS FUNCTION IS THE BODY `effectiveLoad` HAD UNTIL 2026-11-17. It was
     renamed and NOTHING ELSE about it changed, which is what makes a
     band-only figure provably identical before and after: same number,
     same provenance, same basis string.

     The rename exists because this function has TWENTY `return out` exits.
     Adding the dumbbell to each one is a guaranteed missed branch, and a
     missed branch here is a set priced without its iron -- silently short,
     with nothing on screen saying so. The wrapper below adds it ONCE. */
  function bandEffectiveLoad(ctx, bandIds, gearIds, opts) {
    var ids = bandIds || [];
    var o = opts || {};
    var d = o.doubled ? 2 : 1;
    /* MULTIPLIED BY `d` since 2026-08-03. It used to be deliberately undoubled,
       justified in a comment here on the grounds that "on the reference-strain
       path below `lb` carries no doubling either" -- which was true, and was
       itself the bug: a doubled NON-belt set changed no load at all. Now that
       `lb` doubles on both paths, an undoubled `rated` would stamp a doubled lb
       against a singled rated. 2x is also the vendor's own doubled convention,
       so it is the right figure for a fallback that quotes the vendor. */
    var rated = d * ids.reduce(function (a, id) {
      var b = ctx.bandOf ? ctx.bandOf(id) : null;
      return a + (b ? bandMid(b) : 0);
    }, 0);
    var out = { lb: rated, rated: rated, ratio: 1, provenance: "RATED",
                stretchIn: null, basis: "vendor midpoint",
                doubled: !!o.doubled, attachHeightIn: null,
                belowRated: false, aboveRated: false, romBlind: false };
    if (!ids.length) return out;

    /* ---- press path: a chest press has no floor height -----------------
       Taken BEFORE the plate branch, because a press on a footplate and a
       bar would otherwise satisfy knownAttach and be asked for an
       attachment height it does not have. opts.attachHeightIn is
       deliberately NOT consulted here: a stray value from an entry saved
       before this path existed must never steer the answer. */
    var pressRule = pressExercise(o.exId);
    if (pressRule) {
      var setupK = o.pressSetup;
      if (!setupK && pressRule.setups.length === 1) setupK = pressRule.setups[0];
      if (!setupK) {
        out.basis = "press setup: no press setup recorded";
        return out;
      }
      if (pressRule.setups.indexOf(setupK) < 0) {
        out.basis = "press setup: this exercise does not offer the recorded setup";
        return out;
      }
      var pPlateDims = null, pBandPath = null, pBenchDims = null;
      if (setupK !== "body") {
        var pPlateItem = beltPlateOf(gearIds, ctx.gearOf);
        if (!pPlateItem) {
          out.basis = "press setup: no footplate in this rig";
          return out;
        }
        pPlateDims = resolveGearDims(pPlateItem);
        pBandPath = plateBandPathOf(pPlateItem, o.bandPath);
        if (!pBandPath) {
          out.basis = "press setup: this footplate does not offer the recorded band path";
          return out;
        }
      }
      /* BOTH bench setups require the ITEM; only the FLAT one requires its
         pad height. With a taped run in hand benchPadHeightIn is never read,
         so an unmeasured pad must not refuse an angled press -- which is why
         pressTerms keeps its pad check inside `setupK === "bench"` rather
         than widening alongside this. A careless `===` here leaves the new
         setup half-wired: priced with no bench present. */
      if (setupK === "bench" || setupK === "bench_angled") {
        var benchItem = pressBenchOf(gearIds, ctx.gearOf);
        if (!benchItem) {
          out.basis = "press setup: no bench in this rig";
          return out;
        }
        pBenchDims = resolveGearDims(benchItem);
      }
      var pSpan = pressSpan(o.exId, ctx.body, gearIds, ctx.gearOf);
      /* TWO DIFFERENT REFUSALS WORE ONE CONDITION until 2026-09-15, and the
         `!o.doubled` exemption was right for one of them and wrong for the
         other.

         "The span is UNKNOWN" is genuinely irrelevant when the band is
         folded: the fold is what the hands hold, so the span term is never
         consulted and skipping the refusal is correct.

         "This RIG CANNOT EXIST" is not about the span at all, and folding the
         band does not bring it into existence. A wide-grip press requires a
         wide bar -- Greg's ruling 2026-09-15, "there is no wide grip without a
         bar, it can only exist on a wide bar" -- so a barOnly exercise with no
         bar must be refused whether it is singled or doubled. Doubled, the old
         condition PRICED it, on the premise that the hands hold the fold
         together, which is the one thing a wide grip is not. */
      if (pressRule.barOnly && plateTopSpan(gearIds, ctx.gearOf).kind !== "bar") {
        out.basis = "press setup: a wide grip with no bar is not modelled";
        return out;
      }
      if (pSpan.spanIn == null && !o.doubled && pressRule.strands === 2) {
        out.basis = pSpan.basis;
        return out;
      }
      /* Passed through RAW, not guarded here: pressTerms' own finitePos
         already refuses a "55", a 0 and a -5, and a value it rejects must
         DEGRADE loudly there rather than be quietly dropped to undefined
         here and degrade for a different stated reason. Same rule openingN
         and bandPathK follow in stampLoad. */
      var pTravel = o.pressTravel;
      var pTerms = pressTerms(o.exId, setupK, ctx.body, pPlateDims, pBandPath,
                              pBenchDims, pTravel);
      if (pTerms.travelIn == null) {
        out.basis = pTerms.basis;
        return out;
      }
      var lbP = 0, refP = 0, anyP = false, allMeasuredP = true,
          minStrainP = Infinity, maxStrainP = 0, firstStretchP = null,
          anyExtrapP = false, anyHeldP = false;
      ids.forEach(function (id) {
        var b = ctx.bandOf ? ctx.bandOf(id) : null;
        if (!b) return;
        var geom = ctx.bandGeomOf ? (ctx.bandGeomOf(id) || {}) : {};
        var reachP = pressReach(b, geom, o.exId, setupK, o.doubled, ctx.body,
                                gearIds, ctx.gearOf, pPlateDims, pBandPath,
                                pBenchDims, pTravel);
        var sP = pressStretch(reachP, pTerms.travelIn);
        if (sP == null) return;
        anyP = true;
        if (firstStretchP == null) firstStretchP = sP;
        var restP = (isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
          ? geom.restLengthIn : (b.lengthIn || 0);
        var strainP = restP ? (d * sP / restP) : 0;
        if (strainP < minStrainP) minStrainP = strainP;
        if (strainP > maxStrainP) maxStrainP = strainP;
        var spanP = readingSpanOf(geom, d * sP);
        if (!spanP.brackets) allMeasuredP = false;
        if (spanP.above) anyExtrapP = true;
        if (spanP.below) anyHeldP = true;
        lbP  += d * bandForceAt(b, d * sP, geom);
        refP += d * bandMid(b);
      });
      if (!anyP) {
        out.basis = "press setup: no band in this stack can be rigged for this press";
        return out;
      }
      out.lb = lbP;
      out.rated = refP;
      out.ratio = refP ? (lbP / refP) : 1;
      out.stretchIn = firstStretchP;
      /* Provenance follows the PATH, not the plate -- same rule as the
         belt/plate branch below (`plateSpanMeasured`). A footplate may carry
         a taped figure for one band path and a computed one for another, so
         "are this rig's dims verified" is the wrong question; the right one
         is "did the user measure the way THIS band is rigged". The `body`
         setup has no plate and so no band path at all. */
      /* An empty gearIds is not UNVERIFIED gear, it is the ABSENCE of gear --
         same fix as gearOK2 on the reference-strain path (~line 2564).
         6, 7, 8 and 18 offer ONLY the body setup: the band wraps the torso
         and nothing is rigged. Without this, gearDimsVerified's own guard
         clause (`if (!gearIds.length) return false`) refused an empty list
         outright, so those four exercises could never reach MEASURED
         however good the force-scale readings were. */
      var pGearOK = !gearIds || !gearIds.length || gearDimsVerified(gearIds, ctx.gearOf);
      var pPathMeasured = !pBandPath || pBandPath.source === "measured";
      out.provenance = (allMeasuredP && pGearOK && pPathMeasured)
        ? "MEASURED" : "MODELED";
      out.belowRated = minStrainP < LOAD_MODEL.STRAIN_AT_RATED_MIN;
      out.aboveRated = maxStrainP > LOAD_MODEL.STRAIN_AT_RATED_MAX;
      out.romBlind = false;
      out.attachHeightIn = null;
      out.pressSetupK = setupK;
      /* Frozen only when a taped run actually produced this figure. A rig
         that fell back to the computed sum records nothing, so a stamp can
         never imply a measurement that was not supplied. */
      out.pressTravelIn = finitePos(pTravel) ? pTravel : null;
      if (pBandPath) {
        out.bandPathK = pBandPath.k;
        out.bandPathLabel = pBandPath.l;
      }
      /* pSpan.basis is a REFUSAL string whenever spanIn is null, and reaching
         here with a null span is legitimate -- a doubled stack, or the single
         strand of exercise 5, never consults it. Interpolating it anyway
         printed a refusal as the reason for a number the model is confident
         about: a MODELED 231.25 lb reading "a wide grip with no bar is not
         modelled" sent the reader to re-measure a field that did not affect
         the set. A refusal that names itself is the whole design here, so
         attaching one to a success inverts it. */
      /* Describe what the arithmetic ACTUALLY used, not what was available.
         A DOUBLED press never consults the span -- pressReach sets it to zero
         because the fold is what the hands hold -- so quoting "the hand span"
         there names an input that had no effect on the number. */
      var pSpanText = (pressRule.strands === 1)
        ? "one strand: nothing spans the top"
        : (o.doubled ? "the fold spans the top"
                     : (pSpan.spanIn == null ? "no span consulted" : pSpan.basis));
      out.basis = "press geometry: " + PRESS_SETUP_LABELS[setupK].toLowerCase() +
        ", " + pSpanText +
        (anyExtrapP ? ", EXTRAPOLATED past your highest force reading at the "
                    + "vendor's rated rate" : "") +
        (anyHeldP ? ", on a straight line from zero to your lowest force "
                  + "reading" : "") +
        (o.doubled ? ". doubled" : "");
      return out;
    }

    /* ---- absolute-stretch path: footplate (+ optionally a belt) ---------
       The band's own geometry fixes where it reaches; the attachment/grip
       height fixes the gap. REF_STRAIN is never consulted here and
       gearPathDelta is never called -- this stretch is real, not a nudge
       off an assumption. */
    var plateItem = beltPlateOf(gearIds, ctx.gearOf);
    var beltOn = beltBeltPresent(gearIds, ctx.gearOf);
    /* A footplate takes this path since 2026-08-06 whenever there is some
       KNOWN AVENUE to a termination height, not only a belt rig -- a plate
       consumes band identically whatever sits at the top, and the old gate
       sent a plate-and-bar rig to REF_STRAIN, which returns the same number
       at any grip height and on either plate. See the spec, section 4a:
       "footplate AND a known termination height."

       "Known avenue" is deliberately narrower than "a footplate is present."
       A footplate is ALSO the ordinary reference-strain elevation gear it has
       always been (gearPathDelta adds its thickness+channel to the path for
       an exercise that merely stands on a riser) -- an exercise carrying a
       plain footplate and nothing else, with no belt, no bar, no exercise
       rule and no explicit height, is that case, and MUST still take the
       reference-strain path or a large, unrelated, pre-existing feature goes
       dark: it would report "plate setup: body measurements not set" for
       every ordinary lift ever logged while standing on something.

       The avenue is known when: it's a belt (unchanged), this exercise has a
       table default (`exId` was given AND it resolves), or a bar is present
       -- a bar carries its own attachSpanIn concept, so a footplate+bar rig
       is recognisably a plate/grip rig even for an exercise absent from the
       table, and is reported as missing a height rather than silently
       priced ROM-blind. An explicit `opts.attachHeightIn` on its own is
       deliberately NOT a gate trigger: without a belt, a bar, or a resolving
       exercise id there is still no known TOP-END TERMINATION for the band
       (see beltReach's `width` term), so a bare height number does not by
       itself make this a describable rig -- it still gets consumed as an
       override once some other avenue commits to this path. Handles are
       likewise NOT in this list on their own: the spec rules singled-on-
       handles unmodelled, and a footplate+handles rig with no known exercise
       stays on the reference-strain path exactly as before -- it only moves
       once a caller identifies the exercise (a resolving `exId`) or the rig
       is a belt. */
    if (plateItem) {
      var top = plateTopSpan(gearIds, ctx.gearOf);
      /* plateGripDefaultFor, not plateGripDefault: an inline extender hangs
         the grip lower than any table height describes, so the default is
         withdrawn and the user types the height instead. Same rule
         beltAttachDefault already applies on the belt side. */
      var gripDefault = beltOn ? null
                        : plateGripDefaultFor(o.exId, ctx.body, gearIds, ctx.gearOf);
      /* attachAvenueKnown is the ONE reader of "is there a known avenue to a
         height for this rig", shared with attachRowShown (both apps'
         pickers), so the engine and the picker can never disagree. It is
         called directly here rather than through attachRowShown, because
         attachRowShown refuses outright with no body measurements and this
         branch still needs to run in that case to report the named
         degradation ("...body measurements not set") below rather than
         falling through to the reference-strain path in silence. A press has
         returned above by now; this guard is belt and braces for a caller
         that reaches here with a press id by some other route. */
      var knownAttach = attachAvenueKnown(o.exId, gearIds, ctx.gearOf, ctx.body);
      if (knownAttach) {
      /* Wording only. The arithmetic below is one path; a reader looking at a
         degraded deadlift should not be told about a "belt setup". */
      var pfx = beltOn ? "belt setup: " : "plate setup: ";
      if (!ctx.body) {
        out.basis = pfx + "body measurements not set";
        return out;
      }
      /* An explicit height always wins: a choice the user made is never
         overridden by a table. The default applies to plate rigs only --
         a belt's landmark comes from BELT_ATTACH_DEFAULT via the picker. */
      var heightIn = finitePos(o.attachHeightIn) ? o.attachHeightIn
                    : (beltOn ? null : gripDefault);
      /* finitePos, NOT isFinite: isFinite(null) and isFinite("") are both
         true, so the bare check let a missing or half-entered height through
         further down, which refused it and returned RATED with a `basis`
         blaming the BAND ("no band in this stack can be rigged on this
         footplate") for a field the user simply never filled in. The number
         was never wrong; the stated reason was, which is the same failure
         in a smaller coat. A rig can reach here via the bar-present avenue
         with no resolving `exId`, so heightIn can still be unset even though
         knownAttach was true -- the avenue existed, the value didn't. */
      if (!finitePos(heightIn)) {
        out.basis = pfx + (beltOn ? "no attachment height recorded"
                                  : "no grip height recorded");
        return out;
      }
      /* SINGLED ONLY -- beltReach genuinely does not consult the top span when
         the band is doubled, because the top end is the fold. Each branch names
         the input that is missing, so nobody re-measures a band that was fine.

         A ONE-SIDED SET HAS NO SPAN -- Greg, 2026-09-17: "one of the main
         advantages of using handles is to work the left and right separately.
         If you're working only left or only right there is no span."

         One hand means both strands of the loop converge there, so nothing
         crosses the body and the term is 0 -- the SAME constant a doubled set
         already uses, where the fold is what the hands hold. The true span is
         the width of a handle, one to two inches; using 0 enlarges `reach` by
         under an inch and therefore reads LIGHT, which is the direction this
         model already errs in. A fourteenth body measurement for a sub-1 lb
         effect would not be worth what it costs the user.

         This closes the single-arm question outright: 24, 27, 44, 133 and 163
         are structurally one-sided and 157-162, 164, 165 default to sided on
         handles, so none of them needs a HANDLE_TOP_SPAN entry at all. */
      var topSpanIn = null;
      var oneSided = (o.side === "L" || o.side === "R");
      if (!o.doubled) {
        if (top.kind === "belt") {
          /* Load-bearing: `body.bodyWidthIn || 0` turned an unmeasured width
             into a real 0, which SHORTENS `consumed` and so LENGTHENS `reach`
             -- the same 41in band at the same hip landmark reports 16.44in /
             8.02 lb with the width set and 7.56in / 3.69 lb without it, 54%
             light, provenance still MODELED and nothing on screen saying so.
             bodyMeasureComplete() gates the PICKER, not the engine, so a
             history re-edit on a half-filled profile reached here. */
          if (!finitePos(ctx.body.bodyWidthIn)) {
            out.basis = "belt setup: body width not measured (a singled band spans it)";
            return out;
          }
        } else if (top.kind === "bar") {
          if (!finitePos(top.spanIn)) {
            out.basis = "plate setup: the bar's attach span is unknown";
            return out;
          }
          topSpanIn = top.spanIn;
        } else if (top.kind === "handles") {
          /* ONE-SIDED WINS FIRST: a hand span only exists because TWO hands
             hold the two strands apart. One hand means both strands converge
             in that one hand, so the term is 0 outright -- no table lookup,
             no refusal, for ANY exercise on handles. This is what lets 24,
             27, 44, 133 and 163 (absent from HANDLE_TOP_SPAN on purpose,
             see the table) price on one side with no entry at all. */
          if (oneSided) {
            topSpanIn = 0;
          } else {
            /* Limitation 6, closed for the exercises in HANDLE_TOP_SPAN and
               only those. Two distinct refusals, so nobody re-measures a
               body width that was never the problem -- the same courtesy
               the belt and bar branches above already extend. */
            if (!handleTopSpanKnown(o.exId)) {
              out.basis = "plate setup: a singled band on handles is not modelled";
              return out;
            }
            var hSpan = handleTopSpan(o.exId, ctx.body);
            if (hSpan == null) {
              out.basis = "handle setup: body width not measured (a singled band spans it)";
              return out;
            }
            topSpanIn = hSpan;
          }
        } else if (oneSided) {
          /* NOTHING AT THE TOP END, BUT ONE HAND -- the band held directly,
             no bar and no handles. This refused until 2026-09-17 and it is
             the COMMON case for the wrist group: Greg, asked how he sets
             those up, said they "can be in the hands directly or using a bar
             or using handles", and the gear-conditional L/R rule already
             treats bare hands as SIDED for 157-162, 164 and 165 precisely
             because one hand at a time is the usual way.

             The refusal was asking an unanswerable question of a rig that
             answers it. The span term exists only to say how far apart the
             two strands are held; with one hand they converge in it, so the
             term is 0 whatever is -- or is not -- recorded above. There is
             nothing left to be unknown.

             It stays a refusal for a BILATERAL set, where the span really is
             unknown, and the exercise must still resolve a height through
             PLATE_GRIP_DEFAULT to reach this branch at all. */
          topSpanIn = 0;
        } else {
          out.basis = "plate setup: nothing recorded for the band to terminate in";
          return out;
        }
      }
      /* resolveGearDims never returns falsy for a real item -- an unknown
         brand|name comes back as a bare unverified estimate with no
         dimensions at all. Defaulting that to {} would let beltReach compute
         off the body width alone and report a fabricated number as MODELED,
         defeating beltReach's own `if (!plate) return null` guard. */
      var plate = resolveGearDims(plateItem);
      if (!plate || (!isFinite(plate.thicknessIn) &&
                     !isFinite(plate.bandSpanIn) &&
                     !isFinite(plate.lengthIn))) {
        out.basis = pfx + "the footplate's dimensions are unknown";
        return out;
      }
      /* WHICH way the band is rigged on this plate. Unset means the plate's
         first declared path -- the ordinary way -- so every rig logged before
         band paths existed prices unchanged.

         A key this plate does not offer is REFUSED here rather than quietly
         resolved to the default. Substituting would reprice a saved exercise
         against geometry the user never chose, confidently and with nothing on
         screen saying so, which is the failure this whole model exists to
         remove. It happens when a plate is swapped on a saved entry. */
      var bPath = plateBandPathOf(plateItem, o.bandPath);
      if (!bPath) {
        out.basis = pfx + "this footplate does not offer the recorded band path";
        return out;
      }
      var lbB = 0, refB = 0, anyB = false, allMeasured = true, minStrain = Infinity,
          maxStrain = 0, firstStretch = null, anyExtrap = false, anyHeld = false,
          anyRead = false;
      ids.forEach(function (id) {
        var b = ctx.bandOf ? ctx.bandOf(id) : null;
        if (!b) return;
        var geom = ctx.bandGeomOf ? (ctx.bandGeomOf(id) || {}) : {};
        var reach = beltReach(b, geom, plate, o.doubled, ctx.body, topSpanIn, bPath);
        var s = beltStretch(reach, heightIn);
        if (s == null) return;                    // this band cannot be rigged so
        anyB = true;
        if (firstStretch == null) firstStretch = s;
        var rest = (isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
          ? geom.restLengthIn : (b.lengthIn || 0);
        var strain = rest ? (d * s / rest) : 0;
        if (strain < minStrain) minStrain = strain;
        if (strain > maxStrain) maxStrain = strain;
        /* Readings must BRACKET the stretch. A figure from beyond either end
           of the measured span is not a measurement of this stretch, so it
           never reaches MEASURED -- unchanged since 2026-08-03.

           WHICH END matters for the basis, since 2026-11-04: above the top
           reading the figure is extrapolated at the vendor's rate, below the
           bottom one it runs a line from the origin (2026-11-10). Naming both
           "clamped" would be a false label on the first. */
        var span = readingSpanOf(geom, d * s);
        if (!span.brackets) allMeasured = false;
        if (span.enough) anyRead = true;
        if (span.above) anyExtrap = true;
        if (span.below) anyHeld = true;
        lbB  += d * bandForceAt(b, d * s, geom);
        refB += d * bandMid(b);
      });
      if (anyB) {
        out.lb = lbB;
        out.rated = refB;
        out.ratio = refB ? (lbB / refB) : 1;
        out.stretchIn = firstStretch;
        out.attachHeightIn = heightIn;
        out.bandPathK = bPath.k;
        out.bandPathLabel = bPath.l;
        out.belowRated = minStrain < LOAD_MODEL.STRAIN_AT_RATED_MIN;
        out.aboveRated = maxStrain > LOAD_MODEL.STRAIN_AT_RATED_MAX;
        var gearOK = gearDimsVerified(gearIds, ctx.gearOf);
        /* Provenance follows the PATH, not the plate. A plate may carry a
           taped figure for one path and a computed one for another -- the
           Acacia's near-slot is Greg's tape while its whole-plate figure is
           still the legacy arithmetic -- so asking "did the user measure this
           plate" is the wrong question. The right one is "did the user measure
           the way this band is actually rigged".

           This replaces `finitePos(plate.bandSpanIn)`, which asked the older
           question and gave the same answer only by coincidence. */
        var plateSpanMeasured = bPath.source === "measured";
        out.provenance = (allMeasured && gearOK && plateSpanMeasured)
          ? "MEASURED" : "MODELED";
        if (out.provenance === "MEASURED") {
          out.basis = "interpolated through your force-scale readings at a measured band path";
        /* EXTRAPOLATED is reported ahead of BELOW when a mixed stack manages
           both -- one band below its readings and another above. That pairing
           is vanishingly rare and the extrapolation is the consequential half;
           a sentence trying to say both would read worse than either. */
        } else if (anyExtrap) {
          out.basis = "band path from the footplate and your attachment height, " +
                      "extrapolated past your highest force-scale reading at the " +
                      "vendor's rated rate (your readings do not reach this stretch)";
        } else if (anyHeld) {
          out.basis = "band path from the footplate and your attachment height, " +
                      "on a straight line from zero to your lowest force-scale " +
                      "reading (this stretch is below your readings)";
        /* `gearOK` was part of this condition until 2026-08-27 and should not
           have been. When a plate's own dims stopped claiming to be measured
           (finding 9c corrected the Cyberplate to `verified: false`), the most
           informative message in this branch stopped firing for the very item
           it was written to describe, and the user got the vague fallback
           instead. The two facts are independent: WHY the number is not
           MEASURED is answered by the PATH here, and by the dims below. */
        } else if (allMeasured && !plateSpanMeasured) {
          out.basis = "band path from the footplate and your attachment height, " +
                      "on your force-scale readings but over a " + bPath.source +
                      " footplate band path (" + bPath.l + ")";
        } else if (allMeasured && !gearOK) {
          /* Reachable since 2026-08-27: a MEASURED path on gear whose own
             dimensions nobody taped on this device. Naming it is the point --
             "on the fitted curve" does not tell anyone what to go and measure. */
          out.basis = "band path from the footplate and your attachment height, " +
                      "on your force-scale readings, but this footplate's own " +
                      "dimensions are not measured";
        } else if (anyRead) {
          /* Nothing above, nothing below, yet not all bracket: at least one band
             in the stack has too few readings to use. Same rule as the
             reference-strain branch. */
          out.basis = "band path from the footplate and your attachment height, " +
                      "on your force-scale readings for part of this stack and " +
                      "the fitted curve for the rest";
        } else {
          out.basis = "band path from the footplate and your attachment height, " +
                      "on the fitted curve";
        }
        return out;
      }
      /* Nothing riggable: stays RATED, and still never falls through. */
      out.basis = pfx + "no band in this stack can be rigged on this footplate";
      return out;
      }
      /* knownAttach was false: no belt, no explicit height, no resolving
         exId, no bar. This footplate is ordinary reference-strain elevation
         gear (or an as-yet-unidentified exercise) -- fall through, unchanged. */
    }

    /* ---- reference-strain path: unchanged for every other exercise ------ */
    /* An ADJUSTABLE item with no position chosen (2026-08-07). This path is
       the only one that consults gearPathDelta, and there an unanswered
       choice contributes a silent 0 -- on the X Straps, up to 26.38in of
       inline length priced as none at all. The absolute-stretch path above
       deliberately does NOT check this: it never calls gearPathDelta, and the
       height the user typed already accounts for whatever hangs inline (the
       model terminates AT THE BAND -- Greg, 2026-08-02).

       Degrades the WHOLE stack, like every other refusal in this function: a
       partial sum over the bands whose geometry IS describable would still
       stamp a provenance on a setup the model cannot describe. */
    var unsetAdj = gearAdjustableUnset(gearIds, ctx.gearOf, o.opening);
    if (unsetAdj) {
      out.basis = "adjustable gear with no opening set: " +
                  gearItemName(unsetAdj);
      return out;
    }
    var delta = gearPathDelta(gearIds, ctx.gearOf, o.opening);
    var anyGeom = false, anyMeasured = false, lb = 0, refTotal = 0, slack = false;
    var minStrainR = Infinity, maxStrainR = 0;
    /* Do the readings BRACKET the stretch this path evaluates? Same pair of
       flags, same names, same meaning as the press branch (allMeasuredP /
       anyClampedP) and the plate branch (allMeasured / anyClamped) -- see the
       comment at the bracket test below for why this path had neither until
       2026-09-24. */
    var allBracketR = true, anyExtrapR = false, anyHeldR = false;

    ids.forEach(function (id) {
      var b = ctx.bandOf ? ctx.bandOf(id) : null;
      if (!b) return;
      var geom = ctx.bandGeomOf ? (ctx.bandGeomOf(id) || {}) : {};
      var rest = (isFinite(geom.restLengthIn) && geom.restLengthIn > 0)
        ? geom.restLengthIn : (b.lengthIn || 0);
      /* No length at all: this band contributes a plain vendor midpoint, which
         is not a reading, so the stack cannot claim MEASURED off it. */
      if (!rest) { lb += bandMid(b); refTotal += bandMid(b); allBracketR = false; return; }
      if (isFinite(geom.restLengthIn) || delta) anyGeom = true;
      /* sanitizeMeasuredPoints, not the raw array: a half-entered reading
         (stretch typed, lb still null) is padded into `measured` by the
         calibration panel on purpose, and counting it here claimed MEASURED
         over a number bandForceAt had computed off the FITTED CURVE, because
         bandForceAt sanitizes and found only one usable point. Same floor,
         read the same way, in both places. */
      var pts = sanitizeMeasuredPoints(geom.measured);
      if (pts.length >= LOAD_MODEL.MIN_MEASURED_POINTS) anyMeasured = true;
      var refStretch = LOAD_MODEL.REF_STRAIN * rest;
      /* Series gear (ropes, anchors, handles) longer than the reference path
         drives this band's modelled stretch to zero or below. bandForceAt
         would floor that at a correct 0, but a confident 0 is exactly the
         belt bug in a different coat: the model's assumption (path length
         fixed at 2x rest length) has broken down for this setup, not the
         band's force curve. Flag it and stop touching lb/refTotal -- a
         partial sum from the OTHER bands in the stack would still stamp a
         provenance on a geometry this model cannot describe. */
      if (refStretch + delta <= 0) { slack = true; return; }
      /* The sub-rated ramp is NEW (2026-08-02), and it turned the old
         confident 0 into a small positive number -- which is honest, but only
         if the caller is told the figure came off an extrapolation BELOW
         anything the vendor publishes. belowRated used to be set by the belt
         path alone, so every non-belt setup with enough series gear to fall
         under strain 0.5 got that number with nothing flagging it.
         bandForceAt's own comment already claimed "callers surface it". */
      /* THE FOLD, applied here since 2026-08-03. `doubled` used to be read only
         on the belt path, so folding a band off a belt -- physically the biggest
         single jump this app can log -- moved the number by exactly zero.

         Mirrors the belt path's convention exactly rather than inventing a
         second one: folding halves the band's free length while the lifter's ROM
         does not change, so the ABSOLUTE elongation is unchanged and the STRAIN
         doubles; then `d` strands carry it. Hence d * bandForceAt(.., d * s),
         the same shape beltReach/beltStretch already use.

         This lands well above the vendor's 2x convention, which is the point:
         the DOUBLE button in both apps already warns that 2x is the spec-sheet
         figure and a real ROM gives 5-8x. The engine now agrees with the warning
         instead of quietly contradicting it.

         `refTotal` doubles too, so `ratio` keeps meaning "what the GEAR did"
         rather than silently absorbing the fold. */
      var strainR = d * (refStretch + delta) / rest;
      if (strainR < minStrainR) minStrainR = strainR;
      if (strainR > maxStrainR) maxStrainR = strainR;
      /* Readings must BRACKET the stretch actually evaluated, exactly as the
         plate and press branches already require. Outside the measured span
         bandForceAt CLAMPS to the nearest reading, so the figure came off
         neither the readings nor the fitted curve, and calling it MEASURED
         "interpolated through your force-scale readings" is a false label.

         THE FOLD IS THE CASE THIS EXISTS FOR. `d` multiplies the stretch, so a
         band whose readings reach REF_STRAIN * rest -- which is exactly where
         bandTargetStretches and the printed guide put the middle target --
         brackets every SINGLED set and no DOUBLED one. A two-reading band
         therefore prices every folded set at twice its middle reading, which is
         honest and LOW, and the user has to be told so.

         Unreachable until 2026-09-24: this branch is the only one of the three
         that had no bracket test, and nothing noticed because no band in the
         project had a force reading at all until that day. The plate and press
         branches were written after readings were already imagined; this one
         predates them. */
      var spanR = readingSpanOf(geom, d * (refStretch + delta));
      if (!spanR.brackets) allBracketR = false;
      if (spanR.above) anyExtrapR = true;
      if (spanR.below) anyHeldR = true;
      refTotal += d * bandForceAt(b, d * refStretch, geom);
      lb += d * bandForceAt(b, d * (refStretch + delta), geom);
    });

    /* Whole-set, not per-band: if one band in a stack is slack and another
       is not, the setup's geometry is not describable and a partial number
       would mislead. Degrade the WHOLE result to RATED and say why -- the
       same rule the absolute-stretch (belt) path above already applies to
       its four degradation modes, so both paths obey one rule. */
    if (slack) {
      out.basis = "gear is longer than the reference path allows; geometry not modelled";
      return out;
    }

    /* This figure could not see the range of motion: it is REF_STRAIN * rest
       plus a gear delta, identical at any grip height. Since 2026-08-06 a
       footplate rig gets real geometry instead, so ROM-aware and ROM-blind
       loads now sit side by side on the same screen and MUST NOT look equally
       authoritative. Degraded RATED results do not carry this -- they computed
       nothing to be blind with. */
    out.romBlind = true;

    if (!anyGeom && !anyMeasured) return out;      // nothing to improve on

    out.lb = lb;
    out.ratio = refTotal ? (lb / refTotal) : 1;
    out.stretchIn = delta;
    /* Infinity/0 when no band was evaluated, which reads as "not flagged" --
       correct, because nothing was computed to flag. */
    out.belowRated = minStrainR < LOAD_MODEL.STRAIN_AT_RATED_MIN;
    out.aboveRated = maxStrainR > LOAD_MODEL.STRAIN_AT_RATED_MAX;
    /* MEASURED requires BOTH a measured band curve AND (when gear is in play)
       gear the user measured. Anything less is MODELED - it is still an
       estimate, and must not be presented as a reading. */
    var gearOK2 = !gearIds || !gearIds.length || gearDimsVerified(gearIds, ctx.gearOf);
    /* `allBracketR`, not `anyMeasured` alone: a reading that does not reach
       this stretch did not produce this number. Both other branches of this
       function already require it. */
    out.provenance = (anyMeasured && allBracketR && gearOK2) ? "MEASURED" : "MODELED";
    if (out.provenance === "MEASURED") {
      out.basis = "interpolated through your force-scale readings";
    } else if (anyExtrapR) {
      /* Must not say "fitted from the vendor's rated range": the fitted curve
         was never evaluated for this band -- only its RATE was borrowed, from
         the lifter's own highest reading upward. Name that, and name the
         remedy -- a reading further out -- because "on the fitted curve" tells
         nobody what to go and measure. */
      out.basis = "at an assumed strain, adjusted for gear, EXTRAPOLATED past " +
                  "your highest force-scale reading at the vendor's rated rate " +
                  "(your readings do not reach " +
                  "this stretch" +
                  /* Names the CAUSE, and only when it is the cause. The card
                     already carries a ". doubled" chip of its own, so this says
                     what the fold did rather than repeating the fact. */
                  (o.doubled ? "; a folded band is pulled to twice the strain" : "") +
                  ")";
    } else if (anyHeldR) {
      /* BELOW the readings (2026-11-30). anyHeldR was set here and never read,
         so this case printed the "fitted from the vendor's rated range" label
         below over a figure the vendor's range had no part in: since 2026-11-10
         bandForceAt runs a straight line from the origin to the lowest reading.
         Not "held" either -- that was the rule before. EXTRAPOLATED wins a
         mixed stack, as in the plate branch. */
      out.basis = "at an assumed strain, adjusted for gear, on a straight line " +
                  "from zero to your lowest force-scale reading (this stretch " +
                  "is below your readings)";
    } else if (anyMeasured && !allBracketR) {
      /* Nothing above, nothing below, yet not all bracket: at least one band
         in the stack has too few readings to use. */
      out.basis = "at an assumed strain, adjusted for gear, on your force-scale " +
                  "readings for part of this stack and the vendor's rated range " +
                  "for the rest";
    } else if (anyMeasured) {
      /* Every band brackets, so the gear alone withheld MEASURED. Name it: the
         rated range had no part in the figure. Same rule as the plate branch. */
      out.basis = "at an assumed strain, on your force-scale readings, but not " +
                  "all of this gear's dimensions are measured";
    } else {
      out.basis = "fitted from the vendor's rated range at an assumed strain, adjusted for gear";
    }
    return out;
  }
  /* ---- PROVENANCE TIERS -----------------------------------------------
     "Heaviest" is decided WITHIN a tier first and only then by pounds, so
     a vendor guess can never outrank a real measurement by being bigger.

     MEASURED and MODELED have always shared tier 1: both are real loads on
     the same scale. EXACT joins them for the same reason -- a stamped
     dumbbell is a real load, and it is the most certain figure this app
     produces. It does NOT get a tier of its own: within a tier the heavier
     set wins, which is the behaviour that was wanted anyway.

     AN UNKNOWN WORD IS TIER 0, the least certain. A figure this table does
     not recognise must never outrank one it does. */
  var PROV_TIER = { RATED: 0, MODELED: 1, MEASURED: 1, EXACT: 1 };
  function tierOfProvenance(pv) {
    return Object.prototype.hasOwnProperty.call(PROV_TIER, pv) ? PROV_TIER[pv] : 0;
  }
  /* ONE function, so the panel and the printed report cannot hold two
     copies of a ranking rule. `analyze` had to be pinned to a shared
     slicer on 2026-11-10 for exactly this reason: two copies of an
     ordering rule is how two surfaces come to disagree about which
     figures matter. A MIXED set carries its own rankTier (the weakest
     part); everything else derives it from the word. */
  function loadRankTier(e) {
    if (!e) return -1;
    if (typeof e.rankTier === "number") return e.rankTier;
    return tierOfProvenance(e.provenance);
  }

  /* ---- THE IRON HALF --------------------------------------------------
     Returns null when there is no dumbbell in play at all, an object with
     `missing` when a dumbbell lift recorded no weight, and a priced part
     otherwise.

     THE WEIGHT IS READ FROM THE SET, NOT FROM EX_DUMBBELL. The table
     decides which card leads with the dumbbell row and what the count
     SEEDS to; it never decides what a logged set weighed. That is why any
     exercise can carry iron -- a dumbbell held during a band squat is a
     real rig -- and why a dumbbell lift with an empty weight box is
     missing data rather than a zero.

     A COUNT WITH NO WEIGHT IS NOT A LOAD. The count alone says how many
     hands were full, not how heavy they were. */
  function dumbbellPart(o) {
    var each = o.dbLb;
    if (!finitePosNum(each)) {
      return isDumbbellLift(o.exId) ? { missing: "dumbbell weight" } : null;
    }
    /* An absent or unusable count is counted as ONE and the basis says so.
       Greg's ruling, 2026-11-17: refusing the whole set would throw away a
       weight that WAS known. The card seeds the count, so this fires only
       for an import or a hand-edited file. */
    var assumed = !finitePosNum(o.dbCount);
    var count = assumed ? 1 : Math.round(o.dbCount);
    return {
      lb: each * count,
      provenance: "EXACT",
      basis: "dumbbell: " + count + " x " + each + " lb stamped" +
             (assumed ? " (count not recorded, counted as one)" : ""),
      each: each,
      count: count,
      countAssumed: assumed
    };
  }

  /* ---- THE WHOLE LOAD -------------------------------------------------
     The band half, the iron half, and one figure that says honestly what
     it is made of. Every return sets `parts` and `rankTier` so no caller
     ever has to test for undefined -- the resolveVideo rule, applied here.
     Greg's rulings, 2026-11-17: EXACT for iron alone, MIXED when both load
     one set, and a MIXED figure RANKS at its weakest part. */
  function effectiveLoad(ctx, bandIds, gearIds, opts) {
    var o = opts || {};
    var ids = bandIds || [];
    var band = bandEffectiveLoad(ctx, ids, gearIds, o);
    var iron = dumbbellPart(o);

    var bandPart = ids.length
      ? { lb: band.lb, provenance: band.provenance, basis: "band: " + band.basis }
      : null;

    if (!iron) {
      band.parts = bandPart ? [bandPart] : [];
      band.rankTier = tierOfProvenance(band.provenance);
      return band;
    }

    if (iron.missing) {
      /* THE BAND HALF STILL STANDS and is still priced. What is unknown is
         the iron, and `missing` is what stops volume, est. 1RM and the PR
         badge from treating an incomplete figure as a complete one. The
         alternative -- reporting the band total as though it were the whole
         load -- is the confident wrong answer this whole design avoids. */
      band.missing = iron.missing;
      band.basis = bandPart
        ? band.basis + "; no dumbbell weight recorded"
        : "no dumbbell weight recorded";
      band.parts = bandPart ? [bandPart] : [];
      band.rankTier = tierOfProvenance(band.provenance);
      return band;
    }

    if (!bandPart) {
      /* IRON ALONE. The band fields are meaningless here and are set to the
         same absent values bandEffectiveLoad uses, so a reader cannot pick
         up a stray stretch or attach height from a set that had neither. */
      band.lb = iron.lb;
      band.rated = iron.lb;
      band.ratio = 1;
      band.provenance = "EXACT";
      band.basis = iron.basis;
      band.stretchIn = null;
      band.attachHeightIn = null;
      band.belowRated = false;
      band.aboveRated = false;
      band.romBlind = false;
      band.parts = [{ lb: iron.lb, provenance: "EXACT", basis: iron.basis }];
      band.rankTier = tierOfProvenance("EXACT");
      band.dumbbell = { each: iron.each, count: iron.count };
      return band;
    }

    /* BOTH. The parts are summed and the word says MIXED, because RATED on
       a figure that is 80 lb stamped iron plus 22 lb of vendor guess would
       imply the whole 102 lb is a guess. The RANK, though, is the weakest
       part's: the badge tells the truth on screen while the ranking keeps
       meaning "how much of this figure is a guess". */
    band.lb = band.lb + iron.lb;
    band.rated = band.rated + iron.lb;
    band.provenance = "MIXED";
    band.basis = iron.basis + " + " + bandPart.basis;
    band.parts = [
      { lb: iron.lb, provenance: "EXACT", basis: iron.basis },
      bandPart
    ];
    band.rankTier = Math.min(tierOfProvenance("EXACT"),
                             tierOfProvenance(bandPart.provenance));
    band.dumbbell = { each: iron.each, count: iron.count };
    return band;
  }


  /* The heaviest set in a sets list, as an effectiveLoad result -- the same
     selection stampLoad uses to decide what a whole exercise "means" when the
     band stack differs set to set (e.g. warm-up sets lighter than working
     sets). Reads each set's bands the same way stampLoad does: the first
     segment's bands for a drop/segmented set, else the plain `bands` array.
     Sets with no bands logged are skipped, not treated as a zero-load set.

     Shared by stampLoad (persisted, at save time) and any in-workout display
     that wants to show "the load this exercise represents right now" without
     duplicating the selection rule -- the exercise card must never merge
     bands ACROSS sets into one artificial stack (a lighter warm-up band plus
     a heavier working band is not a real combined stack anyone wears).

       sets           [ {reps, bands, segments?, doubled?, ...}, ... ] -- one
                      exercise's sets; `doubled` is read off each set itself.
       gearIds        [gearId, ...] -- gear used for this exercise (same for
                      every set; gear doesn't change set to set the way band
                      resistance does)
       attachHeightIn a bare number -- an explicit attachment/grip height for
                      this exercise, or undefined/omitted to let a plain
                      plate rig fall back to `plateGripDefault(exId, body)`.
       ctx            needs bandOf, and optionally gearOf / bandGeomOf / body
                      -- exactly what effectiveLoad needs.
       exId           optional -- the exercise id, threaded through to
                      effectiveLoad so a plate rig with no explicit height
                      can resolve the table default. Omitted by any caller
                      that doesn't have it, which is safe: no default is
                      exactly the pre-2026-08-06 behaviour.

     Returns the effectiveLoad result for the heaviest set, or null when no
     set in the list logged any bands.

     "Heaviest" is decided WITHIN a provenance tier first, and only then by lb,
     because a RATED figure and a MODELED one are not the same kind of number.
     A RATED result is either a degradation ("this setup could not be
     computed") or a bare vendor midpoint at an unstated stretch; a MODELED or
     MEASURED one is a real computed load at a known stretch. Comparing them
     directly let a degraded RATED 30 beat a correctly computed MODELED 8 and
     become the exercise's stamped load -- the frozen, permanent record of what
     that workout meant -- and singled sub-rated loads are small enough to make
     that reachable in ordinary use. So: any real result outranks every
     degraded one, and if EVERY set degraded the exercise degrades, carrying
     its own basis rather than a number borrowed from a different model.
     MEASURED and MODELED share a tier: both are real loads on the same scale,
     and picking by provenance there would report a lighter set as the top. */
  function bestSetLoad(ctx, sets, gearIds, attachHeightIn, exId, opening, bandPath,
                       pressSetup, pressTravel) {
    var best = null, bestTier = -1;
    (sets || []).forEach(function (s) {
      /* PHASE 0 IS THE WORKING STACK on a segmented set -- the later phases
         are the drop-downs. The iron is read from the SAME phase as the
         bands, because a drop set changes both together. */
      /* ... AND SINCE 2026-11-29 THE WORKING PHASE IS THE FIRST ONE WITH A
         FULL REP (workPhaseIndex). Greg tried four bands that would not
         move, removed two, and did six full reps on one: the record is the
         one band. A set with partials and NO full rep records no load. */
      if (partialsOnly(s)) return;
      var p0 = Array.isArray(s.segments) ? workPhase(s) : s;
      var bands = p0.bands || [];
      var dbLb = p0.dbLb, dbCount = p0.dbCount;
      /* THE GUARD USED TO BE `if (!bands.length) return;`, which skipped
         every dumbbell-only set before it was ever priced -- so a dumbbell
         lift could have no heaviest set, no PR badge and no est. 1RM, with
         nothing on screen saying why. A set counts now if it carries
         EITHER a band or a weight. */
      if (!bands.length && !finitePosNum(dbLb)) return;
      var e = effectiveLoad(ctx, bands, gearIds,
                            { doubled: !!s.doubled, attachHeightIn: attachHeightIn,
                              exId: exId, opening: opening, bandPath: bandPath,
                              pressSetup: pressSetup,
                              pressTravel: pressTravel,
                              dbLb: dbLb, dbCount: dbCount,
                              /* Per-SET, like `doubled`. A one-sided set has no
                                 top span at all -- see effectiveLoad. */
                              side: setSide(s) });
      /* AN INCOMPLETE FIGURE CANNOT BE A PERSONAL RECORD. A dumbbell lift
         whose weight box was left empty is short by the iron, and a short
         figure presented as the heaviest set is a wrong number wearing a
         badge. It is skipped, not counted as zero. */
      if (e.missing) return;
      var tier = loadRankTier(e);
      if (!best || tier > bestTier || (tier === bestTier && e.lb > best.lb)) {
        best = e; bestTier = tier;
      }
    });
    return best;
  }

  /* Freeze the computed load onto a workout entry AT SAVE TIME. Re-measuring a
     band or correcting a gear dimension next year must never rewrite what a
     past workout meant -- an entry saved before this existed simply has no
     `load` block and falls back to the vendor midpoint, marked RATED. Same
     discipline as the band-id stability rule, applied to load instead of
     identity.

       exercises   { exId: [ {reps, bands, segments?, doubled?, ...}, ... ] }
                   -- the `exercises` map of a log entry
       gearMap     { exId: [gearId, ...] } -- the `gear` map of a log entry,
                   keyed by exercise id (gear doesn't change set to set the
                   way band resistance does)
       ctx         needs bandOf, and optionally gearOf / bandGeomOf / body --
                   exactly what effectiveLoad needs. Callers build and inject
                   it (makeReportCtx() in both apps); this module touches no
                   DOM, no localStorage and no app globals.
       attachMap   { exId: heightIn } -- belt attachment height per exercise
                   id, or absent/undefined for exercises that aren't a belt
                   setup.
       bandPathMap { exId: pathKey } -- WHICH way the band was rigged on the
                   footplate, per exercise id. Absent or undefined means the
                   plate's first declared path, which is how every entry
                   logged before 2026-08-14 keeps its meaning. The key is
                   frozen onto the stamp only when it actually priced the
                   result; see bandPathK below.

     Returns { exId: { lb, rated, ratio, provenance, deltaIn | stretchIn,
     doubled, attachIn, belowRated, romBlind } }, one entry per exercise that
     logged at least one band. The band stack can differ set to set, so the stamp uses
     the HEAVIEST set -- the same set setTopLoad already reports. Returns
     undefined when there is nothing to stamp (no usable ctx, or no exercise
     logged any bands).

     `deltaIn` and `stretchIn` are MUTUALLY EXCLUSIVE, and each means exactly
     one thing:
       deltaIn    reference-strain path. The signed number of inches the GEAR
                  adds to (+) or removes from (-) the reference stretch. A
                  DELTA; on its own it says nothing about how far the band was
                  actually pulled.
       stretchIn  belt path (identified by best.attachHeightIn != null). The
                  ABSOLUTE elongation of the band, in inches past its rest
                  length.
     Writing both under one key would leave a consumer unable to tell a -35in
     gear delta from a 35in real stretch without reverse-engineering the entry.

     Note the persisted stamp writes `attachIn`, while the live effectiveLoad
     result carries `attachHeightIn` -- different names, deliberately, so a
     stamped field is never confused for a live one. */
  function stampLoad(exercises, gearMap, ctx, attachMap, openingMap, bandPathMap,
                     pressSetupMap, pressTravelMap, benchRungMap) {
    /* THROWS on a bad ctx. It used to `return undefined`, which is the wrong
       failure mode for this function: every caller is a SAVE path, and
       applyLoadStamp treats undefined as "there was nothing to stamp". So a
       call that got ctx wrong -- the argument order here differs from
       effectiveLoad's and bestSetLoad's, which take ctx FIRST -- saved the
       workout with no load figure at all, permanently, with nothing on screen
       saying so. Silent, and indistinguishable from a set with no bands.

       Review finding 7 assumed a swapped call "throws loudly rather than
       misstamping, so it is ergonomics". Measured 2026-08-27: it did not
       throw, it returned undefined. Rather than reorder 42 call sites across
       9 files for no functional gain, the failure was made loud. A ctx is
       supplied by makeReportCtx() on every real path, so this cannot fire in
       normal use -- it fires exactly when somebody passes the wrong thing.

       "Nothing to stamp" is still expressed by returning undefined, further
       down: that is a different fact and must stay distinguishable. */
    if (!ctx || typeof ctx.bandOf !== "function") {
      throw new TypeError(
        "stampLoad: ctx (3rd argument) must supply bandOf. Note the argument " +
        "order -- stampLoad(exercises, gearMap, ctx, ...), unlike " +
        "effectiveLoad(ctx, ...) and bestSetLoad(ctx, ...) which take ctx first.");
    }
    var out = {}, any = false;
    Object.keys(exercises || {}).forEach(function (exId) {
      var sets = exercises[exId] || [];
      var gearIds = (gearMap && gearMap[exId]) || [];
      /* finitePos, NOT isFinite -- see finitePos. `attach` is written on every
         save, including as {} or with a null per exercise, so isFinite would
         have passed null straight through to effectiveLoad as a "height". */
      var attachIn = (attachMap && finitePos(attachMap[exId])) ? attachMap[exId] : undefined;
      /* Passed through RAW, not guarded here: gearOpeningSeriesIn's strict
         === already refuses a "3", a 3.5 and an out-of-range 9, and a value
         this rejects must DEGRADE loudly rather than be quietly dropped to
         undefined and degrade for a different stated reason. */
      var openingN = openingMap ? openingMap[exId] : undefined;
      /* Passed through RAW for the same reason as openingN: plateBandPathOf
         already refuses a key the plate does not offer, and a value it rejects
         must DEGRADE loudly in effectiveLoad rather than be quietly dropped to
         undefined here and degrade for a different stated reason. */
      var bandPathK = bandPathMap ? bandPathMap[exId] : undefined;
      var pressSetupK = pressSetupMap ? pressSetupMap[exId] : undefined;
      /* RAW, like openingN and bandPathK: pressTerms' finitePos is the one
         guard, and a value it refuses must degrade loudly there. */
      var pressTravelN = pressTravelMap ? pressTravelMap[exId] : undefined;
      var benchRungN   = benchRungMap   ? benchRungMap[exId]   : undefined;
      var best = bestSetLoad(ctx, sets, gearIds, attachIn, exId, openingN, bandPathK,
                             pressSetupK, pressTravelN);
      if (!best) return;
      any = true;
      /* One key, one meaning: a gear DELTA or an ABSOLUTE stretch, never
         both under the same name. See the note above. */
      /* WHICH KIND OF NUMBER `best.stretchIn` IS. On the reference-strain
         path it is a signed GEAR delta; on an absolute-stretch path it is the
         real elongation. They go under different keys because a consumer
         cannot otherwise tell a -35in gear delta from a 35in real pull.

         `attachHeightIn != null` was the whole test until 2026-09-15, and it
         silently mislabelled every PRESS. A press takes the absolute-stretch
         path but deliberately sets attachHeightIn = null -- a chest press ends
         at arm extension, not at a height above the floor -- so its real
         elongation was being frozen under `deltaIn`. Stamps are permanent and
         this project never rewrites history, so each one would have carried a
         mislabelled record for good. Nothing reads the field yet, which is
         exactly why no suite saw it. */
      var isAbs = best.attachHeightIn != null || best.pressSetupK != null;
      /* Frozen only when it actually PRICED something: a value naming no real
         position, or a rig with nothing adjustable in it, must not leave a
         number on the permanent record implying an opening was in play. */
      var openingUsed = gearHasAdjustable(gearIds, ctx.gearOf) &&
                        gearAdjustableUnset(gearIds, ctx.gearOf, openingN) === null;
      out[exId] = { lb: Math.round(best.lb * 10) / 10, rated: Math.round(best.rated * 10) / 10,
                    ratio: Math.round(best.ratio * 1000) / 1000,
                    provenance: best.provenance,
                    deltaIn: isAbs ? undefined : best.stretchIn,
                    stretchIn: isAbs ? best.stretchIn : undefined,
                    doubled: best.doubled || undefined,
                    /* THE PARTS ARE FROZEN WITH THE TOTAL. A stamp exists so
                       that re-measuring a band next year cannot rewrite what
                       a past workout meant; a MIXED set whose stamp kept only
                       the total would lose the fact that most of it was iron,
                       and the band half would then read as the whole load.
                       BOTH ARE UNDEFINED ON A BAND-ONLY STAMP, deliberately:
                       an empty array or an empty object on every band-only
                       stamp is a shape change to every reader of the 95
                       entries already logged. */
                    parts: (best.parts && best.parts.length > 1)
                           ? best.parts : undefined,
                    dumbbell: best.dumbbell || undefined,
                    attachIn: best.attachHeightIn == null ? undefined : best.attachHeightIn,
                    openingN: openingUsed ? openingN : undefined,
                    /* Frozen only when the absolute-stretch path actually
                       produced this number AND named the path it used.
                       effectiveLoad sets best.bandPathK only inside that
                       branch, so a reference-strain rig, a degraded result and
                       a rig with no footplate all correctly record nothing --
                       the same rule openingN follows two lines above.
                       The `&& bandPathK` half is what stops an UNCHOSEN
                       default being written back as though the user had picked
                       it: the default priced the set, but nobody selected it,
                       and a stamp claiming otherwise would outlive the reason. */
                    bandPathK: (best.bandPathK && bandPathK) ? best.bandPathK : undefined,
                    /* Frozen only when the press path ACTUALLY priced
                       something AND a setup was supplied -- the same two
                       halves bandPathK uses. An exercise that offers one
                       setup resolves it internally and is not written back
                       as though the user had chosen it. */
                    pressSetupK: (best.pressSetupK && pressSetupK)
                                 ? best.pressSetupK : undefined,
                    /* Frozen only when a taped run ACTUALLY priced this
                       figure AND one was supplied -- the same two halves
                       bandPathK and pressSetupK use. */
                    pressTravelIn: (best.pressTravelIn && pressTravelN)
                                   ? best.pressTravelIn : undefined,
                    /* WHICH BENCH RUNG produced this figure. Added 2026-11-19.
                       Frozen only where the rung ACTUALLY priced something AND
                       one was supplied -- the same two halves bandPathK,
                       pressSetupK and pressTravelIn use. An unchosen default
                       must never be written back as though the user had picked
                       it.

                       THE GATE IS THE SETUP KEY, NOT `best.pressTravelIn`, and
                       that distinction was measured with a probe before this
                       line was written. A FLAT bench press reads the taped
                       setting-1 run INSIDE pressTerms and therefore sets NO
                       pressTravelIn at all -- so a gate testing the inches
                       would silently refuse to record rung 1, which is the one
                       setup every bench press starts from.

                       `body` AND `plate` FREEZE NOTHING, deliberately: the
                       bench may still be under the lifter at a rung, but the
                       band is wrapped round the torso or pinned on the plate,
                       so the rung priced nothing and the stamp must not claim
                       it did.

                       A DUMBBELL PRESS FREEZES NOTHING EITHER. The iron weighs
                       what it weighs at any angle, the press path is never
                       entered, and the entry's own benchRung map is the record
                       for that lift.

                       WHY FREEZE IT AT ALL where it DID price: the stamp
                       already keeps the inches, and this says which RUNG
                       produced them -- so re-taping the runs later can never
                       make a past entry misreport which rung it used. That is
                       the whole reason a rung is safe to store where an array
                       index was not. */
                    benchRungN: (((best.pressSetupK === "bench" ||
                                   best.pressSetupK === "bench_angled") &&
                                  benchRungN) ? benchRungN : undefined),
                    belowRated: best.belowRated || undefined,
                    romBlind: best.romBlind || undefined };
    });
    return any ? out : undefined;
  }

  /* Apply a freshly computed stampLoad() result onto a log entry that is
     about to be re-persisted (a history edit, never the first save -- first
     saves just set `load` directly). Returns a NEW object; never mutates
     `entry`.

     WHY the removal branch exists: this is only ever called after the
     caller has recomputed loadStamp from the sets it is about to save. If
     that recompute comes back falsy (e.g. every band was removed from the
     entry), the entry's OLD `load` -- computed from sets that no longer
     exist -- must not survive the edit. A stamp that contradicts its own
     entry's sets is worse than no stamp: an absent `load` degrades honestly
     to RATED everywhere it's read, while a stale one silently corrupts trend
     analysis with a number that no longer describes what was logged. So a
     falsy loadStamp deletes `load` from the result entirely, rather than
     leaving whatever was there before. */
  function applyLoadStamp(entry, loadStamp) {
    var out = assign(entry || {}, {});
    if (loadStamp) {
      out.load = loadStamp;
    } else {
      delete out.load;
    }
    return out;
  }

  /* Did the equipment change between two sessions, and by how much?
     The WARNING is worth more than a correction: an 18-36% shift the model can
     only estimate is better flagged than silently modelled away. */
  /* BELT-AWARE since 2026-08-03, and it had to become so because it was
     confidently wrong on screen.

     This function used to report gearPathDelta unconditionally. gearPathDelta is
     the REFERENCE-STRAIN quantity, which the belt path never consults -- so on a
     belt lift the banner described a mechanism that does not apply to the lift
     AND inverted the answer. Greg's real screen, swapping the Acacia plate for
     the Qdeck on a belted split squat, read "about 0.8in of band path, which
     makes the same band LIGHTER". The Qdeck consumes MORE band, so it leaves
     LESS reach, so the same band is stretched FURTHER at the same attachment
     height: it is the HEAVIER setup. Same failure as the belt bug itself -- a
     number produced by the wrong path, stated without hedging.

     `mode` names the currency, so no caller can render the wrong sentence:

       "path"         neither setup is a belt setup. deltaIn is band path, as
                      before, and positive still means heavier.
       "belt"         both are belt setups. deltaIn is the change in STRETCH at
                      a fixed attachment height, i.e. -(reachNow - reachPrev),
                      so positive still means heavier and callers keep one sign
                      convention. reachPrev/reachNow are exposed for the text.
       "incomparable" the setup gained or lost its belt, or is a belt setup with
                      no band logged yet. The two states are not measured in the
                      same units and there is no honest single number, so
                      `direction` is "unknown" and deltaIn is null. Callers must
                      say the setup changed WITHOUT quantifying it.

     opts { band, geom, doubled } is required to reach "belt"; without a band
     there is no reach to compute and it degrades to "incomparable" rather than
     falling back to the path sentence that is wrong for it. */
  /* How many set rows a FRESH exercise seeds.

     `style` is { defaultSets, volumeModel } -- the profile's TRAINING STYLE,
     passed in rather than read from a module global so this can be tested at
     all. Both apps' progDefaultSets delegate here.

     Precedence, and why:
       1. An explicit defaultSets is the user's own answer and beats
          everything, including the HIT rule below. A HIT trainee who
          deliberately types 2 means 2.
       2. volumeModel "hit" seeds ONE. HIT is one set carried to momentary
          muscular failure; a block prescribing three is the philosophy being
          opted out of, not an argument against it. ADDED 2026-08-20 -- until
          then this function never consulted volumeModel at all, so a profile
          with defaultSets cleared to null seeded the program's three while
          the ANALYZER, which does read volumeModel, suppressed multi-set
          landmarks for the same profile. The two halves of the app disagreed
          about the same training philosophy, and the count nobody chose won.
       3. An explicit prog.defaultSets.
       4. A count written into the program's prose note ("3 sets, 90s rest") --
          programs 26-36 carry their real prescription that way.
       5. Otherwise 3, which is what the legacy programs assume in practice.

     Rule 5 is the only invented number here and it is now unreachable for a
     HIT profile, which is where it did the damage. */

  /* ── Unilateral exercises: which ones seed L/R set rows ──────────────────
     Two lists, because the honest answer is not the same shape for both.

     EX_UNILATERAL is structural: one arm or one leg at a time, whatever is
     hooked to the band. Alternating moves (105 Walking Lunge, 132 Alternating
     Hammer Curl) are excluded on purpose -- both sides happen inside one set.

     EX_UNILATERAL_BY_GEAR depends on the EQUIPMENT, which is Greg's ruling
     of 2026-09-01: "if using a bar then the left and right sides operate as
     one, but when using handles or dumbbells they are individually left and
     right." Wrist pronation on a bar is one movement -- both hands are on the
     same rigid object and turn together. The same exercise id on two handles
     is two independent efforts. No static list can be right for both.

     This lived as a duplicated const inside both apps until 2026-09-01, which
     is why it had no test and why the two lists were maintained by hand in two
     files. Same move, same reason, as seededSetCount below. */
  var EX_UNILATERAL = {};
  [5, 12,                  // single-arm chest press / fly
   24, 27, 29,             // single-arm row, Meadows row, single-arm pulldown
   44, 49,                 // single-arm OHP, leaning lateral raise
   63, 64, 65,             // Pallof press, with rotation, overhead
   66, 67,                 // woodchop high-to-low, reverse woodchop low-to-high
   74,                     /* tall-kneeling band rotation. Greg, 2026-11-02:
                              "the rep rotates one way only, one side at a time".
                              Missing while the whole rotational-core family beside
                              it (63-67) was tagged; found when its VIDEO was
                              swapped, which is the 2026-10-12 lesson that a clip
                              change is when sidedness is least obvious. He had
                              logged it ZERO times, so nothing is left untagged. */
   80, 91, 92,             // single-leg hip thrust, standing abduction, glute kickback
   93, 102, 103, 104, 106, 107, 108,   // lunges, Bulgarian split squat, step-up
   118,                    // single-leg RDL
   133, 146, 147, 152,     // concentration curl, 1-arm OH ext, kickback, 1-arm pushdown
   163,                    // finger extension -- the band is round ONE hand's fingers
   169,                    // single-leg calf raise
   /* 179 Lateral Neck Flexion, 2026-11-03. Until today this was a PAIR --
      179 "(Left)" and 180 "(Right)" -- two catalog entries for one
      exercise, which Greg had been logging twice per session with
      identical reps, bands, rir, gear and load stamp on both. Greg,
      2026-11-02: "I never thought having neck (left) and neck (right) as
      two different exercise made sense ... Logically I still think it
      should have just been neck unilateral as just one exercise." 180 is
      retired and the sidedness moved HERE, where it belongs.

      STRUCTURAL, not gear-conditional: a neck is not held in the hands,
      so no bar, footplate, handle or anchor says anything about whether
      one side or both are working. 177 and 178 stay bilateral -- flexion
      and extension are in the sagittal plane and have no left and right.

      THE L/R SEEDING IS RETROACTIVE HERE, uniquely. Every other collapse
      in this project landed on an id with zero logged sets; his five
      sessions were rewritten to L/R rows by
      migrate_catalog_2026-11-03.cjs, and that is safe only because both
      rows already existed and were identical. */
   179,                    // lateral neck flexion -- one side at a time
   217,                    // split squat (belt)
   220, 222,               // side plank row, bird dog (per-side)
   /* DUMBBELL LIFTS, 2026-11-17. STRUCTURAL, not gear-conditional: these
      seven are one side at a time by the shape of the movement, and no
      bar, plate, handle or anchor changes that.

      COUNT IS A SEPARATE AXIS. 271-273 hold a dumbbell in EACH HAND while
      working ONE leg, so they are L/R rows carrying a count of 2. A reader
      that derives the count from the sidedness halves the load on every
      lunge.

      257 (overhead extension) is DELIBERATELY ABSENT and Greg has now said
      so TWICE -- 2026-11-17 "it can be either one", and 2026-11-19 "257
      overhead extension always together", which is the stronger statement.
      Do not add it.

      263 (bicep curl) WAS ABSENT ON THE SAME 2026-11-17 WORDING AND IS NOW
      IN -- see the 2026-11-19 block below. The earlier ruling was not
      misread; he changed it when asked what ONE REP is rather than whether
      he could do it either way. Recorded because a comment that reads
      "deliberately absent, do not add" is exactly what a later session
      trusts, and this one was overturned by the person who wrote it. */
   258,                    // triceps kickback -- precedent: 147 band kickback
   261,                    // one-arm row -- precedent: 24 band single-arm row
   267,                    // preacher curl -- precedent: 133 concentration curl
   271, 272, 273,          // lunges and split squat -- precedent: 102-108
   275,                    // one-leg calf raise -- precedent: 169
   /* THE 2026-11-19 PASS. Greg ruled on all 31 dumbbell lifts in one go,
      after reporting that 266 started bilateral while 258 started L/R. He
      first offered a criterion -- "if it's a dumbbell default should be
      unilateral", with the test being whether a BAR can perform the movement
      -- and that criterion turned out to be the EVIDENCE rather than the
      rule. Applied mechanically it made the Arnold press and both fly
      movements one-armed, which he does not do, and it took 267 Preacher Curl
      OUT, which he does one arm at a time. So the rule is the old one from
      2026-09-01: ASK WHAT ONE REP IS. His answers, verbatim where they decide
      a row:

        251/252 flies  "95% of the time i do them both arms at the same time,
                        could do them separately but i'm ok with locking them
                        together for the sake of keeping both sides balanced"
        254 Arnold     "i've always done this one with both arms
                        simultaneously same reasoning (balance)"
        255/256/262    "half the time i do them separately for the sake of
                        focus and due to shoulder problems" -- a true 50/50,
                        so he was asked which way the card should OPEN and
                        chose L/R, so each shoulder carries its own history
                        and ANALYZE can show left against right. That matters
                        with a partial right cuff tear; it is the only one of
                        the 31 decided by what the DATA is worth rather than
                        by what one rep is.
        257 extension  "always together"
        258 kickbacks  "always separate L/R"
        259 skull      "with a bar it's always together with dumbbells ...
                        normally together but i have done them separately
                        when one side is more painful" -- NORMALLY decides it
        260/261 rows   "bent over row if with a bar together if dumbbells L/R"
                        / "one-arm row always L/R"
        263/264/267    "if with a bar then it's together if dumbbells L/R"
        265/266        "always L/R"
        271/272 lunges "it's always L/R"

      THE BAR HALF OF THOSE SENTENCES SELECTS A DIFFERENT EXERCISE, NOT A
      DIFFERENT SHAPE OF THIS ONE. Every id here is explicitly the DUMBBELL
      version, and the barbell or band version is a separate catalog id. So
      these stay STRUCTURAL and must NOT become gear-conditional: a "bar" in
      this app's GEAR is a resistance-band bar, and routing these through
      EX_UNILATERAL_BY_GEAR would let a band bar left in an inventory flip a
      dumbbell curl's shape. `test_dumbbell_catalog.cjs` pins that.

      THE LEGS ARE NOT DECIDED BY THE IMPLEMENT AT ALL. Greg: "For the legs
      it's a question of split leg or legs together for example a romanian
      deadlift can be done with a bar, one dumbbell or two dumbbells with both
      legs together or on one leg." A barbell lunge is still one leg at a
      time. So the leg rows were already right and none moved: the stance
      decides, and the catalog already separates the stances by name (273
      Split Squat, 275 One-Leg Calf Raise).

      COUNT MOVED ON THE SEVEN NEW ARM LIFTS and nowhere else -- 255, 256,
      260, 262, 263, 264, 265 all went 2 -> 1, because one arm holds one bell.
      271-273 keep 2: one leg works while BOTH hands carry iron. Count and
      sidedness remain independent axes, and a reader that derives one from
      the other halves the load on every lunge. */
   255, 256,               // lateral raise, seated lateral raise -- his call, L/R
   260,                    // bent-over row, dumbbell version -- precedent: 261
   262,                    // rear delt reverse flies -- his call, L/R
   263, 264, 265, 266,     // curl, drag, hammer, zottman -- all L/R with dumbbells
   /* FOUR FROM THE PROMOTED 226-234 BLOCK, added 2026-09-15 on Greg's report
      from doing them: 227 Cross Block "works one side and then the other",
      and 229, 231 and 232 "are all generally one side at a time".

      All four are STRUCTURAL, not gear-conditional. 229 Copenhagen Plank is
      one side by the shape of the position. 231 and 232 put the band around
      ONE foot, and no gear in this app distinguishes one foot from two -- a
      footplate or an anchor says nothing about sidedness, and a bar is not
      involved in a dorsiflexion at all. So EX_UNILATERAL_BY_GEAR would add a
      switch that nothing can ever flip, which is worse than no switch.

      227 is the same shape as 220 and 222 above, and the same reason the
      Pallof family and the woodchops are here -- a core exercise can be
      per-side without involving one arm or one leg.

      WHY ALL FOUR WERE MISSED AT ONCE: 226-234 were promoted out of the
      >=1000 custom range on 2026-08-12. That promotion moved ids and carried
      EX_GROUP_OVERRIDE and EX_CLASS_OVERRIDE across, but sidedness lives in
      a different file and a different list, and was never revisited. Anything
      promoted later needs all THREE checked, not two. */
   227, 229, 231, 232,     // cross block, Copenhagen plank, resisted
                           // dorsiflexion, posterior tibialis
   /* 234 Forearm Twist is STRUCTURAL even though every other forearm and
      wrist move is gear-conditional. Greg, 2026-09-15: "for the forearm
      twist you can't do it with a bar so it's always one side then the
      other." The gear-conditional rule exists ONLY because a bar makes two
      hands act as one rigid unit; an exercise a bar cannot perform has
      nothing for that rule to switch on, so it belongs here instead. Putting
      it in EX_UNILATERAL_BY_GEAR would let a bar that happens to be logged
      for another lift in the same session read it as bilateral. */
   234,                    // forearm twist -- no bar can do it
   /* Shoulder alternatives, 2026-09-03. Only these two of the ten were one arm
      at a time: 237 anchors the band under ONE leg and presses with the arm on
      that side, and 243 starts with the band drawn across the body so only the
      far arm can abduct. The other eight were both arms at once.

      244 JOINED THEM 2026-10-12 (Greg's ruling). The video replacement that
      day moved it from "Bent Over Rear Delt Pull" to the ALTERNATING version,
      and alternating is one arm at a time -- the name change carried the
      sidedness with it, which is the third table the 2026-09-15 lesson says to
      check and the easiest of the three to miss, because nothing about a video
      swap suggests sidedness moved. It had zero logged sets, so the L/R
      seeding is not retroactive. */
   237, 243, 244,          // lying one-arm shoulder press, cross body lateral
                           // raise, alternating bent-over rear delt pull
   /* 233 Side Plank Lateral Raise, 2026-10-12. The slot held Band Lying Y-Raise
      -- bilateral -- until the duplicate at 223 absorbed it; the side plank
      that replaced it is one side at a time by the shape of the position, the
      same reading 220 Band Side Plank Row and 222 Bird Dog already carry two
      lines up. STRUCTURAL, not gear-conditional: no bar, footplate or anchor
      makes a side plank two-sided. It had zero logged sets when this landed,
      so the L/R seeding is not retroactive for anything. */
   233,                    // side plank lateral raise
   /* 248 Banded Hip Adduction, promoted 2026-11-03 from custom 1024.
      Greg, 2026-11-02: "one side at a time."

      STRUCTURAL -- the band goes around ONE leg, and no bar,
      footplate, handle or anchor distinguishes one leg from two, so
      EX_UNILATERAL_BY_GEAR would add a switch nothing can ever flip,
      which is worse than no switch. Same reading as 231 and 232.

      247 Kneeling Alternating Side Crunch, promoted the SAME DAY from
      custom 1020, is deliberately NOT here: it alternates left and
      right WITHIN one rep, so it cannot be split into a left set and a
      right set. Greg: "Alternates back and forth doing left and right
      count as one rep." That is the 70 Banded Bicycle Crunch reading,
      and note "alternating" points the OPPOSITE way for 244, where
      alternating arms IS one arm at a time -- the word alone decides
      nothing. 247's absence is asserted in test_unilateral_gear.cjs. */
   248                     // banded hip adduction -- one leg at a time
  ].forEach(function (id) { EX_UNILATERAL[id] = true; });

  /* The gear-conditional group, each carrying the answer for when NO gear is
     recorded at all. Three states, not two (Greg, 2026-09-01, after testing
     161 in the browser):

         a bar             -> TOGETHER. Both hands are on one rigid object and
                              it turns as a unit.
         handles/dumbbells -> SEPARATE. Two independent efforts.
         nothing recorded  -> the exercise's own default, below.

     The third state is what the first implementation got wrong. It applied
     48's default -- together -- to the whole group, and 48 is the exception,
     not the rule: "these only occasionally use any gear that would give away
     whether or not it's separate or together, only consider if using
     handles/dumbbells that it should be separate, otherwise default to
     together" (Greg, on 48 specifically). For the wrist and hand work the
     opposite holds, because the common case is the band held DIRECTLY in the
     hands with no gear in the path at all -- and that is one hand at a time.

     Anything else in the path (a footplate, an anchor, a belt) says nothing
     either way, so it falls through to the default too.

     163 Finger Extension is absent DELIBERATELY -- it is on the unconditional
     list, always one hand whatever is held. 166 Band Farmer's Carry Hold is
     absent DELIBERATELY too: it is held in both hands at once even when those
     hands are on handles, so per-side rows would be noise. The side chip still
     covers a suitcase carry. */
  var EX_UNILATERAL_BY_GEAR = {
    48:  "bilateral",   // band lateral raise -- usually both arms on the band itself
    157: "sided",       // wrist curl
    158: "sided",       // reverse wrist curl
    159: "sided",       // radial deviation
    160: "sided",       // ulnar deviation
    161: "sided",       // wrist pronation
    162: "sided",       // wrist supination
    164: "sided",       // grip crush -- one hand crushes
    /* 165 flipped from "bilateral" to "sided" on 2026-09-15, Greg: "the
       reverse curl should be handled the same way." It STAYS gear-conditional
       rather than joining 234 on the structural list, and the difference is
       real: a bar CAN perform a reverse curl, with both hands on one rigid
       object, so the bar rule must keep working here. 234 is structural only
       because no bar can perform a forearm twist at all.

       What changed is the answer when NO gear is recorded. The old
       "bilateral" assumed the band is held in both hands, which is one way to
       do it; Greg's ruling is that the honest fallback for this whole family
       is one side then the other. It now matches 157-162 and 164, so every
       wrist and forearm move in the group answers the same way when nothing
       is known -- the inconsistency was the thing worth removing. */
    165: "sided"        // reverse curl (forearm focus)
  };

  /* There is NO `dumbbell` gear type: inferGearType has no rule for it and
     GEAR_CATALOG has no such item, so a free-typed "Dumbbells" is typed
     `other`. Matching the NAME as well as the type is what makes the rule work
     for gear nobody has modelled -- and because the name is hand-typed by
     whoever added the item, it has to survive how people actually type it:
     the one-b misspelling "dumbell", and the "DB"/"KB" abbreviations, both of
     which read as a BAR under a stricter pattern and silently gave the wrong
     answer. `\b` on the abbreviations keeps them from matching inside a word.
     Widened after the final review, 2026-09-01. */
  var GEAR_SIDED_RE = /dumb\s*-?b?ells?\b|kettle\s*-?bells?\b|\bdbs?\b|\bkbs?\b/i;

  /* `items` is RESOLVED inventory objects, not the stored gear ids -- the
     stored array is ids alone and carries no type. An id that no longer
     resolves arrives as undefined and is skipped rather than thrown on. */
  function gearIsSided(items) {
    var arr = items || [], i, g;
    for (i = 0; i < arr.length; i++) {
      g = arr[i];
      if (!g) continue;
      if (g.type === "handle") return true;
      if (GEAR_SIDED_RE.test(g.name || "")) return true;
    }
    return false;
  }

  /* A bar in the path is the one positive signal that the sides move as one. */
  function gearHasBar(items) {
    var arr = items || [], i;
    for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].type === "bar") return true;
    return false;
  }

  function isGearConditional(id) {
    return EX_UNILATERAL_BY_GEAR[Number(id)] !== undefined;
  }

  /* gearItems is OPTIONAL. Absent or empty, a gear-conditional exercise falls
     to its own default in EX_UNILATERAL_BY_GEAR -- together for 48 and the
     reverse curl, separate for the wrist and hand work, where the common case
     is the band held directly in the hands. */
  function isUnilateral(id, gearItems) {
    var n = Number(id), def = EX_UNILATERAL_BY_GEAR[n];
    if (EX_UNILATERAL[n]) return true;
    if (def === undefined) return false;
    if (gearIsSided(gearItems)) return true;    // handles or dumbbells
    if (gearHasBar(gearItems)) return false;    // one rigid object, one movement
    return def === "sided";                     // nothing recorded -> the default
  }

  /* "Nothing has been logged into this card yet", which is what makes it safe
     to re-derive its shape from the gear currently picked. A row carrying only
     a `side` is still untouched -- so a chip tapped on an empty row is lost if
     gear then changes. Accepted 2026-09-01: changing gear reshapes a card you
     have not logged into yet. `reps` holds the count whatever the unit is, so
     a timed exercise needs no special case. */
  function rowsUntouched(sets) {
    var arr = sets || [], i, s;
    for (i = 0; i < arr.length; i++) {
      s = arr[i] || {};
      if (s.reps > 0) return false;
      if ((s.bands || []).length) return false;
      if (Array.isArray(s.segments)) return false;
      if (s.partials) return false;
      if (Array.isArray(s.also) && s.also.length) return false;
    }
    return true;
  }

  /* What shape is this card in, and is it still safe to RESHAPE from the gear
     currently picked? Returns "bilateral", "sided", or null for do-not-touch.

     Two bugs live in the history of this function and both are worth keeping
     in view, because they pull in opposite directions.

     1. rowsUntouched ALONE WAS TOO LOOSE. It inspects only reps, bands,
        segments and partials, so it stayed true after a side chip was tapped,
        after + SET (whose new row seeds reps:0, bands:[]), and after a set was
        removed -- and the caller then discarded the stored array and re-seeded
        on the very next render, the one the write itself triggers. On the nine
        gear-conditional ids the side chip was inert, + SET did nothing, and
        removing a set snapped back. Hence the row-count and side-pattern
        checks below.

     2. REQUIRING EMPTY BANDS WAS TOO STRICT, and it made the whole feature
        unreachable. Greg added 161 in TODAY, picked a band, then picked
        handles, and the card never changed -- because the band read as "you
        have started logging". Picking a band is EQUIPMENT SELECTION and it is
        the first thing anyone does on a card; typing reps is logging. So bands
        do not disqualify a reshape, and seedBandsOf carries them across it.
        Found in his browser, 2026-09-01, after the suite was green.

     The caller must ALSO check that the wanted sidedness differs from the
     returned one before reshaping. Reshaping when the shape is already right
     would rewrite the rows every render, and would collapse per-side band
     choices onto whichever side came first. */
  function seedState(sets, n) {
    var arr = sets, count = Math.max(1, n || 1), i, s;
    if (!arr || !arr.length) return null;
    for (i = 0; i < arr.length; i++) {
      s = arr[i] || {};
      if (s.reps > 0) return null;
      if (s.partials) return null;
      if (Array.isArray(s.segments)) return null;
      if (s.drop === true) return null;
      if (s.doubled) return null;
      if (s.intensifier && s.intensifier !== "straight") return null;
      if (Array.isArray(s.also) && s.also.length) return null;
    }
    if (arr.length === count) {
      for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].side) return null;
      return "bilateral";
    }
    if (arr.length === count * 2) {
      for (i = 0; i < arr.length; i++) {
        if (!arr[i] || arr[i].side !== (i % 2 === 0 ? "L" : "R")) return null;
      }
      return "sided";
    }
    return null;
  }

  /* The band stack to carry across a reshape: the first non-empty one on the
     card. A reshape only runs while nothing is logged and only when the
     sidedness actually changes, so at most one distinct stack is in play --
     the moment two sides carry different bands the shape already matches the
     gear and seedState's caller leaves the rows alone. */
  function seedBandsOf(sets) {
    var arr = sets || [], i, b;
    for (i = 0; i < arr.length; i++) {
      b = (arr[i] || {}).bands;
      if (b && b.length) return b.slice();
    }
    return [];
  }

  /* Decides the L/R SHAPE only. `mk` builds one row in the CALLING FORM's
     shape and the caller owns it: TODAY seeds rir, LOG PAST SESSION seeds
     drop:false and no rir, and unifying them would stamp rir onto every set
     saved through LOG PAST SESSION -- its saveEntry writes rir whenever it is
     set -- changing progression for every back-logged session. */
  function seedRows(id, n, gearItems, mk) {
    var count = Math.max(1, n || 1), out = [], i, l, r;
    var sided = isUnilateral(id, gearItems);
    for (i = 0; i < count; i++) {
      if (sided) {
        l = mk(); l.side = "L"; out.push(l);
        r = mk(); r.side = "R"; out.push(r);
      } else {
        out.push(mk());
      }
    }
    return out;
  }

  function seededSetCount(prog, style) {
    var s = style || {};
    if (typeof s.defaultSets === "number" && s.defaultSets > 0) {
      return Math.min(s.defaultSets, 10);
    }
    if (s.volumeModel === "hit") return 1;
    if (prog && typeof prog.defaultSets === "number" && prog.defaultSets > 0) {
      return Math.min(prog.defaultSets, 10);
    }
    var m = prog && prog.note && String(prog.note).match(/(\d+)(?:\s*-\s*\d+)?\s*sets?\b/i);
    if (m) { var n = parseInt(m[1], 10); if (n > 0 && n <= 10) return n; }
    return 3;
  }

  /* ── BAND STACK EDITING ────────────────────────────────────────────────
     A stack is a MULTISET of band ids: a repeated id is TWO PHYSICAL BANDS of
     that model, side by side. The FOLD is not here -- `doubled` lives on the
     set row and is an independent axis.

     These three were inline in BandPicker until 2026-08-20, where no test
     could reach them, and a real defect hid there the whole time: the band
     list row called the remove-everything path whenever the band was already
     selected, so tapping a band a second time -- the obvious way to ask for
     two of it -- deleted it instead. Greg hit it logging a Romanian deadlift
     with two Serious Steel 20in bands: "it took one or none."

     `opts.lengthOf(id)` returns the band's length or null. `opts.maxPerBand`
     caps copies of one model. All three return a NEW array. */

  function stackCountOf(selected, id) {
    var n = 0;
    (selected || []).forEach(function (x) { if (x === id) n++; });
    return n;
  }

  /* The length every band in this stack must match, or null when the stack is
     empty and anything is allowed. */
  function stackLengthOf(selected, opts) {
    var first = (selected || [])[0];
    if (first == null) return null;
    return opts.lengthOf(first);
  }

  function stackAdd(selected, id, opts) {
    var cur = (selected || []).slice();
    var max = (opts && opts.maxPerBand) || 4;
    if (stackCountOf(cur, id) >= max) return cur;

    var want = opts.lengthOf(id);
    var need = stackLengthOf(cur, opts);
    /* An id the catalog does not know has a null length. It is refused into a
       non-empty stack rather than waved through: treating "unknown" as
       "matches everything" is how a mixed-length stack gets built silently,
       and the summed load estimate would then be quietly meaningless. */
    if (need != null && want !== need) return cur;

    /* Insert beside the existing copies so one model's bands stay contiguous;
       the chip UI groups by id anyway, but a stable order keeps the stored
       array readable in a backup. */
    var last = -1;
    for (var i = 0; i < cur.length; i++) if (cur[i] === id) last = i;
    if (last < 0) cur.push(id);
    else cur.splice(last + 1, 0, id);
    return cur;
  }

  function stackRemoveOne(selected, id) {
    var cur = (selected || []).slice();
    for (var i = cur.length - 1; i >= 0; i--) {
      if (cur[i] === id) { cur.splice(i, 1); return cur; }
    }
    return cur;
  }

  function stackRemoveAll(selected, id) {
    return (selected || []).filter(function (x) { return x !== id; });
  }

  /* Ordered substitute candidates for one scheduled exercise.

     Three bands: same muscle group AND same iso/comp class; same group, other
     class; then everything else, which is withheld unless the caller asks for
     it. Each band is sorted by NAME, because the reader is scanning for a lift
     they already know by name and an id ordering would scatter them.

     Group and class are used rather than a curated per-exercise table on
     purpose. Both already cover every exercise and are maintained for other
     reasons, so this ordering cannot go stale. The curated tables elsewhere in
     this module -- BELT_EXTENDERS, PLATE_GRIP_DEFAULT -- earn their cost
     because a wrong value there is APPLIED SILENTLY to a load figure. Here the
     output is a list a person reads and then chooses from, so an imperfect
     ordering is visible and correctable in the moment rather than frozen onto
     a stamp.

     ctx supplies allExerciseIds(), groupOf(id), classOf(id) and nameOf(id),
     the same callback style as bandOf / gearOf / bandGeomOf.
     opts is { showAll: Boolean }, default false. */
  function substituteCandidates(exId, ctx, opts) {
    opts = opts || {};
    var id = Number(exId);
    var g = ctx.groupOf(id);
    var label = g ? g.label : null;
    var cls = ctx.classOf(id);
    var b1 = [], b2 = [], b3 = [];
    (ctx.allExerciseIds() || []).forEach(function (other) {
      other = Number(other);
      if (other === id) return;
      var og = ctx.groupOf(other);
      var ol = og ? og.label : null;
      /* A null group never matches a null group: an exercise the tables do not
         know is not "the same group" as another unknown one. Without this both
         fall into band 1 together and the picker offers a confident pairing
         off two absences. */
      if (label != null && ol === label && ctx.classOf(other) === cls) b1.push(other);
      else if (label != null && ol === label) b2.push(other);
      else b3.push(other);
    });
    function byName(a, b) {
      return String(ctx.nameOf(a)).localeCompare(String(ctx.nameOf(b)));
    }
    return {
      sameGroupSameClass: b1.sort(byName),
      sameGroup: b2.sort(byName),
      other: opts.showAll ? b3.sort(byName) : [],
    };
  }

  function gearChange(ctx, prevGearIds, nowGearIds, opts) {
    var a = (prevGearIds || []).slice().sort().join(",");
    var b = (nowGearIds || []).slice().sort().join(",");
    var o = opts || {};
    /* A BAND PATH change moves the load with the gear id list untouched -- the
       same plate threaded through its slots instead of wrapped end to end is
       4.25in less band consumed on the Clench -- so the identity test has to
       include it or the banner never fires at all.

       Both sides normalise through plateBandPathOf, so an UNSET key and an
       explicit default compare EQUAL: merely opening the picker and
       re-selecting the default must not report a phantom setup change. */
    var itPrev = beltPlateOf(prevGearIds, ctx.gearOf);
    var itNow  = beltPlateOf(nowGearIds, ctx.gearOf);
    var pathPrev = itPrev ? plateBandPathOf(itPrev, o.prevBandPath) : null;
    var pathNow  = itNow  ? plateBandPathOf(itNow,  o.bandPath)     : null;
    var kPrev = pathPrev ? pathPrev.k : null;
    var kNow  = pathNow  ? pathNow.k  : null;
    var pathChanged = kPrev !== kNow;
    /* A PRESS SETUP change moves the load with the gear id list AND the band
       path both untouched -- swapping the band from round the torso to under
       the footplate changes what pins it, which is a different `consumed`
       entirely. Without this in the identity test the banner never fires for
       it: `a === b` and nothing else noticed. */
    var isPress = pressExercise(o.exId) != null;
    var setupChanged = isPress &&
      ((o.prevPressSetup || null) !== (o.pressSetup || null));
    /* A TAPED BAND RUN change moves the load with the gear ids, the band path
       AND the press setup all untouched -- the same bench at a different
       notch. Measured 2026-10-30 in a browser: setting 1 (49.5in) against
       setting 8 (57.75in) on one band is 19.9 lb against 27.9 lb, a 40%
       move, and without this clause `gearChange` returned null for it.

       That is the exact argument the setupChanged line above was added with
       on 2026-09-15, and the exact hole: `a === b` and nothing else noticed.
       The 2026-10-29 design doc said this function "needs no edit" because it
       already refuses to PRICE a press -- true, and about a different thing.
       Refusing to price is what the banner says once it has decided to
       appear; this test decides whether it appears at all.

       finitePos on BOTH sides, not a bare `||` null-coalesce: an unset run
       and a run of 0 are the same fact (nothing taped), and a "55" that
       pressTerms would refuse must not read as a change either. */
    var travelPrev = finitePos(o.prevPressTravel) ? o.prevPressTravel : null;
    var travelNow  = finitePos(o.pressTravel)     ? o.pressTravel     : null;
    var travelChanged = isPress && travelPrev !== travelNow;
    if (a === b && !pathChanged && !setupChanged && !travelChanged) return null;
    var names = function (list) {
      return (list || []).map(function (id) {
        var g = ctx.gearOf ? ctx.gearOf(id) : null;
        return g ? g.name : id;
      });
    };
    var out = { changed: true, prev: names(prevGearIds), now: names(nowGearIds) };

    /* A PRESS IS NOT PRICED BY EITHER CURRENCY THIS FUNCTION SPEAKS, so it
       refuses to quantify rather than quoting the wrong one. Measured by the
       whole-branch review 2026-09-15: a handles-to-bar swap on a press fell
       through to the `path` branch and reported `deltaIn -0.375, lighter` off
       gearPathDelta -- the reference-strain model that no longer prices this
       exercise -- when the press model makes that swap HEAVIER (the bar's
       20.375in attach span against a 20in shoulder span takes stretch from
       10.875 to 11.0625).

       This is the third time a banner has quoted a mechanism the engine had
       stopped using: the belt path on 2026-08-03, the taped band paths on
       2026-08-14, and now the press. Each time the honest answer was the same
       one the belt-gain and unknown-path branches below already give -- state
       that the setup changed and decline to put a number on it. Building a
       press delta here would be a second implementation of the press
       arithmetic living outside effectiveLoad, which is the divergence class
       this module keeps deleting. */
    if (isPress) {
      out.mode = "incomparable"; out.deltaIn = null; out.direction = "unknown";
      /* THE BAND-RUN CASE IS NAMED SEPARATELY, and that is the point of
         splitting this. "that pinning just changed" is false when the pinning
         is identical and only the bench notch moved -- a reason that names
         the wrong thing sends the reader to check the wrong setting. It is
         still `incomparable`: a delta here would be a second implementation
         of the press arithmetic outside effectiveLoad. */
      out.reason = setupChanged
        ? "a chest press is priced by where the band is pinned and how far the hands travel, and that pinning just changed"
        : travelChanged
        ? "the taped band run changed, so the hands travel a different distance; this is a different lift, not a stronger or weaker one"
        : "a chest press is priced by its own band path, which this comparison does not model";
      return out;
    }

    var beltBefore = !!(beltPlateOf(prevGearIds, ctx.gearOf) &&
                        beltBeltPresent(prevGearIds, ctx.gearOf));
    var beltAfter  = !!(beltPlateOf(nowGearIds, ctx.gearOf) &&
                        beltBeltPresent(nowGearIds, ctx.gearOf));

    if (beltBefore !== beltAfter) {
      out.mode = "incomparable"; out.deltaIn = null; out.direction = "unknown";
      out.reason = beltAfter ? "this setup adds a belt; the previous one had none"
                             : "the previous setup used a belt and this one does not";
      return out;
    }

    /* A key naming no real path cannot be priced against one that does. */
    if ((o.prevBandPath && itPrev && !pathPrev) || (o.bandPath && itNow && !pathNow)) {
      out.mode = "incomparable"; out.deltaIn = null; out.direction = "unknown";
      out.reason = "the recorded band path is not one this footplate offers";
      return out;
    }

    if (beltBefore && beltAfter) {
      var band = o.band || null;
      var pPrev = resolveGearDims(beltPlateOf(prevGearIds, ctx.gearOf));
      var pNow  = resolveGearDims(beltPlateOf(nowGearIds, ctx.gearOf));
      var body  = ctx.body || null;
      /* The chosen paths, not the legacy whole-plate arithmetic. Until
         2026-08-14 this quoted a delta computed off numbers effectiveLoad had
         already stopped using -- the same divergence class as the picker
         computing one reach while the engine computed another. */
      var rPrev = (band && pPrev && body)
        ? beltReach(band, o.geom || null, pPrev, !!o.doubled, body, null, pathPrev) : null;
      var rNow = (band && pNow && body)
        ? beltReach(band, o.geom || null, pNow, !!o.doubled, body, null, pathNow) : null;
      if (!finitePos(rPrev) || !finitePos(rNow)) {
        out.mode = "incomparable"; out.deltaIn = null; out.direction = "unknown";
        out.reason = !band ? "no band logged yet, so the band's reach is unknown"
                   : (!body ? "body measurements are not set"
                            : "this band cannot be rigged on one of these footplates");
        return out;
      }
      out.mode = "belt";
      out.reachPrev = rPrev;
      out.reachNow = rNow;
      /* Negated on purpose: LESS reach is MORE stretch. Keeping "positive means
         heavier" identical across both modes is what lets one banner read the
         sign without knowing which path produced it. */
      out.deltaIn = rPrev - rNow;
      out.direction = out.deltaIn > 0 ? "heavier"
                    : (out.deltaIn < 0 ? "lighter" : "unknown");
      return out;
    }

    /* A band-path change with no belt in the rig. The reach branch above is
       gated on a belt on BOTH sides, and widening that gate would change what
       the banner says for every ordinary elevation rig -- a separate decision,
       deliberately not taken here. Falling through to gearPathDelta instead
       would be worse than useless: that function never consults the band path,
       so it would quote a confident ZERO for a change worth inches of reach.
       Refusing to quantify is the same posture as the 2026-08-03 fix that
       stopped this banner reporting a belt swap in reference-strain currency. */
    if (pathChanged) {
      out.mode = "incomparable"; out.deltaIn = null; out.direction = "unknown";
      out.reason = "the band path changed, and without a belt this setup has " +
                   "no single comparable number";
      return out;
    }

    /* An adjustable item with no position chosen on EITHER side. gearPathDelta
       would price it at zero inline length and the banner would quote a
       confident number for a strap that spans 3.94in to 26.38in depending on
       one unanswered question. The banner's existing discipline applies: say
       the setup changed, refuse to quantify it, name the reason. */
    var adjPrev = gearAdjustableUnset(prevGearIds, ctx.gearOf, o.opening);
    var adjNow  = gearAdjustableUnset(nowGearIds, ctx.gearOf, o.opening);
    var adjBad = adjPrev || adjNow;
    if (adjBad) {
      out.mode = "incomparable"; out.deltaIn = null; out.direction = "unknown";
      out.reason = "no opening is set for the " +
                   gearItemName(adjBad) +
                   ", so its inline length is unknown";
      return out;
    }

    var da = gearPathDelta(prevGearIds, ctx.gearOf, o.opening);
    var db = gearPathDelta(nowGearIds, ctx.gearOf, o.opening);
    out.mode = "path";
    out.deltaIn = db - da;
    /* Positive delta = more stretch = heavier at the same body position. */
    out.direction = (db - da) > 0 ? "heavier" : ((db - da) < 0 ? "lighter" : "unknown");
    return out;
  }

  /* ---- progressive-resistance stack search ------------------------------
     A port of the BandStack engine that already exists three times in this
     project (Rails `BandStack.suggestions`, `resistance_bands.c`, and the
     generated static /bands page) into the one place the decision is actually
     made. The app's own suggestProgression offered "next band up in the same
     brand+length family, or add the lightest band you own"; measured over the
     128 parseable catalog entries, same brand+length step-ups are a MEDIAN
     +43%, mean +52%, max +270%, with 76% of all steps over +25%. Serious Steel
     #0 to #1 is +135%. That turns READY TO PROGRESS into a jump the lifter
     cannot absorb, and the same engine then flags STALLED three sessions later.

     Ranking, identical to the other three implementations so all four agree:
       - candidate must be strictly heavier than the current stack
       - target window is +5%..+15% on SINGLED TOP END, ideal +10%
       - in-window score is the integer |10*candMax - 11*curMax|; out-of-window
         candidates rank after all in-window ones, by smallest step up
       - key = [outOfWindow, score, bandCount, max, min], lexicographic, low wins
       - dedup on identical (min,max) totals
     All scoring is integer so there is no float-comparison drift between the
     four implementations.

     DOUBLING IS DELIBERATELY NOT OFFERED. The app models a doubled band as 2x,
     which is the manufacturer's convention at matched PERCENTAGE elongation; at
     the matched ABSOLUTE length a human ROM actually produces, the true ratio
     is 5.3x-13.1x. Suggesting "double it" as a +10% step would be wrong by
     most of an order of magnitude. See the doubled-band note in the UI. */
  var STACK_MAX = 4;            // realistic bar/anchor limit; also caps the search
  var STACK_SUGGESTIONS = 3;

  /* The search always runs to the full STACK_MAX depth so this implementation
     stays byte-identical to the Rails / C / static ones - verified against
     BandStack.suggestions on the real 71-band 41" pool. That worst case
     (~1.03M combinations, no MY BANDS set) measures ~130ms here, roughly half
     Ruby's, so it is memoised rather than depth-limited: reducing the depth
     would have made the four implementations disagree exactly when the pool is
     widest. With MY BANDS set the pool is a handful of bands and the search is
     sub-millisecond. */
  var _STACK_MEMO = {};
  function stackKey(curBands, poolBands, opts) {
    return (curBands || []).map(function (b) { return b.id; }).sort().join(",") + "|" +
           (poolBands || []).map(function (b) { return b.id + ":" + b.res; }).join(",") + "|" +
           ((opts && opts.count) || "") + ":" + ((opts && opts.maxStack) || "");
  }

  /* curBands / poolBands are band OBJECTS. poolBands must already be filtered
     to one loop length (bands only stack when lengths match) and de-duplicated.
     Returns up to 3 { bands, min, max, pct, inWindow }, best first. */
  function stackSuggestions(curBands, poolBands, opts) {
    var memoK = stackKey(curBands, poolBands, opts);
    if (_STACK_MEMO[memoK]) return _STACK_MEMO[memoK];
    var result = stackSuggestionsUncached(curBands, poolBands, opts);
    _STACK_MEMO[memoK] = result;
    return result;
  }
  function stackSuggestionsUncached(curBands, poolBands, opts) {
    var pool = (poolBands || []).filter(function (b) { return b && parseResRange(b.res).max > 0; });
    if (!pool.length) return [];
    var want = (opts && opts.count) || STACK_SUGGESTIONS;
    var depth = Math.min((opts && opts.maxStack) || STACK_MAX, pool.length);

    var mins = pool.map(function (b) { return parseResRange(b.res).min; });
    var maxs = pool.map(function (b) { return parseResRange(b.res).max; });
    var curMax = (curBands || []).reduce(function (a, b) { return a + parseResRange(b.res).max; }, 0);

    /* Positions of the current stack inside the pool, so the identical stack is
       not offered back. null when it is not wholly inside the pool. */
    var curPos = null;
    if (curBands && curBands.length) {
      var used = {}, pos = [];
      var okAll = curBands.every(function (cb) {
        for (var i = 0; i < pool.length; i++) {
          if (pool[i].id === cb.id && !used[i]) { used[i] = 1; pos.push(i); return true; }
        }
        return false;
      });
      if (okAll) { pos.sort(function (a, b) { return a - b; }); curPos = pos.join(","); }
    }

    var winLo = curMax * 105, winHi = curMax * 115;
    var best = [], worst = null;

    function keyCmp(a, b) {
      for (var i = 0; i < a.length; i++) { if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; }
      return 0;
    }
    function refreshWorst() {
      worst = null;
      if (best.length < want) return;
      best.forEach(function (c) { if (!worst || keyCmp(c.key, worst.key) > 0) worst = c; });
    }

    var combo = [];
    function walk(start, n) {
      if (combo.length === n) {
        var maxS = 0, i;
        for (i = 0; i < n; i++) maxS += maxs[combo[i]];
        if (maxS <= curMax) return;                       // must be heavier
        if (curPos !== null && combo.join(",") === curPos) return;

        var m100 = maxS * 100, w, sc;
        if (m100 >= winLo && m100 <= winHi) { w = 0; sc = Math.abs(maxS * 10 - curMax * 11); }
        else                                { w = 1; sc = maxS - curMax; }
        // Cheap reject on the two leading key fields, before any allocation.
        if (worst && (w > worst.key[0] || (w === worst.key[0] && sc > worst.key[1]))) return;

        var minS = 0;
        for (i = 0; i < n; i++) minS += mins[combo[i]];
        var key = [w, sc, n, maxS, minS];

        var dup = null;
        for (i = 0; i < best.length; i++) {
          if (best[i].min === minS && best[i].max === maxS) { dup = best[i]; break; }
        }
        if (dup) {
          if (keyCmp(key, dup.key) < 0) {
            dup.key = key; dup.idx = combo.slice(); dup.inWindow = (w === 0);
            refreshWorst();
          }
          return;
        }
        if (worst) {
          if (keyCmp(key, worst.key) >= 0) return;
          best.splice(best.indexOf(worst), 1);
        }
        best.push({ key: key, idx: combo.slice(), min: minS, max: maxS, inWindow: (w === 0) });
        refreshWorst();
        return;
      }
      for (var j = start; j < pool.length; j++) { combo.push(j); walk(j + 1, n); combo.pop(); }
    }
    for (var n = 1; n <= depth; n++) walk(0, n);

    best.sort(function (a, b) { return keyCmp(a.key, b.key); });
    return best.map(function (c) {
      return {
        bands: c.idx.map(function (j) { return pool[j]; }),
        min: c.min, max: c.max, inWindow: c.inWindow,
        pct: curMax ? ((c.max - curMax) / curMax) * 100 : null
      };
    });
  }

  /* ---- set shape helpers ------------------------------------------------
     A set is either plain ({reps, bands}) or segmented ({segments:[...]}) for
     drop sets. Every reader goes through setSegments so both shapes work. */
  function setSegments(s) {
    if (s && Array.isArray(s.segments) && s.segments.length) return s.segments;
    /* THE SYNTHESIZED PHASE MUST CARRY THE PHASE-LEVEL FIELDS (2026-11-07).
       A simple set IS one phase, so a `tulSec` or `cadenceSec` written on
       the set is that phase's own figure. This branch REBUILDS the phase
       field by field, so anything not named here is silently dropped -- and
       dropping tulSec would make setTul report DERIVED for a set somebody
       timed, which is a confident wrong answer rather than a missing one.

       Only the PHASE-level fields are carried. gapSec is not: there is
       nothing before a single phase. The fold, the side and the RIR are not:
       they are WHOLE-SET properties and every reader takes them off the set
       itself. */
    var g = { reps: (s && s.reps) || 0, bands: (s && s.bands) || [] };
    if (s && typeof s.tulSec === "number") g.tulSec = s.tulSec;
    if (s && s.cadenceSec) g.cadenceSec = s.cadenceSec;
    /* THE IRON IS A PHASE-LEVEL FIELD, like the bands beside it: a dumbbell
       DROP SET is a real set -- press two 40s, change to two 30s, keep
       going -- so the weight must be able to differ per phase. Named here
       because this branch rebuilds the phase FIELD BY FIELD and anything
       unnamed is dropped in silence; dropping the weight would make a
       dumbbell drop set lose its iron with no error anywhere.
       The count rides only when there is a weight: a count alone says how
       many hands were full, not how heavy they were. */
    if (s && finitePosNum(s.dbLb)) {
      g.dbLb = s.dbLb;
      if (finitePosNum(s.dbCount)) g.dbCount = s.dbCount;
    }
    return [g];
  }
  function setReps(s) {
    return setSegments(s).reduce(function (a, g) { return a + (g.reps || 0); }, 0);
  }

  /* ---- COLLAPSING A SEGMENTED SET BACK TO A STRAIGHT ONE ----------------
     setSegments' inverse, and it lives here for the reason setSegments
     does: FOUR editors perform this collapse -- the TODAY card and the
     HISTORY editor in each app -- and a rule written four times is this
     project's recurring "four editor" trap. All four call this.

     THE THREE RULES, Greg's, 2026-11-08:

       1. REPS SUM and BANDS COME FROM PHASE 0. Unchanged; that is what the
          four editors already did.
       2. tulSec IS THE SUM ONLY WHEN EVERY PHASE CARRIES ONE. Then it
          genuinely is the set's measured time, and it is the SAME figure
          the HISTORY suffix already prints for the uncollapsed set, so the
          two surfaces agree about one set. If only SOME phases carry one,
          tulSec IS DROPPED: a plain set has no way to express a partial
          measurement, and keeping the sum would claim the whole set was
          timed. `dropped` says that happened so the caller can warn.
       3. cadenceSec COMES FROM PHASE 0, and the caller applies it only
          where the set does not already carry one -- a set-level override
          is the lifter's own and must not be overwritten by a phase's.

     WHAT WENT WRONG WITHOUT IT (reviewed and reproduced 2026-11-08): the
     collapse summed the reps and took the bands and dropped tulSec and
     cadenceSec on the floor. A drop set timed at 42s and 26s switched back
     to "-- none --" lost a real 68s measurement with nothing on screen to
     say so, and the opposite conversion left a stale set-level tulSec in
     place beside the phase copy, so a figure three edits old came back
     wearing a MEASURED badge.

     IT RETURNS A DESCRIPTION AND MUTATES NOTHING. The editors hold their
     set objects in React state and each one deletes and assigns in its own
     idiom; handing them a plain answer is what lets all four agree. */
  function collapseSegments(set) {
    var segs = (set && Array.isArray(set.segments)) ? set.segments : [];
    var timed = 0, sum = 0;
    segs.forEach(function (g) {
      if (finitePosNum(g && g.tulSec)) { timed++; sum += g.tulSec; }
    });
    var all = segs.length > 0 && timed === segs.length;
    /* The working phase, which IS phase 0 on an ordinary drop set. */
    var p0 = segs.length ? workPhase(set) : {};
    /* PARTIALS SUM, like the reps: the set-level count plus every phase's.
       The ROM is kept only when every count that exists names the same one. */
    var pt = setPartials(set), roms = {}, nRom = 0, oneRom = null;
    [set || {}].concat(segs).forEach(function (g) {
      if (!(g && g.partials > 0)) return;
      var r = partialRomOf(g) || "-";
      if (!roms[r]) { roms[r] = true; nRom++; oneRom = r; }
    });
    return {
      /* null means DELETE, the same contract tulSec has below. */
      partials: pt > 0 ? pt : null,
      partialRom: (nRom === 1 && oneRom !== "-") ? oneRom : null,
      bands: ((p0.bands) || []).slice(),
      /* THE IRON FOLLOWS THE BANDS: phase 0, the working stack. null means
         "the collapsed set carries no dumbbell", which the caller applies
         by DELETING any dbLb already on the set -- the same contract
         tulSec's null has. Returning 0 would make a band-only set claim a
         zero-pound dumbbell. */
      dbLb: finitePosNum(p0.dbLb) ? p0.dbLb : null,
      dbCount: (finitePosNum(p0.dbLb) &&
                finitePosNum(p0.dbCount)) ? p0.dbCount : null,
      reps: segs.reduce(function (a, g) { return a + ((g && g.reps) || 0); }, 0),
      /* null means "the collapsed set carries no measured time", which the
         caller must apply by DELETING any tulSec already on the set. */
      tulSec: all ? sum : null,
      cadenceSec: p0.cadenceSec || null,
      phases: segs.length,
      timedPhases: timed,
      /* A MEASUREMENT IS ABOUT TO BE LOST. True only for a PARTIAL
         measurement: all-timed keeps the sum, none-timed had nothing. */
      dropped: timed > 0 && !all,
      droppedSec: (timed > 0 && !all) ? sum : null
    };
  }
  /* ---- THE WORKING PHASE ------------------------------------------------
     The first phase with at least one FULL rep (Greg, 2026-11-29). On an
     ordinary drop set that is phase 1, so nothing logged before this moved.
     -1 when the set has none, AND when a phase BEFORE it was logged as pure
     seconds: that is 30-10-30's eccentric bookend, and the set stays out of
     the judgment exactly as it always has. */
  function workPhaseIndex(s) {
    var segs = setSegments(s), i, g;
    for (i = 0; i < segs.length; i++) {
      g = segs[i] || {};
      if (isFinite(g.reps) && g.reps > 0) return i;
      if (typeof g.secs === "number") return -1;
    }
    return -1;
  }
  /* The phase every display and every price reads: the working phase, or
     phase 1 while there is none yet (a set still being typed in). */
  function workPhase(s) {
    var i = workPhaseIndex(s);
    return setSegments(s)[i > 0 ? i : 0] || {};
  }
  /* Partial reps and NO full rep anywhere: no load record, no judgment. */
  function partialsOnly(s) {
    return setPartials(s) > 0 && !(setReps(s) > 0);
  }
  /* The phases a TOP LOAD may come from: the working phase and everything
     after it, never a heavier phase that moved no full rep. */
  function loadPhases(s) {
    if (partialsOnly(s)) return [];
    var i = workPhaseIndex(s), segs = setSegments(s);
    return i > 0 ? segs.slice(i) : segs;
  }

  /* Display band stack = the WORKING PHASE's bands (the first segment's on
     an ordinary drop set); later segments are the drop-downs. */
  function setBands(s) { return workPhase(s).bands || []; }
  /* Display dumbbell = the WORKING PHASE's iron, exactly as setBands takes the
     working band stack from phase 0. Later phases are the drop-downs.
     Returns null rather than a zeroed object, so a caller cannot print
     "0 lb" for a set that had no dumbbell at all. */
  function setDumbbell(s) {
    var p0 = workPhase(s);
    if (!finitePosNum(p0.dbLb)) return null;
    return {
      each: p0.dbLb,
      count: finitePosNum(p0.dbCount) ? Math.round(p0.dbCount) : 1
    };
  }
  /* ONE WORDING for "what iron was on this set", used by both apps' HISTORY
     lines and by the printed report. Two spellings of one phrase is the
     defect this project keeps paying for. NULL means there was no dumbbell,
     so a caller prints nothing rather than "0 x 0 lb".
     Takes a SET or a PHASE: setDumbbell reads phase 0 of a set, and a phase
     passed directly has no segments of its own, so the same call serves the
     set line and the per-phase lines below it. */
  function dumbbellSetPhrase(s) {
    var d = setDumbbell(s);
    return d ? (d.count + " x " + d.each + " lb") : null;
  }
  function setIntens(s) {
    if (s && s.intensifier) return s.intensifier;
    return (s && s.drop) ? "drop_set" : "straight";
  }
  function isPlainSet(s) { return setIntens(s) === "straight"; }

  /* ---- MORE THAN ONE INTENSIFIER ON A SET (2026-11-29) ------------------
     `intensifier` stays the FIRST choice, a string, so every reader written
     before this still works. `also` holds the rest, in the order chosen: at
     most three, absent when empty, and meaningless without a first choice. */
  var ALSO_MAX = 3;
  function intensAll(s) {
    var first = setIntens(s);
    if (first === "straight") return [];
    var out = [first];
    ((s && Array.isArray(s.also)) ? s.also : []).forEach(function (k) {
      if (typeof k === "string" && k && k !== "straight" &&
          out.indexOf(k) < 0 && out.length <= ALSO_MAX) out.push(k);
    });
    return out;
  }
  function hasIntens(s, k) { return intensAll(s).indexOf(k) >= 0; }
  /* The list after one dropdown changes. Slot 0 is the first dropdown;
     "straight" (or nothing) removes that choice and the rest close up, so
     clearing the first one PROMOTES the second and loses nothing. */
  function intensAfter(s, slot, k) {
    var list = intensAll(s);
    if (!k || k === "straight") list.splice(slot, 1);
    else list[Math.min(slot, list.length)] = k;
    return list.filter(function (x, i) { return list.indexOf(x) === i; })
               .slice(0, ALSO_MAX + 1);
  }
  /* MUTATES the editors' fresh copy. Never leaves an empty array or an
     undefined behind -- Firestore refuses undefined. */
  function applyIntens(n, list) {
    delete n.drop;
    if (list.length) n.intensifier = list[0]; else delete n.intensifier;
    if (list.length > 1) n.also = list.slice(1); else delete n.also;
    return n;
  }
  /* Which set fields a save may keep. */
  function alsoOf(s) { return intensAll(s).slice(1); }

  /* ---- partial reps -----------------------------------------------------
     `partials` is a count and `partialRom` says how far each one went. Both
     live on EACH PHASE, and on the set when it is a simple one. A segmented
     set logged before 2026-11-29 carries one count for the whole set. */
  var PARTIAL_ROMS = ["3/4", "1/2", "1/4"];
  function partialRomOf(g) {
    return (g && PARTIAL_ROMS.indexOf(g.partialRom) >= 0) ? g.partialRom : null;
  }
  /* "+3p" or "+3p@3/4"; "" for none. On a SEGMENTED set this is the total
     and names no ROM, because the phases may differ. */
  function partialsPhrase(s) {
    var p = setPartials(s);
    if (!p) return "";
    var rom = (s && Array.isArray(s.segments)) ? null : partialRomOf(s);
    return "+" + p + "p" + (rom ? "@" + rom : "");
  }

  /* ---- superset / triset partners ---------------------------------------
     `partners` is a SET field: the ids of the PERFORMED exercises this set
     was done back to back with. Optional -- the label alone is a valid log.
     IT IS AN EXERCISE-ID REFERENCE SITE: a renumbering must rewrite it. */
  var PARTNER_MAX = { superset: 1, triset: 2 };
  function partnerMax(kind) {
    return Object.prototype.hasOwnProperty.call(PARTNER_MAX, kind) ? PARTNER_MAX[kind] : 0;
  }
  function setPartnerMax(s) {
    return intensAll(s).reduce(function (m, k) { return Math.max(m, partnerMax(k)); }, 0);
  }
  function setPartners(s) {
    var max = setPartnerMax(s), out = [];
    if (!max || !Array.isArray(s.partners)) return out;
    s.partners.forEach(function (id) {
      if (finitePosNum(id) && out.indexOf(id) < 0 && out.length < max) out.push(id);
    });
    return out;
  }
  /* Leaving the superset family drops the partners; triset -> superset keeps
     the first. MUTATES, for the editors' fresh copy, and never leaves an
     empty array or an undefined behind -- Firestore refuses undefined. */
  function prunePartners(n) {
    var p = setPartners(n);
    if (p.length) n.partners = p; else delete n.partners;
    return n;
  }
  /* The new partner list after one WITH box changes. Null clears that box.
     The boxes close up, so clearing the first of two leaves one partner and
     not a hole. Returns undefined when none is left, which is what the
     editors' updateSet takes to mean "remove the field". */
  function partnersAfter(s, slot, id) {
    var p = setPartners(s).slice();
    if (finitePosNum(id)) p[slot < p.length ? slot : p.length] = id;
    else p.splice(slot, 1);
    p = p.filter(function (x, i) { return p.indexOf(x) === i; });
    return p.length ? p : undefined;
  }
  /* Greg's general rule, 2026-11-29: a superset pairs OPPOSING muscles --
     chest press with a row, curls with kickbacks, leg extensions with leg
     curls. It ORDERS the list and forbids nothing. */
  var OPPOSING = { CHEST: "BACK", BACK: "CHEST", BICEPS: "TRICEPS", TRICEPS: "BICEPS",
                   QUADS: "HAMSTRINGS", HAMSTRINGS: "QUADS" };
  function partnerOptions(exId, ids, set, groupOf) {
    function lab(id) { var g = groupOf && groupOf(id); return g && g.label; }
    var want = OPPOSING[lab(Number(exId))], first = [], rest = [], seen = {};
    /* A stored partner no longer in the session is still offered, or the box
       would show blank over a real value. */
    (ids || []).concat(setPartners(set)).forEach(function (raw) {
      var id = Number(raw);
      if (!finitePosNum(id) || id === Number(exId) || seen[id]) return;
      seen[id] = true;
      if (want && lab(id) === want) first.push(id); else rest.push(id);
    });
    return { opposing: first, other: rest };
  }
  function partnerPhrase(s, nameOf) {
    var p = setPartners(s);
    if (!p.length) return null;
    return "with " + p.map(function (id) {
      return (nameOf && nameOf(id)) || ("#" + id);
    }).join(" + ");
  }

  /* ---- the next phase of a segmented set --------------------------------
     + PHASE / DROP copies the load in hand, EXCEPT on Run the Rack, where it
     fills in the next LIGHTER one: a lighter dumbbell you own enough of, or
     the next lighter band of the same brand and length. A STACK of two or
     more bands loses its lightest (Greg, 2026-11-29). Nothing lighter, or a
     band the catalog does not know, copies the load as before. Reps start at 0
     and no time, gap or cadence is carried: a seed site carries nothing.
     An EMPTY owned list means MY BANDS was never filled in, so the whole
     catalog is offered. */
  function nextPhase(set, opts) {
    var o = opts || {}, segs = setSegments(set);
    var last = segs[segs.length - 1] || {};
    var ns = { bands: (last.bands || []).slice(), reps: 0 };
    var iron = finitePosNum(last.dbLb);
    if (iron) {
      ns.dbLb = last.dbLb;
      if (finitePosNum(last.dbCount)) ns.dbCount = last.dbCount;
    }
    if (!hasIntens(set, "run_the_rack")) return ns;
    if (iron) {
      var need = finitePosNum(last.dbCount) ? Math.round(last.dbCount) : 1, lb = null;
      (o.dumbbells || []).forEach(function (e) {
        if (e && finitePosNum(e.lb) && finitePosNum(e.qty) && e.qty >= need &&
            e.lb < last.dbLb && (lb === null || e.lb > lb)) lb = e.lb;
      });
      if (lb !== null) ns.dbLb = lb;
    } else if (ns.bands.length === 1) {
      var all = o.bands || [], cur = null, best = null;
      var owned = (o.owned && o.owned.length) ? o.owned : null;
      all.forEach(function (b) { if (b && b.id === ns.bands[0]) cur = b; });
      if (cur) all.forEach(function (b) {
        if (!b || b.brand !== cur.brand || b.lengthIn !== cur.lengthIn) return;
        if (owned && owned.indexOf(b.id) < 0) return;
        if (!(bandMid(b) < bandMid(cur))) return;
        if (!best || bandMid(b) > bandMid(best)) best = b;
      });
      if (best) ns.bands = [best.id];
    } else if (ns.bands.length > 1) {
      var low = -1, lowMid = null, known = true;
      ns.bands.forEach(function (id, i) {
        var b = null;
        (o.bands || []).forEach(function (x) { if (x && x.id === id) b = x; });
        if (!b) { known = false; return; }
        if (lowMid === null || bandMid(b) < lowMid) { lowMid = bandMid(b); low = i; }
      });
      if (known) ns.bands.splice(low, 1);
    }
    return ns;
  }

  /* THE rom_tempo FAMILY THE PROGRESSION JUDGMENT MAY SEE, with the
     straight-set-equivalent multiplier the STALL comparison credits each
     one at (Option AB, SPEC_rom_tempo_progression.md, Greg's ruling
     2026-11-10: "the proxy may EXCUSE, never PRESCRIBE").

     THE VALUES MIRROR INTENSIFIERS[k].sseMultiplier IN BOTH APPS and a
     drift guard in test_intensifier_progression.cjs pins them there in
     both directions -- the engine has no INTENSIFIERS table of its own,
     and a second copy of a constant is how two surfaces come to disagree.

     m_set IS DELIBERATELY ABSENT, NOT FORGOTTEN. Greg's logged m_set rep
     figures count EACH PARTIAL RETURN (his recall, 2026-11-10), so face
     value would overstate the set and x2.5 on top of movements would be
     wildly wrong. It stays excluded from the judgment, with a disclosure
     where the exclusion could mislead (see stallState). Do not add it on
     the strength of the apps' table carrying a 2.5 for it -- that 2.5 was
     written for rep CLUSTERS nobody logs. */
  var ROM_TEMPO_SSE = {
    one_and_quarter: 1.25,
    tempo: 1.15,
    super_slow: 1.15,
    super_slow_ecc: 1.35,
    neg_accentuated: 1.30,
    pause: 1.10
  };
  /* PLAIN-SHAPED TAGS WHOSE REPS ARE ORDINARY FULL REPS (2026-11-29).
     `partials` keeps its full reps in `reps` and the partials in the
     existing `partials` field, which no judgment reads; superset and triset
     say what was done NEXT and change nothing about this set. So all three
     count at face value for READY and for STALLED. Without this entry a
     tagged session would be invisible to both -- the 2026-11-04 defect.
     NOT here, deliberately: pre_exhaustion and iso_hold, whose treatment is
     unchanged. */
  var FACE_VALUE_INTENS = { partials: true, lengthened_partials: true,
                            superset: true, triset: true };
  /* THESE KEEP A SET OUT OF THE JUDGMENT WHATEVER THEY ARE COMBINED WITH
     (Greg, 2026-11-29). A plain set with one of them was already out by
     being in neither table above; this is what keeps it out when a second
     choice makes the set segmented. */
  var EXCLUDED_INTENS = { m_set: true, pre_exhaustion: true, iso_hold: true };
  /* The LARGEST slow-rep credit among the choices. Never a product. */
  function sseMultOf(s) {
    return intensAll(s).reduce(function (m, k) {
      return Math.max(m, ROM_TEMPO_SSE[k] || 1);
    }, 1);
  }
  /* The STALL comparison's credit for one working set: face-value reps
     times the technique's multiplier, x1 for a straight set or an ordinary
     synthesized phase. A synthesized phase carries no `intensifier` by
     construction; `sse` is there only when the set ALSO used a slow-rep
     technique. Rounded to 0.1 the way the apps' sseReps rounds.
     NEVER CONSULTED BY READY OR THE REP BAR -- sideReady reads setReps
     directly, and that asymmetry is the whole design: a multiplied figure
     may excuse a would-be stall, it must never manufacture an instruction
     to add load. */
  function sseStallReps(w) {
    var m = Math.max(sseMultOf(w), (w && finitePosNum(w.sse)) ? w.sse : 1);
    return Math.round(setReps(w) * m * 10) / 10;
  }

  /* THE WORKING SET inside a logged set -- for the PROGRESSION judgment only.

     A SEGMENTED set (drop set, rest-pause, cluster, 30-10-30) opens with a
     straight set at the top load taken to failure, and THAT PHASE IS A
     WORKING SET. Same convention `setBands` already uses for the display
     stack and the one-rep-max path uses for its rep count -- "The first
     segment IS the working set at the top load".

     BEFORE 2026-11-04 BOTH READERS DROPPED SUCH A SET OUTRIGHT, so a session
     whose every set carried an intensifier was INVISIBLE to the judgment:
     `progressionState` got an empty `working` list, so READY could not fire,
     and `isStalled` scored that session ZERO best reps -- which is never
     greater than any earlier best, so the lift read STALLED. Measured on
     Greg's real log that day: 34 Band Pull-Apart, 49 Leaning Lateral Raise
     and 135 Drag Curl all reported STALLED carrying the advice "apply a
     high-intensity technique you have not used on it recently", which is
     exactly what he had just done. 135's first phase was 12 reps against 10
     the session before -- a real improvement that clears the stall the
     moment anything reads it.

     THE ORIGINAL EXCLUSION WAS RIGHT ABOUT THE THING IT NAMED: "a correct
     drop set ends low by design and would fake a stall" is true of the LAST
     phase. It is the FIRST phase that is comparable, and nothing read it.

     Returns null -- the set still does not gate progression -- for three
     cases, each a separate fact:

       - a first phase carrying seconds AND NO positive rep count (30-10-30's
         eccentric bookend, logged as a pure iso hold). There is no rep count,
         and scoring it 0 reps is the defect above in a new coat. A phase
         carrying both seconds and a real rep count is NOT excluded by this
         rule (tightened 2026-11-07) -- it is a working set, judged on its
         reps like any other.
       - no phase with a positive rep count (2026-11-29; until then, no
         positive count on the FIRST phase). Greg tried four bands that would
         not move, then did partials, then six full reps on one band: those
         six are the working set. A heavier phase that moved no full rep is
         passed over. A seeded blank set is not a working set.
       - a set with partials and no full rep at all, in either shape.
       - any EXCLUDED_INTENS among the choices.
       - a PLAIN-SHAPED intensifier, i.e. one carrying `reps`/`bands` and no
         `segments`. Two unrelated shapes land here and BOTH STAY EXCLUDED:
         the LEGACY `drop: true` encoding recorded each phase as its own SET
         ROW (Greg's 2026-06-10 ex23 -- three rows at 3, 2 and 1 bands), so
         those rows are phases rather than sets and reading them all would
         judge the drop-downs as working sets; and the rom_tempo family (1/4
         reps, tempo, m_set) carries real reps at a real stack, but each rep
         is HARDER than a straight one, so face-value reps understate the set
         and `sseMultiplier` is what would have to be applied. Four sets in
         the log. Tracked in TODO_open_items.md, not decided here.

     SEGMENTS ARE CHECKED BEFORE `isPlainSet`, deliberately. `setIntens`
     answers "straight" for a set carrying segments but no `intensifier`, and
     for such a set `setReps` SUMS the phases -- the very inflation this
     helper exists to remove. Shape first, label second.

     The FOLD, the SIDE and the RIR are properties of the WHOLE set, so they
     carry onto the phase: the fold is whole-set by construction
     (`migrateFoldEncoding` migrates a segmented set all-or-nothing), and both
     apps' segment editors say "one RIR for the whole set". `tulSec` and
     `cadenceSec` carry too, for the OPPOSITE reason -- they belong to THIS
     phase and no other, which is exactly why the time bar can reach an
     intensifier set at all (added 2026-11-07). `gapSec` is NOT carried --
     phase 0 has no gap before it by construction. `secs` is NOT carried --
     a phase judged on reps is judged on reps. */
  function workingSetOf(s) {
    if (!s) return null;
    var segs = (Array.isArray(s.segments) && s.segments.length) ? s.segments : null;
    /* THE rom_tempo FAMILY IS ADMITTED, BY IDENTITY, AT FACE VALUE
       (Option AB, 2026-11-10). These sets carry real reps at a real stack;
       before this they were invisible, so a session logged entirely as
       tempo work could never read READY and scored ZERO best reps toward a
       stall -- the 2026-11-04 defect's last surviving corner. The two
       shapes that MUST stay excluded still are: the LEGACY `drop: true`
       row (setIntens answers "drop_set", a phase masquerading as a set)
       and m_set (absent from ROM_TEMPO_SSE on purpose -- its logged reps
       count partial returns; see the map's comment). */
    if (!segs) {
      if (partialsOnly(s)) return null;
      if (isPlainSet(s)) return s;
      return intensAll(s).every(function (k) {
        return ROM_TEMPO_SSE[k] || FACE_VALUE_INTENS[k];
      }) ? s : null;
    }
    if (intensAll(s).some(function (k) { return EXCLUDED_INTENS[k]; })) return null;
    /* WHICH PHASE: workPhaseIndex, the first with a full rep. */
    var wi = workPhaseIndex(s);
    if (wi < 0) return null;
    var g = segs[wi] || {};
    /* THE secs GUARD IS "SECONDS WITH NO REP COUNT", not "seconds at all"
       (tightened 2026-11-07). The original refusal was right about the
       thing it named: a phase logged purely as a hold has no rep count,
       and scoring it 0 reps is the 2026-11-04 defect in a new coat. But a
       phase carrying BOTH a duration and a real rep count IS a working set
       and always was -- the rep-count guard on the next line is what
       actually protects the judgment. Both halves live in workPhaseIndex. */
    var out = { reps: g.reps, bands: (g.bands || []).slice() };
    if (s.rir != null) out.rir = s.rir;
    if (s.side === "L" || s.side === "R") out.side = s.side;
    if (s.doubled) out.doubled = true;
    /* tulSec AND cadenceSec RIDE ACROSS, and for the OPPOSITE reason the
       fold, the side and the RIR do. Those three are WHOLE-SET properties,
       so they apply to the phase. These two BELONG TO THIS PHASE and to no
       other -- which is exactly why the time bar can reach an intensifier
       set at all. Were the time stored on the SET, a first phase's share of
       it would be unknown and the bar would have to be withheld.

       gapSec is NOT carried: phase 0 has no gap before it by construction.
       secs is NOT carried: a phase judged on reps is judged on reps. */
    if (typeof g.tulSec === "number") out.tulSec = g.tulSec;
    if (g.cadenceSec) out.cadenceSec = g.cadenceSec;
    /* HOW MANY PHASES THE SET THIS PHASE CAME OUT OF ACTUALLY HAD (added
       2026-11-08, read by tulBarState and by nothing else). The phase is
       the right thing to JUDGE -- that is this helper's whole point -- but a
       sentence that quotes the figure must be able to say it is the FIRST
       PHASE'S and not the set's. Without this the verdict said "the set ran
       42s" for a drop set that ran 68s.

       ABSENT ON A PLAIN SET, deliberately: a plain set is returned BY
       IDENTITY above (asserted in test_intensifier_progression.cjs) and
       must stay that same object, and one phase is what an absent count
       means. Readers default it to 1. */
    out.ofPhases = segs.length;
    /* WHICH ONE, only when it is not the first, so a sentence can name it. */
    if (wi > 0) out.phaseNo = wi + 1;
    if (sseMultOf(s) > 1) out.sse = sseMultOf(s);
    return out;
  }
  function workingSets(sets) {
    var out = [];
    (sets || []).forEach(function (s) {
      var w = workingSetOf(s);
      if (w) out.push(w);
    });
    return out;
  }

  /* ======================================================================
   * REPETITION CADENCE AND TIME UNDER LOAD  (2026-11-07)
   * Spec: docs/superpowers/specs/2026-11-07-cadence-and-time-under-load-design.md
   *
   * A cadence is { pos, hold, neg, turn } in SECONDS: the positive, the hold
   * at the hardest point, the negative, and the pause at the turnaround.
   * Seconds per rep is the sum. It is an OBJECT and not a four-item array
   * deliberately: `cadence[2]` meaning "negative" has nothing to check it,
   * and a positional figure has gone wrong twice in this project at real
   * cost (consumedIn, torsoWidthIn).
   * ==================================================================== */

  /* finitePos, never isFinite. isFinite(null), isFinite("") and
     isFinite("5") are all true, so a bare isFinite guard accepts a missing
     measurement, an empty input box and an imported string. */
  function finitePosNum(v) {
    return typeof v === "number" && isFinite(v) && v > 0;
  }
  function finiteNonNegNum(v) {
    return typeof v === "number" && isFinite(v) && v >= 0;
  }
  /* pos and neg must be POSITIVE -- a rep with no lifting phase or no
     lowering phase is not a rep. hold and turn may be 0, because 0 is a
     real answer there ("no pause") and not an absent one. */
  function validCadence(c) {
    if (!c || typeof c !== "object") return false;
    return finitePosNum(c.pos) && finitePosNum(c.neg) &&
           finiteNonNegNum(c.hold) && finiteNonNegNum(c.turn);
  }
  function cadenceSecPerRep(c) {
    if (!validCadence(c)) return null;
    return c.pos + c.hold + c.neg + c.turn;
  }
  /* RESOLUTION ORDER: phase, then set, then profile.
     An INVALID override at one level FALLS THROUGH to the next rather than
     refusing outright. A half-typed override must not blind the reader to
     the standard that is sitting right there -- and the TRAINING STYLE
     panel is where an invalid PROFILE cadence gets reported, which is the
     only level the user can fix from a settings screen.
     Returns null when no level resolves. Never a partial object: a caller
     that got { pos: 5 } with the rest undefined would compute NaN. */
  function cadenceOf(phase, set, ctx) {
    var levels = [
      [phase && phase.cadenceSec, "phase"],
      [set && set.cadenceSec,     "set"],
      [ctx && ctx.cadence,        "profile"]
    ];
    for (var i = 0; i < levels.length; i++) {
      var c = levels[i][0];
      if (validCadence(c)) {
        return { pos: c.pos, hold: c.hold, neg: c.neg, turn: c.turn,
                 secPerRep: c.pos + c.hold + c.neg + c.turn,
                 src: levels[i][1] };
      }
    }
    return null;
  }
  /* WARNS, never refuses. Baye's window is a recommendation, and a cadence
     outside it is a real choice someone may have made on purpose. The
     bounds are INCLUSIVE: 15/15 is the stated maximum, not the first
     value past it.
     An invalid cadence gets "" rather than a window complaint -- it has a
     different fault, and naming the wrong one sends the reader to fix the
     wrong field. */
  function cadenceWarning(c) {
    if (!validCadence(c)) return "";
    var lo = CONST.CADENCE_MIN_SEC, hi = CONST.CADENCE_MAX_SEC;
    var fast = [], slow = [];
    if (c.pos < lo) fast.push("positive"); else if (c.pos > hi) slow.push("positive");
    if (c.neg < lo) fast.push("negative"); else if (c.neg > hi) slow.push("negative");
    var out = [];
    if (fast.length) {
      out.push(fast.join(" and ") + " faster than " + lo +
               "s -- too fast for most to hold good form");
    }
    if (slow.length) {
      out.push(slow.join(" and ") + " slower than " + hi +
               "s -- most cannot move smoothly for that long without segmenting");
    }
    return out.join("; ");
  }

  /* ---- TIME UNDER LOAD, per PHASE ---------------------------------------
     THE TIME IS ON THE PHASE AND NOT ON THE SET, and that is the whole
     reason this function exists. Greg, 2026-11-07: a drop set's turnaround
     is when you change bands, and that is never zero seconds -- different
     bar, handle, footplate and anchor combinations each take a different
     amount of it. A single whole-set stopwatch reading therefore INFLATES
     every intensifier set by its own equipment-change time.

     THE FIELD IS `tulSec` AND NOT `secs`, deliberately. workingSetOf
     refuses any phase carrying a `secs` number, because a timed phase has
     no rep count and scoring it zero reps is the 2026-11-04 defect where
     three lifts read STALLED while advising the technique just applied.
     Reusing that name would bring the defect back on every intensifier set.

     `why` MUST NAME THE INPUT THAT IS ACTUALLY MISSING. This is
     effectiveLoad's standing rule: blaming the wrong one sends someone to
     re-measure a figure that was fine. The CADENCE is named first when both
     are missing, because it is the one a settings screen can fix. */
  function phaseTul(phase, set, ctx, exId) {
    var cad = cadenceOf(phase, set, ctx);
    var spr = cad ? cad.secPerRep : null;
    if (finitePosNum(phase && phase.tulSec)) {
      return { sec: phase.tulSec, basis: "measured", secPerRep: spr, why: null };
    }
    /* A HOLD'S `reps` FIELD IS ALREADY SECONDS, so its time under load IS
       that figure and NOTHING IS DERIVED (2026-11-09).

       WITHOUT THIS BRANCH THE FIGURE WAS WRONG ELEVENFOLD. Falling through
       to the derive step multiplied the seconds by the cadence standard, so a
       45-second plank reported 495 seconds under load -- eight and a quarter
       minutes -- on ANALYZE in both apps and in both COPY .md outputs. Found
       in a browser on 2026-11-09; Greg's log contains no hold in 94 sessions,
       so no surface he reads had ever shown one.

       `basis` IS "measured", AND THAT IS THE SECOND HALF OF THE FIX. The old
       answer was "derived" -- "nobody timed this" -- about the one exercise
       type whose rep field IS a stopwatch reading. A hold is the most
       directly measured set in the log.

       BEFORE THE `!cad` TEST, DELIBERATELY: a hold needs no cadence at all,
       so it must resolve on a profile that has never set one. Putting this
       after would make every hold report basis "none" on a fresh install.

       `secPerRep` IS NULL, never sec/reps. Seconds divided by seconds is 1
       and means nothing; `actualCadence` refuses a hold for the same reason. */
    if (isTimeBased(exId)) {
      var held = (phase && phase.reps) || 0;
      if (!finitePosNum(held)) {
        return { sec: null, basis: "none", secPerRep: null,
                 why: "this hold has no logged seconds, so it has no time " +
                      "under load" };
      }
      return { sec: held, basis: "measured", secPerRep: null, why: null };
    }
    if (!cad) {
      return { sec: null, basis: "none", secPerRep: null,
               why: "no repetition cadence is set on the profile, so a time " +
                    "cannot be derived from the reps logged" };
    }
    var reps = (phase && phase.reps) || 0;
    if (!finitePosNum(reps)) {
      return { sec: null, basis: "none", secPerRep: spr,
               why: "this phase has no rep count, so a time cannot be " +
                    "derived from seconds per rep" };
    }
    return { sec: reps * spr, basis: "derived", secPerRep: spr, why: null };
  }

  /* ---- TIME UNDER LOAD, per SET -----------------------------------------
     The set's time is the SUM of its phases' times. A simple set is one
     phase, which setSegments already presents, so there is one rule here
     and not two.

     MIXED is the fourth basis, and it means the same thing provenanceMix
     means: THE SET DISAGREES WITH ITSELF. Two measured phases is one
     basis. One measured and one derived is two, and a reader comparing it
     to a fully derived session is partly comparing instruments.

     GAPS ARE NEVER ADDED INTO `sec`. A gap is unloaded time -- the band
     change on a drop set, the prescribed interval on a rest-pause. It is
     reported on its own.

     THE AGGREGATE IS `gapTotalSec` AND THE PER-PHASE FIELD IS `gapSec`,
     and the two names differ on purpose. One word meaning two things on
     one screen is the defect the 2026-10-07 SETS / SESSIONS rename closed.

     A `gapTotalSec` OF 0 IS AMBIGUOUS ON ITS OWN and must be read with
     `gapsRecorded`: 0 recorded out of 1 expected means NOT RECORDED, never
     "the band change took no time" -- which is precisely the claim Greg
     objected to. Callers that print a gap must print both. */
  function setTul(set, ctx, exId) {
    var segs = setSegments(set);
    var sec = 0, mSec = 0, m = 0, d = 0, z = 0, whys = [];
    var gapTotal = 0, gapsRec = 0;
    segs.forEach(function (g, i) {
      var t = phaseTul(g, set, ctx, exId);
      if (t.basis === "measured") { m++; sec += t.sec; mSec += t.sec; }
      else if (t.basis === "derived") { d++; sec += t.sec; }
      else { z++; whys.push("phase " + (i + 1) + ": " + t.why); }
      /* i > 0 ONLY. There is nothing before the first phase, so a gapSec
         written there is meaningless and is ignored rather than summed. */
      if (i > 0 && finitePosNum(g && g.gapSec)) { gapsRec++; gapTotal += g.gapSec; }
    });
    /* MIXED MEANS "AT LEAST ONE MEASUREMENT AND AT LEAST ONE
       NON-MEASUREMENT". A set that is wholly derived with some phases
       unpriceable is "derived" -- NOTHING IN IT WAS MEASURED, and `why`
       already names the phases that could not be priced.

       THE OLD LADDER TESTED `z > 0` BEFORE IT EVER LOOKED AT `m`, so a set
       with zero measured phases and one unresolved phase answered "mixed".
       That is how a DERIVED figure came to be reported as a TIMED one:
       cadenceSummary credited any "mixed" set to its measured column, and
       TUL_SHORT then printed "across 1 timed set" beside a mean nobody had
       measured. Reviewed and reproduced 2026-11-08. The word must not be
       reachable without a measurement in the set. */
    var basis;
    if (m + d === 0) basis = "none";
    else if (m > 0 && (d > 0 || z > 0)) basis = "mixed";
    else if (m > 0) basis = "measured";
    else basis = "derived";
    return {
      sec: (basis === "none") ? null : sec,
      /* THE MEASURED SECONDS ALONE, or null when nothing was timed.
         `sec` is the WHOLE set and mixes bases on purpose: the ANALYZE table
         prints it beside explicit TIMED and DERIVED counts and a BASIS
         column, so a reader there can see what the figure is made of.
         THE HISTORY LINE HAS NO SUCH ROOM. A two-phase set with one phase
         timed at 47s returns sec 113 -- 47 measured plus 66 assumed from the
         cadence standard -- and printing 113 on a one-line summary claims a
         set was timed when more than half of it was not. So the suffix reads
         this field and the tilde says the rest is missing.
         ADDITIVE ONLY: no existing consumer reads this name, and `sec`,
         `basis` and `phases` are byte-for-byte what they were. */
      measuredSec: m ? mSec : null,
      basis: basis,
      phases: { measured: m, derived: d, unresolved: z },
      gapTotalSec: gapTotal,
      gapsRecorded: gapsRec,
      gapsExpected: Math.max(0, segs.length - 1),
      why: whys.length ? whys.join("; ") : null
    };
  }

  /* ---- THE ACTUAL CADENCE -----------------------------------------------
     THIS IS THE ONE FIGURE THE WORKBOOK CANNOT PRODUCE. Baye's chart
     multiplies reps by an ASSUMED cadence to get work time; it has no way
     to notice that the assumption was wrong. Because a set here carries
     both the rep count and the measured time, dividing one by the other
     says how fast the reps actually moved.

     MEASURED PHASES ONLY, and that is not a limitation -- a derived time
     IS reps times the standard, so dividing it by the reps returns the
     standard and would report perfect adherence for a set nobody timed.
     That would be a confident wrong answer, which this module does not
     ship. Returns null instead. */
  function actualCadence(phase, set, ctx, exId) {
    /* A HOLD HAS NO PER-REP CADENCE, and since 2026-11-09 it has to be said
       here rather than left to the callers. A hold's time is now MEASURED, so
       the basis test below no longer excludes it, and seconds divided by the
       same seconds is 1.0 -- a confident figure meaning nothing. Both apps'
       `cadSfx` already refused a hold; this closes the hole behind them. */
    if (isTimeBased(exId)) return null;
    var t = phaseTul(phase, set, ctx, exId);
    if (t.basis !== "measured") return null;
    var reps = (phase && phase.reps) || 0;
    if (!finitePosNum(reps)) return null;
    return t.sec / reps;
  }
  /* "fast", "slow" or "ok" against CONST.CADENCE_TOL_PCT. null when either
     figure is absent, and null for a zero standard rather than dividing by
     it. The bounds are INCLUSIVE, so a cadence exactly on the tolerance
     edge is ok -- a tolerance that excludes its own boundary is a tighter
     tolerance than the number says. */
  function cadenceFlag(actualSecPerRep, standardSecPerRep) {
    if (!finitePosNum(actualSecPerRep) || !finitePosNum(standardSecPerRep)) {
      return null;
    }
    var tol = standardSecPerRep * (CONST.CADENCE_TOL_PCT / 100);
    if (actualSecPerRep < standardSecPerRep - tol) return "fast";
    if (actualSecPerRep > standardSecPerRep + tol) return "slow";
    return "ok";
  }
  /* ---- THE BASIS OF A TIME SPAN -----------------------------------------
     The same statement provenanceMix makes about load, on the time axis. A
     work-time trend built from two measured sessions and six derived ones
     is partly reporting a change of INSTRUMENT, not a change in the lifter.

     TWO RULES COPIED DELIBERATELY FROM provenanceMix, because two wordings
     of one claim is how two surfaces come to disagree about one session:

       1. MIXED MEANS THE SPAN DISAGREES WITH ITSELF, not merely that it is
          old. Derived throughout is one basis and is NOT flagged.
       2. TWO POINTS MINIMUM. One reading cannot disagree with itself.

     A point whose basis is "none" carries no figure, so it is not counted
     and cannot make a span mixed. "mixed" is itself a basis value here: a
     span of two set-level MIXED sets agrees with itself about being
     mixed, and flagging it twice would say the same thing twice. */
  function tulMix(points) {
    var seen = {}, n = 0;
    (points || []).forEach(function (p) {
      if (!p || !p.basis || p.basis === "none") return;
      n++;
      seen[p.basis] = 1;
    });
    var bases = Object.keys(seen).sort();
    return { n: n, bases: bases, mixed: n >= 2 && bases.length > 1 };
  }

  /* ---- THE REP TARGET FOR ONE LIFT --------------------------------------
     Baye's chart carries two: 6-12 upper, 5-10 lower. This app has carried
     one (ctx.progressReps) since it was written, and that stays the DEFAULT
     for both halves -- ctx.progressRepsLower is an OPTIONAL second target,
     absent on every profile until someone sets it, so no existing profile's
     judgment moves.

     A HOLD ID IS LEFT ALONE. threshOf already answers CONST.PROG_SECS for
     the six ids in TIME_BASED, and those are seconds, not reps. Handing a
     hold a lower-body REP target would be a category error, so this reports
     src "hold" and defers to threshOf. */
  function repTargetFor(ctx, exId) {
    if (isTimeBased(exId)) {
      return { target: threshOf(exId, ctx && ctx.progressReps),
               half: null, src: "hold" };
    }
    var base = (ctx && typeof ctx.progressReps === "number")
      ? ctx.progressReps : CONST.PROG_REPS;
    var label = (ctx && ctx.groupOf) ? ((ctx.groupOf(exId) || {}).label || null) : null;
    var half = bodyHalfOf(label);
    if (half === "lower" && finitePosNum(ctx && ctx.progressRepsLower)) {
      return { target: ctx.progressRepsLower, half: half, src: "lower" };
    }
    return { target: base, half: half, src: "profile" };
  }

  /* ---- THE TIME BAR -----------------------------------------------------
     READY requires BOTH bars (Greg's ruling, 2026-11-07): the rep bar it
     always had, and this one.

     THE TIME BAR USES >= hi WHILE THE REP BAR USES progressReps + 1, and
     that asymmetry is deliberate. The rep bar reads "you OUTGREW the
     range". Baye's own rule for a timed set is "reached the top of the
     range, add the increment", and SECONDS ARE CONTINUOUS -- one extra
     second is noise where one extra repetition is a real additional
     repetition.

     THREE CASES WHERE THIS BAR DOES NOT GATE AT ALL:

       1. basis "none" -- the bar cannot be evaluated. tulBarState reports
          ready: true and says why. WITHOUT THIS, a fresh install and every
          session already in Greg's log could never read READY again, since
          nothing in his log is measured and no profile carries a cadence
          until someone sets one.
       2. a HOLD id -- its reps field already holds SECONDS and threshOf
          already judges it against PROG_SECS. That IS its time bar; a
          second, different seconds bar would be incoherent.
       3. no tulTargetSec on the profile -- same as case 1.

     EVERY SET MUST CLEAR, exactly as sideReady requires of the rep bar. */
  function tulTargetHi(ctx) {
    var t = ctx && ctx.tulTargetSec;
    return (t && finitePosNum(t.hi)) ? t.hi : null;
  }
  /* THE SEPARATE CEILING (SPEC_tul_ceiling.md, Greg's decision 2026-11-10).
     `hi` had been a FLOOR to tulBarState (ready: worst >= hi) and a CEILING
     to TUL_LONG (mean > hi) at once, and at 11 s/rep against 120s no whole
     rep count satisfies both. `cap` is the ceiling, OPTIONAL: absent, every
     rule reads exactly what it read before, so a profile that never opens
     the panel sees no change (absent-cap behaviour A1 -- the derived cap
     and the silent-TUL_LONG options were both rejected in the spec).

     A cap BELOW the floor is self-contradictory -- it would complain about
     a set READY requires -- so it is treated as not set rather than
     half-used, the posture validCadence takes with a partial cadence. The
     apps' validators refuse to STORE one; this guard is for a hand-built
     ctx that never went through them. */
  function tulTargetCap(ctx) {
    var t = ctx && ctx.tulTargetSec;
    if (!t || !finitePosNum(t.cap)) return null;
    var hi = finitePosNum(t.hi) ? t.hi : null;
    if (hi != null && t.cap < hi) return null;
    return t.cap;
  }
  /* What TUL_LONG and the overshoot mirror actually compare against:
     the cap when one is set, else hi -- ONE resolver, so the complaint and
     the warning can never read different ceilings. */
  function tulCeiling(ctx) {
    var cap = tulTargetCap(ctx);
    return cap != null ? cap : tulTargetHi(ctx);
  }
  function tulBarApplies(ctx, exId) {
    if (isTimeBased(exId)) return false;
    return tulTargetHi(ctx) != null;
  }
  function tulBarState(ctx, exId, sets) {
    if (!tulBarApplies(ctx, exId)) return null;
    var hi = tulTargetHi(ctx);
    var list = sets || [];
    if (!list.length) {
      return { applies: true, hi: hi, ready: false, basis: "none", sec: null,
               why: "no sets to judge" };
    }
    var worst = null, worstOf = null, nJudged = 0;
    var anyNone = false, whys = [], bases = {};
    list.forEach(function (s) {
      var t = setTul(s, ctx, exId);
      bases[t.basis] = 1;
      if (t.basis === "none") { anyNone = true; if (t.why) whys.push(t.why); return; }
      nJudged++;
      /* THE SET THAT PRODUCED `sec` IS REMEMBERED, not just its number.
         `sec` is the MINIMUM over the judged sets, so every sentence built
         from it has to be able to say which set that was and what the set
         was like -- whether it was timed, how many reps it held, and what
         standard it derived from. Without this, exerciseVerdict reached for
         row.bestReps (the MAXIMUM reps over the WHOLE analysis window) and
         divided two different sets from two different sessions. */
      if (worst === null || t.sec < worst) { worst = t.sec; worstOf = { set: s, tul: t }; }
    });
    /* A SET WE CANNOT PRICE DOES NOT WITHHOLD READY. Case 1 above: the bar
       is unevaluable for that set, not failed by it. Reporting ready: true
       with basis "none" is the degrade-and-say-so posture effectiveLoad
       takes, and it is what keeps every pre-2026-11-07 session judgeable. */
    if (worst === null) {
      return { applies: true, hi: hi, ready: true, basis: "none", sec: null,
               why: whys.length ? whys.join("; ") : "no time could be resolved" };
    }
    var basisKeys = Object.keys(bases).filter(function (k) { return k !== "none"; });
    var wSet = worstOf.set, wTul = worstOf.tul;
    var wCad = cadenceOf(wSet, wSet, ctx);
    return {
      applies: true, hi: hi,
      ready: worst >= hi,
      basis: (basisKeys.length > 1) ? "mixed" : basisKeys[0],
      sec: worst,
      why: anyNone ? ("some sets carry no time: " + whys.join("; ")) : null,
      /* ADDITIVE, 2026-11-08. `applies`, `hi`, `ready`, `basis`, `sec` and
         `why` are byte-for-byte what they were; several suites assert them.

         HOW MANY SETS WERE JUDGED, so a sentence quoting the minimum can say
         "your slowest set" when there were several and "the set" when there
         was one. Priced sets only -- a set we cannot price does not withhold
         READY and is not one of the sets the figure came from. */
      nJudged: nJudged,
      /* EVERYTHING ABOUT THE ONE SET THAT PRODUCED `sec`, so no caller has
         to guess. basis is that SET'S basis and not the span's, which is the
         distinction Critical 2 turned on: a span of one timed set beside one
         untimed set reports basis "mixed", and its `sec` is routinely the
         untimed one's. secPerRep is null unless that set was MEASURED --
         actualCadence refuses a derived time on purpose, because dividing
         reps times the standard by the reps returns the standard and would
         report perfect adherence for a set nobody timed. */
      worst: {
        basis: wTul.basis,
        sec: wTul.sec,
        measuredSec: wTul.measuredSec,
        reps: finitePosNum(wSet && wSet.reps) ? wSet.reps : null,
        secPerRep: actualCadence(wSet, wSet, ctx, exId),
        stdSecPerRep: wCad ? wCad.secPerRep : null,
        ofPhases: finitePosNum(wSet && wSet.ofPhases) ? wSet.ofPhases : 1,
        phaseNo: finitePosNum(wSet && wSet.phaseNo) ? wSet.phaseNo : 1
      }
    };
  }

  /* ---- CAN THE TIME BAR EVER BE CLEARED? --------------------------------
     A BAR THAT CAN NEVER BE CLEARED IS NOT A BAR. This is the
     volumeModel: "hit" landmark failure in a new form -- a yardstick that
     reports the same verdict forever, which is worse than no yardstick
     because it looks like a measurement.

     THE CASE THIS EXISTS FOR, measured on Greg's own numbers (2026-11-07):

       upper  progressReps 12 -> bar 13 reps x 11 s/rep = 143 s vs 120  OK
       lower  progressRepsLower 10 -> bar 11 reps x 11 s/rep = 121 s vs 120
                                                        OK BY ONE SECOND

     A cadence of 5/0/5/0, a ceiling of 130, or a lower target of 9 each push
     the lower case under, and READY would then silently stop firing on legs.
     The TRAINING STYLE panel calls this when any of the three figures is
     saved and says so in amber.

     IT ASKS ABOUT THE DERIVED CASE ONLY, which is the whole point: a
     MEASURED set can always be slowed down to clear the bar, and that is
     the behaviour the bar exists to encourage. A derived set cannot be
     slowed down -- its time IS reps times the standard -- so if the rep bar
     does not imply the time bar, an untimed session can never read READY.

     NULL WHERE THE QUESTION IS MOOT: a hold id has no rep bar in reps at
     all; no time target means no bar; and NO CADENCE means nothing derives,
     so the bar never gates and there is nothing to warn about. */
  function tulBarReachable(ctx, exId) {
    if (isTimeBased(exId)) return null;
    var hi = tulTargetHi(ctx);
    if (hi == null) return null;
    var cad = cadenceOf(null, null, ctx);
    if (!cad) return null;
    var tgt = repTargetFor(ctx, exId);
    var repsAtBar = tgt.target + 1;
    var derivedSec = repsAtBar * cad.secPerRep;
    return {
      reachable: derivedSec >= hi,
      repsAtBar: repsAtBar,
      derivedSec: derivedSec,
      hi: hi,
      half: tgt.half
    };
  }

  /* ---- `tulTargetSec.hi` IS A FLOOR AND A CEILING AT ONCE (2026-11-10) ---
     ONE STORED NUMBER, read in two opposite directions:

       tulBarState (the READY gate)     ready: worst >= hi   a floor to REACH
       buildRecommendations (TUL_LONG)  cd.meanTul > hi      a ceiling to STAY UNDER

     The TRAINING STYLE panel sides with the first -- "Reaching the HIGH
     figure is the second bar READY has to clear" -- and the recommendation
     sides with the second: "over your 120s ceiling. Add a band."

     ON A DERIVED SET THE TWO CAN BE MUTUALLY UNSATISFIABLE, and on Greg's
     live profile they are. Measured 2026-11-10: cadence 5/1/5/0 = 11 s/rep,
     hi 120, upper rep bar 12 so the bar is cleared at 13 reps.

       10 reps x 11 = 110s  -> under hi, NOT ready
       11 reps x 11 = 121s  -> ready, and already OVER the ceiling
       13 reps x 11 = 143s  -> ready, 23s over

     There is no INTEGER rep count that reaches the floor without passing the
     ceiling, because hi is not a whole multiple of the cadence. The result on
     his log is ELEVEN TUL_LONG recommendations, each saying "Add a band".

     THE MIRROR OF tulBarReachable, WHICH WARNS IN ONE DIRECTION ONLY. That
     function fires when a rep bar CANNOT REACH hi, on the rule that a bar
     which can never be cleared is not a bar. The opposite state -- a bar that
     can only be cleared by breaking a second rule -- had no warning at all,
     and it is the state he is actually in. Same `volumeModel: "hit"` landmark
     failure in a third form.

     WHAT THIS DOES NOT DO: it does not change a threshold, move a severity,
     or invent a second constant. The engine is left alone deliberately. The
     real fix is a SEPARATE ceiling field so the two rules stop sharing a
     number, and that deserves its own spec; inventing a multiple of hi here
     would be a constant with no principled basis, which is the objection that
     killed the ratio threshold in O9 on 2026-10-07. This states the
     contradiction so the lifter can settle it by moving a number.

     SILENT WHEN THERE IS NOTHING TO SAY: no ceiling, no cadence, a hold id,
     or a bar whose derived time lands at or under hi. `overBy` is only ever
     positive. */
  function tulBarOvershoots(ctx, exId) {
    if (isTimeBased(exId)) return null;
    var hi = tulTargetHi(ctx);
    if (hi == null) return null;
    /* THE CEILING IS THE CAP WHEN ONE IS SET (SPEC_tul_ceiling.md). With a
       cap of 150 over a floor of 120 at 11 s/rep, 13 reps derives 143s --
       inside the band -- and this warning goes silent because the
       contradiction is actually resolved, not because it was muted. Without
       a cap, ceiling === hi and every figure below is what it was. */
    var ceiling = tulCeiling(ctx);
    var capSet = tulTargetCap(ctx) != null;
    var cad = cadenceOf(null, null, ctx);
    if (!cad) return null;
    var tgt = repTargetFor(ctx, exId);
    var repsAtBar = tgt.target + 1;
    var derivedSec = repsAtBar * cad.secPerRep;
    if (!(derivedSec > ceiling)) return null;
    /* THE LAST REP COUNT THAT STAYS UNDER THE CEILING, and the first that
       reaches the floor. When the first overshoots the ceiling there is no
       integer rep count satisfying both, and the sentence can say so
       outright rather than leaving the reader to do the division. */
    var lastUnder = Math.floor(ceiling / cad.secPerRep);
    var firstAtOrOver = Math.ceil(hi / cad.secPerRep);
    return {
      repsAtBar: repsAtBar,
      derivedSec: derivedSec,
      hi: hi,
      ceiling: ceiling,
      capSet: capSet,
      overBy: derivedSec - ceiling,
      secPerRep: cad.secPerRep,
      half: tgt.half,
      /* TRUE when NO whole number of reps can both reach the floor and stay
         at or under the ceiling. With no cap the two are one number and
         this reduces to "hi is not an exact multiple of the cadence". */
      noSafeReps: (firstAtOrOver * cad.secPerRep) > ceiling,
      lastUnderReps: lastUnder
    };
  }

  /* ---- CADENCE AND TIME SUMMARY FOR ONE LIFT OVER A WINDOW --------------
     EVERY MEAN NAMES HOW MANY READINGS IT IS OVER, because a mean over two
     phases and a mean over forty must not look alike on a table -- the
     `nLoaded` lesson from 2026-10-07, where 46 of 80 rows carried unpriced
     sessions inside their own span and a partial row looked as solid as a
     complete one.

     meanActual IS OVER MEASURED PHASES ONLY and is null when there are
     none. Averaging in the derived phases would mix the standard into the
     measurement and report perfect adherence for a set nobody timed.

     meanTul IS OVER EVERY PRICED SET, measured and derived alike, because
     that is the work-time figure -- and `mix` is what discloses that the
     span crossed instruments. Same split provenanceMix and the load series
     already use.

     GAPS ARE NEVER IN meanTul. meanGap is null when nothing recorded one,
     not 0: 0 would claim the band changes took no time, which is exactly
     the claim Greg objected to on 2026-11-07. */
  function cadenceSummary(ctx, exId, fromDate, toDate) {
    var key = String(exId);
    var n = 0, m = 0, d = 0, z = 0;
    var actSum = 0, actN = 0, tulSum = 0, tulN = 0;
    var gapSum = 0, gapN = 0;
    var fullSum = 0, fullN = 0;
    var points = [];
    sortedLog((ctx && ctx.log) || []).forEach(function (e) {
      if (!e || !e.date) return;
      if (fromDate && e.date < fromDate) return;
      if (toDate && e.date > toDate) return;
      var sets = (e.exercises || {})[key];
      if (!sets || !sets.length) return;
      sets.forEach(function (s) {
        n++;
        var t = setTul(s, ctx, exId);
        points.push({ basis: t.basis });
        if (t.basis === "none") { z++; return; }
        /* THE TIMED COLUMN COUNTS MEASURED PHASES, NEVER THE BASIS STRING.
           It used to read `else { m++; d++; }` for a "mixed" set -- and that
           one line is what credited a timed set that did not exist, because
           the old basis ladder could answer "mixed" for a set with no
           measured phase at all. Counting the phases cannot do that: a set
           lands in TIMED only when something in it was timed.

           A SET CAN LEGITIMATELY INCREMENT BOTH, and that is why the two
           tests are independent rather than an if/else chain. One phase
           timed beside one derived is one set that belongs in both columns,
           which is exactly what the ANALYZE table's BASIS column discloses.
           It follows that measured + derived may EXCEED the number of sets;
           nPriced below is the figure a mean is over. */
        if (t.phases.measured > 0) m++;
        if (t.phases.derived > 0) d++;
        tulSum += t.sec; tulN++;
        /* THE FULLY-TIMED MEAN, added 2026-11-10 (finding N2).
           `t.sec` is a whole-set duration and is only a MEASUREMENT when
           EVERY phase of the set was timed. A "mixed" set's `sec` is part
           stopwatch and part reps-times-the-standard, so adding it here
           would reintroduce the very averaging this figure exists to avoid.
           A partially timed set is therefore counted in `measured` (it does
           contain a measurement) and NOT here, and the two figures are
           different on purpose. */
        if (t.basis === "measured") { fullSum += t.sec; fullN++; }
        if (t.gapsRecorded > 0) { gapSum += t.gapTotalSec; gapN += t.gapsRecorded; }
        setSegments(s).forEach(function (g) {
          var a = actualCadence(g, s, ctx, exId);
          if (a != null) { actSum += a; actN++; }
        });
      });
    });
    var cad = cadenceOf(null, null, ctx);
    var std = cad ? cad.secPerRep : null;
    var meanActual = actN ? (Math.round((actSum / actN) * 100) / 100) : null;
    return {
      n: n, measured: m, derived: d, unresolved: z,
      measuredPhases: actN,
      meanActual: meanActual,
      std: std,
      flag: cadenceFlag(meanActual, std),
      meanTul: tulN ? (Math.round((tulSum / tulN) * 100) / 100) : null,
      /* THE NUMBER OF SETS meanTul IS OVER (added 2026-11-08). `measured` is
         a count of sets CONTAINING a measurement and `derived` of sets
         containing a derived phase, so neither one is the denominator and
         the two can sum past the set count. A caller that prints meanTul
         must name THIS figure: "37s across 1 timed set" was false for a mean
         over one timed set and one untimed one, which is the second half of
         the 2026-11-08 Critical. */
      nPriced: tulN,
      /* THE MEAN OVER FULLY TIMED SETS ONLY, and how many that was (N2,
         2026-11-10). meanTul above is over EVERY priced set and is the
         right work-time figure for the ANALYZE table, which discloses the
         mixture beside it. It is the WRONG figure to raise a complaint on:
         TUL_LONG fired on spans that were 2-25% measured, so the decision
         was made by derived numbers -- reps times the lifter's own
         standard -- and the advice was 'Add a band'.
         null, never 0, when no set was fully timed: 0 would claim a
         measured duration of nothing. */
      meanMeasuredTul: fullN ? (Math.round((fullSum / fullN) * 100) / 100) : null,
      nMeasuredSets: fullN,
      meanGap: gapN ? (Math.round((gapSum / gapN) * 100) / 100) : null,
      gapsRecorded: gapN,
      mix: tulMix(points)
    };
  }

  /* ---- NAMING WHAT A TIME MEAN IS OVER ---------------------------------
     "3 timed sets" or "4 sets, 2 of them timed" -- NEVER "4 timed sets"
     for a mean that crossed an untimed set. meanTul is over EVERY priced
     set, measured and derived alike, so the only honest sentence names the
     denominator and then says how much of it was measured.

     This exists because TUL_SHORT printed "averages 37s under load across 1
     timed set" for a span of one 30s timed set and one untimed set derived
     to 44s. 37 is the mean of the two; the reader had no way to know the
     number was not the timed set's. Reproduced 2026-11-08.

     A SUMMARY WITH NO nPriced is a hand-built one from a caller older than
     that field. It degrades to the measured count and the old wording
     rather than printing "null sets". */
  /* THE DENOMINATOR FOR A FULLY-TIMED MEAN (N2, 2026-11-10). tulSpanPhrase
     below names what `meanTul` is over -- every priced set, with the timed
     share disclosed. The TUL recommendations no longer quote that figure, so
     they must not quote its sentence either: saying "43 sets, 1 of them
     timed" beside a mean taken over the ONE would misname the denominator in
     the opposite direction from the defect it was written to fix.

     EVERY SET THIS COUNTS WAS TIMED END TO END, so "timed set" is literally
     true here in a way it was not before -- and the phrase also says how
     much of the span it represents, because a figure over 1 of 43 sets and
     one over 40 of 43 must not read alike. That is tulSpanPhrase's own
     lesson, applied to a different denominator. */
  function tulMeasuredPhrase(cd) {
    var fN = (cd && finitePosNum(cd.nMeasuredSets)) ? cd.nMeasuredSets : 0;
    var nP = finitePosNum(cd && cd.nPriced) ? cd.nPriced : fN;
    var head = fN + " fully timed set" + (fN === 1 ? "" : "s");
    if (nP > fN) head += " of " + nP;
    return head;
  }

  function tulSpanPhrase(cd) {
    var nP = finitePosNum(cd && cd.nPriced) ? cd.nPriced : null;
    var mN = (cd && finiteNonNegNum(cd.measured)) ? cd.measured : 0;
    if (nP == null) nP = mN;
    if (mN >= nP) return nP + " timed set" + (nP === 1 ? "" : "s");
    return nP + " set" + (nP === 1 ? "" : "s") + ", " + mN + " of them timed";
  }

  function setSide(s) {
    return (s && (s.side === "L" || s.side === "R")) ? s.side : null;
  }
  /* A LOGGED RIR, or 0 when there is none to read. A non-numeric, negative,
     boolean or NaN value counts as ABSENT rather than as a refusal -- this
     judgment has no refusal path, and folding a malformed value to 0 leaves
     the set judged on its reps alone, which is how every entry logged before
     the sliding bar existed is already treated. (The one-rep-max guard takes
     the opposite posture and REFUSES a malformed rir; it can, because it has
     somewhere to report the refusal to.) */
  function setRir(s) {
    return (s && typeof s.rir === "number" && isFinite(s.rir) && s.rir >= 0)
           ? s.rir : 0;
  }
  /* The set's own count plus every phase's. A synthesized phase carries
     none, so a simple set is never counted twice. */
  function setPartials(s) {
    var n = (s && s.partials > 0) ? s.partials : 0;
    ((s && Array.isArray(s.segments)) ? s.segments : []).forEach(function (g) {
      if (g && g.partials > 0) n += g.partials;
    });
    return n;
  }
  /* SINGLED or DOUBLED, for display only. `doubled` is a PER-SET flag meaning
     the WHOLE STACK was folded over on itself; it is an axis independent of
     how many bands are in the stack (see CLAUDE.md, "Doubled: two axes").

     null means "this set has no fold to report" -- a bodyweight or timed set
     names no band, and printing SINGLED there reads as a claim about
     equipment that was not used.

     An ABSENT flag is SINGLED, not unknown -- FOR EVERY SET THE MIGRATION
     DECIDED. migrateFoldEncoding ran on 2026-08-04 over every entry at or
     before the cutoff, converted the old duplicate-band-id encoding into a
     real `doubled` flag, and stamped foldMigrated:true on each entry it
     examined. For those sets, absence means the stack was not folded.

     It also REFUSED some. A set whose band list has mixed counts -- some id
     duplicated, not all exactly twice -- is pushed onto that function's
     `skipped` list with the reason "may be a real multi-band stack" and left
     exactly as it was, while the entry around it is stamped foldMigrated
     anyway. THREE such sets are live in Greg's log (2026-06-10 ex149,
     2026-06-12 ex149, 2026-06-12 ex185) and foldLabel prints SINGLED over all
     three. Asked on 2026-09-21, Greg did not remember what they were, so the
     DATA IS DELIBERATELY LEFT ALONE and this comment is narrowed instead.

     Do NOT teach foldLabel to detect the mixed shape. After the cutoff a
     duplicated id legitimately means two physical bands of that model, this
     function has no date to discriminate on, and returning null here would
     blank the fold on correct modern data. The refusal belongs in the
     migration, where it already is.

     The band test walks EVERY segment rather than calling setBands, which
     returns only the working phase's list -- a drop set whose first phase was
     logged empty would otherwise report no fold while carrying a real stack. */
  function foldLabel(s) {
    var segs = setSegments(s), any = false, i;
    for (i = 0; i < segs.length; i++) {
      if (((segs[i] && segs[i].bands) || []).length) { any = true; break; }
    }
    if (!any) return null;
    return (s && s.doubled) ? "DOUBLED" : "SINGLED";
  }
  /* An identity for "the stack this set used", for asking whether two sets
     used the same one. Band ids are SORTED because order in the stored list
     carries no meaning, and the fold is appended because a folded stack and
     the same bands unfolded are different setups. */
  function stackKeyOf(s) {
    return setBands(s).slice().sort().join(",") + "|" + ((s && s.doubled) ? "D" : "S");
  }
  /* THE effective load of one exercise in one session, or null.
     The stamp is frozen at save time and is the ONLY source -- nothing here
     recomputes a past entry.

     One place, because this read used to live inline in exerciseMaxSeries and
     the progression rows used a DIFFERENT quantity entirely (the vendor rated
     midpoint via setTopLoad), which is how one table came to show two bases in
     one row. Every between-session load consumer goes through here now.

     finitePos, NOT isFinite: a zero or negative stamp is not a load figure,
     and a string "140" is not either -- the same guard exerciseMaxSeries
     already applied. `provenance` defaults to RATED to match the convention a
     stamp written before the field existed implies. */
  function entryLoadOf(e, exId) {
    var ld = ((e || {}).load || {})[String(exId)];
    if (!ld || typeof ld !== "object") return null;
    if (!finitePos(ld.lb)) return null;
    /* `era` RIDES ALONG, added 2026-10-07. A stamp's era is a basis change as
       real as its provenance -- #216 Pec Crossover's whole priced history is
       RATED, and two of its four priced sessions are era "pre-fold" while two
       are not, so a provenance-only mix test calls that series uniform when it
       is not. loadCaveatNotes already read ld.era straight off the raw stamp;
       nothing that worked per-row could, because this was the only accessor.
       null rather than absent, so provenanceMix can treat "no era" as a value
       and notice when only SOME points carry one. */
    /* `pressTravelIn` RIDES ALONG for the same reason, added 2026-10-30.
       stampLoad freezes the taped band run that actually priced the set, and
       a bench notch moves the load with the gear, the band, the band path
       and the press setup all identical -- so a trend span that changed it
       is partly reporting a change of equipment position. Nothing working
       per-row could see that, because THIS IS THE ONLY ACCESSOR for a stamp;
       the field was written for two weeks and read by nothing. Exactly the
       hole `era` was in before it was added here.

       finitePos, not a bare truthiness test: a 0 or an imported "55" is not
       a measured run, and travelSpan compares these figures for equality. */
    return { lb: ld.lb,
             provenance: ld.provenance || "RATED",
             era: ld.era || null,
             pressTravelIn: finitePos(ld.pressTravelIn) ? ld.pressTravelIn : null,
             romBlind: !!ld.romBlind };
  }
  /* Top load = heaviest single phase of the set (not the last, not the sum). */
  /* THE FOLD, on the rated path. `doubled` is a per-SET flag, and these two
     summed band ids without it -- so a DOUBLED set reported exactly the
     singled figure.

     migrateFoldEncoding INTRODUCED THIS on 2026-08-04. Before it, a fold was
     encoded as DUPLICATE band ids and `sum(mid)` doubled naturally, so these
     figures were correct. The migration collapsed those duplicates (77 sets,
     78 lists) onto the flag, and nothing here read it. 178 of 602 sets in
     Greg's live log carry the flag, across 29 exercises and all 68 logged
     dates, so this halved roughly 30% of every rated figure for two months.

     `d * sum(...)` is effectiveLoad's own convention since 2026-08-03,
     adopted verbatim including its reason: 2x is the vendor's own doubled
     convention, so it is the right figure for a fallback that quotes the
     vendor. The fold MULTIPLIES the count rather than replacing it --
     post-migration duplicate ids mean band COUNT -- so two of a band doubled
     is 4x one singled.

     PER-SET, applied to EVERY segment: a drop set folded at the top is folded
     all the way down. */
  function setTopLoad(s, bandOf) {
    var d = (s && s.doubled) ? 2 : 1;
    return loadPhases(s).reduce(function (m, g) {
      var sr = d * (g.bands || []).reduce(function (a, id) { return a + bandMid(bandOf(id)); }, 0);
      return sr > m ? sr : m;
    }, 0);
  }
  function setVolume(s, bandOf) {
    var d = (s && s.doubled) ? 2 : 1;
    return setSegments(s).reduce(function (a, g) {
      var sr = d * (g.bands || []).reduce(function (x, id) { return x + bandMid(bandOf(id)); }, 0);
      return a + sr * (g.reps || 0);
    }, 0);
  }

  /* ---- log queries ------------------------------------------------------ */
  /* Dateless and null entries are dropped rather than sorted. A single null
     element - which a merge-import can introduce - otherwise dereferences
     a.date here and takes out buildSetupDoc and buildHistoryDoc, i.e. the whole
     TODAY tab. entriesFor already guards; this is the matching guard. */
  function sortedLog(log) {
    return (log || []).filter(function (e) {
      return e && e.date != null && e.date !== "";
    }).sort(function (a, b) {
      return String(a.date).localeCompare(String(b.date));
    });
  }
  /* Entries containing exId strictly before beforeDate, NEWEST FIRST.
     beforeDate == null means no upper bound. */
  function entriesFor(log, exId, beforeDate) {
    var key = String(exId);
    return (log || []).filter(function (e) {
      if (!e || !e.exercises || !e.exercises[key]) return false;
      return beforeDate == null || String(e.date) < String(beforeDate);
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
  }
  /* The literal last combination run - what staging works from. Deliberately
     does NOT skip deloads; it reports isDeload so the sheet can warn instead. */
  function lastUse(log, exId, beforeDate, deloadOf) {
    var found = entriesFor(log, exId, beforeDate);
    if (!found.length) return null;
    var e = found[0], key = String(exId);
    return {
      date: e.date,
      sets: e.exercises[key] || [],
      gear: (e.gear && e.gear[key]) || [],
      /* The WHOLE benchRung map, keyed like every other per-exercise map:
         buildSetupDoc reads lu.benchRung[id]. Until 2026-12-09 this field
         was missing, so every bench lift's setup sheet said "BENCH RUNG NOT
         RECORDED LAST TIME" even when a rung was saved. */
      benchRung: e.benchRung || {},
      isDeload: deloadOf ? !!deloadOf(e) : false,
    };
  }
  /* THE LAST NOTE FROM THE SAME SESSION, for the setup sheet.

     This exists because the sheet has NO CONCEPT OF A PREVIOUS SESSION.
     buildSetupDoc resolves every slot independently through
     lastUse(log, id, date), so a five-slot sheet can draw from five different
     past sessions. A session note is session-level, so there is nothing for it
     to attach to and no existing accessor answers the question.

     Returns null, or { date, note, isDeload }.

     THREE RULES, all deliberate:

     1. SCOPED TO programId AS WELL AS sKey. Session keys repeat across
        programs -- F, C and G each appear in more than one -- so an unscoped
        match could surface a differently-shaped day's note. Just after a
        program switch this answers null, which is honest.

     2. IT DOES NOT REACH FURTHER BACK. If the last same-session entry carries
        no note, the answer is null rather than an older note, which would be
        presented as though it were recent.

     3. DELOADS ARE INCLUDED, and reported via isDeload. lastUse excludes them
        because deload LOADS are not comparable; that reasoning does not
        extend to prose. A deload note is still a note about that day. */
  function lastSessionNote(log, programId, sKey, beforeDate, deloadOf) {
    var same = (log || []).filter(function (e) {
      if (!e || e.date == null || e.date === "") return false;
      if (String(e.programId) !== String(programId)) return false;
      if (String(e.session) !== String(sKey)) return false;
      return beforeDate == null || String(e.date) < String(beforeDate);
    }).sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });
    if (!same.length) return null;
    var e = same[0];
    /* Rule 2 lives here: only same[0] is consulted. */
    var note = e.notes == null ? "" : String(e.notes);
    if (!note.replace(/\s/g, "")) return null;
    return {
      date: e.date,
      note: note,
      isDeload: deloadOf ? !!deloadOf(e) : false,
    };
  }
  /* WORKING history only - deloads are reduced load, which is junk data for
     every progression and trend judgment. */
  function exHistory(log, exId, beforeDate, n, deloadOf) {
    var key = String(exId);
    var out = entriesFor(log, exId, beforeDate).filter(function (e) {
      return !(deloadOf && deloadOf(e));
    });
    if (n != null) out = out.slice(0, n);
    return out.map(function (e) { return { date: e.date, sets: e.exercises[key] || [] }; });
  }
  /* The estimated max per session for one exercise, oldest first.
     Deloads are excluded, as they are from every other trend here.

     The session's estimate is the BEST across its sets, not the first or
     the mean: a working set and a warm-up are both logged, and the max is a
     statement about the best effort. */
  /* ONE place where a method KEY becomes a method, because an unrecognised
     key must never go silent. `ctx.oneRmMethod` comes from a stored profile,
     so it can name a method this build does not have -- a backup written by
     a later version, a hand-edited profile, or a method retired in a future
     one. Before this existed, such a key produced an EMPTY report (every
     estimate refused with "no such one-rep-max method") AND a BLANK method
     label, with nothing on screen saying why. That is precisely the silent
     degradation this project refuses: a degraded result states its reason.

     Falls back to the default so the feature still works, and REPORTS that
     it substituted so the label can say so. Same rule bandPathK follows for
     a key the plate does not offer. */
  function resolveOneRmMethod(k) {
    var m = oneRmMethod(k || ONE_RM_DEFAULT);
    if (m) return { method: m, substituted: false, asked: k || null };
    return { method: oneRmMethod(ONE_RM_DEFAULT), substituted: true, asked: k };
  }

  /* The label for a report's meta row: the method's name, plus the
     substitution if one happened. */
  function oneRmMethodLabel(k) {
    var r = resolveOneRmMethod(k);
    if (!r.substituted) return r.method.name;
    return r.method.name + " - the saved method \"" + String(r.asked) +
           "\" is not recognised, so the default was used";
  }

  function exerciseMaxSeries(ctx, exId) {
    var methodK = resolveOneRmMethod(ctx.oneRmMethod).method.k;
    /* TIMED HOLDS HAVE NO ONE-REP MAX. The ten ids in TIME_BASED store
       SECONDS in the same `reps` field (see isTimeBased). Fed to an equation
       that expects reps, a 30-second hold at a 100 lb stamp returns 200 lb
       under Epley, and a 45-second hold returns EXACTLY 250 lb -- which is
       2.5x and therefore not GREATER than 2.5x, so the runaway guard does not
       fire either. Both print, marked only as out of range.

       The guard lives HERE and not in oneRepMax, which is a pure equation
       wrapper that must not learn this app's exercise catalog. This function
       already has the id. */
    if (isTimeBased(exId)) return [];
    var key = String(exId);
    var rows = [];
    (ctx.log || []).forEach(function (e) {
      if (!e || !e.date) return;
      if (ctx.deloadOf && ctx.deloadOf(e)) return;
      var sets = (e.exercises || {})[key];
      if (!sets || !sets.length) return;
      var ld = entryLoadOf(e, key);
      if (!ld) return;
      var best = null, refusal = null;
      sets.forEach(function (s) {
        /* THE FIRST SEGMENT'S REPS, NOT setReps. setReps SUMS every segment,
           so a drop set of 8+6+4 arrives as 18 -- while `ld.lb` is the TOP
           load. That pairs the heaviest load with the longest rep count and
           estimates a max from a combination that never happened. The first
           segment IS the working set at the top load, which is the same
           convention setBands already uses for the working stack. */
        var seg = workPhase(s);
        var est = oneRepMax(ld.lb, seg.reps || 0, s ? s.rir : null, methodK);
        if (est.refused) {
          /* The FIRST refusal on the session is the one reported. They are
             near enough identical within one session -- same method, same
             load, rep counts a set or two apart -- and a list of seven
             near-copies tells the reader nothing the first one did not. */
          if (refusal == null) refusal = est;
          return;
        }
        if (best == null || est.lb > best.lb) best = est;
      });
      /* A SESSION WHERE EVERY SET WAS REFUSED STAYS IN THE SERIES, marked,
         carrying the reason. It used to be dropped outright -- `if (!best)
         return;` -- and that was silent in the way this project refuses.

         Found in a browser 2026-09-15 on a 24-rep set. Under Lombardi the
         series had three rows ending 2026-09-12; under Brzycki it had ONE,
         dated 2026-07-31, because both September sessions ran past Brzycki's
         asymptote and vanished. The screen then reported a two-month-old
         session as the current estimated max, divided `% OF MAX` by a stale
         load, and said nothing. Worse, the refusal basis -- which names the
         method, the rep count and Lombardi as the way out -- was written,
         discarded one line later, and could not be reached from either app.

         Long sets are the NORMAL case on bands, so this is not an edge: it
         fires on ordinary training as soon as the reader picks Brzycki,
         which the picker recommends for matching other calculators.

         `estMax: null` is what marks the row. Every consumer filters through
         computedRows() below, so a refused row can never be mistaken for a
         number -- but it can be COUNTED and REPORTED, which is the point. */
      if (!best && !refusal) return;
      rows.push({
        date: e.date, estMax: best ? best.lb : null, topLb: ld.lb,
        outOfRange: best ? best.outOfRange : false,
        noRir: best ? best.noRir : !!(refusal && refusal.noRir),
        provenance: ld.provenance, romBlind: ld.romBlind,
        pctOfMax: null,
        refused: !best,
        refusedBasis: best ? null : (refusal ? refusal.basis : null),
        repsToFailure: best ? best.repsToFailure
                            : (refusal ? refusal.repsToFailure : null)
      });
    });
    rows.sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
    /* pctOfMax is filled against the best-ever seen SO FAR at each point, so
       a row read out of the series means the same thing the summary does. */
    var running = null;
    rows.forEach(function (r) {
      /* A refused row carries no estimate, so it can neither raise the
         running best nor be expressed as a percentage of it. It keeps
         pctOfMax null and leaves `running` where the last real estimate
         put it. */
      if (r.estMax == null) return;
      if (running == null || r.estMax > running) running = r.estMax;
      r.pctOfMax = running ? (r.topLb / running) * 100 : null;
    });
    return rows;
  }

  /* The rows that carry a real estimate. EVERY consumer of exerciseMaxSeries
     goes through this, so a refused row -- which is in the series on purpose,
     see above -- can never be read as a number, counted as a session, or
     land at rows[rows.length - 1] as "the latest estimate". */
  function computedRows(rows) {
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].estMax != null) out.push(rows[i]);
    }
    return out;
  }

  /* What was refused, for a caller that wants to SAY so. Returns
     { n, basis, lastDate } -- n is the number of sessions in which no set
     could be estimated, basis is the most recent reason, lastDate the most
     recent such session. */
  /* HOW MANY SESSIONS BETWEEN TWO DATES PRODUCED NO ESTIMATE, for a caller
     that compares rows computedRows handed it. unpricedBetween cannot see
     these: a refused session HAS a load figure -- entryLoadOf priced it --
     and was dropped for a different reason, the equation refusing the rep
     count. So ORM_DECLINING disclosed the one kind of skip and stayed silent
     about the other, although the comparison steps over both identically.

     STRICTLY BETWEEN, and over the FULL series rather than the log, for the
     same two reasons unpricedBetween has: a skip outside the compared span
     was never stepped over, and the series has already excluded deloads. */
  function refusedBetween(rows, fromISO, toISO) {
    var n = 0;
    (rows || []).forEach(function (r) {
      if (!r || !r.refused) return;
      if (String(r.date) <= String(fromISO) || String(r.date) >= String(toISO)) return;
      n++;
    });
    return n;
  }

  function refusedSummary(rows) {
    var out = { n: 0, basis: null, lastDate: null };
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].refused) continue;
      out.n++;
      out.basis = rows[i].refusedBasis;
      out.lastDate = rows[i].date;
    }
    return out;
  }

  /* The three figures the two tabs show.

     pctOfMax DIVIDES BY bestMax, NEVER by the session's own estMax. When a
     set is carried to failure the load and the rep count determine each
     other, so the circular form collapses to a pure function of reps and
     reports nothing but the rep range chosen -- identical for every
     exercise a HIT trainee has ever logged. Against bestMax it says how
     heavy today's work was against demonstrated capacity. */
  function exerciseMaxSummary(ctx, exId) {
    var all = exerciseMaxSeries(ctx, exId);
    var ref = refusedSummary(all);
    var rows = computedRows(all);
    /* `n` counts ESTIMATED sessions, not rows -- unchanged in meaning from
       before refused rows entered the series, which is what keeps every
       existing caller and assertion correct. `refusedN` is the new fact. */
    var out = { estMax: null, bestMax: null, bestMaxDate: null, pctOfMax: null,
                mixedProvenance: false, n: rows.length,
                outOfRange: false, noRir: false,
                refusedN: ref.n, refusedBasis: ref.basis,
                refusedLastDate: ref.lastDate };
    if (!rows.length) return out;
    var last = rows[rows.length - 1];
    var bestRow = rows[0], prov = rows[0].provenance;
    rows.forEach(function (r) {
      if (r.estMax > bestRow.estMax) bestRow = r;
      if (r.provenance !== prov) out.mixedProvenance = true;
    });
    out.estMax = last.estMax;
    out.bestMax = bestRow.estMax;
    out.bestMaxDate = bestRow.date;
    out.pctOfMax = (last.topLb / bestRow.estMax) * 100;
    out.outOfRange = last.outOfRange;
    out.noRir = last.noRir;
    return out;
  }

  /* Two flags and only two. Greg's ruling 2026-09-14: report the numbers,
     judge only the clear cases.

     60 percent is a CHOSEN threshold, on the same footing as the balance
     flags' 0.75 and 1.5 multipliers: stated, tunable, and named in the flag
     text so the reader knows what test fired. */
  var ORM_LIGHT_PCT = 60;
  var ORM_MIN_SESSIONS = 3;

  function oneRmFlags(ctx, exId, groupOf, asOf) {
    var flags = [];
    var g = groupOf ? groupOf(exId) : null;
    /* Same exemption the balance flags make, and for the same reason: these
       groups are not loaded for strength and a percentage of max says
       nothing useful about them. */
    if (g === "MOBILITY" || g === "FULL BODY") return flags;

    /* computedRows FIRST, then the minimum-sessions test. Counting refused
       rows toward ORM_MIN_SESSIONS would let three sessions that produced no
       estimate at all satisfy the gate, and `last` would then be a row whose
       estMax is null. */
    var series = exerciseMaxSeries(ctx, exId);
    var rows = computedRows(series);
    if (rows.length < ORM_MIN_SESSIONS) return flags;

    /* A stale lift is told to RESUME, never that its max is falling.
       EX_DORMANT already covers it, and telling someone their max has
       dropped on a lift they have not done in a month is noise. */
    var last = rows[rows.length - 1];
    /* `asOf`, defaulting to localISO() -- NOT `ctx.today`, which does not
       exist. No makeReportCtx in either app builds that key, so a guard
       written as `ctx.today && ...` is dead in production: it would be
       satisfied only by a test fixture, and every real dormant lift would
       be told its max is falling forever. `opts.asOf || localISO()` is the
       convention resolveWindow already uses for exactly this. */
    var today = asOf || localISO();
    if (daysBetween(last.date, today) >= CONST.DORMANT_DAYS) return flags;

    var sum = exerciseMaxSummary(ctx, exId);
    /* THE SHARED CLAIM, not a second wording of it. This text is unchanged --
       MIXED_BASIS_WHY is the exact tail this string already carried -- and the
       load-series counterpart (mixedBasisClause) now builds on the same one. */
    var provNote = sum.mixedProvenance
      ? " Note: this series mixes provenance, so " + MIXED_BASIS_WHY + "."
      : "";

    var n = rows.length;
    if (n >= 4 &&
        rows[n-1].estMax < rows[n-2].estMax &&
        rows[n-2].estMax < rows[n-3].estMax &&
        rows[n-3].estMax < rows[n-4].estMax) {
      /* TWO KINDS OF SKIP, both disclosed. A session with no load figure is
         UNPRICED; a session the equation refused carries a figure and no
         estimate. gapClause must not describe the second -- calling a priced
         session unpriced is a false statement -- so it gets a sentence of
         its own, beside provNote. */
      var refN = refusedBetween(series, rows[n-4].date, last.date);
      var refNote = refN > 0
        ? " The comparison steps over " + refN + " session" +
          (refN === 1 ? "" : "s") + " in which this method refused an estimate."
        : "";
      flags.push({ code: "ORM_DECLINING",
        text: "Estimated max has fallen three sessions running, from " +
          Math.round(rows[n-4].estMax) + " lb to " + Math.round(last.estMax) +
          " lb" + gapClause(unpricedBetween(ctx, exId, rows[n-4].date, last.date)) +
          "." + refNote + provNote });
    }

    if (sum.pctOfMax != null && sum.pctOfMax < ORM_LIGHT_PCT) {
      flags.push({ code: "ORM_LIGHT",
        text: "Last session worked at " + Math.round(sum.pctOfMax) +
          "% of your best estimated max (" + Math.round(sum.bestMax) +
          " lb on " + sum.bestMaxDate + "), below the " + ORM_LIGHT_PCT +
          "% this report treats as a strength load." + provNote });
    }
    return flags;
  }

  /* Stalled = STALL_N straight working sessions with no improvement in the
     best working-set credit. A segmented set is judged on its WORKING PHASE,
     the first with a full rep (2026-11-04, 2026-11-29); a rom_tempo set is judged at straight-set-equivalent
     reps (Option AB, 2026-11-10); a drop set's drop-downs stay excluded --
     a correct drop set ends low by design and would fake a stall. */
  /* THE STALL JUDGMENT AND THE SESSIONS IT WAS MADE ON, from ONE exHistory
     call (2026-11-10).

     `isStalled` returned a bare boolean and the verdict said "No improvement
     in 3 straight working sessions" while naming no dates -- so a reader had
     no way to tell that TWO of those three sessions can sit outside the
     window whose name is at the top of the tab. This reads `ctx.log`, NOT
     `win.entries`, and that is correct and must not change: the in-workout
     badge needs the same rule, and three working sessions are three working
     sessions whenever they happened. ONLY THE SILENCE WAS WRONG.

     Measured on `rbts_backup_2026-11-10T19-06-32.json`: the CURRENT BLOCK
     window held ONE session (2026-11-10, his first P37 workout) and SIX of
     his eight lifts read STALLED. #43 Standing Band Overhead Press was judged
     on 2026-11-10, 2026-09-24 and 2026-09-17 -- two of the three 54 days
     before the block opened, and before a program change -- and was told to
     "drop back 10% and rebuild" on day one of a new program.

     ONE exHistory CALL, NOT TWO. Computing the span beside the boolean
     rather than in a second function is the point: two calls that must agree
     about which sessions were judged is how a verdict and its own citation
     come to name different sessions. `isStalled` keeps its exact contract
     and delegates, because the setup sheet and the exercise card both call
     it and neither wants the span.

     `entriesFor` sorts NEWEST FIRST, so h[0] is the latest session and
     h[h.length - 1] the earliest -- which is also why the loop below tests
     best[0] against every older reading. */
  function stallState(log, exId, beforeDate, deloadOf) {
    /* A SESSION OF PARTIALS ALONE HAS NO REP COUNT TO COMPARE (2026-11-29).
       Counted, it would score zero best reps and read STALLED for a day the
       lift was too heavy -- the 2026-11-04 defect by another door. It is
       left out and the span reaches one session further back. */
    var h = exHistory(log, exId, beforeDate, null, deloadOf).filter(function (e) {
      return !((e.sets || []).some(partialsOnly) &&
               !workingSets(e.sets).some(function (w) { return setReps(w) > 0; }));
    }).slice(0, CONST.STALL_N);
    /* NULL SPAN WHEN NOT STALLED, never a span with `stalled: false` beside
       it. A span is a citation, and a citation for a judgment that was not
       made is an invitation to quote it anyway. */
    if (h.length < CONST.STALL_N) return { stalled: false, span: null };
    /* THE STALL COMPARISON RUNS ON STRAIGHT-SET EQUIVALENTS (Option AB,
       2026-11-10): sseStallReps credits a rom_tempo set at reps x its
       multiplier, x1 for everything else. The failure mode this exists
       for: a switch from straight 12s to tempo 10s read as "no
       improvement" when 10 x 1.15 = 11.5 is nearly the same effort. The
       multiplier may EXCUSE a would-be stall this way; READY never sees
       it -- sideReady still reads face-value reps.

       sseCredited and mSetSkipped are counted HERE, on the same sessions
       the boolean was decided on, for the same reason the span is: a
       disclosure computed in a second pass can cite sets the judgment
       never saw. mSetSkipped counts plain-shaped m_set sets, the kind
       workingSetOf refuses -- a session of nothing but m_set work scores
       zero best reps, and the verdict must be able to say why. */
    var sseCredited = 0, mSetSkipped = 0;
    var best = h.map(function (e) {
      (e.sets || []).forEach(function (s) {
        if (!s) return;
        var ks = intensAll(s);
        if (ks.indexOf("m_set") >= 0) mSetSkipped++;
        else if (sseMultOf(s) > 1 && workingSetOf(s)) sseCredited++;
      });
      return workingSets(e.sets).reduce(function (m, s) {
        var r = sseStallReps(s); return r > m ? r : m;
      }, 0);
    });
    for (var i = 1; i < best.length; i++) {
      if (best[0] > best[i]) return { stalled: false, span: null };
    }
    return { stalled: true,
             span: { from: h[h.length - 1].date, to: h[0].date, n: h.length,
                     dates: h.map(function (e) { return e.date; }).reverse(),
                     sseCredited: sseCredited, mSetSkipped: mSetSkipped } };
  }
  function isStalled(log, exId, beforeDate, deloadOf) {
    return stallState(log, exId, beforeDate, deloadOf).stalled;
  }
  /* Double progression; a logged RIR raises the rep bar rather than gating it.
     L and R sets are evaluated INDEPENDENTLY
     (reps can legitimately differ per side); untagged sets keep the legacy
     bilateral behavior. Single source of truth for the flag - both the
     in-workout exercise card and the setup sheet call this. */
  function progressionState(ctx, exId, beforeDate) {
    var deloadOf = ctx.deloadOf;
    /* Two sessions, not one: the readiness rule needs a load reference. */
    var h = exHistory(ctx.log, exId, beforeDate, 2, deloadOf);
    var working = h.length ? workingSets(h[0].sets) : [];

    /* --- load awareness -------------------------------------------------
       The rep rule alone cannot tell "hit the bar at the same stack" (a genuine
       progression signal) from "hit the bar because the stack got lighter". Two
       corrections, both from panel recommendation 18:

       1. BACK-OFF SETS. Sets after the heaviest one, at a lighter stack, are
          back-off work. Requiring every set to clear the threshold means a
          deliberate back-off set blocks READY forever. Only sets at the
          session's top load gate readiness.
       2. LOAD REGRESSION. If the last session's top load is BELOW the previous
          working session's, reaching the rep target there is not evidence you
          can add load - you already removed some. Refuse READY and say so. */
    function topOf(sets) {
      return sets.reduce(function (m, s) {
        var l = setTopLoad(s, ctx.bandOf); return l > m ? l : m;
      }, 0);
    }
    var lastTop = topOf(working);
    var prevTop = h.length > 1 ? topOf(workingSets(h[1].sets)) : 0;
    var loadDropped = (prevTop > 0 && lastTop > 0 && lastTop < prevTop);

    if (lastTop > 0) {
      var seenTop = false;
      working = working.filter(function (s) {
        var atTop = setTopLoad(s, ctx.bandOf) >= lastTop;
        if (atTop) { seenTop = true; return true; }
        return !seenTop;          // lighter sets BEFORE the top set still count
      });
    }
    /* READY means you have OUTGROWN the range, not that you reached its top --
       Greg, 2026-09-17. progressReps is the top of the target range (12 for
       him), so the bar is one above it. Time-based exercises keep PROG_SECS
       exactly as before; threshOf already branches on isTimeBased. */
    var timeBased = isTimeBased(exId);
    /* repTargetFor, not threshOf directly: it applies ctx.progressRepsLower
       for a lower-body lift and falls back to ctx.progressReps otherwise
       (2026-11-07). For a HOLD it defers to threshOf and answers PROG_SECS,
       so the timeBased branch below is unchanged. */
    var repTgt = repTargetFor(ctx, exId);
    var thresh = timeBased ? repTgt.target : repTgt.target + 1;
    /* THE REPS RULE AND THE RIR RULE USED TO BE TWO INDEPENDENT LOOPS, and a
       set at RIR 1 against a cap of 0 could never qualify however many reps it
       carried. Reps in reserve are reps you did not do, so they RAISE the bar
       rather than closing the gate: 13 at RIR 0, 14 at RIR 1, 15 at RIR 2.
       Greg's rule, 2026-09-17.

       `rir` ABSENT CONTRIBUTES 0, so every entry logged before this keeps its
       current meaning and there is no migration. A non-numeric rir (a string
       from an import, a boolean) is treated as absent for the same reason the
       one-rep-max guard refuses it -- see the 2026-09-15 RIR guard work.

       ctx.rirTarget is NO LONGER CONSULTED HERE. It is what you aim for: it
       seeds new set rows and prints on the prescription line. The logged RIR is
       what moves the bar. That split is what makes a HIT profile's target of 0
       safe -- it no longer disqualifies a RIR-1 set, it asks for one more rep. */
    function sideReady(list) {
      if (!list.length) return false;
      var i;
      for (i = 0; i < list.length; i++) {
        var s = list[i];
        var rir = setRir(s);
        var bar = timeBased ? thresh : thresh + rir;
        if (setReps(s) < bar) return false;
      }
      return true;
    }
    /* THE BAR THE USER ACTUALLY FACED, so the analyzer can name it. sideReady
       applies `thresh + rir` PER SET; `threshold` alone is the base and
       understates what a set with reps in reserve had to clear. Reporting only
       the base made NEAR give wrong advice -- a lift at 12 reps and RIR 3 is 4
       short of a bar of 16, and the old line said "1r short ... push 1-2 more
       reps". Greg's ruling, 2026-09-17.

       The LARGEST rir among the judged sets, because every set must clear its
       own bar, so the highest one is what the exercise has to reach. Always 0
       for a time-based exercise, which ignores rir entirely. */
    var rirAdd = 0;
    if (!timeBased) {
      working.forEach(function (s) {
        var r = setRir(s);
        if (r > rirAdd) rirAdd = r;
      });
    }
    var bySide = { B: [], L: [], R: [] };
    working.forEach(function (s) { bySide[setSide(s) || "B"].push(s); });
    var sides = (bySide.L.length || bySide.R.length)
      ? { hasL: bySide.L.length > 0, hasR: bySide.R.length > 0,
          L: sideReady(bySide.L), R: sideReady(bySide.R) }
      : null;
    var repsReady = sides ? (sides.L || sides.R) : sideReady(bySide.B);
    /* THE SECOND BAR (2026-11-07). READY requires the reps AND the time.
       `working` is the judged set list -- the same one sideReady saw -- so
       the two bars are decided on the same sets. tulBar is null when the
       bar does not apply, and a null bar does not withhold READY. */
    var tulBar = tulBarState(ctx, exId, working);
    var ready = repsReady && !loadDropped && (tulBar ? tulBar.ready : true);
    /* ONE CALL, and both halves read off it -- see stallState. Computing the
       boolean here and the span somewhere else would let a verdict cite
       sessions it was not decided on. */
    var st = stallState(ctx.log, exId, beforeDate, deloadOf);
    return {
      ready: ready,
      sides: sides,
      /* NOT gated on loadDropped: flat reps with FALLING load is a genuine
         stall. It is RISING load that suppresses STALLED (see exerciseVerdict),
         because flat reps at a heavier stack is load progression. */
      stalled: !ready && st.stalled,
      /* THE SESSIONS THAT STALL WAS JUDGED ON, or null. Null whenever
         `stalled` is false -- including when `ready` suppressed it -- so a
         caller can never quote a span behind a judgment that was not made. */
      stallSpan: (!ready && st.stalled) ? st.span : null,
      threshold: thresh,
      rirAdd: rirAdd,
      barApplied: thresh + rirAdd,
      /* Set when the rep target was met but the load had come down, so callers
         can explain the withheld READY instead of just not showing it. */
      loadDropped: loadDropped,
      repsReady: repsReady,
      /* null when the time bar does not apply: a hold id, or no
         tulTargetSec on the profile. A caller must treat null as "this
         lift has no time bar", never as "the time bar failed". */
      tulBar: tulBar,
      lastTop: lastTop,
      prevTop: prevTop,
    };
  }

  /* ---- program block detection ------------------------------------------
     Log entries carry no block instance id, so a boundary is inferred: the
     programId changed, or workoutNum failed to increase (a restart).
     KNOWN LIMITATION: a past session hand-logged out of order can split a
     block. Callers surface the block count and spans so that stays visible. */
  function detectBlocks(log) {
    var blocks = [], cur = null, prevNum = null;
    sortedLog(log).forEach(function (e) {
      var num = (e.workoutNum == null) ? null : Number(e.workoutNum);
      var restart = (num != null && prevNum != null && num <= prevNum);
      if (!cur || e.programId !== cur.programId || restart) {
        cur = { programId: e.programId, from: e.date, to: e.date, entries: [] };
        blocks.push(cur);
      }
      cur.to = e.date;
      cur.entries.push(e);
      prevNum = num;
    });
    return blocks;
  }

  /* ---- shared formatting ------------------------------------------------ */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  /* Text bar, drawn identically by both renderers so markdown and print agree. */
  function barText(pct, width) {
    width = width || 20;
    var p = (pct == null || isNaN(pct)) ? 0 : Math.max(0, Math.min(100, pct));
    var n = Math.round((p / 100) * width), s = "", i;
    for (i = 0; i < width; i++) s += (i < n ? "#" : "-");
    return s;
  }
  function pctStr(p) {
    if (p == null || isNaN(p)) return "0%";
    return Math.round(p) + "%";
  }
  /* One exercise block flattened into ordered label/text lines. Shared by both
     renderers so they can never disagree about which lines an exercise shows.
     Any null field is simply omitted rather than printed as "null". */
  function exLines(r) {
    var out = [];
    if (r.technique) out.push({ k: "TECHNIQUE", v: r.technique, cls: "flag" });
    if (r.lastDate) {
      /* The SET count comes from buildSetupDoc, which is the only place that
         knows it. lastSets holds one string per set PLUS one per drop-set
         phase, so counting THAT reported "3 sets" for ONE two-phase drop set
         -- a line count wearing a set count's label. A document built without
         the field prints no count at all rather than a wrong one, which is
         also what the spec's Decision 4 originally specified. */
      var n = r.lastSetN;
      out.push({ k: "Last (" + r.lastDate + ")",
                 v: (typeof n === "number" && n > 0)
                      ? (n + (n === 1 ? " set" : " sets")) : "",
                 cls: "" });
      /* One line per logged set, verbatim from setLines -- the same strings
         the history report prints. cls "setline" is what tells the two
         renderers to preserve the alignment. */
      (r.lastSets || []).forEach(function (t) {
        out.push({ k: "", v: t, cls: "setline" });
      });
    } else {
      out.push({ k: "Last", v: "no prior log - first session", cls: "warn" });
    }
    if (r.deloadWarn) {
      out.push({ k: "", v: "(deload - was reduced load)", cls: "warn" });
    }
    /* Only when EVERY set used the same stack and the same fold; otherwise
       buildSetupDoc sets these to null and the per-set lines above carry the
       truth on their own. */
    if (r.bands) out.push({ k: "Bands", v: r.bands + (r.res ? "   (" + r.res + ")" : ""), cls: "" });
    if (r.gear) out.push({ k: "Gear", v: r.gear, cls: "" });
    if (r.benchRung) out.push({ k: "Bench", v: r.benchRung, cls: "" });
    (r.flags || []).forEach(function (f) {
      out.push({ k: "", v: ">> " + f, cls: "flag" });
    });
    return out;
  }
  function exTitle(r) {
    var bits = [];
    if (r.group) bits.push(r.group);
    if (r.cls) bits.push(String(r.cls).toUpperCase());
    var tag = bits.length ? "  [" + bits.join(" / ") + "]" : "";
    return r.n + ". " + r.name + tag;
  }
  /* Write-in blanks. Time-based exercises (planks / holds / carries) are logged
     in seconds, so the row carries its own unit and the sheet never invites reps
     where seconds belong. Defaults to "r" when the row omits it. */
  function blanksLine(r) {
    var u = r.unit || "r";
    return (r.blanks || []).map(function (b) {
      return b + " ____" + u + " ____";
    }).join("   ");
  }

  /* ---- markdown renderer ------------------------------------------------ */
  function renderMarkdown(doc) {
    var L = [];
    L.push("# " + doc.title);
    L.push("");
    if ((doc.meta || []).length) {
      L.push(doc.meta.map(function (m) {
        return "**" + m.label + ":** " + m.value;
      }).join("  |  "));
      L.push("");
    }
    (doc.sections || []).forEach(function (sec) {
      if (sec.heading) { L.push("## " + sec.heading); L.push(""); }
      if (sec.type === "kv") {
        (sec.rows || []).forEach(function (r) {
          L.push("- **" + r.label + ":** " + r.value);
        });
        L.push("");
      } else if (sec.type === "table") {
        var cols = sec.cols || [];
        L.push("| " + cols.join(" | ") + " |");
        L.push("| " + cols.map(function () { return "---"; }).join(" | ") + " |");
        (sec.rows || []).forEach(function (row) {
          L.push("| " + row.map(function (c) {
            return c == null ? "" : String(c);
          }).join(" | ") + " |");
        });
        L.push("");
      } else if (sec.type === "exercises") {
        (sec.rows || []).forEach(function (r) {
          L.push("### " + exTitle(r) + "  `#" + r.id + "`");
          exLines(r).forEach(function (ln) {
            /* Inline code, so the run of spaces that aligns the columns
               survives markdown -- the same trick blanksLine already uses. */
            if (ln.cls === "setline") { L.push("- `" + ln.v + "`"); return; }
            L.push("- " + (ln.k ? "**" + ln.k + ":** " : "") + ln.v);
          });
          var bl = blanksLine(r);
          if (bl) { L.push(""); L.push("`" + bl + "`"); }
          L.push("");
        });
      } else if (sec.type === "bars") {
        L.push("```");
        (sec.rows || []).forEach(function (r) {
          var lab = (r.label + "            ").slice(0, 12);
          L.push(lab + " " + barText(r.pct, 20) + " " + pctStr(r.pct) +
                 "  " + (r.value == null ? "" : r.value) +
                 (r.note ? "  " + r.note : ""));
        });
        L.push("```");
        L.push("");
      } else if (sec.type === "logged") {
        (sec.rows || []).forEach(function (r) {
          L.push("### " + r.name + "  `#" + r.id + "`" + (r.group ? "  " + r.group : ""));
          if (r.gear) L.push("- **Gear:** " + r.gear);
          if (r.benchRung) L.push("- **Bench:** " + r.benchRung);
          L.push("```");
          (r.lines || []).forEach(function (t) { L.push(t); });
          L.push("```");
          L.push("");
        });
      } else if (sec.type === "notes") {
        (sec.rows || []).forEach(function (t) { L.push(t); L.push(""); });
      }
    });
    L.push("---");
    L.push("_Generated " + doc.generatedAt + " by Resistance Band Training System_");
    return L.join("\n");
  }

  /* ---- print HTML renderer --------------------------------------------- */
  var PRINT_CSS = [
    "#rbts-print-root{background:#fff;color:#000;font-family:'Courier New',monospace;font-size:9.5pt;line-height:1.35;}",
    "#rbts-print-root h1{font-size:13pt;letter-spacing:.06em;margin:0 0 2pt;}",
    "#rbts-print-root h2{font-size:10.5pt;margin:9pt 0 3pt;border-bottom:1px solid #000;padding-bottom:1pt;}",
    "#rbts-print-root h3{font-size:10pt;margin:5pt 0 1pt;}",
    "#rbts-print-root .meta{margin:0 0 7pt;font-size:9pt;}",
    "#rbts-print-root .meta span{margin-right:16pt;}",
    "#rbts-print-root table{border-collapse:collapse;width:100%;font-size:9pt;margin-bottom:6pt;}",
    "#rbts-print-root th,#rbts-print-root td{border:1px solid #999;padding:2pt 4pt;text-align:left;}",
    "#rbts-print-root th{background:#eee;}",
    "#rbts-print-root .ex{page-break-inside:avoid;margin-bottom:7pt;}",
    "#rbts-print-root .ln{margin-left:14pt;}",
    /* pre-WRAP, never pre. `pre` forbids wrapping, so a set line wider than
       the printable page ran off the right edge and was CUT OFF -- taking
       SINGLED / DOUBLED, the resistance and the intensifier tag with it,
       which is the whole point of the line. Measured on the real log:
       the longest set line is 183 characters and 62 of them exceed the
       ~100 a US Letter page holds at 9pt Courier. pre-wrap keeps the runs
       of spaces that align the columns and breaks at the spaces between
       them. overflow-wrap handles a single unbroken token longer than the
       page. No margin-left here: renderPrintHTML emits class="ln setline",
       so .ln's 14pt already applies, and repeating it meant a future change
       to .ln would move every line EXCEPT these. */
    "#rbts-print-root .setline{white-space:pre-wrap;overflow-wrap:break-word;font-size:9pt;}",
    "#rbts-print-root .flag{font-weight:bold;}",
    "#rbts-print-root .warn{font-style:italic;}",
    "#rbts-print-root .blanks{margin-left:14pt;margin-top:2pt;}",
    /* The printed HISTORY report puts its set lines inside <pre>, which has
       the same non-wrapping default and the same 183-character content.
       That half was NOT caused by the fold display -- it predates it -- and
       it takes the same one-word fix. */
    "#rbts-print-root pre{margin:0 0 6pt;font-size:9pt;white-space:pre-wrap;overflow-wrap:break-word;}",
    "#rbts-print-root .pgbreak{page-break-before:always;}",
    "#rbts-print-root .gen{margin-top:10pt;font-size:8pt;color:#444;border-top:1px solid #999;padding-top:2pt;}"
  ].join("");

  function renderPrintHTML(doc) {
    var H = [];
    H.push("<style>" + PRINT_CSS + "</style>");
    H.push("<h1>" + esc(doc.title) + "</h1>");
    if ((doc.meta || []).length) {
      H.push('<div class="meta">' + doc.meta.map(function (m) {
        return "<span><b>" + esc(m.label) + ":</b> " + esc(m.value) + "</span>";
      }).join("") + "</div>");
    }
    (doc.sections || []).forEach(function (sec) {
      var pb = sec.pageBreak ? ' class="pgbreak"' : "";
      if (sec.heading) H.push("<h2" + pb + ">" + esc(sec.heading) + "</h2>");
      else if (sec.pageBreak) H.push('<div class="pgbreak"></div>');
      if (sec.type === "kv") {
        (sec.rows || []).forEach(function (r) {
          H.push('<div class="ln"><b>' + esc(r.label) + ":</b> " + esc(r.value) + "</div>");
        });
      } else if (sec.type === "table") {
        H.push("<table><tr>" + (sec.cols || []).map(function (c) {
          return "<th>" + esc(c) + "</th>";
        }).join("") + "</tr>");
        (sec.rows || []).forEach(function (row) {
          H.push("<tr>" + row.map(function (c) {
            return "<td>" + esc(c) + "</td>";
          }).join("") + "</tr>");
        });
        H.push("</table>");
      } else if (sec.type === "exercises") {
        (sec.rows || []).forEach(function (r) {
          H.push('<div class="ex' + (r.pageBreak ? " pgbreak" : "") + '">');
          H.push("<h3>" + esc(exTitle(r)) + "  #" + esc(r.id) + "</h3>");
          exLines(r).forEach(function (ln) {
            H.push('<div class="ln ' + ln.cls + '">' +
              (ln.k ? "<b>" + esc(ln.k) + ":</b> " : "") + esc(ln.v) + "</div>");
          });
          var bl = blanksLine(r);
          if (bl) H.push('<div class="blanks">' + esc(bl) + "</div>");
          H.push("</div>");
        });
      } else if (sec.type === "bars") {
        H.push("<pre>" + (sec.rows || []).map(function (r) {
          var lab = (r.label + "            ").slice(0, 12);
          return esc(lab + " " + barText(r.pct, 20) + " " + pctStr(r.pct) +
                     "  " + (r.value == null ? "" : r.value) +
                     (r.note ? "  " + r.note : ""));
        }).join("\n") + "</pre>");
      } else if (sec.type === "logged") {
        (sec.rows || []).forEach(function (r) {
          H.push('<div class="ex">');
          H.push("<h3>" + esc(r.name) + "  #" + esc(r.id) +
                 (r.group ? "  " + esc(r.group) : "") + "</h3>");
          if (r.gear) H.push('<div class="ln"><b>Gear:</b> ' + esc(r.gear) + "</div>");
          if (r.benchRung) H.push('<div class="ln"><b>Bench:</b> ' + esc(r.benchRung) + "</div>");
          H.push("<pre>" + (r.lines || []).map(esc).join("\n") + "</pre>");
          H.push("</div>");
        });
      } else if (sec.type === "notes") {
        (sec.rows || []).forEach(function (t) {
          H.push('<div class="ln">' + esc(t) + "</div>");
        });
      }
    });
    H.push('<div class="gen">Generated ' + esc(doc.generatedAt) +
           " by Resistance Band Training System</div>");
    return H.join("\n");
  }

  /* ---- setup sheet ------------------------------------------------------ */
  /* "Serious Steel Red #2 x2 + X3 Light" - duplicates collapse to a xN count,
     preserving first-seen order. */
  function bandStackLabel(bandIds, bandOf) {
    var counts = {}, order = [];
    (bandIds || []).forEach(function (id) {
      if (counts[id] == null) { counts[id] = 0; order.push(id); }
      counts[id]++;
    });
    return order.map(function (id) {
      var b = bandOf(id);
      var nm = b ? (b.brand + " " + b.color + (b.model ? " " + b.model : "")) : String(id);
      return nm + (counts[id] > 1 ? " x" + counts[id] : "");
    }).join(" + ");
  }
  /* Fuller form for the pull list: adds length and the printed rating, since
     that is what you match against when picking a band off the rack. */
  function bandCatalogLabel(b) {
    if (!b) return "";
    return b.brand + " " + b.color + (b.model ? " " + b.model : "") +
           (b.lengthIn ? " " + b.lengthIn + "in" : "") +
           (b.res ? " (" + b.res + ")" : "");
  }
  /* The same MAXIMUM rule, two levels down: the most of each band id any one
     SEGMENT needs, then the most any one SET needs. Never a sum -- a drop set
     that removes bands between phases must not read as needing twice as many.
     Module scope rather than a closure inside buildSetupDoc, so all three
     levels of one rule sit together and this one is directly testable. */
  function stagedBandsOf(sets) {
    var maxC = {}, order = [], out = [], i;
    (sets || []).forEach(function (s) {
      var perSet = {};
      setSegments(s).forEach(function (g) {
        var perSeg = {};
        ((g && g.bands) || []).forEach(function (bid) {
          perSeg[bid] = (perSeg[bid] || 0) + 1;
        });
        Object.keys(perSeg).forEach(function (bid) {
          if (perSet[bid] == null || perSeg[bid] > perSet[bid]) perSet[bid] = perSeg[bid];
        });
      });
      Object.keys(perSet).forEach(function (bid) {
        if (maxC[bid] == null) { maxC[bid] = 0; order.push(bid); }
        if (perSet[bid] > maxC[bid]) maxC[bid] = perSet[bid];
      });
    });
    for (i = 0; i < order.length; i++) {
      for (var q = 0; q < maxC[order[i]]; q++) out.push(order[i]);
    }
    return out;
  }
  /* THE SAME MAXIMUM RULE FOR IRON, and it has to be the same rule: what to
     carry to the rack is "the most of this weight any one set needs", never
     a sum. Two sets at two 40s still means carrying ONE pair.

     A DUMBBELL DROP SET NEEDS BOTH PAIRS, and this returns both -- the
     maximum is taken PER WEIGHT, so two 40s down to two 30s yields 40,40,
     30,30. That is correct: you set both pairs out before you start, which
     is the whole point of a pull list.

     Keyed by the WEIGHT rather than a band id, so the keys are numbers that
     JavaScript turns into strings on an object. They are turned back with
     Number() at the one place that reads them -- see the DUMBBELLS row in
     buildSetupDoc. */
  function stagedDumbbellsOf(sets) {
    var maxC = {}, order = [], out = [], i;
    (sets || []).forEach(function (s) {
      var perSet = {};
      setSegments(s).forEach(function (g) {
        if (!finitePosNum(g && g.dbLb)) return;
        var n = finitePosNum(g.dbCount) ? Math.round(g.dbCount) : 1;
        var k = String(g.dbLb);
        if (perSet[k] == null || n > perSet[k]) perSet[k] = n;
      });
      Object.keys(perSet).forEach(function (k) {
        if (maxC[k] == null) { maxC[k] = 0; order.push(k); }
        if (perSet[k] > maxC[k]) maxC[k] = perSet[k];
      });
    });
    /* Heaviest first: that is the order you pick them off the rack, and it
       puts the set you open with at the front. */
    order.sort(function (a, b) { return Number(b) - Number(a); });
    for (i = 0; i < order.length; i++) {
      for (var q = 0; q < maxC[order[i]]; q++) out.push(Number(order[i]));
    }
    return out;
  }
  /* Staging quantity is the MAXIMUM any single exercise needs, never the sum:
     two exercises each using two red bands still means carrying two. */
  function pullList(perEx) {
    var bandMax = {}, bandOrder = [], gearMax = {}, gearOrder = [];
    var dbMax = {}, dbOrder = [];
    (perEx || []).forEach(function (ex) {
      var bc = {}, gc = {}, dc = {};
      (ex.bandIds || []).forEach(function (id) { bc[id] = (bc[id] || 0) + 1; });
      (ex.gearIds || []).forEach(function (id) { gc[id] = (gc[id] || 0) + 1; });
      /* THE IRON TAKES THE SAME MAXIMUM-ACROSS-EXERCISES RULE as the bands
         above it: two lifts each wanting a pair of 40s still means carrying
         ONE pair. The per-exercise list arrives already staged by
         stagedDumbbellsOf, so this level only has to compare exercises. */
      (ex.dbLbs || []).forEach(function (lb) { dc[lb] = (dc[lb] || 0) + 1; });
      Object.keys(bc).forEach(function (id) {
        if (bandMax[id] == null) { bandMax[id] = 0; bandOrder.push(id); }
        if (bc[id] > bandMax[id]) bandMax[id] = bc[id];
      });
      Object.keys(gc).forEach(function (id) {
        if (gearMax[id] == null) { gearMax[id] = 0; gearOrder.push(id); }
        if (gc[id] > gearMax[id]) gearMax[id] = gc[id];
      });
      Object.keys(dc).forEach(function (lb) {
        if (dbMax[lb] == null) { dbMax[lb] = 0; dbOrder.push(lb); }
        if (dc[lb] > dbMax[lb]) dbMax[lb] = dc[lb];
      });
    });
    dbOrder.sort(function (a, b) { return Number(b) - Number(a); });
    return {
      bands: bandOrder.map(function (id) { return { id: id, count: bandMax[id] }; }),
      gear: gearOrder.map(function (id) { return { id: id, count: gearMax[id] }; }),
      /* `lb` is a NUMBER here, turned back from the object key it had to
         become. A caller printing it must not get the string "40". */
      dumbbells: dbOrder.map(function (lb) {
        return { lb: Number(lb), count: dbMax[lb] };
      })
    };
  }
  /* "BENCH RUNG 3", or "BENCH RUNG 1 (FLAT)". NULL when no rung was recorded,
     so the row is ABSENT from the printed document rather than printing a rung
     nobody chose. Added 2026-11-19.

     `finitePos`, never isFinite: a 0 is never a rung (they are 1-based) and an
     imported "3" is a string, and neither must print as "BENCH RUNG 0" or
     "BENCH RUNG 3" off a value the app would refuse to store.

     DELIBERATELY NOT IN `pullList`, and the reason is worth keeping because the
     spec got it wrong first. `pullList` is a MAXIMUM ACROSS EXERCISES -- right
     for the iron, since two lifts each wanting a pair of 40s means carrying ONE
     pair, and meaningless for a rung, since two exercises can sit at two
     different rungs and there is no maximum rung to set the bench to once. A
     rung is adjusted per exercise, so it belongs on the per-exercise row where
     the gear label already sits. `test_reports.cjs` asserts pullList has no
     rung axis, so nobody adds one later. */
  function benchRungLabel(n) {
    if (!finitePos(n)) return null;
    var r = Math.round(n);
    return "BENCH RUNG " + r + (r === 1 ? " (FLAT)" : "");
  }

  /* "Unknown Brand" is a placeholder the ADD GEAR form needs (it asks for a
     brand), not something to read back. Wherever gear is LISTED, PICKED or
     SHOWN, an item with a placeholder brand reads as its name alone ("Yoga
     Mat", never "Unknown Brand Yoga Mat") and sorts by that name. Gear with
     a real brand keeps it. Case-blind and whitespace-blind, so a typed
     "unknown  brand" matches too. (2026-12-15) */
  var GEAR_PLACEHOLDER_BRANDS = ["", "unknown", "unknown brand", "no brand", "unbranded", "n/a"];
  function gearBrandShown(brand) {
    var b = String(brand == null ? "" : brand).trim().toLowerCase().replace(/\s+/g, " ");
    return GEAR_PLACEHOLDER_BRANDS.indexOf(b) < 0;
  }
  /* One item's display name: "Clench Carbon Pro Bar", or "Yoga Mat". */
  function gearItemName(g) {
    if (!g) return "";
    var name = String(g.name == null ? "" : g.name).trim();
    if (!gearBrandShown(g.brand)) return name || "item";
    return String(g.brand).trim() + (name ? " " + name : "");
  }
  /* Sort key, case-blind: a branded item sorts by brand then name, an item
     with a placeholder brand sorts by its name, so "Barbell Pad" lands under
     B among the brands rather than in an "Unknown Brand" block. */
  function gearSortKey(g) {
    if (!g) return ["", ""];
    var name = String(g.name == null ? "" : g.name).trim().toLowerCase();
    return gearBrandShown(g.brand) ? [String(g.brand).trim().toLowerCase(), name] : [name, ""];
  }
  function gearCompare(a, b) {
    var A = gearSortKey(a), B = gearSortKey(b);
    for (var i = 0; i < 2; i++) {
      if (A[i] !== B[i]) return A[i] < B[i] ? -1 : 1;
    }
    return 0;
  }

  function gearLabel(gearIds, gearOf) {
    var counts = {}, order = [];
    (gearIds || []).forEach(function (id) {
      if (counts[id] == null) { counts[id] = 0; order.push(id); }
      counts[id]++;
    });
    return order.map(function (id) {
      var g = gearOf(id);
      var nm = g ? gearItemName(g) : String(id);
      return nm + (counts[id] > 1 ? " x" + counts[id] : "");
    }).join(", ");
  }
  /* "12r / 12r / 10r+4p" - per-set reps with side tags and partials. */
  function repsLabel(sets, exId) {
    var u = repUnit(exId);
    return (sets || []).map(function (s) {
      var side = setSide(s);
      return setReps(s) + u + partialsPhrase(s) + (side ? " " + side : "");
    }).join(" / ");
  }

  /* The SESSION heading, with the session key appended exactly ONCE.

     The two apps disagree about whose job the key is. The HTML app's
     sessionLabelOf is sessionDisplay, which already appends " (C)" for the
     legacy single-letter keys C-G; the PWA's is dayName, which does not.
     Appending unconditionally printed "CHEST (C) (C)" on every setup sheet and
     every history report in the HTML app. Found in a browser 2026-08-29.
     Neither parity suite could see it: both feed ONE shared ctx to both apps,
     so the difference between the two real sessionLabelOf functions never
     reached this line. */
  function sessionHeading(label, sKey) {
    var suffix = " (" + sKey + ")";
    label = String(label == null ? "" : label);
    return label.slice(-suffix.length) === suffix ? label : label + suffix;
  }

  /* The last NON-DELOAD entry for this program AND session key, before the
     date. Same scoping as lastSessionNote (session keys repeat across
     programs), but deloads are SKIPPED: a deload runs its own circuit, so
     every exercise in it would read as "added". */
  function lastSameSessionEntry(log, programId, sKey, beforeDate, deloadOf) {
    var same = (log || []).filter(function (e) {
      if (!e || e.date == null || e.date === "") return false;
      if (String(e.programId) !== String(programId)) return false;
      if (String(e.session) !== String(sKey)) return false;
      if (deloadOf && deloadOf(e)) return false;
      return beforeDate == null || String(e.date) < String(beforeDate);
    }).sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });
    return same.length ? same[0] : null;
  }
  /* PULL LIST ORDER. Bands: brand A-Z (case-blind), then HEAVIEST first by
     the rated top, then the rated bottom, then the label so the order is
     stable. An id the catalog no longer knows sorts LAST rather than
     throwing. Sorts IN PLACE and returns the list. */
  function sortPullBands(list, bandOf) {
    function info(x) {
      var b = bandOf ? bandOf(x.id) : null;
      var r = b ? parseResRange(b.res) : { min: 0, max: 0 };
      return { known: !!b, brand: b ? String(b.brand || "").toLowerCase() : "",
               max: r.max || r.min, min: r.min,
               label: b ? bandCatalogLabel(b) : String(x.id) };
    }
    return (list || []).sort(function (a, b) {
      var A = info(a), B = info(b);
      if (A.known !== B.known) return A.known ? -1 : 1;
      if (A.brand !== B.brand) return A.brand < B.brand ? -1 : 1;
      if (A.max !== B.max) return B.max - A.max;
      if (A.min !== B.min) return B.min - A.min;
      return A.label < B.label ? -1 : (A.label > B.label ? 1 : 0);
    });
  }
  /* Gear: brand A-Z, then item name A-Z, both case-blind; an item with a
     placeholder brand sorts by its name (gearSortKey). Unknown ids LAST. */
  function sortPullGear(list, gearOf) {
    function key(x) {
      var g = gearOf ? gearOf(x.id) : null;
      if (!g) return [1, "", String(x.id)];
      var k = gearSortKey(g);
      return [0, k[0], k[1]];
    }
    return (list || []).sort(function (a, b) {
      var A = key(a), B = key(b);
      for (var i = 0; i < 3; i++) {
        if (A[i] !== B[i]) return A[i] < B[i] ? -1 : 1;
      }
      return 0;
    });
  }

  function buildSetupDoc(ctx, opts) {
    var prog = opts.prog, sKey = opts.sKey, week = opts.week;
    var session = ctx.sessionExOf(prog, sKey) || { primary: {}, accessories: {} };
    var techMap = ctx.techMapOf(prog, week, sKey) || {};
    var slots = []
      .concat(ctx.orderSlots(session.primary || {}, opts.focusLabel))
      .concat(ctx.orderSlots(session.accessories || {}, opts.focusLabel));

    var exRows = [], perEx = [], rawEntries = [], dbUnknown = [], n = 0;
    /* ONE ROW BUILDER for both exercise sections -- the program's own slots
       and the ADDED LAST TIME section below them -- so the two cannot drift
       in what they print or how they judge READY. */
    function addExRow(slot, id, rowsOut, perExOut) {
      if (id == null) return;
      n++;
      var lu = lastUse(ctx.log, id, opts.date, ctx.deloadOf);
      /* Same last-used entry lastUse() derives from, kept whole (not the
         stripped {date,sets,gear,isDeload} shape) so loadCaveatNotes below
         can read its .load stamp. */
      var rawLu = entriesFor(ctx.log, id, opts.date)[0];
      if (rawLu) rawEntries.push(rawLu);
      var ps = progressionState(ctx, id, opts.date);
      /* SET ONE's stack, and deliberately so: this feeds ctx.suggestOf, which
         answers "what do I ADD to the working stack". What to CARRY is a
         different question, answered by pullBands below. */
      var bandIds = lu ? setBands(lu.sets[0]) : [];
      var gearIds = lu ? (lu.gear || []) : [];
      /* WHAT TO CARRY TO THE RACK: the maximum count of each band id across
         segments within a set, then across sets. Never a sum -- the same rule
         pullList applies across exercises. A drop set that removes bands
         between phases must not read as needing twice as many. */
      var pullBands = lu ? stagedBandsOf(lu.sets) : [];
      /* WHAT IRON TO SET OUT, from the LAST SESSION of this lift -- Greg's
         ruling, 2026-11-18. The sheet is written BEFORE the session exists,
         so there is no weight to read except the one he used last time, and
         saying nothing would leave a lift that definitely needs iron absent
         from the list of what to carry.

         IT IS A REMINDER, NOT A PRESCRIPTION. The advice about what to lift
         next is READY's job and says so in its own words; this row only
         answers "what do I pick up off the rack before I start". */
      var pullDb = lu ? stagedDumbbellsOf(lu.sets) : [];
      /* A DUMBBELL LIFT WITH NO WEIGHT TO QUOTE gets NAMED instead of being
         silently missing -- a first session, or one logged before the weight
         box existed. The honest row says which lift it cannot price rather
         than leaving a gap the reader has to notice. */
      if (isDumbbellLift(id) && !pullDb.length) dbUnknown.push(ctx.nameOf(id));
      /* One formatted line per set, from the SAME function the history report
         uses, so the two printouts cannot drift. */
      var lastSets = [];
      if (lu) {
        lu.sets.forEach(function (s, si) {
          setLines(s, si, id, ctx).forEach(function (t) { lastSets.push(t); });
        });
      }
      /* The exercise-level band summary survives only when every set agrees,
         stack AND fold. A summary contradicting the per-set lines printed
         directly beneath it is worse than no summary. */
      var sameStack = true;
      if (lu && lu.sets.length) {
        var key0 = stackKeyOf(lu.sets[0]);
        for (var ki = 0; ki < lu.sets.length; ki++) {
          /* A SEGMENTED set has no single stack to summarise: a drop set
             removes bands between phases, so phase two contradicts any
             summary drawn from phase one. The old loop started at set TWO and
             so skipped a LONE drop set entirely -- one set, nothing to compare
             it against -- and printed phase one's stack as the exercise's
             band summary, two lines under the phase line that disagrees with
             it. stackKeyOf reads the first segment only, which is why the
             segment test comes FIRST rather than being folded into the key. */
          if (setSegments(lu.sets[ki]).length > 1) { sameStack = false; break; }
          if (stackKeyOf(lu.sets[ki]) !== key0) { sameStack = false; break; }
        }
      }
      var flags = [];
      if (ps.ready) {
        /* Panel finding 5, same gate as exerciseVerdict. This flag is built
           INDEPENDENTLY of the verdict, so it needs its own test -- gating
           only the verdict would leave the printed sheet still saying
           "add a band" for dynamic neck work. */
        if (noLoadSuggest(id)) {
          flags.push("READY TO PROGRESS - " + NO_LOAD_ADVICE);
        } else {
          /* IRON FIRST, WHEN THERE IS IRON -- the same order and the same
             wording exerciseVerdict uses, and it sits BELOW the
             noLoadSuggest gate above for the same reason: dynamic neck work
             must never reach load advice. The weight is the LAST WORKING
             session's first set, the session progressionState judged, read
             through setDumbbell so a drop set reports its opening pair.
             An empty rack answers "none" and falls through to the band
             advice, exactly as it does on ANALYZE. Added 2026-11-26. */
          var ironStep = null;
          if (isDumbbellLift(id)) {
            var lastWork = exHistory(ctx.log, id, opts.date, 1, ctx.deloadOf)[0];
            var dbNow = lastWork ? setDumbbell(lastWork.sets[0]) : null;
            if (dbNow) ironStep = dumbbellNextStep(ctx.dumbbellsOwned, dbNow.each, dbNow.count);
          }
          if (ironStep && ironStep.kind !== "none") {
            flags.push("READY TO PROGRESS - " + ironStep.text);
          } else {
            var sug = ctx.suggestOf ? ctx.suggestOf(bandIds) : null;
            var how = sug ? (sug.add || sug.swap) : null;
            flags.push("READY TO PROGRESS" + (how ? " - " + how : " - add a band"));
          }
        }
      } else if (ps.stalled) {
        flags.push("STALLED " + CONST.STALL_N +
          " sessions - apply a technique, or drop back 10% and rebuild");
      }
      /* Per-side asymmetry is worth calling out on paper: you set up for the
         weaker side differently than the stronger one. */
      if (ps.sides) {
        if (ps.sides.L && !ps.sides.R) flags.push("LEFT side ready, right is behind");
        if (ps.sides.R && !ps.sides.L) flags.push("RIGHT side ready, left is behind");
      }
      var techKey = techMap[slot] || null;
      /* Blank count mirrors what was actually done last time; with no history,
         fall back to the app's own initSets rule (L/R pair for unilateral). */
      var blanks;
      if (lu && lu.sets.length) {
        blanks = lu.sets.map(function (s, i) {
          var side = setSide(s);
          return "S" + (i + 1) + (side ? " " + side : "");
        });
      } else {
        blanks = (ctx.initSetsOf(id) || [{}]).map(function (s, i) {
          return "S" + (i + 1) + (s && s.side ? " " + s.side : "");
        });
      }
      rowsOut.push({
        n: n, id: id, name: ctx.nameOf(id),
        group: (ctx.groupOf(id) || {}).label || null,
        cls: ctx.classOf(id) || null,
        technique: techKey ? ctx.techLabelOf(techKey) : null,
        lastDate: lu ? lu.date : null,
        lastSets: lastSets,
        lastSetN: lu ? lu.sets.length : 0,   /* SETS, not lines -- see exLines */
        bands: (sameStack && bandIds.length) ? bandStackLabel(bandIds, ctx.bandOf) : null,
        res: sameStack ? sumRes(bandIds, ctx.bandOf) : null,
        gear: gearIds.length ? gearLabel(gearIds, ctx.gearOf) : null,
        /* THE RUNG FROM LAST SESSION, because this sheet is written BEFORE the
           session exists and that is the only rung it can honestly name. It is
           a reminder of how to set the bench, never a prescription -- the
           wording says LAST SESSION so nobody reads it as advice.

           A bench lift whose previous session recorded NO rung gets its own
           phrase rather than being silently absent from a list of what to set
           up: two rows, not one value holding two meanings. */
        benchRung: (function () {
          if (!gearIds.length || !ctx.gearOf) return null;
          if (!pressBenchOf(gearIds, ctx.gearOf)) return null;
          var lab = benchRungLabel(lu && lu.benchRung ? lu.benchRung[id] : null);
          return lab ? lab + " (LAST SESSION)" : "BENCH RUNG NOT RECORDED LAST TIME";
        })(),
        deloadWarn: !!(lu && lu.isDeload),
        unit: repUnit(id),
        flags: flags,
        blanks: blanks
      });
      perExOut.push({ bandIds: pullBands, gearIds: gearIds, dbLbs: pullDb });
    }
    slots.forEach(function (pair) { addExRow(pair[0], pair[1], exRows, perEx); });

    /* EXERCISES ADDED LAST TIME THIS DAY WAS TRAINED (Greg, 2026-11-26).
       The program's slots are what the sheet prescribes; an exercise he
       added through "+ ADD EXERCISE TO THIS SESSION" is not in any slot, so
       without this it vanished from the plan for the next time he trains
       that day.

       "Added" means: in the last same-session entry, NOT one of the slots
       printed above, and NOT a substitute standing in for one of them (the
       entry's `subs` maps a SCHEDULED id to the PERFORMED one -- the same
       absorption resolvePrescribedIds does in the app).

       Their rows go in their OWN section and their bands, gear and iron are
       deliberately NOT added to the PULL LIST: they are optional, and a pull
       list must say what the program needs. Each row still names its own
       bands, gear and set lines, so nothing needed to set one up is hidden. */
    var addedRows = [], addedPerEx = [];
    var lastSame = lastSameSessionEntry(ctx.log, prog.id, sKey, opts.date, ctx.deloadOf);
    if (lastSame) {
      var prescribed = {};
      slots.forEach(function (pair) {
        if (pair[1] != null) prescribed[String(pair[1])] = true;
      });
      Object.keys(lastSame.subs || {}).forEach(function (schedId) {
        if (prescribed[String(schedId)]) prescribed[String(lastSame.subs[schedId])] = true;
      });
      Object.keys(lastSame.exercises || {}).forEach(function (exId) {
        if (prescribed[exId]) return;
        if (!(lastSame.exercises[exId] || []).length) return;
        addExRow(null, Number(exId), addedRows, addedPerEx);
      });
    }

    var pullRows = [];
    /* One writer for both halves of the PULL LIST, so the program's rows and
       the ADDED rows cannot disagree about order or wording.
       BRAND A-Z, then HEAVIEST FIRST within a brand for bands, and brand then
       item name A-Z for gear (Greg, 2026-11-26) -- the order you walk the
       rack. Sorted here rather than inside pullList, which stays an
       order-free statement of the MAXIMUM rule. */
    function pushPull(pl, prefix) {
      sortPullBands(pl.bands, ctx.bandOf);
      sortPullGear(pl.gear, ctx.gearOf);
      if (pl.bands.length) {
        pullRows.push({ label: prefix + "BANDS", value: pl.bands.map(function (x) {
          return bandCatalogLabel(ctx.bandOf(x.id)) + (x.count > 1 ? " x" + x.count : "");
        }).join(" | ") });
      }
      if (pl.gear.length) {
        pullRows.push({ label: prefix + "GEAR", value: pl.gear.map(function (x) {
          var g = ctx.gearOf(x.id);
          return (g ? gearItemName(g) : x.id) + (x.count > 1 ? " x" + x.count : "");
        }).join(" | ") });
      }
      /* THE IRON TO SET OUT, heaviest first. Written as "2 x 40 lb" -- the
         SAME wording dumbbellSetPhrase uses on the history lines, so one
         phrase means one thing wherever it appears. */
      if (pl.dumbbells.length) {
        pullRows.push({ label: prefix + "DUMBBELLS", value: pl.dumbbells.map(function (x) {
          return x.count + " x " + x.lb + " lb";
        }).join(" | ") });
      }
    }
    pushPull(pullList(perEx), "");
    /* THE ADDED EXERCISES' KIT, in rows of its own and labelled as such, so
       the program's list stays exactly what the program needs while the
       optional lifts' bands, gear and weights are still on the page to
       collect (Greg, 2026-11-26: include the weights). Same MAXIMUM rule,
       taken over the added exercises only -- an item the program already
       needs is repeated here rather than subtracted, because "what does the
       optional part need" is the question this row answers. */
    if (addedPerEx.length) pushPull(pullList(addedPerEx), "ADDED EXERCISES - ");
    /* ONE KEY, ONE MEANING: the row above is weights to carry, this one is
       lifts whose weight is not known yet. Folding them together would make
       a reader parse which half of the value was which. */
    if (dbUnknown.length) {
      pullRows.push({ label: "DUMBBELLS - NOT YET LOGGED",
                      value: dbUnknown.join(" | ") + " - no previous weight to quote" });
    }

    var techCount = Object.keys(techMap).length;
    var meta = [
      { label: "DATE", value: opts.date },
      { label: "PROGRAM", value: "P" + prog.id + " " + prog.name },
      { label: "WEEK", value: String(week) },
      { label: "SESSION", value: sessionHeading(ctx.sessionLabelOf(prog, sKey), sKey) },
      { label: "WORKOUT", value: "#" + (opts.workoutNum == null ? "?" : opts.workoutNum) }
    ];
    if (opts.focusLabel) meta.push({ label: "FOCUS", value: opts.focusLabel });
    meta.push({ label: "TECHNIQUES", value: String(techCount) });
    if (opts.isDeload) {
      meta.push({ label: "DELOAD", value: "yes - all work at 50% intensity or less" });
    }

    /* Item q + Task 6: same caveats the exercise card shows, scanned over the
       same last-used entries this sheet already pulled bands/gear from. */
    var loadNotes = { heading: "LOAD METHOD NOTES", type: "notes",
      rows: loadCaveatNotes(rawEntries, ctx.gearOf) };

    /* WHAT YOU TOLD YOURSELF LAST TIME YOU DID THIS DAY. Session-level prose
       reached only the printed HISTORY report until 2026-10-13, and planning
       the next session is where it is most use -- "right shoulder tight on
       OHP" is worth reading before setting up, not after.

       SPLIT ON NEWLINES. Both renderers emit one row per line (markdown pushes
       each with a blank after, print wraps each in a <div class="ln">), so a
       multi-line note handed over as ONE row would render as one long line. */
    var lastNote = lastSessionNote(ctx.log, prog.id, sKey, opts.date, ctx.deloadOf);
    var noteSections = [];
    if (lastNote) {
      noteSections.push({
        heading: "LAST " + sessionHeading(ctx.sessionLabelOf(prog, sKey), sKey) +
                 " - " + lastNote.date + (lastNote.isDeload ? " (DELOAD)" : ""),
        type: "notes",
        rows: lastNote.note.split(/\r?\n/),
      });
    }

    return {
      kind: "setup",
      title: "WORKOUT SETUP SHEET",
      meta: meta,
      /* The note goes FIRST, ahead of the PULL LIST. The pull list is what
         you gather; the note is context for the whole session and is the
         thing to read before any of it. An empty noteSections contributes
         nothing -- silent when the last same-session entry had no note. */
      sections: noteSections.concat([
        { heading: "PULL LIST", type: "kv", rows: pullRows },
        { heading: "EXERCISES", type: "exercises", rows: exRows }
      ]).concat(addedRows.length ? [{
        heading: "ADDED LAST " + sessionHeading(ctx.sessionLabelOf(prog, sKey), sKey) +
                 " - " + lastSame.date + " (OPTIONAL, NOT IN THE PROGRAM)",
        type: "exercises", rows: addedRows
      }] : []).concat([
        loadNotes
      ]),
      generatedAt: new Date().toISOString()
    };
  }

  /* ---- history report --------------------------------------------------- */
  function entryTotals(entry, ctx) {
    var sets = 0, reps = 0, volume = 0, topLoad = 0;
    Object.keys(entry.exercises || {}).forEach(function (exId) {
      (entry.exercises[exId] || []).forEach(function (s) {
        sets++;
        reps += setReps(s);
        volume += setVolume(s, ctx.bandOf);
        var l = setTopLoad(s, ctx.bandOf);
        if (l > topLoad) topLoad = l;
      });
    });
    return { sets: sets, reps: reps, volume: volume, topLoad: topLoad };
  }
  function fmtNum(n) {
    return String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  /* A LOAD FIGURE, which can be ABSENT. fmtNum folds null to 0 -- correct for
     a count, wrong for a load: "0 lb" is a measurement, and a lift whose
     sessions carry no effective-load stamp has no measurement at all. The two
     must not look alike.

     Needed from 2026-10-01, when the progression rows moved onto the frozen
     stamp and firstTop / lastTop / allTimeBest became nullable. Before that
     they came from the vendor midpoint and were never null, so fmtNum was
     safe at those call sites and is not any more. */
  function fmtLb(v) {
    if (v == null || !isFinite(v)) return "—";
    return fmtNum(v);
  }
  function fmtDelta(p) {
    if (p == null || !isFinite(p)) return "-";
    return (p >= 0 ? "+" : "") + Math.round(p) + "%";
  }
  /* WHY a delta is absent, said where the delta would have been (N7,
     2026-11-10). deltaPct is null exactly when the window holds fewer than
     two priced sessions for the lift. STRENGTH fills that gap by carrying a
     start in from before the window and footnoting it; analyzeExercises
     REFUSES to, because its verdict quotes deltaPct inside a sentence that
     names the window. Both are right -- but only one tab said anything, so
     the same lift read +6% on one screen and a bare dash on the other.
     24 of 75 rows on Greg's 30-day window. The refusal stays; the silence
     goes.

     ONE function for every surface. `short` is the printed table's cell
     form -- the same count with fewer words -- so the page and the print can
     disagree about room, never about the reason. The count falls back to 0
     rather than NaN on a row with no nLoaded at all, for the same reason
     tulMeasuredPhrase guards its denominator: a hand-built row has not said
     how many sessions it priced. */
  function deltaAbsentPhrase(row, opts) {
    if (!row || row.deltaPct != null) return "";
    var n = finitePosNum(row.nLoaded) ? row.nLoaded : 0;
    if (opts && opts.short) return "- (" + n + " priced)";
    return n + " priced session" + (n === 1 ? "" : "s") + " in this window";
  }
  /* One text line per set: intensifier, RIR, reps (+partials), side, bands,
     the FOLD, summed resistance. Drop-set segments become their own indented
     lines so the printed log shows the same shape the on-screen card does.

     buildSetupDoc calls this too, since 2026-09-21. The setup sheet used to
     format its own summary from set ONE's bands, which was wrong whenever the
     sets differed, and carried no fold and no intensifier. There is one
     formatter now because there is one reader, minutes apart. */
  function setLines(s, i, exId, ctx) {
    var out = [], u = repUnit(exId);
    var tags = [];
    var kinds = intensAll(s).map(function (kind) {
      if (kind === "drop_set") return "DROP";
      return ctx.intensLabelOf ? ctx.intensLabelOf(kind) : kind;
    });
    if (kinds.length) tags.push(kinds.join(" + "));
    var pp = partnerPhrase(s, ctx.nameOf);
    if (pp) tags.push(pp);
    if (s.rir != null) tags.push("RIR" + s.rir);
    var side = setSide(s), p = partialsPhrase(s);
    var segs = setSegments(s);
    var isSeg = Array.isArray(s.segments) && s.segments.length > 0;
    /* The fold is WHOLE-SET, so a drop set carries it once on the head line
       and never on a phase. migrateFoldEncoding migrates a segmented set
       all-or-nothing, so a per-phase fold would imply a distinction the
       stored data cannot hold. */
    var fold = foldLabel(s);
    var head = "S" + (i + 1) + "  " + setReps(s) + u +
      (p ? " " + p : "") + (side ? " " + side : "") + (isSeg ? " total" : "");
    if (!isSeg) {
      var bl = bandStackLabel(setBands(s), ctx.bandOf);
      var rs = sumRes(setBands(s), ctx.bandOf);
      /* THE IRON COMES FIRST on a set that carries it, because it is the
         figure that is EXACT -- the band stack beside it is a model. On a
         band-only set the phrase is null and nothing is printed, so every
         line already in the file reads exactly as it did. */
      var dbp = dumbbellSetPhrase(s);
      if (dbp) head += "   " + dbp;
      if (bl) head += "   " + bl;
      if (fold) head += "   " + fold;
      if (rs) head += "   (" + rs + ")";
    } else if (fold) {
      head += "   " + fold;
    }
    if (tags.length) head += "   [" + tags.join(" ") + "]";
    out.push(head);
    if (isSeg) {
      segs.forEach(function (g, gi) {
        var gb = bandStackLabel(g.bands || [], ctx.bandOf);
        var gr = sumRes(g.bands || [], ctx.bandOf);
        /* A DUMBBELL DROP SET's phases differ by WEIGHT, so each phase
           prints its own -- two 40s then two 30s. Without this the drop
           reads as two identical phases. */
        var gdb = dumbbellSetPhrase(g);
        var gp = partialsPhrase(g);
        out.push("    phase " + (gi + 1) + ": " + (g.reps || 0) + u + (gp ? " " + gp : "") +
          (gdb ? "   " + gdb : "") +
          (gb ? "   " + gb : "") + (gr ? "   (" + gr + ")" : ""));
      });
    }
    return out;
  }
  /* Per-exercise progression across a set of entries. The analyzer's report
     reuses this verbatim so the printed table and ANALYZE always agree. */
  function rangeExTable(entries, ctx) {
    var per = {};
    sortedLog(entries).forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (exId) {
        var top = 0, best = 0;
        (e.exercises[exId] || []).forEach(function (s) {
          var l = setTopLoad(s, ctx.bandOf);
          if (l > top) top = l;
          var w = workingSetOf(s);
          if (w) { var r = setReps(w); if (r > best) best = r; }
        });
        if (!per[exId]) per[exId] = [];
        per[exId].push({ date: e.date, top: top, best: best });
      });
    });
    var rows = Object.keys(per).map(function (exId) {
      var arr = per[exId];
      var first = arr[0], last = arr[arr.length - 1];
      var delta = first.top ? ((last.top - first.top) / first.top) * 100 : null;
      var bestReps = arr.reduce(function (m, x) { return x.best > m ? x.best : m; }, 0);
      return [
        ctx.nameOf(exId) + " (#" + exId + ")",
        (ctx.groupOf(exId) || {}).label || "",
        String(arr.length),
        fmtNum(first.top),
        fmtNum(last.top),
        fmtDelta(delta),
        String(bestReps)
      ];
    }).sort(function (a, b) { return a[0].localeCompare(b[0]); });
    return {
      cols: ["EXERCISE", "GROUP", "N", "FIRST LOAD", "LAST LOAD", "DELTA", "BEST REPS"],
      rows: rows
    };
  }

  function buildHistoryDoc(ctx, opts) {
    var entries = sortedLog(opts.entries || []);
    var single = !!opts.single;
    var sections = [];

    if (!entries.length) {
      return {
        kind: "history",
        title: "WORKOUT HISTORY  " + (opts.fromDate || "start") + " to " + (opts.toDate || "today"),
        meta: [],
        sections: [{ heading: "RANGE SUMMARY", type: "notes",
          rows: ["No sessions logged in this range."] }],
        generatedAt: new Date().toISOString()
      };
    }

    var title = single
      ? "WORKOUT LOG  " + entries[0].date
      : "WORKOUT HISTORY  " + (opts.fromDate || entries[0].date) +
        " to " + (opts.toDate || entries[entries.length - 1].date);

    var meta = [];
    if (!single) {
      var gt = { sets: 0, reps: 0, volume: 0 };
      entries.forEach(function (e) {
        var t = entryTotals(e, ctx);
        gt.sets += t.sets; gt.reps += t.reps; gt.volume += t.volume;
      });
      meta = [
        { label: "SESSIONS", value: String(entries.length) },
        { label: "SETS", value: fmtNum(gt.sets) },
        { label: "REPS", value: fmtNum(gt.reps) },
        { label: "VOLUME", value: fmtNum(gt.volume) + " lb-reps" }
      ];
      sections.push({ heading: "RANGE SUMMARY", type: "kv", rows: [
        { label: "SPAN", value: entries[0].date + " to " + entries[entries.length - 1].date },
        { label: "SESSIONS", value: String(entries.length) },
        { label: "TOTAL SETS", value: fmtNum(gt.sets) },
        { label: "TOTAL REPS", value: fmtNum(gt.reps) },
        { label: "TOTAL VOLUME", value: fmtNum(gt.volume) + " lb-reps" }
      ] });
    }

    entries.forEach(function (e, ei) {
      var prog = ctx.progOf ? ctx.progOf(e.programId) : null;
      var dayName;
      try {
        dayName = new Date(e.date + "T12:00:00")
          .toLocaleDateString("en-US", { weekday: "long" });
      } catch (err) { dayName = ""; }
      var t = entryTotals(e, ctx);
      var head = [
        { label: "DATE", value: e.date + (dayName ? " (" + dayName + ")" : "") },
        { label: "PROGRAM", value: "P" + e.programId + (prog ? " " + prog.name : "") },
        { label: "WEEK", value: String(e.week) },
        { label: "SESSION", value: sessionHeading(
            ctx.sessionLabelOf ? ctx.sessionLabelOf(prog, e.session) : e.session,
            e.session) },
        { label: "WORKOUT", value: "#" + (e.workoutNum == null ? "?" : e.workoutNum) }
      ];
      if (ctx.deloadOf && ctx.deloadOf(e)) head.push({ label: "DELOAD", value: "yes" });
      if (e.completedAt) head.push({ label: "COMPLETED", value: e.completedAt });
      head.push({ label: "TOTALS", value: t.sets + " sets  " + fmtNum(t.reps) +
        " reps  " + fmtNum(t.volume) + " lb-reps  top " + fmtNum(t.topLoad) + " lb" });

      /* In a range report every session starts on a fresh page. */
      sections.push({
        heading: (single ? "SESSION  " : "") + e.date + "  " + e.session,
        type: "kv", rows: head,
        pageBreak: !single && ei > 0
      });

      var exRows = Object.keys(e.exercises || {}).map(function (exId) {
        var gids = (e.gear && e.gear[exId]) || [];
        var lines = [];
        (e.exercises[exId] || []).forEach(function (s, i) {
          lines = lines.concat(setLines(s, i, exId, ctx));
        });
        return {
          id: exId, name: ctx.nameOf(exId),
          group: (ctx.groupOf(exId) || {}).label || null,
          cls: ctx.classOf ? ctx.classOf(exId) : null,
          gear: gids.length ? gearLabel(gids, ctx.gearOf) : null,
          /* What the bench was ACTUALLY set to, straight off the entry. No
             "last session" hedge here -- this document reports a workout that
             happened. */
          benchRung: benchRungLabel((e.benchRung || {})[exId]),
          lines: lines
        };
      });
      sections.push({ heading: null, type: "logged", rows: exRows });

      if (e.notes) sections.push({ heading: "NOTES", type: "notes", rows: [e.notes] });
    });

    if (!single) {
      var tbl = rangeExTable(entries, ctx);
      sections.push({ heading: "PROGRESSION ACROSS RANGE", type: "table",
        cols: tbl.cols, rows: tbl.rows, pageBreak: true });
    }

    /* Item q + Task 6: same caveats the exercise card and the ANALYZE tab
       show, scanned over the entries this report already walked. A distinct
       heading from the per-session "NOTES" above (that one is the lifter's
       own note text for a session). */
    sections.push({ heading: "LOAD METHOD NOTES", type: "notes",
      rows: loadCaveatNotes(entries, ctx.gearOf) });

    return { kind: "history", title: title, meta: meta, sections: sections,
             generatedAt: new Date().toISOString() };
  }

  /* ---- analyzer: dates, windows, trends --------------------------------- */
  function dayMs() { return 86400000; }
  /* Noon UTC keeps arithmetic clear of DST and timezone edges: every ISO date
     maps to a fixed instant, so day differences are exact. */
  function toDate(iso) { return new Date(String(iso) + "T12:00:00Z"); }
  function isoOf(d) {
    var m = d.getUTCMonth() + 1, day = d.getUTCDate();
    return d.getUTCFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }
  /* The current date in the RUNNING MACHINE'S timezone. isoOf() reads UTC
     fields, which is right for the noon-anchored arithmetic above but wrong for
     "what day is it now": at UTC-10 it returns tomorrow for ten hours a day, so
     every NEGLECTED (10d) and DORMANT (21d) threshold fires a day early and a
     session logged this afternoon reports daysSince = 1. */
  function localISO(d) {
    var t = d || new Date();
    var m = t.getMonth() + 1, day = t.getDate();
    return t.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }
  function daysBetween(aISO, bISO) {
    return Math.round((toDate(bISO).getTime() - toDate(aISO).getTime()) / dayMs());
  }
  function shiftISO(iso, days) {
    return isoOf(new Date(toDate(iso).getTime() + days * dayMs()));
  }
  var WINDOW_LABELS = { "7":"7 DAYS", "30":"30 DAYS", "90":"90 DAYS",
                        "365":"1 YEAR", all:"ALL TIME", block:"CURRENT BLOCK",
                        last:"SINCE LAST" };
  /* The window carries its own entries plus the immediately preceding period of
     equal length for comparison. "all" and "block" have no comparison period. */
  function resolveWindow(ctx, opts) {
    var asOf = (opts && opts.asOf) || localISO();
    var key = String((opts && opts.window) || "30");
    var all = sortedLog(ctx.log);
    var from, to = asOf, spanDays, entries, prevEntries = null;
    if (key === "all") {
      from = all.length ? all[0].date : asOf;
      entries = all.slice();
      spanDays = all.length ? daysBetween(from, to) + 1 : 0;
    } else if (key === "block") {
      var blocks = detectBlocks(all);
      var b = blocks.length ? blocks[blocks.length - 1] : null;
      from = b ? b.from : asOf;
      entries = b ? b.entries.slice() : [];
      spanDays = b ? daysBetween(b.from, b.to) + 1 : 0;
    } else if (key === "last") {
      /* The most recent LOGGED date, not today. `to` moves back with it so a
         window opened after a week off does not claim a span it has no
         sessions in. There is no comparison period: the thing SINCE LAST is
         compared against is each exercise's own previous occurrence, which is
         per-exercise and therefore exerciseProgressionRows' carryIn, not a
         second set of entries.

         This branch sits BEFORE the numeric fallback deliberately --
         parseInt("last") is NaN, so without it "last" degraded silently into
         a 30-day window. */
      from = all.length ? all[all.length - 1].date : asOf;
      to = from;
      entries = all.filter(function (e) { return e.date === from; });
      spanDays = all.length ? 1 : 0;
    } else {
      var n = parseInt(key, 10);
      if (isNaN(n) || n <= 0) n = 30;
      spanDays = n;
      from = shiftISO(asOf, -(n - 1));
      var prevFrom = shiftISO(from, -n);
      entries = all.filter(function (e) { return e.date >= from && e.date <= to; });
      prevEntries = all.filter(function (e) { return e.date >= prevFrom && e.date < from; });
    }
    return { key: key, label: WINDOW_LABELS[key] || (key + " DAYS"),
             from: from, to: to, asOf: asOf, spanDays: spanDays,
             entries: entries, prevEntries: prevEntries };
  }
  /* ---- A BOUNDED WINDOW THAT COVERS THE WHOLE LOG (2026-11-10) ----------
     1 YEAR and ALL TIME were the same window. Measured on
     `rbts_backup_2026-11-10T19-06-32.json`, a log spanning 161 days:
     identical sessions (95), exercises (102), recommendations (109) and row
     order. Worse than merely redundant -- 1 YEAR's `prevEntries` comes back
     EMPTY, because the period before it holds nothing, so the VS PREVIOUS
     card is present on 90 DAYS and silently absent on 1 YEAR. Two adjacent
     buttons, one of which removes a widget and changes nothing else.

     The same rule the STRENGTH group filter already follows: it offers only
     the groups actually present in the window, because A BUTTON THAT CANNOT
     CHANGE THE ANSWER IS NOT A CONTROL.

     TRUE only for a BOUNDED numeric window. "all", "block" and "last" are
     not periods of N days and have their own meanings -- answering true for
     them would invite a caller to hide ALL TIME itself.

     AN EMPTY LOG IS NOT COVERED. With no entries every window holds nothing,
     and hiding buttons on a fresh install would leave a new user staring at
     one control for a reason that has nothing to do with them. Both tabs
     already show a "no workouts logged yet" panel in that state. */
  function windowCoversLog(ctx, key, opts) {
    var n = parseInt(String(key), 10);
    if (isNaN(n) || n <= 0 || String(n) !== String(key)) return false;
    var all = sortedLog((ctx && ctx.log) || []);
    if (!all.length) return false;
    var asOf = (opts && opts.asOf) || localISO();
    /* The SAME arithmetic resolveWindow uses for this key, so the test and
       the window it describes can never disagree about where `from` lands. */
    var from = shiftISO(asOf, -(n - 1));
    return String(all[0].date) >= String(from);
  }

  /* Least-squares slope over session index, expressed as percent of the first
     value per session. Under 3 points there is no trend worth claiming. */
  function slopePct(series) {
    var n = (series || []).length;
    if (n < 3) return null;
    var sx = 0, sy = 0, sxx = 0, sxy = 0, i;
    for (i = 0; i < n; i++) { sx += i; sy += series[i]; sxx += i * i; sxy += i * series[i]; }
    var denom = n * sxx - sx * sx;
    if (denom === 0) return null;
    var slope = (n * sxy - sx * sy) / denom;
    var first = series[0];
    if (!first) return null;
    return (slope / first) * 100;
  }
  function classifyTrend(sp) {
    if (sp == null) return "INSUFFICIENT";
    if (sp > CONST.TREND_BAND) return "GROWING";
    if (sp < -CONST.TREND_BAND) return "DECLINING";
    return "FLAT";
  }

  /* ---- analyzer: exercise level ----------------------------------------- */
  /* Priority-ordered, first match wins. READY outranks STALLED: if the lift has
     earned a load increase, that is the action, not a stall remedy. */
  /* THE DISCLOSURE, in one place because two surfaces say it: this verdict and
     the ORM_DECLINING flag. Silent at zero, so a lift whose priced history is
     continuous reads exactly as it did before -- the clause has to be
     informative when it appears, which means absent when there is nothing to
     disclose. */
  /* BOTH FIGURES, BOTH LABELLED, because they are two different measurements
     and they can disagree in SIGN.

     `trend` is decided by slopePct -- a least-squares slope over the priced
     tops, expressed as a percentage of the first value, per session.
     `deltaPct` is simply last minus first over first. On Greg's real log
     #129 Standing Bicep Curl runs 31, 90, 56, 62, 56, 56, 30, 31, 31, 38,
     51, 48: the trend line falls 6.1% a session while the last session still
     beats the first by 56%. The verdict quoted deltaPct beside the word
     "falling" and read, verbatim, "Top load is falling (+56% across 12
     priced sessions)" -- both halves true, the sentence nonsense.

     Naming each figure for what it is costs eight words and makes the
     sentence unfalsifiable by its own data. The shape does NOT change when
     the two agree: a sentence whose structure depends on whether two numbers
     happen to share a sign is one nobody can learn to read. */
  function trendFigures(row) {
    return "trend " + fmtDelta(row.slopePct) + " a session; latest is " +
      fmtDelta(row.deltaPct) + " on the first";
  }

  function gapClause(skipped) {
    if (!(skipped > 0)) return "";
    return ", skipping " + skipped + " unpriced session" +
      (skipped === 1 ? "" : "s") + " in between";
  }

  /* ---- WHERE THE STALL EVIDENCE CAME FROM (added 2026-11-10) -------------
     STALLED is the one verdict decided on sessions the window may not
     contain. isStalled reads the whole log, correctly -- but the sentence
     named no dates, so a CURRENT BLOCK of one session could report six
     stalled lifts and read as though all the evidence were inside it.

     TWO SEPARATE DISCLOSURES, and the second is conditional:

       the DATES are always named. A judgment is being quoted; the reader is
       entitled to know which sessions it is about, whether or not any of
       them fall outside.

       the OUTSIDE COUNT is named only when it is non-zero, which is the same
       rule gapClause and mixedBasisClause follow: a disclosure must be
       informative when it appears, so "0 of them before this window" would
       be noise on every fully-contained span and would train the reader to
       skip the clause on the spans where it matters.

     SILENT ON A MISSING SPAN rather than inventing one. A row whose
     stallSpan is null reads exactly as it did before this change -- a
     hand-built row, or a caller that does not carry the field, must not be
     made to print a sentence about sessions it never identified. */
  function stallSpanClause(span) {
    if (!span || !span.from || !span.to) return "";
    var s = " (" + span.from + " to " + span.to;
    if (span.beforeWindow > 0) {
      s += ", " + span.beforeWindow + " of them before this window";
    }
    return s + ")";
  }
  /* The two AB disclosures, each silent when it has nothing to say
     (Option AB, SPEC_rom_tempo_progression.md, 2026-11-10). Both ride the
     STALLED verdict ONLY: the credit and the skip are facts about REPS,
     which is STALLED's own subject -- the reps-only rule that keeps the
     load-basis clause OFF STALLED is the same rule that lets these ON. */
  function romTempoStallClause(span) {
    if (!span || !(span.sseCredited > 0)) return "";
    return " The comparison credited " + span.sseCredited +
      " intensified set" + (span.sseCredited === 1 ? "" : "s") +
      " at straight-set-equivalent reps (face reps x the technique's " +
      "multiplier), so a harder rep style is not what is being read as " +
      "no improvement.";
  }
  function mSetStallClause(span) {
    if (!span || !(span.mSetSkipped > 0)) return "";
    return " " + span.mSetSkipped + " M-Set set" +
      (span.mSetSkipped === 1 ? " in these sessions was" : "s in these sessions were") +
      " not judged: their rep figures count partial returns, which no rep " +
      "bar can read.";
  }

  /* ---- the BASIS of a load comparison (added 2026-10-07) ------------------
     A load trend is only a strength claim if every reading in it was measured
     the same way. `provenance` says which path produced the stamp -- MEASURED
     (a force-scale reading), MODELED (geometry resolved), RATED (the DEGRADED
     FALLBACK, written when the gear or the geometry could not be resolved) --
     and `era` says which version of the model wrote it. A span that changes
     either is partly reporting a change of instrument.

     THIS WAS COMPUTED AND THROWN AWAY. exerciseMaxSummary has returned
     mixedProvenance since the one-rep-max work, and oneRmFlags appends a
     sentence about it to ORM_DECLINING -- but that is the 1RM series, and
     NOTHING tested the LOAD series the DECLINING verdict is actually decided
     on. The two are different series and give different counts: on Greg's log
     at 2026-10-07 the 1RM series flags 23 of 53 rows on the 30-day window
     (it is ALL-TIME and reaches back past the window), while THIS test flags
     15 of 53 -- the window's own span -- rising to 28 of 80 on ALL TIME. Five
     of the six DECLINING recommendations on the 90-day window sit on spans
     that change basis mid-series. #43 Standing Band Overhead Press runs 94
     MODELED, 55 RATED, 37 MODELED, 31 MODELED, 30 RATED, 13 RATED, 56 RATED,
     13 MODELED, 13 RATED, 73 MODELED, 54 MODELED, and was told "latest is
     -42% on the first ... check recovery".

     MIXED means the span DISAGREES WITH ITSELF, not merely that it is old: a
     series that is RATED throughout, or pre-fold throughout, is one basis and
     is not flagged. `eras` is reported separately from `mixed` so an all-one-era
     span can still be described by a caller that wants to. */
  function provenanceMix(points) {
    var provs = {}, eras = {}, n = 0;
    (points || []).forEach(function (p) {
      if (!p || p.top == null) return;
      n++;
      provs[p.provenance || "RATED"] = 1;
      eras[p.era || ""] = 1;          // "" IS a value: "this one carries no era"
    });
    var pl = Object.keys(provs).sort();
    var ek = Object.keys(eras);
    return {
      n: n,
      provenances: pl,
      eras: ek.filter(function (k) { return k !== ""; }).sort(),
      /* TWO POINTS MINIMUM. One reading cannot disagree with itself, and a
         single-session row has no comparison to caveat. */
      mixed: n >= 2 && (pl.length > 1 || ek.length > 1),
      degraded: provs.RATED ? true : false
    };
  }

  /* ONE COPY OF THE CLAIM, shared with oneRmFlags' provNote below. The two
     sentences name different series -- that one the estimated-max series, this
     one the top-load series -- but they assert the same thing about both, and
     two wordings of one claim is how two surfaces come to say different things
     about the same session. */
  var MIXED_BASIS_WHY =
    "part of the change may be a different kind of load figure rather than a " +
    "change in strength";

  function mixedBasisClause(mix) {
    if (!mix || !mix.mixed) return "";
    var what = [];
    if (mix.provenances.length > 1) what.push(mix.provenances.join(" + "));
    if (mix.eras.length) what.push("era " + mix.eras.join(" + "));
    var out = " Note: this comparison MIXES LOAD BASES (" + what.join("; ") +
      "), so " + MIXED_BASIS_WHY + ".";
    /* The RATED sentence only where RATED is actually one of the bases being
       mixed. A MODELED + MEASURED span is two good figures disagreeing about
       method; a span with RATED in it contains a reading that is a fallback,
       and that is a different and more actionable fact. */
    if (mix.provenances.length > 1 && mix.provenances.indexOf("RATED") >= 0) {
      out += " RATED is the degraded fallback -- it is written when the gear " +
        "or the geometry could not be resolved -- so a RATED reading sitting " +
        "between computed ones is a measurement artifact rather than a change " +
        "in the lift.";
    }
    return out;
  }

  /* ---- THE FOLD across a trend span (added 2026-10-07) ------------------
     `doubled` is a PER-SET flag meaning the whole stack was folded over on
     itself, and it MULTIPLIES the load by 2 by construction. So a span whose
     fold changes is partly reporting a change in HOW THE BAND WAS USED, not in
     how strong the lifter is -- the same kind of statement provenanceMix makes
     about the measurement basis, on a different axis.

     THREE STATES, not two. The flag is per set, so a session could in principle
     fold one set and not the next, and `some(s => s.doubled)` would call that
     "folded" and be wrong half the time. Greg's real log has ZERO mixed-fold
     exercise-uses in 578 (171 all-folded, 407 none, and 54 of those uses carry
     more than one set, so the uniformity is real rather than an artifact of
     one-set HIT) -- but "no real data exercises it" is how a silent wrong
     answer ships, so `"mixed"` is a value here and the clause names it.

     WHY THE FOLD AND NOT THE BAND STACK. Measured over Greg's 258 consecutive
     priced session pairs: the STACK changed in 205 of them and the rig in 140 --
     that is progressive overload, the ordinary case, and flagging it would fire
     on four fifths of everything. THE FOLD CHANGED IN 14. Six of the seven
     largest load steps in the whole log are fold changes, which is what a 2x
     multiplier does. A ratio threshold was considered and rejected for the same
     reason: at 2x it fires on 41 pairs, nearly all of them explained by an
     ordinary band change, and it would need a cutoff with no principled basis.

     ENDPOINTS ONLY, Greg's call 2026-10-07. A DECLINING verdict compares the
     FIRST and LAST priced session of the span, so those two are the readings
     the sentence is about. Testing "anywhere inside the span" also fires on
     #1 Standing Band Chest Press at 30 days, which mixedBasisClause already
     flags -- two clauses on one verdict, saying the same thing twice. */
  function foldStateOf(sets) {
    if (!sets || !sets.length) return null;
    var d = 0, i;
    for (i = 0; i < sets.length; i++) { if (sets[i] && sets[i].doubled) d++; }
    if (d === 0) return false;
    if (d === sets.length) return true;
    return "mixed";
  }
  function foldWord(state) {
    return state === true ? "FOLDED" : state === "mixed" ? "part folded" : "singled";
  }
  /* `span` is { first, last, changed } over the PRICED endpoints. Silent unless
     the two differ, on the same rule gapClause and mixedBasisClause follow: a
     clause has to be informative when it appears, which means absent when
     there is nothing to disclose. */
  /* DELIBERATELY NOT built on MIXED_BASIS_WHY. That sentence says the figures
     may be "a different kind of load figure" -- which is the right claim about
     a provenance change and the WRONG one here. A fold change produces a real
     load change, correctly computed, on the same basis throughout: the lifter
     chose to use the band differently. Saying it was a different kind of
     figure would be a false statement about a figure that is exactly right. */
  function foldChangeClause(span) {
    if (!span || !span.changed) return "";
    return " Note: the band was " + foldWord(span.first) + " on the first of " +
      "these sessions and " + foldWord(span.last) + " on the last. A fold " +
      "DOUBLES the load by construction, so part of this change is a change in " +
      "how the band was used rather than in how much you can move.";
  }
  /* THE SAME SHAPE OF FACT AS THE FOLD, through the bench instead of the band.
     A taped band run is a straight line the lifter measured once per bench
     setting, so moving the backrest moves the load with the gear, the band,
     the band path and the press setup all identical. Measured 2026-10-30:
     Greg's setting 1 (49.5in) against setting 8 (57.75in) on one band is
     19.9 lb against 27.9 lb -- a 29% drop going the other way, which a
     DECLINING verdict would otherwise report as lost strength and tell him to
     check his recovery. That is exactly what happened to #39 Band Reverse Fly
     on 2026-10-07 before foldChangeClause existed.

     DELIBERATELY NOT built on MIXED_BASIS_WHY, for foldChangeClause's reason:
     that sentence says the figures may be "a different kind of load figure",
     which is the right claim about a provenance change and a false one here.
     A band-run change produces a real load change, correctly computed, on one
     basis throughout.

     The inches are PRINTED. Unlike a fold, which has three named states, a
     band run is a number the lifter can match against the notch on his own
     bench -- naming it is what turns the caveat into something he can act
     on.

     TWO decimals, trailing zeros trimmed, because the bench settings are
     taped to the QUARTER INCH. One decimal turns Greg's 57.75 into 57.8,
     which matches no notch he can find and quietly contradicts the figure in
     his own profile -- the first draft of this clause did exactly that. */
  function travelInches(v) {
    return String(Math.round(v * 100) / 100);
  }
  function travelChangeClause(span) {
    if (!span || !span.changed) return "";
    var f = travelInches(span.first), l = travelInches(span.last);
    return " Note: the taped band run was " + f + "in on the first of these " +
      "sessions and " + l + "in on the last, so the bench was at a different " +
      "setting. The hands travel a different distance, which moves the load " +
      "on its own -- part of this change is where the bench was set rather " +
      "than how much you can move.";
  }

  /* The heaviest FROZEN STAMP anywhere in a set of entries, with what and when.
     Added 2026-10-07 for the STRENGTH tab's BEST SET LOAD card, which read
     entryStats().topLoad -- the VENDOR RATED MIDPOINT -- while the EXERCISE
     PROGRESSION table two widgets below it reported the stamp. Both printed lb,
     side by side, 450 against 627 on Greg's 30-day window. The card is a
     one-line summary of the table's BEST column and must be on the table's
     basis.
     Deloads are NOT excluded: a reduced load can never be the maximum, so
     filtering them is a no-op that would only invite this and the table to
     disagree -- the same reasoning the allBest passes already use. */
  function windowTopLoad(entries) {
    var best = { lb: null, exId: null, date: null };
    (entries || []).forEach(function (e) {
      Object.keys((e || {}).exercises || {}).forEach(function (exId) {
        var eff = entryLoadOf(e, exId);
        if (!eff) return;
        if (best.lb == null || eff.lb > best.lb) {
          best = { lb: eff.lb, exId: exId, date: e.date };
        }
      });
    });
    return best;
  }

  function exerciseVerdict(ctx, row) {
    var phrase = barPhrase(row.barApplied, row.thresh, row.rirAdd, row.unit);
    /* Staleness first. progressionState judges the most recent session however
       old it is, so a lift abandoned weeks ago would otherwise be told to "add a
       band". Past the dormant threshold the only useful advice is to resume it.
       (progressionState is unchanged - the in-workout badge should still read
       READY when you open an old exercise, because you are about to train it.) */
    if (row.daysSince != null && row.daysSince >= CONST.DORMANT_DAYS) {
      return { code: "EX_DORMANT", text: "Not trained in " + row.daysSince +
        " days. Resume it before judging progression - the last session reached " +
        row.bestReps + row.unit + " against a " + phrase + "." };
    }
    if (row.ready) {
      /* PANEL FINDING 5. A lift on NO_LOAD_SUGGEST earns the same READY
         verdict and the same severity -- it has genuinely outgrown its
         range -- but the ADVICE is reps or time, never a heavier band.
         Gated here rather than in buildRecommendations because the READY
         recommendation reuses this very text. */
      if (noLoadSuggest(row.id)) {
        return { code: "READY", text: "Hit the " + phrase + " - " +
          NO_LOAD_ADVICE + "." };
      }
      /* IRON FIRST, WHEN THERE IS IRON. A dumbbell lift's next step is a
         pair the lifter owns, and naming it is the whole point of keeping
         an inventory. THIS BRANCH SITS BELOW THE noLoadSuggest GATE ABOVE,
         so dynamic neck work can never reach it -- that gate is the EIGHTH
         site of the prohibition, and the ORDER here is what makes it hold.
         A gate placed inside one branch does not protect a branch added
         beside it; that defect shipped once in this project already. */
      var ironStep = (row.lastDumbbell && isDumbbellLift(row.id))
        ? dumbbellNextStep(ctx.dumbbellsOwned, row.lastDumbbell.each,
                           row.lastDumbbell.count)
        : null;
      if (ironStep && ironStep.kind !== "none") {
        return { code: "READY", text: "Hit the " + phrase + " - " +
          ironStep.text + "." };
      }
      var sug = ctx.suggestOf ? ctx.suggestOf(row.lastBands || []) : null;
      var how = sug ? (sug.add || sug.swap) : null;
      return { code: "READY", text: "Hit the " + phrase +
        " - progress the load: " + (how || "add the lightest band you own") + "." };
    }
    /* ENOUGH REPS, NOT ENOUGH TIME (2026-11-07, re-worded 2026-11-08). The
       rep bar cleared and the time bar did not. On a MEASURED or MIXED set
       that is real evidence the reps moved faster than the cadence the
       lifter set for themselves: telling them to add load would reward the
       shortcut, and telling them they STALLED would be false, because the
       reps really did improve.

       THE COMMENT THIS REPLACED CLAIMED THIS BRANCH COULD ONLY BE REACHED
       BY A MEASURED OR MIXED SET -- FALSE. That held only for a ceiling
       sitting below (progressReps + 1) x secPerRep. Past that point the
       rep bar clears while the DERIVED time (reps x the standard, never
       measured) still falls short of tulTargetSec.hi -- exactly the state
       tulBarReachable (Task 8) exists to warn a profile into. On a derived
       set nothing was timed, so the wording must say that plainly rather
       than report a duration that never happened, and it must not tell the
       lifter to "hold" a cadence they were already holding -- the standard
       IS the seconds-per-rep figure here, not a deviation from it. */
    if (row.repsReady && row.tulBar && row.tulBar.applies && !row.tulBar.ready) {
      /* NO SENTENCE HERE MAY ATTRIBUTE A FIGURE TO SOMETHING THAT DID NOT
         PRODUCE IT. Greg's ruling, 2026-11-08, after a review found three
         separate breaches of it in these few lines:

           1. the MEASURED wording ("the set ran Xs ... Hold the cadence")
              was reached whenever the basis was not exactly "derived", so a
              "mixed" span -- whose `sec` is the MINIMUM across the judged
              sets and is routinely the UNTIMED one -- claimed a tempo
              nobody observed and told the lifter to hold it;
           2. the per-repetition figure was row.tulBar.sec / row.bestReps,
              dividing the WORST set of the LATEST session by the MAXIMUM
              reps over the WHOLE window -- routinely two different sets in
              two different sessions;
           3. "your Xs standard" was that same quotient rather than the
              standard the lifter actually set, so it printed a number they
              never chose.

         ALL THREE FIGURES NOW COME OFF row.tulBar.worst, which describes the
         ONE set that produced `sec` and nothing else. A bar with no `worst`
         is one a caller hand-built; every clause that needs a field it does
         not carry is OMITTED rather than guessed at. */
      var tb = row.tulBar;
      var w = tb.worst || null;
      var wBasis = w ? w.basis : tb.basis;
      var secTxt = Math.round(tb.sec);
      var wReps = (w && finitePosNum(w.reps)) ? w.reps : null;
      /* THE MEASURED TEMPO OF THAT SET, from actualCadence, which answers
         null for anything not measured. Never a quotient of two sets. */
      var spr = (w && finitePosNum(w.secPerRep))
        ? (Math.round(w.secPerRep * 10) / 10) : null;
      /* THE STANDARD THE LIFTER SET, read off the cadence that set derived
         from -- its own override where it has one, the profile otherwise. */
      var std = (w && finitePosNum(w.stdSecPerRep))
        ? (Math.round(w.stdSecPerRep * 10) / 10) : null;
      var nJ = (w && finitePosNum(tb.nJudged)) ? tb.nJudged : 1;
      var ofP = (w && finitePosNum(w.ofPhases)) ? w.ofPhases : 1;
      /* THE FIGURE IS ONE PHASE'S WHENEVER THE SET HAD MORE THAN ONE, and
         the sentence must say so. workingSetOf hands the time bar each set's
         WORKING PHASE, which is correct and is the same set of sets the rep
         bar judged -- an intensifier set gates on its working phase and that
         invariant stays. Only the WORDING was wrong: a drop set measured at
         42s and 26s ran 68s, and the verdict said "the set ran 42s".
         "your slowest set" when several were judged, because `sec` is the
         minimum of them and "the set" does not say which. */
      /* "first phase", or "phase 4" when the first full rep came later. */
      var phTxt = (w && w.phaseNo > 1) ? "working phase (phase " + w.phaseNo + ")" : "first phase";
      var subjNoun = (nJ > 1 ? "your slowest set" : "the set") +
                     (ofP > 1 ? "'s " + phTxt : "");
      var repsPfx = (ofP > 1) ? "the " + phTxt + "'s " : "";
      var sprFrag = (spr != null) ? (" -- " + spr + "s per rep") : "";
      var holdTail = noLoadSuggest(row.id)
        ? "Hold the cadence -- " + NO_LOAD_TAIL + "."
        : "Hold the cadence before you add a band.";
      /* NOTHING IN THE SPAN WAS TIMED. Not merely "this set was not": the
         span basis is "derived" only when no judged set carried a
         measurement, so "Nothing was timed here" is true of the exercise.
         DELIBERATELY UNGATED -- it names no load change, so a gate would
         add a prohibition nobody needs and read as though the advice had
         been wrong. Asserted, so nobody adds one and calls it symmetry. */
      if (tb.basis === "derived") {
        return { code: "READY_BUT_FAST", text: "Hit the " + phrase +
          ", but " +
          ((wReps != null && std != null)
            ? (repsPfx + wReps + row.unit + " at your " + std +
               "s standard only comes to " + secTxt + "s")
            : ("the derived time only comes to " + secTxt + "s")) +
          " against your " + tb.hi + "s target. Nothing was " +
          "timed here. Add reps or slow the cadence to reach it." };
      }
      /* THE SPAN IS PART TIMED, so it may neither claim a measured tempo
         for the whole exercise nor say nothing was timed. It has a real
         measurement AND a real gap in it, and the sentence names which.
         Two forms, because the quoted set is either the timed one or the
         untimed one and those say different true things. */
      if (tb.basis === "mixed") {
        if (wBasis === "measured") {
          return { code: "READY_BUT_FAST", text: "Hit the " + phrase +
            ", but " + subjNoun + " ran " + secTxt + "s against a " +
            tb.hi + "s time-under-load target" + sprFrag +
            ". Not every set here was timed, so the rest are derived from " +
            "your standard rather than measured. " + holdTail };
        }
        return { code: "READY_BUT_FAST", text: "Hit the " + phrase +
          ", but " + subjNoun + " was not timed" +
          ((wReps != null && std != null)
            ? (" -- " + wReps + row.unit + " at your " + std +
               "s standard comes to " + secTxt + "s")
            : (" -- its derived time is " + secTxt + "s")) +
          " against your " + tb.hi + "s target. Other sets here were timed " +
          "and this one was not, so this figure is your standard and not a " +
          "measurement. Time every set before judging the cadence." };
      }
      /* THE TAIL IS GATED, AND THE GATE ABOVE DOES NOT COVER THIS PATH.
         noLoadSuggest is tested inside `if (row.ready)`, and this branch is
         reached only when row.ready is FALSE -- so that gate sits above a
         path it cannot see. Measured 2026-11-09: ids 177, 178 and 179 all
         reached here and were told "Hold the cadence before you add a band",
         which is load advice on dynamic neck work and is exactly what
         NO_LOAD_SUGGEST exists to prevent.

         A GATE PLACED INSIDE ONE BRANCH DOES NOT PROTECT A BRANCH ADDED
         LATER BESIDE IT. The gate above says in its own comment that it
         lives there because the READY recommendation reuses its text -- true
         when written, and then this verdict was added beside it reusing
         nothing. Four surfaces had been gated; this was the fifth.

         THE DERIVED BRANCH NEEDS NO GATE and deliberately has none: it ends
         "Add reps or slow the cadence to reach it", which names no load
         change. Asserted, so nobody adds a gate there and calls it symmetry. */
      /* ENTIRELY MEASURED -- the quoted figure and every other judged set.
         This is the only state in which a measured tempo may be asserted. */
      return { code: "READY_BUT_FAST", text: "Hit the " + phrase +
        ", but " + subjNoun + " ran " + secTxt + "s against a " +
        tb.hi + "s time-under-load target" + sprFrag + ". " + holdTail };
    }
    /* isStalled measures REPS only (the app's inherited rule for the in-workout
       badge). Under double progression, flat reps with RISING top load is load
       progression, not a stall - so do not prescribe a stall remedy for a lift
       that is climbing. progressionState is deliberately left alone; only this
       narrative verdict differs. */
    if (row.stalled && row.trend !== "GROWING") {
      /* The AB clauses come AFTER the advice, never instead of it --
         the house rule every disclosure follows. */
      return { code: "STALLED", text: "No improvement in " + CONST.STALL_N +
        " straight working sessions" + stallSpanClause(row.stallSpan) +
        ". Apply a high-intensity technique you have not used on it recently, or drop back 10% and rebuild." +
        romTempoStallClause(row.stallSpan) + mSetStallClause(row.stallSpan) };
    }
    /* NO PRICED SESSION AT ALL. Every branch below this point divides by or
       compares a figure this row does not have, and would report "only N
       sessions - too few to call a trend" using `n` -- which contradicts the
       SETS column beside it and blames the wrong shortage. The reps and sets
       ARE real and were counted, so say that rather than presenting the row
       as empty. Sits AFTER the dormancy/ready/stalled checks deliberately:
       `ready` and `stalled` are judged off setTopLoad (the band-rated figure),
       not off the effective-load stamp, so a lift with zero priced sessions
       can still be legitimately EX_DORMANT, READY or STALLED on its reps
       alone -- only the load-TREND branches below actually need a price. */
    if (!row.nLoaded) {
      return { code: "EX_UNPRICED", text: "Logged " + row.n + " session" +
        (row.n === 1 ? "" : "s") + " here, and the reps and sets all counted, " +
        "but it carries no effective-load figure -- so there is no load " +
        "trend to report and no progression to judge on load. Effective load " +
        "is frozen on a workout at save time; sessions logged before this app " +
        "computed one have none." };
    }
    /* Direction claims need enough sessions to mean anything. Below
       TREND_MIN_N the numbers are reported without asserting a direction -
       the load metric is quantized to the band catalog (consecutive catalog
       steps are +83%, +91%) against a TREND_BAND of +/-1%, so at n=2-3 "trend"
       answers only "did you use a different band in the last session than in
       the first?". */
    /* nLoaded, NOT n. A direction claim needs enough PRICED sessions: an
       unstamped session contributes no point to the slope, so counting it
       toward TREND_MIN_N would assert a direction off fewer points than the
       gate names. */
    if (row.nLoaded < CONST.TREND_MIN_N &&
        (row.trend === "DECLINING" || row.trend === "GROWING")) {
      return { code: "INSUFFICIENT_N", text: "Top load " +
        (row.trend === "GROWING" ? "is up " : "is down ") + fmtDelta(row.deltaPct) +
        " but only " + row.nLoaded + " of " + row.n + " session" +
        (row.n === 1 ? "" : "s") + " in this window carr" +
        (row.nLoaded === 1 ? "ies" : "y") + " a load figure - too few to call a " +
        "trend (needs " + CONST.TREND_MIN_N + "). Keep logging." };
    }
    if (row.trend === "DECLINING") {
      /* THE BASIS DISCLOSURE goes exactly where gapClause goes, and for the
         same reason Greg gave on 2026-10-01: DECLINING drives an action --
         hold the load, rebuild reps, check recovery -- so what the comparison
         could not see bears on a decision. GROWING says hold course and gets
         neither clause.
         NOT on STALLED, deliberately: isStalled measures REPS only (the app's
         inherited rule for the in-workout badge), so a load-basis change does
         not bear on it, and caveating a reps judgment with a load caveat would
         be a false statement about which figure was in doubt. */
      /* THE TWO DISCLOSURES, basis then fold, both after the advice and never
         instead of it. They are independent and can both fire: one says the
         readings were taken differently, the other that the band was used
         differently. On Greg's log they are near-disjoint by design --
         mixedBasisClause catches five of his six DECLINING lifts and the fold
         clause catches the sixth, #39 Band Reverse Fly, whose whole 123 -> 28
         lb "decline" is one band unfolded. */
      return { code: "DECLINING", text: "Top load is falling across " + row.nLoaded +
        " priced sessions" + gapClause(row.skippedGaps) + " (" +
        trendFigures(row) + "). Hold the load and rebuild reps, and check recovery." +
        mixedBasisClause(row.provMix) + foldChangeClause(row.foldSpan) +
        travelChangeClause(row.travelSpan) };
    }
    if (row.trend === "FLAT" && row.bestReps < row.barApplied &&
        row.bestReps >= row.barApplied - CONST.NEAR_REPS) {
      return { code: "NEAR", text: (row.barApplied - row.bestReps) + row.unit +
        " short of the " + phrase + " and flat - push 1-2 more reps before adding load." };
    }
    if (row.trend === "GROWING") {
      /* NO gapClause here, deliberately, and Greg's call on 2026-10-01. The
         spec asked for the disclosure on the two DECLINING verdicts; I had
         added it to GROWING for symmetry and he removed it. The asymmetry
         holds up: DECLINING drives an action -- hold the load, rebuild reps,
         check recovery -- so what the comparison could not see bears on a
         decision. GROWING says hold course. The count is still on the row and
         the LOAD COVERAGE block above the table still reports the shortfall
         for the whole window, so nothing is hidden; it just stops being said
         twice in the one place it changes nothing. */
      return { code: "GROWING", text: "Progressing on top load across " + row.nLoaded +
        " priced sessions (" + trendFigures(row) + "). Hold course." };
    }
    return { code: "HOLDING", text: row.nLoaded < 3
      ? "Only " + row.nLoaded + " of " + row.n + " session(s) in this window " +
        "carry a load figure - insufficient data for a trend."
      : "Holding steady. Keep accumulating reps toward the " + phrase + "." };
  }

  /* A PR claim requires that we can SEE what was beaten. priorBest()
     returning 0 is ambiguous on its own: it is the honest answer for a lift
     with no earlier session at all, AND for a lift whose earlier sessions
     exist but are all unpriced -- entryLoadOf has nothing to compare against
     in either case, but only the first is a genuine "nothing to beat". The
     second has history we cannot see past, and a first-ever PRICED session
     beating an invisible history is not a PR -- it is a vendor-rated 105 lb
     era read as "beaten" by a 35 lb effective-load era, which is not a
     comparison at all.

     n === nLoaded disambiguates: every session in this row IS priced, so a 0
     prior really is an empty history rather than an unseen one.

     HOISTED to module scope 2026-10-01 so analyzeExercises and
     exerciseProgressionRows share ONE definition. They sit on the same basis
     and show PR badges on two surfaces; a second copy of this rule is how the
     ANALYZE report and the STRENGTH table come to disagree about whether the
     same session was a personal record. */
  /* ---- HOW EACH 1RM METHOD FITS THIS LIFTER'S OWN HISTORY (2026-11-10) ----
     The `!` marker means "beyond this method's validated rep range -- the
     estimate still prints, marked". Measured on
     `rbts_backup_2026-11-10T19-06-32.json` over all 102 ALL TIME rows:

       epley (his)   2-10 reps    53 marked,  1 row with a refusal
       brzycki       3-8  reps    69 marked, 21 rows with refusals
       lander        2-10 reps    51 marked, 21 rows with refusals
       LOMBARDI      10-20 reps    7 marked,  1 row with a refusal
       mayhew        3-10 reps    53 marked,  1
       oconner       2-10 reps    53 marked,  1
       wathen        2-10 reps    53 marked,  1

     His rep bars are 12 and 10. SIX of the seven methods are validated at or
     below 10 reps, so for the way he actually trains the marker is not an
     exception -- it is the normal state, on 53 of 102 rows. A marker that
     fires on the majority stops being read. Lombardi, validated at 10-20
     reps, marks SEVEN, and nothing in the picker said so: it offered seven
     prose descriptions and NOT ONE FIGURE FROM HIS OWN LOG, which is the
     single fact that would decide the choice.

     ALL-TIME, ALWAYS, and the panel must say so. The scope argument is the
     one the table's own footnote already makes about BEST / EST. MAX /
     BEST MAX: a statement about demonstrated capacity should not change
     because you changed the period you are looking at. A method choice is a
     property of how someone trains, not of a 30-day slice. It follows that
     this count does NOT equal the `!` count in the table on any window but
     ALL TIME -- 53 here against 39 marked on his 30 DAYS -- so the two
     scopes are named in both places rather than left to collide.

     ONE FULL PASS, THEN SEVEN CHEAP ONES. `exerciseMaxSummary` is the only
     method-dependent part of a row, so the row set is built once with the
     ctx as given and only the summary is recomputed per method. Measured at
     27ms for all seven on his 95-entry log. Taking the row set from
     exerciseProgressionRows rather than from a fresh scan of the log is
     deliberate: it is the TABLE's row set, so the figure describes the rows
     the reader is looking at and cannot drift from them.

     THE CTX IS COPIED, NEVER MUTATED. `oneRmMethod` is read live off
     TRAINING_STYLE in both apps, so writing the key onto the caller's ctx
     to score a method would leave the last one scored in place -- silently
     re-pricing EST. MAX for the rest of the render. */
  function oneRmMethodFit(ctx, opts) {
    var win = resolveWindow(ctx, { window: "all",
                                   asOf: (opts && opts.asOf) || null });
    var rows = exerciseProgressionRows(ctx, win, { carryIn: true });
    return ONE_RM_METHODS.map(function (m) {
      var c = assign(ctx, { oneRmMethod: m.k });
      var marked = 0, refused = 0, estimated = 0;
      rows.forEach(function (r) {
        var s = exerciseMaxSummary(c, r.id);
        if (s.estMax != null) estimated++;
        if (s.outOfRange) marked++;
        if (s.refusedN) refused++;
      });
      return { k: m.k, name: m.name, bestAt: m.bestAt,
               lifts: rows.length, estimated: estimated,
               marked: marked, refusedRows: refused,
               /* THE CURRENT one, so the panel can say "this is the one you
                  are on" without re-reading the profile and risking a
                  different answer from the one that produced these counts.

                  `.method.k`, NOT `.k`. resolveOneRmMethod returns
                  `{method, substituted, asked}`, so a bare `.k` is undefined
                  and the flag is silently FALSE on every row -- which is
                  exactly what it did on the first run here. Same trap
                  makeReportCtx warns about one layer up: ctx.oneRmMethod is
                  a KEY STRING and RBTS_REPORTS.oneRmMethod is the LOOKUP
                  FUNCTION.

                  RESOLVED, not raw: a stored key this build does not know
                  falls back to the default, and the default is what actually
                  priced these counts. Marking the unrecognised key would
                  point at a method no figure here came from. */
               current: resolveOneRmMethod(ctx && ctx.oneRmMethod).method.k === m.k };
    });
  }

  function isGenuinePR(lastTop, priorTop, n, nLoaded) {
    if (!(lastTop > 0)) return false;
    if (priorTop > 0) return lastTop > priorTop;
    return n === nLoaded;
  }

  /* ---- A PR ON A LIFT YOU STOPPED DOING (N9, 2026-11-10) ----------------
     `isGenuinePR` is right and does not move: it compares against sessions
     strictly EARLIER than the one being judged, and `n === nLoaded`
     disambiguates a 0 prior. No individual badge is wrong.

     WHAT IS WRONG IS HOW MANY THERE ARE AND WHERE THEY SIT. Measured on
     `rbts_backup_2026-11-10T19-06-32.json`:

       window      rows   PR badges   of those, on a DORMANT lift
       30 DAYS       75       25              13
       90 DAYS       96       35              23
       ALL TIME     102       34              22

     On ALL TIME a THIRD of the table wears a green PR and two thirds of
     those sit on lifts he stopped doing -- a record set in August, next to a
     dimmed LAST date, and an EX_DORMANT verdict on the other tab. The badge
     means "this lift's best priced session was its most recent one"; a
     reader takes it to mean "you just set a record". On a dormant lift those
     are very different statements.

     STALE, NOT WITHHELD. The record is real and deleting it would lose a
     true fact; what it must stop doing is reading as NEWS. Same treatment
     the LAST column already gets past this threshold, and the same threshold,
     so one lift cannot be dimmed in one column and bright in another.

     IN THE ENGINE RATHER THAN IN EACH APP because two copies of a rule is
     how two surfaces come to disagree -- the reason `isGenuinePR` was
     hoisted here in the first place. */
  function prIsStale(daysSince) {
    return finiteNonNegNum(daysSince) && daysSince >= CONST.DORMANT_DAYS;
  }

  function analyzeExercises(ctx, win) {
    /* Deloads are excluded from every judgment: reduced load is not a
       regression. They still count toward volume totals elsewhere. */
    var working = win.entries.filter(function (e) {
      return !(ctx.deloadOf && ctx.deloadOf(e));
    });
    var per = {};
    sortedLog(working).forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (exId) {
        var reps = 0, vol = 0, best = 0;
        (e.exercises[exId] || []).forEach(function (s) {
          reps += setReps(s);
          vol += setVolume(s, ctx.bandOf);
          var w = workingSetOf(s);
          if (w) { var r = setReps(w); if (r > best) best = r; }
        });
        /* `top` IS NULLABLE, and the session stays in the array either way.
           The load figure is the frozen effective-load stamp -- not
           setTopLoad, which is the vendor rated midpoint and carries no gear,
           no stretch and no fold. Reps and sets need no stamp, so dropping an
           unpriced session would have silently shrunk the rep history too.
           Every load consumer below filters on `top != null`. */
        var eff = entryLoadOf(e, exId);
        if (!per[exId]) per[exId] = [];
        /* `hasBand` is what skippedGapCount reads to tell an UNPRICED session
           from one with NOTHING TO PRICE. Set here rather than recomputed
           there, because the entry is in hand and the row is not. */
        per[exId].push({ date: e.date, top: eff ? eff.lb : null,
                         /* THE BASIS of this point, for provenanceMix. Taken
                            here because the stamp is in hand; recomputing it
                            in the row map would mean a second entryLoadOf
                            pass over the whole window. */
                         provenance: eff ? eff.provenance : null,
                         era: eff ? eff.era : null,
                         /* THE FOLD of this session, for foldChangeClause.
                            true / false / "mixed" -- see foldStateOf. */
                         fold: foldStateOf(e.exercises[exId] || []),
                         /* THE TAPED BAND RUN of this session, for
                            travelChangeClause. Read off the FROZEN STAMP, not
                            off e.pressTravel: the stamp records the figure
                            that actually priced the set, and stampLoad writes
                            it only when a supplied run was used. A run typed
                            on the entry but never consumed -- a flat bench,
                            say -- must not read as a change of equipment
                            position, because it moved no number. */
                         travel: (eff && finitePos(eff.pressTravelIn))
                                 ? eff.pressTravelIn : null,
                         hasBand: exUseHasBand(e, exId),
                         reps: reps, vol: vol, best: best,
                         bands: setBands((e.exercises[exId] || [])[0]),
                         /* THE WORKING IRON of this session's first set,
                            read through setDumbbell so a DROP set reports
                            its opening weight -- the same phase `bands`
                            above comes from. null when there is none. */
                         dumbbell: setDumbbell((e.exercises[exId] || [])[0]) });
      });
    });
    /* All-time bests come from the FULL log, not the window, so a PR badge means
       a genuine personal record rather than a local maximum.
       allBest is the true all-time top load INCLUDING the latest session - it is
       a display value. allTops keeps the per-date tops so the PR test can be
       made against sessions strictly BEFORE the one being judged: testing
       last.top >= max(..., last.top) is trivially true and made PR LIFTS list
       nearly every exercise in every window. */
    /* ALL-TIME means "all time that can be PRICED". An unstamped session
       contributes no figure, so it can neither set the best nor be compared
       against -- which is what keeps a June rated midpoint from being read as
       a personal record against an August effective load. */
    var allBest = {}, allTops = {};
    sortedLog(ctx.log).forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (exId) {
        var eff = entryLoadOf(e, exId);
        if (!eff) return;
        if (allBest[exId] == null || eff.lb > allBest[exId]) allBest[exId] = eff.lb;
        if (!allTops[exId]) allTops[exId] = [];
        allTops[exId].push({ date: e.date, top: eff.lb });
      });
    });
    /* Best top load on any date strictly earlier than beforeDate. */
    function priorBest(exId, beforeDate) {
      var best = 0;
      (allTops[exId] || []).forEach(function (x) {
        if (String(x.date) < String(beforeDate) && x.top > best) best = x.top;
      });
      return best;
    }
    return Object.keys(per).map(function (exId) {
      var arr = per[exId];
      var last = arr[arr.length - 1];
      /* The PRICED subset. Order is preserved from `arr`, which sortedLog
         already put oldest-first, so priced[0] and priced[last] are the first
         and last sessions in this window that carry a load figure. */
      var priced = arr.filter(function (x) { return x.top != null; });
      var pFirst = priced.length ? priced[0] : null;
      var pLast = priced.length ? priced[priced.length - 1] : null;
      /* The slope runs over PRICED tops only, so its three-point minimum
         counts priced sessions. A lift with eight logged and two priced
         sessions has no trend, and Task 4's verdict says WHICH shortage. */
      var sp = slopePct(priced.map(function (x) { return x.top; }));
      var ps = progressionState(ctx, exId, shiftISO(win.to, 1));
      var priorTop = pLast ? priorBest(exId, pLast.date) : 0;
      var row = {
        id: exId,
        name: ctx.nameOf(exId),
        group: (ctx.groupOf(exId) || {}).label || "OTHER",
        cls: ctx.classOf ? ctx.classOf(exId) : "iso",
        n: arr.length,
        nLoaded: priced.length,
        firstTop: pFirst ? pFirst.top : null,
        lastTop: pLast ? pLast.top : null,
        /* NO ZERO GUARD on pFirst.top, and that is deliberate rather than an
           oversight: `priced` is filtered on `top != null`, and a top comes
           only from entryLoadOf, which refuses any lb that is not finite and
           positive. A zero or negative stamp therefore cannot reach this
           array, so testing for it was dead weight reading as a live
           division-by-zero concern. The invariant is pinned in
           test_coverage_and_gaps.cjs against zero, negative, string and NaN
           stamps -- if it ever stops holding, those fail rather than this
           silently returning Infinity. */
        /* TWO PRICED SESSIONS, or no change at all. With one, pFirst IS
           pLast and this computed (top - top) / top = exactly 0, so a lift
           with ten logged sessions and one priced one printed "+0%" -- read as
           a plateau, when the truth is that there is nothing to compare.
           exerciseProgressionRows has required two since commit two; this did
           not, so the STRENGTH table showed an em dash for the same lift in
           the same window. SIXTEEN rows on Greg's real ALL TIME window.

           NO ZERO GUARD on pFirst.top, deliberately rather than by oversight:
           `priced` is filtered on `top != null` and a top comes only from
           entryLoadOf, which refuses any lb that is not finite and positive,
           so a zero top cannot reach this array to be divided by. The
           invariant is pinned in test_coverage_and_gaps.cjs against zero,
           negative, string and NaN stamps. */
        deltaPct: (priced.length >= 2)
          ? ((pLast.top - pFirst.top) / pFirst.top) * 100 : null,
        /* The unpriced sessions the slope stepped over. Reported so DECLINING
           can say it compared across a span it did not fully measure. */
        skippedGaps: skippedGapCount(arr),
        /* THE BASIS of the span this row's trend is computed over. Over the
           PRICED points only -- an unpriced session has no basis to disagree
           with. See provenanceMix. */
        provMix: provenanceMix(priced),
        /* THE FOLD at the two ENDS of that span, and nothing in between --
           Greg's call 2026-10-07. The DECLINING verdict compares pFirst to
           pLast, so those two are the readings the clause is about.
           NOT on exerciseProgressionRows' rows: he chose no per-row marker, and
           handing the dashboard a field nobody renders is how the two
           functions drift apart again -- the reason the two row builders are
           separate functions in the first place. */
        foldSpan: (priced.length >= 2)
          ? { first: pFirst.fold, last: pLast.fold,
              changed: pFirst.fold !== pLast.fold }
          : null,
        /* THE TAPED BAND RUN at the two ENDS of the span, same endpoints-only
           rule as foldSpan and for the same reason: the DECLINING verdict
           compares pFirst to pLast, so those two are the readings the clause
           is about, and testing "anywhere inside" duplicates clauses that
           already fire.

           NULL ON EITHER END MEANS NO CHANGE TO REPORT. A span that moves
           from an angled bench to a flat one changes the SETUP, which is a
           different fact with its own disclosure; comparing 55in against
           "nothing taped" would announce a band-run change where there is no
           band run to compare. Only two real figures that differ qualify.

           NOT on exerciseProgressionRows' rows, matching foldSpan: no per-row
           marker was asked for, and a field nobody renders is how the two row
           builders drift apart. */
        travelSpan: (priced.length >= 2 &&
                     pFirst.travel != null && pLast.travel != null)
          ? { first: pFirst.travel, last: pLast.travel,
              changed: pFirst.travel !== pLast.travel }
          : null,
        slopePct: sp,
        trend: classifyTrend(sp),
        bestReps: arr.reduce(function (m, x) { return x.best > m ? x.best : m; }, 0),
        thresh: ps.threshold,
        rirAdd: ps.rirAdd,
        barApplied: ps.barApplied,
        unit: repUnit(exId),
        volume: arr.reduce(function (a, x) { return a + x.vol; }, 0),
        allTimeBest: allBest[exId] == null ? null : allBest[exId],
        isPR: isGenuinePR(pLast ? pLast.top : 0, priorTop, arr.length, priced.length),
        /* THE BADGE IS STALE, NOT WITHHELD -- see prIsStale. Set on BOTH
           row builders because both surfaces draw a PR badge, which is
           the condition the "no field nobody renders" rule asks for. */
        prStale: prIsStale(daysBetween(last.date, win.asOf)),
        ready: ps.ready,
        /* NEEDED BY exerciseVerdict's READY_BUT_FAST BRANCH BELOW, which
           reads row.repsReady to tell "the reps cleared but the time did
           not" apart from "the reps themselves fell short". Not asked for
           by name in the brief's Step 6, but Step 7's example consumes it,
           and without it READY_BUT_FAST could never fire -- no test in
           this task would have caught that, since none exercises
           exerciseVerdict directly (2026-11-08). */
        repsReady: ps.repsReady,
        /* ON analyzeExercises' ROWS AND DELIBERATELY NOT ON
           exerciseProgressionRows'. Same rule foldSpan follows (2026-10-07):
           handing the dashboard a field nobody renders is how the two row
           builders come to drift, which is the reason they are separate
           functions at all. ANALYZE's verdict needs it; the STRENGTH
           progression table does not draw it. Asserted by absence. */
        tulBar: ps.tulBar,
        /* THE STALL CITATION, and the one figure that needs `win` to compute:
           how many of the judged sessions fall BEFORE this window opened.
           Built here rather than inside progressionState because that
           function has no window -- the in-workout badge calls it too, and a
           badge has no period to be outside of.

           ON analyzeExercises' ROWS AND DELIBERATELY NOT ON
           exerciseProgressionRows'. Same rule foldSpan, travelSpan and
           tulBar follow: the STRENGTH table draws no verdict, so handing it
           a field nobody renders is how the two row builders drift. Asserted
           by absence. */
        stallSpan: ps.stallSpan
          ? { from: ps.stallSpan.from, to: ps.stallSpan.to, n: ps.stallSpan.n,
              beforeWindow: ps.stallSpan.dates.filter(function (d) {
                return String(d) < String(win.from);
              }).length }
          : null,
        /* The window's own cadence and time figures. On analyzeExercises'
           rows only, like tulBar and foldSpan -- exerciseProgressionRows
           draws neither. */
        cadence: cadenceSummary(ctx, exId, win.from, win.to),
        stalled: ps.stalled,
        lastDate: last.date,
        daysSince: daysBetween(last.date, win.asOf),
        lastBands: last.bands || [],
        /* The iron the most recent session worked with, for the READY
           advice. null on a band-only lift, which makes the advice
           fall back to the band wording rather than invent a weight
           nobody logged. */
        lastDumbbell: last.dumbbell || null,
        verdict: null
      };
      row.verdict = exerciseVerdict(ctx, row);
      return row;
    }).sort(function (a, b) {
      /* `lastTop` is nullable now; `b.lastTop - a.lastTop` on a null yields
         NaN, and a NaN comparator return leaves order implementation-defined.
         An unpriced lift sorts after a priced one at equal session count. */
      return b.n - a.n ||
             (b.lastTop == null ? -1 : 0) - (a.lastTop == null ? -1 : 0) ||
             (b.lastTop || 0) - (a.lastTop || 0);
    });
  }

  /* The STRENGTH tab's EXERCISE PROGRESSION rows: the raw-numbers table,
     deliberately WITHOUT the interpretation layer analyzeExercises adds on
     top (verdict, readiness, trend classification). That split is why this is
     a second function rather than a flag on the first -- STRENGTH is the
     dashboard and ANALYZE is the judgment, and handing the dashboard a
     verdict field nobody renders is how the two drift apart again.

     IT EXISTS BECAUSE fitness_app.html BUILT THESE ROWS INLINE until
     2026-10-01, and therefore missed every correctness fix analyzeExercises
     received over 2026-07..09:

       - DELOADS WERE COUNTED. A deload sitting first in the window dragged
         START down to its reduced load and the row reported a climb that was
         really just the taper ending. The one-rep-max columns in the SAME row
         excluded deloads, so two cells of one row disagreed about which
         sessions existed.
       - THE PR TEST READ `lastTop >= allTimeBest` against an allTimeBest that
         INCLUDED the session being judged. Any lift whose stack never changed
         satisfied it by equality, so a flat lift wore a PR badge in every
         window. This is the same bug analyzeExercises records fixing with
         priorBest(); the tab never got it.
       - THE WINDOW SPANNED n+1 CALENDAR DAYS, because the tab cut at
         `today - n` and then compared `>=`. STRENGTH's 30 DAYS covered 31
         while ANALYZE's covered 30, so the two tabs disagreed by a day on
         every bounded window.

     All three are pinned in test_strength_rows.cjs, and each assertion there
     FAILS against the arithmetic this replaces.

     `opts.carryIn` seeds START from the most recent working session STRICTLY
     BEFORE the window when the window holds only one, which is what makes
     SINCE LAST a comparison rather than a row whose START and LATEST are the
     same reading. analyzeExercises deliberately does NOT do this: its
     deltaPct feeds a trend over the window's own span, and reaching outside
     that span would make the trend disagree with the period it names. */
  function exerciseProgressionRows(ctx, win, opts) {
    var o = opts || {};
    /* Deloads are excluded from every judgment here for the same reason
       analyzeExercises excludes them: a reduced load is not a regression. */
    var working = (win.entries || []).filter(function (e) {
      return !(ctx.deloadOf && ctx.deloadOf(e));
    });
    /* THE FROZEN STAMP, not setTopLoad. Until 2026-10-01 these four columns
       came from the vendor rated midpoint while EST. MAX / BEST MAX / % OF MAX
       in the SAME ROW came from the stamp -- two different physics in one row,
       which is the defect the whole design exists to close. The fold fix
       widened the numeric gap between the two halves and made it urgent.

       `top` IS NULLABLE and the session STAYS in the array either way: reps
       and set counts need no stamp, so dropping an unpriced session would
       shrink the session count too. Every load consumer below filters on
       `top != null`. Same contract as analyzeExercises. */
    var per = {};
    sortedLog(working).forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (exId) {
        var eff = entryLoadOf(e, exId);
        if (!per[exId]) per[exId] = [];
        /* `hasBand` -- see analyzeExercises' builder and skippedGapCount.
           `provenance` / `era` -- see provenanceMix. */
        per[exId].push({ date: e.date, top: eff ? eff.lb : null,
                         provenance: eff ? eff.provenance : null,
                         era: eff ? eff.era : null,
                         hasBand: exUseHasBand(e, exId) });
      });
    });

    /* All-time bests come from the FULL log, not the window, so a PR badge
       means a genuine personal record rather than a local maximum. Deloads
       are NOT filtered out of this pass, matching analyzeExercises: a deload
       carries a reduced load and so can never be the maximum, which makes
       filtering it a no-op that would only invite the two functions to
       disagree. `allTops` keeps the per-date tops so the PR test can run
       against sessions strictly EARLIER than the one being judged. */
    /* ALL-TIME means "all time that can be PRICED". An unstamped session
       contributes no figure, so it can neither set the best nor be compared
       against -- which is what stops a June rated midpoint being read as a
       record beaten by an August effective load. */
    var allBest = {}, allTops = {};
    sortedLog(ctx.log).forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (exId) {
        var eff = entryLoadOf(e, exId);
        if (!eff) return;
        if (allBest[exId] == null || eff.lb > allBest[exId]) allBest[exId] = eff.lb;
        if (!allTops[exId]) allTops[exId] = [];
        allTops[exId].push({ date: e.date, top: eff.lb });
      });
    });
    function priorBest(exId, beforeDate) {
      var best = 0;
      (allTops[exId] || []).forEach(function (x) {
        if (String(x.date) < String(beforeDate) && x.top > best) best = x.top;
      });
      return best;
    }
    /* The most recent PRICED working session strictly before the window
       opens. PRICED, not merely logged: carrying in an unpriced session would
       put a null in START and lose the comparison the carry-in exists to
       provide -- and carrying in a RATED midpoint would reintroduce the very
       basis mixing this change removes. */
    function carriedIn(exId) {
      var out = null;
      sortedLog(ctx.log).forEach(function (e) {
        if (ctx.deloadOf && ctx.deloadOf(e)) return;
        if (String(e.date) >= String(win.from)) return;
        if (!((e.exercises || {})[exId] || []).length) return;
        var eff = entryLoadOf(e, exId);
        if (!eff) return;
        out = { date: e.date, top: eff.lb };
      });
      return out;
    }

    return Object.keys(per).map(function (exId) {
      var arr = per[exId];
      var last = arr[arr.length - 1];
      /* The PRICED subset. `arr` is already oldest-first from sortedLog, so
         priced[0] and priced[last] are the first and last sessions in this
         window carrying a load figure. */
      var priced = arr.filter(function (x) { return x.top != null; });
      var pFirst = priced.length ? priced[0] : null;
      var pLast = priced.length ? priced[priced.length - 1] : null;
      var firstTop = pFirst ? pFirst.top : null, carriedFrom = null;
      /* carryIn triggers on fewer than two PRICED sessions, not fewer than
         two logged ones. A window holding four unpriced sessions and one
         priced one has exactly as little to compare as a window holding one. */
      if (o.carryIn && priced.length < 2) {
        var ci = carriedIn(exId);
        if (ci) { firstTop = ci.top; carriedFrom = ci.date; }
      }
      /* NULL rather than zero when there is nothing to compare against. One
         session whose START and LATEST are necessarily the same reading has
         an ABSENT change, not a 0% one, and printing +0% invites it to be
         read as a plateau. */
      var deltaPct = null;
      if (firstTop && pLast && (priced.length >= 2 || carriedFrom)) {
        deltaPct = ((pLast.top - firstTop) / firstTop) * 100;
      }
      var priorTop = pLast ? priorBest(exId, pLast.date) : 0;
      var skipped = skippedGapCount(arr);
      return {
        id: exId,
        name: ctx.nameOf ? ctx.nameOf(exId) : ("#" + exId),
        group: (ctx.groupOf ? (ctx.groupOf(exId) || {}).label : null) || "OTHER",
        n: arr.length,
        nLoaded: priced.length,
        firstTop: firstTop,
        lastTop: pLast ? pLast.top : null,
        carriedFrom: carriedFrom,
        deltaPct: deltaPct,
        allTimeBest: allBest[exId] == null ? null : allBest[exId],
        /* The SHARED rule, hoisted to module scope -- analyzeExercises calls
           the same function. Two copies is how the ANALYZE report and this
           table come to disagree about whether one session was a record. */
        isPR: isGenuinePR(pLast ? pLast.top : 0, priorTop, arr.length, priced.length),
        /* See prIsStale. Both row builders carry it because both
           surfaces draw a PR badge. */
        prStale: prIsStale(daysBetween(last.date, win.asOf)),
        skippedGaps: skipped,
        /* THE BASIS of the START -> LATEST span. Over the PRICED points, and
           over the WINDOW's points only -- a carried-in START is marked on the
           row separately and its basis belongs to a session outside the period
           named at the top of the tab. See provenanceMix. */
        provMix: provenanceMix(priced),
        lastDate: last.date,
        /* `daysSince`, added 2026-10-07 alongside the STRENGTH tab's LAST
           column. analyzeExercises has always carried it -- it is what
           EX_DORMANT is decided on -- and this row did not, so the tab could
           render a date and had no way to say whether it was stale without
           re-deriving the arithmetic locally. Same expression, same asOf. */
        daysSince: daysBetween(last.date, win.asOf),
        /* ALL-TIME on purpose, like allTimeBest beside it. An estimated max is
           a statement about demonstrated capacity, and scoping it to the
           window would report a different max every time the window button
           moved. The row carries it so the table needs no second pass. */
        oneRm: exerciseMaxSummary(ctx, exId)
      };
    }).sort(function (a, b) {
      /* `lastTop` is nullable now; `b.lastTop - a.lastTop` on a null yields
         NaN, and a NaN comparator return leaves ordering
         implementation-defined. An unpriced lift sorts after a priced one at
         equal session count. */
      return b.n - a.n ||
             (b.lastTop == null ? -1 : 0) - (a.lastTop == null ? -1 : 0) ||
             (b.lastTop || 0) - (a.lastTop || 0);
    });
  }

  /* ---- analyzer: muscle group level -------------------------------------- */
  /* The program's own prescribed mix is the balance reference - it defines the
     intended distribution, so no invented "ideal split" is needed. A group
     getting materially less than its prescribed share is an ADHERENCE gap. */
  function prescribedShares(ctx, prog) {
    var counts = {}, total = 0;
    if (!prog || !ctx.splitDaysOf || !ctx.sessionExOf) {
      return { shares: {}, counts: {}, total: 0 };
    }
    (ctx.splitDaysOf(prog) || []).forEach(function (sKey) {
      var s = ctx.sessionExOf(prog, sKey) || {};
      [s.primary || {}, s.accessories || {}].forEach(function (obj) {
        Object.keys(obj).forEach(function (slot) {
          var id = obj[slot];
          if (id == null) return;
          var g = (ctx.groupOf(id) || {}).label || "OTHER";
          counts[g] = (counts[g] || 0) + 1;
          total++;
        });
      });
    });
    var shares = {};
    Object.keys(counts).forEach(function (g) {
      shares[g] = total ? (counts[g] / total) * 100 : 0;
    });
    return { shares: shares, counts: counts, total: total };
  }
  /* BALANCE: weekly hard sets against the group's landmark. Sets against sets.
     UNDER below 0.75x the landmark, OVER above 1.5x.

     This used to compare share-of-lb-reps-VOLUME against share-of-exercise-
     SLOTS - two different units - and returned OVER *before* the landmark
     check, so a group trained at 1-2 sets/week could be reported
     over-represented. On a synthetic block where every prescribed exercise was
     logged in every prescribed session (100% adherence) it flagged three of
     four groups UNDER and one OVER: identical 3x12 work on a squat and a neck
     exercise reported the squat "over-represented at 95% of volume against a
     prescribed 50%" purely because a squat uses a heavier band. The flag
     therefore pointed away from exactly the work that was missing.

     Volume share is now informational only and produces no flag. Whether you
     actually logged the mix the program prescribes is a SEPARATE, separately
     labelled question - see adherenceOf, which compares slots to slots. */
  function balanceOf(weeklySets, landmark, adherencePct) {
    if (landmark == null) {
      /* No landmark for this group (small or unlisted): adherence is the only
         reference left, and with neither there is nothing to judge. */
      if (adherencePct == null) return "NONE";
      return adherencePct < CONST.UNDER_FACTOR * 100 ? "UNDER" : "OK";
    }
    if (weeklySets < landmark * CONST.UNDER_FACTOR) return "UNDER";
    if (weeklySets > landmark * CONST.OVER_FACTOR) return "OVER";
    return "OK";
  }

  /* ADHERENCE: did you log the MIX the program prescribes?
     Compares logged slot share against prescribed slot share - both are shares
     of exercise slots, so the comparison is unit-consistent. Deliberately
     separate from balance: a program can be faithfully followed and still be
     badly balanced, which is the single most important thing this report has
     to be able to say. Returns a percentage, or null when nothing is
     prescribed for the group. */
  function adherenceOf(loggedSlotShare, prescribedShare) {
    if (!prescribedShare) return null;
    return (loggedSlotShare / prescribedShare) * 100;
  }
  function adherenceCodeOf(pct) {
    if (pct == null) return "NONE";
    if (pct < CONST.UNDER_FACTOR * 100) return "UNDER";
    if (pct > CONST.OVER_FACTOR * 100) return "OVER";
    return "OK";
  }

  /* A unilateral exercise logs an L set and an R set for what is one set of
     work per side. The landmarks are calibrated for one. Counting L+R doubles
     a group's apparent weekly sets purely because its exercises are one-sided. */
  function countableSets(sets) {
    var L = 0, R = 0, B = 0;
    (sets || []).forEach(function (s) {
      var sd = setSide(s);
      if (sd === "L") L++; else if (sd === "R") R++; else B++;
    });
    return B + Math.max(L, R);
  }
  function neglectOf(daysSince) {
    if (daysSince == null) return "DORMANT";
    if (daysSince >= CONST.DORMANT_DAYS) return "DORMANT";
    if (daysSince >= CONST.NEGLECT_DAYS) return "NEGLECTED";
    return "OK";
  }
  function analyzeGroups(ctx, win, prog) {
    var pres = prescribedShares(ctx, prog);
    var acc = {};
    function bucket(label) {
      if (!acc[label]) {
        acc[label] = { label: label, sets: 0, rawSets: 0, slots: 0, reps: 0,
                       volume: 0, exIds: {}, dates: {}, lastDate: null,
                       perSession: {} };
      }
      return acc[label];
    }
    /* Volume totals INCLUDE deloads - that work happened. Trends and flags do
       not, which is why the slope below is computed per session date and the
       exercise-level rows were already filtered. */
    sortedLog(win.entries).forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (exId) {
        var label = (ctx.groupOf(exId) || {}).label || "OTHER";
        var b = bucket(label);
        var sets = e.exercises[exId] || [];
        /* Raw set count for display; countable sets (L/R pair = one) for the
           landmark comparison. */
        b.rawSets += sets.length;
        b.sets += countableSets(sets);
        b.slots++;                       // one exercise slot actually logged
        sets.forEach(function (s) {
          b.reps += setReps(s);
          var v = setVolume(s, ctx.bandOf);
          b.volume += v;
          b.perSession[e.date] = (b.perSession[e.date] || 0) + v;
        });
        b.exIds[exId] = true;
        b.dates[e.date] = true;
        if (!b.lastDate || e.date > b.lastDate) b.lastDate = e.date;
      });
    });
    /* Prescribed groups with zero logged volume still deserve a row: that
       absence is exactly what the report exists to surface. */
    Object.keys(pres.counts).forEach(function (label) { bucket(label); });

    var totalVol = Object.keys(acc).reduce(function (a, k) { return a + acc[k].volume; }, 0);
    var totalSlots = Object.keys(acc).reduce(function (a, k) { return a + acc[k].slots; }, 0);
    /* COUNTABLE sets, the same figure the landmark comparison uses. The share
       the surfaces draw must be in the unit the surfaces judge in: `rawSets`
       would inflate a unilateral group purely for logging an L set and an R
       set, which is the error countableSets exists to prevent. */
    var totalSets = Object.keys(acc).reduce(function (a, k) { return a + acc[k].sets; }, 0);
    /* CALENDAR weeks, deliberately, and NOT the program week. Since cycle
       schedules landed (2026-09-21) a program week is one turn of the
       pattern -- 2 days on 1-on/1-off, 6 on 3-on/3-off -- while a volume
       landmark is a physiological figure per SEVEN DAYS. The two must not
       be reconciled; they are different units that share a word. Every
       "sets/wk" figure below is per calendar week, and the report says so. */
    var weeks = (win.spanDays && win.spanDays > 0) ? (win.spanDays / 7) : 1;

    /* The share of weekly sets each group WOULD get if the landmarks were the
       plan. Used to tell a program-design gap ("your program prescribes 4% of
       its slots to QUADS against a 10-set landmark") apart from an adherence
       gap ("you skipped the quad slot"). Recommendation 14: same data, correct
       blame. */
    var landmarkTotal = 0;
    Object.keys(acc).forEach(function (k) {
      if (!isExempt(k) && SET_LANDMARKS[k] != null) landmarkTotal += SET_LANDMARKS[k];
    });

    /* VOLUME MODEL. SET_LANDMARKS encode a multi-set volume philosophy. A
       trainee following HIT (Yates / Mentzer / Jones) takes ONE set to
       momentary muscular failure by design, so measuring him against a
       10-sets/week CHEST landmark reports UNDER on every group, every week,
       forever - a flag that fires unconditionally carries no information and
       drowns the ones that do. Under "hit" the landmark is withheld and
       balance falls through to the program's own prescribed share, which the
       analyzer already treats as the primary test. Everything else - trends,
       stalls, neglect, adherence, progression - is unchanged. */
    var hitModel = (ctx.volumeModel === "hit");

    return Object.keys(acc).map(function (label) {
      var b = acc[label];
      var exempt = isExempt(label);
      var share = totalVol ? (b.volume / totalVol) * 100 : 0;      // INFORMATIONAL ONLY
      var setsShare = totalSets ? (b.sets / totalSets) * 100 : 0;
      var slotShare = totalSlots ? (b.slots / totalSlots) * 100 : 0;
      var prescribedShare = pres.shares[label] || 0;
      var landmark = hitModel ? null : SET_LANDMARKS[label];
      var weeklySets = b.sets / weeks;
      var daysSince = b.lastDate ? daysBetween(b.lastDate, win.asOf) : null;
      var dates = Object.keys(b.perSession).sort();
      var sp = slopePct(dates.map(function (d) { return b.perSession[d]; }));
      var adherencePct = adherenceOf(slotShare, prescribedShare);
      var adherence = exempt ? "EXEMPT" : adherenceCodeOf(adherencePct);
      var balance = exempt ? "EXEMPT" : balanceOf(weeklySets, landmark, adherencePct);
      /* Is the shortfall the program's or yours? The program under-prescribes
         this group if its own prescribed slot share is well below the share the
         landmarks imply. */
      var impliedShare = (landmark != null && landmarkTotal)
        ? (landmark / landmarkTotal) * 100 : null;
      var programGap = !exempt && balance === "UNDER" && impliedShare != null &&
        prescribedShare > 0 && prescribedShare < impliedShare * CONST.UNDER_FACTOR;
      var neglect = exempt ? "EXEMPT" : neglectOf(daysSince);
      var flags = [];
      if (!exempt) {
        if (neglect === "DORMANT") {
          flags.push(daysSince == null
            ? "Never trained in this window"
            : "Dormant - " + daysSince + " days since last trained");
        } else if (neglect === "NEGLECTED") {
          flags.push("Neglected - " + daysSince + " days since last trained");
        }
        /* Flags cite the test that actually fired, in its own units. With no
           landmark - an unlisted group, or the HIT volume model - the test that
           fired was the prescribed-share one, and the flag has to say so; it
           used to interpolate the missing landmark and print "a landmark of
           undefined". */
        if (balance === "UNDER") {
          flags.push(landmark == null
            ? "Under-trained - logged " + Math.round(slotShare) +
              "% of slots against a prescribed " + Math.round(prescribedShare) + "%"
            : "Under-trained - " + weeklySets.toFixed(1) +
              " sets per calendar week against a landmark of " + landmark +
              (programGap
                ? ". Your program only prescribes " + Math.round(prescribedShare) +
                  "% of its slots to " + label + " against the " +
                  Math.round(impliedShare) + "% the landmark implies - this is a " +
                  "program-design gap, not an adherence gap."
                : ""));
        } else if (balance === "OVER") {
          flags.push(landmark == null
            ? "Over-trained - logged " + Math.round(slotShare) +
              "% of slots against a prescribed " + Math.round(prescribedShare) + "%"
            : "Over-trained - " + weeklySets.toFixed(1) +
              " sets per calendar week against a landmark of " + landmark +
              ". Consider moving a set to an under-trained group.");
        }
        /* Adherence is reported separately and labelled as such: it answers a
           different question from balance and must not be mistaken for it. */
        if (adherence === "UNDER") {
          flags.push("Adherence - logged " + Math.round(slotShare) +
            "% of slots against a prescribed " + Math.round(prescribedShare) +
            "% (you are skipping this group's slot)");
        } else if (adherence === "OVER") {
          flags.push("Adherence - logged " + Math.round(slotShare) +
            "% of slots against a prescribed " + Math.round(prescribedShare) +
            "% (you are adding work here beyond the program)");
        }
      }
      return {
        label: label, sets: b.sets, rawSets: b.rawSets, reps: b.reps, volume: b.volume,
        share: share,                     // volume share - INFORMATIONAL ONLY
        setsShare: setsShare,             // share of countable sets - what the tabs draw
        slotShare: slotShare, slots: b.slots,
        prescribedShare: prescribedShare, impliedShare: impliedShare,
        exercises: Object.keys(b.exIds).length,
        sessions: Object.keys(b.dates).length,
        daysSince: daysSince, slopePct: sp, trend: classifyTrend(sp),
        weeklySets: weeklySets, landmark: landmark == null ? null : landmark,
        balance: balance, adherence: adherence, adherencePct: adherencePct,
        programGap: programGap, neglect: neglect, flags: flags
      };
    }).sort(function (a, b) {
      /* ORDERED BY SETS since 2026-10-01, not by tonnage. The surfaces draw
         setsShare, and a bar chart ordered by a different quantity than the
         bar it draws reads as broken. Volume breaks the tie so the order stays
         total, and the label breaks that. Nothing asserted this order before;
         test_sets_metric.cjs is the pin it was missing. */
      return b.sets - a.sets || b.volume - a.volume || a.label.localeCompare(b.label);
    });
  }

  /* ---- analyzer: program block level ------------------------------------- */
  function analyzeBlocks(ctx, win) {
    var blocks = detectBlocks(win.entries);
    var rows = blocks.map(function (b) {
      var prog = ctx.progOf ? ctx.progOf(b.programId) : null;
      var prescribed = (prog && ctx.blockWorkoutsOf) ? ctx.blockWorkoutsOf(prog) : null;
      var vol = 0, sets = 0, reps = 0, csets = 0;
      var byGroup = {};
      b.entries.forEach(function (e) {
        Object.keys(e.exercises || {}).forEach(function (exId) {
          var label = (ctx.groupOf(exId) || {}).label || "OTHER";
          /* COUNTABLE alongside raw, so the block row can report sets per
             session in the same unit analyzeGroups reports weekly sets in.
             `sets` stays the raw per-set count the doc models print. */
          csets += countableSets(e.exercises[exId]);
          (e.exercises[exId] || []).forEach(function (s) {
            var v = setVolume(s, ctx.bandOf);
            vol += v; sets++; reps += setReps(s);
            byGroup[label] = (byGroup[label] || 0) + v;
          });
        });
      });
      var top = Object.keys(byGroup).map(function (g) {
        return { label: g, volume: byGroup[g] };
      }).sort(function (x, y) { return y.volume - x.volume; }).slice(0, 3);
      return {
        programId: b.programId,
        name: prog ? prog.name : ("P" + b.programId),
        from: b.from, to: b.to,
        logged: b.entries.length,
        prescribed: prescribed,
        adherence: prescribed ? (b.entries.length / prescribed) * 100 : null,
        volume: vol, sets: sets, reps: reps, countableSets: csets,
        volPerSession: b.entries.length ? vol / b.entries.length : 0,
        setsPerSession: b.entries.length ? csets / b.entries.length : 0,
        topGroups: top,
        vsPrev: null
      };
    });
    for (var i = 1; i < rows.length; i++) {
      var cur = rows[i], prv = rows[i - 1];
      rows[i].vsPrev = {
        volPerSession: prv.volPerSession
          ? ((cur.volPerSession - prv.volPerSession) / prv.volPerSession) * 100 : null,
        setsPerSession: prv.setsPerSession
          ? ((cur.setsPerSession - prv.setsPerSession) / prv.setsPerSession) * 100 : null,
        adherence: (prv.adherence != null && cur.adherence != null)
          ? cur.adherence - prv.adherence : null,
        against: prv.name + " (" + prv.from + ")"
      };
    }
    return rows;
  }

  /* Exercises the current program prescribes that never appear in the window. */
  function unloggedPrescribed(ctx, win, prog) {
    if (!prog || !ctx.splitDaysOf || !ctx.sessionExOf) return [];
    var seen = {};
    win.entries.forEach(function (e) {
      Object.keys(e.exercises || {}).forEach(function (id) { seen[String(id)] = true; });
    });
    var out = [], added = {};
    (ctx.splitDaysOf(prog) || []).forEach(function (sKey) {
      var s = ctx.sessionExOf(prog, sKey) || {};
      [s.primary || {}, s.accessories || {}].forEach(function (obj) {
        Object.keys(obj).forEach(function (slot) {
          var id = obj[slot];
          if (id == null) return;
          var k = String(id);
          if (seen[k] || added[k]) return;
          added[k] = true;
          out.push({ id: id, name: ctx.nameOf(id),
                     group: (ctx.groupOf(id) || {}).label || "OTHER" });
        });
      });
    });
    return out;
  }

  /* ---- recommendations ---------------------------------------------------
     Severity 1 dormant group, 2 stalled compound, 3 declining load, 4 under-
     volume group, 5 ready-to-progress, 6 minor (neglected group, stalled
     isolation, prescribed-but-unlogged). OVER volume and PRs are reported in
     their own sections and never consume a slot - they are not problems to act
     on. Capped at REC_CAP so the list stays actionable.

     THE CAP IS A RANKING, NOT A FILTER (changed 2026-10-07). It used to be
     both: `out.slice(0, 10)` was the whole story and the overflow went
     nowhere, on no surface, with no count. Measured on Greg's log: the 30-day
     window GENERATES 21 and showed 10; the 90-day window generates 35 and
     showed 10; ALL TIME generates 50 and showed 10. Because READY is severity
     5 it lost every slot to DECLINING (3) and EX_DORMANT (4), so on BOTH
     retrospective windows all twelve READY items -- "Hit the 13r target,
     progress the load: add the lightest band you own", the single most
     directly actionable thing this app produces -- were dropped in silence.

     `opts.cap` lets analyze() ask for the full ranked list and do the cutting
     itself, so the overflow is reachable instead of discarded. The DEFAULT is
     unchanged, which is what keeps every existing caller and assertion
     correct: this function still returns ten unless asked otherwise. */
  function buildRecommendations(ctx, exRows, groupRows, unlogged, opts) {
    var recs = [];
    (groupRows || []).forEach(function (g) {
      if (g.balance === "EXEMPT" || g.neglect === "EXEMPT") return;
      if (g.neglect === "DORMANT") {
        recs.push({ severity: 1, code: "DORMANT", scope: "group", subject: g.label,
          detail: g.label + (g.daysSince == null ? " (never)" : " (" + g.daysSince + "d)"),
          text: g.label + " is dormant" +
            (g.daysSince == null ? " (never trained in this window)"
                                 : " (" + g.daysSince + " days)") +
            ". Schedule it into the next session before anything else." });
      } else if (g.neglect === "NEGLECTED") {
        recs.push({ severity: 6, code: "NEGLECTED", scope: "group", subject: g.label,
          detail: g.label + " (" + g.daysSince + "d)",
          text: g.label + " has not been trained in " + g.daysSince +
            " days. Work it back into the rotation." });
      }
      /* Balance recommendations are always stated in sets against the landmark,
         which is the test that fired. Volume share is never cited here - it is
         a different unit and citing it read as a contradiction. */
      if (g.balance === "UNDER") {
        if (g.programGap) {
          /* Recommendation 14: name the real cause. Telling someone to "stop
             skipping the slot" when the program barely prescribes one sends
             them to fix the wrong thing. */
          recs.push({ severity: 4, code: "UNDER_PROGRAM", scope: "group", subject: g.label,
            detail: g.label + " (" + g.weeklySets.toFixed(1) + " sets per calendar week vs " + g.landmark +
              ", program prescribes " + Math.round(g.prescribedShare) + "%)",
            text: g.label + " is under-trained at " + g.weeklySets.toFixed(1) +
              " sets per calendar week against a landmark of " + g.landmark +
              ", but your program only prescribes " + Math.round(g.prescribedShare) +
              "% of its slots to " + g.label + " against the " + Math.round(g.impliedShare) +
              "% the landmark implies. This is a program-design gap, not an adherence gap" +
              (ctx.betterProgramFor ? ctx.betterProgramFor(g.label) : "") +
              ". Adding a set to the existing slot will not close it on its own." });
        } else if (g.landmark == null) {
          /* No landmark applied (unlisted group, or the HIT volume model): the
             prescribed-share test is what fired, so state it in those units
             rather than citing a landmark that was never used. */
          recs.push({ severity: 4, code: "UNDER", scope: "group", subject: g.label,
            detail: g.label + " (" + Math.round(g.slotShare) + "% of slots vs " +
              Math.round(g.prescribedShare) + "% prescribed)",
            text: g.label + " is under-trained: you logged " + Math.round(g.slotShare) +
              "% of your slots to it against the " + Math.round(g.prescribedShare) +
              "% your program prescribes. Stop skipping its slot." });
        } else {
          recs.push({ severity: 4, code: "UNDER", scope: "group", subject: g.label,
            detail: g.label + " (" + g.weeklySets.toFixed(1) + " sets per calendar week vs " + g.landmark + ")",
            text: g.label + " is under-trained: " + g.weeklySets.toFixed(1) +
              " sets per calendar week against a landmark of " + g.landmark +
              ". Add a set or an exercise, or stop skipping its slot." });
        }
      } else if (g.balance === "OVER") {
        /* This used to be computed and thrown away - OVER produced no
           recommendation at all, so the signal was discarded. */
        recs.push(g.landmark == null
          ? { severity: 7, code: "OVER", scope: "group", subject: g.label,
              detail: g.label + " (" + Math.round(g.slotShare) + "% of slots vs " +
                Math.round(g.prescribedShare) + "% prescribed)",
              text: g.label + " is over-trained: you logged " + Math.round(g.slotShare) +
                "% of your slots to it against the " + Math.round(g.prescribedShare) +
                "% your program prescribes. Move a slot to an under-trained group " +
                "rather than adding one." }
          : { severity: 7, code: "OVER", scope: "group", subject: g.label,
              detail: g.label + " (" + g.weeklySets.toFixed(1) + " sets per calendar week vs " + g.landmark + ")",
              text: g.label + " is over-trained: " + g.weeklySets.toFixed(1) +
                " sets per calendar week against a landmark of " + g.landmark +
                ". Recovery is the constraint at this volume - move a set to an " +
                "under-trained group rather than adding one." });
      }
      /* Adherence is its own recommendation, distinctly worded, so it is never
         mistaken for a balance judgment. */
      if (g.adherence === "UNDER" && g.balance !== "UNDER") {
        recs.push({ severity: 8, code: "ADHERENCE", scope: "group", subject: g.label,
          detail: g.label + " (" + Math.round(g.slotShare) + "% vs " +
            Math.round(g.prescribedShare) + "% prescribed)",
          text: g.label + ": you logged " + Math.round(g.slotShare) +
            "% of your slots here against a prescribed " + Math.round(g.prescribedShare) +
            "%. Its weekly sets are still adequate, so this is about following " +
            "the program rather than about volume." });
      }
    });
    (exRows || []).forEach(function (r) {
      if (!r.verdict) return;
      if (r.verdict.code === "STALLED") {
        recs.push({ severity: r.cls === "comp" ? 2 : 6, code: "STALLED",
          scope: "exercise", subject: r.name, text: r.name + ": " + r.verdict.text });
      } else if (r.verdict.code === "DECLINING") {
        recs.push({ severity: 3, code: "DECLINING", scope: "exercise",
          subject: r.name, text: r.name + ": " + r.verdict.text });
      } else if (r.verdict.code === "READY") {
        recs.push({ severity: 5, code: "READY", scope: "exercise",
          subject: r.name, text: r.name + ": " + r.verdict.text });
      } else if (r.verdict.code === "EX_DORMANT") {
        /* SEVERITY 6, NOT 4 -- GREG'S DECISION, 2026-11-08, AND THE NUMBERS
           THAT DROVE IT. Measured on his own 94-entry log with
           `node measure_rec_mix.mjs <export>`:

             window    recs   EX_DORMANT   READY   first READY at rank
             30 days     59      27          21            35
             90 days     81      49          21            64 (ALL TIME)
             all time    87      55          21            64

           At severity 4 this code outranked READY at 5, so ALL TWENTY-ONE of
           his ready-to-progress lifts lost their slot on EVERY window. "Hit
           the target, progress the load" is the most directly actionable
           thing this module produces and none of it was visible. The spec had
           assumed 35 recommendations on a 90-day window; the real figure is
           81.

           WHY ONE VALUE MOVED AND NOT TWO. The obvious reading of "swap them"
           is READY -> 4 and EX_DORMANT -> 5, and that is WORSE in two ways.
           It would tie EX_DORMANT with all five cadence codes, which are also
           at 5 -- so the moment he starts timing sets, 55 dormancy notices
           would bury TUL_SHORT and CADENCE_SLOW exactly as they buried READY,
           the same defect one level down. And it would tie READY with UNDER
           and UNDER_PROGRAM at group level, changing a relationship nobody
           asked to change. Moving THIS code alone achieves what was asked,
           protects the cadence codes by the same reasoning, and leaves every
           other code's relative order untouched.

           6 IS THE RIGHT COMPANY. It already holds UNLOGGED, which is this
           code's sibling -- "in your program and never logged" beside "logged
           and not lately" -- plus NEGLECTED and a stalled isolation lift.
           What separates 6 from 4 is not importance but COUNT: a severity-4
           code names a specific thing to fix, while this one fires in bulk on
           any large catalog. Fifty-five pieces of information must not bury
           twenty-one actions.

           NOT A CAP CHANGE. REC_CAP became a ranking rather than a filter on
           2026-10-07 precisely so nothing is discarded silently, and the
           overflow is already counted and shown. Raising it would hide the
           ordering problem instead of fixing it. */
        recs.push({ severity: 6, code: "EX_DORMANT", scope: "exercise",
          subject: r.name, text: r.name + ": " + r.verdict.text });
      }
      /* ---- CADENCE AND TIME UNDER LOAD (2026-11-07) --------------------
         ALL OF THESE REQUIRE A MEASURED READING. A derived time is reps
         times the standard, so a TUL complaint on a derived span would be
         a rep complaint wearing a seconds label, and a cadence complaint
         would be a complaint about the standard the user themselves set.
         Both would be confident and wrong.

         TUL_SHORT AND TUL_LONG ARE GATED BY noLoadSuggest. PANEL FINDING
         5, A SIXTH AND SEVENTH TIME: both codes name a load change --
         "drop to a lighter stack" / "Add a band" -- and ids 177-179 (the
         three moving neck exercises) are not time-based, so the time bar
         applies to them and both codes can reach them. The observation
         stays (the figure is real); only the load clause is swapped. */
      var cd = r.cadence;
      /* `cd.measured` IS A COUNT OF SETS CONTAINING A MEASUREMENT since
         2026-11-08 -- it is counted off t.phases.measured, not off the basis
         string -- so this gate now means what it has always claimed to mean.
         Before that fix it could be satisfied by a set with no measured
         phase at all, and both codes below then said "timed". */
      /* A HOLD GETS NEITHER CODE, and that is the SAME rule the time bar
         already follows -- see tulBarApplies, case 2: a hold's reps field
         already holds SECONDS and threshOf already judges it against
         PROG_SECS. "That IS its time bar; a second, different seconds bar
         would be incoherent."

         IT HAD TO BE SAID TWICE BECAUSE THE GATE WAS NEVER HERE (2026-11-09).
         Until the same day, a hold's time came back basis "derived", so
         `cd.measured` was 0 and this branch could not be reached for one by
         accident. Making a hold MEASURED -- which it is -- opened the door,
         and a 45-second plank would have been told it was "under your 60s
         floor. The band is heavy for your cadence" in the same report that
         told it "Hit the 30sec target - progress the load". Two thresholds,
         opposite advice, one set. A gate placed inside one branch does not
         protect a branch added beside it. */
      /* THE GATE AND THE FIGURE BOTH MOVED TO FULLY-TIMED SETS (N2,
         2026-11-10). It read `cd.measured > 0 && cd.meanTul != null`, so ONE
         timed set anywhere in the window opened the whole DERIVED mean to a
         verdict. Measured on `rbts_backup_2026-11-10T19-06-32.json`, ALL
         TIME, every TUL item that fired:

           Standing Band Chest Press      148s over 43 sets,  1 timed   2%
           Standing Band Overhead Press   151s over 30 sets,  1 timed   3%
           Neck Flexion                   129s over 18 sets,  1 timed   6%
           Stiff-Leg Deadlift             173s over 13 sets,  1 timed   8%
           ... eleven in all, nine of them a SINGLE timed set

         The sentence disclosed the share honestly -- "across 43 sets, 1 of
         them timed" -- and the DECISION to print it at all was still made by
         42 derived numbers. And those 42 are N1's arithmetic: reps times a
         standard that necessarily exceeds the ceiling, so TUL_LONG was
         reporting the PROFILE rather than the training.

         `actualCadence` has refused to average derived phases since the
         feature shipped, "so averaging it in would report perfect adherence
         for a set nobody timed". THE RULE EXISTED ONE FUNCTION OVER AND THIS
         GATE DID NOT FOLLOW IT. It does now.

         FULLY timed, not merely containing a measurement: a mixed set's
         `sec` is part stopwatch and part standard, so it is not a measured
         duration either. See cadenceSummary's meanMeasuredTul. */
      if (cd && cd.nMeasuredSets > 0 && cd.meanMeasuredTul != null &&
          !isTimeBased(r.id)) {
        /* A NUMERIC GUARD, NOT `|| null`. A truthiness test on a number
           would turn a stored 0 into null and silently disable the floor
           check -- tulTargetFromProfile refuses 0 today, so this is
           latent rather than live, but the next writer of this field may
           not refuse it. */
        var lo = (ctx && ctx.tulTargetSec && finiteNonNegNum(ctx.tulTargetSec.lo))
          ? ctx.tulTargetSec.lo : null;
        /* THE CEILING, NOT hi (SPEC_tul_ceiling.md, 2026-11-10). hi stays
           the floor READY reaches; a set that lands between hi and the cap
           is in the band the two rules used to make impossible. No cap set
           means tulCeiling answers hi and this line behaves as it always
           did -- absent-cap behaviour A1. */
        var ceilSec = tulCeiling(ctx);
        var gated = noLoadSuggest(r.id);
        if (lo != null && cd.meanMeasuredTul < lo) {
          recs.push({ severity: 5, code: "TUL_SHORT", scope: "exercise",
            subject: r.name,
            detail: r.name + " (" + Math.round(cd.meanMeasuredTul) + "s vs " + lo + "s floor)",
            text: r.name + " averages " + Math.round(cd.meanMeasuredTul) + "s under load " +
              "across " + tulMeasuredPhrase(cd) +
              ", under your " + lo + "s floor. " +
              (gated ? capFirst(NO_LOAD_ADVICE) + "."
                     : "The band is heavy for your cadence -- " +
                       "drop to a lighter stack and hold the tempo.") });
        } else if (ceilSec != null && cd.meanMeasuredTul > ceilSec) {
          recs.push({ severity: 5, code: "TUL_LONG", scope: "exercise",
            subject: r.name,
            detail: r.name + " (" + Math.round(cd.meanMeasuredTul) + "s vs " + ceilSec + "s ceiling)",
            text: r.name + " averages " + Math.round(cd.meanMeasuredTul) + "s under load " +
              "across " + tulMeasuredPhrase(cd) +
              ", over your " + ceilSec + "s ceiling. " +
              (gated ? "Do not add load to dynamic neck work -- " +
                       "shorten the set instead."
                     : "Add a band.") });
        }
      }
      if (cd && cd.meanActual != null && cd.std != null && cd.flag &&
          cd.flag !== "ok") {
        var fast = cd.flag === "fast";
        recs.push({ severity: 5,
          code: fast ? "CADENCE_FAST" : "CADENCE_SLOW", scope: "exercise",
          subject: r.name,
          detail: r.name + " (" + cd.meanActual + "s/rep vs " + cd.std + "s)",
          text: r.name + " ran " + cd.meanActual + "s per rep across " +
            cd.measuredPhases + " timed phase" + (cd.measuredPhases === 1 ? "" : "s") +
            " against your " + cd.std + "s standard -- " +
            (fast ? "faster than you set, so the rep counts are not comparable " +
                    "to sessions you held the tempo on."
                  : "slower than you set. If that is deliberate, change the " +
                    "standard so the comparison means something.") });
      }
      if (r.verdict && r.verdict.code === "READY_BUT_FAST") {
        recs.push({ severity: 5, code: "READY_BUT_FAST", scope: "exercise",
          subject: r.name,
          detail: r.name + " (cleared the reps, not the time)",
          text: r.verdict.text });
      }
    });
    (unlogged || []).forEach(function (u) {
      recs.push({ severity: 6, code: "UNLOGGED", scope: "exercise", subject: u.name,
        text: u.name + " (" + u.group +
          ") is in your program but has no logged sets in this window." });
    });
    /* Dedupe on code+subject, keeping the most severe instance. */
    var seen = {}, uniq = [];
    recs.sort(function (a, b) { return a.severity - b.severity; }).forEach(function (r) {
      var k = r.code + "|" + r.subject;
      if (seen[k]) return;
      seen[k] = true;
      uniq.push(r);
    });

    /* Collapse group-scope items sharing a code into ONE entry. Eight separate
       "X is dormant" lines would fill the cap and push out the per-exercise
       advice, which is the wall the cap exists to prevent. Exercise-scope items
       stay separate - each carries different advice. */
    var byCode = {}, order = [], out = [];
    uniq.forEach(function (r) {
      if (r.scope !== "group") { out.push(r); return; }
      if (!byCode[r.code]) { byCode[r.code] = []; order.push(r.code); }
      byCode[r.code].push(r);
    });
    order.forEach(function (code) {
      var list = byCode[code];
      if (list.length === 1) { out.push(list[0]); return; }
      var lead = { DORMANT: "groups are dormant",
                   NEGLECTED: "groups have not been trained recently",
                   UNDER: "groups are under-trained",
                   OVER: "groups are over-represented" }[code] || ("groups flagged " + code);
      var detail = list.map(function (r) { return r.detail || r.subject; }).join(", ");
      out.push({
        severity: list[0].severity,
        code: code,
        scope: "group",
        subject: list.length + " groups",
        text: list.length + " " + lead + ": " + detail + "."
      });
    });
    out.sort(function (a, b) { return a.severity - b.severity; });
    var cap = (opts && opts.cap != null) ? opts.cap : CONST.REC_CAP;
    if (cap === Infinity) return out;
    return visibleSlice(out, cap,
      (opts && opts.perCodeCap != null) ? opts.perCodeCap : CONST.REC_PER_CODE
    ).visible;
  }

  /* ---- NO ONE CODE MAY FILL THE PANEL (2026-11-10) ----------------------
     REC_CAP stopped being a FILTER in October -- the overflow is counted,
     named in its closed summary and printed -- and the list was still
     unreadable, because a ranked ten holding TWO codes has stopped being a
     mix. Measured on `rbts_backup_2026-11-10T19-06-32.json`:

       window    generated  the visible ten was        READY  first READY
       30 DAYS       81     STALLED x5, DECLINING x5     17     rank 12
       90 DAYS      102     STALLED x5, DECLINING x5     17     rank 14
       ALL TIME     109     STALLED x6, DECLINING x4     17     rank 17

     The reader opens the panel, sees ten stall and decline notices, and reads
     "everything is going badly" on a day when seventeen lifts are ready to
     progress and sixteen cadence findings exist. **Every one of the five new
     cadence codes fired and none reached the visible ten.**

     WHY A SHARE CAP AND NOT ANOTHER SEVERITY MOVE. Moving one severity has
     now been tried twice. 2026-11-08 moved EX_DORMANT from 4 to 6 and it
     WORKED -- dormancy fell from rank 1 to rank 45 and READY rose from
     35/58/64 to 12/14/17 -- and STALLED (2) plus DECLINING (3) immediately
     took all ten slots instead. Each move fixes the window it was measured on
     and hands the same failure to the next code family. A share cap is the
     only rule that survives the NEXT one.

     TWO PASSES, AND THE SECOND IS NOT OPTIONAL. Pass one takes at most
     `perCode` of any code, in rank order. Pass two BACKFILLS the remaining
     slots from what pass one deferred, still in rank order -- without it a
     window generating only two codes would show six of ten and hide four,
     which helps nobody and would be a worse panel than the one this
     replaces. So the cap BINDS ONLY WHEN THERE IS SOMETHING ELSE TO SHOW,
     and the visible count never falls below what it was.

     PERCODE IS 2, AND THE DATA PICKED IT. At 3, READY is invisible on ALL
     TIME; at 4, invisible on 90 DAYS and ALL TIME as well. Only 2 surfaces
     READY on every retrospective window, and it yields SIX distinct codes
     on all four windows against the two it replaces.

     NOTHING IS DISCARDED AND NOTHING IS REORDERED. The deferred items keep
     their rank and go to the overflow the October change built, which is
     already counted and code-named in its closed summary. The severity
     ladder is untouched. */
  function visibleSlice(list, cap, perCode) {
    var all = list || [];
    if (!(cap < Infinity)) return { visible: all.slice(), more: [] };
    /* NO GUARD ON `perCode`, AND THAT IS DELIBERATE RATHER THAN AN OVERSIGHT.
       A `(perCode > 0) ? perCode : Infinity` guard stood here for one commit
       and was removed when a mutation test could not kill it: with a perCode
       of 0 pass one defers EVERYTHING, and pass two then backfills in rank
       order up to `cap` -- which is exactly a plain severity head, i.e. "no
       per-code rule", which is what the guard was written to produce. The two
       branches are indistinguishable for every input, so the guard was dead
       code wearing the look of a safety check.

       Keeping unpinnable code is worse than not having it: the next reader
       trusts a guard the suite cannot prove, and this project's own rule is
       to assert BEHAVIOUR rather than presence. The 0 case is asserted
       directly instead. */
    var pc = perCode;
    var seen = {}, visible = [], deferred = [], i, r, n;
    for (i = 0; i < all.length; i++) {
      r = all[i];
      if (visible.length >= cap) { deferred.push(r); continue; }
      n = seen[r.code] || 0;
      if (n >= pc) { deferred.push(r); continue; }
      seen[r.code] = n + 1;
      visible.push(r);
    }
    var more = [];
    for (i = 0; i < deferred.length; i++) {
      if (visible.length < cap) visible.push(deferred[i]);
      else more.push(deferred[i]);
    }
    return { visible: visible, more: more };
  }

  /* ---- the single public entry point ------------------------------------- */
  function analyze(ctx, opts) {
    opts = opts || {};
    var win = resolveWindow(ctx, opts);
    var prog = opts.prog || null;

    function totalsOf(entries) {
      var t = { sessions: (entries || []).length, sets: 0, reps: 0, volume: 0 };
      (entries || []).forEach(function (e) {
        Object.keys(e.exercises || {}).forEach(function (exId) {
          (e.exercises[exId] || []).forEach(function (s) {
            t.sets++; t.reps += setReps(s); t.volume += setVolume(s, ctx.bandOf);
          });
        });
      });
      return t;
    }
    function pct(cur, prev) {
      if (prev == null || prev === 0) return null;
      return ((cur - prev) / prev) * 100;
    }

    var totals = totalsOf(win.entries);
    var prevTotals = win.prevEntries ? totalsOf(win.prevEntries) : null;
    var exercises = analyzeExercises(ctx, win);
    var groups = analyzeGroups(ctx, win, prog);
    var blocks = analyzeBlocks(ctx, win);
    var unlogged = unloggedPrescribed(ctx, win, prog);
    /* THE FULL RANKED LIST, cut here rather than inside the builder, so the
       overflow survives to the surfaces. `recommendations` is byte-identical
       to what it has always been -- the first REC_CAP by severity -- which is
       what keeps buildAnalysisDoc's numbering and every existing assertion
       unchanged. See buildRecommendations' header for the measurement. */
    var recsAll = buildRecommendations(ctx, exercises, groups, unlogged,
                                       { cap: Infinity });
    /* THE SAME SLICER THE BUILDER USES, not a second copy of the rule.
       Two copies of an ordering rule is how a tab and a printed report come
       to list the same findings differently -- the lesson `key:"engine"` and
       `isGenuinePR` both exist for. `recommendations` is no longer simply the
       first REC_CAP by severity: no single code may take more than
       REC_PER_CODE of them until every other code has had a turn, with the
       remainder BACKFILLED so the visible count never falls. See
       visibleSlice. */
    var recCut = visibleSlice(recsAll, CONST.REC_CAP, CONST.REC_PER_CODE);
    var recommendations = recCut.visible;
    var recommendationsMore = recCut.more;
    /* Estimated one-rep max, one row per exercise already trained in this
       window, plus the two ORM flags for each. groupOf here must hand
       oneRmFlags the LABEL, not the {label,color} object ctx.groupOf itself
       returns - the mismatch would silently exempt nothing, since neither
       string ever equals "MOBILITY" or "FULL BODY". */
    var oneRm = exercises.map(function (r) {
      var sum = exerciseMaxSummary(ctx, r.id);
      var flags = oneRmFlags(ctx, r.id, function (id) {
        return (ctx.groupOf(id) || {}).label || "OTHER";
      }, win.asOf);
      return { id: r.id, name: r.name, group: r.group,
               estMax: sum.estMax, bestMax: sum.bestMax,
               bestMaxDate: sum.bestMaxDate, pctOfMax: sum.pctOfMax,
               /* Carried so the REPORT can say that sessions were dropped.
                  Without these the figure above can be months old with
                  nothing on the page admitting it -- the defect found in a
                  browser 2026-09-15. */
               refusedN: sum.refusedN, refusedBasis: sum.refusedBasis,
               refusedLastDate: sum.refusedLastDate,
               flags: flags };
    });

    var notes = [];
    notes.push(blocks.length + " program block(s) detected in this window" +
      (blocks.length ? ": " + blocks.map(function (b) {
        return b.name + " " + b.from + " to " + b.to;
      }).join("; ") : "") + ".");
    notes.push(BLOCK_INFERENCE_NOTE);
    notes.push("Deload sessions count toward volume and adherence but are excluded " +
      "from every trend, stall and progression judgment.");
    /* Recommendation 21: say what the load axis actually is, on the report
       itself, every time. Band force is a function of ELONGATION, not of band
       identity: these figures come from the midpoint of each band's rated
       range, at a stretch the manufacturer does not state. */
    /* SPLIT 2026-10-01, because this note became HALF FALSE the moment
       analyzeExercises moved onto the stamp. It used to cover "every load and
       volume figure here", which was true while both came from the vendor
       midpoint. The LOAD figures are now frozen effective pounds -- real
       pounds, computed from the band's force curve and the rig's geometry at
       save time -- so telling the reader not to read them as pounds is now
       exactly wrong, and it sat directly above the PEAK note that says the
       opposite. VOLUME is unchanged and the original warning still holds of
       it: there is no per-set effective load, so volume cannot leave the
       rated midpoint. */
    notes.push("THE LOAD FIGURES ARE EFFECTIVE POUNDS, frozen on each workout " +
      "at save time from the band's force curve and the rig's geometry. They " +
      "are real pounds and comparable over time, subject to the caveats below " +
      "- but see the PEAK note: a peak is not an average.");
    notes.push("VOLUME IS AN INDEX, NOT POUNDS. It is the only figure here " +
      "still built from the midpoint of each band's manufacturer-rated range, " +
      "at an unstated stretch, because effective load is stamped once per " +
      "exercise per session and volume needs a figure per SET. Band force " +
      "depends on how far the band is stretched, which the log does not record " +
      "- the median band's own published range spans +/-45% around its " +
      "midpoint. Use volume to compare a lift against itself over time; do not " +
      "read it as pounds, and do not compare it across brands.");
    /* Item q + Task 6: the exercise card already surfaces a PEAK-not-average
       warning, romBlind and era:"pre-fold" on the load figure itself; the
       report said none of it, so a printed number could silently predate a
       model fix. Scans the same entries this report already walked. */
    loadCaveatNotes(win.entries, ctx.gearOf).forEach(function (n) { notes.push(n); });
    notes.push(ctx.volumeModel === "hit"
      ? "VOLUME MODEL: HIT. Your profile trains one set to muscular failure, so " +
        "the weekly working-set landmarks (CHEST 10, BICEPS 6, ...) are NOT " +
        "applied - they encode a multi-set philosophy you have deliberately " +
        "rejected, and against them every group would read UNDER forever. " +
        "Balance is judged against your program's own prescribed slot share " +
        "instead. The LANDMARK column reads '-' for this reason, not because " +
        "the group is unlisted. Volume share is shown for information only and " +
        "raises no flag."
      : "Balance is judged on weekly hard sets against the group landmark " +
        "(sets against sets). Volume share is shown for information only and " +
        "raises no flag. Whether you logged the mix your program prescribes is " +
        "reported separately as adherence.");
    /* "PRICED sessions", not "sessions in the window" -- the slope runs over
       stamped sessions only, so an unstamped one contributes no point and
       cannot count toward the minimum. Saying "in the window" overstated what
       the gate measures as soon as load figures became nullable. */
    notes.push("Direction (GROWING / DECLINING) is only asserted at " +
      CONST.TREND_MIN_N + " or more PRICED sessions - ones carrying an " +
      "effective-load figure. A 3x/week trainee on the 5-session rotation " +
      "reaches n=3 per exercise per block and n=2 at the 30-day window, and a " +
      "session logged before this app computed a load counts toward neither.");

    return {
      window: win, totals: totals, prevTotals: prevTotals,
      /* THE COVERAGE AS DATA. loadCaveatNotes already says it in a sentence
         for the printed report; the ANALYZE tab renders this instead, because
         until 2026-10-01 nothing on screen rendered res.notes at all and the
         one caveat explaining a partial window was invisible to anyone working
         from the tab. Same function, so the two cannot disagree. */
      loadCoverage: loadCoverage(win.entries),
      deltas: {
        volume: prevTotals ? pct(totals.volume, prevTotals.volume) : null,
        /* SETS is the work-done delta the tabs report since 2026-10-01. It is
           NOT the reps delta: ten sets of eight and eight sets of ten are the
           same reps and a quarter more sets. */
        sets: prevTotals ? pct(totals.sets, prevTotals.sets) : null,
        reps: prevTotals ? pct(totals.reps, prevTotals.reps) : null,
        sessions: prevTotals ? pct(totals.sessions, prevTotals.sessions) : null
      },
      exercises: exercises, groups: groups, blocks: blocks,
      unlogged: unlogged, recommendations: recommendations, notes: notes,
      /* THE OVERFLOW, and the total it was cut from. Empty array and an equal
         total when nothing was cut, so a caller never has to test for the
         fields' existence -- and a window that fits inside REC_CAP renders
         exactly as it did before. */
      recommendationsMore: recommendationsMore,
      recommendationsTotal: recsAll.length,
      recommendationsCap: CONST.REC_CAP,
      /* Reported so a surface can SAY what shaped the visible list rather
         than leaving a reader to infer it from the counts. */
      recommendationsPerCodeCap: CONST.REC_PER_CODE,
      oneRm: oneRm,
      oneRmMethodName: oneRmMethodLabel(ctx.oneRmMethod)
    };
  }

  /* ---- analysis report ---------------------------------------------------- */
  /* Takes an analyze() result only - every label it needs is already resolved,
     so it needs no ctx and cannot reach app state. */
  function buildAnalysisDoc(res) {
    var w = res.window;
    var meta = [
      { label: "WINDOW", value: w.label },
      { label: "SPAN", value: w.from + " to " + w.to },
      { label: "SESSIONS", value: String(res.totals.sessions) },
      { label: "SETS", value: fmtNum(res.totals.sets) },
      { label: "VOLUME", value: fmtNum(res.totals.volume) + " lb-reps" },
      { label: "1RM METHOD", value: res.oneRmMethodName }
    ];
    var sections = [];

    if (!res.totals.sessions) {
      sections.push({ heading: "HEADLINE", type: "notes",
        rows: ["No sessions logged in this window - nothing to analyze yet. " +
               "Log a workout on the TODAY tab and the analysis will fill in."] });
      return { kind: "analysis", title: "PROGRESS ANALYSIS", meta: meta,
               sections: sections, generatedAt: new Date().toISOString() };
    }

    /* HEADLINE */
    var prs = res.exercises.filter(function (r) { return r.isPR; });
    var head = [
      { label: "SESSIONS", value: String(res.totals.sessions) +
        (res.deltas.sessions != null
          ? "  (" + fmtDelta(res.deltas.sessions) + " vs previous period)" : "") },
      { label: "TOTAL SETS", value: fmtNum(res.totals.sets) },
      { label: "TOTAL REPS", value: fmtNum(res.totals.reps) },
      { label: "TOTAL VOLUME", value: fmtNum(res.totals.volume) + " lb-reps" +
        (res.deltas.volume != null
          ? "  (" + fmtDelta(res.deltas.volume) + " vs previous period)" : "") },
      { label: "EXERCISES TRAINED", value: String(res.exercises.length) },
      { label: "PRs THIS WINDOW", value: String(prs.length) }
    ];
    if (prs.length) {
      head.push({ label: "PR LIFTS", value: prs.map(function (r) {
        return r.name + " " + fmtLb(r.lastTop) + " lb";
      }).join(" | ") });
    }
    sections.push({ heading: "HEADLINE", type: "kv", rows: head });

    /* BY PROGRAM BLOCK */
    if (res.blocks.length) {
      sections.push({ heading: "BY PROGRAM BLOCK", type: "table",
        cols: ["BLOCK", "SPAN", "LOGGED", "PRESCRIBED", "ADHERENCE",
               "VOLUME", "VOL/SESSION", "VS PREV"],
        rows: res.blocks.map(function (b) {
          return [
            "P" + b.programId + " " + b.name,
            b.from + " to " + b.to,
            String(b.logged),
            b.prescribed == null ? "-" : String(b.prescribed),
            b.adherence == null ? "-" : Math.round(b.adherence) + "%",
            fmtNum(b.volume),
            fmtNum(b.volPerSession),
            (b.vsPrev && b.vsPrev.volPerSession != null)
              ? fmtDelta(b.vsPrev.volPerSession) + " vol/session" : "-"
          ];
        }) });
      sections.push({ heading: "BLOCK EMPHASIS (top groups by volume)", type: "kv",
        rows: res.blocks.map(function (b) {
          return { label: "P" + b.programId + " " + b.name,
                   value: b.topGroups.length
                     ? b.topGroups.map(function (g) {
                         return g.label + " " + fmtNum(g.volume);
                       }).join(" | ")
                     : "no volume recorded" };
        }) });
    }

    /* BY MUSCLE GROUP */
    /* ORDERED BY VOLUME, locally, since 2026-10-02. analyzeGroups orders its
       rows by SETS -- the quantity both tabs draw -- and this section draws
       the VOLUME share, so taking that order drew a bar chart whose bars do
       not descend. The rule is the one analyzeGroups' own sort states: a
       chart ordered by a different quantity than the bar it draws reads as
       broken. A COPY, because res.groups is shared with every other section,
       and only this one draws volume -- MUSCLE GROUP DETAIL below leads with
       SETS and keeps the engine's order. */
    var volOrder = res.groups.slice().sort(function (a, b) {
      return b.volume - a.volume || a.label.localeCompare(b.label);
    });
    sections.push({ heading: "BY MUSCLE GROUP (volume share)", type: "bars",
      rows: volOrder.map(function (g) {
        var note = [];
        if (g.balance === "UNDER") note.push("UNDER");
        if (g.balance === "OVER") note.push("OVER");
        if (g.neglect === "NEGLECTED") note.push("NEGLECTED");
        if (g.neglect === "DORMANT") note.push("DORMANT");
        if (g.trend === "GROWING") note.push("rising");
        if (g.trend === "DECLINING") note.push("falling");
        return { label: g.label, value: fmtNum(g.volume), pct: g.share,
                 note: note.length ? note.join(" ") : null };
      }) });
    sections.push({ heading: "MUSCLE GROUP DETAIL", type: "table",
      cols: ["GROUP", "SETS", "SETS/WK", "LANDMARK", "SHARE", "PRESCRIBED",
             "BALANCE", "LAST TRAINED", "TREND"],
      rows: res.groups.map(function (g) {
        return [ g.label, String(g.sets), g.weeklySets.toFixed(1),
          g.landmark == null ? "-" : String(g.landmark),
          Math.round(g.share) + "%", Math.round(g.prescribedShare) + "%",
          g.balance,
          g.daysSince == null ? "never" : g.daysSince + "d ago",
          g.trend ];
      }) });
    var gFlags = [];
    res.groups.forEach(function (g) {
      (g.flags || []).forEach(function (f) { gFlags.push(g.label + ": " + f); });
    });
    if (gFlags.length) {
      sections.push({ heading: "GROUP FLAGS", type: "notes", rows: gFlags });
    }

    /* CADENCE AND TIME UNDER LOAD. Omitted entirely when no row carries a
       summary with any reading -- a table of em dashes is not information,
       and this section is absent on every window logged before 2026-11-07. */
    var cadRows = (res.exercises || []).filter(function (r) {
      return r.cadence && r.cadence.n > 0 && r.cadence.meanTul != null;
    });
    if (cadRows.length) {
      sections.push({ heading: "CADENCE AND TIME UNDER LOAD", type: "table",
        cols: ["EXERCISE", "SETS", "TIMED", "DERIVED", "MEAN TUL",
               "ACTUAL CADENCE", "VS STANDARD", "MEAN GAP", "BASIS"],
        rows: cadRows.map(function (r) {
          var c = r.cadence;
          return [
            r.name,
            String(c.n),
            String(c.measured),
            String(c.derived),
            fmtNum(c.meanTul) + "s",
            /* A DASH, NEVER A ZERO. An absent figure is not a small one,
               the rule the % OF BEST column already follows.
               AN ASCII HYPHEN, NOT AN EM DASH, and deliberately: every other
               column in this document uses one -- see MUSCLE GROUP DETAIL's
               LANDMARK and LAST TRAINED directly above. The ON-SCREEN table
               uses a true em dash, because that surface uses them throughout.
               The comment said "em dash" here until 2026-11-08 while the code
               emitted a hyphen; the CODE was right. A comment that is wrong
               about correct code is the dangerous direction -- it invites the
               next session to "fix" the code to match it. */
            c.meanActual == null ? "-"
              : (c.meanActual + "s/rep over " + c.measuredPhases),
            (c.meanActual == null || c.std == null) ? "-"
              : (c.std + "s " + String(c.flag || "").toUpperCase()),
            c.meanGap == null ? "-" : (fmtNum(c.meanGap) + "s x " + c.gapsRecorded),
            c.mix.mixed ? ("MIXED " + c.mix.bases.join("+")) : (c.mix.bases[0] || "-")
          ];
        }) });
      sections.push({ heading: "HOW TO READ THAT TABLE", type: "notes", rows: [
        "ACTUAL CADENCE is the measured time divided by the reps, over TIMED " +
        "phases only. A derived time is the rep count times your standard, so " +
        "averaging it in would report perfect adherence for a set nobody timed.",
        "MEAN GAP is unloaded time between the phases of a set -- the band " +
        "change on a drop set, the interval on a rest-pause. It is never " +
        "counted as time under load. An em dash means no gap was recorded, " +
        "which is not the same as a gap of zero.",
        "BASIS MIXED means the span disagrees with itself: part of any change " +
        "may be a change of instrument rather than a change in the lift.",
        "BASIS of a plain `mixed`, with no MIXED prefix in front of it, is " +
        "ONE SET that disagrees with itself: some of its phases were timed " +
        "and the rest were derived from your standard. The row is not a " +
        "comparison across sessions in that case -- the mixture is inside a " +
        "single set."
      ] });
    }

    /* BY EXERCISE, grouped under its muscle group */
    var byGroup = {};
    res.exercises.forEach(function (r) {
      if (!byGroup[r.group]) byGroup[r.group] = [];
      byGroup[r.group].push(r);
    });
    var exRows = [];
    Object.keys(byGroup).sort().forEach(function (label) {
      exRows.push(["-- " + label + " --", "", "", "", "", "", ""]);
      byGroup[label].forEach(function (r) {
        exRows.push([
          r.name + " (#" + r.id + ")",
          String(r.n),
          fmtLb(r.firstTop) + " -> " + fmtLb(r.lastTop),
          /* THE REASON, NOT A BARE DASH (N7, 2026-11-10). STRENGTH states a
             carried figure for the same lift in the same window, so this
             cell's dash read as a disagreement between the tabs. The cell
             form carries the SAME count as the on-screen phrase through ONE
             function, so the print and the page cannot name different
             reasons. */
          r.deltaPct == null ? deltaAbsentPhrase(r, { short: true })
                             : fmtDelta(r.deltaPct),
          /* A PRINTED REPORT CANNOT DIM, so the staleness that is a colour
             on screen has to be a WORD here (N9, 2026-11-10). Without it
             the printed table is the one surface still saying a record
             from August is simply "PR". Same rule, same threshold --
             prIsStale -- so the page and the print cannot disagree. */
          r.trend + (r.isPR ? (r.prStale ? " PR (stale)" : " PR") : ""),
          r.bestReps + r.unit + " / " + r.barApplied + r.unit,
          r.verdict.code
        ]);
      });
    });
    sections.push({ heading: "BY EXERCISE", type: "table",
      cols: ["EXERCISE", "N", "TOP LOAD", "DELTA", "TREND", "BEST/TARGET", "VERDICT"],
      rows: exRows });
    sections.push({ heading: "EXERCISE VERDICTS", type: "notes",
      rows: res.exercises.map(function (r) { return r.name + " - " + r.verdict.text; }) });

    /* ESTIMATED ONE-REP MAX */
    if (res.oneRm && res.oneRm.length) {
      sections.push({ heading: "ESTIMATED ONE-REP MAX", type: "table",
        cols: ["EXERCISE", "EST MAX", "BEST MAX", "% OF BEST"],
        rows: res.oneRm.map(function (r) {
          return [
            r.name + " (#" + r.id + ")",
            r.estMax == null ? "-" : fmtNum(r.estMax) + " lb",
            r.bestMax == null ? "-" : fmtNum(r.bestMax) + " lb" +
              (r.bestMaxDate ? " (" + r.bestMaxDate + ")" : ""),
            r.pctOfMax == null ? "-" : Math.round(r.pctOfMax) + "%"
          ];
        }) });
      /* WHAT THE CHOSEN METHOD COULD NOT PRICE. A section that lists only
         what it managed to estimate presents a stale figure as current: a
         long set the method refuses drops out, and the table's EST MAX then
         names a session from weeks earlier without saying so. Printed
         BEFORE the flags, because it changes how the flags should be read. */
      var ormRefused = [];
      res.oneRm.forEach(function (r) {
        if (!r.refusedN) return;
        ormRefused.push(r.name + " (#" + r.id + "): " + r.refusedN +
          " session(s) could not be estimated, the most recent on " +
          r.refusedLastDate + ". " + (r.refusedBasis || "") +
          " The figure above is from the last session that COULD be estimated.");
      });
      if (ormRefused.length) {
        sections.push({ heading: "NOT ESTIMATED", type: "notes", rows: ormRefused });
      }
      var ormFlagRows = [];
      res.oneRm.forEach(function (r) {
        (r.flags || []).forEach(function (f) {
          ormFlagRows.push(r.name + ": " + f.text);
        });
      });
      if (ormFlagRows.length) {
        sections.push({ heading: "ONE-REP MAX FLAGS", type: "notes", rows: ormFlagRows });
      }
    }

    /* RECOMMENDATIONS. The capped list first, in severity order, then the
       overflow under a rule -- NUMBERED CONTINUOUSLY, because they are one
       ranked list and restarting at 1 would read as a second, lesser kind of
       finding. A printed retrospective is exactly where the dropped items
       mattered most: ALL TIME generates 50 and the heading used to show 10
       without saying so. Silent when nothing was cut. */
    var recRows = res.recommendations.length
      ? res.recommendations.map(function (r, i) {
          return (i + 1) + ". [" + r.code + "] " + r.text;
        })
      : ["Nothing needs attention in this window - everything is either " +
         "progressing or on schedule."];
    if ((res.recommendationsMore || []).length) {
      /* "BY SEVERITY" ALONE STOPPED BEING TRUE on 2026-11-10. The visible
         list is ranked by severity AND limited to REC_PER_CODE of any one
         code until the others have had a turn, so a reader who trusts the
         old wording would expect the overflow to be uniformly less severe
         than everything above it -- and it is not. Naming both rules is the
         difference between a heading that explains the list and one that
         misdescribes it. */
      recRows.push("--- below the top " + res.recommendations.length +
        " by severity, at most " + res.recommendationsPerCodeCap +
        " per code; " + res.recommendationsMore.length + " more of " +
        res.recommendationsTotal + " ---");
      res.recommendationsMore.forEach(function (r, i) {
        recRows.push((res.recommendations.length + i + 1) + ". [" + r.code +
          "] " + r.text);
      });
    }
    sections.push({ heading: "RECOMMENDATIONS" +
      ((res.recommendationsMore || []).length
        ? " (" + res.recommendationsTotal + ")" : ""),
      type: "notes", rows: recRows });

    if (res.unlogged.length) {
      sections.push({ heading: "PRESCRIBED BUT UNLOGGED", type: "notes",
        rows: res.unlogged.map(function (u) {
          return u.name + " (#" + u.id + ", " + u.group + ")";
        }) });
    }

    sections.push({ heading: "METHOD NOTES", type: "notes", rows: res.notes });

    return { kind: "analysis", title: "PROGRESS ANALYSIS", meta: meta,
             sections: sections, generatedAt: new Date().toISOString() };
  }



  /* ---- the ADD GEAR pick list ------------------------------------------ */
  /* Moved here from fitness_app.html 2026-08-24 so both apps share one copy.
     The HTML app built this from its own GEAR_SEED, which the PWA does not
     have at all -- so the PWA's ADD GEAR form fell back to a brand dropdown
     built from the brands ALREADY in the inventory. On a fresh install that
     list is empty, leaving brand and name free-typed and the type guessed by
     inferGearType's regex.

     That matters because seedDimsFor matches GEAR_DIMS[brand + "|" + name]
     EXACTLY: "X3 Bar|Elite Bar" resolves measured dimensions, "X3|Elite bar"
     resolves nothing. Since 2026-08-21 the starting inventory is EMPTY, so
     every item is typed by someone who has never seen the canonical spelling
     and this stopped being an edge case.

     Why the list is carried here rather than derived:

       - from GEAR_DIMS' keys? They are 31 of the 33 items (Wrist Wraps and
         the Tension Master carry no dimensions, correctly), and they carry no
         TYPE at all.
       - from inferGearType's regex? It disagrees with the curated type on
         RBT|Band Utility Strap, which is an anchor (Greg, 2026-08-03) and
         which the regex calls "other". A type is not cosmetic: a footplate
         left on "other" falls through gearPathDelta's catch-all branch, which
         reads a thickness as an ELEVATION and doubles it.

     GEAR_SEED stays in fitness_app.html -- it is what sync_gear.rb reads to
     regenerate the Rails and C mirrors, and it carries qty/status this list
     does not need. The two are pinned to each other by test_gear_geometry.cjs
     so they cannot drift in silence. */
  var GEAR_CATALOG = [
    { brand: "Clench", items: [
      { name: "Carbon EZ Bar", type: "bar" },
      { name: "Carbon Pro Bar", type: "bar" },
      { name: "Footplate", type: "footplate" },
      { name: "Handles", type: "handle" },
      { name: "Heavy Duty Anchors", type: "anchor" }
    ] },
    { brand: "Harambe", items: [
      { name: "Black Ropes", type: "other" },
      { name: "Blue Ropes", type: "other" },
      { name: "CyberBar", type: "bar" },
      { name: "Cyberplate", type: "footplate" },
      { name: "Foam Block", type: "other" },
      { name: "Handles", type: "handle" },
      { name: "Rods", type: "other" },
      { name: "Split Squat Belt", type: "belt" },
      { name: "T Bar", type: "bar" },
      { name: "Wedges", type: "other" },
      { name: "White Ropes", type: "other" },
      { name: "Yellow Ropes", type: "other" }
    ] },
    { brand: "HeavyDutyBar", items: [
      { name: "Bantam Bar", type: "bar" },
      { name: "Elevators", type: "other" },
      { name: "Qdeck", type: "footplate" },
      { name: "Qlaw Handles", type: "handle" },
      { name: "Swift Bar", type: "bar" },
      { name: "Tension Master", type: "other" },
      { name: "Travel Platform", type: "footplate" },
      { name: "X Straps", type: "other" }
    ] },
    { brand: "RBT", items: [
      { name: "Band Utility Strap", type: "anchor" }
    ] },
    { brand: "Serious Steel", items: [
      { name: "Acacia Training Platform", type: "footplate" },
      { name: "Door Anchor", type: "anchor" },
      { name: "Large Band Guard", type: "other" },
      { name: "Wrist Wraps", type: "other" }
    ] },
    { brand: "X3 Bar", items: [
      { name: "Elite Bar", type: "bar" },
      { name: "Force Bar", type: "bar" },
      { name: "Squat Belt (Medium)", type: "belt" },
      { name: "Steel Ground Plate", type: "footplate" }
    ] }
  ];

  /* Brands sorted, each brand's items sorted, every item carrying its type.
     Free typing still works in both apps: this fills the dropdowns, it does
     not restrict them. */
  function gearCatalog() {
    return GEAR_CATALOG.map(function (g) {
      return { brand: g.brand, items: g.items.map(function (it) {
        return { name: it.name, type: it.type };
      }) };
    });
  }
  /* The catalog entry for one brand|name, or null. Used by both ADD GEAR forms
     to set the type from the catalog rather than from inferGearType's regex.
     The match is EXACT, deliberately: a fuzzy hit here would hand back a type
     for an item whose brand|name will not resolve dimensions anyway. */
  function gearCatalogItem(brand, name) {
    var hit = null;
    GEAR_CATALOG.forEach(function (g) {
      if (g.brand !== brand) return;
      g.items.forEach(function (it) { if (it.name === name) hit = it; });
    });
    return hit ? { name: hit.name, type: hit.type } : null;
  }

  /* ---- gear geometry table -------------------------------------------- */
  /* Moved here from fitness_app.html 2026-07-31 so both apps share one
     copy -- see resolveGearDims below and gearPathDelta above. */
  /* WHO measured this table. Confirmed by Greg 2026-08-27: every entry below
     that says `source: "measured"` is his own tape. Entries that are NOT his
     tape say so individually (see the Blue Ropes). The Cyberplate was on that
     list until 2026-08-28, when he taped both its dimensions and its two roller
     band paths.

     THAT WAS THE LAST ONE. Every footplate in this table now declares ONLY
     measured paths -- the Acacia was the previous holdout and was taped
     2026-08-14. There is therefore NO real plate left that can serve as the
     fixture for "a plate whose band path was never measured must not reach
     MEASURED provenance", and four test blocks that used the Cyberplate for it
     moved to synthetic plates on 2026-08-28. A synthetic fixture is easier to
     let rot than a real one, so each says why it exists.

     Attribution is at the TABLE level, not per entry, and that was a decision
     rather than laziness: the dates inside the entries' comments are
     inconsistent -- several are CORRECTION dates rather than measurement dates,
     and 11 of the 32 entries carry no date at all. Deriving a per-entry date
     from those comments would manufacture exactly the confident-wrong
     provenance finding 9b exists to remove. */
  var GEAR_DIMS_ATTRIBUTION = { by: "Greg", span: "2026-07-30 to 2026-09-25" };

  var GEAR_DIMS = {
    // ---- Harambe ---------------------------------------------------------
    /* hookOffsetIn ON A HARAMBE BAR IS A DEFAULT, NOT A BAR DIMENSION.
       Greg, 2026-09-25: both bars use "the same bushings on the bar the same
       rods and the same ropes", so one rod-and-rope combination gives the SAME
       drop on either -- 3in with a yellow rope, 2.625in with a black one. The
       drop therefore lives on the ROPE (dropIn) and is used whenever a rope is
       logged; this figure only stands in when none is.

       IT IS 3 ON BOTH HARAMBE BARS ON PURPOSE. Two different numbers would
       claim a difference between the bars that does not exist. 3 is the LARGER
       of the two taped drops, so the fallback removes more band path and reads
       the load LIGHT rather than heavy -- the direction this model errs in
       deliberately. It also leaves Greg's 24 logged T Bar exercise-uses exactly
       where they were. The whole spread is 3/8 of an inch, which is why a
       default is acceptable here and a REFUSAL would be out of proportion --
       the X Straps refuse over a range of 3.94 to 26.38in. */
    "Harambe|T Bar":            { lengthIn: 28, hookOffsetIn: 3, hookSide: "opposite",
                                  attachSpanIn: 26, source: "measured", verified: true,
                                  note: "hook offset 3in is the DEFAULT drop from the grip to the rod when no rope is logged: a yellow rope (6in) on a standard rod. A logged rope states its own drop. A shorter rope opens the angle and hangs the rod HIGHER, so the drop falls." },
    /* ADDED 2026-09-25: Greg bought this bar, longer than the T Bar directly
       above. All three figures are his own tape, taken that day.

       hookOffsetIn 2.625 IS WITH BLACK ROPES (5in) ON A STANDARD ROD, and the
       rope is part of the reading rather than noise in it. Greg's correction,
       with a photograph: TWO rope legs run from each rod up to the BUSHING on
       the bar, so rope, rod and bushing form a triangle. A SHORTER rope opens
       the angle and carries the rod HIGHER, which makes the offset SMALLER.
       Two readings exist and they agree with that direction -- black 5in
       gives 2.625in here, yellow 6in gives 3in on the T Bar.

       SO THIS FIELD IS SINGLE-VALUED AND THE QUANTITY IS NOT. The X Straps'
       seriesOptionsIn is the shape this wants: named, measured options chosen
       per exercise. Until that exists, this number describes the combination
       named above and no other. Do not compare it with the T Bar's 3 as
       though both were bar dimensions -- they are two different rigs.

       A DOUBLE SUBTRACTION IS LIVE AND THIS ENTRY DOES NOT CAUSE IT. Each
       rope ALSO carries a seriesIn that gearPathDelta subtracts (5 / 6 / 12.5
       / 29), and those are Harambe's KNOT-TO-TAIL catalog lengths, not drops
       -- as each rope's own note already says. So a bar + rod + yellow rope
       rig removes 3 + 6 = 9in of band path where the real drop is 3in. See
       TODO_open_items.md; not changed here, because zeroing a rope reprices
       every rope rig and that is Greg's call.

       IF THIS FIGURE IS EVER CORRECTED, BUMP GEAR_DIMS_REV. A stored copy
       carrying these figures short-circuits resolveGearDims. */
    "Harambe|CyberBar":         { lengthIn: 35.25, attachSpanIn: 33.5, hookOffsetIn: 3,
                                  source: "measured", verified: true,
                                  note: "hook offset 3in is the DEFAULT drop from the grip to the rod when no rope is logged, and is the SAME as the T Bar because the bushings, rods and ropes are the same. Greg's own 2 5/8in tape of this bar was with BLACK ropes and now lives on that rope as its drop." },
    /* TAPED 2026-08-28 by Greg, at last -- this is the plate that was at his
       son's on 2026-08-14 and could not be measured. Four readings: length 22,
       width 11 3/4, height (thickness) 2, and 7/8 of clearance from the floor
       to the underside.

       THREE OF THE FOUR CONFIRMED THE FIGURES ALREADY HERE, to the exact
       hundredth. Those three came from the vendor's specification, and a tape
       agreeing with a spec is a real result rather than a suspicious one -- a
       moulded plate is made to its drawing. The FOURTH corrects the clearance
       from an estimated 1in to a measured 0.875in.

       THE BAND PATHS WERE TAPED THE SAME DAY, and THIS PLATE HAS ROLLERS --
       the only one in the table that does. Greg's reading, in his own terms:
       the band travel "from when it first touches the roller on one side and
       comes up the other side to where it no longer touches that roller".
       That is exactly `consumedIn`: first contact, under, last contact.
       **LENGTHWISE 20.5, WIDTHWISE 10.625.**

       THOSE FIGURES ARE SHORTER THAN THE PLATE, AND THAT IS THE POINT.
       Every other plate here consumes 1.25in to 3.00in MORE than its own flat
       dimension, because the band wraps a square-ish edge and drops into a
       channel. This plate's band never touches an edge or a channel: it rides
       rollers set inboard of the footprint, so the path is 1.5in SHORTER than
       the length and 1.125in shorter than the width. The two shortfalls agree
       (about 0.6-0.75in of inset per side), which is the internal check that
       the reading is coherent rather than a transposition.

       THE COMPUTED FIGURES WERE BADLY WRONG, by far more than the ~2in bias
       this entry used to warn about: 27.125 -> 20.5 lengthwise, a 6.625in
       overstatement, and 16.875 -> 10.625 widthwise. The arithmetic they came
       from adds `2*thickness + channel` (5.125in here) for edge crossings and a
       channel drop THAT DO NOT EXIST ON A ROLLER PLATE. A shorter consumed path
       leaves MORE reach and therefore LESS stretch, so this plate has been
       pricing HEAVIER than the truth ever since it entered the table.

       NOTHING IN GREG'S HISTORY REPRICES, measured rather than assumed: the
       Cyberplate appears in ZERO of the 48 logged entries in
       rbts_backup_2026-08-28T17-04-42.json. He owns it and has never logged a
       lift on it. (The comment here used to claim "12 of 47 entries"; those 55
       exercise-uses are the ACACIA's. Corrected 2026-08-28.)

       stampPredatesBandPath now returns TRUE for a pre-cutoff Cyberplate rig,
       because the declared path no longer equals `span + 2*thickness +
       channel`. That is CORRECT and is the mechanism working as designed -- the
       price genuinely moved -- and it flags nothing today because there is no
       such entry. `bandSpanIn: 22.25` is kept for exactly that comparison; it
       is not taped and nothing else reads it now that both paths are declared.

       `channelIn: 0.875` is Greg's tape of the floor-to-underside clearance. It
       no longer enters the path arithmetic either, for the same reason. */
    "Harambe|Cyberplate":       { thicknessIn: 2, lengthIn: 22, widthIn: 11.75,
                                  channelIn: 0.875, bandSpanIn: 22.25,
                                  bandPaths: [
                                    { k: "len", l: "UNDER - LENGTHWISE", consumedIn: 20.5,   source: "measured" },
                                    { k: "wid", l: "UNDER - WIDTHWISE",  consumedIn: 10.625, source: "measured" }
                                  ],
                                  source: "measured", verified: true },
    /* CORRECTED 2026-07-31, and the correction is large. This read seriesIn 7.75
       from 2026-07-30 to 2026-07-31 because 7 3/4in is the OVERALL LENGTH OF THE
       HANDLE, not the load-bearing series length — Greg's own words: "Originally
       misunderstood. Series length 7 3/4in is the length of the handle itself."
       The band bears about 1.5in from where the hand does.
       Consequence: the model was crediting 6.25in of series length per side that
       does not exist, so it UNDERSTATED stretch and therefore understated load on
       every handle setup. Entries logged in that window keep their stamped effLb
       (stampLoad freezes it at save time, deliberately) — they are not silently
       rewritten, but they are low by that amount. */
    "Harambe|Handles":          { seriesIn: 1.5, gripDiaIn: 1.25, source: "measured", verified: true,
                                  note: "1 1/2in series (band bearing point to grip). The 7 3/4in figure carried until 2026-07-31 was the handle's overall length — a different measurement entirely." },
    /* Rods contribute ZERO to the path on their own, deliberately.
       A rod and a rope NEST rather than add: Greg measured a standard 6" rod with
       a 5" black rope and the assembly's series length is 2 3/4", not 11". Summing
       them would overstate the shortening by roughly 4x and make every load
       derived from that setup wrong in the confident direction. Until more
       rod+rope combinations are measured, the ROPE carries the series length and
       the rod carries none. gearChange still reports that the setup changed, so
       nothing is silently ignored.
       ASSERTED in test_gear_geometry.cjs — do not "fix" this by adding 6. */
    "Harambe|Rods":             { lengthIn: 6, seriesIn: 0, nonAdditive: true,
                                  source: "measured", verified: true,
                                  note: "standard rod 6in, travel rod 4in, both stainless. Series length is EMERGENT, not additive: 6in rod + 5in black rope measures 2.75in, not 11in -- and the 2.625in Greg taped on 2026-09-25 is that same emergent drop with a BLACK rope, which is why it lives on the BAR as hookOffsetIn. The drop moves with the rope: see the rope block below. Contributes 0 until more combinations are measured." },
    /* Harambe ropes are colour-coded by length (Greg, 2026-07-30):
       Black 5", Yellow 6", White 12.5", Blue 29". THESE ARE HARAMBE'S OWN
       KNOT-TO-TAIL FIGURES (Greg, 2026-09-25) -- a contour length, not a drop.
       NONE of them is additive with a rod -- see the Rods entry.

       HOW THE ASSEMBLY ACTUALLY HANGS (Greg, 2026-09-25, with a photograph):
       TWO rope legs run from each rod up to the BUSHING on the bar, so rope,
       rod and bushing form a triangle. The rope length therefore sets an
       ANGLE, and the thing the load model cares about -- how far the rod
       hangs below the bar -- FALLS as the rope gets SHORTER, because a short
       rope opens the angle out. Two drops are taped: black 5in -> 2.625in,
       yellow 6in -> 3in. Both live on a BAR, as hookOffsetIn.

       WHICH MEANS THE seriesIn BELOW IS SUBTRACTED TWICE ON A BAR RIG. Each
       note already says the figure is not a vertical drop; gearPathDelta
       subtracts it as an inline length all the same, on top of the bar's own
       hookOffsetIn. A bar + rod + yellow rope removes 9in of band path where
       the real drop is 3in, which reads the load LOW. Recorded in
       TODO_open_items.md and NOT changed here: it reprices every rope rig.

       DO NOT BUILD A DROP TABLE PER ROPE-AND-ROD COMBINATION. Greg ruled that
       out on 2026-09-25 and gave three reasons, each of which is on its own
       enough: the SPACERS (below); he can MAKE A ROPE OF ANY LENGTH; and the
       same rope hangs off three different things. The space is CONTINUOUS, so
       the X Straps' seven stamped positions are the wrong shape for it -- the
       right shape is ONE TYPED NUMBER per exercise, refusing when it is blank
       the way an unset X Strap position already refuses.

       THE SPACERS (Greg, 2026-09-25, with a photograph). All are 1/2in thick.
       They clip onto the rope AT THE KNOTS, TWO PER KNOT, so FOUR is the most
       any one rope can carry. Harambe states each one raises the band's
       PRE-TENSION by about 5%, so a full stack is roughly 20%. NOTHING in this
       model reads that 5%, and nothing should: a spacer takes up rope, which
       closes the triangle and moves the DROP, and a typed drop measured with
       the spacers fitted captures the whole effect exactly. A percentage bolted
       on beside a geometric model would be a second, disagreeing account of one
       fact -- the failure this file already records under gearPathDeltaIn.

       WHERE A ROPE IS ACTUALLY USED (Greg, 2026-09-25): with a Harambe BAR,
       with HANDLES, or off a BELT -- never on its own. The belt case is
       already safe, because the belt path never calls gearPathDelta. The
       HANDLE case carries the same defect as the bar case and has no
       hookOffsetIn to hold the drop: a handle + rod + black rope removes
       1.5 + 5 = 6.5in where the real assembly drop is nearer 4. The belt need
       not be a Harambe one; Vector Athletics makes a compatible one, which
       Greg does not own. */
    "Harambe|Black Ropes":      { seriesIn: 5, dropOnBar: true, dropIn: 2.625, source: "measured", verified: true,
                                  note: "set of 4, 5in. Adjusted with stackable 1/2in spacers, two per knot, four at most. NOT additive with a rod. Working length is always LESS than the rated figure and is EMERGENT, not fixed: the rope comes off the ends of a ROD, and rods come in different lengths. It also hangs in the DIRECTION OF THE PULL, not straight down. So this number is NOT a vertical drop and must never be subtracted from a belt landmark -- see beltAttachDerived (Greg, 2026-08-10)." },
    "Harambe|Yellow Ropes":     { seriesIn: 6, dropOnBar: true, dropIn: 3, source: "measured", verified: true,
                                  note: "set of 4, 6in. NOT additive with a rod. Working length is always LESS than the rated figure and is EMERGENT, not fixed: the rope comes off the ends of a ROD, and rods come in different lengths. It also hangs in the DIRECTION OF THE PULL, not straight down. So this number is NOT a vertical drop and must never be subtracted from a belt landmark -- see beltAttachDerived (Greg, 2026-08-10)." },
    "Harambe|Blue Ropes":       { seriesIn: 29, dropOnBar: true,
                                  /* NOT OWNED YET -- seeded inbound so the figure is
                                     ready when it arrives. Nobody has held these, so
                                     nobody taped them (finding 9c, 2026-08-27). Greg
                                     does not have this item in his inventory, so this
                                     correction is invisible to him until the set
                                     arrives. */
                                  source: "estimated", verified: false,
                                  note: "29in. NOT MEASURED and NOT OWNED YET — seeded inbound so the figure is ready when it arrives. Working length is always LESS than the rated figure and is EMERGENT, not fixed: the rope comes off the ends of a ROD, and rods come in different lengths. It also hangs in the DIRECTION OF THE PULL, not straight down. So this number is NOT a vertical drop and must never be subtracted from a belt landmark -- see beltAttachDerived (Greg, 2026-08-10)." },
    "Harambe|White Ropes":      { seriesIn: 12.5, dropOnBar: true, source: "measured", verified: true,
                                  note: "set of 4, 12.5in. Adjusted with stackable 1/2in spacers, two per knot, four at most. NOT additive with a rod. Working length is always LESS than the rated figure and is EMERGENT, not fixed: the rope comes off the ends of a ROD, and rods come in different lengths. It also hangs in the DIRECTION OF THE PULL, not straight down. So this number is NOT a vertical drop and must never be subtracted from a belt landmark -- see beltAttachDerived (Greg, 2026-08-10)." },
    "Harambe|Split Squat Belt": { source: "measured", verified: true,
                                  note: "no dimension is an input to load: the band's attachment is modelled by beltReach/beltStretch. seriesIn 40in (removed 2026-08-02) was the WAIST CIRCUMFERENCE and reported 0 lb on every belt lift." },
    "Harambe|Wedges":           { thicknessIn: 1.375, source: "measured", verified: true,
                                  note: "RAMP, not a slab: 2.5in at the high end, 0.25in at the low end, 8.75in of ramp. 1.375 is the mean; used both directions depending on the lift." },
    /* The measurements are real and stay; the FLAG is what keeps them out of
       the band path. Greg, 2026-08-01: the Foam Block has nothing to do with
       any exercise at all and must never figure in any calculation of any
       kind -- it is somewhere to rest a bar while setting up. Without the flag
       its 6in thickness fell through to the `other` branch below and was read
       as an ELEVATION, adding +12in of band path to any exercise it was logged
       against. ASSERTED in test_gear_geometry.cjs. */
    "Harambe|Foam Block":       { thicknessIn: 6, lengthIn: 9, widthIn: 3.5,
                                  neverInPath: true,
                                  source: "measured", verified: true,
                                  note: "a place to rest a bar during setup — not in the load path" },
    // ---- X3 Bar ----------------------------------------------------------
    "X3 Bar|Steel Ground Plate":{ thicknessIn: 1, lengthIn: 19.25, widthIn: 9.875,
                                  channelIn: 0.875, bandSpanIn: 19.75,
                                  /* THE ONLY LENGTH-LOCKED PLATE. Greg, 2026-08-14:
                                     "the X3 footplate can only travel lengthwise but
                                     that's the only footplate with that limitation."
                                     Declaring one path is the whole enforcement -- the
                                     picker offers what the plate declares, so no flag and
                                     no branch is needed and a widthwise X3 rig is not
                                     offerable. */
                                  bandPaths: [
                                    { k: "len", l: "UNDER - LENGTHWISE", consumedIn: 20.5, source: "measured" }
                                  ],
                                  source: "measured", verified: true },
    "X3 Bar|Elite Bar":         { lengthIn: 21.5, hookOffsetIn: 1.875, hookSide: "opposite",
                                  attachSpanIn: 20.375, source: "measured", verified: true },
    "X3 Bar|Force Bar":         { lengthIn: 22.375, hookOffsetIn: 1.75, hookSide: "opposite",
                                  attachSpanIn: 20.375, source: "measured", verified: true },
    "X3 Bar|Squat Belt (Medium)": { source: "measured", verified: true,
                                  note: "as the Harambe belt: no dimension is an input to load. A strap-and-hook hangs below this belt and a bar sits on the hooks, so the band never touches the belt at all." },
    // ---- Clench ----------------------------------------------------------
    "Clench|Carbon Pro Bar":    { lengthIn: 26, hookOffsetIn: 3.25, hookSide: "opposite",
                                  attachSpanIn: 25, source: "measured", verified: true },
    "Clench|Carbon EZ Bar":     { lengthIn: 34.25, hookOffsetIn: 3, hookSide: "opposite",
                                  attachSpanIn: 33.25, source: "measured", verified: true },
    "Clench|Footplate":         { thicknessIn: 1.5, lengthIn: 23.875, widthIn: 14.875,
                                  channelIn: 0.5, bandSpanIn: 24.25,
                                  /* Four bottom channels (4in x 1/2in) and FOUR OUTER
                                     SLOTS, one per side, so the band need not wrap the
                                     plate at all. `len_near` is the path Greg's 2026-08-11
                                     and 2026-08-14 RDLs actually used: down the outer face,
                                     about an inch under, back up through the near slot.
                                     Without it a 20in band folded (a 19.75in loop) cannot
                                     wrap this plate's 24.25in span by ANY orientation, and
                                     beltReach correctly returned null -- which is what made
                                     that exercise unloggable.
                                     The near-slot figure is the same 2.75in on the long and
                                     the short sides (Greg, measured 2026-08-14). */
                                  bandPaths: [
                                    { k: "len",       l: "UNDER - LENGTHWISE",                consumedIn: 25.625, source: "measured" },
                                    { k: "len_far",   l: "LENGTHWISE, TO THE FAR SLOT",       consumedIn: 23.5,   source: "measured" },
                                    { k: "len_slots", l: "LENGTHWISE, SLOT TO SLOT",          consumedIn: 21.375, source: "measured" },
                                    { k: "len_near",  l: "LENGTHWISE, EDGE TO THE NEAR SLOT", consumedIn: 2.75,   source: "measured" },
                                    { k: "wid",       l: "UNDER - WIDTHWISE",                 consumedIn: 16.75,  source: "measured" },
                                    { k: "wid_far",   l: "WIDTHWISE, TO THE FAR SLOT",        consumedIn: 14.75,  source: "measured" },
                                    { k: "wid_slots", l: "WIDTHWISE, SLOT TO SLOT",           consumedIn: 12.75,  source: "measured" },
                                    { k: "wid_near",  l: "WIDTHWISE, EDGE TO THE NEAR SLOT",  consumedIn: 2.75,   source: "measured" }
                                  ],
                                  source: "measured", verified: true },
    "Clench|Handles":           { seriesIn: 1.5, gripDiaIn: 1.25, source: "measured", verified: true,
                                  note: "measured 2026-07-31. Was an unmeasured 5.5in estimate — the estimate was ~3.7x too long, in the direction that understates load." },
    "Clench|Heavy Duty Anchors":{ seriesIn: 10, source: "measured", verified: true,
                                  note: "measured 2026-07-31 at 10in, which is what the estimate happened to say. Mounted at any height; Greg: \"basically the same as the RBT Band Utility Strap — tied to anything as an anchor point\"." },
    // ---- Serious Steel ---------------------------------------------------
    /* bandSpanIn REMOVED 2026-07-31. It read 20.5 under source:"measured",
       verified:true — but the worksheet's span field for this platform is blank,
       and always has been. 20.5 was interpolated from the other platforms (each
       spans a little more than its long dimension) and then stamped as Greg's
       tape. A vendor spec is not a measurement of this unit, and neither is an
       interpolation. The field is optional and falls back cleanly when absent;
       re-add it if and when the platform is actually measured. */
    "Serious Steel|Acacia Training Platform": { thicknessIn: 2.125, lengthIn: 20, widthIn: 11.75,
                                  channelIn: 1.125,
                                  /* ONE slot. The vendor sheet's 6in slot LENGTH is band-WIDTH
                                     capacity -- how wide a band fits through -- not a
                                     position and not a path length. The same applies to the
                                     slot lengths published for all three Serious Steel
                                     plates; none is a path length and none should be read
                                     as one.

                                     THIS BLOCK USED TO END with "the whole-plate paths are
                                     still COMPUTED/DERIVED ... the weakest in the table".
                                     That was true until 2026-08-14 and was left in place
                                     after Greg's tape superseded it, so the entry carried
                                     two comments contradicting each other. On 2026-08-27 it
                                     sent a session looking for measurements that were
                                     already here, and telling Greg they were missing.
                                     Deleted. The block below is the current truth. When a
                                     measurement lands, DELETE the comment it replaces --
                                     a stale caveat reads exactly like a live one. */
                                  /* ALL FOUR MEASURED 2026-08-14 (Greg's tape). This plate
                                     was the last one carrying computed/derived figures, and
                                     it was the weakest in the table: its bandSpanIn was
                                     removed on 2026-07-31 for having been an interpolation
                                     stamped as tape, so its widthwise fallback was bare
                                     widthIn with no edge delta to add.

                                     The slot sits OFF-CENTRE, which is why the two widthwise
                                     partial wraps are so different: 12.5in from the wide side
                                     and 2.875in from the short side. 12.5 + 2.875 exceeds the
                                     full 14.75 widthwise wrap because each partial path also
                                     goes around the slot lip.

                                     CORRECTED at the same time: 2.875 was labelled
                                     `len_near` "EDGE TO THE NEAR SLOT" from the 2026-08-14
                                     spec, i.e. LENGTHWISE. Greg's measurements that day place
                                     it WIDTHWISE from the short side to the hole. The figure
                                     never changed; the key and the label did. */
                                  bandPaths: [
                                    { k: "len",      l: "UNDER - LENGTHWISE",              consumedIn: 23,    source: "measured" },
                                    { k: "wid",      l: "UNDER - WIDTHWISE",               consumedIn: 14.75, source: "measured" },
                                    { k: "wid_far",  l: "WIDTHWISE, WIDE SIDE TO THE HOLE", consumedIn: 12.5,  source: "measured" },
                                    { k: "wid_near", l: "WIDTHWISE, SHORT SIDE TO THE HOLE", consumedIn: 2.875, source: "measured" }
                                  ],
                                  source: "measured", verified: true },
    "Serious Steel|Door Anchor":{ seriesIn: 5.5, doorThicknessIn: 1.5, source: "measured", verified: true,
                                  note: "measured 2026-07-31 at 5 1/2in — the unmeasured estimate said 10in, nearly double. Mounts on a 1 1/2in door; Greg uses it anywhere from 2in to 80in off the floor." },
    "Serious Steel|Large Band Guard": { lengthIn: 24, source: "measured", verified: true,
                                  note: "slides freely, so it does not shorten the stretching section; placed around the band against abrasive surfaces" },
    // ---- HeavyDutyBar ----------------------------------------------------
    "HeavyDutyBar|Swift Bar":   { lengthIn: 23.75, hookOffsetIn: 2.375, hookSide: "opposite",
                                  attachSpanIn: 21.5, source: "measured", verified: true },
    "HeavyDutyBar|Bantam Bar":  { lengthIn: 27.75, hookOffsetIn: 2.375, hookSide: "opposite",
                                  attachSpanIn: 26, source: "measured", verified: true },
    "HeavyDutyBar|Qlaw Handles":{ seriesIn: 1.75, gripDiaIn: 1.125, source: "measured", verified: true,
                                  note: "measured 2026-07-31. Was an unmeasured 5.5in estimate." },
    "HeavyDutyBar|Qdeck":       { thicknessIn: 2, lengthIn: 24, widthIn: 12.5,
                                  channelIn: 0.75, bandSpanIn: 24.125,
                                  /* The centre hole exists to shorten the band with the
                                     Tension Master and elevators, and Greg's ruling
                                     2026-08-14 is that it is used LENGTHWISE ONLY -- hence
                                     no `wid_hole`. The hole measures 2 3/8in across at the
                                     centre; that is a band-width capacity note, not an
                                     input, and nothing reads it. */
                                  bandPaths: [
                                    { k: "len",      l: "UNDER - LENGTHWISE",                 consumedIn: 27,      source: "measured" },
                                    { k: "len_hole", l: "LENGTHWISE, THROUGH THE CENTRE HOLE", consumedIn: 13.5,   source: "measured" },
                                    { k: "wid",      l: "UNDER - WIDTHWISE",                  consumedIn: 15.3125, source: "measured" }
                                  ],
                                  source: "measured", verified: true },
    "HeavyDutyBar|Travel Platform": { thicknessIn: 1.625, lengthIn: 19.75, widthIn: 11.1875,
                                  channelIn: 0.875, bandSpanIn: 20,
                                  bandPaths: [
                                    { k: "len", l: "UNDER - LENGTHWISE", consumedIn: 21.75,  source: "measured" },
                                    { k: "wid", l: "UNDER - WIDTHWISE",  consumedIn: 13.375, source: "measured" }
                                  ],
                                  source: "measured", verified: true },
    /* ADJUSTABLE. A pair, 76cm overall, a hook at one end and SEVEN numbered
       positions stamped on the strap. Which position you hook is a CHOICE, so
       there is deliberately no plain `seriesIn`: one representative value
       would be confidently wrong for six of the seven positions, and wrong in
       the direction that understates stretch and so understates load.

       ALL THREE ARRAYS ARE INDEXED BY STAMPED POSITION, and `gearOpeningOptions`
       numbers them `i + 1` -- so the array ORDER *is* the numbering printed on
       the strap, and reversing it relabels every button in both pickers.
       **#1 is the opening FURTHEST from the hook: the LONGEST inline length,
       67cm.** Greg confirmed the direction 2026-08-10 with the strap in his
       hands. The 2026-08-03 handoff took his seven readings correctly and then
       numbered them from the wrong end; the arrays were reversed on 2026-08-10
       and the readings themselves are unchanged.

       `openingsFromTopCm` is Greg's raw tape reading at each stamp and
       `seriesOptionsCm[i]` is exactly `76 - openingsFromTopCm[i]`. The gaps
       are 11/9/9/9/9/10, NOT the even 9 they nearly are -- the measurements
       were KEPT rather than normalised, and test_adjustable_gear.cjs pins
       that so nobody tidies them later.

       HeavyDutyBar is a Netherlands metric vendor, so cm is the measured
       truth and inches are the conversion, same posture as the bands' resKg.

       NOT additive with a rope or a handle in series. Nothing has measured a
       strap+rope assembly, and the Harambe rods precedent (6in rod + 5in rope
       measures 2.75in, not 11in) says an assumed sum would overstate the
       shortening badly. Greg's ruling 2026-08-07: record what was measured,
       refuse to invent the rest. */
    "HeavyDutyBar|X Straps":    { overallCm: 76,
                                  openingsFromTopCm: [9, 19, 28, 37, 46, 55, 66],
                                  seriesOptionsCm: [67, 57, 48, 39, 30, 21, 10],
                                  seriesOptionsIn: [26.38, 22.44, 18.90, 15.35, 11.81, 8.27, 3.94],
                                  source: "measured", verified: true,
                                  note: "a pair; 7 stamped positions, #1 FURTHEST from the hook and the LONGEST (67cm inline), #7 nearest the hook and the shortest (10cm). Inline length = 76cm - opening. Usable with the belt, a bar, handles or a footplate, and in combination. NOT additive with a rope or handle -- no combination has been measured." },
    "HeavyDutyBar|Elevators":   { thicknessIn: 0.4375, source: "measured", verified: true,
                                  maxStackIn: 4,
                                  note: "7/16in each, NOT the 2in that was estimated — the panel's '+18% for a 2in elevator' does not apply to these. Used on top of the Qdeck. They stack, but Greg caps a stack at 4in total (that is a limit, not the height of two)." },
    // ---- RBT -------------------------------------------------------------
    "RBT|Band Utility Strap":   { seriesIn: 10, source: "measured", verified: true,
                                  note: "10in fully extended, 5in at the shortest usable setting; all four identical. Functions as an anchor." },
  };

  var GEAR_DIM_FIELDS = [
    { k:"thicknessIn",  l:"Thickness",    hint:"floor to standing surface", types:["footplate","other"] },
    { k:"channelIn",    l:"Channel depth",hint:"if the band runs in a slot", types:["footplate"] },
    { k:"lengthIn",     l:"Length",       hint:"overall",                   types:["bar","footplate","other"] },
    { k:"widthIn",      l:"Width",        hint:"",                          types:["footplate","other"] },
    { k:"hookOffsetIn", l:"Hook offset",  hint:"grip axis to band bearing surface", types:["bar"] },
    { k:"attachSpanIn", l:"Attach span",  hint:"between the two band points",types:["bar"] },
    { k:"seriesIn",     l:"Series length",hint:"band bearing point to your grip", types:["handle","anchor","other"] },
    { k:"benchPadHeightIn", l:"Bench pad height", hint:"floor to the top of the pad", types:["bench"] },
    /* HOW MANY POSITIONS THE BACK PAD HAS. Added 2026-11-19 with the BENCH
       RUNG feature.

       A PROPERTY OF THE HARDWARE, which is why it sits here and not on the
       profile beside the taped band runs. Greg's Yoleo has eight; a bench Mike
       or Daniel buys has however many it has. Greg, 2026-11-19: "i may get a
       different bench in the future (or Mike or Daniel may) and it's rungs and
       measurements will differ."

       IT IS NOT A LOAD INPUT. Nothing in effectiveLoad reads it. It bounds the
       BENCH RUNG row and guards the stored rung, and that is all.

       THE TAPED BAND RUNS STAY ON THE PROFILE (benchTravelOptionsIn) and must
       not be moved here: each one is a bench PLUS a footplate band path PLUS a
       bar PLUS a body, and only the profile holds all four. Moving them onto
       the item would repeat the 2026-09-25 misfiling, where two ROPE readings
       sat on two BARS because the hardware looked like the obvious home. */
    { k:"benchRungs", l:"Number of settings", hint:"how many positions the back pad has", types:["bench"] },
  ];
  /* Bumped 2026-08-10. A stored `dims` copy carrying an older rev is discarded
     in favour of a fresh table lookup, so this string is the ONLY way a table
     correction reaches an inventory that already exists in a browser. Both of
     2026-08-07's corrections were made WITHOUT bumping it and therefore reached
     nobody: `Harambe|Foam Block`'s `neverInPath` (so the block was still adding
     +12in of band path to every exercise it was logged against) and the X
     Straps' seven positions. Adding or correcting a GEAR_DIMS entry means
     bumping this. */
  /* Bumped 2026-08-14 for the band-path table. A stored `dims` copy carrying
     an older rev is discarded in favour of a fresh table lookup, which is how
     the new bandPaths arrays actually reach an existing inventory. The
     2026-08-07 lesson: a table correction without a rev bump reaches nobody,
     and every footplate in Greg's inventory carries a stored dims copy that
     would otherwise win. */
  var GEAR_DIMS_REV = "2026-09-25-rope-drop-r5";

  /* Shallow copy. rbts_reports.js uses no Object.assign anywhere and that is
     deliberate -- keep it that way. */
  function assign(a, b) {
    var out = {}, k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) out[k] = b[k];
    return out;
  }

  function gearDimFieldsFor(type) {
    return GEAR_DIM_FIELDS.filter(function (f) {
      return f.types.indexOf(type || "other") >= 0;
    });
  }

  function seedDimsFor(brand, name) {
    var d = GEAR_DIMS[brand + "|" + name];
    if (!d) return { source: "estimated", verified: false, seedRev: GEAR_DIMS_REV };
    var out = assign(d, {});
    out.verified = (d.source === "measured" && d.verified === true);
    out.seedRev = GEAR_DIMS_REV;
    /* This figure came from the shared table, not from a tape held on THIS
       device. It rides into stored dims, so a stored copy stays distinguishable
       from a typed one -- which is the whole of finding 9b. */
    out.fromCatalog = true;
    return out;
  }

  /* Does this item resolve to any real dimension figure?

     THROUGH resolveGearDims, not `it.dims` (fixed 2026-08-07). Both apps
     carried their own copy reading the raw field, so a hand-added item whose
     brand|name matches a table key showed NO DIMS in the GEAR tab while the
     engine cheerfully resolved real dimensions off that same key and priced
     loads with them. Exactly the divergence class that got gearPathDeltaIn
     deleted: a second reader of the same fact, disagreeing in silence.

     An adjustable item counts, even with no scalar field of its own -- seven
     stamped positions ARE its dimensions. */
  function gearHasDims(it) {
    if (!it) return false;
    var d = resolveGearDims(it);
    if (!d) return false;
    if (Array.isArray(d.seriesOptionsIn) && d.seriesOptionsIn.length) return true;
    return GEAR_DIM_FIELDS.some(function (f) { return typeof d[f.k] === "number"; });
  }

  /* The badge tier. `catalog` and `computed` were added 2026-08-27 (finding 9b)
     so a figure that reached this device through the shared table stops
     presenting itself as a measurement taken here. */
  function gearDimSource(it) {
    if (!it || !gearHasDims(it)) return "none";
    var d = resolveGearDims(it);
    /* Typed on THIS device wins first: a partly-edited item still carries the
       catalog marker on the fields the user did not touch, and their own number
       is a measurement by definition. */
    if ((Array.isArray(d.userEditedKeys) && d.userEditedKeys.length) || d.userEdited) {
      return "measured";
    }
    if (d.fromCatalog) {
      if (d.source === "measured" && d.verified === true) return "measured";
      if (d.source === "computed" || d.source === "derived") return "computed";
      return "catalog";
    }
    if (d.verified) return "measured";
    return d.source || "estimated";
  }

  /* Who taped the figures this item is showing, when they came from the shared
     table. null for a number typed here (it is the user's own), for anything
     the table did not supply, and for an entry that is not a measurement.

     This is finding 9b: seedDimsFor matches GEAR_DIMS[brand + "|" + name], so a
     different person who adds "X3 Bar|Elite Bar" inherited Greg's tape as their
     own verified dims and the GEAR tab read MEASURED. That lookup is the
     DESIGNED path -- the ADD GEAR catalog exists so a new user resolves real
     figures instead of NO DIMS -- so the fix names the tape rather than hiding
     it. */
  function gearDimAttribution(it) {
    if (!it || !gearHasDims(it)) return null;
    var d = resolveGearDims(it);
    if ((Array.isArray(d.userEditedKeys) && d.userEditedKeys.length) || d.userEdited) {
      return null;
    }
    if (!d.fromCatalog) return null;
    if (d.source !== "measured" || d.verified !== true) return null;
    if (d.measuredBy === null) return null;
    return { by: GEAR_DIMS_ATTRIBUTION.by, span: GEAR_DIMS_ATTRIBUTION.span };
  }

  /* THE resolution order, shared by both apps.
       1. userEditedKeys  -> the fields the user actually typed win, and ONLY
                             those; every other field re-resolves from the
                             table below on every read
       2. userEdited      -> LEGACY, no key list: the whole stored object wins
       3. current seedRev -> the stored copy is up to date, use it
       4. table lookup    -> by brand|name. THIS is what makes the PWA work:
                             it deliberately never seeds gear (multi-user - no
                             one inherits anyone else's inventory), so its items
                             arrive from Firestore with no dims at all.
       5. nothing         -> an unverified estimate; contributes 0 to the path
                             and leaves the load at RATED. Never throws, never
                             invents a number.

     Step 1 is the 2026-08-07 fix for final-review finding 4. `userEdited: true`
     was stamped on the whole RESOLVED object -- a snapshot of that day's table
     the user never typed -- and this function then returned that snapshot
     forever regardless of seedRev. Editing any one field therefore opted the
     item out of every future table correction silently: anyone who had touched
     a belt field before the belt fix would never have received it.

     Step 2 has to stay, and it is not dead weight. Inventories stored before
     this change carry a bare `userEdited: true` with no key list, and those
     numbers are real measurements. Re-resolving them per-field would mean
     deciding on the user's behalf which of their own values to discard, which
     is the data loss this finding is about, through the other door. There is
     no migration; legacy items simply keep the old rule until they are next
     edited, at which point they gain a key list naturally. */
  /* CONTRACT: this ALWAYS returns an object, on every path, including a null
     item and an item the table has never heard of. Five call sites carried a
     `|| {}` that could not fire; they were removed on 2026-08-27 (review
     finding 12) and this contract is what makes that safe. A behavioural pin
     lives in test_gear_geometry.cjs -- if you add a return that can be falsy,
     that test fails and the five callers need their guards back. */
  function resolveGearDims(it) {
    if (!it) return { source: "estimated", verified: false };
    var d = it.dims;
    if (d && Array.isArray(d.userEditedKeys)) {
      var base = assign(seedDimsFor(it.brand, it.name), {});
      d.userEditedKeys.forEach(function (k) {
        if (Object.prototype.hasOwnProperty.call(d, k)) base[k] = d[k];
        else delete base[k];
      });
      /* A pinned field is something the user measured, so the object says so.
         With every pin cleared there is nothing left that anyone measured, and
         the table's own provenance is the honest answer. */
      if (d.userEditedKeys.length) {
        base.source = "measured"; base.verified = true;
      }
      base.userEdited = true;
      base.userEditedKeys = d.userEditedKeys.slice();
      return base;
    }
    if (d && d.userEdited) return d;
    /* A stored copy at the current rev wins -- but ONLY if it actually carries
       a figure. `seedDimsFor` stamps an item the table has never heard of with
       a bare {source:"estimated", verified:false, seedRev}, and that stub says
       nothing about the item; letting it outrank a table entry that has real
       dimensions is how the X Straps' seven stamped positions stayed invisible
       to the one person who owns them. He added the item on 2026-08-03, before
       the table knew the straps existed; the table learned on 2026-08-07; his
       empty stub kept winning, so gearHasAdjustable stayed false and the
       OPENING row never rendered in either app.

       Falling through costs nothing when the table is also silent -- the
       lookup returns an equivalent stub -- and this is deliberately NOT a
       substitute for a GEAR_DIMS_REV bump: a stored copy that carries real
       figures still wins here, and only the rev refreshes those. */
    if (d && d.seedRev === GEAR_DIMS_REV && dimsCarryFigures(d)) return d;
    return seedDimsFor(it.brand, it.name);
  }

  /* Does this dims object state any actual DIMENSION? Numbers and non-empty
     arrays are figures; `source`, `note`, `seedRev`, `hookSide`, `verified`
     and the boolean flags are bookkeeping about figures that may not be there.
     Deliberately broader than GEAR_DIM_FIELDS, which lists only the fields the
     GEAR tab offers an input for -- bandSpanIn, gripDiaIn and overallCm are
     real measurements that no editor exposes. */
  function dimsCarryFigures(d) {
    if (!d) return false;
    for (var k in d) {
      if (!Object.prototype.hasOwnProperty.call(d, k)) continue;
      if (k === "seedRev") continue;
      if (typeof d[k] === "number") return true;
      if (Array.isArray(d[k]) && d[k].length) return true;
    }
    return false;
  }

  /* A value the user types IS the measurement -- shared by both apps'
     GearDims.setField so the provenance rule (source/verified/userEdited all
     set together) is enforced in exactly one place and can be unit-tested
     without a DOM. Never mutates `dims`; always returns a new object.

       dims -- the current RESOLVED dims object (whatever the caller already
               computed, e.g. via resolveGearDims).
       key  -- the field being edited, e.g. "thicknessIn".
       raw  -- the raw string from the input element.

     raw === "" means the field was cleared: the key is DELETED (never stored
     as undefined/NaN), and clearing still counts as an edit -- the user
     telling the app "this number is wrong" is itself information, so the
     provenance flags are still stamped. Clearing also UNPINS the field, which
     is what makes CLAUDE.md's documented escape hatch ("clear the field in the
     GEAR tab to fall back to the table") actually work; it never did while
     pinning was wholesale. To say "my unit genuinely has no channel", type 0 --
     zero is a legitimate dimension (Harambe|Rods carries seriesIn: 0).

     A non-empty raw that is not a finite number is REJECTED: the edit is
     not applied, and the input's contents come back unchanged (still a new
     object, still no mutation, but no provenance flags are stamped either --
     nothing was actually edited). A NEGATIVE number is rejected the same way
     (finding 5): both band editors already refuse <= 0, and a negative length
     stamped source:"measured", verified:true is a physical impossibility
     presented as a measurement. Zero stays accepted.

     `userEditedKeys` is the set of fields the user has actually touched. It is
     what resolveGearDims pins -- see the resolution order above for why the
     whole object must not be. */
  function applyGearDimEdit(dims, key, raw) {
    var d = dims || {};
    var pinned = Array.isArray(d.userEditedKeys) ? d.userEditedKeys.slice() : [];
    function withPin(o, on) {
      var i = pinned.indexOf(key);
      if (on && i < 0) pinned.push(key);
      if (!on && i >= 0) pinned.splice(i, 1);
      o.userEditedKeys = pinned;
      return o;
    }
    if (raw === "") {
      var cleared = assign(d, {});
      delete cleared[key];
      return withPin(
        assign(cleared, { source: "measured", verified: true, userEdited: true }), false);
    }
    var v = Number(raw);
    if (!isFinite(v) || v < 0) return assign(d, {});
    var edited = assign(d, {});
    edited[key] = v;
    return withPin(
      assign(edited, { source: "measured", verified: true, userEdited: true }), true);
  }

  /* ====================================================================
     FOLD-ENCODING MIGRATION  (2026-08-04)
     ====================================================================
     Until the band picker was reworked, DOUBLE x2 expressed "the whole
     stack was folded" by DUPLICATING EVERY BAND ID. `bands` and `doubled`
     are INDEPENDENT AXES (see CLAUDE.md), so that encoding lies about the
     band count and hands the belt path d = 1 for a folded band -- modelling
     one folded loop as two full-length loops side by side.

     DETERMINACY. A list where every distinct id appears EXACTLY twice is
     what DOUBLE x2 produced, so it means "folded". Anything else is left
     ALONE. That matters: three real 2026-06 lists have one id once and
     another twice, which NEITHER control in the app can produce, and
     collapsing them would silently halve a genuine two-band stack. The
     handoff claimed DOUBLE x2 was the only source of duplicate ids in
     app-written data; measuring the log showed it is not.

     The fold is WHOLE-SET, so a segmented set migrates all-or-nothing.

     `entry.load` is NEVER rewritten -- the freeze rule. The single
     permitted write is `.era = "pre-fold"` on an exercise that actually
     changed, so a reader comparing a stamp to its own band list finds an
     explanation instead of a silent contradiction.

     PURE: no DOM, no localStorage, no clock. `cutoffISO` is a PARAMETER,
     and the input log is deep-cloned rather than mutated.

     THE GUARD TRAVELS WITH THE DATA (2026-08-04, final review finding A).
     The callers' localStorage flags record a fact about a DEVICE; what has to
     be recorded is a fact about the LOG. The hole they leave: the reworked
     picker can now enter TWO REAL COPIES of one band, so a user who edits a
     pre-cutoff entry and logs `["b30","b30"]` for real has written an
     exactly-2x list into migration scope. A second device whose own flag is
     unset then reads that entry from Firestore and collapses a genuine
     two-band stack to one folded band, silently, everywhere.

     So every pre-cutoff entry this function examines gains
     `foldMigrated: true` -- INCLUDING ones it did not change, because an
     untouched June entry that later gains a real two-band stack needs the
     same protection -- and any entry already carrying the marker is skipped
     outright. The marker rides through Firestore, through export/import and
     through a device reset. The date cutoff is now belt-and-braces rather
     than load-bearing.

     `touched` is returned alongside `changed` and `skipped` and lists every
     entry modified IN ANY WAY, marker-only included. Callers must persist
     `touched`, not `changed` -- a marker that is computed and not written
     protects nothing. */

  function foldShapeOf(bands) {
    if (!bands || !bands.length) return "empty";
    /* Object.create(null) -- a band id of "constructor", "__proto__" etc
       must never be answered by Object.prototype instead of by this data.
       A user-imported backup's band ids are not validated, so this is a
       real input, not a hypothetical one. */
    var counts = Object.create(null), ids = [], i;
    for (i = 0; i < bands.length; i++) {
      if (counts[bands[i]] == null) { counts[bands[i]] = 0; ids.push(bands[i]); }
      counts[bands[i]]++;
    }
    var anyDup = false, allTwo = true;
    for (i = 0; i < ids.length; i++) {
      if (counts[ids[i]] > 1) anyDup = true;
      if (counts[ids[i]] !== 2) allTwo = false;
    }
    if (!anyDup) return "clean";
    return allTwo ? "allx2" : "mixed";
  }

  function distinctBandIds(bands) {
    /* Same prototype-collision hazard as foldShapeOf above. */
    var seen = Object.create(null), out = [], i;
    for (i = 0; i < bands.length; i++) {
      if (!seen[bands[i]]) { seen[bands[i]] = 1; out.push(bands[i]); }
    }
    return out;
  }

  function migrateFoldEncoding(log, cutoffISO) {
    var changed = [], skipped = [], touched = [];
    if (!log || !log.length) {
      return { log: log || [], changed: changed, skipped: skipped, touched: touched };
    }

    var out;
    try { out = JSON.parse(JSON.stringify(log)); }
    catch (e) { return { log: log, changed: changed, skipped: skipped, touched: touched }; }

    for (var e2 = 0; e2 < out.length; e2++) {
      var entry = out[e2];
      if (!entry) continue;
      /* Out of scope entirely: no marker, no examination. A post-cutoff entry
         is written by the current picker, where an exactly-2x list means two
         real bands and always will. */
      if (!entry.date || entry.date > cutoffISO) continue;
      /* Already guarded by a previous run, on this device or any other. */
      if (entry.foldMigrated === true) continue;

      var exIds = entry.exercises ? Object.keys(entry.exercises) : [];
      for (var x = 0; x < exIds.length; x++) {
        var exId = exIds[x];
        var sets = entry.exercises[exId] || [];
        var exChanged = false;

        for (var s = 0; s < sets.length; s++) {
          var set = sets[s];
          if (!set) continue;
          var segs = Array.isArray(set.segments) ? set.segments : null;
          var lists = segs
            ? segs.map(function (g) { return (g && g.bands) || []; })
            : [set.bands || []];

          var shapes = [], anyDup = false, allOk = true, k;
          for (k = 0; k < lists.length; k++) {
            var sh = foldShapeOf(lists[k]);
            shapes.push(sh);
            if (sh === "allx2" || sh === "mixed") anyDup = true;
            /* "empty" never blocks -- an unused drop segment is not a
               disagreement about the fold. */
            if (sh !== "allx2" && sh !== "empty") allOk = false;
          }
          if (!anyDup) continue;

          if (!allOk) {
            skipped.push({
              date: entry.date, exId: exId, set: s, shapes: shapes.join(","),
              reason: shapes.indexOf("mixed") >= 0
                ? "mixed counts -- not produced by DOUBLE x2, may be a real multi-band stack"
                : "some band lists in this set are not doubled -- the fold is whole-set"
            });
            continue;
          }

          if (segs) {
            for (k = 0; k < segs.length; k++) {
              if (segs[k] && (segs[k].bands || []).length) {
                segs[k].bands = distinctBandIds(segs[k].bands);
              }
            }
          } else {
            set.bands = distinctBandIds(set.bands);
          }
          set.doubled = true;
          exChanged = true;
          changed.push({ date: entry.date, exId: exId, set: s });
        }

        /* Only where a stamp already exists. Never invent a load object.
           A malformed stamp (e.g. a bare number from a corrupted or
           hand-edited backup) is not this function's to repair or discard --
           leave it exactly as it is and move on. Under "use strict",
           writing a property onto a primitive throws, and this migration is
           a single pass over the whole log, so one bad entry must not abort
           every entry after it. */
        if (exChanged && entry.load && entry.load[exId] &&
            typeof entry.load[exId] === "object") {
          entry.load[exId].era = "pre-fold";
        }
      }

      /* Marked whether or not anything changed -- see the header. An entry
         with no `exercises` at all is marked too: it is in scope, and it is
         exactly the entry a later edit could add a real two-band stack to. */
      entry.foldMigrated = true;
      touched.push({ date: entry.date, session: entry.session });
    }
    return { log: out, changed: changed, skipped: skipped, touched: touched };
  }

  /* ---- MERGE IMPORT: whose log is this, and what may it remove --------- */
  /* mergeJSON used to collect every DATE in the incoming file and delete
     every local entry on those dates. Between one person's two devices that
     is a defensible "the file is authoritative for this date". Between two
     people it deletes your own session on every date they trained, and the
     alert only said how many dates were merged.
     Spec: docs/superpowers/specs/2026-08-25-merge-import-owner-design.md */

  /* A person's name, for comparison only. Anything that is not a non-empty
     string normalises to "" -- a number is NOT coerced, because an owner that
     came back from a hand-edited backup as 0 must read as ABSENT rather than
     as a person called "0". */
  function normalizeOwner(v) {
    if (typeof v !== "string") return "";
    return v.replace(/\s+/g, " ").replace(/^ | $/g, "").toLowerCase();
  }

  /* Five verdicts, not two. An ABSENCE can only be flagged -- every backup on
     disk predates this field, including the belt-restamp correction file that
     is still waiting to be imported. A MISMATCH can be refused. */
  function ownerMatches(fileOwner, myOwner) {
    var f = normalizeOwner(fileOwner), m = normalizeOwner(myOwner);
    if (!f && !m) return "unknown-both";
    if (!f) return "unknown-file";
    if (!m) return "unknown-mine";
    return (f === m) ? "match" : "mismatch";
  }

  /* The entry's REAL key. The Firestore document id is `${date}_${session}`,
     so date alone is coarser than the cloud key: a file carrying one session
     deleted every session logged that day. */
  function logEntryKey(e) {
    return String((e && e.date) || "") + " " + String((e && e.session) || "");
  }

  /* Splits and DECIDES NOTHING. Keeping the split separate from the decision
     is what stops "merge" from quietly meaning "replace". */
  function splitLogMerge(local, incoming) {
    var loc = Array.isArray(local) ? local : [];
    var inc = Array.isArray(incoming) ? incoming : [];
    var byKey = {}, i;
    for (i = 0; i < loc.length; i++) byKey[logEntryKey(loc[i])] = loc[i];
    var fresh = [], clashes = [];
    for (i = 0; i < inc.length; i++) {
      var k = logEntryKey(inc[i]);
      if (Object.prototype.hasOwnProperty.call(byKey, k)) {
        clashes.push({ key: k, mine: byKey[k], theirs: inc[i] });
      } else {
        fresh.push(inc[i]);
      }
    }
    return { fresh: fresh, clashes: clashes };
  }

  /* NOTHING IS EVER REMOVED. A replacement is one-for-one on the same key, so
     merged.length can never be less than local.length on either policy. */
  function applyLogMerge(local, incoming, policy) {
    var loc = Array.isArray(local) ? local : [];
    var split = splitLogMerge(loc, incoming);
    var useFile = (policy === "file");
    var replaceBy = {};
    var i;
    if (useFile) {
      for (i = 0; i < split.clashes.length; i++) {
        replaceBy[split.clashes[i].key] = split.clashes[i].theirs;
      }
    }
    var out = [];
    for (i = 0; i < loc.length; i++) {
      var k = logEntryKey(loc[i]);
      out.push(Object.prototype.hasOwnProperty.call(replaceBy, k) ? replaceBy[k] : loc[i]);
    }
    out = out.concat(split.fresh);
    out.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    /* Counted by DISTINCT KEY, not by clash. One incoming file can carry the
       same date+session twice; both are clashes but only ONE entry is written,
       so clashes.length would report "replaced 2" for one session. This whole
       item exists because the old alert said how many dates were merged and
       never said anything was removed -- a merge that overstates what it did
       to the log is that same defect in a smaller coat. */
    var distinct = {}, n = 0;
    for (i = 0; i < split.clashes.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(distinct, split.clashes[i].key)) {
        distinct[split.clashes[i].key] = 1; n++;
      }
    }
    return {
      merged: out,
      added: split.fresh.length,
      replaced: useFile ? n : 0,
      kept: useFile ? 0 : n
    };
  }

  /* ── EX_MOVEMENT ────────────────────────────────────────────────────────
     Greg's rule (2026-08-25): a PUSH moves the band, bar or handle AWAY from
     the body; a PULL moves it TOWARD the body.

     This table holds ONLY the exercises whose movement disagrees with their
     muscle group's day under `push_pull`. It is deliberately small: measured
     against the real catalog, muscle routing is already correct for about 90%
     of 246 exercises, and 81 of them (planks, crunches, dead bugs, isometric
     neck holds, mobility) have no push/pull meaning at all. Tagging all 246
     would invent data for a third of them.

     A curated table rather than a heuristic, on the BELT_EXTENDERS precedent:
     two heuristics were tried there and both were wrong within a day, each
     found by Greg looking at his own gear rather than by any suite. */
  var EX_MOVEMENT = {
    "13":  "pull",   // Band Pullover        (CHEST -> push day)
    "51":  "pull",   // Band Rear Delt Fly   (SHOULDERS -> push day)
    "56":  "pull",   // Band Upright Row     (SHOULDERS -> push day)
    "220": "pull",   // Band Side Plank Row  (CORE -> push day)
    /* 223 is the ONLY Band Lying Y-Raise as of 2026-10-12. It carried no video
       at all, which is why 233 was authored beside it on 2026-08-12 to hold a
       working clip; the duplicate is now collapsed -- 223 took that clip and
       233 was reused for Side Plank Lateral Raise. 233's entry is GONE rather
       than repointed: a side-plank lateral raise abducts the arm AWAY from the
       body, which already agrees with the SHOULDERS push day, exactly like the
       two lateral raises at 242 and 243 that were never tagged. */
    "223": "pull",   // Band Lying Y-Raise   (SHOULDERS -> push day)
    /* Shoulder alternatives, 2026-09-03. Three of the ten move the band TOWARD
       the body and so disagree with the SHOULDERS push day. The other seven --
       the presses and the front/lateral raises -- push it away and are already
       routed correctly, which is why they are absent rather than tagged
       "push". 246 is here on the 56 Band Upright Row precedent: the hands drag
       up the body into abduction, the same shape of pull.

       The 2026-10-12 video replacement did not disturb any of this: every one
       of the eight kept its id, its group and its push/pull reading, and the
       three tagged here are still the three that pull. 244 is now ALTERNATING
       and still a pull. */
    "244": "pull",   // Alternating Bent-Over Rear Delt Pull (SHOULDERS -> push)
    "245": "pull",   // Banded High Pull         (SHOULDERS -> push day)
    "246": "pull"    // Hip Huggers              (SHOULDERS -> push day)
  };

  /* Resolve one exercise's day. Returns `muscleDayKey` unchanged unless the
     ACTIVE SPLIT declares movementDays -- which only push_pull does. That is
     the structural exclusion: a split that does not declare the field cannot
     be affected, rather than relying on a guard someone must remember. */
  function exMovementDay(split, exId, muscleDayKey) {
    var mds = split && split.movementDays;
    if (!mds) return muscleDayKey;
    var mv = EX_MOVEMENT[String(exId)];
    if (!mv) return muscleDayKey;
    return mds[mv] || muscleDayKey;
  }

  /* ── standingSubsFor ────────────────────────────────────────────────────
     A STANDING substitution is one the lifter makes every session. It lives
     on the PROFILE, not on a program: Greg's shoulder is a property of Greg,
     not of Gorilla Gains. That also means Daniel, Jaclyn and Mike run the
     same program AS WRITTEN rather than inheriting one person's shoulder --
     and it leaves saveCustomProgram append-only, which reconcileCustomPrograms
     depends on to union by id with no per-program timestamps.

     Returns the map to SEED a fresh session with, keyed and valued exactly
     like a log entry's `subs`, so a reader of history cannot tell whether the
     swap was tapped that day or set once -- and should not need to. */
  function standingSubsFor(standingSubs, prescribedIds, exNames) {
    var out = {};
    if (!standingSubs || !prescribedIds || !exNames) return out;
    var here = {};
    for (var i = 0; i < prescribedIds.length; i++) here[String(prescribedIds[i])] = true;
    Object.keys(standingSubs).forEach(function (schedId) {
      var perf = standingSubs[schedId];
      /* Same two drops the save path applies, so the two cannot disagree
         about what counts as a substitution. */
      if (perf == null || String(perf) === String(schedId)) return;
      /* Filtered to what THIS session prescribes: the map is global across
         programs, so most sessions prescribe few of its keys. */
      if (!here[String(schedId)]) return;
      /* Both ids must still resolve. A custom exercise can be deleted after a
         standing sub names it, and a card with no name is worse than none. */
      if (!exNames[schedId] || !exNames[perf]) return;
      out[String(schedId)] = Number(perf);
    });
    return out;
  }

  /* ---- schedules: weekday sets AND cycles -------------------------------
     A stored schedule is one of:
       "MWF"                   a preset weekday key
       "C:1,2,4,5"             a custom weekday set
       "Y:11100@2026-06-01"    a CYCLE -- the pattern, then the date its day 1
                               falls on
     schedResolve is the ONE parser. Everything below is built on it, and both
     apps route countWkDays / nextWkDay / calcToday / wpw through these, so the
     two apps cannot disagree about what a schedule means. That is the point:
     the 2026-08-29 `CHEST (C) (C)` bug is on record as what happens when one
     rule is expressed twice.

     A cycle cannot be written as a set of weekdays. Its training days move
     through the week and never repeat on a seven-day period, which is why the
     weekday array stops being the interface here. */
  var SCHED_DAYS = {
    MWF:    [1,3,5],
    TTS:    [2,4,6],
    MTThF:  [1,2,4,5],
    MTWThF: [1,2,3,4,5],
    MON_SAT:[1,2,3,4,5,6]
  };
  var SCHED_PRESETS = [
    { key:"MWF",     label:"Mon/Wed/Fri",     sub:"3 day" },
    { key:"TTS",     label:"Tue/Thu/Sat",     sub:"3 day" },
    { key:"MTThF",   label:"Mon/Tue/Thu/Fri", sub:"4 day" },
    { key:"MTWThF",  label:"Mon–Fri",    sub:"5 day" },
    { key:"MON_SAT", label:"Mon–Sat",    sub:"6 day" }
  ];
  /* The cycle shapes Greg named. The chooser also takes any free pattern.
     Ordered by ON days, then by OFF days, so the row reads as a table rather
     than as the order he happened to ask for them in. The rest-heavy shapes
     (1/2, 2/1, 3/1) joined on 2026-09-22 at his request. */
  var SCHED_CYCLE_PRESETS = [
    { label:"1 on / 1 off", on:1, off:1 },
    { label:"1 on / 2 off", on:1, off:2 },
    { label:"2 on / 1 off", on:2, off:1 },
    { label:"2 on / 2 off", on:2, off:2 },
    { label:"3 on / 1 off", on:3, off:1 },
    { label:"3 on / 2 off", on:3, off:2 },
    { label:"3 on / 3 off", on:3, off:3 }
  ];
  var WEEKDAY_ABBR = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  var SCHED_CYCLE_PREFIX = "Y:";
  var SCHED_FALLBACK_DAYS = [1,3,5];     /* Mon/Wed/Fri, the long-standing default */

  /* Strip the JSON quotes useLS adds when it stringifies a plain string. */
  function schedUnquote(v) {
    if (v == null) return v;
    v = String(v);
    if (v.length >= 2 && v.charAt(0) === '"' && v.charAt(v.length - 1) === '"')
      v = v.slice(1, -1);
    return v;
  }
  /* A plain character test rather than a regular expression: this file is
     inlined into fitness_app.html by a Python script, and every backslash on
     that path is one more thing to get wrong. */
  function schedValidIso(s) {
    if (!s || s.length !== 10) return false;
    if (s.charAt(4) !== "-" || s.charAt(7) !== "-") return false;
    var i, c;
    for (i = 0; i < 10; i++) {
      if (i === 4 || i === 7) continue;
      c = s.charAt(i);
      if (c < "0" || c > "9") return false;
    }
    /* Shape is not existence. "2026-13-01" passes every check above, and
       new Date("2026-13-01T00:00:00") is an Invalid Date -- schedDaysBetween
       then returns NaN, pattern[NaN] is undefined, EVERY day reads as rest,
       schedNextDay returns undefined and the workout number prints as NaN.
       A schedule with no training days at all is exactly what the fallback
       exists to prevent, so the anchor has to be a real date. */
    if (isNaN(new Date(s + "T00:00:00").getTime())) return false;
    /* Shape and existence are still not the same thing. V8 ROLLS an
       impossible day: new Date("2026-02-30T00:00:00") is not an Invalid Date,
       it is 2026-03-02. The token would then store one anchor while the engine
       ran the pattern from another two days later, and the CYCLE STARTS field
       would display the stored one. Reading the parts back is the only way to
       tell a rolled date from a real one. */
    var d = new Date(s + "T00:00:00");
    return d.getFullYear() === Number(s.slice(0, 4)) &&
           d.getMonth() + 1 === Number(s.slice(5, 7)) &&
           d.getDate() === Number(s.slice(8, 10));
  }
  function schedIsArray(v) {
    return Object.prototype.toString.call(v) === "[object Array]";
  }
  /* Filtered, not trusted. "C:" yields Number("") === 0, a Sunday-only
     schedule; "C:1.5" yields a day that never arrives, so schedNextDay
     returns undefined; a caller may also hand in [] or [99] directly, since
     countWkDays and nextWkDay deliberately still accept a plain array.
     An empty result after filtering falls back rather than standing. */
  function schedWeekly(days) {
    var clean = [], i, x;
    for (i = 0; i < days.length; i++) {
      x = days[i];
      /* DE-DUPLICATED, and that filter is the one that matters most.
         "C:1,1,3" is two training days a week, but an undeduped [1,1,3] made
         schedWorkoutsPerWeek answer 3 -- and that function is the pivot every
         program week and deload reads, so the week advanced too slowly and the
         deload landed late while the day COUNT stayed right. */
      if (typeof x === "number" && x >= 0 && x <= 6 && Math.floor(x) === x &&
          clean.indexOf(x) < 0)
        clean.push(x);
    }
    if (!clean.length) clean = SCHED_FALLBACK_DAYS.slice();
    return { kind: "weekly", days: clean.sort(function (a, b) { return a - b; }) };
  }
  /* A resolved cycle, VALIDATED. The same three conditions the token parser
     applies, so an object cannot get in through a side door that the string
     form is checked at. */
  function schedCycleOk(o) {
    var i, on = 0;
    if (!o || !schedIsArray(o.pattern) || !o.pattern.length) return false;
    for (i = 0; i < o.pattern.length; i++) {
      if (o.pattern[i] === 1) on++;
      else if (o.pattern[i] !== 0) return false;
    }
    return on > 0 && schedValidIso(o.anchor);
  }
  function schedResolve(raw) {
    /* Already resolved: hand it back rather than re-parsing per day in a
       loop -- but CHECK IT FIRST. This fast path used to accept any object
       carrying `kind` and an array, with no anchor check, no ON-count check
       and no length check, so {kind:"cycle",pattern:[1,1,0]} with no anchor
       gave `false` for every day, `undefined` from schedNextDay and NaN from
       schedCountUpTo -- precisely the outcome the parser exists to prevent,
       and the module's one hole in a contract stated as absolute.
       A weekly object goes back through schedWeekly, which filters, floors
       and de-duplicates; the result is a NEW object, so the cheap identity
       return is kept only for a cycle, where the check is pure. */
    if (raw && raw.kind === "weekly" && schedIsArray(raw.days))
      return schedWeekly(raw.days);
    if (raw && raw.kind === "cycle" && schedCycleOk(raw)) return raw;
    if (raw && raw.kind === "cycle") return schedWeekly(SCHED_FALLBACK_DAYS.slice());
    if (schedIsArray(raw)) return schedWeekly(raw);
    var v = schedUnquote(raw);
    if (v && v.indexOf(SCHED_CYCLE_PREFIX) === 0) {
      var rest = v.slice(SCHED_CYCLE_PREFIX.length);
      var at = rest.indexOf("@");
      var bits = at >= 0 ? rest.slice(0, at) : "";
      var anchor = at >= 0 ? rest.slice(at + 1) : "";
      var pattern = [], on = 0, i, c;
      for (i = 0; i < bits.length; i++) {
        c = bits.charAt(i);
        if (c === "1") { pattern.push(1); on++; }
        else if (c === "0") { pattern.push(0); }
        else { pattern = []; break; }          /* any stray character voids it */
      }
      if (pattern.length && on > 0 && schedValidIso(anchor))
        return { kind: "cycle", pattern: pattern, anchor: anchor };
      /* A malformed cycle token is neither a crash nor a silent empty
         schedule. It falls through to the weekly fallback below, exactly as
         an unknown preset key always has. */
    }
    /* hasOwnProperty, not a truthy lookup: "constructor", "toString",
       "valueOf", "hasOwnProperty", "__proto__" and "isPrototypeOf" all
       resolve on Object.prototype, and schedWeekly would then call .slice()
       on a function. Inherited from the old schedDaysOf, but this parser is
       now the single funnel for both apps. */
    if (v && Object.prototype.hasOwnProperty.call(SCHED_DAYS, v))
      return schedWeekly(SCHED_DAYS[v]);
    if (v && v.indexOf("C:") === 0) {
      /* Drop EMPTY pieces before Number(). Number("") is 0, a perfectly valid
         weekday, so "C:" alone used to resolve to a Sunday-only schedule and
         "C:,,," to four Sundays -- neither of which anyone chose. */
      var picked = v.slice(2).split(",").filter(function (t) {
        return String(t).replace(/^\s+|\s+$/g, "") !== "";
      }).map(Number);
      if (picked.length) return schedWeekly(picked);
    }
    return schedWeekly(SCHED_FALLBACK_DAYS);
  }
  /* The inverse of schedResolve's cycle branch. */
  function schedTokenForCycle(pattern, anchor) {
    var bits = "", i;
    for (i = 0; i < pattern.length; i++) bits += (pattern[i] === 1 ? "1" : "0");
    return SCHED_CYCLE_PREFIX + bits + "@" + anchor;
  }
  function schedIsCycle(raw) { return schedResolve(raw).kind === "cycle"; }

  function schedMidnight(d) {
    var t = (typeof d === "string") ? new Date(d + "T00:00:00") : new Date(d);
    t.setHours(0, 0, 0, 0);
    return t;
  }
  /* Whole days between two local midnights. Math.round absorbs the 23- and
     25-hour days a daylight-saving change produces; Hawaii has none, but the
     app is not only Greg's. */
  function schedDaysBetween(aStr, bDate) {
    return Math.round((schedMidnight(bDate) - schedMidnight(aStr)) / 86400000);
  }
  function schedPhase(res, dateObj) {
    var L = res.pattern.length;
    var d = schedDaysBetween(res.anchor, dateObj);
    return ((d % L) + L) % L;        /* the doubled modulo is NOT decoration */
  }
  function isWorkoutDay(raw, dateObj) {
    var res = schedResolve(raw);
    var d = schedMidnight(dateObj);
    if (res.kind === "cycle") return res.pattern[schedPhase(res, d)] === 1;
    return res.days.indexOf(d.getDay()) >= 0;
  }
  function schedWorkoutsPerWeek(raw) {
    var res = schedResolve(raw), n = 0, i;
    if (res.kind === "cycle") {
      for (i = 0; i < res.pattern.length; i++) if (res.pattern[i] === 1) n++;
    } else {
      n = res.days.length;
    }
    /* Floored at 1 so weekForIdx can never divide by zero, however a schedule
       reached storage. */
    return n > 0 ? n : 1;
  }
  /* ON days at pattern indices [0, k). */
  function schedPrefixOn(pattern, k) {
    var n = 0, i;
    for (i = 0; i < k; i++) if (pattern[i] === 1) n++;
    return n;
  }
  /* The SIGNED count of ON days lying between the anchor and `offset` days
     after it: positive ahead of the anchor, negative behind it. Differencing
     two of these gives the count over any span, in either direction, with no
     day loop. Math.floor rounds toward negative infinity, which is what makes
     the negative side come out right. */
  function schedOnBefore(res, offset) {
    var L = res.pattern.length;
    var per = schedPrefixOn(res.pattern, L);
    var whole = Math.floor(offset / L);
    var rem = offset - whole * L;             /* always 0 .. L-1 */
    return whole * per + schedPrefixOn(res.pattern, rem);
  }
  function schedCountUpTo(raw, startStr, upTo) {
    var res = schedResolve(raw);
    var e = schedMidnight(upTo);
    if (res.kind === "cycle") {
      var a = schedDaysBetween(res.anchor, schedMidnight(startStr));
      var b = schedDaysBetween(res.anchor, e);
      if (b < a) return 0;
      return schedOnBefore(res, b + 1) - schedOnBefore(res, a);
    }
    var d = schedMidnight(startStr), n = 0;
    while (d <= e) {
      if (res.days.indexOf(d.getDay()) >= 0) n++;
      d.setDate(d.getDate() + 1);
    }
    return n;
  }
  /* Searches max(7, pattern length) days, not 7. A 1 on / 10 off cycle has a
     gap wider than a week, and the old seven-day search returned undefined --
     which calcToday then handed to at() as a date. */
  function schedNextDay(raw, from) {
    var res = schedResolve(raw);
    var span = res.kind === "cycle" ? Math.max(7, res.pattern.length) : 7;
    var d = schedMidnight(from), i;
    for (i = 1; i <= span; i++) {
      d.setDate(d.getDate() + 1);
      if (isWorkoutDay(res, d)) return new Date(d);
    }
  }
  /* One run of ON days followed by one run of OFF days, or null. */
  function schedSimpleRuns(pattern) {
    var L = pattern.length, i = 0;
    while (i < L && pattern[i] === 1) i++;
    var on = i;
    while (i < L && pattern[i] === 0) i++;
    if (i !== L || on === 0) return null;
    return { on: on, off: L - on };
  }
  function schedLabel(raw) {
    var res = schedResolve(raw);
    if (res.kind === "cycle") {
      var L = res.pattern.length;
      var on = schedWorkoutsPerWeek(res);
      var simple = schedSimpleRuns(res.pattern);
      var head = simple
        ? (simple.on + " on, " + simple.off + " off")
        : res.pattern.map(function (x) { return x === 1 ? "ON" : "OFF"; }).join(" ");
      return head + " — " + L + " day cycle, " + on + " workout day" +
             (on === 1 ? "" : "s") + " (from " + res.anchor + ")";
    }
    return res.days.map(function (x) { return WEEKDAY_ABBR[x]; }).join(", ") +
           " (" + res.days.length + " day)";
  }

  function schedIso(d) {
    function p2(x) { return (x < 10 ? "0" : "") + x; }
    return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  }
  /* One row per calendar day, for BOTH kinds of schedule. Drawing the grid is
     each app's job; deciding what falls on which day is this function's.

     ctx supplies sessionForIdx, weekForIdx and isDeloadWorkout -- they live in
     each app and read app globals, so they arrive by injection like every
     other app-dependent value this module uses.

     The running workout number is counted ONCE and carried forward. Calling
     schedCountUpTo per row would be a calendar walk per day, which is what the
     closed form in schedCountUpTo exists to avoid. */
  /* A SHORT, UNIQUE code per session, for a calendar cell too small to hold a
     name. A blind first letter collides on the split a fresh install lands on:
     body_part_5's CHEST, BACK, TRICEPS, BICEPS, CORE+LEGS gives C B T B C, so
     four of the five sessions could not be told apart and the cell's tooltip
     named no session at all.
     Pass 1 takes the initial of each WORD, which already separates UPPER A
     from UPPER B and turns CORE+LEGS into CL. Any code still shared is then
     lengthened from its first word -- BACK and BICEPS become BA and BI, PUSH
     and PULL need three and become PUS and PUL. A code that survives all that
     falls back to its 1-based position, which cannot collide. */
  function sessionCodes(names) {
    var out = [], i, len;
    for (i = 0; i < names.length; i++) out.push(schedInitials(names[i]));
    /* The duplicate flags are taken from a SNAPSHOT. Reading them off the list
       being written lengthens only the FIRST member of each pair -- BACK
       became BA while BICEPS, no longer matching anything, stayed B. */
    for (len = 2; len <= 4; len++) {
      if (!schedHasDup(out)) break;
      var snap = out.slice();
      for (i = 0; i < out.length; i++) {
        if (schedDupAt(snap, i)) out[i] = schedPrefixCode(names[i], len);
      }
    }
    if (schedHasDup(out)) {
      var snap2 = out.slice();
      for (i = 0; i < out.length; i++) {
        if (schedDupAt(snap2, i)) out[i] = String(i + 1);
      }
    }
    return out;
  }
  function schedWords(name) {
    return String(name || "").toUpperCase().split(/[^A-Z0-9]+/).filter(
      function (w) { return !!w; });
  }
  function schedInitials(name) {
    var w = schedWords(name), i, out = "";
    for (i = 0; i < w.length; i++) out += w[i].charAt(0);
    return out || "?";
  }
  /* The first word cut to `len`, plus the initials of any words after it, so
     UPPER A stays distinct from UPPER B however far the first word is cut. */
  function schedPrefixCode(name, len) {
    var w = schedWords(name), i, out;
    if (!w.length) return "?";
    out = w[0].slice(0, len);
    for (i = 1; i < w.length; i++) out += w[i].charAt(0);
    return out;
  }
  function schedHasDup(list) {
    var i;
    for (i = 0; i < list.length; i++) if (schedDupAt(list, i)) return true;
    return false;
  }
  function schedDupAt(list, i) {
    var j;
    for (j = 0; j < list.length; j++) if (j !== i && list[j] === list[i]) return true;
    return false;
  }
  function scheduleOutlook(raw, prog, startStr, fromDate, months, ctx) {
    var res = schedResolve(raw);
    var from = schedMidnight(fromDate);
    var end = schedMidnight(fromDate);
    /* Number(), so a string argument cannot walk past the loop guard --
       "2" produced 2527 rows. A calendar month is not a fixed length, so a
       two-month window is 59 to 62 days and may spill a day or two into a
       third calendar month; that is a property of months, not a bug. */
    end.setMonth(end.getMonth() + (Number(months) || 2));
    var n = schedCountUpTo(res, startStr, from);
    /* schedCountUpTo INCLUDES `from`. If `from` is itself a training day its
       number is that count, so step back one and let the loop add it again --
       otherwise the first workout of the calendar is numbered one too high. */
    /* `n > 0` matters: schedCountUpTo returns 0 when `from` is EARLIER than
       the program start date, and stepping back from 0 gives idx -1 --
       weekForIdx(prog,-1) is 0 and sessionForIdx(prog,-1) wraps to the LAST
       day of the split, so the calendar's first row would read WORKOUT #0,
       WEEK 0 and the wrong session. Reachable: the start date is editable,
       and a program that begins next week is exactly when this is opened. */
    if (n > 0 && isWorkoutDay(res, from)) n -= 1;
    /* A training day that falls BEFORE the program's start date belongs to the
       schedule but not to the program, so it carries NO number, week or
       session -- `preStart` says why the cell is blank.
       Without this the loop counted those days too, so on a start date one
       week away the calendar numbered 2026-09-23 as WORKOUT #1 and the REAL
       workout #1 as #3, with the wrong session and a DELOAD date five days
       early -- disagreeing with the app's own TODAY tab about the same day.
       The SETUP wizard's FIRST WORKOUT ON/AFTER field sits beside the chooser
       that draws this calendar, so a start date in the future is the ordinary
       first-run case, and it reached WEEKDAY schedules exactly as much as
       cycles. */
    var startAt = schedMidnight(startStr);
    var rows = [], d = new Date(from), idx, early;
    while (d < end) {
      early = d < startAt;
      if (isWorkoutDay(res, d) && !early) {
        n += 1;
        idx = n - 1;
        rows.push({ date: schedIso(d), isWk: true, num: n,
                    sKey: ctx.sessionForIdx(prog, idx),
                    week: ctx.weekForIdx(prog, idx),
                    isDeload: ctx.isDeloadWorkout(prog, idx),
                    preStart: false });
      } else {
        rows.push({ date: schedIso(d), isWk: false, num: null,
                    sKey: null, week: null, isDeload: false,
                    preStart: early });
      }
      d.setDate(d.getDate() + 1);
    }
    return rows;
  }

  /* ---- public API ------------------------------------------------------- */
  var API = {
    SCHED_DAYS: SCHED_DAYS,
    SCHED_PRESETS: SCHED_PRESETS,
    SCHED_CYCLE_PRESETS: SCHED_CYCLE_PRESETS,
    WEEKDAY_ABBR: WEEKDAY_ABBR,
    schedResolve: schedResolve,
    schedTokenForCycle: schedTokenForCycle,
    schedIsCycle: schedIsCycle,
    isWorkoutDay: isWorkoutDay,
    schedWorkoutsPerWeek: schedWorkoutsPerWeek,
    schedCountUpTo: schedCountUpTo,
    schedNextDay: schedNextDay,
    schedLabel: schedLabel,
    scheduleOutlook: scheduleOutlook,
    sessionCodes: sessionCodes,
    schedSimpleRuns: schedSimpleRuns,
    CONST: CONST,
    SET_LANDMARKS: SET_LANDMARKS,
    TIME_BASED: TIME_BASED,
    NO_LOAD_SUGGEST: NO_LOAD_SUGGEST,
    noLoadSuggest: noLoadSuggest,
    NO_LOAD_ADVICE: NO_LOAD_ADVICE,
    NO_LOAD_TAIL: NO_LOAD_TAIL,
    isExempt: isExempt,
    isTimeBased: isTimeBased,
    threshOf: threshOf,
    repUnit: repUnit,
    barPhrase: barPhrase,
    parseResRange: parseResRange,
    sumRes: sumRes,
    bandMid: bandMid,
    setSegments: setSegments,
    setDumbbell: setDumbbell,
    dumbbellSetPhrase: dumbbellSetPhrase,
    FACE_VALUE_INTENS: FACE_VALUE_INTENS,
    partnerMax: partnerMax,
    setPartnerMax: setPartnerMax,
    intensAll: intensAll,
    hasIntens: hasIntens,
    intensAfter: intensAfter,
    applyIntens: applyIntens,
    alsoOf: alsoOf,
    ALSO_MAX: ALSO_MAX,
    EXCLUDED_INTENS: EXCLUDED_INTENS,
    PARTIAL_ROMS: PARTIAL_ROMS,
    partialRomOf: partialRomOf,
    partialsPhrase: partialsPhrase,
    partialsOnly: partialsOnly,
    workPhaseIndex: workPhaseIndex,
    workPhase: workPhase,
    loadPhases: loadPhases,
    setPartners: setPartners,
    prunePartners: prunePartners,
    partnersAfter: partnersAfter,
    partnerOptions: partnerOptions,
    partnerPhrase: partnerPhrase,
    nextPhase: nextPhase,
    EX_DUMBBELL: EX_DUMBBELL,
    isDumbbellLift: isDumbbellLift,
    dumbbellNextStep: dumbbellNextStep,
    dumbbellCountDefault: dumbbellCountDefault,
    collapseSegments: collapseSegments,
    setReps: setReps,
    setBands: setBands,
    setIntens: setIntens,
    isPlainSet: isPlainSet,
    readingSpanOf: readingSpanOf,
    workingSetOf: workingSetOf,
    workingSets: workingSets,
    validCadence: validCadence,
    cadenceSecPerRep: cadenceSecPerRep,
    cadenceOf: cadenceOf,
    cadenceWarning: cadenceWarning,
    phaseTul: phaseTul,
    setTul: setTul,
    actualCadence: actualCadence,
    cadenceFlag: cadenceFlag,
    tulMix: tulMix,
    BODY_HALF: BODY_HALF,
    bodyHalfOf: bodyHalfOf,
    repTargetFor: repTargetFor,
    tulTargetHi: tulTargetHi,
    tulBarApplies: tulBarApplies,
    tulBarState: tulBarState,
    ROM_TEMPO_SSE: ROM_TEMPO_SSE,
    sseStallReps: sseStallReps,
    romTempoStallClause: romTempoStallClause,
    mSetStallClause: mSetStallClause,
    tulBarReachable: tulBarReachable,
    tulTargetCap: tulTargetCap,
    tulCeiling: tulCeiling,
    tulBarOvershoots: tulBarOvershoots,
    cadenceSummary: cadenceSummary,
    tulSpanPhrase: tulSpanPhrase,
    tulMeasuredPhrase: tulMeasuredPhrase,
    setSide: setSide,
    setPartials: setPartials,
    setTopLoad: setTopLoad,
    entryLoadOf: entryLoadOf,
    setVolume: setVolume,
    sortedLog: sortedLog,
    lastUse: lastUse,
    lastSessionNote: lastSessionNote,
    exHistory: exHistory,
    isStalled: isStalled,
    stallState: stallState,
    progressionState: progressionState,
    detectBlocks: detectBlocks,
    esc: esc,
    barText: barText,
    renderMarkdown: renderMarkdown,
    renderPrintHTML: renderPrintHTML,
    PRINT_CSS: PRINT_CSS,
    bandStackLabel: bandStackLabel,
    bandCatalogLabel: bandCatalogLabel,
    gearLabel: gearLabel,
    gearBrandShown: gearBrandShown,
    gearItemName: gearItemName,
    gearSortKey: gearSortKey,
    gearCompare: gearCompare,
    repsLabel: repsLabel,
    pullList: pullList,
    sortPullBands: sortPullBands,
    sortPullGear: sortPullGear,
    lastSameSessionEntry: lastSameSessionEntry,
    stagedDumbbellsOf: stagedDumbbellsOf,
    buildSetupDoc: buildSetupDoc,
    entryTotals: entryTotals,
    fmtNum: fmtNum,
    fmtLb: fmtLb,
    fmtDelta: fmtDelta,
    deltaAbsentPhrase: deltaAbsentPhrase,
    setLines: setLines,
    rangeExTable: rangeExTable,
    foldLabel: foldLabel,
    buildHistoryDoc: buildHistoryDoc,
    daysBetween: daysBetween,
    shiftISO: shiftISO,
    localISO: localISO,
    SAFETY_DOC: SAFETY_DOC,
    RETURN_DAYS: RETURN_DAYS,
    returningState: returningState,
    EX_CAUTION: EX_CAUTION,
    TECH_CAUTION: TECH_CAUTION,
    normalizeOwner: normalizeOwner,
    ownerMatches: ownerMatches,
    logEntryKey: logEntryKey,
    splitLogMerge: splitLogMerge,
    applyLogMerge: applyLogMerge,
    TECH_KEYS: TECH_KEYS,
    progProtocol: progProtocol,
    exCautionOf: exCautionOf,
    techCautionOf: techCautionOf,
    stackSuggestions: stackSuggestions,
    STACK_MAX: STACK_MAX,
    LOAD_MODEL: LOAD_MODEL,
    bandForceAt: bandForceAt,
    sanitizeMeasuredPoints: sanitizeMeasuredPoints,
    bandCalibrationLabel: bandCalibrationLabel,
    bandLowSideGap: bandLowSideGap,
    bandTargetStretches: bandTargetStretches,
    applyBandRestLengthEdit: applyBandRestLengthEdit,
    applyBandMeasuredPointEdit: applyBandMeasuredPointEdit,
    bandGeomRestEdit: bandGeomRestEdit,
    bandGeomPointEdit: bandGeomPointEdit,
    mergeBandGeom: mergeBandGeom,
    mergeProgramTombstones: mergeProgramTombstones,
    programMergeImport: programMergeImport,
    programReplaceAll: programReplaceAll,
    gearPathDelta: gearPathDelta,
    gearOpeningOptions: gearOpeningOptions,
    gearIsAdjustable: gearIsAdjustable,
    gearOpeningSeriesIn: gearOpeningSeriesIn,
    gearAdjustableUnset: gearAdjustableUnset,
    gearHasAdjustable: gearHasAdjustable,
    BODY_LANDMARKS: BODY_LANDMARKS,
    BELT_LANDMARK_KEYS: BELT_LANDMARK_KEYS,
    attachLandmarkKeys: attachLandmarkKeys,
    beltPlateOf: beltPlateOf,
    pressBenchOf: pressBenchOf,
    beltBeltPresent: beltBeltPresent,
    plateTopSpan: plateTopSpan,
    beltReach: beltReach,
    beltStretch: beltStretch,
    beltAttachOptions: beltAttachOptions,
    beltAttachAt: beltAttachAt,
    beltAttachDefault: beltAttachDefault,
    beltAttachDerived: beltAttachDerived,
    attachSeedDecision: attachSeedDecision,
    attachClearMarker: attachClearMarker,
    BELT_ATTACH_DEFAULT: BELT_ATTACH_DEFAULT,
    PLATE_GRIP_DEFAULT: PLATE_GRIP_DEFAULT,
    HANDLE_TOP_SPAN: HANDLE_TOP_SPAN,
    handleTopSpan: handleTopSpan,
    handleTopSpanKnown: handleTopSpanKnown,
    setsOneSided: setsOneSided,
    attachTopSpan: attachTopSpan,
    PRESS_EXERCISES: PRESS_EXERCISES,
    PRESS_SETUPS_ALL: PRESS_SETUPS_ALL,
    PRESS_SETUP_LABELS: PRESS_SETUP_LABELS,
    PRESS_FIELD_LABELS: PRESS_FIELD_LABELS,
    pressExercise: pressExercise,
    pressSetupOptions: pressSetupOptions,
    benchTravelOptions: benchTravelOptions,
    benchRungLabel: benchRungLabel,
    benchRungList: benchRungList,
    benchRungValid: benchRungValid,
    attachRowApplies: attachRowApplies,
    attachRowShown: attachRowShown,
    seedPressSetups: seedPressSetups,
    pressSpan: pressSpan,
    pressTerms: pressTerms,
    pressReach: pressReach,
    pressStretch: pressStretch,
    seededSetCount: seededSetCount,
    EX_UNILATERAL: EX_UNILATERAL,
    EX_UNILATERAL_BY_GEAR: EX_UNILATERAL_BY_GEAR,
    gearHasBar: gearHasBar,
    GEAR_SIDED_RE: GEAR_SIDED_RE,
    gearIsSided: gearIsSided,
    isGearConditional: isGearConditional,
    isUnilateral: isUnilateral,
    rowsUntouched: rowsUntouched,
    seedState: seedState,
    seedBandsOf: seedBandsOf,
    seedRows: seedRows,
    substituteCandidates: substituteCandidates,
    standingSubsFor: standingSubsFor,
    EX_MOVEMENT: EX_MOVEMENT,
    exMovementDay: exMovementDay,
    stackAdd: stackAdd,
    stackRemoveOne: stackRemoveOne,
    stackRemoveAll: stackRemoveAll,
    stackCountOf: stackCountOf,
    plateBandPaths: plateBandPaths,
    plateBandPathOf: plateBandPathOf,
    plateBandPathOptions: plateBandPathOptions,
    plateGripDefault: plateGripDefault,
    plateGripDefaultFor: plateGripDefaultFor,
    beltSlackens: beltSlackens,
    BELT_EXTENDERS: BELT_EXTENDERS,
    PLATE_GEOM_CUTOFF: PLATE_GEOM_CUTOFF,
    stampPredatesPlateGeom: stampPredatesPlateGeom,
    stampPredatesBandPath: stampPredatesBandPath,
    /* Exported 2026-08-14 so the caveat WORDING can be pinned. It is the one
       source of these notes for buildSetupDoc, buildHistoryDoc and analyze,
       and it is what tells a reader that a frozen stamp no longer matches the
       live card -- user-visible text that should not be able to drift. */
    loadCaveatNotes: loadCaveatNotes,
    BAND_PATH_CUTOFF: BAND_PATH_CUTOFF,
    PRESS_MODEL_CUTOFF: PRESS_MODEL_CUTOFF,
    stampPredatesPressModel: stampPredatesPressModel,
    GRIP_TABLE_CUTOFF: GRIP_TABLE_CUTOFF,
    stampPredatesGripTable: stampPredatesGripTable,
    GEAR_CATALOG: GEAR_CATALOG,
    gearCatalog: gearCatalog,
    gearCatalogItem: gearCatalogItem,
    GEAR_DIMS: GEAR_DIMS,
    GEAR_DIMS_REV: GEAR_DIMS_REV,
    GEAR_DIM_FIELDS: GEAR_DIM_FIELDS,
    gearDimFieldsFor: gearDimFieldsFor,
    seedDimsFor: seedDimsFor,
    gearDimSource: gearDimSource,
    gearDimAttribution: gearDimAttribution,
    GEAR_DIMS_ATTRIBUTION: GEAR_DIMS_ATTRIBUTION,
    gearHasDims: gearHasDims,
    resolveGearDims: resolveGearDims,
    applyGearDimEdit: applyGearDimEdit,
    gearDimsVerified: gearDimsVerified,
    finitePos: finitePos,
    ONE_RM_METHODS: ONE_RM_METHODS,
    ONE_RM_DEFAULT: ONE_RM_DEFAULT,
    ONE_RM_MAX_RATIO: ONE_RM_MAX_RATIO,
    oneRmMethod: oneRmMethod,
    oneRepMax: oneRepMax,
    resolveOneRmMethod: resolveOneRmMethod,
    oneRmMethodLabel: oneRmMethodLabel,
    exerciseMaxSeries: exerciseMaxSeries,
    computedRows: computedRows,
    refusedSummary: refusedSummary,
    exerciseMaxSummary: exerciseMaxSummary,
    ORM_LIGHT_PCT: ORM_LIGHT_PCT,
    oneRmFlags: oneRmFlags,
    foldShapeOf: foldShapeOf,
    distinctBandIds: distinctBandIds,
    migrateFoldEncoding: migrateFoldEncoding,
    effectiveLoad: effectiveLoad,
    tierOfProvenance: tierOfProvenance,
    loadRankTier: loadRankTier,
    bestSetLoad: bestSetLoad,
    stampLoad: stampLoad,
    applyLoadStamp: applyLoadStamp,
    gearChange: gearChange,
    resolveWindow: resolveWindow,
    slopePct: slopePct,
    classifyTrend: classifyTrend,
    analyzeExercises: analyzeExercises,
    exerciseProgressionRows: exerciseProgressionRows,
    exerciseVerdict: exerciseVerdict,
    loadCoverage: loadCoverage,
    provenanceMix: provenanceMix,
    mixedBasisClause: mixedBasisClause,
    foldStateOf: foldStateOf,
    foldChangeClause: foldChangeClause,
    travelChangeClause: travelChangeClause,
    stallSpanClause: stallSpanClause,
    oneRmMethodFit: oneRmMethodFit,
    windowCoversLog: windowCoversLog,
    visibleSlice: visibleSlice,
    prIsStale: prIsStale,
    windowTopLoad: windowTopLoad,
    skippedGapCount: skippedGapCount,
    unpricedBetween: unpricedBetween,
    refusedBetween: refusedBetween,
    BLOCK_INFERENCE_NOTE: BLOCK_INFERENCE_NOTE,
    prescribedShares: prescribedShares,
    balanceOf: balanceOf,
    adherenceOf: adherenceOf,
    adherenceCodeOf: adherenceCodeOf,
    countableSets: countableSets,
    neglectOf: neglectOf,
    analyzeGroups: analyzeGroups,
    analyzeBlocks: analyzeBlocks,
    unloggedPrescribed: unloggedPrescribed,
    buildRecommendations: buildRecommendations,
    analyze: analyze,
    buildAnalysisDoc: buildAnalysisDoc,
  };

  root.RBTS_REPORTS = API;

})(typeof globalThis !== "undefined" ? globalThis : this);
const RBTS_REPORTS = (typeof globalThis !== 'undefined' ? globalThis : window).RBTS_REPORTS;
export default RBTS_REPORTS;
