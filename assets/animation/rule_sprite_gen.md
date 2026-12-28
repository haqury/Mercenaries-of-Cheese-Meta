Create a clean 2D game animation sprite sheet based strictly on the exact character in the first reference image, matching late-1990s Heroes of Might and Magic III painterly pre-rendered 2.5D fantasy illustration style.

path for save: assets/animation/unit (or assets/animation for heroes)

CHARACTER & EXACT SCREEN-SPACE HAND INVENTORY (MATCH REFERENCE EXACTLY):
- [ОПИСАНИЕ ПЕРСОНАЖА + КРИТИЧНЫЕ ДЕТАЛИ: ШЛЕМ БЕЗ/С ПЛЮМАЖЕМ, ЗНАМЯ, КРЕСТ, ПЛАЩ, КРЫЛЬЯ]
- BACK / NEAR ARM (screen-left side, closer to viewer): [ТОЧНЫЙ ПРЕДМЕТ ИЛИ "empty clenched hand / gauntlet — NO invented book/shield"]
- FRONT / FAR ARM (screen-right side, farther forward): [ТОЧНЫЙ ПРЕДМЕТ ИЛИ "empty clenched hand / gauntlet — NO invented book/shield"]

MANDATORY ANTI-DEFECT & CONSISTENCY RULES:
1. GRID, BACKGROUND & ZERO LINES:
   - Strictly 5 columns × 4 rows (17 frames total: 5 in Row 1, 5 in Row 2, 5 in Row 3, 2 in Row 4; Row 4 Cols 3, 4, 5 completely blank).
   - One continuous, flat, solid pure magenta #FF00FF canvas across the ENTIRE image.
   - ABSOLUTELY ZERO black, gray, or white grid lines, cell borders, boxes, shadows, floor ellipses, text, or numbers.
   - Avoid pink, purple, or magenta hues on armor, flames, cloth, blood, or magic glows (prevents chroma-key holes).

2. SCALE, MARGINS & LONG WEAPON FIT:
   - Scale the character down to ~58–65% of each cell's width/height (use ~55–60% for long spears, lances, banners, wings, mounts, or tall staves).
   - Leave HUGE empty #FF00FF margins on all four sides of every figure so NO spear butt, lance tip, pennant, wingtip, tail, cape, or slash arc ever touches or crosses a neighboring cell boundary.

3. SINGLE-INSTANCE, NO INVENTED ITEMS & EXACT WEAPON COUNT (ALL 17 FRAMES):
   - Every weapon, shield, banner, staff, and rein MUST appear in EXACTLY ONE copy in EVERY SINGLE FRAME (all 17 frames).
   - NEVER duplicate a weapon (e.g., NEVER draw two crossed spears or a raised spear plus an extra lower shaft during Row 3 Cast).
   - NEVER drop, erase, shrink, morph, or hide a held item in ANY frame (including r2c4, r2c5, r3c5, and r4c1!).
   - NEVER invent extra props that are NOT in the reference image (if the off-hand is an empty clenched fist/gauntlet in the reference, keep it an empty clenched fist/gauntlet in ALL 17 frames — do NOT invent a prayer book, dagger, or orb).

4. STRICT SCREEN-SPACE HAND-LOCK & ONE-HANDED GRIP RULE (CRITICAL!):
   - ALWAYS lock items by SCREEN SIDE (screen-left / near arm vs screen-right / far arm), NOT vague "weapon hand" labels that models flip on 3/4-facing figures.
   - The weapon MUST stay in the EXACT SAME ARM in ALL 17 frames — NEVER swap hands in r2c1 (wind-up), r2c3–r2c4 (strike/follow-through), or r3c1–r3c4 (cast)!
   - NEVER switch a one-handed sword, staff, or spear into a TWO-HANDED grip during attack (r2c2–r2c4) or cast (r3c1–r3c4). Both arms keep their own distinct role/item in every frame.

5. DESIGN & ACCESSORY LOCK (NO HALLUCINATED MUTATIONS):
   - Keep the helmet, plume (or bare helmet with NO plume), armor trim, cape, crest/cross, horse barding, and lance pennant/banner IDENTICAL to the reference image in ALL 17 frames.
   - NEVER add an unrequested helmet plume, NEVER drop a banner/pennant from a lance, and NEVER swap colors between rows (especially Row 2 Attack).
   - Prefer passing ONLY the character's reference image when a secondary layout reference risks bleeding foreign clothing, books, or hand positions into any frame (especially r4c1 Idle). If a secondary layout reference is used, NEVER copy its costume, items, or hand poses.

FRAME-BY-FRAME CHOREOGRAPHY (R = row 1..4, C = col 1..5):
- Row 1 (r1c1–r1c5, Walking / Trotting / Gliding cycle):
  - Smooth 5-frame loop facing right with steady head/torso height and consistent screen-left / screen-right arm assignments, weapons, shields, and banners in all 5 frames.

- Row 2 (r2c1–r2c5, Primary Attack — HAND-LOCK & ANTI-VANISH):
  - r2c1 (wind-up): pull primary weapon back WITH THE SAME ARM as idle (NEVER swap hands!). Keep secondary arm/item/banner fully visible.
  - r2c2 (peak wind-up): raise/draw primary weapon to peak with THE SAME ARM (no two-handed switch for one-handed weapons!); keep exact same helmet/plume/banner.
  - r2c3 (impact/strike): decisive thrust/slash with a SHORT, COMPACT white/silver/gold motion arc hugging the weapon tip (never crossing toward C4). Keep SAME ONE-HANDED GRIP and keep secondary arm/shield/reins/banner fully visible — NEVER grab the weapon with the off-hand or drop the shield.
  - r2c4 (follow-through — ANTI-VANISH RULE): extended recovery pose holding the primary weapon CLEARLY OUT IN FRONT OR TO THE SIDE in full view with THE SAME ARM — NEVER tuck or hide the sword/lance behind the shield, torso, or horse's neck; keep banner/pennant and secondary arm clearly visible.
  - r2c5 (return to guard — ANTI-VANISH RULE): smooth return matching idle posture — BOTH items, banner, and exact hand assignment fully intact (NEVER omit the lance/sword/banner on r2c5!).

- Row 3 (r3c1–r3c5, Magic / Skill Cast — SAME HAND & NO DUPLICATION):
  - Raise/tilt the SAME SINGLE weapon upward WITH THE SAME ARM as idle (NO hand swap, NO two-handed switch, NO second ghost shaft in the old diagonal position!).
  - Compact golden-amber/cyan/emerald runes spiral tightly AROUND the single weapon blade/tip so hand, shaft, blade, and banner remain clearly visible inside the glow (never replace with a solid orb or fireball).
  - Keep aura compact inside the cell margin (never spilling into neighboring cells).
  - r3c1 (channel start), r3c2 (rising runes around the SINGLE weapon), r3c3 (strong spiral runes around the SINGLE weapon), r3c4 (peak radiant flash around the SINGLE weapon), r3c5 (glow fades back to EXACT idle stance with weapon, banner, and secondary arm ALL fully intact — NEVER omit the weapon on r3c5!).

- Row 4 (r4c1–r4c2 active; r4c3–r4c5 completely EMPTY #FF00FF):
  - r4c1 (Idle): exact neutral standing/mounted combat stance matching the reference image — SAME screen-left / screen-right hands, BOTH items, banner, and helmet details fully intact (NEVER erase the lance or sword, NEVER add/drop a book).
  - r4c2 (Standing Hit Reaction): sharp upright recoil flinching backward while standing firmly on both feet/hooves, STILL HOLDING BOTH items clearly with exact same hands and banner intact. NEVER kneel, fall, collapse, or drop either item.
  - r4c3, r4c4, r4c5: completely blank solid #FF00FF background (zero pixels, zero shadows, zero glow bleed).

POST-GENERATION SELF-CHECK (BEFORE ACCEPTING A SHEET):
- [ ] Zero black/gray/white grid lines anywhere; r4c3–r4c5 are 100% blank #FF00FF.
- [ ] Same screen-left / screen-right arm holds the weapon in ALL 17 frames (check r2c1, r2c3, r2c4, r3c1–r3c4 specifically!).
- [ ] No two-handed grip switch for one-handed weapons (e.g. sword/staff/spear).
- [ ] No weapon or banner disappears in r2c4 (follow-through), r2c5 (return), r3c5 (cast return), or r4c1 (idle).
- [ ] No shield/reins disappears in r2c3 (strike), and no invented extra prop appears in an empty off-hand.
- [ ] No duplicated/double weapon shaft in r3c2–r3c4 (cast).
- [ ] No mutated helmet plume or missing pennant/banner in r2c1–r2c5 or r3c1–r3c5.
- [ ] No spear tip, wing, cape, or glow touches/crosses neighboring cell boundaries.
