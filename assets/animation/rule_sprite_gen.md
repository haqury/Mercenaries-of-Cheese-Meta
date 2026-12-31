Create a clean 2D game animation sprite sheet based strictly on the exact character in the reference image, matching late-1990s Heroes of Might and Magic III painterly pre-rendered 2.5D fantasy illustration style.

path for save: assets/animation (heroes) or assets/animation/unit (units)

CHARACTER & EXACT SCREEN-SPACE HAND INVENTORY (MATCH REFERENCE — ALL 12 FRAMES):
- [ОПИСАНИЕ ПЕРСОНАЖА, ОБА ПРЕДМЕТА, ОСОБЫЕ ДЕТАЛИ: ШЛЕМ/ПЛЮМАЖ, ЩИТ, ЗНАМЯ, МАУНТ]
- BACK / NEAR ARM (screen-left side, closer to viewer): [ТОЧНЫЙ ПРЕДМЕТ ИЛИ "empty open/clenched hand"]
- FRONT / FAR ARM (screen-right side, farther forward): [ТОЧНЫЙ ПРЕДМЕТ ИЛИ "empty open/clenched hand"]

1. GRID, BACKGROUND & ZERO LINES:
   - Strictly 4 columns × 3 rows (12 equal square cells, ALL 12 cells filled — zero empty cells).
   - One continuous, flat, solid pure magenta #FF00FF canvas across the ENTIRE image.
   - ABSOLUTELY ZERO black, gray, maroon, or white grid lines, cell borders, boxes, shadows, floor ellipses, text, or numbers.
   - Scale the character down to ~55–60% of each cell's width/height (~50–55% for mounts, wings, or long spears/halberds) so ALL boots, hooves, wings, plumes, and weapons have wide empty #FF00FF margins on all four sides.
   - Avoid pink, purple, or magenta hues on armor, plumes, cloth, flames, or magic glows (prevents chroma-key holes).

2. STRICT SCREEN-SPACE HAND-LOCK, ANTI-MIRROR & ANTI-VANISH (ALL 12 FRAMES):
   - Lock every item by SCREEN SIDE (screen-left / near arm vs screen-right / far arm), NOT vague "left/right hand" labels.
   - NEVER swap weapon and shield/off-hand between arms — especially during **r2c1–r2c2 (wind-up / overhead raise)** and **r3c2–r3c3 (cast peak)**! Do NOT mirror the upper body.
   - NEVER drop or hide either weapon/shield during **r1c3–r1c4 (walk stride)** — both hands keep holding their exact items while legs step!
   - NEVER switch a one-handed weapon (sword, staff, dagger, spear) into a two-handed grip, NEVER duplicate a weapon shaft, and NEVER invent missing props for an empty off-hand.
   - Keep helmet, plume (or bare helmet), cape, crest, banner, and mount barding identical to the reference in ALL 12 frames.

FRAME-BY-FRAME CHOREOGRAPHY (4 columns × 3 rows = 12 frames):
- Row 1 (r1c1–r1c4, Idle, Hit & 2-Frame Stride):
  - r1c1 (Idle — MASTER ANCHOR): exact neutral standing/mounted combat stance matching the reference image — SAME screen-left / screen-right hands, BOTH items, banner, and helmet details fully intact.
  - r1c2 (Standing Hit Reaction): sharp upright recoil flinching backward while standing firmly on both feet/hooves, STILL HOLDING BOTH items clearly with exact same hands and banner intact (NEVER kneel, fall, or drop either item).
  - r1c3 (Walk Step A — KEEP BOTH ITEMS!): forward stride with near leg forward, steady head height, **EXACT SAME weapon and shield/reins visible in the EXACT SAME hands as r1c1** (NEVER drop the sword/staff during walk!).
  - r1c4 (Walk Step B — KEEP BOTH ITEMS!): opposite stride with far leg forward, steady head height, **EXACT SAME weapon and shield/reins visible in the EXACT SAME hands as r1c1** (keep staff/weapon angle natural and upright!).

- Row 2 (r2c1–r2c4, 4-Frame Primary Attack — NO HAND SWAP & ANTI-VANISH):
  - r2c1 (wind-up — SAME HAND!): pull primary weapon back WITH THE EXACT SAME ARM as r1c1 (do NOT cross behind shield or grab with off-hand!). Keep secondary item (shield/reins/off-hand) clearly visible on its original screen side.
  - r2c2 (peak wind-up — DO NOT SWAP SHIELD/WEAPON!): raise/draw primary weapon to peak WITH THE EXACT SAME ARM as r1c1 (no two-handed switch for one-handed weapons, shield stays on its original screen side!).
  - r2c3 (impact/strike): decisive thrust/slash with a SHORT, COMPACT white/silver/gold motion arc hugging the weapon tip. Keep SAME ONE-HANDED GRIP and keep secondary arm/shield/reins/banner fully visible.
  - r2c4 (follow-through & recovery): extended recovery pose holding the primary weapon CLEARLY IN FULL VIEW with THE SAME ARM (never hide behind shield/torso, never omit banner/weapon).

- Row 3 (r3c1–r3c4, 4-Frame Magic / Skill Cast — SAME HAND & NO DUPLICATION):
  - Raise/tilt the SAME SINGLE weapon upward WITH THE EXACT SAME ARM as r1c1 (NEVER move staff/sword across the body to the other hand in r3c2–r3c3! NO two-handed switch, NO second ghost shaft).
  - r3c1 (channel start): lifting weapon slightly with faint runes.
  - r3c2 (building power): weapon raised higher with compact glowing runes spiraling tightly AROUND the single weapon tip/blade (keep hand and original screen side!).
  - r3c3 (peak spell release): peak height with bright compact burst of spell energy around the SINGLE weapon (weapon, hand, and secondary arm ALL clearly visible on their original screen sides).
  - r3c4 (recovery): lowering weapon back toward r1c1 guard stance as glow fades, with weapon, banner, and secondary arm ALL fully intact.

3. FLYING / WINGED UNITS (SPECIAL RULE — ALL 12 FRAMES AIRBORNE / SOARING):
   - Applies to winged creatures (`royal_griffin`, `archangel`, `seraph`, `elder_dragon`, `ud_bone_dragon`, `el_phoenix`, etc.).
   - Scale DOWN further to ~46–52% of each cell's width/height so PEAK UPSTROKE wings (`r1c3`), SWEPT DOWNSTROKE wings (`r1c4`), halos/horns, weapons, tail, AND tucked boots/paws/claws ALL keep wide empty `#FF00FF` margins on all four sides.
   - NO walking feet on the ground for `r1c3–r1c4`! Replace the 2-frame walk stride with a **2-frame flying wingbeat cycle**:
     - **r1c1 (Hover Idle — MASTER ANCHOR)**: poised hovering/airborne stance facing right, wings raised proudly behind shoulders, legs/paws slightly relaxed/poised (NOT heavy stomping flat stance), ALL items & halo/horns intact.
     - **r1c2 (Airborne Hit Reaction)**: mid-air recoil flinch backward, wings snapping/flaring defensively, STILL holding all weapons on their locked screen sides.
     - **r1c3 (Flight Wingbeat A — HIGH UPSTROKE)**: body leaning slightly forward in mid-air flight, **legs/boots/claws tucked back/trailing** (clearly OFF the ground!), **wings swept HIGH UP** at peak upstroke, ALL weapons/halo/tail fully visible!
     - **r1c4 (Flight Wingbeat B — LOW DOWNSTROKE)**: body soaring slightly higher forward in mid-air flight, **legs/boots/claws tucked back/trailing** (clearly OFF the ground!), **wings swept WIDE/DOWN** at full power downstroke, ALL weapons/halo/tail fully visible!
   - **Row 2 (r2c1–r2c4, Aerial Swoop Attack)**: swooping forward strike with wings flaring wide for thrust/balance, weapons strictly locked to their original screen sides, short compact slash/flame arc hugging the tip.
   - **Row 3 (r3c1–r3c4, Hovering Magic / Breath Cast)**: hovering aloft with wings spread majestically wide, compact spell/fire aura around single weapon/jaws (keep face, wings, weapons, and boots/claws clearly readable).
   - **ZERO TEXT / ZERO CAPTIONS / ZERO LABELS** anywhere on the image (never write frame names under sprites!).

POST-GENERATION SELF-CHECK (ALL 12 FRAMES):
- [ ] Zero black/gray/maroon/white grid lines and ZERO text labels/captions; full head/halo/horns/wings/boots/hooves/claws inside wide margins.
- [ ] Both items are FULLY VISIBLE on **r1c3 and r1c4** — no missing sword/weapon!
- [ ] For **flying units**, `r1c3` clearly shows **UPSTROKE wings** and `r1c4` clearly shows **DOWNSTROKE wings** with legs/paws tucked off the ground!
- [ ] Weapon and shield/off-hand do NOT swap sides on **r2c1–r2c2 (wind-up)** or **r3c2–r3c3 (cast)**!
- [ ] Primary weapon is fully visible on **r2c4 (follow-through)** and **r3c4 (cast recovery)**.
- [ ] No duplicated weapon shafts, no mutated helmet plume, no invented extra props.
