Status: done
Blocked by: None

# 007: True to the tool (the left column always looks like the material)

Milestone: M5 (Bestseller media). Goals: G1 (a newcomer keeps a brush that looks like the
tool they chose), G3 (rounds stay fast).

## Problem Statement

The material you start with should matter. Today a material only keeps a few signature
settings inside wide bands, and every card grows from the card you picked. After a few
picks on the right (fantasy) side, even the left "realistic" column no longer looks like
the tool: a Pencil round turns into thick, colour-shifting strokes with broken edges.
The user: "a pencil stroke should always have the pencil texture to it, you can just
change if it's a soft or hard pencil depending on how much it smudges. It should always
look like a pencil has drawn it." The right side may be freer, but there must always be a
way back toward a true pencil.

## Solution

1. **Every material gets a true-to-the-tool profile** (`MATERIALS[].true`): the settings a
   real tool of that kind always has (strict, narrower than today's signature), and one
   **grade axis**: the way real tools of that kind differ from each other.

   | Material | Grade axis (one end → other end) |
   |---|---|
   | Pencil | hard 4H (thin, light, crisp, paper tooth shows) → soft 8B (wider, dark, smudgy soft edge) |
   | Charcoal | vine (light, grey, soft, breaks up) → compressed (dense, dark, bolder) |
   | Chalk | hard pastel (crisp, thin) → soft pastel (wide, powdery, fills the tooth) |
   | Ink | fine liner (even, thin) → brush pen (strong taper with pressure) |
   | Dry brush | little paint (broken streaks) → more paint (fuller streaks) |
   | Gouache | thin (watery, a bit see-through) → thick (opaque, flat) |
   | Watercolour | light glaze (pale, smooth) → rich wash (strong pigment, blooms, granulation) |
   | Marker | fine bullet → broad chisel |
   | Spray | fine airbrush (soft, dense) → spray can (coarser dots, wider) |
   | Oil | thin glaze (firm, see-through) → impasto (opaque, very wet, bristly) |
   | Texture | no grade axis: Texture stays as today |

   Only the brush colour, size and the tool's own textures (decision 0027) vary besides the
   grade. No colour shifts, scatter, second tip or exotic modes on a true card.
2. **The left (realistic) column is always true to the tool.** Its two cards are built from
   the material's profile at two different grades (one leaning hard, one leaning soft, or
   one near your current grade), taking only your colour, size and texture from the card you
   picked. So whatever you picked before, the left column always offers a real pencil, and
   clicking it brings you back.
3. **In between** stays close: anchored to the signature as today, with little extra
   freedom. **Fantasy** (right) stays as free as today.
4. **Card labels** name the grade: "pencil · 2B", "vine charcoal", "fine liner", "impasto".
5. A brush saved before this change loads as it is.

## Tickets

1. **Profiles.** `true` profile per material: strict settings + grade axis (two or three
   anchor points interpolated by a grade 0..1). Function `trueToTool(material, grade, from)`
   builds a true card, taking colour, size and texture from `from`.
2. **Rounds.** The two realistic slots use `trueToTool` at two grades (spread apart, one near
   the parent's grade if the parent is true). Placement keeps them in the left column.
3. **Labels.** Grade words in `describe()`.
4. **Docs.** DESIGN, DECISIONS, SESSION_LOG.

## Testing decisions

- Unit: for every material with an axis, after 4 rounds of always picking a right-column
  card, both left cards still pass `isTrue` (strict settings) and use one of the tool's own
  textures (or none where the tool has none).
- Unit: the two left cards differ in grade; picking a left card and exploring again keeps
  a true card on the left.
- Unit: Pencil at grade 0 is thinner and lighter than at grade 1, and both show the paper
  tooth (grain on).
- Visual: the material sheet's "after picking fantasy" rows show a true tool on the left
  (checked by eye).
- e2e: start Pencil, pick right-hand cards for 4 rounds, the left column labels still say
  pencil.

## Out of scope

- Real pencil smudging by finger (blending) for soft pencils: soft grades get a softer edge
  only, no wet mixing.
- A separate "Back to the tool" button: the left column is that option every round.

## Comments

- 2026-12-05, built: approved as written. Grades live in `MATERIALS[].grades` (two ends + names)
  rather than a separate `true` profile: the strict settings are the material's start brush, so
  a true card is the start brush at a grade. The two true cards are extra plan slots (the round
  keeps six of its other cards). Labels use the grade name ("Pencil 2B · paper texture"),
  through `cardLabel`, not `describe()`. Pencil's texture changed to subtract mode (decision 0029).
