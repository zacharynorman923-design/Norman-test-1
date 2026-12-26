# SPLIT — Build your training week

A lightweight web app that builds a personalized **weekly training program**
from a short brief. Tell it your goal, how often you train, your experience,
equipment and session length — SPLIT lays out a day-by-day week with the right
split, exercises, sets, reps, rest, **suggested loads** and a **4-week + deload
progression**. Log your real sets and the weights personalise to you.

![SPLIT](https://img.shields.io/badge/dependencies-none-brightgreen)
![offline](https://img.shields.io/badge/works-offline-blue)

No build step, no dependencies, no accounts or API keys — everything runs in
your browser and your data stays on your device.

## Features

- **Add a targeted block.** Keep your core weekly plan and bolt on extra work for
  a specific region — upper chest, inner back, rear delts, lower abs, forearms —
  picked from a dropdown of 34 targets, added to the day you choose, every week
  or just this one, and removable in one click.
- **Desk-work support blocks.** The same dropdown leads with seven targets for
  the muscles that commonly go weak from sitting all day — lower back, posture
  and rounded shoulders, neck and upper back, hips and hip flexors, knee support,
  wrists and forearms, core and trunk stability.
- **Cardio scheduled around the lifting.** Five sessions a week that cover
  longevity, bone and muscle, hunting and hiking fitness, and joint-friendly
  volume all at once — zone 2 on the off days, the hard ones alongside training
  days, each with its own pacing cue.
- **Goal-driven programming.** Strength, muscle, fat loss, endurance or general
  fitness each get their own rep ranges, rest periods, volume and conditioning
  dose — because those goals genuinely train differently.
- **Smart training splits.** Auto mode picks the split that fits your weekly
  frequency (full-body, upper/lower, PPL, and rotations), or switch to a
  muscle-group split for one body part per day — or **Custom**, which gives you
  empty training days to build yourself, block by block.
- **V-taper split.** Built for a wide-shoulders, narrow-waist look with big arms,
  while the legs train for joint health instead of size.
  - **Upper days** (Pull · Width, Push · Upper Chest, Upper · V-Taper) open with
    a vertical pull and an incline press. Side and rear delts run 12–20 reps.
    Every upper day has direct biceps and triceps work, using loaded moves
    whenever your equipment allows.
  - **Dedicated arms day.** From four days a week there's an Arms & Delts day.
  - **Leg Health days** use moderate loads (3 × 8–12 / 12–15): single-leg work,
    a hinge, hamstring curls or Nordics, tibialis raises, Copenhagen planks,
    carries, calves and knee isometrics. Six-day weeks get two of them.
  - **Abs finisher** skips loaded twists and side bends.
  - **Swapping a lift** lists the moves that fit its slot first, and keeps the
    slot's rep scheme.
- **Equipment aware.** Full gym, dumbbells + bands, or bodyweight only — every
  exercise in your plan is one you can actually do. The library holds ~145
  movements across ten muscle groups, so a five-week block rarely repeats itself.
- **Suggested weights.** Enter a recent 1RM (or bodyweight) and SPLIT estimates
  loads per lift, per rep range, per week. No numbers? Log real sets and the
  suggestions build from your logged e1RM.
- **Weekly progression.** Toggle through Weeks 1–4 (baseline → add reps → add
  load → peak) plus a Week 5 deload, and the sets/loads adjust automatically.
- **Fresh exercises each week.** Your split and weekly structure stay fixed, but
  every week draws a different selection of exercises for each day — cycling
  through the library instead of repeating the same lifts.
- **Exercise guidance.** Tap any lift for step-by-step form cues and an
  animated demo of that movement — a proportioned figure built from one skeleton
  (fixed bone lengths, elbows and knees solved by inverse kinematics), set in its
  equipment. The muscles it works are painted on the figure — main movers in red,
  helpers lighter — and named in the "works" line; a dashed path shows the route
  the bar, hands or hips travel through a rep. Tap the demo to see it large. All
  drawn inline as SVG, so it works offline with no images to load.
- **Per-set logging, set by set.** The same expanded panel records the weight and
  completed reps for *every* set. Hit **✓** on a row (or press Enter) to bank
  that set mid-workout and the panel stays open on the next one — or fill the
  whole thing in afterwards and **Save all**. Partly-logged lifts show their
  progress (`2/4 sets`) on the collapsed row. Your best estimated 1RM across
  those sets is saved locally and feeds straight back into the suggested loads.
- **Rest timer.** Banking a set starts that lift's prescribed rest in a bar
  pinned to the bottom of the screen — it survives switching weeks or
  re-rendering, takes **+30s**, and buzzes and chimes when the rest is up. The
  last set of a lift doesn't start one.
- **Cardio logs too.** A scheduled cardio session logs the minutes you actually
  did, and rates the same way the lifts do.
- **Today.** The current weekday is marked in the week, so the plan orients
  itself the moment you open it.
- **How did it feel?** Rate a lift *Easy · Just right · Hard · Missed reps* and
  the next suggestion for it moves with you: the estimated max behind the load
  is scaled (+5% / 0 / −3% / −8%), and lifts logged in reps or seconds get their
  target shifted instead. The rating shows on the collapsed row, so you can see
  why a weight went up.
- **Pick your own swaps.** Tap ⇄ on any exercise for a list of everything in
  the same category you can do with your equipment — split into compound and
  accessory, with anything already on that day greyed out. A swap keeps the
  slot's role: an abs-finisher move stays in the finisher, an added block keeps
  its label, a cardio session keeps its prescription. Or regenerate the whole
  week.
- **Abs finisher.** Optionally append a 2-move core block to every training day.
  This is the only place ab work is programmed — no training day mixes it into
  its main list — so core volume is a single deliberate switch.

## Running it

No build step, no dependencies. Just open the file:

```bash
# from the project root
open index.html          # macOS
xdg-open index.html      # Linux
```

Or serve it locally:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Install it (PWA)

SPLIT is a Progressive Web App: it can be installed to a phone or desktop and
runs **offline**. A [web manifest](manifest.webmanifest) and a
[service worker](sw.js) cache the app shell and the web fonts on first visit.

- **Desktop (Chrome/Edge):** open the site and click the install icon in the
  address bar.
- **iOS Safari:** Share → *Add to Home Screen*.
- **Android Chrome:** menu → *Install app* / *Add to Home Screen*.

Installed, it launches full-screen with its own icon and works without a
connection. (The service worker needs `https://` or `http://localhost` — it is
inactive on `file://`.)

**Updates apply themselves.** The app's own files are fetched network-first, so
opening it online always runs the latest deploy; the cache is only the offline
fallback. When a new service worker version takes over, it reloads the open app
once. Coming back to an app left open in the background checks for a new
version too. The footer shows which version is running.

When you release, bump `VERSION` in `sw.js` and `APP_VERSION` in `js/app.js`
together.

## Deploy it (GitHub Pages)

The site is fully static, so it hosts for free on GitHub Pages:

- Settings → Pages → *Build and deployment* → Source: **Deploy from a branch** →
  pick the branch and `/ (root)`, then **Save**. Live in a minute at
  `https://<user>.github.io/<repo>/`.

Any static host works too — Netlify, Vercel or Cloudflare Pages: point it at the
repo (no build command, publish directory `/`).

## How it works

| File                | Responsibility                                                        |
| ------------------- | -------------------------------------------------------------------- |
| `index.html`        | Page structure and the training brief form                           |
| `css/styles.css`    | Styling (dark theme, responsive layout)                              |
| `js/exercises.js`   | Data: exercise library, split templates, rep schemes, progression    |
| `js/exercise-info.js` | Per-exercise how-to cues + the figure engine behind the movement demos |
| `js/scheduler.js`   | The engine: split selection, load suggestion, and week generation    |
| `js/app.js`         | State, persistence, rendering and all UI interactions                |

The scheduler chooses a split from your goal and weekly frequency, fills each
training day by rotating through that day's target muscle groups (leading with
compound lifts), applies the sets/reps/rest scheme for your goal, and suggests
loads scaled to the selected progression week. Logged sets are stored in
`localStorage` and feed back into the weight suggestions.

## Your data (and backing it up)

Everything is stored in this browser's `localStorage` — no account, no server,
nothing leaves your device. That also means a cleared cache, a new phone or a
browser that evicts storage takes it with it.

Under the week: **⭳ Export a backup** writes your brief, your program and every
logged set to a `split-backup-YYYY-MM-DD.json` file, and **⭱ Restore one** reads
it back after confirming what it will replace. A file that isn't a SPLIT backup
is refused without touching what you have.

## Cardio schedule

One switch in the brief. When it's on, SPLIT writes five cardio sessions into
the week that between them cover all four things cardio is good for — you don't
pick one.

| Session | Covers |
| --- | --- |
| **2 × Zone 2**, 40 min easy — bike, rower, pool or incline walk | Longevity · Joint-friendly volume |
| **1 × Loaded climb**, 45–60 min at 10–20% bodyweight — stepmill, vest walk or ruck | Hunting & hiking · Bone & muscle · Longevity |
| **1 × VO2 max**, 5 × 3 min hard / 3 easy — assault bike, rower, ski erg | Longevity |
| **1 × Impact**, 20–30 min — running, jump rope | Bone & muscle |

That's the longevity prescription (three zone-2-effort sessions plus one VO2
max) with the other three goals folded into it. A **What it covers** panel under
the week checks it against each goal.

- Easy sessions take the **off days** — the long climb from the end of the week,
  zone 2 from the front. The two hard sessions sit **with lifting days**, spread
  apart. On 5–6 day splits, overflow goes to lifting days that aren't already
  carrying a hard session, so no day gets two.
- The movement rotates week to week and is filtered by your equipment — every
  session keeps an option you can do with nothing.
- Tap a session for its pacing cue, the how-to and the demo, and log the minutes
  when it's done. Swapping keeps the prescription and changes only the modality.
- The **deload week** keeps the three easy sessions and drops the two hard ones.

## Building a custom week

Pick **Custom** as the split style and each training day starts empty. Every
empty day has its own **＋ Add a block** button, which opens the panel with that
day already chosen; pick a muscle, add it, and repeat until the day is the
session you want.

- On a custom day the blocks *are* the workout, so each move gets full working
  sets for your goal — compound lifts heavier, accessories lighter — and heavy
  compounds lead within each block.
- The day is titled after what you built ("Upper chest + Lats").
- Added for every week, each week draws different moves for the same blocks.
- **↻ Reshuffle exercises** draws fresh moves for every block and keeps them
  where you put them, instead of regenerating the week away.
- The abs finisher and cardio schedule still slot in around your days.
- Rebuilding the week asks first, since it clears the blocks (logged sets stay).

## Adding a block

Once a week is built, the **＋ Add a block** panel appends extra targeted work to
one day without changing the rest of the plan — the same idea as the abs
finisher, but aimed wherever you want.

- Pick a target from the dropdown (34 of them, grouped by body part: upper /
  lower / inner / outer chest, lats, inner back, upper back & traps, front /
  side / rear delts, biceps peak, triceps long head, forearms & grip, quads,
  glutes, hamstrings, inner thigh, calves, upper / lower abs, obliques …).
- The list opens with a **Desk-work support** group aimed at the weaknesses a
  day at a desk builds up: lower back from sitting, posture & rounded shoulders,
  neck & upper back, hips & hip flexors, knee support, wrists & forearms, and
  core & trunk stability. These are supportive strengthening blocks, not
  treatment — the panel says so, and pain that is severe, persistent or
  post-injury belongs with a clinician.
- An **Anterior pelvic tilt** group works the side that pulls the pelvis back
  toward neutral. **Full APT block** takes one move from each lever — glutes,
  hamstrings, deep core, and a split stance that lengthens the hip flexors — so
  it is always balanced; each lever is also on offer alone. Every move carries
  the posterior-tilt cue that makes it count, and swapping one stays within its
  lever.
- **Deep glute / piriformis — daily** (first in the Hip pain group) is a fixed
  ten-minute routine for deep gluteal tightness from sitting: figure-4 stretch
  2 × 45–60 s per side, lacrosse-ball glute release 60–90 s per side, and a
  half-kneeling hip flexor stretch with the glute squeezed, 2 × 45 s per side.
  Daily routines offer **Every day** in the day list (and pick it by default):
  the routine goes on all seven days, rest days included, and one ✕ removes it
  from all of them.
- **Deep glute / piriformis — strengthen** is the routine's strength half, for
  training days: a bridge progression for the glutes (both legs → one leg →
  loaded thrust), the side glute and deep rotators around the piriformis
  (clamshell, side-lying abduction, banded walk), a light-to-heavy hinge for
  the back of the hip, and deep core work against the forward tilt. One move
  from each lever, each with its cue.
- **Stretching blocks fold away.** A block made only of stretches and
  mobility drills (Right hip A + B, the deep-glute and neck & back dailies,
  …) sits under the day's training as one header showing how many of its
  moves are done. Tap it to open or close. It starts closed on days with
  training and open on stretch-only days, and the browser remembers each
  choice separately for those two kinds of day.
- **Right Hip Mobility (IR Restriction)** is a four-week routine for limited
  internal rotation in the right hip. Picking it installs two blocks:
  **A + B** (seven mobility holds, then two active-control drills) on every day,
  and **C** (banded walks, side-lying leg raises, glute bridges, dead bugs) on
  three days a week, leg and pull days first. Moves carry a **Right side** /
  **Both sides** tag, and the block shows its A / B / C sections. Timed holds
  get a **▶ Start hold** button on the timer bar; the set logs itself when the
  hold ends and rolls into the rest. A **progress panel** under the week
  covers:
  - each week's A + B days and C sessions;
  - the Sunday check: seated internal rotation, right and left in degrees,
    with an optional photo;
  - a right-vs-left chart against the 30–45° normal range;
  - at week 4, *"Consider PT evaluation / hip X-ray"* if the gap hasn't
    narrowed.

  Reminders: an evening A + B nudge (in-app when the app is open, plus a
  calendar file that works with it closed) and an optional stand-up reminder
  every 30 or 45 minutes while the app is open. The data lives in
  `split_irhip_v1` and goes into backups. When a set routine's moves, doses
  or cues change, a week saved under the old version is rebuilt on load and
  logged sets move with their exercises.
- A **Neck & back** group: **Daily mobility** (chin tucks, cat-cow, foam-roller
  thoracic extension, wall angels: one set each, about five minutes, every
  day); **Neck · Strengthen** (deep neck flexors, shoulder blades, upper-back
  rows, a loaded carry); and **Back · Popping & stiffness** (spine mobility,
  trunk stability such as bird dog, back extensors, rows). The panel note
  explains that painless popping is generally harmless, and lists the signs
  that need a clinician.
- A **Hip pain** group has one block per place it hurts, because what helps
  differs by location: **Front of hip / groin** (hip-flexor length, glutes,
  inner thigh, pelvic control), **Outside of hip** (the side glute, without
  stretches that press on the sore spot), **Back of hip / buttock** (glute
  stretches, gradual hinge loading), and **Deep pinch in the joint** (strength
  and control while staying out of the range that pinches). The panel note
  lists when to see a doctor or physical therapist instead.
- A **Toe walking** group stretches the calves and Achilles that hold the heel
  up, opens up ankle bend, and strengthens the shins that lift the toes:
  **Calf & Achilles stretches** (one straight-knee stretch, one bent-knee
  stretch, one ankle-mobility drill), a **Full block** that adds shin work or a
  heel-first walking drill, or **Shins & heel-first walking** alone. Stretches
  are held and logged in seconds, prefilled with the target hold; stretched
  muscles are painted blue in the demo, worked muscles red. The note in the
  panel says when toe walking is worth a professional's look.
- Choose the day, and whether it applies **every week** or only the one you're
  viewing.
- SPLIT draws up to three movements for that target from the exercise library,
  skipping anything the day already programs, so the added work comes with its
  how-to cues, animated demo, suggested loads and per-set logging.
- Targets with no movement your equipment can do are hidden — pick bodyweight
  and side delts drops out of the list rather than offering something you can't
  train.
- The block appears under its own labelled divider; the **✕** there removes it
  from every week.

## Disclaimer

SPLIT generates a general-purpose training template and is not medical or
professional fitness advice. Consult a qualified professional before starting
any new exercise program.
