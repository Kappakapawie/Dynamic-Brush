# Decisions

Append-only, newest at the bottom.

## 0001: Specs and tickets live in docs/specs/
Work is tracked as local markdown, not GitHub issues, so specs, tickets and code stay in one place. Format: `docs/agents/issue-tracker.md`.

## 0002: Decision log replaces ADRs
Decisions are short entries in this file instead of separate files in `docs/adr/`, to keep the record light and in one place.

## 0003: Result-driven brush breeding, in steps
Photoshop already exposes every brush parameter, so a nicer settings panel is not a product. Dynamic Brush breeds brushes from visual picks instead, one step (group of settings) at a time, so each round varies 8-15 meaningful settings rather than ~70 at once.

## 0004: The brush is made only of exportable settings
A brush (the genome) holds exactly the settings the target engines share (Photoshop first, the Procreate overlap later) plus per-app extras, so every bred brush can be rebuilt in the target app. Speed/time dynamics and wet mixing wait until a target that supports them (see BACKLOG).

## 0005: Photoshop first, Procreate second
Procreate is probably the bigger brush market but is iPad-only and nobody on the team can test it yet; the user can test Photoshop, and Procreate also imports `.abr`. Procreate export follows with automated file checks and volunteer testers.

## 0006: Stack: TypeScript engine with a CPU rasteriser, Svelte 5 UI, Vite
The brush engine is framework-free TypeScript and deterministic (same brush + seed + path gives the same pixels), so it is testable in Node with Vitest. Tips, grain and strokes are rasterised on the CPU into plain pixel buffers: exact per-pixel blend math (texture modes, dual brush), the same code feeds export, and card-sized strokes cost a few ms. WebGL2 (planned in the grill) only if G3 is missed. UI in Svelte 5; Vite for build; Playwright for browser checks. No other runtime dependencies without a logged decision.

## 0007: Export as native .abr v6.2
The user confirmed that our `.abr` v6.2 file (sampled tips, shape dynamics, scattering, transfer, wet edges, noise, build-up) imports and paints in Photoshop, so we write `.abr` directly and drop the Photoshop-script fallback. Texture, dual brush and colour dynamics keys are added in M2 from a Photoshop reference file.

## 0008: Explore whole brushes; steps become an advanced mode
The user found that picking a card made every later round nearly identical, and that breeding one technical step at a time (e.g. Motion) gave nine near-copies. The tool's purpose is to show different designs and let the user pick. So the main screen varies the whole brush, keeps a close-to-wild spread every round (no narrowing), picks cards that look different, lets the user keep parts in plain words, and offers Fine-tune on request. The seven Photoshop steps stay as "Step by step (advanced)". Replaces the narrowing strength of 0003.

## 0009: Procedural texture library instead of photo textures
The user asked for richer textures (paper, cardboard, bark, stone, crosshatch...). We generate them procedurally (value noise + tileable Worley cells), 16 types, rather than shipping photo textures: no licensing, seamless tiles, any seed gives a new variant, and they export to Photoshop as patterns the same way. Photo textures stay a backlog item (start from a photo).

## 0010: Focused Explore rounds and a history tree
The user noticed that keeping some parts (shape, texture or motion) and varying the rest gave the most interesting choices, and asked to always be able to go back to any earlier pick. So each Explore round now mixes one close card, cards that change exactly one part (tagged on the card), and wild cards; and linear Back is replaced by a branching history tree of snapshots, where choosing from an old snapshot opens a new branch.

## 0011: Every card is its own experiment; ♥ finds what is special
The user's best rounds came from keeping some parts (Colour + Flow above all) and varying the rest, and they wanted the first rounds to vary a lot and a way to say "more of what makes this one special". So the first three rounds are all wild; later rounds give each card its own keep rule with partner pairings (tagged), prefer lively-looking cards, and ♥ finds the special aspects by ablation and keeps them while the rest explores. Test sheet judged by the user ("gave me the aha"). The plain test strips stay; the colourful underpainting was not better. Replaces the one-part-per-card rounds of 0010; the history tree of 0010 stays.

## 0012: Cards run from realistic (left) to fantasy (right)
The user asked for the nine brushes to flow from realistic on the left to fantasy and crazy on the right, where realistic means "like real art tools", in three columns, keeping the per-card experiments and ♥. Cards are bred leaning realistic or fantasy and then placed by a fantasy score, so the columns hold even when an experiment can only change a few settings.

## 0013: Craziness ramps up; "Work on" forces change
The user found round 2 already too extreme. The fantasy and middle columns now ramp up over eight rounds while the left column stays realistic. The user also asked for the opposite of Keep: "Work on" makes every card change the chosen parts and keeps the rest.

## 0014: Colour themes; colour is set in Photoshop, not stored in the brush
The user wanted an easy way to change the brush colour and to try colour themes. Photoshop brushes paint with the foreground colour and an .abr preset doesn't carry one, so themes set the preview's brush, second and paper colours, and the export panel tells the user which foreground/background to set in Photoshop.

## 0015: Cards first; Keep and Work on become one Steer control
The user asked for better interface and UX. On a laptop only three of nine cards were visible under three rows of chips. The controls moved to a side panel, Keep and Work on merged into one chip per part that cycles free → keep → work on (a part can't be both), the nudges and themes folded into menus, and the card board is sized so all nine fit.

## 0016: On claude.ai the .abr downloads inside a .zip
The artifact viewer blocks a page's own downloads and only lets it offer common file types through its downloads capability; .abr is not one of them. The export wraps the .abr in a stored .zip there (a tiny writer, no dependency); the local app still downloads the .abr directly.

## 0017: Pushes are switches, colours stay visible
The user found the Push menu confusing (one push at a time) and didn't want colours hidden in a menu. Pushes became chips like Steer: several can be on, opposites exclude each other, and they stay on round after round, like Keep and Work on. Colours moved to an always-visible row under the top bar, and Done · Export sits with My brushes and New.

## 0018: A palette holds several brush colours
The user wanted palettes to offer new brush colours. Each palette keeps one second colour and paper and gets four brush colours; clicking the active palette again, or Shuffle, moves through them, so one mood can be tried with different brush colours before moving on.

## 0019: Materials keep their identity; Texture is one material; 40 textures
The user wants an ink brush to stay an ink brush. Each material gets a signature of narrow bands from how the real tool behaves, and every card is anchored to it, so rounds explore texture, colour and spread around the tool; Become… swaps the material and keeps what was bred. Single textures (bark, stone, crosshatch) folded into one Texture material with 40 textures.

## 0020: Four more texture groups (64 textures)
The user asked for other texture categories. Added built, liquid, organic and cosmic, six textures each (64 in total). Built, liquid and organic count as real surfaces for realistic cards; cosmic joins pattern and natural on the fantasy side. The tile-speed test checks the average (under 15 ms) with a 40 ms cap per texture, because single timings were noisy while other tests ran.

## 0021: Blend modes follow the paper
On dark palettes several cards were dark on dark, although the palettes' brush colours are light: the cards used darkening blend modes (multiply, darken, burn), which can only darken the paper. The blend mode now follows the paper: on dark paper each darkening mode becomes its Photoshop lightening twin (screen, lighten, colour dodge, linear dodge), and back on light paper. It changes the brush itself rather than only the preview, so the export paints like the card.

## 0022: Wet mixing on one wetness scale; Oil; Mixer Brush export
The user wants strokes to mix like oil paint. After trying a demo they chose one wetness scale: very wet blends easily with the colours under it, dry just paints over; nothing animates or drips after the stroke. Oil is a new material (wetness 0.35-1); Gouache may explore up to 0.5 and Watercolour up to 0.8; the other materials stay dry. Wet brushes export as Photoshop Mixer Brushes: the user's own preset showed the Mixer settings live in the .abr's tool options (class `MixB`), so no tool preset (.tpl) is needed, and we write the same keys in the same order.

## 0023: Marker material and real watercolour effects (from the bestsellers)
The two best-selling Procreate packs on Creative Market are a realistic watercolour set and a realistic alcohol marker set. Markers are a new material (transparent even colour, multiply so overlaps darken, constant nib, ink pooling, slight bleed); Watercolour gains granulation, blooms and bleed. These four are preview effects that Photoshop brushes can't store: export uses the closest Photoshop settings and the export panel names what is preview only, decided with the user. Every other material keeps them at 0.

## 0024: Wet looks come from smooth clumps and runny liquid, never from fine noise
The user's rule after the watercolour lost its wet look: show wetness as soft clumps of pigment, smooth halos, pooled darker rims and colours running into each other. Fine per-pixel noise or grit reads as dry pigment and does the opposite. Wet effects (granulation, bleed, blooms, wet mixing) must stay smooth; noise belongs to dry media (pencil, charcoal, chalk, spray).

## 0025: Paper grain is dry too: Watercolour has none, Oil at most a faint weave
The user added that grain also works against the wet look. Watercolour no longer has a paper grain or noise (its granulation does the paper's work, as soft clumps); Oil keeps at most a faint canvas weave (depth up to 0.15) and no noise. Gouache, when it explores wetness, still may have grain (backlog).

## 0026: Watercolour gets real wash textures (a new "wash" group)
The user wanted watercolour textures, not only simulated effects. Six smooth textures (flat wash, wet-in-wet, backrun, tide line, pigment clumps, salt burst) form a tenth texture group; they follow 0024 (no grit). Unlike blooms or bleed they are ordinary textures, so they export to Photoshop exactly. Watercolour uses them as its own textures. 70 textures in total.

## 0027: Textures run from the tool's own (left) to others (right)
The user's idea: the left cards always show the tool's original, realistic textures; to the right they get more creative and explore other textures and patterns. Each material lists its own textures (Texture has none and explores all). Realistic cards always use one of them (sometimes a different one); in-between cards lean to them in early rounds; fantasy cards mostly switch to other textures (real surfaces first, anything once rounds are hot). Placement puts a card with a foreign texture right of every card using the tool's own.

## 0028: A head menu for Explore / Fine-tune / Step by step; Material at the bottom
The user wanted Fine-tune and Lively as a head menu that changes what the panel shows, and the materials at the very bottom. Chosen with the user: three tabs at the top of the side panel (Explore, Fine-tune, Step by step); Lively stays a switch inside Explore and Fine-tune, because it combines with either. The old Fine-tune chip and the Explore / Step by step buttons are gone.

## 0029: The left column is always true to the tool (grades, spec 007)
The user wants the starting material to matter: a pencil stroke should always look like a pencil drew it, only soft or hard. Every material (but Texture) gets a grade axis, and each round leads with two cards built from the material at two grades, taking only size and the tool's own texture from your pick; they fill the realistic column. The other columns breed as before, so the right side stays free. Pencil now uses a fine paper texture in subtract mode, because the old height mode looked like solid ink in the card preview.

## 0030: Realistic textures are real photo scans; real on the left, unreal on the right, always new
The user wanted realistic textures replicated from the real thing, not invented. 47 realistic textures are now CC0 photo scans (ambientCG, Poly Haven) made into seamless 128 px greyscale tiles by `tools/build-scans.py` (height map, or the colour photo as grey) and stored in `src/engine/scans.ts` at 6 bits per pixel (~770 KB). Feathers, hair, fish scales, cells and fingerprints had no scan and stay generated, as do the wash and liquid effects and every unreal texture. Real means found in the world (natural surfaces like bark, leaves and fur moved from the fancy side); unreal means patterns, cosmic and a new dream group (aurora, wormhole, fractal, plasma, galaxy, lightning, iridescent film, sound waves, topographic, moiré, kaleidoscope, liquid chrome). The Texture material puts real textures left and unreal ones right, and its tip, colour and motion move only a third as far. Every card in a round gets a texture no other card shows, except the close card, a "Your texture" card, a kept/locked texture and Fine-tune.

## 0031: Texture mixing bakes two textures into one pattern, including a cut-paper collage
Photoshop holds one texture per brush, but ours are generated or scanned tiles, so two can merge into one new tile that exports exactly. Six modes: multiply, overlay, big + small, inside (the second in the first's highs or lows), morph, and collage (the user's idea: scissor-cut or torn pieces of the second texture, turned and pasted over the first). The second texture's size snaps to ½, 1, 2, 3 or 4 times the first so the merged tile still repeats; a tile then spans up to four single tiles. Mixes are bred like any setting by column: left cards only mix the tool's own (Texture: real) textures, fantasy cards mix more as rounds heat up, and crossing two cards with + mixes their textures.

## 0032: Tighter / Wider taper is a Push pair
The user wanted a specific way to make the tip's width answer pressure tighter or wider. Chosen with the user: stroke width (not roundness), as a Push pair like Softer/Crisper. Tighter taper sets size to follow pressure and lowers the minimum size; Wider taper raises it. Pushes can now set a choice setting, not only numbers and switches.

## 0033: A Less broken push, and push names that say what they change
The user asked how to make a stroke more coherent (less jagged, less split up, less varied) and wanted it clearer in the names. Nothing switched the second tip off again, so Less broken joins More broken as its opposite. Rougher/Smoother became Rougher edges/Smoother edges and Tighter became Less scattered (it was easy to confuse with Tighter taper).

## 0034: Dry media catch the paper tooth by pressure (Height mode, texture each tip, minimum flow)
The user: every brush should realistically have some texture, not only texture brushes; look at real pencil first. Real graphite (a hatching scan, graphite guides, Procreate grain docs) is nearly two-tone fine specks: light pressure touches only the tops of the paper tooth, heavy pressure fills the dips, edges break up, the tooth belongs to the paper. Ours was a blotchy grey worm (a grainy tip in subtract mode, magnified by the card scale). Pencil, Charcoal and Chalk now texture each dab in Height mode at full depth with flow following pressure, plus a new `minFlow` gene (Photoshop's Transfer > Flow > Minimum, written as `Mnm ` in the flow dynamics), on four new tooth textures made from the paper scans (finer, shading removed, heights evened out). We chose this over "depth follows pressure" because Photoshop's Height mode already fills the tooth by flow, so it exports exactly; graphite sheen was left out because it can't export. Each brush carries its paper (no page-wide paper).

## 0035: Random tip rotation is only fantasy for tips that point somewhere
Turning a round pencil or charcoal tip at random per dab is what a hand does and keeps rough edges from repeating; the realism score counted any angle jitter as fantasy and realistic cards capped it at 0.15. Now both scale with how much the tip has a direction (`tipOriented`: ellipse and bristle tips fully, others by how squashed they are).

