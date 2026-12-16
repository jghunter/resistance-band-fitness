import RBTS_PHASE1 from './phase1.js'   // Phase-1 config (SPLITS, etc.)
import RBTS_REPORTS from './reports.js' // canonical pure module; imports nothing, so no cycle

// ─────────────────────────────────────────────────────────────────────────────
// DESIGN TOKENS
// ─────────────────────────────────────────────────────────────────────────────
export const C = {
  bgDeep:"#050810", bgPanel:"#0a0f1e", bgWidget:"#0d1b2a", bgInput:"#111827",
  accent:"#00d4ff", accentDim:"rgba(0,212,255,0.4)", accentGlow:"rgba(0,212,255,0.25)",
  amber:"#f59e0b", red:"#ef4444", green:"#22c55e",
  /* dimGray carries the prescription line, set numbers, unit labels and the RIR
     field label. At #4b5563 it measured 2.53:1 against the panel background —
     WCAG AA needs 4.5:1. #78849a is the dimmest value clearing AA on all four
     background shades (worst case 4.61:1) while staying visibly dimmer than
     textSec. Mirrors fitness_app.html. */
  dimGray:"#78849a",
  text:"#e2e8f0", textSec:"#94a3b8", readout:"#00d4ff", deload:"#a855f7",
};

// ─────────────────────────────────────────────────────────────────────────────
// EXERCISE NAMES  (1–215)
// ─────────────────────────────────────────────────────────────────────────────
export const EXERCISE_NAMES = {
  1:"Standing Band Chest Press", 2:"Floor Band Press", 3:"Incline Band Chest Press",
  4:"Decline Band Chest Press", 5:"Single-Arm Band Chest Press", 6:"Banded Push-Up",
  7:"Archer Push-Up", 8:"Pike Push-Up with Band", 9:"Standing Band Chest Fly (Mid)",
  10:"Low-to-High Chest Fly", 11:"High-to-Low Chest Fly", 12:"Single-Arm Fly",
  13:"Band Pullover", 14:"Close-Grip Band Press", 15:"Wide-Grip Band Press",
  16:"Band Squeeze Press (Crossover Fly)", 17:"Banded Dip", 18:"Svend Press with Band",
  19:"Band-Resisted Bench Press", 20:"Reverse-Grip Chest Press",
  21:"Standing Band Row", 22:"Seated Band Row", 23:"Bent-Over Band Row",
  24:"Single-Arm Band Row", 25:"Wide-Grip Band Row", 26:"Close-Grip Band Row",
  27:"Meadows Row", 28:"Band Lat Pulldown", 29:"Single-Arm Band Pulldown",
  30:"Straight-Arm Band Pulldown", 31:"Banded Pull-Up Assist",
  32:"Band-Resisted Pull-Up", 33:"Band Face Pull", 34:"Band Pull-Apart",
  35:"Overhead Band Pull-Apart", 36:"Y-T-W-L Raise", 37:"Band Romanian Deadlift",
  38:"Standing Back Extension", 39:"Band Reverse Fly", 40:"Band Shrug",
  41:"Band Shrug with Hold", 42:"Superman Upper Body",
  43:"Standing Band Overhead Press", 44:"Single-Arm Overhead Press",
  45:"Arnold Press with Band", 46:"Push Press with Band", 47:"Band Front Raise",
  48:"Band Lateral Raise", 49:"Leaning Lateral Raise", 50:"Band Scaption Raise",
  51:"Band Rear Delt Fly", 52:"Band Cuban Press", 53:"Band External Rotation",
  54:"Band Internal Rotation", 55:"Band 90/90 Shoulder ER", 56:"Band Upright Row",
  57:"Band W-Raise", 58:"Band Prone I-Raise",
  59:"Kneeling Band Crunch", 60:"Standing Band Crunch", 61:"Banded Reverse Crunch",
  62:"Banded Leg Raise", 63:"Pallof Press", 64:"Pallof Press with Rotation",
  65:"Pallof Press Overhead", 66:"Woodchop (High-to-Low)",
  67:"Reverse Woodchop (Low-to-High)", 68:"Horizontal Woodchop",
  69:"Banded Dead Bug", 70:"Banded Bicycle Crunch", 71:"Banded Plank",
  72:"Banded Side Plank", 73:"Russian Twist with Band",
  74:"Tall-Kneeling Band Rotation", 75:"Banded Ab Rollout",
  76:"Banded Mountain Climber", 77:"Standing Band Lift (Low-to-High)",
  78:"Glute Bridge", 79:"Banded Hip Thrust", 80:"Single-Leg Hip Thrust",
  81:"Frog Pump", 82:"Glute Bridge March", 83:"Donkey Kick",
  84:"Donkey Kick + Pulse", 85:"Fire Hydrant", 86:"Clamshell",
  87:"Lateral Band Walk", 88:"Forward Band Walk", 89:"Monster Walk",
  90:"X-Band Walk", 91:"Standing Hip Abduction", 92:"Glute Kickback",
  93:"Curtsy Lunge", 94:"Pull-Through", 95:"Seated Hip Abduction", 96:"Hip Circle",
  97:"Band Squat", 98:"Front Squat (Band)", 99:"Goblet Squat with Band",
  100:"Sumo Squat with Band", 101:"Narrow-Stance Band Squat",
  102:"Bulgarian Split Squat", 103:"Reverse Lunge", 104:"Forward Lunge",
  105:"Walking Lunge", 106:"Lateral Lunge", 107:"Curtsy Lunge (Quads)",
  108:"Step-Up with Band", 109:"Sissy Squat with Band",
  110:"Terminal Knee Extension (TKE)", 111:"Spanish Squat",
  112:"Wall Sit with Band", 113:"Cyclist Squat (Heels Elevated)",
  114:"Box Squat with Band", 115:"Jump Squat with Band", 116:"Hack Squat with Band",
  117:"Romanian Deadlift (Band RDL)", 118:"Single-Leg RDL",
  119:"Stiff-Leg Deadlift", 120:"B-Stance RDL", 121:"Lying Leg Curl",
  122:"Seated Leg Curl", 123:"Standing Leg Curl", 124:"Nordic Curl (Band Assisted)",
  125:"Hip Hinge Pull-Through", 126:"Banded Reverse Hyper",
  127:"Good Morning", 128:"Snatch-Grip RDL",
  129:"Standing Bicep Curl", 130:"Alternating Curl", 131:"Hammer Curl",
  132:"Alternating Hammer Curl", 133:"Concentration Curl", 134:"Reverse Curl",
  135:"Drag Curl", 136:"Incline Curl", 137:"Preacher-Style Curl",
  138:"Zottman Curl", 139:"21s", 140:"Waiter's Curl",
  141:"Cross-Body Curl", 142:"Supinated Straight-Bar Curl", 143:"Spider Curl",
  144:"Triceps Pushdown", 145:"Overhead Triceps Extension",
  146:"Single-Arm Overhead Extension", 147:"Triceps Kickback",
  148:"Band Skull Crusher", 149:"Close-Grip Band Press (Triceps)",
  150:"Assisted Band Dip", 151:"Reverse-Grip Pushdown", 152:"Single-Arm Pushdown",
  153:"Diamond Push-Up with Band", 154:"Cross-Body Triceps Extension",
  155:"Tate Press with Band", 156:"JM Press with Band",
  157:"Wrist Curl", 158:"Reverse Wrist Curl", 159:"Radial Deviation",
  160:"Ulnar Deviation", 161:"Wrist Pronation", 162:"Wrist Supination",
  163:"Finger Extension", 164:"Grip Crush",
  165:"Reverse Curl (Forearm Focus)", 166:"Band Farmer's Carry Hold",
  167:"Standing Calf Raise", 168:"Seated Calf Raise", 169:"Single-Leg Calf Raise",
  170:"Donkey Calf Raise", 171:"Eccentric Calf Raise", 172:"Tibialis Raise",
  173:"Bent-Knee Calf Raise", 174:"Explosive Calf Raise",
  175:"Calf Raise with Band Assist", 176:"Seated Tibialis Raise",
  177:"Neck Flexion", 178:"Neck Extension",
  179:"Lateral Neck Flexion",
  181:"Isometric Neck Flexion Hold", 182:"Isometric Neck Extension Hold",
  183:"Chin Tuck (Neck Retraction)", 184:"Isometric Lateral Hold",
  185:"Band Deadlift", 186:"Band RDL to Row", 187:"Band Thruster",
  188:"Band Clean Pull", 189:"Band Snatch Pull", 190:"Band Swing",
  191:"Band Farmer's Carry", 192:"Band Zercher Carry",
  193:"Band Overhead Carry", 194:"Band Bear Hug Carry",
  195:"Band Push Press", 196:"Band Squat to Row",
  197:"Band Lunge to Curl", 198:"Band Halo", 199:"Band Around-the-World",
  200:"Band Woodchop Lunge", 201:"Band Deadlift + Shrug", 202:"Band Power Clean",
  203:"Hip Flexor Stretch (Band)", 204:"Hip Internal Rotation Mob",
  205:"Hip External Rotation Mob", 206:"Ankle Dorsiflexion Mob",
  207:"Shoulder Capsule Stretch", 208:"Lat Stretch with Band",
  209:"Thoracic Extension Mob", 210:"Hamstring Floss",
  211:"Quad Stretch Assist", 212:"Banded Good Morning (Stretch)",
  213:"Overhead Shoulder Mob", 214:"Wrist Flexor Stretch",
  215:"Wrist Extensor Stretch",
  // ADDED EXERCISES — sit outside the 1–215 ID-range group table; group/class
  // come from EX_GROUP_OVERRIDE / EX_CLASS_OVERRIDE below. User-added custom
  // exercises use IDs ≥1000 and are merged at load via registerCustomEx.
  216:"Pec Crossover", 217:"Split Squat (Belt)",
  // ── Workbook additions (24-Week Upper/Lower Tracker, 2026-07-28) ──
  // Group + iso/comp class carried explicitly via EX_GROUP_OVERRIDE /
  // EX_CLASS_OVERRIDE below, since these IDs sit outside the range table.
  218:"Band Leg Press (Supine)", 219:"Band Knee Extension (Seated)",
  220:"Band Side Plank Row", 221:"Band V-Up", 222:"Banded Bird Dog",
  223:"Band Lying Y-Raise", 224:"Seated Band Trunk Rotation",
  225:"Close-Grip Band Pulldown",
  // Authored by Greg in the Library tab as customs 1000-1008 and promoted to
  // built-ins 2026-08-12. They were RENUMBERED into the built-in range: ids
  // >=1000 mean "custom" (nextCustomExId hands out 1000 on any device with an
  // empty rbts_customExercises), so leaving them at 1000-1008 would have let
  // the next "+ ADD EXERCISE" overwrite one and a later delete strip it from
  // the catalog. 233 ONCE stood in for 223 in the workbook programs' upperB
  // shoulderIso slot, because 223 carried no video; on 2026-10-12 that
  // duplicate was collapsed the other way -- 223 took the working clip, the
  // programs point at 223, and 233 was reused for Side Plank Lateral Raise.
  // 223 remains the id history resolves against, which is why it is the one
  // that survived rather than the newer 233.
  226:"Low Bar Squat (Shallow Squat)", 227:"Cross Block", 228:"Rowboat",
  229:"Copenhagen Plank", 230:"Hourglass Laterals",
  231:"Resisted Dorsiflexion", 232:"Posterior Tibialis",
  233:"Side Plank Lateral Raise", 234:"Forearm Twist",
  /* 235/236 added 2026-08-20 for the substitution feature. 235 pairs with 33
     (Band Face Pull) and 236 with 43 (Standing Band Overhead Press), so each
     lands in the first band of the other's substitute list. */
  235:"Bent-Over Face Pull", 236:"Z Press",
  /* ── Shoulder alternatives (2026-09-03) ──────────────────────────────────
     Ten movements Greg brought back after a session that exposed shoulders as
     his weakest area, most of them picked because they load the delt without
     the positions that hurt. All ten are SHOULDERS, so substituteCandidates
     puts them in the FIRST band for any shoulder lift already scheduled --
     which is the point: no program had to change for them to be reachable.

     RE-VIDEOED 2026-10-12. Nine of the ten originally shared ONE ATHLEAN-X
     reel (NtaPROZOcmM), each windowed to its own segment. Greg had since
     re-authored eight as customs pointing at the SAME source's per-exercise
     .mp4 files and preferred those, so the customs were promoted onto these
     ids: names and videos moved, ids, groups and classes did not. Only 239
     (Instagram) and 240 (its own clip) are untouched, because neither has a
     per-exercise file. Nothing here shares a clip any more, so there are no
     windows left to get wrong -- but seven entries are now DIRECT FILES,
     which resolveVideo plays through <video> rather than an iframe. 244 also
     became the ALTERNATING version and so gained sidedness; see CLAUDE.md,
     "Eight shoulder videos replaced". */
  /* Promoted from customs 1020 and 1024, 2026-11-03. 247 corrects a
     misspelling in the stored custom record, which was missing the r in
     "Alternating". THE WRONG SPELLING IS NOT WRITTEN OUT HERE ON
     PURPOSE: the parity suite asserts it appears nowhere in either
     source, and an absence test over source text cannot tell prose from
     code -- a comment quoting the string would defeat the very check
     protecting its removal. That happened three times in one session on
     2026-10-21. The migration script still expects the misspelling,
     because its gate reads Greg's export, not this catalog. */
  247:"Kneeling Alternating Side Crunch", 248:"Banded Hip Adduction",
  237:"Lying One-Arm Shoulder Press", 238:"Push-Press Pull-Apart",
  239:"Front Raise Pull-Aparts", 240:"Stretch Front Raise",
  241:"Kneeling Up and Overs",   242:"Short-Arc Lateral Raise",
  243:"Cross Body Lateral Raise",244:"Alternating Bent-Over Rear Delt Pull",
  245:"Banded High Pull",        246:"Hip Huggers",
  /* ---- DUMBBELL LIFTS, 249-279 (2026-11-17) --------------------------
     Added for Greg, Mike and Daniel. Names are GREG'S OWN, VERBATIM,
     plurals included: he searches the Library for the words he wrote
     down. That is the 2026-09-03 ruling on the ten shoulder
     alternatives, and a draft of this change normalised "Flies" and
     "Kickbacks" to singular before it was caught.
     Every one of these needs an EX_GROUP_OVERRIDE and an
     EX_CLASS_OVERRIDE entry: past 234 the id-range table returns
     MOBILITY, so an addition without both is filed as mobility work and
     is never offered as a substitute. NO VIDEOS yet -- Greg adds them. */
  249:"Dumbbell Bench Press",          250:"Dumbbell Incline Bench Press",
  251:"Dumbbell Bench Flies",          252:"Dumbbell Incline Bench Flies",
  253:"Dumbbell Overhead Shoulder Press", 254:"Dumbbell Arnold Shoulder Press",
  255:"Dumbbell Lateral Raise",        256:"Dumbbell Seated Lateral Raise",
  257:"Dumbbell Triceps Overhead Extension",
  258:"Dumbbell Triceps Kickbacks",    259:"Dumbbell Triceps Skull Crusher",
  260:"Dumbbell Bent-Over Row",        261:"Dumbbell One-Arm Row",
  262:"Dumbbell Rear Delt Reverse Flies",
  263:"Dumbbell Bicep Curl",           264:"Dumbbell Bicep Drag Curl",
  265:"Dumbbell Bicep Hammer Curl",    266:"Dumbbell Bicep Zottman Curl",
  267:"Dumbbell Bicep Preacher Curl",  268:"Dumbbell Goblet Squat",
  269:"Dumbbell Sumo Squat",           270:"Dumbbell Romanian Deadlift (RDL)",
  271:"Dumbbell Forward Lunge",        272:"Dumbbell Step Back Lunge",
  273:"Dumbbell Split Squat",          274:"Dumbbell Calf Raise",
  275:"Dumbbell One-Leg Calf Raise",   276:"Dumbbell Farmer's Carry",
  277:"Russian Twist with Dumbbell",   278:"Dumbbell Leg Raise",
  279:"Dumbbell Crunch",
  /* 280 added 2026-11-21, missed from the 2026-11-17 batch. CORE / iso,
     ONE dumbbell held in both hands. Bilateral on the 70 Bicycle Crunch
     precedent: one continuous alternating set, not one side at a time. */
  280:"Dumbbell Alternating Toe Taps",
  /* 281 added 2026-12-16 (Greg). 42 was renamed Superman Upper Body the same
     day and keeps its clip; 281 is its lower-body partner. GLUTES / iso
     (Greg, 2026-12-16: glute-focused; hip extension only, on the 126
     Reverse Hyper ruling). Both legs at once: not unilateral. */
  281:"Superman Lower Body",
};

// ─────────────────────────────────────────────────────────────────────────────
// HIGH-INTENSITY TECHNIQUES
// ─────────────────────────────────────────────────────────────────────────────
// MMF = momentary muscle failure: the point where you can't do another clean rep.
export const TECHNIQUES = {
  "1_quarter_reps":       "1¼ Reps — do one full rep using the full range of motion, then add a quarter rep at the top (peak contraction), then lower slowly back to the start. The full rep plus the quarter rep counts as just 1 rep.",
  "super_slow":           "Super Slow — take 5 seconds to lift (concentric, the muscle-shortening phase) and 5 seconds to lower (eccentric, the muscle-lengthening phase). The lowering phase is often extended to 10 seconds.",
  "negative_accentuated": "Negative Accentuated — lift fast (explode up), then lower slowly, taking 6–8 seconds on the way down (the eccentric phase).",
  "forced_reps":          "Forced Reps — after reaching failure, get 1–2 extra reps using a little momentum, help from a spotter, or assistance from your non-working arm or leg.",
  "drop_set":             "Drop Set — after reaching momentary muscle failure (MMF: you can't do another clean rep), quickly switch to a lighter band and keep going until you hit failure again.",
  "rest_pause":           "Rest-Pause — after hitting failure, pause 10–12 seconds, then squeeze out 3–4 more reps.",
  "partials":             "Partials — after hitting MMF at full range of motion, keep going with shorter reps until you hit MMF at a smaller range. You can step down through several ranges: full ROM, then 3/4, then 1/2, then 1/4.",
  "isometric_hold":       "Isometric Hold — hold and squeeze for 3–4 seconds at the peak of every rep.",
  "pre_exhaustion":       "Pre-Exhaustion — do an isolation exercise, then immediately do a compound exercise for the same muscle. Examples: flys then bench press · leg extensions then squats · pullovers then rows.",
  "mechanical_drop_set":  "Mechanical Drop Set — after reaching MMF, change your body position or switch to an easier variation of the movement and keep going. Examples: flys then presses (isolation to compound) · incline push-ups then regular push-ups (hard angle to easier angle) · wide grip then a closer, more natural grip.",
  "m_set":                "M-Set — go to full range of motion, ease back 1/5 of the way, return to full ROM. Ease back 2/5, return to full ROM. Then 3/5 and return, then 4/5 and return, then ease back all the way to the start. All of that together is 1 M-Set. Tempo: 2 seconds up, 5–6 seconds down on each partial.",
  "30_10_30":             "30-10-30 — 12 reps total: the FIRST rep is a 30-second super-slow negative (lowering), then 10 normal full reps, then the LAST rep is another 30-second super-slow negative.",
  "run_the_rack":         "Run the Rack — take a heavy weight to failure, then go straight to the next lighter one, and keep going down with no rest until you run out. Dumbbells, biceps curls: 20 lb, then 15, 10, 5 and 3. Bands: stay in one brand and length and step down, for example Dingzhou Baiyun Purple, then Black, Red and Yellow.",
  "superset":             "Superset — do one set of two different exercises back to back with no rest between them. As a general rule, pair opposing muscles: chest press with a row (chest and back) · curls with kickbacks (biceps and triceps) · leg extensions with leg curls (quads and hamstrings).",
  "triset":               "Triset — a superset with three exercises: do one set of each, back to back, and rest only after the third.",
  "lengthened_partials":  "Lengthened Partials — partial reps done in the stretched part of the movement, where the working muscle is longest: the bottom half of a curl, a calf raise or a fly. Do them after your full reps, or on their own.",
};

// ─────────────────────────────────────────────────────────────────────────────
// VIDEO URLS
// ─────────────────────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────────────────────
// VIDEOS — URL format: plain string  OR  {url, start, end (in seconds), label}
//   Plain string:  opens YouTube at start (or at 0 if no timestamp yet)
//   Object:        "▶ WATCH DEMO" opens an embedded modal starting at `start`,
//                  ending at `end`, showing only the relevant exercise section.
//
//   Example:  149: {url:"https://www.youtube.com/watch?v=ABCD1234", start:45, end:90}
//
//   To add timestamps: run the /watch skill on the video URL locally, note the
//   chapter start/end for this exercise, then update to the object format.
// ─────────────────────────────────────────────────────────────────────────────
export const VIDEOS = {
  1: {url:"https://www.youtube.com/watch?v=6-86jEAXA08", start:0, end:53},
  2: {url:"https://www.youtube.com/watch?v=HedWgZCyuYc", start:4, end:20},
  3: {url:"https://www.youtube.com/watch?v=DdV5EVJBae4", start:105, end:235},
  4: {url:"https://www.youtube.com/watch?v=K6WOGX3qbA0", start:40, end:46},
  5: {url:"https://www.youtube.com/watch?v=baGx6pqU6S0", start:40, end:125},
  6: {url:"https://www.youtube.com/watch?v=7usDIUnlfNw", start:297, end:430},
  7:"https://www.youtube.com/watch?v=r4sRk3_JxWc",
  8: {url:"https://www.youtube.com/shorts/vlrLizvlZvk", start:18, end:40},
  9:"https://www.youtube.com/watch?v=Z6ly4c3YC6o",
  10: {url:"https://www.youtube.com/watch?v=hBrpHmer1qc", start:0, end:7},
  11:"https://www.youtube.com/watch?v=Qp0kFogluvw",
  12: {url:"https://www.youtube.com/watch?v=-Xk7FJd51gI", start:0, end:217},
  13: {url:"https://www.youtube.com/watch?v=I3b8FyV9vZQ", start:47, end:126},
  14: {url:"https://www.youtube.com/watch?v=bY_US1N2S2c", start:24, end:59},
  15:"https://www.youtube.com/watch?v=Q-lnd6SWR5A",
  16: {url:"https://www.youtube.com/shorts/ZwRX_f1ZvxI", start:0, end:34},
  17: {url:"https://www.youtube.com/watch?v=mx5UJjeGdVs", start:280, end:345},
  18:"https://www.youtube.com/watch?v=uJI2O433ETE",
  19: {url:"https://www.youtube.com/watch?v=j7_5RxYIXPc", start:30, end:302},
  20:"https://www.youtube.com/watch?v=0J2gScVrAA4",
  21:"https://www.youtube.com/shorts/SoKMdFfd714",
  22: {url:"https://www.youtube.com/watch?v=eOKwM5nHzj4", start:7, end:52},
  23: {url:"https://www.youtube.com/watch?v=Y3H17rshgZE", start:2, end:47},
  24: {url:"https://www.youtube.com/watch?v=OvPHAdtKtHk", start:20, end:215},
  25: {url:"https://www.youtube.com/watch?v=44d-eYe8QBs", start:59, end:122},
  26:{url:"https://www.youtube.com/watch?v=46LmoouvP34", start:165, end:215},
  27:"https://www.youtube.com/shorts/XCaW3jPUQms",
  28: {url:"https://www.youtube.com/watch?v=84D8bVJWB3s", start:33, end:143},
  29: {url:"https://www.youtube.com/watch?v=aHgtwja2Xlc", start:41, end:58},
  30: {url:"https://www.youtube.com/watch?v=suDvuvet9zU", start:22, end:106},
  31: {url:"https://www.youtube.com/shorts/XxV8q2Qxhrc", start:58, end:133},
  32:"https://www.youtube.com/watch?v=sQ-LeqVdH6A",
  33:{url:"https://www.youtube.com/watch?v=AlTGQrDOd98", start:0, end:24},
  34:{url:"https://www.youtube.com/watch?v=3OYSIWaJJk4", start:29, end:55},
  35:{url:"https://www.youtube.com/watch?v=tzYip9kdVUU", start:3, end:49},
  36:"https://www.youtube.com/watch?v=VCHwZgGPJJA",
  37:{url:"https://www.youtube.com/watch?v=NaKsZos0bIY", start:5, end:87},
  /* 38 took Standing Back Extension on 2026-11-03. A TIKTOK url cannot
     embed -- resolveVideo matches YouTube shapes and direct media files
     only -- so this is a BARE STRING and WATCH DEMO opens a tab, the
     same path 239's Instagram link takes. The clip that was here was
     Band Good Morning's, left behind by the 2026-11-02 collapse that
     moved 38's slots onto 127. */
  38:"https://www.tiktok.com/@brandonbids/video/7335562173516729602?lang=en",
  39:"https://www.youtube.com/watch?v=XJ-gs_BUl40",
  40:"https://www.youtube.com/watch?v=CTAeFLD0Xgc",
  41:"https://www.youtube.com/watch?v=5dJbeSf0_Vk",
  42:{url:"https://www.youtube.com/watch?v=-wD7ThUxUn8", start:32, end:47},
  43: {url:"https://www.youtube.com/watch?v=zGs04z2jIrk", start:5, end:28},
  44:{url:"https://www.youtube.com/watch?v=iOeMmW3_l3s", start:475, end:518},
  45:"https://www.youtube.com/watch?v=4IdU1Dvnsw0",
  46:"https://www.youtube.com/watch?v=iOeMmW3_l3s",
  47: {url:"https://www.youtube.com/watch?v=NtaPROZOcmM", start:319, end:347},
  48: {url:"https://www.youtube.com/watch?v=gfEyrmxbCbw", start:29, end:59},
  49:"https://www.youtube.com/shorts/xz9q5DUiC3I",
  50:"https://www.youtube.com/watch?v=NtaPROZOcmM",
  51:"https://www.youtube.com/watch?v=I2RyubW9UsM",   // replaced cyihFNmsq-A 2026-09-03 (Greg visual): that clip was a tubular band with handles, not a loop band, and 39 had already been moved off it for the same reason
  52:"https://www.youtube.com/watch?v=NtaPROZOcmM",
  53: {url:"https://www.youtube.com/watch?v=0IOLRTdvzSM", start:46, end:100},
  54: {url:"https://www.youtube.com/watch?v=0IOLRTdvzSM", start:24, end:45},
  55: {url:"https://www.youtube.com/watch?v=ybNV36DoRfY", start:0, end:30},
  56: {url:"https://www.youtube.com/watch?v=bLxb3w0c74w", start:28, end:56},
  57:"https://www.youtube.com/watch?v=NtaPROZOcmM",
  58:"https://www.youtube.com/watch?v=NtaPROZOcmM",
  59: {url:"https://www.youtube.com/shorts/YLoZCkChnZY"},   // own clip now; no window, plays whole
  60:"https://www.youtube.com/watch?v=6ffBlaBBWmA",
  61: {url:"https://www.youtube.com/shorts/QohNmAf3xBc"},   // own clip now; no window, plays whole
  62: {url:"https://www.youtube.com/watch?v=6ffBlaBBWmA", start:598, end:602},
  63:"https://www.youtube.com/watch?v=_2xWmYNnFS8",
  64: {url:"https://www.youtube.com/watch?v=C_lfM3v9HOc", start:182, end:246},
  65:"https://www.youtube.com/shorts/knoBudRYK8E",
  66:"https://www.youtube.com/watch?v=02q1lTCrLoc",
  67:"https://www.youtube.com/shorts/64RP6a4zK7Q",
  68: {url:"https://www.youtube.com/watch?v=2LrjmwFDCFI", start:56, end:104},
  69: {url:"https://www.youtube.com/watch?v=R4cYlVkcp7w", start:100, end:123},
  /* 2026-10-13: was a bare-string 6ffBlaBBWmA, which only ever opened a tab.
     Promoted from custom 1016, which Greg prefers -- a window into
     MfjpqCII2Z0, so this one EMBEDS. Same reel as 1015 Ab Twist at [30-42];
     the two windows do not overlap. 70 keeps its id because it carries six
     log references and fills three program slots (core P-F, coreFront P-C,
     coreComp P-G). Only the video moved: 70 is curated comp in EX_COMP_IDS
     while every custom is the ADD form's "iso" default, and it stays OUT of
     EX_UNILATERAL -- Greg watched the clip, it is one continuous alternating
     set, not per-side. */
  70:{url:"https://www.youtube.com/watch?v=MfjpqCII2Z0", start:100, end:125},
  71: {url:"https://www.youtube.com/watch?v=R4cYlVkcp7w", start:123, end:132},
  72: {url:"https://www.youtube.com/watch?v=R4cYlVkcp7w", start:212, end:229},
  73:"https://www.youtube.com/shorts/x2h7QqBYg1U",
  74:{url:"https://www.youtube.com/watch?v=P5TITAsXOKE"},
  75:{url:"https://www.instagram.com/reels/Ded7BmNJfxJ/"},
  76:"https://www.youtube.com/watch?v=6ffBlaBBWmA",
  77:"https://www.youtube.com/watch?v=kPugGvTvl1A",
  78:"https://www.youtube.com/watch?v=91uayvdKAQY",
  79:"https://www.youtube.com/watch?v=3vUbYrbym9w",
  80:"https://www.youtube.com/watch?v=w-XRg2eNop4",
  81:"https://www.youtube.com/watch?v=fSiblzK6qS8",
  82: {url:"https://www.youtube.com/shorts/hNSV3mfPbNo", start:0, end:9},
  83:"https://www.youtube.com/watch?v=zQjbnGXlwH0",
  84:"https://www.youtube.com/watch?v=MpecjmHOVBE",
  85:"https://www.youtube.com/watch?v=k6WI1adIiHM",
  86:"https://www.youtube.com/watch?v=vQhSO8XUULQ",
  87:"https://www.youtube.com/watch?v=ReT_5fnUe6k",
  88:"https://www.youtube.com/watch?v=5DQnW7Cb-1k",
  89:"https://www.youtube.com/watch?v=hE4UsbLMjC8",
  90:"https://www.youtube.com/watch?v=aIKA1PgGA7A",
  91:"https://www.youtube.com/watch?v=CRpDEFu-a9c",
  92:"https://www.youtube.com/watch?v=ELn6SFBMYF8",
  93:"https://www.youtube.com/watch?v=GAoewy0uyUY",
  94:"https://www.youtube.com/watch?v=NO-NevrDrjE",
  95:"https://www.youtube.com/watch?v=BqZIR0PvxxU",
  96:"https://www.youtube.com/watch?v=OvJMG4_nMFc",
  97:"https://www.youtube.com/watch?v=D-SD9mGJ3Ok",
  98:"https://www.youtube.com/watch?v=5K-KlUlPo40",
  99:"https://www.youtube.com/watch?v=W3sp_uGF9XA",
  100:"https://www.youtube.com/watch?v=MGCrywJaOH4",
  101:"https://www.youtube.com/watch?v=HBn-h1bbrV4",
  102:"https://www.youtube.com/watch?v=Wl0tJmZ1ulo",
  103:"https://www.youtube.com/watch?v=SGiQFWDegho",
  104:"https://www.youtube.com/watch?v=W0Q4lt4p1jk",
  105:"https://www.youtube.com/watch?v=oFcIGfPz-dA",
  106:"https://www.youtube.com/watch?v=bd8bc-9DVug",
  107:"https://www.youtube.com/watch?v=GAoewy0uyUY",
  108:"https://www.youtube.com/watch?v=OheKQKfX6hQ",
  109:"https://www.youtube.com/watch?v=vKiut5Q8dAc",
  110:"https://www.youtube.com/watch?v=7xG3MeoLjC0",
  111:"https://www.youtube.com/watch?v=o-ZB93Obc6E",
  112:"https://www.youtube.com/watch?v=0Zl_-ZdOCyQ",
  113:"https://www.youtube.com/watch?v=1x8oxhb0D4E",
  114:"https://www.youtube.com/watch?v=jz47v0Uj1cY",
  115:"https://www.youtube.com/watch?v=v-9qVIOcGCE",
  116:"https://www.youtube.com/watch?v=jz47v0Uj1cY",
  117:"https://www.youtube.com/watch?v=NaKsZos0bIY",
  118:"https://www.youtube.com/watch?v=mxBMZKMBa1o",
  119:"https://www.youtube.com/watch?v=Us5G_UZkNNk",
  120:"https://www.youtube.com/watch?v=NJO5I_ds8vs",
  121:"https://www.youtube.com/watch?v=LtTcXXgeRYo",
  122:"https://www.youtube.com/watch?v=gc8bR85DC2k",
  123: {url:"https://www.youtube.com/watch?v=aWAGhgjSBmI", start:16, end:26},
  124:"https://www.youtube.com/watch?v=wwZmfFB9vrA",
  125:"https://www.youtube.com/watch?v=NO-NevrDrjE",
  126:"https://www.youtube.com/watch?v=tBxxWNtEW7c",
  127:{url:"https://www.youtube.com/watch?v=_V0WOAL0_k0", start:114, end:222},   // the 38->127 collapse moved only the SLOTS; the video stayed a bare string and silently regressed to a 0:00 tab-open. Restored the object form with 38's own proven bounds (2026-11-02)
  128:"https://www.youtube.com/watch?v=NaKsZos0bIY",
  129: {url:"https://www.youtube.com/watch?v=_shs2CkZcAQ", start:0, end:149},
  130:"https://www.youtube.com/watch?v=2QAy7DfDmgA",
  131: {url:"https://www.youtube.com/watch?v=xuit4xL6m7g", start:22, end:57},
  132:"https://www.youtube.com/watch?v=l6OlwHmll3w",
  133:"https://www.youtube.com/watch?v=uej9usJAIUw",
  134:"https://www.youtube.com/watch?v=FVCmVLwRNe0",
  135:"https://www.youtube.com/shorts/Itj4mRNhSRA",
  136:"https://www.youtube.com/shorts/ko7iYb4eVR8",
  137:"https://www.youtube.com/watch?v=x9QWH_1AbP8",
  138:"https://www.youtube.com/shorts/9mz-T6jk35U",
  139:"https://www.youtube.com/watch?v=i18jvfDPgrs",
  140:"https://www.youtube.com/watch?v=0k6z9BKGReg",
  141:"https://www.youtube.com/watch?v=b_lGhdrvac4",
  142:"https://www.youtube.com/watch?v=PXLF19Oqe3M",
  143:"https://www.youtube.com/shorts/s39z6mc55cc",
  144:"https://www.youtube.com/watch?v=qjPN6ElNqpc",
  145:"https://www.youtube.com/watch?v=a5rUdCeTtSE",
  146:"https://www.youtube.com/watch?v=Yi_zNoIsNcc",
  147:"https://www.youtube.com/watch?v=RGqznhXhtJE",
  148:"https://www.youtube.com/watch?v=uutP0eBt51I",
  149:{url:"https://www.youtube.com/shorts/p0NWvRkeMu4"},
  150:"https://www.youtube.com/watch?v=rj6EE7ybnlE",
  151:"https://www.youtube.com/watch?v=Y3CDzx-oj3k",
  152:"https://www.youtube.com/watch?v=tcxMByxhaqo",
  153:"https://www.youtube.com/watch?v=8cTohcawjCM",
  154:"https://www.youtube.com/watch?v=gDQTxEBP_ww",
  155:"https://www.youtube.com/watch?v=FX7AIEkqkNk",
  156:"https://www.youtube.com/watch?v=NWEKKTJEo8s",
  157:"https://www.youtube.com/watch?v=Z64A_Q2aG3U",
  158: {url:"https://www.youtube.com/watch?v=xyHLejrielo", start:84, end:123},
  159:"https://www.youtube.com/shorts/-XCBQ5tHGmA",
  160:"https://www.youtube.com/shorts/-XCBQ5tHGmA",
  161:"https://www.youtube.com/shorts/u2z7Gp83rzQ",
  162:"https://www.youtube.com/shorts/u2z7Gp83rzQ",
  163:"https://www.youtube.com/shorts/AfOBx3v0dJc",
  164:"https://www.youtube.com/watch?v=W8ZSxeNDRx0",
  165: {url:"https://www.youtube.com/watch?v=5YNRp21YXw0", start:170, end:220},
  166:"https://www.youtube.com/watch?v=lhUtyniZD4M",
  167:"https://www.youtube.com/watch?v=t3IXE5JFPvI",
  168:"https://www.youtube.com/watch?v=jkH3WP_a_8E",
  169:"https://www.youtube.com/watch?v=6FONB2sSNQA",
  170:"https://www.youtube.com/watch?v=Iw2UhAot1gA",
  171:"https://www.youtube.com/watch?v=d2GgSoHvIXo",
  172:"https://www.youtube.com/watch?v=i0LN4UcCHUc",
  173:"https://www.youtube.com/watch?v=qXCtsKexOvQ",
  174:"https://www.youtube.com/watch?v=ZVas-oC00EA",
  175:"https://www.youtube.com/watch?v=-c39P9V64tU",
  176:"https://www.youtube.com/watch?v=i0LN4UcCHUc",
  177:"https://www.youtube.com/watch?v=PsBmNkba9yI",
  178:"https://www.youtube.com/watch?v=eskCgvDgu6w",
  179:"https://www.youtube.com/watch?v=1EG7z_qsYNY",
  181:"https://www.youtube.com/watch?v=LqJSszVWabw",
  182:"https://www.youtube.com/watch?v=LqJSszVWabw",
  183:"https://www.youtube.com/watch?v=JkTnzMJpgt4",
  184:"https://www.youtube.com/watch?v=LqJSszVWabw",
  185:"https://www.youtube.com/watch?v=nHqSuHb8WUI",
  186:"https://www.youtube.com/watch?v=KSugyYxzIjg",
  187:"https://www.youtube.com/watch?v=5nL_knb1X1o",
  188:"https://www.youtube.com/watch?v=KSugyYxzIjg",
  189:"https://www.youtube.com/watch?v=KSugyYxzIjg",
  190:"https://www.youtube.com/watch?v=O7dLcHXOQ1c",
  191:"https://www.youtube.com/watch?v=Q-Zrg1bkGCs",
  192:"https://www.youtube.com/watch?v=KSugyYxzIjg",
  193:"https://www.youtube.com/watch?v=KSugyYxzIjg",
  194:"https://www.youtube.com/watch?v=KSugyYxzIjg",
  195:"https://www.youtube.com/watch?v=sFdrokvKN0I",
  196:"https://www.youtube.com/watch?v=jo9ZaKSd_Ow",
  197:"https://www.youtube.com/watch?v=jMa4TmV7QDk",
  198:"https://www.youtube.com/watch?v=f9RqwamykDI",
  199:"https://www.youtube.com/watch?v=L94uwhyOTkQ",
  200:"https://www.youtube.com/watch?v=d7XYZYxQuVM",
  201:"https://www.youtube.com/watch?v=NaKsZos0bIY",
  202:"https://www.youtube.com/watch?v=EuKX-ST2Akw",
  203:"https://www.youtube.com/watch?v=g1sOD9TYrLY",
  204:"https://www.youtube.com/watch?v=-jCfRGIq7QI",
  205:"https://www.youtube.com/watch?v=oGJKC-q5WmY",
  206:"https://www.youtube.com/watch?v=jI1WkcXZde4",
  207:"https://www.youtube.com/watch?v=nYuAB_OCFxQ",
  208:"https://www.youtube.com/watch?v=e8MCkqSb9yY",
  209:"https://www.youtube.com/watch?v=sMTwXMlu6RY",
  210:"https://www.youtube.com/watch?v=IwS1vywdFFI",
  211:"https://www.youtube.com/watch?v=nVlcr_AEOag",
  212:"https://www.youtube.com/watch?v=_V0WOAL0_k0",
  213:"https://www.youtube.com/watch?v=7p-Ma0eksaY",
  214:"https://www.youtube.com/watch?v=I9lvT_fJQIM",
  215:"https://www.youtube.com/watch?v=c2JIMZpTtoA",
  216:{url:"https://www.youtube.com/watch?v=Q-lnd6SWR5A", start:117, end:162},  // pec crossover 1:57–2:42
  217:{url:"https://www.youtube.com/shorts/K6rSbbyAVTo", start:11},             // split squat w/ belt — 3rd move, ~0:11 in
  /* 218/219/224 added 2026-08-24. None is timed, so all three play whole. */
  218:{url:"https://www.youtube.com/shorts/-utR7gQmaMo"},
  219:{url:"https://www.youtube.com/shorts/t95MKRptEX4"},
  /* 220 had NO entry at all until 2026-10-21. Promoted from custom 1014
     "Side Plank Rows", which carried this clip and which Greg prefers.

     220 KEEPS ITS ID because it is PRESCRIBED: three generated workbook
     programs list it as an accessory, so retiring it would empty three
     program slots. The 223/233 rule -- the newer id is the one that moves.

     ONLY THE VIDEO MOVED. 220 keeps the name "Band Side Plank Row" (the
     custom's own spelling was the plural "Side Plank Rows"), keeps CORE,
     and keeps its curated class COMP -- the custom record says "iso",
     which is the ADD form's default rather than a ruling. That is the same
     rule the 2026-10-12 and 2026-10-13 promotions followed, and it is why
     EX_GROUP_OVERRIDE and EX_CLASS_OVERRIDE needed no edit.

     THE WINDOW IS LOAD-BEARING, not a trim. The video is Clench Fitness,
     "5 Innovative Exercises For A Stronger Core" -- five movements in one
     reel -- so a wrong window plays a DIFFERENT EXERCISE, not merely the
     wrong moment. 194-275 is 3:14-4:35, which Greg TIMED BY HAND on
     2026-10-21. Custom 1014 carried 195-270, one second late and five
     seconds short -- the promotion took that window verbatim and he
     corrected it after watching the result. Title confirmed against
     YouTube's oembed endpoint 2026-10-21.

     SO THIS ENTRY IS SUBJECT TO THE 2026-10-14 file:// LIMITATION, and it
     is one of the entries that limitation matters most for. A page opened
     by double-clicking has no origin to send, YouTube's embedded player
     then ignores start and end, and a compilation reel plays from 0:00 --
     the wrong exercise. VideoModal says so: the clip range in amber, one
     line of explanation, and an OPEN AT 3:14 link. Serve the file over
     http:// and the window is honoured.

     220 IS UNILATERAL AND STAYS SO. Greg, 2026-10-21: "you exercise the
     left side and the right side separately." It has been in EX_UNILATERAL
     since before this change, so the third of the three tables needed no
     edit -- but the absence of an edit is now PINNED rather than merely
     true, because a video swap is where sidedness is least obviously in
     play. */
  220:{url:"https://www.youtube.com/watch?v=KxI_ZVT51hA", start:194, end:275},
  /* 221 had NO entry at all until 2026-10-20 -- the same absence that
     caused 233 to be authored beside 223 and 1013 beside 222. Greg's pick:
     Undersun Fitness, "Fire up those Abs | Banded V-Up with Resistance
     Bands". Title confirmed against YouTube's oembed endpoint 2026-10-20.

     THE OBJECT FORM, not a bare string, and the difference is visible on
     screen: a bare-string YouTube link returns embedUrl null and only ever
     opens a tab, while this EMBEDS and plays in-page. It carries no clip
     window -- the video is this one movement, so there is nothing to trim
     past (the 218/219/224 and 240 precedent). No window also means the
     file:// clip limitation from 2026-10-14 cannot reach this entry at all.

     221 STAYS BILATERAL. A V-up lifts both legs and both arms at once, so
     it stays out of EX_UNILATERAL -- the third of the three tables the
     2026-09-15 lesson names, and the one a video edit makes least obvious
     that it is in play. */
  221:{url:"https://www.youtube.com/watch?v=4IiuyO0jBSI"},
  /* 223 had NO entry at all until 2026-10-12 -- the absence is why 233 was
     authored beside it in the first place. It now holds the clip 233 carried,
     and 233 has been reused; see the EXERCISE_NAMES comment on 226-234. */
  223:{url:"https://www.youtube.com/watch?v=CSispgPqROE", start:0,   end:75},
  /* 222 had NO entry at all until 2026-10-13 and read "video pending" --
     the same absence that caused 233 to be authored beside 223. Promoted
     from custom 1013.

     A BARE STRING ON PURPOSE (Greg's call). The URL is a .gif, and
     resolveVideo's direct-file matcher lists mp4/webm/ogv/ogg/mov/m4v only,
     so this falls to the bare-string branch and WATCH DEMO opens it in a
     tab -- exactly how custom 1013 behaved. Adding gif to that matcher
     would be WRONG, not merely out of scope: a <video> tag cannot decode a
     GIF at all, so it would render a black box. Playing it in-page needs an
     imageUrl branch plus an <img> in VideoModal, which was declined as out
     of scope and is recorded in TODO_open_items.md. 1012 Banded Plank Walk
     is the other GIF custom and is in the same position. */
  222:"https://i0.wp.com/post.healthline.com/wp-content/uploads/2021/01/400x400_Resistance_Band_Workout_Abs_Banded_Bird_Dog.gif?h=840",
  224:{url:"https://www.youtube.com/shorts/5eMkKAGm5B0"},
  /* 225 took its FIRST video on 2026-11-03, from Greg, when P37 and P38
     made it Baye's "Front Pulldown" in two programs. It had none before.

     THE OBJECT FORM WITH NO WINDOW -- like 224 directly above, and on the
     221 Band V-Up and 248 Banded Hip Adduction precedent: a bare string
     returns embedUrl null and only ever opens a tab, while the object form
     EMBEDS. Measured by running the shipped resolveVideo on this exact
     url in all three shapes. With no window the 2026-10-14 file://
     limitation cannot reach it, which matters because Greg opens this
     page by double-clicking it. */
  225:{url:"https://www.youtube.com/shorts/Nwp7kKkagIo"},
  // Promoted from customs 1000-1008 (2026-08-12). 226 is not a YouTube link:
  // resolveVideo returns it with embedUrl null and never appends a timestamp,
  // so start/end are carried but inert — kept because they record where in
  // that page's player the movement sits.
  226:{url:"https://programs.jaquishbiomedical.com/x3-hypertrophy/legs-lower-back", start:403, end:608},
  227:{url:"https://www.youtube.com/shorts/K_4VBD7csp0", start:0,    end:29},
  228:{url:"https://www.youtube.com/shorts/K_4VBD7csp0", start:29,   end:50},   // same clip, 2nd move
  229:{url:"https://www.youtube.com/shorts/KQ0_SKLvUkU", start:0,    end:116},
  230:{url:"https://www.youtube.com/watch?v=eZzdrLDpqbo", start:1556, end:1650},
  231:{url:"https://www.youtube.com/shorts/QPZDLanJwEk", start:0,    end:11},
  232:{url:"https://www.youtube.com/shorts/1LrQxgIu1eA", start:0,    end:43},
  233:{url:"https://www.youtube.com/watch?v=alWWqJ8blZg", start:312, end:339},  // side plank lateral raise 5:12-5:39
  234:{url:"https://www.youtube.com/watch?v=5YNRp21YXw0", start:305, end:384},
  /* No clip window on either: neither has been timed. Both play whole. */
  235:{url:"https://www.youtube.com/watch?v=2NZuRdHC9v0"},
  236:{url:"https://www.youtube.com/watch?v=cx8A2AKF_c8"},
  /* Shoulder alternatives, 2026-09-03. Nine of the ten share ONE clip -- the
     ATHLEAN-X band shoulder video -- each windowed to its own segment, so
     WATCH DEMO opens on the movement instead of at the top of a 13-exercise
     reel. Windows are Greg's, read off the video.
     239 is an Instagram reel: resolveVideo finds no YouTube id in it, returns
     embedUrl null, and WatchDemoButton falls back to a plain link that opens
     in a new tab -- the same path 226's Jaquish page takes.
     240 plays WHOLE by decision, not by omission (Greg, 2026-09-03): it is its
     own video rather than a segment of the 13-exercise reel, so there is
     nothing to trim past. Do not "finish" it by adding a window. */
  237:{url:"https://www.youtube.com/watch?v=FtQ8pDdh8ug"},
  238:{url:"https://cfvideo.athleanx.com/2021/02/push-press-pull-apart.mp4"},
  239:{url:"https://www.instagram.com/reels/DVo5cZckmRh/"},
  240:{url:"https://www.youtube.com/watch?v=--Z-GbvQf6U"},
  241:{url:"https://cfvideo.athleanx.com/2021/02/kneeling-up-and-over.mp4"},
  242:{url:"https://cfvideo.athleanx.com/2021/07/short-arc-lateral-raise.mp4"},
  243:{url:"https://cfvideo.athleanx.com/2021/07/cross-body-lateral-raise.mp4"},
  244:{url:"https://cfvideo.athleanx.com/2021/07/Alternating-Bend-Over-Rear-Delt-Pull.mp4"},
  245:{url:"https://cfvideo.athleanx.com/2021/07/banded-high-pull.mp4"},
  246:{url:"https://cfvideo.athleanx.com/2021/07/hip-hugger.mp4"},
  /* 247 carries a CLIP WINDOW, so it needs the OBJECT form to embed --
     and is therefore subject to the 2026-10-14 file:// limitation,
     which VideoModal's amber caption and OPEN AT link already name.
     248 is the object form with NO window, on the 221 Band V-Up
     precedent: a bare string returns embedUrl null and only opens a
     tab, while the object form EMBEDS. That is strictly better than
     how 1024 behaved as a custom, because registerCustomEx writes a
     bare string for a custom with no window. With no window the
     file:// limitation cannot reach 248 at all. */
  247:{url:"https://www.youtube.com/watch?v=2Z67cx5WG4k", start:70, end:100},
  248:{url:"https://www.youtube.com/watch?v=BZKjlZQpx38"},
  /* 249-279 the dumbbell lifts, Greg's clips (2026-11-21). All OBJECT
     form with NO window, on the 221/248 precedent: the object form
     EMBEDS where a bare string only opens a tab, and with no window
     the file:// limitation cannot reach them. */
  249:{url:"https://www.youtube.com/shorts/mTaiQemkEpU"},
  250:{url:"https://www.youtube.com/shorts/138iI2KPWDc"},
  251:{url:"https://www.youtube.com/shorts/atcyT99YDeI"},
  252:{url:"https://www.youtube.com/shorts/CO9ArtEN3DM"},
  253:{url:"https://www.youtube.com/shorts/k6tzKisR3NY"},
  254:{url:"https://www.youtube.com/shorts/6K_N9AGhItQ"},
  255:{url:"https://www.youtube.com/shorts/xyK8UiC-BUw"},
  256:{url:"https://www.youtube.com/watch?v=P_k_h5AIJXw"},
  257:{url:"https://www.youtube.com/shorts/ekEo-BSg0_U"},
  258:{url:"https://www.youtube.com/shorts/ZGjHc9NnJ-4"},
  259:{url:"https://www.youtube.com/shorts/0_2pracXnOs"},
  260:{url:"https://www.youtube.com/shorts/IOOLhrkN_NI"},
  261:{url:"https://www.youtube.com/shorts/dfqQTbZZd_g"},
  262:{url:"https://www.youtube.com/shorts/LsT-bR_zxLo"},
  263:{url:"https://www.youtube.com/shorts/oLyP6sORFOc"},
  264:{url:"https://www.youtube.com/watch?v=KN4AlQpoyHw"},
  265:{url:"https://www.youtube.com/watch?v=Hy5L3-QJETc"},
  266:{url:"https://www.youtube.com/watch?v=D7bMA4WEKMI"},
  267:{url:"https://www.youtube.com/shorts/7ixqAPO6JvU"},
  268:{url:"https://www.youtube.com/shorts/lRYBbchqxtI"},
  269:{url:"https://www.youtube.com/shorts/y6ysC58C8iY"},
  270:{url:"https://www.youtube.com/shorts/oQwnGfZFfzw"},
  271:{url:"https://www.youtube.com/watch?v=3TM-vVWuLYE"},
  272:{url:"https://www.youtube.com/shorts/OHVHQmf1fqE"},
  273:{url:"https://www.youtube.com/shorts/sw4MzpC8l58"},
  274:{url:"https://www.youtube.com/shorts/wdOkFomQNp8"},
  275:{url:"https://www.youtube.com/shorts/E1mG5L9rpFc"},
  276:{url:"https://www.youtube.com/shorts/1uOs1hP3u4A"},
  277:{url:"https://www.youtube.com/watch?v=TfTUk2AjV7g"},
  278:{url:"https://www.youtube.com/shorts/B3WKx-zaWg8"},
  279:{url:"https://www.youtube.com/shorts/G9XfQJPBJVI"},
  280:{url:"https://www.youtube.com/shorts/7YGcFqFMSk4"},
  281:{url:"https://www.youtube.com/watch?v=6Ve6kuUEdpo"},   // "Banded Superman", SPARC Athens; no window, plays whole
};

// ─────────────────────────────────────────────────────────────────────────────
// PROGRAMS
// ─────────────────────────────────────────────────────────────────────────────
const t = (session, slot, technique) => ({ session, slot, technique });

export const PROGRAMS = [
  { id:1, name:"Foundation",
    sessions:{
      C:{primary:{chestComp:1,chestIso:9},accessories:{back:34,triceps:147,biceps:131,forearms:157,neck:177,calves:167,coreFront:59, glutes: 78}},
      D:{primary:{backComp:21,backIso:28},accessories:{chest:6,triceps:148,biceps:133,calves:168,coreBack:42, hams: 117, quads:107, glutes:87}},
      E:{primary:{triComp:149,triIso:144},accessories:{chest:3,back:33,biceps:130,forearms:163,neck:179,calves:169,coreSides:72}},
      F:{primary:{biComp:134,biIso:129},accessories:{chest:11,back:25,triceps:152,calves:170,core:63, shoulders: 43, quads:102, hams:123}},
      G:{primary:{coreComp:64,coreIso:62},accessories:{chest:2,back:39,triceps:145,biceps:136,forearms:165,neck:181,calves:171, quads: 97}},
    },
    techniques:{
      week1:[t("C","chestComp","1_quarter_reps"),t("D","backComp","negative_accentuated")],
      week2:[t("E","triIso","super_slow"),t("F","biComp","drop_set")],
      week3:[t("G","coreIso","isometric_hold"),t("C","chestIso","rest_pause")],
      week4:[t("D","backIso","partials"),t("E","triComp","forced_reps")],
      week5:[t("F","biIso","mechanical_drop_set"),t("G","coreComp","pre_exhaustion")],
    },
  },
  { id:2, name:"Low-to-High",
    sessions:{
      C:{primary:{chestComp:2,chestIso:10},accessories:{back:33,triceps:148,biceps:133,forearms:158,neck:178,calves:168,coreFront:60, glutes: 79}},
      D:{primary:{backComp:22,backIso:29},accessories:{chest:7,triceps:151,biceps:130,calves:169,coreBack:71, hams: 118, quads:108, glutes:88}},
      E:{primary:{triComp:150,triIso:145},accessories:{chest:4,back:34,biceps:132,forearms:164,neck:179,calves:170,coreSides:66}},
      F:{primary:{biComp:135,biIso:130},accessories:{chest:12,back:26,triceps:154,calves:171,core:65, shoulders: 44, quads:103, hams:124}},
      G:{primary:{coreComp:64,coreIso:61},accessories:{chest:5,back:40,triceps:146,biceps:137,forearms:166,neck:182,calves:172, quads: 98}},
    },
    techniques:{
      week1:[t("C","chestIso","super_slow"),t("D","backComp","drop_set")],
      week2:[t("E","triComp","negative_accentuated"),t("F","biIso","isometric_hold")],
      week3:[t("G","coreComp","1_quarter_reps"),t("C","chestComp","rest_pause")],
      week4:[t("D","backIso","forced_reps"),t("E","triIso","partials")],
      week5:[t("F","biComp","pre_exhaustion"),t("G","coreIso","mechanical_drop_set")],
    },
  },
  { id:3, name:"High-to-Low",
    sessions:{
      C:{primary:{chestComp:3,chestIso:11},accessories:{back:22,triceps:151,biceps:132,forearms:159,neck:179,calves:169,coreFront:61, glutes: 80}},
      D:{primary:{backComp:23,backIso:30},accessories:{chest:5,triceps:152,biceps:134,calves:170,coreBack:75, hams: 119, quads:109, glutes:89}},
      E:{primary:{triComp:153,triIso:146},accessories:{chest:8,back:35,biceps:129,forearms:161,neck:181,calves:171,coreSides:67}},
      F:{primary:{biComp:138,biIso:131},accessories:{chest:13,back:27,triceps:155,calves:172,core:69, shoulders: 45, quads:104, hams:125}},
      G:{primary:{coreComp:65,coreIso:75},accessories:{chest:6,back:41,triceps:149,biceps:138,forearms:157,neck:183,calves:173, quads: 99}},
    },
    techniques:{
      week1:[t("D","backIso","isometric_hold"),t("E","triComp","1_quarter_reps")],
      week2:[t("F","biIso","super_slow"),t("G","coreComp","forced_reps")],
      week3:[t("C","chestComp","drop_set"),t("D","backComp","partials")],
      week4:[t("E","triIso","rest_pause"),t("F","biComp","mechanical_drop_set")],
      week5:[t("G","coreIso","negative_accentuated"),t("C","chestIso","pre_exhaustion")],
    },
  },
  { id:4, name:"Single-Arm Focus",
    sessions:{
      C:{primary:{chestComp:4,chestIso:12},accessories:{back:21,triceps:152,biceps:133,forearms:160,neck:179,calves:170,coreFront:62, glutes: 81}},
      D:{primary:{backComp:24,backIso:33},accessories:{chest:8,triceps:154,biceps:132,calves:171,coreBack:69, hams: 120, quads:110, glutes:90}},
      E:{primary:{triComp:149,triIso:147},accessories:{chest:6,back:28,biceps:135,forearms:162,neck:182,calves:172,coreSides:68}},
      F:{primary:{biComp:139,biIso:132},accessories:{chest:14,back:23,triceps:156,calves:173,core:70, shoulders: 46, quads:105, hams:126}},
      G:{primary:{coreComp:66,coreIso:59},accessories:{chest:9,back:29,triceps:150,biceps:140,forearms:164,neck:184,calves:174, quads: 100}},
    },
    techniques:{
      week1:[t("E","triIso","partials"),t("F","biComp","1_quarter_reps")],
      week2:[t("G","coreComp","super_slow"),t("C","chestComp","isometric_hold")],
      week3:[t("D","backComp","rest_pause"),t("E","triComp","drop_set")],
      week4:[t("F","biIso","negative_accentuated"),t("G","coreIso","forced_reps")],
      week5:[t("C","chestIso","mechanical_drop_set"),t("D","backIso","pre_exhaustion")],
    },
  },
  { id:5, name:"Overhead Emphasis",
    sessions:{
      C:{primary:{chestComp:5,chestIso:13},accessories:{back:39,triceps:154,biceps:131,forearms:161,neck:181,calves:171,coreFront:69, glutes: 82}},
      D:{primary:{backComp:25,backIso:34},accessories:{chest:14,triceps:155,biceps:131,calves:172,coreBack:76, hams: 121, quads:111, glutes:91}},
      E:{primary:{triComp:150,triIso:148},accessories:{chest:1,back:36,biceps:133,forearms:163,neck:183,calves:173,coreSides:74}},
      F:{primary:{biComp:142,biIso:133},accessories:{chest:15,back:31,triceps:144,calves:174,core:73, shoulders: 47, quads:106, hams:127}},
      G:{primary:{coreComp:67,coreIso:71},accessories:{chest:10,back:42,triceps:148,biceps:141,forearms:165,neck:177,calves:175, quads: 101}},
    },
    techniques:{
      week1:[t("F","biIso","forced_reps"),t("G","coreComp","partials")],
      week2:[t("C","chestIso","1_quarter_reps"),t("D","backComp","super_slow")],
      week3:[t("E","triIso","mechanical_drop_set"),t("F","biComp","rest_pause")],
      week4:[t("G","coreIso","isometric_hold"),t("C","chestComp","drop_set")],
      week5:[t("D","backIso","negative_accentuated"),t("E","triComp","pre_exhaustion")],
    },
  },
  { id:6, name:"Squeeze & Contract",
    sessions:{
      C:{primary:{chestComp:6,chestIso:16},accessories:{back:28,triceps:155,biceps:129,forearms:162,neck:182,calves:172,coreFront:70, glutes: 83}},
      D:{primary:{backComp:26,backIso:35},accessories:{chest:15,triceps:156,biceps:136,calves:173,coreBack:73, hams: 122, quads:112, glutes:92}},
      E:{primary:{triComp:153,triIso:151},accessories:{chest:2,back:37,biceps:134,forearms:164,neck:184,calves:174,coreSides:77}},
      F:{primary:{biComp:134,biIso:136},accessories:{chest:16,back:32,triceps:147,calves:175,core:76, shoulders: 48, quads:107, hams:128}},
      G:{primary:{coreComp:68,coreIso:72},accessories:{chest:11,back:30,triceps:145,biceps:129,forearms:166,neck:178,calves:176, quads: 102}},
    },
    techniques:{
      week1:[t("G","coreIso","pre_exhaustion"),t("C","chestComp","mechanical_drop_set")],
      week2:[t("D","backIso","1_quarter_reps"),t("E","triIso","drop_set")],
      week3:[t("F","biIso","forced_reps"),t("G","coreComp","super_slow")],
      week4:[t("C","chestIso","isometric_hold"),t("D","backComp","rest_pause")],
      week5:[t("E","triComp","negative_accentuated"),t("F","biComp","partials")],
    },
  },
  { id:7, name:"Unilateral Drive",
    sessions:{
      C:{primary:{chestComp:7,chestIso:18},accessories:{back:25,triceps:156,biceps:130,forearms:163,neck:183,calves:173,coreFront:71, glutes: 84}},
      D:{primary:{backComp:27,backIso:39},accessories:{chest:17,triceps:144,biceps:137,calves:174,coreBack:74, hams: 123, quads:113, glutes:93}},
      E:{primary:{triComp:149,triIso:152},accessories:{chest:9,back:127,biceps:140,forearms:165,neck:177,calves:175,coreSides:63}},
      F:{primary:{biComp:135,biIso:137},accessories:{chest:17,back:22,triceps:148,calves:176,core:77, shoulders: 49, quads:108, hams:117}},
      G:{primary:{coreComp:69,coreIso:62},accessories:{chest:12,back:33,triceps:150,biceps:142,forearms:157,neck:179,calves:167, quads: 103}},
    },
    techniques:{
      week1:[t("C","chestComp","drop_set"),t("D","backIso","super_slow")],
      week2:[t("E","triIso","1_quarter_reps"),t("F","biIso","negative_accentuated")],
      week3:[t("G","coreComp","rest_pause"),t("C","chestIso","forced_reps")],
      week4:[t("D","backComp","mechanical_drop_set"),t("E","triComp","isometric_hold")],
      week5:[t("F","biComp","partials"),t("G","coreIso","pre_exhaustion")],
    },
  },
  { id:8, name:"Tempo & Control",
    sessions:{
      C:{primary:{chestComp:8,chestIso:9},accessories:{back:35,triceps:144,biceps:131,forearms:164,neck:184,calves:174,coreFront:76, glutes: 85}},
      D:{primary:{backComp:31,backIso:40},accessories:{chest:19,triceps:147,biceps:131,calves:175,coreBack:42, hams: 124, quads:114, glutes:94}},
      E:{primary:{triComp:150,triIso:154},accessories:{chest:10,back:21,biceps:143,forearms:166,neck:178,calves:176,coreSides:64}},
      F:{primary:{biComp:138,biIso:140},accessories:{chest:18,back:34,triceps:146,calves:167,core:59, shoulders: 50, quads:109, hams:118}},
      G:{primary:{coreComp:70,coreIso:60},accessories:{chest:13,back:26,triceps:153,biceps:129,forearms:158,neck:179,calves:168, quads: 104}},
    },
    techniques:{
      week1:[t("E","triComp","super_slow"),t("F","biComp","1_quarter_reps")],
      week2:[t("G","coreIso","drop_set"),t("C","chestIso","isometric_hold")],
      week3:[t("D","backComp","forced_reps"),t("E","triIso","partials")],
      week4:[t("F","biIso","pre_exhaustion"),t("G","coreComp","negative_accentuated")],
      week5:[t("C","chestComp","rest_pause"),t("D","backIso","mechanical_drop_set")],
    },
  },
  { id:9, name:"Rotation & Reach",
    sessions:{
      C:{primary:{chestComp:14,chestIso:10},accessories:{back:26,triceps:145,biceps:130,forearms:165,neck:177,calves:175,coreFront:60, glutes: 86}},
      D:{primary:{backComp:32,backIso:41},accessories:{chest:20,triceps:148,biceps:130,calves:176,coreBack:69, hams: 125, quads:115, glutes:95}},
      E:{primary:{triComp:153,triIso:155},accessories:{chest:11,back:22,biceps:141,forearms:157,neck:179,calves:167,coreSides:65}},
      F:{primary:{biComp:139,biIso:141},accessories:{chest:19,back:35,triceps:149,calves:168,core:61, shoulders: 52, quads:110, hams:119}},
      G:{primary:{coreComp:73,coreIso:61},accessories:{chest:1,back:27,triceps:155,biceps:135,forearms:159,neck:181,calves:169, quads: 105}},
    },
    techniques:{
      week1:[t("F","biIso","rest_pause"),t("G","coreComp","partials")],
      week2:[t("C","chestComp","pre_exhaustion"),t("D","backIso","1_quarter_reps")],
      week3:[t("E","triIso","super_slow"),t("F","biComp","forced_reps")],
      week4:[t("G","coreIso","drop_set"),t("C","chestIso","negative_accentuated")],
      week5:[t("D","backComp","isometric_hold"),t("E","triComp","mechanical_drop_set")],
    },
  },
  { id:10, name:"Full-Range Strength",
    sessions:{
      C:{primary:{chestComp:15,chestIso:11},accessories:{back:24,triceps:146,biceps:131,forearms:166,neck:178,calves:176,coreFront:61, glutes: 87}},
      D:{primary:{backComp:36,backIso:42},accessories:{chest:1,triceps:149,biceps:129,calves:167,coreBack:75, hams: 126, quads:116, glutes:96}},
      E:{primary:{triComp:149,triIso:156},accessories:{chest:12,back:23,biceps:142,forearms:158,neck:179,calves:168,coreSides:72}},
      F:{primary:{biComp:142,biIso:143},accessories:{chest:20,back:36,triceps:151,calves:169,core:62, shoulders: 53, quads:111, hams:120}},
      G:{primary:{coreComp:74,coreIso:62},accessories:{chest:2,back:28,triceps:156,biceps:136,forearms:160,neck:182,calves:170, quads: 106}},
    },
    techniques:{
      week1:[t("G","coreComp","negative_accentuated"),t("C","chestIso","partials")],
      week2:[t("D","backComp","pre_exhaustion"),t("E","triComp","drop_set")],
      week3:[t("F","biComp","super_slow"),t("G","coreIso","rest_pause")],
      week4:[t("C","chestComp","forced_reps"),t("D","backIso","isometric_hold")],
      week5:[t("E","triIso","1_quarter_reps"),t("F","biIso","mechanical_drop_set")],
    },
  },
  { id:11, name:"Stretch & Contract",
    sessions:{
      C:{primary:{chestComp:17,chestIso:12},accessories:{back:27,triceps:147,biceps:130,forearms:157,neck:179,calves:167,coreFront:62, glutes: 88}},
      D:{primary:{backComp:37,backIso:28},accessories:{chest:2,triceps:150,biceps:141,calves:168,coreBack:76, hams: 127, quads:97, glutes:78}},
      E:{primary:{triComp:150,triIso:144},accessories:{chest:13,back:24,biceps:143,forearms:159,neck:181,calves:169,coreSides:73}},
      F:{primary:{biComp:134,biIso:129},accessories:{chest:3,back:29,triceps:152,calves:170,core:71, shoulders: 56, quads:112, hams:121}},
      G:{primary:{coreComp:76,coreIso:59},accessories:{chest:4,back:37,triceps:145,biceps:137,forearms:161,neck:183,calves:171, quads: 107}},
    },
    techniques:{
      week1:[t("C","chestComp","isometric_hold"),t("D","backIso","drop_set")],
      week2:[t("E","triIso","mechanical_drop_set"),t("F","biComp","super_slow")],
      week3:[t("G","coreIso","1_quarter_reps"),t("C","chestIso","forced_reps")],
      week4:[t("D","backComp","partials"),t("E","triComp","rest_pause")],
      week5:[t("F","biIso","pre_exhaustion"),t("G","coreComp","negative_accentuated")],
    },
  },
  { id:12, name:"Peak Intensity",
    sessions:{
      C:{primary:{chestComp:19,chestIso:13},accessories:{back:29,triceps:148,biceps:133,forearms:158,neck:179,calves:168,coreFront:69, glutes: 89}},
      D:{primary:{backComp:127,backIso:30},accessories:{chest:3,triceps:151,biceps:143,calves:169,coreBack:42, hams: 128, quads:98, glutes:79}},
      E:{primary:{triComp:153,triIso:145},accessories:{chest:14,back:40,biceps:139,forearms:160,neck:182,calves:170,coreSides:64}},
      F:{primary:{biComp:135,biIso:130},accessories:{chest:4,back:41,triceps:154,calves:171,core:75, shoulders: 57, quads:113, hams:122}},
      G:{primary:{coreComp:77,coreIso:71},accessories:{chest:15,back:127,triceps:146,biceps:134,forearms:162,neck:184,calves:172, quads: 108}},
    },
    techniques:{
      week1:[t("D","backComp","1_quarter_reps"),t("E","triIso","pre_exhaustion")],
      week2:[t("F","biComp","negative_accentuated"),t("G","coreComp","isometric_hold")],
      week3:[t("C","chestIso","super_slow"),t("D","backIso","forced_reps")],
      week4:[t("E","triComp","drop_set"),t("F","biIso","rest_pause")],
      week5:[t("G","coreIso","mechanical_drop_set"),t("C","chestComp","partials")],
    },
  },
  // PROGRAM 13 — Z: Nautilus Beginner
  // ──────────────────────────────────────────────────────────
  // Key: Straight arm pullover, Bench press, Bent-over row,
  //      Overhead press, Biceps curl, Leg curl, Leg press
  {
    id: 13,
    name: "Program 13 — Beginner",
    sessions: {
      C: {
        primary:     {  chestComp: 19 , chestIso: 13},
        accessories: { back: 43, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     {  backComp: 23  , backIso: 28},
        accessories: { chest: 3, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 144},
        accessories: { chest: 6, back: 34, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 134  , biIso: 129},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { legComp: 97 , legIso: 121},
        accessories: { quads: 110, back: 37, triceps: 145, biceps: 136, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [13, 19, 23, 28, 144, 129, 157, 177]
    },
    techniques: {
      week1: [ t("C","chestComp","1_quarter_reps"),       t("D","backComp","negative_accentuated") ],
      week2: [ t("E","triIso","super_slow"),               t("F","biComp","drop_set")               ],
      week3: [ t("G","legIso","isometric_hold"),          t("C","chestIso","rest_pause")           ],
      week4: [ t("D","backIso","partials"),                t("E","triComp","forced_reps")           ],
      week5: [ t("F","biIso","mechanical_drop_set"),       t("G","legComp","pre_exhaustion")       ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 14 — Y: Nautilus Expanded Beginner
  // ──────────────────────────────────────────────────────────
  // Key: Leg curl/ext/press, Pullover, Bench press, Bent-over row,
  //      Overhead press, Biceps curl, Triceps extension, Wrist curl,
  //      Standing calf raise, Trunk curl
  {
    id: 14,
    name: "Program 14 — Expanded Beginner",
    sessions: {
      C: {
        primary:     {   chestComp: 2  , chestIso: 9},
        accessories: { back: 43, triceps: 148, biceps: 132, forearms: 157, neck: 178, calves: 167, coreFront: 60 }
      },
      D: {
        primary:     {  backComp: 21  , backIso: 30},
        accessories: { chest: 4, triceps: 144, biceps: 133, forearms: 158, neck: 179, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 149 , triIso: 145},
        accessories: { chest: 7, back: 35, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 66 }
      },
      F: {
        primary:     {  biComp: 142  , biIso: 129},
        accessories: { chest: 12, back: 27, triceps: 151, forearms: 160, neck: 181, calves: 170, core: 64 }
      },
      G: {
        primary:     { legComp: 116 , legIso: 122},
        accessories: { quads: 110, core: 61, triceps: 146, biceps: 135, forearms: 165, neck: 182, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [9, 2, 21, 145, 129, 157, 178, 167]
    },
    techniques: {
      week1: [ t("D","backIso","super_slow"),              t("E","triComp","1_quarter_reps")        ],
      week2: [ t("F","biIso","drop_set"),                  t("G","legComp","isometric_hold")       ],
      week3: [ t("C","chestIso","negative_accentuated"),   t("D","backComp","rest_pause")           ],
      week4: [ t("E","triIso","pre_exhaustion"),           t("F","biComp","partials")               ],
      week5: [ t("G","legIso","forced_reps"),             t("C","chestComp","mechanical_drop_set") ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 15 — X: Full-Body Power
  // ──────────────────────────────────────────────────────────
  // Key: Chest press, Split squat (L/R), Bent-over row, Deadlift,
  //      Triceps press, Biceps curl, Calf raise, Overhead press
  {
    id: 15,
    name: "Program 15 — Full-Body Power",
    sessionFocus: {
      C:{label:"FULL BODY", color:"#a78bfa"},
      D:{label:"FULL BODY", color:"#a78bfa"},
      E:{label:"FULL BODY", color:"#a78bfa"},
      F:{label:"FULL BODY", color:"#a78bfa"},
      G:{label:"FULL BODY", color:"#a78bfa"},
    },
    sessions: {
      C: {
        primary:     {  chestComp: 1  , chestIso: 10},
        accessories: { back: 44, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     { hinge: 185, backComp: 23  },
        accessories: { chest: 3, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 149 , triIso: 144},
        accessories: { chest: 6, back: 34, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 134  , biIso: 129},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { legComp: 102 , legIso: 121},
        accessories: { chest: 2, back: 37, triceps: 145, biceps: 135, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [10, 1, 23, 144, 129, 157, 177, 167]
    },
    techniques: {
      week1: [ t("E","triIso","forced_reps"),              t("F","biIso","super_slow")              ],
      week2: [ t("G","legIso","1_quarter_reps"),          t("C","chestComp","isometric_hold")      ],
      week3: [ t("D","backComp","drop_set"),               t("E","triComp","rest_pause")            ],
      week4: [ t("F","biComp","negative_accentuated"),     t("G","legComp","partials")             ],
      week5: [ t("C","chestIso","mechanical_drop_set"),    t("D","hinge","pre_exhaustion")        ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 16 — W: Classic Compound
  // ──────────────────────────────────────────────────────────
  // Key: Leg curl/ext/press, Calf raise, Bench press, Bent-over row,
  //      Lateral raise, Shoulder shrug, Bent arm fly, Triceps ext,
  //      Biceps curl, Trunk curl
  {
    id: 16,
    name: "Program 16 — Classic Compound",
    sessions: {
      C: {
        primary:     {  chestComp: 14 , chestIso: 10},
        accessories: { shoulders: 48, triceps: 147, biceps: 132, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     {  backComp: 25  , backIso: 29},
        accessories: { back: 40, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 146},
        accessories: { chest: 6, back: 34, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 139  , biIso: 129},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { legComp: 99  , legIso: 123},
        accessories: { quads: 110, core: 60, triceps: 145, biceps: 135, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [10, 14, 25, 146, 129, 157, 177, 167]
    },
    techniques: {
      week1: [ t("F","biComp","rest_pause"),               t("G","legIso","1_quarter_reps")        ],
      week2: [ t("C","chestIso","drop_set"),               t("D","backIso","super_slow")            ],
      week3: [ t("E","triComp","mechanical_drop_set"),     t("F","biIso","negative_accentuated")    ],
      week4: [ t("G","legComp","pre_exhaustion"),         t("C","chestComp","forced_reps")         ],
      week5: [ t("D","backComp","isometric_hold"),         t("E","triIso","partials")               ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 17 — V: Posterior Chain Focus
  // ──────────────────────────────────────────────────────────
  // Key: Leg extension, Stiff-leg deadlift, Calf raise, Bent arm
  //      pullover, Incline bench press, Pulldown, Bent-over raise,
  //      Triceps extension, Negative chin-up, Negative dip,
  //      Side bend, Reverse trunk curl
  {
    id: 17,
    name: "Program 17 — Posterior Chain",
    sessions: {
      C: {
        primary:     {  chestComp: 3  , chestIso: 13},
        accessories: { back: 34, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 60 }
      },
      D: {
        primary:     {  backComp: 119 , backIso: 29},
        accessories: { chest: 39, triceps: 144, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 61 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 148},
        accessories: { lats: 31, back: 35, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 142  , biIso: 132},
        accessories: { chest: 8, back: 22, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 64 }
      },
      G: {
        primary:     { legComp: 97  , legIso: 109},
        accessories: { chest: 2, back: 37, triceps: 145, biceps: 136, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [13, 3, 29, 148, 132, 157, 177, 167]
    },
    techniques: {
      week1: [ t("G","legComp","1_quarter_reps"),         t("C","chestIso","super_slow")           ],
      week2: [ t("D","backIso","isometric_hold"),          t("E","triIso","drop_set")               ],
      week3: [ t("F","biIso","partials"),                  t("G","legIso","rest_pause")            ],
      week4: [ t("C","chestComp","negative_accentuated"),  t("D","backComp","mechanical_drop_set")  ],
      week5: [ t("E","triComp","pre_exhaustion"),          t("F","biComp","forced_reps")            ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 18 — U: Balanced Full-Body
  // ──────────────────────────────────────────────────────────
  // Key: Squat, Calf raise (standing + seated), Leg extension/curl,
  //      Prone back raise / Stiff-leg deadlift, Pulldown, Front raise,
  //      Lateral raise / Bent arm fly, Biceps curl / Triceps ext,
  //      Bench press / Bent-over row, Four-way neck
  {
    id: 18,
    name: "Program 18 — Balanced Full-Body",
    sessionFocus: {
      C:{label:"FULL BODY", color:"#a78bfa"},
      D:{label:"FULL BODY", color:"#a78bfa"},
      E:{label:"FULL BODY", color:"#a78bfa"},
      F:{label:"FULL BODY", color:"#a78bfa"},
      G:{label:"FULL BODY", color:"#a78bfa"},
    },
    sessions: {
      C: {
        primary:     {  chestComp: 19 , chestIso: 11},
        accessories: { shoulders: 47, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     {  backComp: 119 , backIso: 28},
        accessories: { shoulders: 48, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 145},
        accessories: { chest: 6, back: 35, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 134  , biIso: 129},
        accessories: { lats: 23, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { legComp: 97  , legIso: 110},
        accessories: { hams: 121, back: 37, triceps: 146, biceps: 135, forearms: 165, neck: 184, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [11, 19, 28, 145, 129, 157, 177, 167]
    },
    techniques: {
      week1: [ t("C","chestIso","isometric_hold"),         t("D","backComp","1_quarter_reps")       ],
      week2: [ t("E","triComp","super_slow"),              t("F","biIso","partials")                ],
      week3: [ t("G","legIso","drop_set"),                t("C","chestComp","rest_pause")          ],
      week4: [ t("D","backIso","pre_exhaustion"),          t("E","triIso","negative_accentuated")   ],
      week5: [ t("F","biComp","mechanical_drop_set"),      t("G","legComp","forced_reps")          ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 19 — T: Negative Emphasis
  // ──────────────────────────────────────────────────────────
  // Key: Leg extension, Leg press, Calf raise, Stiff-leg deadlift,
  //      Straight arm pullover, Bench press / Overhead press,
  //      Negative chin-up, Negative dip
  {
    id: 19,
    name: "Program 19 — Negative Emphasis",
    sessions: {
      C: {
        primary:     {  chestComp: 2  , chestIso: 13},
        accessories: { back: 34, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     {  backComp: 31  , backIso: 30},
        accessories: { chest: 43, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 144},
        accessories: { chest: 6, back: 35, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 142  , biIso: 129},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { hinge: 119, legComp: 97  },
        accessories: { quads: 110, back: 37, triceps: 145, biceps: 135, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [13, 2, 30, 144, 129, 157, 177, 167]
    },
    techniques: {
      week1: [ t("D","backIso","partials"),                t("E","triComp","1_quarter_reps")        ],
      week2: [ t("F","biComp","super_slow"),               t("G","legComp","negative_accentuated") ],
      week3: [ t("C","chestComp","isometric_hold"),        t("D","backComp","drop_set")             ],
      week4: [ t("E","triIso","mechanical_drop_set"),      t("F","biIso","rest_pause")              ],
      week5: [ t("G","hinge","pre_exhaustion"),          t("C","chestIso","forced_reps")          ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 20 — S: Superset Pairs
  // ──────────────────────────────────────────────────────────
  // Key: Leg curl / Leg extension, Squat, Calf raise,
  //      Bench press / Negative dip, Negative chin-up / Biceps curl,
  //      Lateral raise / Bent arm fly, Overhead press / Triceps ext,
  //      Trunk curl / Reverse trunk curl
  {
    id: 20,
    name: "Program 20 — Superset Pairs",
    sessions: {
      C: {
        primary:     {   chestComp: 19 , chestIso: 9},
        accessories: { shoulders: 48, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     {  backComp: 31  , backIso: 28},
        accessories: { chest: 43, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 61 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 145},
        accessories: { chest: 6, back: 34, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 134  , biIso: 129},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { legComp: 97  , legIso: 121},
        accessories: { quads: 110, core: 60, triceps: 146, biceps: 135, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [9, 19, 28, 145, 129, 157, 177, 167]
    },
    techniques: {
      week1: [ t("E","triIso","super_slow"),               t("F","biComp","1_quarter_reps")         ],
      week2: [ t("G","legComp","drop_set"),               t("C","chestComp","isometric_hold")      ],
      week3: [ t("D","backIso","negative_accentuated"),    t("E","triComp","partials")              ],
      week4: [ t("F","biIso","rest_pause"),                t("G","legIso","mechanical_drop_set")   ],
      week5: [ t("C","chestIso","pre_exhaustion"),         t("D","backComp","forced_reps")          ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 21 — R: Strength Essentials
  // ──────────────────────────────────────────────────────────
  // Key: Stiff-leg deadlift, Leg extension, Leg curl,
  //      Straight arm pullover, Biceps curl, Triceps pushdown,
  //      Reverse curl
  {
    id: 21,
    name: "Program 21 — Strength Essentials",
    sessions: {
      C: {
        primary:     {  chestComp: 5  , chestIso: 13},
        accessories: { back: 34, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 60 }
      },
      D: {
        primary:     {  backComp: 119 , backIso: 29},
        accessories: { chest: 3, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 149 , triIso: 144},
        accessories: { chest: 6, back: 35, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 68 }
      },
      F: {
        primary:     {  biComp: 134  , biIso: 129},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     { legComp: 115 , legIso: 121},
        accessories: { chest: 2, back: 37, triceps: 145, biceps: 135, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [13, 5, 29, 144, 129, 157, 177, 167]
    },
    techniques: {
      week1: [ t("F","biIso","1_quarter_reps"),            t("G","legComp","super_slow")           ],
      week2: [ t("C","chestComp","partials"),              t("D","backIso","drop_set")              ],
      week3: [ t("E","triIso","rest_pause"),               t("F","biComp","isometric_hold")         ],
      week4: [ t("G","legIso","negative_accentuated"),    t("C","chestIso","mechanical_drop_set")  ],
      week5: [ t("D","backComp","pre_exhaustion"),         t("E","triComp","forced_reps")           ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 22 — Q: Minimalist Strength
  // ──────────────────────────────────────────────────────────
  // Key: Squat, Calf raise, Lateral raise, Negative chin-up,
  //      Negative dip, Shoulder shrug, Trunk curl
  {
    id: 22,
    name: "Program 22 — Minimalist Strength",
    sessions: {
      C: {
        primary:     {  chestComp: 1  , chestIso: 12},
        accessories: { back: 48, triceps: 147, biceps: 131, forearms: 157, neck: 177, calves: 167, coreFront: 59 }
      },
      D: {
        primary:     {  backComp: 31  , backIso: 28},
        accessories: { back: 40, triceps: 148, biceps: 133, forearms: 158, neck: 178, calves: 168, coreBack: 42 }
      },
      E: {
        primary:     { triComp: 150 , triIso: 144},
        accessories: { chest: 6, back: 34, biceps: 130, forearms: 159, neck: 179, calves: 169, coreSides: 72 }
      },
      F: {
        primary:     {  biComp: 139  , biIso: 132},
        accessories: { chest: 11, back: 26, triceps: 152, forearms: 160, neck: 179, calves: 170, core: 63 }
      },
      G: {
        primary:     {  legComp: 97  , coreIso: 60},
        accessories: { chest: 2, back: 37, triceps: 145, biceps: 135, forearms: 165, neck: 181, calves: 171 }
      },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [12, 1, 28, 144, 132, 157, 177, 167]
    },
    techniques: {
      week1: [ t("G","coreIso","1_quarter_reps"),          t("C","chestIso","super_slow")           ],
      week2: [ t("D","backComp","isometric_hold"),         t("E","triIso","drop_set")               ],
      week3: [ t("F","biIso","negative_accentuated"),      t("G","legComp","rest_pause")           ],
      week4: [ t("C","chestComp","forced_reps"),           t("D","backIso","mechanical_drop_set")   ],
      week5: [ t("E","triComp","partials"),                t("F","biComp","pre_exhaustion")         ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 23 — Big Five (Body by Science)
  // Full-body HIT: Chest Press, Lat Pulldown, Bent-Over Row,
  // Band Squat, Overhead Press — all sessions identical.
  {
    id: 23,
    name: "Program 23 — Big Five (Body by Science)",
    // ONE full-body session, repeated. Never derive it per split: the Lat
    // Pulldown and the Bent-Over Row are BOTH back compounds, and the
    // derivation keeps only one per muscle. See getSessionEx.
    fullBody: true,
    sessionFocus: {
      C:{label:"FULL BODY", color:"#a78bfa"},
      D:{label:"FULL BODY", color:"#a78bfa"},
      E:{label:"FULL BODY", color:"#a78bfa"},
      F:{label:"FULL BODY", color:"#a78bfa"},
      G:{label:"FULL BODY", color:"#a78bfa"},
    },
    sessions: {
      C: { primary:{chestComp:1,backComp:28}, accessories:{back:23,legComp:97,shoulderComp:43} },
      D: { primary:{chestComp:1,backComp:28}, accessories:{back:23,legComp:97,shoulderComp:43} },
      E: { primary:{chestComp:1,backComp:28}, accessories:{back:23,legComp:97,shoulderComp:43} },
      F: { primary:{chestComp:1,backComp:28}, accessories:{back:23,legComp:97,shoulderComp:43} },
      G: { primary:{chestComp:1,backComp:28}, accessories:{back:23,legComp:97,shoulderComp:43} },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [1, 28, 23, 97, 43]
    },
    techniques: {
      week1: [ t("C","chestComp","m_set"),               t("D","backComp","super_slow")           ],
      week2: [ t("E","legComp","1_quarter_reps"),         t("F","back","drop_set")                ],
      week3: [ t("G","shoulderComp","rest_pause"),        t("C","backComp","negative_accentuated") ],
      week4: [ t("D","chestComp","isometric_hold"),       t("E","back","mechanical_drop_set")     ],
      week5: [ t("F","legComp","pre_exhaustion"),         t("G","shoulderComp","forced_reps")     ],
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 24 — 30-10-30 (Ellington Darden)
  // Full-body HIT: Leg Press, Front Squat, Band Squat, Chest Press,
  // Overhead Press, Bent-Over Row, Biceps Curl — all sessions identical.
  // Protocol: 30s super-slow negative → 10 full reps → 30s super-slow negative,
  // on EVERY exercise (the technique schedule can only tag two per week; the
  // protocol itself applies to the whole session).
  {
    id: 24,
    name: "Program 24 — 30-10-30 (Ellington Darden)",
    // ONE full-body session, repeated. Never derive it per split: the Leg
    // Press, the Front Squat and the Band Squat are ALL THREE quad compounds,
    // and the derivation keeps only one per muscle. See getSessionEx.
    fullBody: true,
    // 30-10-30 is not an intensifier added to this program -- it IS the
    // program. A PROTOCOL applies to every exercise of every working session
    // and never enters buildTechSchedule, whose slots hold ONE technique per
    // WORKOUT. Never declare `techniques` alongside it: the scheduler would
    // place a second tag contradicting this one on the same card, silently.
    protocol: "30_10_30",
    sessionFocus: {
      C:{label:"FULL BODY", color:"#a78bfa"},
      D:{label:"FULL BODY", color:"#a78bfa"},
      E:{label:"FULL BODY", color:"#a78bfa"},
      F:{label:"FULL BODY", color:"#a78bfa"},
      G:{label:"FULL BODY", color:"#a78bfa"},
    },
    sessions: {
      C: { primary:{chestComp:1,backComp:23}, accessories:{legComp:218,legIso:98,quads:97,shoulderComp:43,biceps:129} },
      D: { primary:{chestComp:1,backComp:23}, accessories:{legComp:218,legIso:98,quads:97,shoulderComp:43,biceps:129} },
      E: { primary:{chestComp:1,backComp:23}, accessories:{legComp:218,legIso:98,quads:97,shoulderComp:43,biceps:129} },
      F: { primary:{chestComp:1,backComp:23}, accessories:{legComp:218,legIso:98,quads:97,shoulderComp:43,biceps:129} },
      G: { primary:{chestComp:1,backComp:23}, accessories:{legComp:218,legIso:98,quads:97,shoulderComp:43,biceps:129} },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [1, 23, 218, 98, 97, 43, 129]
    },
  },

  // ──────────────────────────────────────────────────────────
  // PROGRAM 25 — Original X (Full Body) — Greg's original X routine.
  // Chest Press, Split Squat (L/R), Bent-Over Row, Deadlift, Triceps
  // Press, Drag Curl, Calf Raise, Overhead Press. Same full-body
  // workout every session (all sessions identical, like Big Five).
  // ──────────────────────────────────────────────────────────
  {
    id: 25,
    name: "Program 25 — Original X (Full Body)",
    // ONE full-body session, repeated — same rule as 23 and 24.
    fullBody: true,
    sessionFocus: {
      C:{label:"FULL BODY", color:"#22d3ee"},
      D:{label:"FULL BODY", color:"#22d3ee"},
      E:{label:"FULL BODY", color:"#22d3ee"},
      F:{label:"FULL BODY", color:"#22d3ee"},
      G:{label:"FULL BODY", color:"#22d3ee"},
    },
    sessions: {
      C: { primary:{chestComp:1,hinge:185}, accessories:{legComp:102,backComp:23,shoulderComp:43,triceps:149,biceps:135,calves:167} },
      D: { primary:{chestComp:1,hinge:185}, accessories:{legComp:102,backComp:23,shoulderComp:43,triceps:149,biceps:135,calves:167} },
      E: { primary:{chestComp:1,hinge:185}, accessories:{legComp:102,backComp:23,shoulderComp:43,triceps:149,biceps:135,calves:167} },
      F: { primary:{chestComp:1,hinge:185}, accessories:{legComp:102,backComp:23,shoulderComp:43,triceps:149,biceps:135,calves:167} },
      G: { primary:{chestComp:1,hinge:185}, accessories:{legComp:102,backComp:23,shoulderComp:43,triceps:149,biceps:135,calves:167} },
    },
    deload: {
      note: "Week 6 — 3 sessions at ≤50% intensity. No high-intensity techniques.",
      exercises: [1, 185, 102, 23, 43, 149, 135, 167]
    },
    techniques: {
      week1: [ t("C","chestComp","super_slow"),        t("D","hinge","rest_pause")            ],
      week2: [ t("E","backComp","drop_set"),           t("F","shoulderComp","1_quarter_reps") ],
      week3: [ t("G","legComp","rest_pause"),          t("C","triceps","forced_reps")         ],
      week4: [ t("D","biceps","negative_accentuated"), t("E","calves","partials")             ],
      week5: [ t("F","chestComp","mechanical_drop_set"),t("G","hinge","pre_exhaustion")       ],
    },
  },
  // ===== BEGIN generated: 24-Week Upper/Lower Tracker programs =====
  {
    id: 26,
    name: "Hypertrophy 4-Day - Foundation (wks 1-4, 9-11)",
    note: "Workbook P1. 8-12 reps, 3 sets, 90s rest, RPE 7-8, 2s/2s tempo.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:1, backComp:22}, accessories:{shoulderComp:43, biIso:129, triIso:145, shoulderIso:48, backIso:33} },
      lowerA: { primary:{quadComp:97, hamComp:117}, accessories:{quadComp2:218, gluteComp:78, calfIso:167, coreFront:59, coreSides:66} },
      upperB: { primary:{chestComp:3, backComp:28}, accessories:{shoulderComp:56, biIso:131, triIso:144, backIso:39, shoulderIso:47} },
      lowerB: { primary:{quadComp:217, hamComp:127}, accessories:{gluteComp:79, hamIso:121, calfIso:169, coreFront:61, coreComp:63} },
    },
    techniques: {
      week1: [ t("upperA","chestComp","super_slow"), t("lowerA","quadComp","drop_set") ],
      week2: [ t("upperB","chestComp","rest_pause"), t("lowerB","quadComp","partials") ],
      week3: [ t("upperA","backComp","mechanical_drop_set"), t("lowerA","hamComp","pre_exhaustion") ],
      week4: [ t("upperB","backComp","negative_accentuated"), t("lowerB","hamComp","super_slow") ],
    },
  },
  {
    id: 27,
    name: "Hypertrophy 4-Day - Variation (wks 5-8)",
    note: "Workbook P1 Block 2. Same prescription, swapped exercises.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:6, chestIso:13}, accessories:{shoulderComp:45, biIso:133, triIso:148, shoulderComp2:56, shoulderIso:51} },
      lowerA: { primary:{quadComp:98, hamComp:118}, accessories:{gluteComp:81, calfIso:168, quadComp2:103, coreSides:73, coreComp:63} },
      upperB: { primary:{chestComp:4, backComp:225}, accessories:{backIso:40, biIso:141, triIso:145, backIso2:39, shoulderIso:223} },
      lowerB: { primary:{quadComp:102, hamComp:119}, accessories:{gluteComp:80, hamIso:123, calfIso:170, coreComp:221, coreComp2:220} },
    },
    techniques: {
      week1: [ t("lowerB","quadComp","mechanical_drop_set"), t("upperA","chestIso","pre_exhaustion") ],
      week2: [ t("lowerA","hamComp","negative_accentuated"), t("upperB","backComp","super_slow") ],
      week3: [ t("lowerB","hamComp","isometric_hold"), t("upperA","shoulderComp","rest_pause") ],
      week4: [ t("lowerA","gluteComp","forced_reps"), t("upperB","backIso","mechanical_drop_set") ],
    },
  },
  {
    id: 28,
    name: "X3 / Harambe VR - Foundation (wks 1-4, 9-11)",
    note: "Workbook P2. 15-20 reps, 2-3 sets, 2-3 min rest, 4s/4s tempo. Bar + platform.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:1, backComp:23}, accessories:{shoulderComp:43, biIso:129, triIso:145, shoulderIso:48, backIso:33} },
      lowerA: { primary:{quadComp:97, hinge:185}, accessories:{calfIso:167, gluteComp:79, hamIso:121, coreFront:59, coreSides:73} },
      upperB: { primary:{chestComp:3, backComp:28}, accessories:{shoulderComp:56, backIso:39, biIso:131, triIso:148, backIso2:40} },
      lowerB: { primary:{quadComp:217, hamComp:117}, accessories:{calfIso:169, gluteComp:78, hamIso:123, coreComp:63, coreFront:61} },
    },
    techniques: {
      week1: [ t("upperB","backComp","isometric_hold"), t("lowerB","hamComp","rest_pause") ],
      week2: [ t("upperA","shoulderComp","forced_reps"), t("lowerA","calfIso","mechanical_drop_set") ],
      week3: [ t("upperB","shoulderComp","1_quarter_reps"), t("lowerB","calfIso","negative_accentuated") ],
      week4: [ t("upperA","biIso","drop_set"), t("lowerA","gluteComp","isometric_hold") ],
    },
  },
  {
    id: 29,
    name: "X3 / Harambe VR - Variation (wks 5-8)",
    note: "Workbook P2 Block 2. Bar + platform required.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:2, backComp:24}, accessories:{shoulderComp:45, biIso:135, triIso:145, shoulderIso:49, backIso:34} },
      lowerA: { primary:{quadComp:98, hamComp:118}, accessories:{gluteComp:81, calfIso:168, quadComp2:103, coreFront:59, coreSides:66} },
      upperB: { primary:{chestComp:6, backComp:30}, accessories:{backIso:40, biIso:141, triIso:144, backIso2:39, shoulderComp:56} },
      lowerB: { primary:{quadComp:102, hamComp:119}, accessories:{gluteComp:80, hamIso:123, calfIso:170, coreComp:221, coreComp2:220} },
    },
    techniques: {
      week1: [ t("lowerA","gluteComp","1_quarter_reps"), t("upperB","backIso","negative_accentuated") ],
      week2: [ t("lowerB","gluteComp","drop_set"), t("upperA","biIso","isometric_hold") ],
      week3: [ t("lowerA","calfIso","partials"), t("upperB","biIso","forced_reps") ],
      week4: [ t("lowerB","hamIso","pre_exhaustion"), t("upperA","triIso","1_quarter_reps") ],
    },
  },
  {
    id: 30,
    name: "Joint-Friendly 4-Day - Foundation (wks 1-4, 9-11)",
    note: "Workbook P3. 10-15 reps, 3 sets, 90s rest, RPE 7. Same selection as Hypertrophy, lighter prescription.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:1, backComp:22}, accessories:{shoulderComp:43, biIso:129, triIso:145, shoulderIso:48, backIso:33} },
      lowerA: { primary:{quadComp:97, hamComp:117}, accessories:{quadComp2:218, gluteComp:78, calfIso:167, coreFront:59, coreSides:66} },
      upperB: { primary:{chestComp:3, backComp:28}, accessories:{shoulderComp:56, biIso:131, triIso:144, backIso:39, shoulderIso:47} },
      lowerB: { primary:{quadComp:217, hamComp:127}, accessories:{gluteComp:79, hamIso:121, calfIso:169, coreFront:61, coreComp:63} },
    },
    techniques: {
      week1: [ t("upperB","chestComp","partials"), t("lowerB","quadComp","forced_reps") ],
      week2: [ t("upperA","backComp","pre_exhaustion"), t("lowerA","hamComp","1_quarter_reps") ],
      week3: [ t("upperB","backComp","super_slow"), t("lowerB","hamComp","drop_set") ],
      week4: [ t("upperA","shoulderComp","rest_pause"), t("lowerA","quadComp2","partials") ],
    },
  },
  {
    id: 31,
    name: "Joint-Friendly 4-Day - Variation (wks 5-8)",
    note: "Workbook P3 Block 2. 10-15 reps, RPE 7.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:6, chestIso:13}, accessories:{shoulderComp:45, biIso:133, triIso:148, shoulderComp2:56, shoulderIso:51} },
      lowerA: { primary:{quadComp:98, hamComp:118}, accessories:{gluteComp:81, calfIso:168, quadComp2:103, coreSides:73, coreComp:63} },
      upperB: { primary:{chestComp:4, backComp:225}, accessories:{backIso:40, biIso:141, triIso:145, backIso2:39, shoulderIso:223} },
      lowerB: { primary:{quadComp:102, hamComp:119}, accessories:{gluteComp:80, hamIso:123, calfIso:170, coreComp:221, coreComp2:220} },
    },
    techniques: {
      week1: [ t("lowerA","hamComp","super_slow"), t("upperB","backComp","drop_set") ],
      week2: [ t("lowerB","hamComp","rest_pause"), t("upperA","shoulderComp","partials") ],
      week3: [ t("lowerA","gluteComp","mechanical_drop_set"), t("upperB","backIso","pre_exhaustion") ],
      week4: [ t("lowerB","gluteComp","negative_accentuated"), t("upperA","biIso","super_slow") ],
    },
  },
  {
    id: 32,
    name: "Built With Science - Foundation (wks 1-4, 9-11)",
    note: "Workbook BWS tab, mapped to loop-band equivalents.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:1, backComp:23}, accessories:{chestComp2:3, backComp2:32, shoulderIso:48, backComp3:25, chestComp3:6} },
      lowerA: { primary:{quadComp:97, hamComp:117}, accessories:{quadIso:219, calfIso:167, coreComp:63, coreFront:59, coreSides:73} },
      upperB: { primary:{chestComp:2, backComp:22}, accessories:{chestIso:9, biIso:136, backIso:33, triIso:148, backIso2:40} },
      lowerB: { primary:{hinge:185, quadComp:103}, accessories:{hamIso:122, calfIso:168, coreComp:222, coreComp2:63, coreFront:61} },
    },
    techniques: {
      week1: [ t("upperA","backComp","1_quarter_reps"), t("lowerA","hamComp","negative_accentuated") ],
      week2: [ t("upperB","backComp","drop_set"), t("lowerB","quadComp","isometric_hold") ],
      week3: [ t("upperA","chestComp2","partials"), t("lowerA","quadIso","forced_reps") ],
      week4: [ t("upperB","chestIso","pre_exhaustion"), t("lowerB","hamIso","1_quarter_reps") ],
    },
  },
  {
    id: 33,
    name: "Built With Science - Substitutions (wks 5-8)",
    note: "BWS 'Exercise Alternatives' swapped in - each substitute replaces the move it stands in for.",
    splitId: "upper_lower_4", lengthWeeks: 4,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      upperA: { primary:{chestComp:1, backComp:23}, accessories:{chestComp2:4, backComp2:28, shoulderIso:49, backComp3:26, chestComp3:153} },
      lowerA: { primary:{quadComp:99, hamComp:126}, accessories:{quadComp2:103, calfIso:169, coreComp:69, coreFront:59, coreSides:73} },
      upperB: { primary:{chestComp:14, backComp:25}, accessories:{chestIso:216, biComp:142, shoulderIso:51, triIso:148, backIso:40} },
      lowerB: { primary:{hamComp:117, quadComp:108}, accessories:{hamIso:121, calfIso:173, coreIso:72, coreComp:63, coreFront:61} },
    },
    techniques: {
      week1: [ t("lowerB","quadComp","partials"), t("upperA","chestComp2","forced_reps") ],
      week2: [ t("lowerA","quadComp2","pre_exhaustion"), t("upperB","chestIso","1_quarter_reps") ],
      week3: [ t("lowerB","hamIso","super_slow"), t("upperA","backComp2","drop_set") ],
      week4: [ t("lowerA","calfIso","rest_pause"), t("upperB","biComp","partials") ],
    },
  },
  {
    id: 34,
    name: "Takeshima Full-Body (12 wk, 3x/wk)",
    note: "Takeshima et al. 2013 via Li et al. 2024. 13 exercises, 2-3 sets, 10-15 reps, 60-90s rest, OMNI 5-7.",
    splitId: "full_body", lengthWeeks: 12,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      fb: { primary:{chestComp:1, backComp:22}, accessories:{shoulderComp:43, backComp2:28, biIso:129, triIso:145, quadComp:218, quadIso:219, hamIso:121, gluteIso:91, gluteComp:79, coreSides:224, coreFront:60} },
    },
    techniques: {
      week1: [ t("fb","backComp","isometric_hold"), t("fb","shoulderComp","rest_pause") ],
      week2: [ t("fb","backComp2","forced_reps"), t("fb","biIso","mechanical_drop_set") ],
      week3: [ t("fb","triIso","1_quarter_reps"), t("fb","quadComp","negative_accentuated") ],
      week4: [ t("fb","quadIso","drop_set"), t("fb","hamIso","isometric_hold") ],
      week5: [ t("fb","gluteIso","partials"), t("fb","gluteComp","forced_reps") ],
      week6: [ t("fb","coreSides","pre_exhaustion"), t("fb","coreFront","1_quarter_reps") ],
      week7: [ t("fb","chestComp","super_slow"), t("fb","backComp","drop_set") ],
      week8: [ t("fb","shoulderComp","rest_pause"), t("fb","backComp2","partials") ],
      week9: [ t("fb","biIso","mechanical_drop_set"), t("fb","triIso","pre_exhaustion") ],
      week10: [ t("fb","quadComp","negative_accentuated"), t("fb","quadIso","super_slow") ],
      week11: [ t("fb","hamIso","isometric_hold"), t("fb","gluteIso","rest_pause") ],
    },
  },
  {
    id: 35,
    name: "ACSM Progressive (12 wk, 3x/wk)",
    note: "ACSM Position Stand 2009, band-adapted. 12 multi-joint moves, novice to intermediate progression.",
    splitId: "full_body", lengthWeeks: 12,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      fb: { primary:{quadComp:97, chestComp:1}, accessories:{backComp:22, shoulderComp:43, backComp2:28, hinge:185, quadComp2:217, gluteComp:79, biIso:129, triIso:145, shoulderIso:48, calfIso:167} },
    },
    techniques: {
      week1: [ t("fb","biIso","mechanical_drop_set"), t("fb","triIso","pre_exhaustion") ],
      week2: [ t("fb","shoulderIso","negative_accentuated"), t("fb","calfIso","super_slow") ],
      week3: [ t("fb","quadComp","isometric_hold"), t("fb","chestComp","rest_pause") ],
      week4: [ t("fb","backComp","forced_reps"), t("fb","shoulderComp","mechanical_drop_set") ],
      week5: [ t("fb","backComp2","1_quarter_reps"), t("fb","hinge","negative_accentuated") ],
      week6: [ t("fb","quadComp2","drop_set"), t("fb","gluteComp","isometric_hold") ],
      week7: [ t("fb","biIso","partials"), t("fb","triIso","forced_reps") ],
      week8: [ t("fb","shoulderIso","pre_exhaustion"), t("fb","calfIso","1_quarter_reps") ],
      week9: [ t("fb","quadComp","super_slow"), t("fb","chestComp","drop_set") ],
      week10: [ t("fb","backComp","rest_pause"), t("fb","shoulderComp","partials") ],
      week11: [ t("fb","backComp2","mechanical_drop_set"), t("fb","hinge","pre_exhaustion") ],
    },
  },
  {
    id: 36,
    name: "BandCizer Daily A/B (12 wk, 6x/wk)",
    note: "Rathleff et al. 2017 via Li et al. 2024. 3x10 at 10-12 RM, 8s TUT (4s/4s), 2 min rest.",
    splitId: "push_pull", lengthWeeks: 12,
    // every:0 = no deload inside this block; the workbook puts its
    // deload at week 12 / 24 of the full cycle, between programs.
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    sessions: {
      push: { primary:{chestComp:1, shoulderComp:43}, accessories:{triIso:145, quadComp:97, quadIso:219} },
      pull: { primary:{backComp:22, backComp2:28}, accessories:{biIso:129, hinge:185, hamIso:121} },
    },
    techniques: {
      week1: [ t("pull","biIso","super_slow"), t("push","quadComp","drop_set") ],
      week2: [ t("pull","hinge","rest_pause"), t("push","quadIso","partials") ],
      week3: [ t("pull","hamIso","mechanical_drop_set"), t("push","chestComp","pre_exhaustion") ],
      week4: [ t("pull","backComp","negative_accentuated"), t("push","shoulderComp","super_slow") ],
      week5: [ t("pull","backComp2","isometric_hold"), t("push","triIso","rest_pause") ],
      week6: [ t("pull","biIso","forced_reps"), t("push","quadComp","mechanical_drop_set") ],
      week7: [ t("pull","hinge","1_quarter_reps"), t("push","quadIso","negative_accentuated") ],
      week8: [ t("pull","hamIso","drop_set"), t("push","chestComp","isometric_hold") ],
      week9: [ t("pull","backComp","partials"), t("push","shoulderComp","forced_reps") ],
      week10: [ t("pull","backComp2","pre_exhaustion"), t("push","triIso","1_quarter_reps") ],
      week11: [ t("pull","biIso","super_slow"), t("push","quadComp","drop_set") ],
    },
  },
  // ===== END generated: 24-Week Upper/Lower Tracker programs =====
  /* ===== P37 / P38: Drew Baye's Upper/Lower A/B =============================
     Spec: docs/superpowers/specs/2026-11-03-baye-programs-design.md

     HAND-WRITTEN, AND DELIBERATELY PLACED AFTER THE GENERATED SENTINEL.
     gen_workbook_programs.py's splice() replaces exactly the text from its
     BEGIN marker through its END marker, so anything below that END line
     survives a regeneration. Authored inside the sentinels, these two would
     be erased the next time anyone ran the workbook generator.

     Baye writes for Nautilus and MedX machines; these are the band
     equivalents. 29 exercises each, across the four upper_lower_4 days.

     `primary` HOLDS BAYE'S FIRST TWO EXERCISES OF EACH DAY, not the two
     biggest compounds. HIT sequencing is deliberate -- he orders to fatigue
     larger muscles first -- so fidelity to his order beats fidelity to a
     layout convention. A compound in `accessories` is not novel: P28's
     lowerA already has gluteComp there.

     AUTHORED ORDER IS THE DISPLAYED ORDER, AND IT TAKES A focusCycles
     OVERRIDE TO ACHIEVE THAT -- see the comment on that field below. The
     first version of these programs declared none and was WRONG: the SPLIT
     supplies a rotating focus of its own, and all three render paths re-sort
     each day's accessories by it. Greg's ruling is Baye's order on every
     surface. Asserted BEHAVIOURALLY in test_baye_programs.cjs, by running
     the real focus path over all eight days rather than by checking a field.

     A `2`-SUFFIXED SLOT KEY IS HOW TWO SAME-MUSCLE EXERCISES SHARE A DAY
     (two forearm curls, two neck movements, two back compounds). SLOT_MUSCLE
     carries no backComp2 / chestComp2 / forearmIso2 / neckIso2 / gluteIso2 /
     shoulderIso2 entry and does not need one: slotMuscle falls back to
     exMuscle(exId), and every id used here has a group that maps to a muscle.
     P28's backIso2 is the precedent. The alternative is not merely untidy --
     a DUPLICATE key would silently overwrite its twin and one of Baye's
     exercises would vanish from the day with no error anywhere.

     185 Band Deadlift (P38 lowerB) is filed FULL BODY and exMuscle(185) is
     null, but SLOT_MUSCLE.hinge is "hamstrings" and slotMuscle consults the
     SLOT first. It is dropped from P28's derived sessions by the
     one-compound-per-muscle flatten, where hamComp:117 wins -- not by an
     unroutable group. P38 carries exactly one hamstrings compound, so nothing
     competes with it.

     Both are native for Greg: they declare upper_lower_4 and his override is
     upper_lower_4, and CLEARING the override makes each program use its own
     splitId, which is still upper_lower_4. Only an active override to a
     different split would derive them at all.                              */
  {
    id: 37, name: "Drew Baye Initial",
    note: "Drew Baye HIT. One set to momentary muscular failure, slow controlled tempo, 8 weeks, no deload. Upper A / Lower A / Upper B / Lower B.",
    splitId: "upper_lower_4",
    lengthWeeks: 8,
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    /* GREG'S CALL, 2026-11-03: KEEP BAYE'S ORDER ON EVERY SURFACE.

       THE SPLIT SUPPLIES A ROTATING FOCUS WHETHER A PROGRAM ASKS FOR ONE OR
       NOT. focusCycleFor(prog, dayKey) tries prog.focusCycles[dayKey] first
       and then falls back to SPLITS[splitId].focusCycles[dayKey] -- and
       upper_lower_4 declares its own: upperB cycles
       Presses -> Rows -> Shoulders. Every program on that split inherits it,
       and all THREE render paths call
       orderSlotsByFocus(accessories, focusMuscleOf(focusLabel)): the
       PROGRAMS tab, the IN-WORKOUT card list, and the printed setup sheet.
       Measured on P37 upperB week 1: the "Presses" focus hoisted 17 Banded
       Dip above 22 Seated Band Row, where Baye has the row third and the
       dip fourth.

       "As Written" IS NOT IN FOCUS_MUSCLE, and that is the whole mechanism.
       focusMuscleOf returns null for an unmapped label, and
       orderSlotsByFocus returns its entries untouched when focusMuscle is
       falsy -- so the badge still reads FOCUS: AS WRITTEN while the re-sort
       is suppressed. The comment above FOCUS_MUSCLE documents exactly this
       case ("unmapped labels show the badge only, no reorder"), so this is
       intended behaviour rather than a trick.

       AN EMPTY ARRAY WOULD NOT WORK: focusCycleFor takes the per-program
       override only `if (pc && pc.length)`, so [] falls through to the split
       and the rotation returns. One unmapped label is the minimum that
       holds.

       HIT sequencing is why this matters: Baye orders each day to fatigue
       larger muscles first, so a rotating emphasis does not merely re-sort a
       list, it changes the training. */
    focusCycles: { upperA: ["As Written"], lowerA: ["As Written"],
                   upperB: ["As Written"], lowerB: ["As Written"] },
    sessions: {
      // 1 Front Pulldown, 2 Shoulder Press, 3 Wide Row, 4 Chest Press,
      // 5 Wrist Extension, 6 Wrist Curl, 7 Neck Extension, 8 Neck Flexion
      upperA: { primary: { backComp:225, shoulderComp:43 },
                accessories: { backComp2:25, chestComp:1, forearmIso:158, forearmIso2:157, neckIso:178, neckIso2:177 } },
      // 1 Leg Extension, 2 Leg Press, 3 Leg Curl, 4 Stiff-Legged Deadlift,
      // 5 Abdominal Flexion, 6 Hip Adduction, 7 Hip Abduction
      lowerA: { primary: { quadIso:219, quadComp:218 },
                accessories: { hamIso:121, hamComp:119, coreFront:59, gluteIso:248, gluteIso2:91 } },
      // 1 Wide Pulldown, 2 Incline Press, 3 Low (Yates) Row, 4 Seated Dip,
      // 5 Wrist Extension, 6 Wrist Curl, 7 Neck Lateral Flexion.
      // 179 is ONE slot and seeds an L row and an R row -- which is the shape
      // Baye's single numbered exercise asks for, and was impossible before
      // the 2026-11-03 collapse retired 180.
      upperB: { primary: { backComp:28, chestComp:3 },
                accessories: { backComp2:22, chestComp2:17, forearmIso:158, forearmIso2:157, neckIso:179 } },
      // 1 Leg Extension, 2 Leg Press, 3 Leg Curl, 4 Stiff-Legged Deadlift,
      // 5 Oblique Flexion, 6 Calf Press, 7 Dorsiflexion.
      // THE FIRST FOUR REPEAT lowerA DELIBERATELY -- that is Baye's program
      // as written (Greg confirmed 2026-11-03), not a transcription error.
      // His Initial program varies only the accessories between lower days.
      lowerB: { primary: { quadIso:219, quadComp:218 },
                accessories: { hamIso:121, hamComp:119, coreSides:247, calfIso:167, tibIso:231 } },
    },
  },
  {
    id: 38, name: "Drew Baye Updated",
    note: "Drew Baye HIT, revised template. One set to momentary muscular failure, slow controlled tempo, 8 weeks, no deload. Upper A / Lower A / Upper B / Lower B.",
    splitId: "upper_lower_4",
    lengthWeeks: 8,
    deloadPolicy: { every: 0, style: "intensity", scope: "week" },
    /* GREG'S CALL, 2026-11-03: KEEP BAYE'S ORDER ON EVERY SURFACE.

       THE SPLIT SUPPLIES A ROTATING FOCUS WHETHER A PROGRAM ASKS FOR ONE OR
       NOT. focusCycleFor(prog, dayKey) tries prog.focusCycles[dayKey] first
       and then falls back to SPLITS[splitId].focusCycles[dayKey] -- and
       upper_lower_4 declares its own: upperB cycles
       Presses -> Rows -> Shoulders. Every program on that split inherits it,
       and all THREE render paths call
       orderSlotsByFocus(accessories, focusMuscleOf(focusLabel)): the
       PROGRAMS tab, the IN-WORKOUT card list, and the printed setup sheet.
       Measured on P37 upperB week 1: the "Presses" focus hoisted 17 Banded
       Dip above 22 Seated Band Row, where Baye has the row third and the
       dip fourth.

       "As Written" IS NOT IN FOCUS_MUSCLE, and that is the whole mechanism.
       focusMuscleOf returns null for an unmapped label, and
       orderSlotsByFocus returns its entries untouched when focusMuscle is
       falsy -- so the badge still reads FOCUS: AS WRITTEN while the re-sort
       is suppressed. The comment above FOCUS_MUSCLE documents exactly this
       case ("unmapped labels show the badge only, no reorder"), so this is
       intended behaviour rather than a trick.

       AN EMPTY ARRAY WOULD NOT WORK: focusCycleFor takes the per-program
       override only `if (pc && pc.length)`, so [] falls through to the split
       and the rotation returns. One unmapped label is the minimum that
       holds.

       HIT sequencing is why this matters: Baye orders each day to fatigue
       larger muscles first, so a rotating emphasis does not merely re-sort a
       list, it changes the training. */
    focusCycles: { upperA: ["As Written"], lowerA: ["As Written"],
                   upperB: ["As Written"], lowerB: ["As Written"] },
    sessions: {
      // 1 Wide Row, 2 Chest Press, 3 Pullover, 4 Lateral Raise, 5 Biceps Curl,
      // 6 Triceps Extension, 7 Shrug, 8 Humeral External Rotation
      upperA: { primary: { backComp:25, chestComp:1 },
                accessories: { chestIso:13, shoulderIso:48, biIso:129, triIso:145, backIso:40, shoulderIso2:53 } },
      // 1 Leg Press, 2 Leg Curl, 3 Hip Adduction, 4 Hip Abduction,
      // 5 Abdominal Flexion, 6 Neck Extension, 7 Neck Flexion
      lowerA: { primary: { quadComp:218, hamIso:121 },
                accessories: { gluteIso:248, gluteIso2:91, coreFront:59, neckIso:178, neckIso2:177 } },
      // 1 Front Pulldown, 2 Shoulder Press, 3 Back Fly, 4 Chest Fly,
      // 5 Hammer Curl, 6 Seated Dip (Triceps Emphasis), 7 Wrist Extension,
      // 8 Wrist Curl.
      // 150 Assisted Band Dip here against 17 Banded Dip in P37 -- Baye's two
      // different names for the movement, and Greg's call. Both are CHEST
      // since 2026-12-16 (150 via EX_GROUP_OVERRIDE).
      upperB: { primary: { backComp:225, shoulderComp:43 },
                accessories: { backIso:39, chestIso:9, biIso:131, triComp:150, forearmIso:158, forearmIso2:157 } },
      // 1 Deadlift, 2 Leg Extension, 3 Calf Press, 4 Dorsiflexion,
      // 5 Oblique Flexion, 6 Neck Lateral Flexion
      lowerB: { primary: { hinge:185, quadIso:219 },
                accessories: { calfIso:167, tibIso:231, coreSides:247, neckIso:179 } },
    },
  },
];

// ── Custom programs (user-authored via the program builder) ──────────────────
// Stored in rbts_customPrograms (GLOBAL), merged into PROGRAMS at load so the
// picker / scheduler / Today tab treat them like built-ins. Mirrors the html.
const CUSTOM_PROG_KEY = "rbts_customPrograms";
export function getCustomPrograms() {
  try { return JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(CUSTOM_PROG_KEY)) || "[]"); }
  catch { return []; }
}
export function saveCustomProgram(p) {
  const all = getCustomPrograms(); all.push(p);
  try { localStorage.setItem(CUSTOM_PROG_KEY, JSON.stringify(all)); } catch { /* storage is best effort */ }
  PROGRAMS.push(p); return p;
}
/* Wholesale replace, live catalog rebuilt to match -- the import path's
   entry point. rbts_customPrograms is a GLOBAL key that reached NO backup of
   any kind until 2026-08-07: no Firestore copy and no line in either app's
   export, so each app held its own copy on its own origin and clearing site
   data destroyed it. Rebuilds rather than appends, so importing the same file
   twice cannot leave two programs sharing an id. Mirrors fitness_app.html. */
export function setCustomPrograms(arr) {
  const list = Array.isArray(arr) ? arr : [];
  try { localStorage.setItem(CUSTOM_PROG_KEY, JSON.stringify(list)); } catch { /* storage is best effort */ }
  for (let i = PROGRAMS.length - 1; i >= 0; i--)
    if (PROGRAMS[i].custom) PROGRAMS.splice(i, 1);
  list.forEach(p => PROGRAMS.push(p));
  return list;
}
/* Deletion tombstones: { programId: deletedAtMs }. A GLOBAL key like the list
   itself. Written on delete so a deletion can PROPAGATE between devices
   instead of being undone by whichever one still holds the program -- see
   reconcileCustomPrograms in metaReconcile.js for the full policy. */
const CUSTOM_PROG_TOMB_KEY = "rbts_customProgramsTombstones";
export function getCustomProgramTombstones() {
  try { return JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(CUSTOM_PROG_TOMB_KEY)) || "{}"); }
  catch { return {}; }
}
export function setCustomProgramTombstones(map) {
  const m = (map && typeof map === "object") ? map : {};
  try { localStorage.setItem(CUSTOM_PROG_TOMB_KEY, JSON.stringify(m)); } catch { /* storage is best effort */ }
  return m;
}

/* Additive: keep what this device has, add what the file brings, FILE WINS on
   a shared id.

   TOMBSTONE-AWARE since 2026-08-07. Without this, importing a backup taken
   BEFORE a deletion resurrects the deleted program -- the exact failure the
   tombstone exists to prevent, arriving through the other door. The import
   path and the sync path have to agree about what "deleted" means.

   TWO THINGS CHANGED 2026-08-31, and the old comment here said the opposite of
   both. Spec:
   docs/superpowers/specs/2026-08-31-custom-program-tombstones-design.md

   1. It said "adding a definition can never destroy one, so no confirm". This
      path can now REMOVE a program: a tombstone the FILE brings wins, which is
      the "deleted anywhere means deleted" rule reconcileCustomPrograms already
      applies on the Firestore path. Bringing the import path into line with
      the sync path is the whole point. Still no confirm -- MERGE IMPORT
      already refuses a file whose rbts_owner names someone else -- but the
      caller must SAY what it removed.

   2. "NOTHING TO DO" IS A REAL ANSWER AND BOTH CALLERS DEPEND ON IT: a null keeps
      the import alert quiet and, in the PWA, skips the cloud push. What changed on
      2026-08-31 is only how it is DECIDED. It used to mean "the file carried no
      list", which is the trap -- a device that deletes its only custom program
      exports an EMPTY list and a non-empty tombstone map, and that early return
      discarded the deletion. It now means "neither the list nor the tombstone map
      actually moved", which is the question the callers were always asking.

   The rule itself is programMergeImport in rbts_reports.js, shared with
   fitness_app.html and tested under node with mutation checks; this function
   is only the storage around it.

   Returns { list, tombstones, added, removed }, or null when nothing applies.
   NOTE the shape change: it used to return the merged ARRAY. */
export function mergeCustomPrograms(incoming, incomingTombs) {
  const res = RBTS_REPORTS.programMergeImport(
    getCustomPrograms(), getCustomProgramTombstones(), incoming, incomingTombs);
  if (!res.changed) return null;
  setCustomPrograms(res.list);
  setCustomProgramTombstones(res.tombstones);
  return res;
}

/* WHICH PROGRAM IS ACTIVE, across a rebuild of PROGRAMS.

   rbts_progIdx is a BARE ARRAY INDEX into PROGRAMS (`PROGRAMS[safePi]`) and
   custom programs are appended to that array's tail at load. The index is
   already synced through the settings document while the list it indexes was
   not, so adopting a different custom list silently re-points it -- the
   scheduler then derives sessions from a different program with nothing on
   screen saying so.

   Chosen fix (Option 1 of the spec): re-resolve by ID across the rebuild.
   Storing the active program by id instead of index is the correct end state
   and matches the band-id stability rule, but rbts_progIdx is read in BOTH
   apps, rides the HTML export payload and is already synced -- so it is a
   settings-schema migration with a mixed-version window, deferred to its own
   work. This function is where that later change would land, in ONE place
   rather than five call sites.

   Returns { idx, lost }. `lost` true means the program that was selected is
   GONE (deleted on another device); the caller falls back to index 0 and must
   SAY so rather than silently switching. Every hostile input degrades to
   { idx: 0, lost: true }; nothing here throws. */
export function resolveProgIdx(prevPrograms, nextPrograms, prevIdx) {
  const bad = { idx: 0, lost: true };
  if (!Array.isArray(prevPrograms) || !Array.isArray(nextPrograms)) return bad;
  /* Number, not a coerced string: an imported or synced settings document
     hands back "2", and the same finitePos discipline the load model uses
     applies -- a value that is not really a number is not really a choice. */
  if (typeof prevIdx !== "number" || !isFinite(prevIdx) ||
      prevIdx < 0 || prevIdx >= prevPrograms.length) return bad;
  const active = prevPrograms[prevIdx];
  if (!active || active.id == null) return bad;
  const at = nextPrograms.findIndex(p => p && String(p.id) === String(active.id));
  if (at < 0) return bad;
  return { idx: at, lost: false };
}
export function deleteCustomProgram(id) {
  const kept = getCustomPrograms().filter(p => p.id !== id);
  try { localStorage.setItem(CUSTOM_PROG_KEY, JSON.stringify(kept)); } catch { /* storage is best effort */ }
  /* The tombstone is what makes the deletion PROPAGATE -- without it the other
     device still holds the program, the union puts it back, and deleting is an
     operation that silently undoes itself.

     MOVED HERE FROM removeCustom on 2026-08-31. At the call site a second
     caller can forget it; here it cannot. fitness_app.html now matches. */
  const tombs = getCustomProgramTombstones();
  tombs[String(id)] = Date.now();
  setCustomProgramTombstones(tombs);
  for (let i = PROGRAMS.length - 1; i >= 0; i--)
    if (PROGRAMS[i].id === id && PROGRAMS[i].custom) PROGRAMS.splice(i, 1);
}
getCustomPrograms().forEach(p => PROGRAMS.push(p));

// ─────────────────────────────────────────────────────────────────────────────
// LOOKUP HELPERS
// ─────────────────────────────────────────────────────────────────────────────
export const SESSION_FOCUS = {
  C:{label:"CHEST DAY",   color:"#00d4ff"},
  D:{label:"BACK DAY",    color:"#22c55e"},
  E:{label:"TRICEPS DAY", color:"#f59e0b"},
  F:{label:"BICEPS DAY",  color:"#f97316"},
  G:{label:"CORE + LEGS DAY",    color:"#ec4899"},
};
const DAY_COLORS = { upper:"#00d4ff", lower:"#f97316", push:"#00d4ff",
  pull:"#22c55e", legs:"#f97316", fb:"#e8f4f8", back:"#22c55e", chest:"#00d4ff" };
export function getSessionFocus(prog, sKey) {
  return (prog && prog.sessionFocus && prog.sessionFocus[sKey])
    ? prog.sessionFocus[sKey]
    : (SESSION_FOCUS[sKey] ||
       {label: dayName(prog, sKey) + (String(sKey).length > 1 && !/DAY/.test(dayName(prog, sKey)) ? " DAY" : ""),
        color: DAY_COLORS[sKey] || "#00d4ff"});
}
// Friendly label for a split day key. Legacy C–G via SESSION_NAMES; other splits
// via SPLITS[splitId].dayLabels when present, else the uppercased key.
export const SESSION_NAMES = { C:"CHEST", D:"BACK", E:"TRICEPS", F:"BICEPS", G:"CORE+LEGS" };
export function dayName(prog, key) {
  if (SESSION_NAMES[key]) return SESSION_NAMES[key];
  const S = RBTS_PHASE1 && RBTS_PHASE1.SPLITS;
  const sp = S && prog && S[effSplitId(prog)];   // P3: effective split labels
  if (sp && sp.dayLabels && sp.dayLabels[key]) return sp.dayLabels[key];
  return String(key == null ? "" : key).toUpperCase();
}
const DAY_SHORT = { upper:"U", lower:"L", push:"PU", pull:"PL", legs:"LG",
                    fb:"FB", back:"BK", chest:"CH" };
export function dayShort(key) {            // compact tag for grids (P4)
  const k = String(key == null ? "" : key);
  if (k.length === 1) return k;
  return DAY_SHORT[k] || k.charAt(0).toUpperCase();
}

export const SLOT_LABELS = {
  chestIso:"Chest ISO", chestComp:"Chest CMP",
  backIso:"Back ISO",   backComp:"Back CMP",
  triIso:"Tri ISO",     triComp:"Tri CMP",
  biIso:"Bi ISO",       biComp:"Bi ISO-2",
  coreIso:"Core ISO",   coreComp:"Core CMP",
  back:"Back", chest:"Chest", triceps:"Triceps", biceps:"Biceps",
  forearms:"Forearms", neck:"Neck", calves:"Calves",
  coreFront:"Core Front", coreBack:"Core Back",
  coreSides:"Core Sides", core:"Core",
  legComp:"Legs CMP", legIso:"Legs ISO", shoulderComp:"Shoulders CMP",
  hinge:"Hinge CMP",
  quads:"Quads",
  hams:"Hamstrings",
  glutes:"Glutes",
  shoulders:"Shoulders",
  lats:"Lats",
};

// Canonical {label,color} per muscle group — used by the override map and by
// custom-exercise registration (mirrors fitness_app.html's GROUP_META).
export const GROUP_META = {
  CHEST:      {label:"CHEST",     color:"#00d4ff"},
  BACK:       {label:"BACK",      color:"#22c55e"},
  SHOULDERS:  {label:"SHOULDERS", color:"#60a5fa"},
  CORE:       {label:"CORE",      color:"#ec4899"},
  GLUTES:     {label:"GLUTES",    color:"#c084fc"},
  QUADS:      {label:"QUADS",     color:"#f97316"},
  HAMSTRINGS: {label:"HAMSTRINGS",color:"#fb923c"},
  BICEPS:     {label:"BICEPS",    color:"#4ade80"},
  TRICEPS:    {label:"TRICEPS",   color:"#f59e0b"},
  FOREARMS:   {label:"FOREARMS",  color:"#94a3b8"},
  CALVES:     {label:"CALVES",    color:"#38bdf8"},
  // Tibialis anterior is a DORSIFLEXOR — the calves' antagonist, not part of
  // them. Credited to CALVES it inflated calf volume against a 4-set landmark
  // while the muscle that governs toe clearance went unmeasured.
  TIBIALIS:   {label:"TIBIALIS",  color:"#22d3ee"},
  NECK:       {label:"NECK",      color:"#f87171"},
  "FULL BODY":{label:"FULL BODY", color:"#00d4ff"},
  MOBILITY:   {label:"MOBILITY",  color:"#86efac"},
};

// Explicit per-ID group/class for exercises outside the 1–215 ID-range table:
// the two built-in additions (216/217) plus user-added customs (IDs ≥1000),
// extended at load via registerCustomEx. Consulted FIRST by exGroup/exClass.
const EX_GROUP_OVERRIDE = { 216: GROUP_META.CHEST, 217: GROUP_META.QUADS,
  218: GROUP_META.QUADS, 219: GROUP_META.QUADS, 220: GROUP_META.CORE,
  221: GROUP_META.CORE, 222: GROUP_META.CORE, 223: GROUP_META.SHOULDERS,
  224: GROUP_META.CORE, 225: GROUP_META.BACK,
  /* Promoted from customs 1000-1008, 2026-08-12. Like 216-225 these sit
     outside the ID-range group table, so the group is explicit. */
  226: GROUP_META.QUADS,     227: GROUP_META.CORE,
  228: GROUP_META.CORE,      229: GROUP_META.CORE,
  230: GROUP_META.SHOULDERS, 231: GROUP_META.TIBIALIS,
  232: GROUP_META.TIBIALIS,  233: GROUP_META.SHOULDERS,
  234: GROUP_META.FOREARMS,
  /* 235/236, 2026-08-20. Past 234 the id-range table returns MOBILITY, so the
     group is explicit. 235 matches 33 (BACK), 236 matches 43 (SHOULDERS). */
  235: GROUP_META.BACK,      236: GROUP_META.SHOULDERS,
  /* Shoulder alternatives, 2026-09-03. All ten are SHOULDERS, and past 234
     the id-range table returns MOBILITY, so every one needs its entry here --
     without it they would be filed as mobility work and never offered as a
     substitute for the shoulder lift they exist to replace. */
  237: GROUP_META.SHOULDERS, 238: GROUP_META.SHOULDERS,
  239: GROUP_META.SHOULDERS, 240: GROUP_META.SHOULDERS,
  241: GROUP_META.SHOULDERS, 242: GROUP_META.SHOULDERS,
  243: GROUP_META.SHOULDERS, 244: GROUP_META.SHOULDERS,
  245: GROUP_META.SHOULDERS, 246: GROUP_META.SHOULDERS,
  /* Promoted from customs 1020 and 1024, 2026-11-03. Past 234 the
     ID-range table returns MOBILITY, so an addition without BOTH an
     EX_GROUP_OVERRIDE and an EX_CLASS_OVERRIDE entry is filed as
     mobility work and is never offered as a substitute. */
  247: GROUP_META.CORE, 248: GROUP_META.GLUTES,
  // Panel recommendation 20 — classification errors, fixed 2026-07-30.
  // 37/38 are hip hinges: the hamstrings and glutes do the work and the back
  // holds an isometric position. Sitting in the BACK id range credited their
  // entire volume to BACK, inflating BACK and hiding a hamstring gap.
  37: GROUP_META.HAMSTRINGS,   // Band Romanian Deadlift
  38: GROUP_META.BACK,         // Standing Back Extension (was Band Good
                               // Morning / HAMSTRINGS until 2026-11-03)
  150: GROUP_META.CHEST,       // Assisted Band Dip -- Greg, 2026-12-16
                               // (was TRICEPS by ID range; matches 17
                               // Banded Dip). Retroactive by design.
  172: GROUP_META.TIBIALIS,    // Tibialis Raise
  176: GROUP_META.TIBIALIS,  // Seated Tibialis Raise
  // Dumbbell lifts 249-279 (2026-11-17). REQUIRED: past 234 the range table
  // returns MOBILITY. 276 Farmer's Carry is FOREARMS to match 166 Band
  // Farmer's Carry Hold -- if the two carries sat in different sections,
  // swapping one for the other would move a set from one weekly total to
  // another, and the weekly totals are what the volume landmarks judge.
  249: GROUP_META.CHEST, 250: GROUP_META.CHEST,
  251: GROUP_META.CHEST, 252: GROUP_META.CHEST,
  253: GROUP_META.SHOULDERS, 254: GROUP_META.SHOULDERS,
  255: GROUP_META.SHOULDERS, 256: GROUP_META.SHOULDERS,
  257: GROUP_META.TRICEPS, 258: GROUP_META.TRICEPS, 259: GROUP_META.TRICEPS,
  260: GROUP_META.BACK, 261: GROUP_META.BACK,
  262: GROUP_META.SHOULDERS,
  263: GROUP_META.BICEPS, 264: GROUP_META.BICEPS, 265: GROUP_META.BICEPS,
  266: GROUP_META.BICEPS, 267: GROUP_META.BICEPS,
  268: GROUP_META.QUADS, 269: GROUP_META.GLUTES,
  270: GROUP_META.HAMSTRINGS,
  271: GROUP_META.QUADS, 272: GROUP_META.QUADS, 273: GROUP_META.QUADS,
  274: GROUP_META.CALVES, 275: GROUP_META.CALVES,
  276: GROUP_META.FOREARMS,
  277: GROUP_META.CORE, 278: GROUP_META.CORE, 279: GROUP_META.CORE,
  280: GROUP_META.CORE,
  281: GROUP_META.GLUTES,
};
const EX_CLASS_OVERRIDE = { 217: "comp",   // 216 (fly) defaults to iso
  218: "comp", 219: "iso", 220: "comp", 221: "comp", 222: "comp",
  223: "iso", 224: "iso", 225: "comp",
  // Promoted from customs 1000-1008, 2026-08-12. 229 Copenhagen Plank is the
  // only comp of the nine — it is Greg's own classification, carried across.
  226: "comp", 227: "iso", 228: "iso", 229: "comp", 230: "iso",
  231: "iso", 232: "iso", 233: "iso", 234: "iso",
  /* 235 is comp like the face pull it derives from (Greg, 2026-11-24: the
     elbow bends and the shoulder moves). 236 is a multi-joint press, like 43.
     226 is a squat -- hip, knee and ankle -- so comp, 2026-11-24. */
  235: "comp", 236: "comp",
  /* Shoulder alternatives, 2026-09-03. The four comps are overhead presses or
     a high pull -- multi-joint, matching 43/44/46/56, plus 246 Hip Huggers since 2026-11-24 (an
     upright-row shape, like 56; Greg). The five isos are raises
     and rear-delt work, matching 47/48/51. The split matters beyond bookkeeping:
     substituteCandidates' first band is same group AND same class, so an iso
     offered for an iso is the swap Greg is actually looking for. */
  237: "comp", 238: "comp", 239: "iso",  240: "iso", 241: "comp",
  242: "iso",  243: "iso",  244: "iso",  245: "comp", 246: "comp",
  /* 2026-11-03 promotions. THE CLASS WAS ASKED, NOT TAKEN FROM THE
     CUSTOM RECORDS -- all three read cls:"iso", which is the ADD form's
     DEFAULT rather than a ruling, and since 2026-10-18 (when Greg
     authored a custom as comp) "they are all iso anyway" stopped being
     a reason. Greg confirmed all three are isolation on 2026-11-02.
     An EXPLICIT entry, even though iso is also what exClass returns by
     default: past 234 a missing entry means MOBILITY. */
  247: "iso",  248: "iso",
  /* Dumbbell lifts 249-279 (2026-11-17). 276 Farmer's Carry is "other":
     that class covers mobility, stretch, CARRY and static hold, which is
     exactly what a loaded carry is. The iso/comp split is what makes
     substituteCandidates' first band useful -- an iso offered for an iso
     is the swap the lifter is reaching for -- so these are curated, not
     defaulted. */
  249: "comp", 250: "comp", 251: "iso",  252: "iso",
  253: "comp", 254: "comp", 255: "iso",  256: "iso",
  257: "iso",  258: "iso",  259: "iso",
  260: "comp", 261: "comp", 262: "iso",
  263: "iso",  264: "iso",  265: "iso",  266: "iso",  267: "iso",
  268: "comp", 269: "comp", 270: "comp",
  271: "comp", 272: "comp", 273: "comp",
  274: "iso",  275: "iso",
  276: "other",
  277: "iso",  278: "iso",  279: "iso",
  280: "iso",
  281: "iso" };

export const exGroup = (id) => {
  id = Number(id);
  if (EX_GROUP_OVERRIDE[id]) return EX_GROUP_OVERRIDE[id];
  if (id<=20)  return {label:"CHEST",     color:"#00d4ff"};
  if (id<=42)  return {label:"BACK",      color:"#22c55e"};
  if (id<=58)  return {label:"SHOULDERS", color:"#60a5fa"};
  if (id<=77)  return {label:"CORE",      color:"#ec4899"};
  if (id<=96)  return {label:"GLUTES",    color:"#c084fc"};
  if (id<=116) return {label:"QUADS",     color:"#f97316"};
  if (id<=128) return {label:"HAMSTRINGS",color:"#fb923c"};
  if (id<=143) return {label:"BICEPS",    color:"#4ade80"};
  if (id<=156) return {label:"TRICEPS",   color:"#f59e0b"};
  if (id<=166) return {label:"FOREARMS",  color:"#94a3b8"};
  if (id<=176) return {label:"CALVES",    color:"#38bdf8"};
  if (id<=184) return {label:"NECK",      color:"#f87171"};
  if (id<=202) return {label:"FULL BODY", color:"#00d4ff"};
  return              {label:"MOBILITY",  color:"#86efac"};
};

export const ALL_GROUPS = ["All","CHEST","BACK","SHOULDERS","CORE","GLUTES","QUADS",
  "HAMSTRINGS","BICEPS","TRICEPS","FOREARMS","CALVES","TIBIALIS","NECK","FULL BODY","MOBILITY"];

// Isolation (single-joint) vs compound (multi-joint) vs other (mobility / stretch
// / carry / static hold). Derived from the exercise library (1–215). Used by the
// program builder's validator to enforce a focused iso+compound pair/triplet and
// to order primary lifts isolation-first. Anything not listed below is isolation.
// Panel recommendation 20 — 2026-07-30. ADDED 28/29 (pulldowns): multi-joint,
// and they occupy PRIMARY COMPOUND slots in 9 programs. REMOVED 139/142 (21s,
// supinated straight-bar curl): a curl is single-joint elbow flexion.
/* Greg's ruling, 2026-11-24: compound = more than one joint moves,
   isolation = one joint. TO ISO: 36 Y-T-W-L (shoulder only), 73/74 trunk
   rotation (agrees with 277), 78/79/80/82 bridges and hip thrusts (hip
   extension only, agrees with 81 Frog Pump), 124 Nordic (knee only),
   126 Reverse Hyper (hip only). TO COMP: 33 Face Pull (elbow + shoulder),
   75 Ab Rollout (shoulder + hip), 156 JM Press (elbow + shoulder).
   The hip-hinge lifts (RDLs, Good Morning, Pull-Through) STAY comp by the
   same ruling. */
const EX_COMP_IDS = new Set([1,2,3,4,5,6,7,8,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,31,32,33,37,43,44,45,46,52,56,63,64,65,66,67,68,69,70,75,76,77,93,94,97,98,99,100,101,102,103,104,105,106,107,108,109,111,113,114,115,116,117,118,119,120,125,127,128,149,150,153,156,185,186,187,188,189,190,195,196,197,200,201,202]);
const EX_OTHER_IDS = new Set([112,166,191,192,193,194,198,199,203,204,205,206,207,208,209,210,211,212,213,214,215]);
export const exClass = (id) => { id = Number(id); return EX_CLASS_OVERRIDE[id] || (EX_OTHER_IDS.has(id) ? "other" : EX_COMP_IDS.has(id) ? "comp" : "iso"); };

// ── Custom exercises (IDs ≥1000) ─────────────────────────────────────────────
// Merge one custom exercise {id,name,group,cls,url?,start?,end?} into the live
// catalog + override maps so every EXERCISE_NAMES/exGroup/exClass/VIDEOS
// consumer resolves it. Mirrors fitness_app.html's registerCustomEx.
export function registerCustomEx(ex) {
  if (!ex || ex.id == null) return;
  EXERCISE_NAMES[ex.id] = ex.name;
  EX_GROUP_OVERRIDE[ex.id] = GROUP_META[ex.group] || { label: ex.group, color: "#00d4ff" };
  EX_CLASS_OVERRIDE[ex.id] = ex.cls || "iso";
  if (ex.url) {
    VIDEOS[ex.id] = (ex.start != null || ex.end != null)
      ? { url: ex.url, start: (ex.start != null ? ex.start : undefined), end: (ex.end != null ? ex.end : undefined) }
      : ex.url;
  } else {
    delete VIDEOS[ex.id];
  }
}
export function unregisterCustomEx(id) {
  id = Number(id);
  if (id < 1000) return;   // never remove built-ins (incl. 216/217)
  delete EXERCISE_NAMES[id];
  delete VIDEOS[id];
  delete EX_GROUP_OVERRIDE[id];
  delete EX_CLASS_OVERRIDE[id];
}
export const EX_CLASS_RANK = { comp:0, iso:1, other:2 };   // primary display order: compound → isolation

// ─────────────────────────────────────────────────────────────────────────────
// BANDS — mirrors fitness_app.html's BANDS array (drift is checked
// report-only by resistance_bands_rails/sync_bands.rb; fix by hand-copying
// changed entries from fitness_app.html)
// ─────────────────────────────────────────────────────────────────────────────
export const BANDS = [
  {id:"b0",  brand:"Serious Steel",color:"Orange",    model:"#0",        lengthIn:12,res:"2-15"},
  {id:"b1",  brand:"Serious Steel",color:"Purple",    model:"#1",        lengthIn:12,res:"5-35"},
  {id:"b2",  brand:"Serious Steel",color:"Red",       model:"#2",        lengthIn:12,res:"10-50"},
  {id:"b3",  brand:"Serious Steel",color:"Blue",      model:"#3",        lengthIn:12,res:"25-80"},
  {id:"b4",  brand:"Serious Steel",color:"Green",     model:"#4",        lengthIn:12,res:"50-120"},
  {id:"b5",  brand:"Serious Steel",color:"Purple",    model:"#1",        lengthIn:20,res:"10-25"},
  {id:"b6",  brand:"Serious Steel",color:"Red",       model:"#2",        lengthIn:20,res:"15-40"},
  {id:"b7",  brand:"Serious Steel",color:"Blue",      model:"#3",        lengthIn:20,res:"20-50"},
  {id:"b8",  brand:"Serious Steel",color:"Green",     model:"#4",        lengthIn:20,res:"40-100"},
  {id:"b9",  brand:"Serious Steel",color:"Black",     model:"#5",        lengthIn:20,res:"55-140"},
  {id:"b10", brand:"Serious Steel",color:"Orange",    model:"#0",        lengthIn:32,res:"2-15"},
  {id:"b11", brand:"Serious Steel",color:"Purple",    model:"#1",        lengthIn:32,res:"5-35"},
  {id:"b12", brand:"Serious Steel",color:"Red",       model:"#2",        lengthIn:32,res:"10-50"},
  {id:"b13", brand:"Serious Steel",color:"Blue",      model:"#3",        lengthIn:32,res:"25-80"},
  {id:"b14", brand:"Serious Steel",color:"Green",     model:"#4",        lengthIn:32,res:"50-120"},
  {id:"b15", brand:"Serious Steel",color:"Black",     model:"#5",        lengthIn:32,res:"60-150"},
  {id:"b16", brand:"Serious Steel",color:"Yellow",    model:"#6",        lengthIn:32,res:"80-200"},
  {id:"b17", brand:"Serious Steel",color:"Gray",      model:"#6.5",      lengthIn:32,res:"115-290"},
  {id:"b18", brand:"Serious Steel",color:"Orange",    model:"#0",        lengthIn:37,res:"2-15"},
  {id:"b19", brand:"Serious Steel",color:"Purple",    model:"#1",        lengthIn:37,res:"5-35"},
  {id:"b20", brand:"Serious Steel",color:"Red",       model:"#2",        lengthIn:37,res:"10-50"},
  {id:"b21", brand:"Serious Steel",color:"Blue",      model:"#3",        lengthIn:37,res:"25-80"},
  {id:"b22", brand:"Serious Steel",color:"Green",     model:"#4",        lengthIn:37,res:"50-120"},
  {id:"b23", brand:"Serious Steel",color:"Black",     model:"#5",        lengthIn:37,res:"60-150"},
  {id:"b24", brand:"Serious Steel",color:"Yellow",    model:"#6",        lengthIn:37,res:"80-200"},
  {id:"b25", brand:"Serious Steel",color:"Gray",      model:"#6.5",      lengthIn:37,res:"115-290"},
  {id:"b26", brand:"Serious Steel",color:"Orange",    model:"#0",        lengthIn:41,res:"2-15"},
  {id:"b27", brand:"Serious Steel",color:"Purple",    model:"#1",        lengthIn:41,res:"5-35"},
  {id:"b28", brand:"Serious Steel",color:"Red",       model:"#2",        lengthIn:41,res:"10-50"},
  {id:"b29", brand:"Serious Steel",color:"Blue",      model:"#3",        lengthIn:41,res:"25-80"},
  {id:"b30", brand:"Serious Steel",color:"Green",     model:"#4",        lengthIn:41,res:"50-120"},
  {id:"b31", brand:"Serious Steel",color:"Black",     model:"#5",        lengthIn:41,res:"60-150"},
  {id:"b32", brand:"Serious Steel",color:"Yellow",    model:"#6",        lengthIn:41,res:"80-200"},
  {id:"b33", brand:"Serious Steel",color:"Gray",      model:"#6.5",      lengthIn:41,res:"115-290"},
  {id:"b34", brand:"Serious Steel",color:"Orange",    model:"#7 Mega",   lengthIn:41,res:"120-300+"},
  // Serious Steel — 41" Latex-Free
  {id:"b138",brand:"Serious Steel",color:"Beige",     model:"Latex-Free X-Light", lengthIn:41,res:"3-25"},
  {id:"b139",brand:"Serious Steel",color:"Tan",       model:"Latex-Free Light",   lengthIn:41,res:"5-45"},
  {id:"b140",brand:"Serious Steel",color:"Brown",     model:"Latex-Free Medium",  lengthIn:41,res:"10-85"},
  {id:"b141",brand:"Serious Steel",color:"Gray",      model:"Latex-Free Heavy",   lengthIn:41,res:"15-130"},
  {id:"b142",brand:"Serious Steel",color:"Black",     model:"Latex-Free X-Heavy", lengthIn:41,res:"20-170"},
  {id:"b35", brand:"Harambe",      color:"Yellow",    model:"1/4in wide",lengthIn:38,res:"10-20"},
  {id:"b36", brand:"Harambe",      color:"White",     model:"1/2in wide",lengthIn:38,res:"20-40"},
  {id:"b37", brand:"Harambe",      color:"Lt Green",  model:"1in wide",  lengthIn:38,res:"40-80"},
  {id:"b38", brand:"Harambe",      color:"Hvy Green", model:"2in wide",  lengthIn:38,res:"80-160"},
  {id:"b39", brand:"Harambe",      color:"Black",     model:"2.5in wide",lengthIn:38,res:"100-200"},
  {id:"b103",brand:"Harambe",      color:"Orange",    model:"Deficit 1/4in",lengthIn:38,res:"5-10"},
  {id:"b40", brand:"X3",           color:"White UL",  model:"Ultra Light",lengthIn:41,res:"<10-30"},
  {id:"b41", brand:"X3",           color:"White",     model:"Standard",  lengthIn:41,res:"10-50+"},
  {id:"b42", brand:"X3",           color:"Lt Grey",   model:"Standard",  lengthIn:41,res:"25-80+"},
  {id:"b43", brand:"X3",           color:"Dk Grey",   model:"Standard",  lengthIn:41,res:"50-120+"},
  {id:"b44", brand:"X3",           color:"Black",     model:"Standard",  lengthIn:41,res:"60-150+"},
  {id:"b45", brand:"X3",           color:"Orange",    model:"Elite",     lengthIn:41,res:"110-300+"},
  {id:"b104",brand:"X3",           color:"Orange",    model:"PF Gen2 Elite",   lengthIn:41,res:"120-300+"},
  {id:"b105",brand:"X3",           color:"Orange",    model:"PF Gen2 UL",      lengthIn:41,res:"<5-20"},
  {id:"b46", brand:"X3",           color:"White",     model:"Short Set", lengthIn:34,res:"10-50+"},
  {id:"b47", brand:"X3",           color:"Lt Grey",   model:"Short Set", lengthIn:34,res:"25-80+"},
  {id:"b48", brand:"X3",           color:"Dk Grey",   model:"Short Set", lengthIn:34,res:"50-120+"},
  {id:"b49", brand:"X3",           color:"Black",     model:"Short Set", lengthIn:34,res:"60-150+"},
  {id:"b50", brand:"X3",           color:"White UL",  model:"Gen2 Perf", lengthIn:41,res:"<10-30"},
  {id:"b51", brand:"X3",           color:"White",     model:"Gen2 Perf", lengthIn:41,res:"10-50+"},
  {id:"b52", brand:"X3",           color:"Lt Grey",   model:"Gen2 Perf", lengthIn:41,res:"25-80+"},
  {id:"b53", brand:"X3",           color:"Dk Grey",   model:"Gen2 Perf", lengthIn:41,res:"50-120+"},
  {id:"b54", brand:"X3",           color:"Black",     model:"Gen2 Perf", lengthIn:41,res:"60-150+"},
  {id:"b55", brand:"Clench",       color:"Orange",    model:"Light",     lengthIn:34,res:"5-15"},
  {id:"b56", brand:"Clench",       color:"Red",       model:"Light",     lengthIn:34,res:"15-35"},
  {id:"b57", brand:"Clench",       color:"Black",     model:"Medium",    lengthIn:34,res:"35-75"},
  {id:"b58", brand:"Clench",       color:"Purple",    model:"Heavy",     lengthIn:34,res:"50-100"},
  {id:"b59", brand:"Clench",       color:"Green",     model:"XH",        lengthIn:34,res:"75-150"},
  {id:"b60", brand:"Clench",       color:"Blue",      model:"XXH",       lengthIn:34,res:"90-230"},
  {id:"b61", brand:"Clench",       color:"Org Heavy", model:"Monster",   lengthIn:34,res:"110-300"},
  {id:"b62", brand:"Clench",       color:"Grey",      model:"Mega",      lengthIn:34,res:"140-300"},
  {id:"b63", brand:"Clench",       color:"Orange",    model:"Light",     lengthIn:41,res:"5-15"},
  {id:"b64", brand:"Clench",       color:"Red",       model:"Light",     lengthIn:41,res:"15-35"},
  {id:"b65", brand:"Clench",       color:"Black",     model:"Medium",    lengthIn:41,res:"35-75"},
  {id:"b66", brand:"Clench",       color:"Purple",    model:"Heavy",     lengthIn:41,res:"50-100"},
  {id:"b67", brand:"Clench",       color:"Green",     model:"XH",        lengthIn:41,res:"75-150"},
  {id:"b68", brand:"Clench",       color:"Blue",      model:"XXH",       lengthIn:41,res:"90-230"},
  {id:"b69", brand:"Clench",       color:"Org Heavy", model:"Monster",   lengthIn:41,res:"110-300"},
  {id:"b70", brand:"Clench",       color:"Grey",      model:"Mega",      lengthIn:41,res:"150-400"},
  {id:"b71", brand:"Quantum",      color:"Orange",    model:"Micro",      lengthIn:13,res:"5-30"},
  {id:"b72", brand:"Quantum",      color:"Yellow",    model:"Super Micro",lengthIn:13,res:"10-40"},
  {id:"b73", brand:"Quantum",      color:"Red",       model:"Mini",       lengthIn:13,res:"15-55"},
  {id:"b143",brand:"Quantum",      color:"Green",     model:"Mini",       lengthIn:13,res:"5-20"},
  {id:"b144",brand:"Quantum",      color:"Black",     model:"Mini",       lengthIn:13,res:"15-35"},
  {id:"b145",brand:"Quantum",      color:"Purple",    model:"Mini",       lengthIn:13,res:"25-50"},
  {id:"b74", brand:"Quantum",      color:"Orange",    model:"Micro",      lengthIn:41,res:"5-30"},
  {id:"b75", brand:"Quantum",      color:"Yellow",    model:"Super Micro",lengthIn:41,res:"10-40"},
  {id:"b76", brand:"Quantum",      color:"Red",       model:"Mini",       lengthIn:41,res:"15-55"},
  {id:"b77", brand:"Quantum",      color:"Black",     model:"Medium",     lengthIn:41,res:"20-85"},
  {id:"b78", brand:"Quantum",      color:"Purple",    model:"Large",      lengthIn:41,res:"30-115"},
  {id:"b79", brand:"Quantum",      color:"Green",     model:"XL",         lengthIn:41,res:"40-180"},
  {id:"b80", brand:"Quantum",      color:"Blue",      model:"XXL",        lengthIn:41,res:"65-230"},
  {id:"b81", brand:"Quantum",      color:"Gray",      model:"XXXL",       lengthIn:41,res:"110-300"},
  {id:"b82", brand:"Quantum",      color:"Black",     model:"Mega",       lengthIn:41,res:"150-400"},
  {id:"b83", brand:"Quantum",      color:"Orange",    model:"Thunder",   lengthIn:73,res:"5-30"},
  {id:"b84", brand:"Quantum",      color:"Yellow",    model:"Thunder",   lengthIn:73,res:"10-40"},
  {id:"b85", brand:"Quantum",      color:"Red",       model:"Thunder",   lengthIn:73,res:"15-55"},
  {id:"b86", brand:"Quantum",      color:"Black",     model:"Thunder",   lengthIn:73,res:"20-85"},
  {id:"b87", brand:"Quantum",      color:"Purple",    model:"Thunder",   lengthIn:73,res:"30-115"},
  {id:"b88", brand:"Quantum",      color:"Green",     model:"Thunder",   lengthIn:73,res:"40-180"},
  {id:"b89", brand:"Quantum",      color:"Blue",      model:"Thunder",   lengthIn:73,res:"65-230"},
  {id:"b90", brand:"Quantum",      color:"Gray",      model:"Thunder",   lengthIn:73,res:"110-300"},
  // HeavyDutyBar — vendor rates in kg (NL/metric); res = converted lbs, resKg = official kg.
  {id:"b91", brand:"HeavyDutyBar", color:"Orange",     model:"PO Monster 0.25in", lengthIn:41,res:"7-13",   resKg:"3.0-5.9"},
  {id:"b92", brand:"HeavyDutyBar", color:"Grey",       model:"PO Monster 0.5in",  lengthIn:41,res:"19-38",  resKg:"8.6-17.2"},
  {id:"b93", brand:"HeavyDutyBar", color:"Light Green",model:"PO Monster 1.125in",lengthIn:41,res:"43-85",  resKg:"19.4-38.7"},
  {id:"b94", brand:"HeavyDutyBar", color:"Yellow",     model:"PO Monster 1.75in", lengthIn:41,res:"66-133", resKg:"30.1-60.2"},
  {id:"b132",brand:"HeavyDutyBar", color:"Orange",     model:"PO Monster 0.25in", lengthIn:38,res:"7-14",   resKg:"3.2-6.4"},
  {id:"b133",brand:"HeavyDutyBar", color:"Grey",       model:"PO Monster 0.5in",  lengthIn:38,res:"21-41",  resKg:"9.3-18.6"},
  {id:"b134",brand:"HeavyDutyBar", color:"Light Green",model:"PO Monster 1.125in",lengthIn:38,res:"46-92",  resKg:"20.9-41.8"},
  {id:"b135",brand:"HeavyDutyBar", color:"Yellow",     model:"PO Monster 1.75in", lengthIn:38,res:"72-143", resKg:"32.5-65.0"},
  {id:"b136",brand:"HeavyDutyBar", color:"White",      model:"Monster 3.86in",    lengthIn:38,res:"159-320", resKg:"72-145"},
  {id:"b97", brand:"HeavyDutyBar", color:"Purple",     model:"Monster 2.5in",     lengthIn:38,res:"101-205", resKg:"46-93"},
  {id:"b96", brand:"HeavyDutyBar", color:"White",      model:"PO 3.86in",         lengthIn:41,res:"154-313", resKg:"70-142"},
  {id:"b95", brand:"HeavyDutyBar", color:"Green",      model:"PO 3.25in",         lengthIn:41,res:"121-231",resKg:"55-105"},
  {id:"b137",brand:"HeavyDutyBar", color:"Purple",     model:"PO 2.5in",          lengthIn:41,res:"93-181", resKg:"42-82"},
  {id:"b99",  brand:"HeavyDutyBar", color:"Red",       model:"Travel",    lengthIn:41,res:"10-35",  resKg:"4.5-16"},
  {id:"b100", brand:"HeavyDutyBar", color:"Black",     model:"Travel",    lengthIn:41,res:"20-60",  resKg:"9-27"},
  {id:"b146", brand:"HeavyDutyBar", color:"Orange",    model:"Travel",    lengthIn:41,res:"35-85",  resKg:"16-39"},
  {id:"b147", brand:"HeavyDutyBar", color:"Grey",      model:"Travel",    lengthIn:41,res:"50-125", resKg:"23-57"},
  {id:"b148", brand:"HeavyDutyBar", color:"Blue",      model:"Travel",    lengthIn:41,res:"65-175", resKg:"29-79"},
  // ── Synced from fitness_app.html (b106–b131): Clench mini, Harambe deficit, Undersun, Tribe, Dingzhou Baiyun ──
  {id:"b106",brand:"Clench",       color:"Green",     model:"Mini",      lengthIn:13,res:"2-20"},
  {id:"b107",brand:"Clench",       color:"Black",     model:"Mini",      lengthIn:13,res:"5-30"},
  {id:"b108",brand:"Clench",       color:"Purple",    model:"Mini",      lengthIn:13,res:"10-40"},
  {id:"b109",brand:"Clench",       color:"Heavy Green",model:"Mini",     lengthIn:13,res:"12-50"},
  {id:"b110",brand:"Clench",       color:"Blue",      model:"Mini",      lengthIn:13,res:"15-60"},
  {id:"b111",brand:"Harambe",      color:"Blue",      model:"Kong 4in wide",lengthIn:38,res:"160-320"},
  {id:"b112",brand:"Harambe",      color:"Orange",    model:"Deficit 1/4in",lengthIn:34,res:"5-10"},
  {id:"b113",brand:"Harambe",      color:"Yellow",    model:"Deficit 1/4in",lengthIn:34,res:"10-20"},
  {id:"b114",brand:"Harambe",      color:"White",     model:"Deficit 1/2in",lengthIn:34,res:"20-40"},
  {id:"b115",brand:"Harambe",      color:"Light Green",model:"Deficit 1in", lengthIn:34,res:"40-80"},
  {id:"b116",brand:"Harambe",      color:"Heavy Green",model:"Deficit 2in", lengthIn:34,res:"80-160"},
  {id:"b117",brand:"Undersun",     color:"Extra Light",model:"",         lengthIn:41,res:"5-15"},
  {id:"b118",brand:"Undersun",     color:"Light",      model:"",         lengthIn:41,res:"20-35"},
  {id:"b119",brand:"Undersun",     color:"Medium",     model:"",         lengthIn:41,res:"30-50"},
  {id:"b120",brand:"Undersun",     color:"Heavy",      model:"",         lengthIn:41,res:"40-80"},
  {id:"b121",brand:"Undersun",     color:"Extra Heavy",model:"",         lengthIn:41,res:"50-120"},
  {id:"b122",brand:"Tribe",        color:"X-Light",    model:"",         lengthIn:41,res:"10-30"},
  {id:"b123",brand:"Tribe",        color:"Light",      model:"",         lengthIn:41,res:"20-70"},
  {id:"b124",brand:"Tribe",        color:"Medium",     model:"",         lengthIn:41,res:"30-110"},
  {id:"b125",brand:"Tribe",        color:"Heavy",      model:"",         lengthIn:41,res:"40-140"},
  {id:"b126",brand:"Tribe",        color:"X-Heavy",    model:"",         lengthIn:41,res:"50-170"},
  {id:"b127",brand:"Dingzhou Baiyun",color:"Yellow",   model:"",         lengthIn:41,res:"5-15"},
  {id:"b128",brand:"Dingzhou Baiyun",color:"Red",      model:"",         lengthIn:41,res:"15-35"},
  {id:"b129",brand:"Dingzhou Baiyun",color:"Black",    model:"",         lengthIn:41,res:"25-65"},
  {id:"b130",brand:"Dingzhou Baiyun",color:"Purple",   model:"",         lengthIn:41,res:"35-85"},
  {id:"b131",brand:"Dingzhou Baiyun",color:"Green",    model:"",         lengthIn:41,res:"55-125"},

  // Sunpow -- 41" pull-up / powerlifting loop set (5 bands), added 2026-12-02.
  // Ranges and sizes are from the vendor packaging spec sheet: 2080mm loop circumference
  // (81.9in) = 41" flat. All 4.5mm thick; widths Green 8mm, Blue 13, Orange 23, Red 33, Purple 44.
  {id:"b149",brand:"Sunpow",       color:"Green",     model:"",         lengthIn:41,res:"5-30"},
  {id:"b150",brand:"Sunpow",       color:"Blue",      model:"",         lengthIn:41,res:"15-50"},
  {id:"b151",brand:"Sunpow",       color:"Orange",    model:"",         lengthIn:41,res:"25-75"},
  {id:"b152",brand:"Sunpow",       color:"Red",       model:"",         lengthIn:41,res:"35-95"},
  {id:"b153",brand:"Sunpow",       color:"Purple",    model:"",         lengthIn:41,res:"50-145"},
];

export const COLOR_HEX = {
  "Orange":"#f97316","Purple":"#a855f7","Red":"#ef4444","Blue":"#3b82f6",
  "Green":"#22c55e","Black":"#4b5563","Yellow":"#eab308","Gray":"#9ca3af",
  "Grey":"#9ca3af","White":"#f1f5f9","Lt Grey":"#d1d5db","Dk Grey":"#6b7280",
  "Lt Green":"#86efac","Hvy Green":"#15803d","Org Heavy":"#ea580c",
  "White UL":"#ecfdf5",
  "Heavy Green":"#15803d","Light Green":"#86efac",
  "Beige":"#e8dcc0","Tan":"#d2b48c","Brown":"#8b5e34",
  "Extra Light":"#bbf7d0","X-Light":"#86efac","Light":"#4ade80",
  "Medium":"#eab308","Heavy":"#f97316","Extra Heavy":"#dc2626","X-Heavy":"#991b1b",
};

export const BAND_BRANDS = ["All","Serious Steel","Harambe","X3","Clench","Quantum","HeavyDutyBar","Undersun","Tribe","Dingzhou Baiyun","Sunpow"];

// ─────────────────────────────────────────────────────────────────────────────
// GEAR INVENTORY
// ─────────────────────────────────────────────────────────────────────────────
// ── Gear types (mirrors fitness_app.html): drives the in-workout GEAR picker's
// per-type selection cap — one bar / one footplate / one belt at a time, but up
// to two handles or two anchor points; no cap on "other". ──
export const GEAR_TYPES = ["bar","footplate","handle","anchor","belt","bench","other"];
export const GEAR_TYPE_LABELS = { bar:"Bar", footplate:"Footplate", handle:"Handle", anchor:"Anchor", belt:"Belt", bench:"Bench", other:"Other" };
export const GEAR_TYPE_CAP = { bar:1, footplate:1, handle:2, anchor:2, belt:1, bench:1 };
export function gearTypeCap(t){ return GEAR_TYPE_CAP[t] || Infinity; }
// Best-effort type guess from the item name — used to backfill gear saved
// before the `type` field existed (localStorage AND Firestore docs), and as
// the default when seeding from GEAR.
export function inferGearType(name){
  const n = (name||"").toLowerCase();
  if (/belt/.test(n)) return "belt";
  // Checked BEFORE footplate: /plate/ in the footplate regex would otherwise
  // claim any bench whose name happens to contain "plate".
  if (/bench/.test(n)) return "bench";
  if (/footplate|platform|deck|plate/.test(n)) return "footplate";
  if (/anchor/.test(n)) return "anchor";
  if (/handle/.test(n)) return "handle";
  if (/\bbar\b/.test(n)) return "bar";
  return "other";
}

export const GEAR = [
  { brand:"Harambe", items:[
    {name:"T Bar",qty:1,status:"owned"},{name:"Cyberplate",qty:1,status:"owned"},
    {name:"Handles",qty:2,status:"owned"},{name:"Rods",qty:2,status:"owned"},
    {name:"Black Ropes",qty:1,status:"owned",note:"set"},{name:"White Ropes",qty:1,status:"owned",note:"set"},
    {name:"Split Squat Belt",qty:1,status:"owned"},{name:"Wedges",qty:2,status:"owned"},
    {name:"Foam Block",qty:1,status:"owned"},
  ]},
  { brand:"X3 Bar", items:[
    {name:"Steel Ground Plate",qty:1,status:"owned"},{name:"Squat Belt (Medium)",qty:1,status:"owned"},
    {name:"Elite Bar",qty:1,status:"owned"},{name:"Force Bar",qty:1,status:"owned"},
  ]},
  { brand:"Clench", items:[
    {name:"Carbon Pro Bar",qty:1,status:"owned"},{name:"Handles",qty:2,status:"owned"},
    {name:"Heavy Duty Anchors",qty:2,status:"owned"},{name:"Footplate",qty:1,status:"owned"},
    {name:"Carbon EZ Bar",qty:1,status:"owned",note:""},
  ]},
  { brand:"Serious Steel", items:[
    {name:"Acacia Training Platform",qty:1,status:"owned"},{name:"Wrist Wraps",qty:2,status:"owned",note:"pairs"},
    {name:"Door Anchor",qty:1,status:"owned"},{name:"Large Band Guard",qty:1,status:"owned"},
  ]},
  { brand:"HeavyDutyBar", items:[
    {name:"Bantam Bar",qty:1,status:"owned"},{name:"Swift Bar",qty:1,status:"owned"},
    {name:"Qlaw Handles",qty:2,status:"owned"},
    {name:"Qdeck",qty:1,status:"owned"},{name:"Travel Platform",qty:1,status:"owned"},
    {name:"Tension Master",qty:1,status:"owned",note:"PO"},
    {name:"Elevators",qty:2,status:"owned"},
  ]},
  { brand:"RBT", items:[
    {name:"Band Utility Strap",qty:4,status:"owned"},
  ]},
];

// ─────────────────────────────────────────────────────────────────────────────
// SCHEDULE HELPERS
// ─────────────────────────────────────────────────────────────────────────────
/* The tables live in RBTS_REPORTS so the two apps share ONE copy. schedResolve
   must be able to turn "MWF" into [1,3,5], which means the module has to hold
   the preset table -- and a second copy here is exactly the drift this design
   exists to prevent. Same reasoning as GEAR_CATALOG on 2026-08-24. */
export const SCHED_DAYS = RBTS_REPORTS.SCHED_DAYS
export const SCHED_PRESETS = RBTS_REPORTS.SCHED_PRESETS
export const SCHED_CYCLE_PRESETS = RBTS_REPORTS.SCHED_CYCLE_PRESETS
export const WEEKDAY_ABBR = RBTS_REPORTS.WEEKDAY_ABBR
function unquoteSched(v) {
  if (v == null) return v;
  v = String(v);
  if (v.length >= 2 && v.charAt(0) === '"' && v.charAt(v.length-1) === '"') v = v.slice(1, -1);
  return v;
}
// Resolve any stored schedule value (preset key, "C:1,2,4,5" custom, array, or a
// JSON-quoted version) into a sorted array of weekday numbers (0=Sun..6=Sat).
/* Resolve any stored schedule value into a sorted array of weekday numbers.
   A CYCLE returns an EMPTY ARRAY, because there is no honest weekday answer
   for a pattern whose training days move through the week. Every caller that
   can see a cycle goes through the RBTS_REPORTS.sched* functions instead;
   the callers left on this one belong to the weekday half of the chooser. */
export function schedDaysOf(raw) {
  const res = RBTS_REPORTS.schedResolve(raw)
  return res.kind === "cycle" ? [] : res.days.slice()
}
export function schedIsCycle(raw) { return RBTS_REPORTS.schedIsCycle(raw) }
export function schedKeyForDays(daysArr) {
  const sorted = daysArr.slice().sort((a,b)=>a-b).join(",");
  for (const k in SCHED_DAYS) if (SCHED_DAYS[k].slice().sort((a,b)=>a-b).join(",") === sorted) return k;
  return "C:" + sorted;
}
// "Mon, Tue, Thu, Fri (4 day)", or for a cycle the on/off form with its anchor.
export function schedLabel(raw) { return RBTS_REPORTS.schedLabel(raw) }

/* Both KEEP accepting a plain weekday array as well as a raw schedule value,
   because schedResolve accepts either. That is what lets every existing call
   site stay untouched while the ones that can see a cycle pass `sched`. */
export function countWkDays(startStr, days, upTo) {
  return RBTS_REPORTS.schedCountUpTo(days, startStr, upTo)
}

export function nextWkDay(from, days) {
  return RBTS_REPORTS.schedNextDay(days, from)
}

export function calcToday(startStr, sched, pi, todayOverride) {
  /* NOT schedDaysOf -- that returns [] for a cycle. The raw value goes down
     to every helper, and each one resolves it. */
  /* An ISO date STRING must be parsed as LOCAL midnight. new Date("2026-08-26")
     parses as UTC midnight, which in Hawaii (UTC-10) is the afternoon of the
     25th -- setHours(0,0,0,0) then lands a whole day early, on the wrong side
     of a schedule boundary once a week in three. todayOverride exists for the
     tests; no app code passes it. */
  const today = todayOverride
    ? (typeof todayOverride === "string"
        ? new Date(todayOverride + "T00:00:00")
        : new Date(todayOverride))
    : new Date();
  today.setHours(0,0,0,0);
  const isWk = RBTS_REPORTS.isWorkoutDay(sched, today);
  const prog = PROGRAMS[pi] || PROGRAMS[0];
  /* ONE derivation, called for today AND for the next scheduled day. The two
     branches this replaces ran the same arithmetic from two different dates,
     which is exactly why nothing in either app could see the day AFTER a
     workout day, and why a rest day carried no workout number. */
  const at = dateObj => {
    const n = countWkDays(startStr, sched, dateObj), idx = n - 1;
    return { date: dateObj, session: sessionForIdx(prog, idx),
             week: weekForIdx(prog, idx), num: n,
             isDeload: isDeloadWorkout(prog, idx),
             focus: focusForIdx(prog, idx),          // P5: rotating emphasis
             blockDone: idx >= progBlockWorkouts(prog) };
  };
  const nd = nextWkDay(today, sched);
  const next = at(nd);
  /* On a rest day the current block IS the next one -- callers that read the
     top-level fields on a rest day already meant the next workout, and keeping
     that true is what makes this refactor invisible to them. */
  const cur = isWk ? at(today) : next;
  return { isWk, prog, nextDate: nd, next, ...cur };
}


// ─── TECHNIQUE SCHEDULER ─────────────────────────────────────────────────────
// Techniques are prescribed per (week, session), but the rotation means each
// week only contains 3 of 5 sessions. Remap every prescribed technique onto
// the real occurrence of its session closest to its prescribed week.
const SESSION_KEYS = ["C","D","E","F","G"];

// ── Engine config helpers (B5 configurable split rotation + variable length) ──
// Rotation length, block length, working weeks, and deload week DERIVE from the
// program's Phase-1 config (splitId / lengthWeeks). Defaults reproduce legacy
// behavior exactly: body_part_5 (C–G) rotation, 6-week block, week-6 deload.
// Deload *policy* (every-N / style / scope) is deferred. Mirrors fitness_app.html.
// Active training schedule, read from localStorage (profile-scoped). Workouts per
// week now DERIVES from it (was a fixed 3) so program-week / deload math scales
// with how many days/week the user trains. Defaults to 3 when unreadable so legacy
// 3-day (MWF/TTS) behavior stays byte-identical.
function activeSchedRaw() {
  try {
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg';
    const key = (RBTS_PHASE1 && RBTS_PHASE1.profileKey) ? RBTS_PHASE1.profileKey('schedule', ap) : ('rbts_' + ap + '_schedule');
    let v = localStorage.getItem(key);
    if (v == null) v = localStorage.getItem('rbts_schedule');   // legacy flat fallback
    return v;
  } catch { return null; }
}
/* The workouts in one PROGRAM WEEK. For a weekday schedule that is the number
   of training days; for a cycle it is the ON count of one turn of the pattern
   -- Greg's ruling, 2026-09-21: one turn of the pattern IS one program week.
   This one function is the pivot. weekForIdx, isDeloadWorkout and
   progBlockWorkouts all read it, so making it cycle-aware makes the whole week
   and deload derivation cycle-aware with no further edit.
   The old `|| 3` fallback is gone: schedWorkoutsPerWeek floors at 1, so it can
   never return 0, and a malformed value now resolves to Mon/Wed/Fri's 3 inside
   schedResolve rather than being patched up out here. */
export function wpw() {
  try { return RBTS_REPORTS.schedWorkoutsPerWeek(activeSchedRaw()) } catch { return 3 }
}
export function progSplitDays(prog) {
  // P3: rotation days come from the EFFECTIVE split (user override wins).
  const S = RBTS_PHASE1 && RBTS_PHASE1.SPLITS;
  const sp = S && prog && S[effSplitId(prog)];
  return (sp && sp.days) || SESSION_KEYS;            // legacy C–G fallback
}
export function progLengthWeeks(prog) {
  const n = prog && prog.lengthWeeks;
  return (typeof n === "number" && n > 0) ? n : 6;   // legacy 6-week block
}
export const progDeloadWeek    = prog => progLengthWeeks(prog);                    // last week = deload
export const progWorkWeeks     = prog => progLengthWeeks(prog) - 1;               // weeks carrying techniques
export const progBlockWorkouts = prog => progLengthWeeks(prog) * wpw();
export function sessionForIdx(prog, idx) {
  const d = progSplitDays(prog);
  return d[((idx % d.length) + d.length) % d.length];
}
/* `w` is an OPTIONAL workouts-per-week override. wpw() reads localStorage,
   which the schedule chooser has not written yet on the render right after a
   mode switch -- useLS writes in an effect, AFTER the render. So the calendar
   drew its filled cells from the NEW schedule while its week and deload
   columns came from the OLD stored value, and nothing forced a second render.
   The calendar passes the schedule's own count; every other caller passes
   nothing and is unchanged. */
export function weekForIdx(prog, idx, w) {
  const n = (typeof w === "number" && w > 0) ? w : wpw();
  return Math.min(Math.floor(idx / n) + 1, progLengthWeeks(prog));
}

// ── P3: split-agnostic session derivation (spec §2; mirrors fitness_app.html) ──
export function splitsReg() { return (RBTS_PHASE1 && RBTS_PHASE1.SPLITS) || {}; }
function activeSplitRaw() {
  try {
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg';
    const key = (RBTS_PHASE1 && RBTS_PHASE1.profileKey) ? RBTS_PHASE1.profileKey('splitId', ap) : ('rbts_' + ap + '_splitId');
    let v = localStorage.getItem(key);
    if (v == null) v = localStorage.getItem('rbts_splitId');   // legacy flat fallback
    return v;
  } catch { return null; }
}
export function userSplitId() {
  try {
    const v = unquoteSched(activeSplitRaw()) || "";
    return splitsReg()[v] ? v : "";
  } catch { return ""; }
}
export function progNativeSplitId(prog) { return (prog && prog.splitId) || "body_part_5"; }
export function effSplitId(prog) { return userSplitId() || progNativeSplitId(prog); }
export function isNativeSplit(prog) {
  const u = userSplitId();
  return !u || u === progNativeSplitId(prog);
}
/* TIBIALIS added 2026-08-26. GROUP_META.TIBIALIS and four exercises (172, 176,
   231, 232) had existed for weeks while `tibialis` appeared in this table,
   MUSCLE_ORDER and every split's muscleDay ZERO times -- so exMuscle returned
   null and progMuscleEx's `if (!m) return;` DROPPED them outright. ELEVEN
   program slots across P2-P12 carry one (in `calves` accessory slots), so
   every one of those was silently missing from every DERIVED session. The
   native path was unaffected, which is why it went unnoticed. */
const GROUP_MUSCLE = { CHEST:"chest", BACK:"back", SHOULDERS:"shoulders",
  CORE:"core", GLUTES:"glutes", QUADS:"quads", HAMSTRINGS:"hamstrings",
  BICEPS:"biceps", TRICEPS:"triceps", FOREARMS:"forearms", CALVES:"calves",
  NECK:"neck", TIBIALIS:"tibialis" };
export function exMuscle(id) { return GROUP_MUSCLE[exGroup(Number(id)).label] || null; }
const MUSCLE_ORDER = ["chest","back","shoulders","biceps","triceps","forearms",
  "neck","quads","hamstrings","glutes","calves","tibialis","core"];
const MUSCLE_PFX = { chest:"chest", back:"back", triceps:"tri", biceps:"bi",
  core:"core", shoulders:"shoulder", quads:"quad", hamstrings:"ham",
  glutes:"glute", forearms:"forearm", neck:"neck", calves:"calf",
  tibialis:"tib" };
const MUSCLE_SINGLE_KEY = { hamstrings:"hams" };
const SLOT_MUSCLE = { chest:"chest", back:"back", triceps:"triceps", biceps:"biceps",
  forearms:"forearms", neck:"neck", calves:"calves", quads:"quads",
  tibialis:"tibialis", tibComp:"tibialis", tibIso:"tibialis",
  hams:"hamstrings", glutes:"glutes", shoulders:"shoulders", core:"core",
  coreFront:"core", coreBack:"core", coreSides:"core", lats:"back",
  hinge:"hamstrings",
  chestComp:"chest", chestIso:"chest", backComp:"back", backIso:"back",
  triComp:"triceps", triIso:"triceps", biComp:"biceps", biIso:"biceps",
  coreComp:"core", coreIso:"core", legComp:"quads", legIso:"quads",
  shoulderComp:"shoulders", shoulderIso:"shoulders",
  quadComp:"quads", quadIso:"quads", hamComp:"hamstrings", hamIso:"hamstrings",
  gluteComp:"glutes", gluteIso:"glutes", forearmComp:"forearms",
  forearmIso:"forearms", neckComp:"neck", neckIso:"neck",
  calfComp:"calves", calfIso:"calves" };
export function slotMuscle(slot, exId) {
  return SLOT_MUSCLE[slot] || (exId != null ? exMuscle(exId) : null);
}
// One exercise per muscle: prog.muscleEx wins; else flatten authored sessions
// (primaries first with slot-role hints — biComp holds an isolation but stays
// in the comp position; accessories fill gaps; duplicates collapse).
const MUSCLE_EX_CACHE = new WeakMap();
export function progMuscleEx(prog) {
  if (!prog) return {};
  if (prog.muscleEx) return prog.muscleEx;
  if (MUSCLE_EX_CACHE.has(prog)) return MUSCLE_EX_CACHE.get(prog);
  const me = {};
  function put(id, roleHint) {
    if (id == null) return;
    const m = exMuscle(id); if (!m) return;
    let cls = roleHint || exClass(id); if (cls === "other") cls = "iso";
    const e = me[m] || (me[m] = {});
    if (e[cls] == null) e[cls] = Number(id);
  }
  const sessions = prog.sessions || {};
  const keys = Object.keys(sessions);
  keys.forEach(k => { const s = sessions[k];
    if (s && s.primary) Object.keys(s.primary).forEach(sl => {
      const hint = /Comp$/.test(sl) ? "comp" : /Iso$/.test(sl) ? "iso" : null;
      put(s.primary[sl], hint);
    }); });
  keys.forEach(k => { const s = sessions[k];
    if (s && s.accessories) Object.keys(s.accessories).forEach(sl => put(s.accessories[sl], null)); });
  MUSCLE_EX_CACHE.set(prog, me);
  return me;
}
// First pair-bearing muscle (MUSCLE_ORDER) = PRIMARY pair; rest accessories.
const DERIVE_CACHE = new WeakMap();
export function deriveSession(prog, splitId, dayKey) {
  const ck = splitId + ":" + dayKey;
  let byProg = DERIVE_CACHE.get(prog);
  if (byProg && byProg[ck]) return byProg[ck];
  const sp = splitsReg()[splitId];
  const md = (sp && sp.muscleDay) || {};
  const me = progMuscleEx(prog);
  const primary = {}, accessories = {};
  let primDone = false;
  /* One exercise's day. Identical to md[muscle] unless the ACTIVE SPLIT
     declares movementDays -- only push_pull does -- and this exercise is one
     of the six in RBTS_REPORTS.EX_MOVEMENT whose movement disagrees with its
     muscle group; OR the ACTIVE SPLIT declares everyMuscleEveryDay -- only
     full_body_3 does -- in which case movement routing is skipped entirely
     and every muscle is on every day. See dayOf below. */
  /* everyMuscleEveryDay -- full_body_3 alone. A full-body day holds every
     muscle, so "does this muscle belong on this day" is always yes, and all
     three days derive the SAME flattened session: the split-level counterpart
     of a program's fullBody flag. Movement routing is skipped deliberately,
     because push and pull cannot mean anything when every muscle is on every
     day. Without this line md sends all thirteen muscles to fb1 and days two
     and three derive EMPTY. */
  const dayOf = (id, m) =>
    (sp && sp.everyMuscleEveryDay) ? dayKey
      : (RBTS_REPORTS && RBTS_REPORTS.exMovementDay)
        ? RBTS_REPORTS.exMovementDay(sp, id, md[m]) : md[m];
  MUSCLE_ORDER.forEach(m => {
    const e = me[m]; if (!e) return;
    /* Tested SEPARATELY: an exception can send a muscle's isolation to the
       other day and leave its compound behind. With no exception in play both
       are md[m], so this is byte-identical to the old per-muscle filter. */
    const compHere = e.comp != null && dayOf(e.comp, m) === dayKey;
    const isoHere  = e.iso  != null && dayOf(e.iso,  m) === dayKey;
    if (!compHere && !isoHere) return;
    const pfx = MUSCLE_PFX[m];
    if (compHere && isoHere && !primDone) {
      primary[pfx + "Comp"] = e.comp; primary[pfx + "Iso"] = e.iso;
      primDone = true;
    } else if (compHere && isoHere) {
      accessories[pfx + "Comp"] = e.comp; accessories[pfx + "Iso"] = e.iso;
    } else {
      const id = compHere ? e.comp : e.iso;
      if (id != null) accessories[MUSCLE_SINGLE_KEY[m] || m] = id;
    }
  });
  const sess = { primary, accessories, derived: true };
  if (!byProg) { byProg = {}; DERIVE_CACHE.set(prog, byProg); }
  byProg[ck] = sess;
  return sess;
}
// P4: foreign-key tolerant accessor — replaces direct prog.sessions[sKey] reads.
export function splitOwningDay(sKey) {
  const S = splitsReg();
  for (const id of Object.keys(S)) {
    if ((S[id].days || []).includes(sKey)) return id;
  }
  return null;
}
// A FULL-BODY program is ONE session repeated, not a rotation: Big Five and
// 30-10-30 prescribe the same whole-body workout every time out. Deriving it
// per split is not merely pointless, it is LOSSY. deriveSession flattens
// through progMuscleEx, which keeps ONE compound and ONE isolation PER MUSCLE,
// so a program holding two back compounds (P23: Lat Pulldown 28 + Bent-Over
// Row 23) or three quad compounds (P24: Leg Press 218 + Front Squat 98 + Band
// Squat 97) silently loses the surplus. Greg hit exactly that on 2026-08-25:
// the row showed up only on the DELOAD week, because prog.deload.exercises is
// a flat list that never goes through the flatten. A full-body program
// therefore returns its authored session for EVERY day key of EVERY split,
// which is also what the programs themselves prescribe. Every session C-G is
// identical by construction (asserted in test_program_invariants.cjs), so the
// first authored session answers a foreign day key correctly.
export function fullBodySessionOf(prog) {
  const s = prog && prog.sessions; if (!s) return null;
  const k = Object.keys(s); return k.length ? s[k[0]] : null;
}
export function getSessionEx(prog, sKey) {
  if (!prog) return { primary:{}, accessories:{} };
  if (prog.fullBody) {
    const fb = (prog.sessions && prog.sessions[sKey]) || fullBodySessionOf(prog);
    if (fb) return fb;
  }
  const eff = effSplitId(prog);
  const effDays = (splitsReg()[eff] || {}).days || SESSION_KEYS;
  const foreign = !effDays.includes(sKey);
  if (prog.sessions && (isNativeSplit(prog) || foreign) && prog.sessions[sKey])
    return prog.sessions[sKey];
  if (!foreign) return deriveSession(prog, eff, sKey);
  const owner = splitOwningDay(sKey);
  if (owner) return deriveSession(prog, owner, sKey);
  return { primary:{}, accessories:{} };
}

// ── P5: rotating focus (emphasis badge — spec §5; mirrors fitness_app.html) ──
export function focusCycleFor(prog, dayKey) {
  const pc = prog && prog.focusCycles && prog.focusCycles[dayKey];
  if (pc && pc.length) return pc;
  const sc = (splitsReg()[effSplitId(prog)] || {}).focusCycles;
  return (sc && sc[dayKey] && sc[dayKey].length) ? sc[dayKey] : null;
}
export function focusForIdx(prog, idx) {
  if (idx == null || idx < 0) return null;
  const days = progSplitDays(prog), L = days.length;
  const cyc = focusCycleFor(prog, days[((idx % L) + L) % L]);
  if (!cyc) return null;
  return cyc[Math.floor(idx / L) % cyc.length];
}
export function focusForWeekSession(prog, week, sKey) {
  if (!week || week < 1) return null;
  const days = progSplitDays(prog), L = days.length, WPW = wpw();
  for (let idx = (week - 1) * WPW; idx < week * WPW; idx++) {
    if (days[((idx % L) + L) % L] === sKey) return focusForIdx(prog, idx);
  }
  return null;
}
const FOCUS_MUSCLE = { "chest":"chest", "back":"back", "abs":"core",
  "neck sides":"neck", "neck up/down":"neck", "quads":"quads",
  "hamstrings":"hamstrings", "calves":"calves",
  "forearms (supinated)":"forearms", "forearms (pronated)":"forearms",
  "presses":"chest", "deadlifts":"hamstrings", "obliques":"core",
  "rows":"back", "squats":"quads", "legs":"quads", "shoulders":"shoulders",
  "arms":"biceps", "core":"core" };
export function focusMuscleOf(label) {
  return label ? (FOCUS_MUSCLE[String(label).toLowerCase()] || null) : null;
}
export function orderSlotsByFocus(obj, focusMuscle) {
  const ent = Object.entries(obj || {});
  if (!focusMuscle) return ent;
  const hit = ent.filter(e => exMuscle(e[1]) === focusMuscle);
  if (!hit.length) return ent;
  return hit.concat(ent.filter(e => exMuscle(e[1]) !== focusMuscle));
}

// ── P2: split ↔ schedule compatibility (warn, don't block — spec §4) ────────
export const SPLIT_SCHED_PATTERNS = {
  2: [ {label:"Mon/Thu",days:[1,4]}, {label:"Tue/Fri",days:[2,5]},
       {label:"Sat/Tue",days:[2,6]}, {label:"Sun/Wed",days:[0,3]} ],
  3: [ {label:"Mon/Wed/Fri",days:[1,3,5]}, {label:"Tue/Thu/Sat",days:[2,4,6]} ],
  4: [ {label:"Mon+Tue / Thu+Fri",days:[1,2,4,5]},
       {label:"Tue+Wed / Fri+Sat",days:[2,3,5,6]},
       {label:"Sat+Sun / Tue+Wed",days:[0,2,3,6]} ],
  6: [ {label:"Mon–Sat (Sun off)",days:[1,2,3,4,5,6]} ],
};
export function progSplitDef(prog) {
  const S = splitsReg();
  return (prog && S[effSplitId(prog)]) || null;
}
/* Cycle shapes to suggest, keyed by how many training days one turn holds.
   SPLIT_SCHED_PATTERNS above keeps its weekday suggestions unchanged; these
   are a separate table so neither can disturb the other. */
export const SCHED_CYCLE_SUGGEST = {
  2: [ {label:"2 on / 1 off", on:2, off:1}, {label:"2 on / 2 off", on:2, off:2} ],
  3: [ {label:"3 on / 1 off", on:3, off:1}, {label:"3 on / 2 off", on:3, off:2},
       {label:"3 on / 3 off", on:3, off:3} ],
  4: [ {label:"4 on / 1 off", on:4, off:1}, {label:"4 on / 2 off", on:4, off:2} ],
  6: [ {label:"6 on / 1 off", on:6, off:1} ],
}
/* Build the ON/OFF pattern a suggestion describes. */
export function cyclePatternOf(on, off) {
  const p = []
  for (let i = 0; i < on; i++) p.push(1)
  for (let i = 0; i < off; i++) p.push(0)
  return p
}
export function splitScheduleCheck(prog, sched) {
  const sp = progSplitDef(prog);
  if (!sp || sp.freeRotation || !sp.validDayCounts)
    return { ok:true, driftFree:true, suggestions:[] };
  /* The test is the same and its INPUT changed: how many training days one
     program week holds. For a weekday schedule that is still days.length; for
     a cycle it is the ON count of one turn. */
  const cyc = schedIsCycle(sched)
  const n = RBTS_REPORTS.schedWorkoutsPerWeek(sched)
  const ok = sp.validDayCounts.includes(n)
  const driftFree = n % sp.days.length === 0
  if (ok && driftFree) return { ok:true, driftFree:true, suggestions:[] }
  const sug = []
  sp.validDayCounts.forEach(k =>
    (cyc ? (SCHED_CYCLE_SUGGEST[k] || []) : (SPLIT_SCHED_PATTERNS[k] || []))
      .forEach(p => sug.push(p)))
  /* A cycle NEVER keeps a session on the same weekday, so the weekday wording
     would be simply false there and must not be reused. */
  const msg = cyc
    ? (sp.label || "This split").toUpperCase() +
      " is a " + sp.days.length + " day split and works best when one turn of " +
      "your cycle holds " + sp.validDayCounts.join(" or ") + " training days — " +
      "this cycle holds " + n + ". You can continue; the split will not line up " +
      "evenly with your cycle."
    : (sp.label || "This split").toUpperCase() +
      " keeps each session on the same weekday only at " +
      sp.validDayCounts.join(", ") + " days/wk — this schedule has " +
      n + ". You can continue, but sessions will drift across weekdays."
  return { ok, driftFree, msg, suggestions: sug, cycle: cyc };
}
export function weekdayMapFor(prog, startStr, sched) {
  const sp = progSplitDef(prog);
  if (!sp || sp.freeRotation || sp.days.length < 2) return null;
  /* "MON UPPER · THU LOWER" is meaningless when the training days drift
     through the week. This is the THIRD case of the same kind, beside a
     free-rotating split and a drifting schedule -- not a new behaviour.
     Stated outright rather than left to emerge from an empty day array,
     because an emergent guard is the kind that breaks in silence. */
  if (schedIsCycle(sched)) return null
  const days = schedDaysOf(sched)
  if (!days.length || days.length % sp.days.length !== 0) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  return days.map(dn => {
    const d = new Date(today);
    while (d.getDay() !== dn) d.setDate(d.getDate()+1);
    const idx = countWkDays(startStr, days, d) - 1;
    return { dn, sKey: sessionForIdx(prog, idx < 0 ? 0 : idx) };
  });
}

// ── Deload policy (every-N cadence · style · scope) ──────────────────────────
// `program.deloadPolicy = { every, style, scope }`. Defaults reproduce legacy:
// every = lengthWeeks (only the last week deloads), style "intensity", scope
// "week". every:0 = no deloads. Week W deloads when W % every === 0. scope
// "session" makes only the FIRST workout of a deload week a deload. Mirrors html.
export function deloadPolicy(prog) {
  const dp = prog && prog.deloadPolicy, len = progLengthWeeks(prog);
  return {
    every: (dp && typeof dp.every === "number") ? dp.every : len,
    style: (dp && dp.style) || "intensity",
    scope: (dp && dp.scope) || "week",
  };
}
export function isDeloadWeek(prog, week) {
  const every = deloadPolicy(prog).every;
  if (!every || every < 1) return false;
  return week >= 1 && week <= progLengthWeeks(prog) && week % every === 0;
}
export function isDeloadWorkout(prog, idx, w) {
  const n = (typeof w === "number" && w > 0) ? w : wpw();   /* see weekForIdx */
  const week = Math.floor(idx / n) + 1;
  if (!isDeloadWeek(prog, week)) return false;
  if (deloadPolicy(prog).scope === "session") return (idx % n) === 0;
  return true;
}
export function isDeloadSession(prog, week, sKey) {
  if (!isDeloadWeek(prog, week)) return false;
  if (deloadPolicy(prog).scope === "week") return true;
  return sessionForIdx(prog, (week-1)*wpw()) === sKey;
}
export function deloadProtocolText(prog) {
  const st = deloadPolicy(prog).style;
  if (st === "volume") return "Normal load — cut volume to ~half your usual sets. Keep intensity, reduce total work. No high-intensity techniques.";
  if (st === "rest")   return "Full rest — skip this session. Recovery only, no training load.";
  return "All exercises at ≤50% of normal resistance. Focus on movement quality and recovery. No high-intensity techniques.";
}

const TECH_SCHEDULES = {};
/* ── TRAINING STYLE (per-profile) — mirrors fitness_app.html ────────────────
   defaultSets  null = follow the program's prescription (legacy behavior).
                a number = seed exactly that many set rows, program ignored.
   volumeModel  "standard" = the analyzer's absolute weekly set landmarks apply.
                "hit" = single-set-to-failure; landmarks withheld, balance
                judged on the program's own prescribed share.
   Read from the active profile, guarded for the node test harnesses (which
   import this module with no localStorage). The PWA has no editor for these
   yet — it reads whatever the HTML app wrote, same as the other profile
   fields. Defaults reproduce the multi-set behavior exactly. */
/* Split out of the IIFE so a cloud adopt can re-run it (finding 10). The
   holder's IDENTITY must never change: every consumer holds the imported
   binding, so a refresh that replaced the object would update nothing. */
function readTrainingStyle() {
  try {
    const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
    const p = ps.filter(x => x.id === ap)[0]
    return {
      defaultSets: (p && typeof p.defaultSets === 'number' && p.defaultSets > 0) ? p.defaultSets : null,
      volumeModel: (p && p.volumeModel === 'hit') ? 'hit' : 'standard',
      /* The catch below builds a WHOLE SECOND OBJECT, so this field has to be
         written twice. Miss the catch and the method silently reverts to
         undefined for any user whose stored profile fails to parse. */
      oneRmMethod: (p && p.oneRmMethod) || 'epley',
      /* Added 2026-09-17, mirrors fitness_app.html. 0 is a real, meaningful
         RIR target (train to failure), not an absent one -- so the guard is
         >= 0, unlike defaultSets' > 0. null falls through to the resolver,
         which reads VOLUME_MODEL_DEFAULTS for a HIT profile. */
      rirTarget: (p && typeof p.rirTarget === 'number' && p.rirTarget >= 0) ? p.rirTarget : null,
    }
  } catch { return { defaultSets: null, volumeModel: 'standard',
                         oneRmMethod: 'epley', rirTarget: null } }
}
export const TRAINING_STYLE = readTrainingStyle()

/* ── BODY MEASUREMENTS (per-profile) — mirrors fitness_app.html ─────────────
   Inputs to the belt/footplate band path, and to nothing else. Each is a plain
   floor-to-landmark measurement in inches; bodyWidthIn is the across-the-body
   span a singled loop has to cross above the plate.

   null means "not measured". Absent measurements make the belt path degrade to
   RATED with a stated reason — they are never guessed from a ratio, because a
   guessed hip height produces a confident wrong load, which is the failure this
   whole model replaces.

   The PWA has NO EDITOR for these, exactly like defaultSets / volumeModel.
   They are set in fitness_app.html (TODAY → SETTINGS → TRAINING STYLE) and
   arrive here through the profile sync (meta/profile → rbts_profiles). Read
   from the active profile, guarded for the node harnesses that import this
   module with no localStorage. */
/* The one guard, named so BOTH apps can be tested against the SAME inputs.
   fitness_app.html used to write `(_ACTIVE_PROFILE && _ACTIVE_PROFILE.hipHeightIn) || null`,
   which accepts the STRING "36.5" — so a profile hand-edited or round-tripped
   through an import computed a belt load in the HTML app and degraded to RATED
   here, from the same synced profile. Cross-app drift in the one direction the
   suite cannot see, because each app was individually self-consistent.
   fitness_app.html now carries a byte-identical `bodyMeasureNum`, and
   test_pwa_parity_engine.mjs runs both over the same hostile inputs. */
export function bodyMeasureNum(v) {
  return (typeof v === 'number' && isFinite(v) && v > 0) ? v : null
}

/* benchTravelOptionsIn is an ARRAY, not a scalar -- bodyMeasureNum alone
   returns null for the whole array (typeof [] !== 'number'), which fails
   SILENTLY: the editor would appear to save and only the next read would
   come back empty. This guard keeps the array SHAPE and nulls bad entries
   one at a time -- it must never drop an entry, because benchTravelOptions
   numbers the quick-pick buttons by array INDEX and a dropped entry would
   renumber every setting after it. Byte-identical to fitness_app.html's. */
export function benchTravelArr(v) {
  if (!Array.isArray(v)) return null
  return v.map(x => bodyMeasureNum(x))
}

/* Split out of the IIFE for the same reason as readTrainingStyle above. */
function readBodyMeasure() {
  const empty = { kneeHeightIn: null, midThighHeightIn: null, hipHeightIn: null,
                   chestHeightIn: null, shoulderHeightIn: null,
                   handsAtRestIn: null, bodyWidthIn: null,
                   shoulderWidthIn: null, torsoWidthIn: null, chestThicknessIn: null,
                   pressReachIn: null, closeGripSpanIn: null, singleArmHoldIn: null,
                   overheadReachIn: null, seatedShoulderHeightIn: null, rowTopHeightIn: null,
                   benchTravelOptionsIn: null }
  try {
    const ps = JSON.parse(localStorage.getItem('rbts_profiles') || '[]')
    const ap = localStorage.getItem('rbts_activeProfile') || 'greg'
    const p = ps.filter(x => x.id === ap)[0]
    if (!p) return empty
    const num = bodyMeasureNum
    return {
      kneeHeightIn:     num(p.kneeHeightIn),
      midThighHeightIn: num(p.midThighHeightIn),
      hipHeightIn:      num(p.hipHeightIn),
      shoulderHeightIn: num(p.shoulderHeightIn),
      /* Floor to MID-CHEST, standing -- the nipple line (2026-09-07). Read by
         135 Drag Curl, which ends AT it, and by 140 and 141, which finish
         halfway between it and the shoulder.
         This function only READS; the BODY MEASUREMENTS panel in App.jsx
         writes it through saveTrainingStyle, same as every other field here. */
      chestHeightIn:    num(p.chestHeightIn),
      /* Floor to the hands, STANDING with the arms straight down (2026-08-14,
         for the shrug). Read-only here, like every other profile field in this
         app -- it is edited in fitness_app.html's TRAINING STYLE panel. */
      handsAtRestIn:    num(p.handsAtRestIn),
      bodyWidthIn:      num(p.bodyWidthIn),
      /* ── THE PRESS MEASUREMENTS, added 2026-09-14 ─────────────────────
         A chest press ends at full arm extension, so it is priced by body
         geometry rather than by a floor landmark. Same posture as the
         seven above: default null, absent from PROFILE_DEFAULTS so they
         are never backfilled, written through saveTrainingStyle so they
         land on explicitKeys, guarded by the shared bodyMeasureNum.
         torsoWidthIn is DELIBERATELY NOT bodyWidthIn -- see fitness_app.html's
         BODY_MEASURE comment for why reusing it would be a silent error.
         It is a PATH across the back, not a width: armpit, round the back, to
         armpit. Greg's is 24.5 (his tape, 2026-09-24); it was recorded as a
         16.25 straight chord until then. Shown to the user as BACK WRAP. The
         KEY keeps its old name because a profile field is referenced by name
         forever and renaming it orphans every stored value. */
      shoulderWidthIn:  num(p.shoulderWidthIn),
      torsoWidthIn:     num(p.torsoWidthIn),
      chestThicknessIn: num(p.chestThicknessIn),
      pressReachIn:     num(p.pressReachIn),
      closeGripSpanIn:  num(p.closeGripSpanIn),
      singleArmHoldIn:  num(p.singleArmHoldIn),
      /* ── ADDED 2026-09-17, mirrors fitness_app.html ─────────────────────
         Same posture as the other thirteen: default null, ABSENT from
         PROFILE_DEFAULTS so an unset field is never backfilled, written
         through saveTrainingStyle so they land on explicitKeys, guarded by
         the shared bodyMeasureNum. OVERHEAD REACH is a fact about the
         LIFTER -- fitness_app.html's PLATE_GRIP_DEFAULT reads it through
         plusField rather than a constant, since it varies with what Greg's
         shoulder allows that day. SEATED SHOULDER serves the Z Press. ROW
         TOP serves all seven rows, seated and bent-over alike, because the
         band travel is the same. */
      overheadReachIn:        num(p.overheadReachIn),
      seatedShoulderHeightIn: num(p.seatedShoulderHeightIn),
      rowTopHeightIn:         num(p.rowTopHeightIn),
      /* ── ADDED for the bench quick-pick, Task 6 ───────────────────────
         An ARRAY, not a scalar -- deliberately NOT in the field list the
         BODY MEASUREMENTS panel maps over in App.jsx, which renders one
         number input per entry; an array there would render a box that
         can only destroy the data typed into it. Same withholding the X
         Straps' series-of-openings field gets from that same per-field
         list, for the same reason. Guarded by benchTravelArr, not
         bodyMeasureNum. Absent from PROFILE_DEFAULTS and
         gregSeedOverrides -- a fresh install stays neutral. Consumed by
         RBTS_REPORTS.benchTravelOptions(BODY_MEASURE). */
      benchTravelOptionsIn: benchTravelArr(p.benchTravelOptionsIn),
    }
  } catch { return empty }
}
export const BODY_MEASURE = readBodyMeasure()

/* Re-read both holders from storage, IN PLACE. Called after a cloud adopt
   writes a new rbts_profiles (finding 10): without it the running session keeps
   the previous rirTarget, defaultSets and volumeModel, and rirTarget feeds
   progressionState's READY / STALLED verdicts.

   Object.assign onto the SAME objects, never a reassignment: `export const`
   bindings are held by every importer, so replacing them would refresh nothing.
   Deleting keys first is unnecessary -- both readers always return every key,
   including the nulls. */
export function refreshProfileHolders() {
  Object.assign(TRAINING_STYLE, readTrainingStyle())
  Object.assign(BODY_MEASURE, readBodyMeasure())
  return { TRAINING_STYLE, BODY_MEASURE }
}
/* cadenceNow / tulTargetNow / progRepsLowerNow are deliberately NOT
   refreshed here: they re-read storage on every call, like
   progTargetRepsNow. Nothing to invalidate. */

/* The two the model cannot run without: the highest landmark and the width a
   singled loop has to span. Mirrors fitness_app.html's bodyMeasureComplete. */
export function bodyMeasureComplete() {
  return BODY_MEASURE.hipHeightIn > 0 && BODY_MEASURE.bodyWidthIn > 0
}

/* How many sets the program prescribes per exercise.
   The PROFILE wins over all of it when it sets defaultSets: a HIT trainee has
   deliberately chosen one set to failure, and a block that prescribes three is
   the philosophy being opted out of. Otherwise: programs 26-36 carry the real
   prescription as prose in prog.note ("8-12 reps, 3 sets, 90s rest, RPE 7-8,
   2s/2s tempo") and NOTHING displayed or consumed it. An explicit
   prog.defaultSets wins; otherwise the count is read out of the note;
   otherwise 3. Mirrors fitness_app.html. */
export function progDefaultSets(prog) {
  /* The decision lives in RBTS_REPORTS.seededSetCount, shared with
     fitness_app.html and tested by test_seeded_sets.cjs. This wrapper only
     supplies the profile's style. */
  return RBTS_REPORTS.seededSetCount(prog, TRAINING_STYLE)
}

export function buildTechSchedule(prog) {
  /* CLAUDE.md documents "exactly 2 high-intensity techniques per working week".
     That was false — the real distribution was 1/2/2/2/3 for 20 of 25 legacy
     programs. This is the cap that makes the documented rule true. Mirrors
     fitness_app.html, where it is declared inside the function for the same
     reason (the workbook test harness extracts from this function onward). */
  const TECH_PER_WEEK_MAX = 2;
  // Cache key includes WPW: technique layout depends on workouts/week, so a
  // schedule change (3->4 days) must build fresh, not reuse a stale schedule.
  // P3: cache key + targeting include the EFFECTIVE split; under an override
  // each technique follows its exercise's muscle (slot → muscle → muscleDay).
  const WPW = wpw(), eff = effSplitId(prog), native = isNativeSplit(prog);
  const ck = prog.id + ':' + WPW + ':' + eff;
  if (TECH_SCHEDULES[ck]) return TECH_SCHEDULES[ck];
  const md = (splitsReg()[eff] || {}).muscleDay || {};
  const days = progSplitDays(prog), L = days.length;
  const len = progLengthWeeks(prog), N = len * WPW;
  const slots = new Array(N).fill(null);
  const weekCount = wk => { let n=0; for (let i=(wk-1)*WPW;i<wk*WPW;i++) if (slots[i]) n++; return n; };
  /* One (week, day, slot) holds ONE technique. getTechMap keys its map by
     SLOT, so a second technique on the same slot of the same day silently
     OVERWRITES the first. A native split never collides; a foreign split
     collapses five session keys onto two or three, so C/chestComp and
     E/chestComp both become upper/chestComp. HARD in BOTH passes, unlike the
     weekly cap: exceeding the cap crowds a week, stacking DESTROYS a
     technique. Mirrors fitness_app.html; keep the two in step. */
  const slotTaken = (wk, day, slot) => {
    for (let i=(wk-1)*WPW;i<wk*WPW;i++) {
      const s = slots[i];
      if (s && s.session === day && s.slot === slot) return true;
    }
    return false;
  };
  for (let w = 1; w <= len; w++) {
    ((prog.techniques && prog.techniques[`week${w}`]) || []).forEach(t => {
      const tDay = native ? t.session : (md[slotMuscle(t.slot)] || null);
      if (!tDay) return;                               // unroutable → skip cleanly
      /* Two passes, so "no week carries three" is a HARD cap rather than a
         preference — mirrors fitness_app.html. The old single pass only
         penalised a crowded week, which a constrained session day could always
         outweigh: 22 weeks across the library ended up with three, 13 of them
         in WEEK 5, immediately before the deload. */
      let best = -1, bestScore = Infinity;
      const dlEvery = deloadPolicy(prog).every;
      const preDeloadWk = dlEvery ? dlEvery - 1 : 0;
      for (let pass = 0; pass < 2 && best < 0; pass++) {
        for (let idx = 0; idx < N; idx++) {
          if (slots[idx]) continue;
          if (isDeloadWorkout(prog, idx)) continue;      // never schedule onto a deload workout
          if (days[idx % L] !== tDay) continue;
          const wk = Math.floor(idx / WPW) + 1;
          if (slotTaken(wk, tDay, t.slot)) continue;
          const wc = weekCount(wk);
          if (pass === 0 && wc >= TECH_PER_WEEK_MAX) continue;
          const score = Math.abs(wk - w) * 10 + wc * 30 + wk
                      + (wk === preDeloadWk ? wc * 40 : 0);
          if (score < bestScore) { bestScore = score; best = idx; }
        }
      }
      if (best >= 0) slots[best] = { session:tDay, slot:t.slot, technique:t.technique, prescribedWeek:w };
    });
  }

  /* Repair pass. Capacity is EXACTLY tight — the legacy programs author 2
     techniques a week across 5 working weeks, 10 techniques into 10 slots — so
     greedy placement cannot always find a valid assignment even when one
     exists. Relocate, then fall back to a two-step chain. Mirrors
     fitness_app.html; keep the two in step. */
  const weeksOverCap = () => {
    const out = [];
    for (let w2 = 1; w2 <= len; w2++) if (weekCount(w2) > TECH_PER_WEEK_MAX) out.push(w2);
    return out;
  };
  let guard = 0;
  while (weeksOverCap().length && guard++ < 100) {
    const wkOver = weeksOverCap()[0];
    let moved = false;
    for (let i2 = (wkOver - 1) * WPW; i2 < wkOver * WPW && !moved; i2++) {
      const a2 = slots[i2];
      if (!a2) continue;
      for (let j2 = 0; j2 < N; j2++) {
        if (slots[j2]) continue;
        if (isDeloadWorkout(prog, j2)) continue;
        if (days[j2 % L] !== a2.session) continue;
        const wj = Math.floor(j2 / WPW) + 1;
        if (weekCount(wj) >= TECH_PER_WEEK_MAX) continue;
        if (slotTaken(wj, a2.session, a2.slot)) continue;   // never relocate INTO a stack
        slots[j2] = a2; slots[i2] = null; moved = true; break;
      }
    }
    if (!moved) {
      // Two-step chain: evict C from a full week to free the slot A needs.
      for (let i3 = (wkOver - 1) * WPW; i3 < wkOver * WPW && !moved; i3++) {
        const a3 = slots[i3];
        if (!a3) continue;
        for (let j3 = 0; j3 < N && !moved; j3++) {
          if (slots[j3]) continue;
          if (isDeloadWorkout(prog, j3)) continue;
          if (days[j3 % L] !== a3.session) continue;
          const wj3 = Math.floor(j3 / WPW) + 1;
          if (wj3 === wkOver) continue;
          for (let k3 = (wj3 - 1) * WPW; k3 < wj3 * WPW && !moved; k3++) {
            const c3 = slots[k3];
            if (!c3) continue;
            for (let m3 = 0; m3 < N; m3++) {
              if (slots[m3]) continue;
              if (isDeloadWorkout(prog, m3)) continue;
              if (days[m3 % L] !== c3.session) continue;
              const wm3 = Math.floor(m3 / WPW) + 1;
              if (wm3 === wkOver || wm3 === wj3) continue;
              if (weekCount(wm3) >= TECH_PER_WEEK_MAX) continue;
              if (slotTaken(wm3, c3.session, c3.slot)) continue;
              slots[m3] = c3; slots[k3] = null;
              /* Tested AFTER C vacates: C is often the very entry that blocked
                 A's slot, so checking before would refuse a legal chain. */
              if (slotTaken(wj3, a3.session, a3.slot)) {
                slots[k3] = c3; slots[m3] = null;   // undo, keep looking
                continue;
              }
              slots[j3] = a3; slots[i3] = null;
              moved = true; break;
            }
          }
        }
      }
      if (!moved) break;                     // genuinely no room — leave it
    }
  }

  TECH_SCHEDULES[ck] = slots;
  return slots;
}
// The SCHEDULE path needs no deload guard -- buildTechSchedule never places onto
// a deload workout. The PROTOCOL path below carries its own, bypassing the schedule.
export function getTechMap(prog, week, sKey) {
  const map = {};
  if (week < 1) return map;
  /* A PROTOCOL applies to EVERY exercise, so it never enters the schedule --
     buildTechSchedule holds ONE technique per WORKOUT and cannot represent it.
     The deload guard is NOT belt-and-braces: the TODAY tab renders its own
     deload circuit and never asks, but buildSetupDoc calls this for every
     session including deloads and has no deload branch of its own. */
  const proto = RBTS_REPORTS.progProtocol(prog);
  if (proto && !isDeloadSession(prog, week, sKey)) {
    const ps = getSessionEx(prog, sKey);
    Object.keys(ps.primary     || {}).forEach((k) => { map[k] = proto; });
    Object.keys(ps.accessories || {}).forEach((k) => { map[k] = proto; });
    return map;
  }
  const days = progSplitDays(prog), L = days.length, WPW = wpw();
  const sched = buildTechSchedule(prog), N = sched.length;
  for (let idx = (week-1)*WPW; idx < (week-1)*WPW+WPW && idx < N; idx++) {
    const a = sched[idx];
    if (a && days[idx % L] === sKey) map[a.slot] = a.technique;
  }
  return map;
}
export function getWeekTechniques(prog, week) {
  if (week < 1) return [];
  const WPW = wpw();
  const sched = buildTechSchedule(prog);
  const out = [];
  for (let idx = (week-1)*WPW; idx < (week-1)*WPW+WPW && idx < sched.length; idx++) {
    if (sched[idx]) out.push(sched[idx]);
  }
  return out;
}

export const PROG_REPS = 12;
