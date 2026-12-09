# PROGRESS
## Decisions
- No video/frames anywhere on the site. Houses are reconstructed procedurally from `src/data/residences.ts` (metres, NW origin, street = south).
- The walkthrough route and furniture layout are GENERATED from rooms + doors (src/lib/tour.ts, layout.ts) -> new houses need no hand-authored camera path.
- Tokens: `tailwind.config.ts`. Finishes catalogue: `src/data/materials.ts`. Textures are drawn procedurally (src/lib/textures.ts).
- Layouts are approximate reconstructions from reference footage; replace with real data when available.
## Done
- [x] Step 1: scaffold, tokens, schema, 3 residences
- [x] Step 2: full-screen 3D walkthrough (scroll + drag + room pills), furniture, live finishes drawer, Blueprints modal (2D plan, 3D dollhouse, PDF dossier)
- [x] Step 3: click walls/floors/cabinets/roof/trim/facade -> per-room finishes, hover label, Specification tab, PDF room-by-room table
## Known gaps / next
- [ ] Real ambient-occlusion post-processing (currently approximated with lighting)
- [ ] Step 3: Monograph Index landing page (residence selector currently 01/02/03 in the top bar)
- [ ] Step 5: Elevations + sections in Blueprints modal, room pins on 2D plan that jump the walkthrough
- [ ] Step 6: "Add New Residence" panel
- [ ] Mobile touch tuning
