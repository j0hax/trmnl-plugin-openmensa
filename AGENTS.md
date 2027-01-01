# AGENTS.md

TRMNL ePaper plugin showing openmensa.org canteen menus. `src/` is the whole plugin;
the repo is synced with TRMNL's plugin editor via GitHub Sync, so commits from
`trmnl-sync[bot]` may appear.

## Commands

- `trmnlp serve` – local dev server on :4567. Each layout renders in an iframe
  `/render/<layout>.html?screen_classes=…&width=W&height=H&model=…&orientation=…`. Open that
  URL directly to preview other devices — e.g. TRMNL X landscape:
  `screen_classes=screen screen--4bit screen--v2 screen--lg screen--landscape screen--1x&width=1040&height=780&model=v2&bit_depth=4&orientation=landscape`
  (portrait: 780×1040, `screen--portrait`). The outer preview page's model dropdown offers
  `v2 (TRMNL X)`; its `?model=` query param is ignored.
- `trmnlp build --png` – renders all four layouts to `_build/` (git-ignored). **The only
  reliable verification** — layout happens in framework JS at render time, so review the
  PNGs, not the HTML or Liquid alone. Needs network (hits the live OpenMensa API).
- `trmnlp lint` – keep green. Known rules: plugin `description` ≤ 35 chars, links in
  custom-field `description`s must be embedded `<a href>` (no bare URLs), plugin needs an
  `author_bio` field with a contact method.
- Commits: Conventional Commits, committed locally only — do **not** `git push`; the owner
  pushes.
- Never run `trmnlp push` or `trmnlp pull`; server sync belongs to the owner.

## Local preview

`.trmnlp.yml` `custom_fields` overrides defaults for local renders — e.g. `language: de`
to preview German, or a bogus `mensa_id` (999999) to exercise the empty states. Revert to
`custom_fields: {}` before committing.

## Architecture

TRMNL polls `polling_url` → the days JSON (bare array) lands in `input.data` →
`src/transform.js` (`run(input)`, Node serverless, `fetch` available) concurrently fetches
canteen info plus meals for up to 4 candidate days, picks the first day with published
meals, and returns a single state object consumed by all four templates.

- **All copy is localized in transform.js** (`I18N` en/de: weekday, date, prices, badges,
  empty states, price-group labels). Templates render pre-localized strings — never
  hardcode English text in `.liquid`.
- Layout names are counterintuitive: `half_horizontal` renders as the wide short strip,
  `half_vertical` as the tall narrow column — check `_build/*.png` for the shapes.
- Custom fields (`src/settings.yml`): `mensa_id`, `language`, `price_group` → arrive in
  `input.trmnl.plugin_settings.custom_fields_values`.

## TRMNL framework gotchas (verified on 3.4.11)

- `.layout` centers children on both axes; a row that should span the width needs
  `self--stretch`.
- `.flex` rows justify-content **center** by default. Left-aligned rows need `flex--start`
  (or `flex--between`; `flex--left` also exists). `flex--center-y` also sets
  justify-content:center — safe only on shrink-wrapped boxes. For a one-line row that must
  never wrap (name + badges), use `flex--nowrap` and `shrink-0` on the badges.
- Responsive sizes are **not viewport media queries**: `sm:`/`md:`/`lg:` and
  `portrait:`/`landscape:` variants apply via root classes (`screen--lg`, `screen--portrait`, …)
  that the framework sets per device model/orientation — so local renders exercise them.
  `data-clamp` takes the same suffixes (`data-clamp-lg`, `data-clamp-lg-portrait`, …).
- `w--full` on a table cell squeezes fixed-width sibling cells: values containing a space
  (German price "2,00 €") then wrap at that space, doubling row height. Spaceless strings
  ("€2.00") survive. Fix: non-breaking space in the formatter (de price uses `\u00A0`).
- `.label` (and `.title`) are block-level — sibling labels stack onto separate lines.
  To keep e.g. price and a dietary chip on one line, wrap them in
  `flex flex--row flex--start gap--xsmall`.
- `trmnlp build --png` defaults to 1-bit like the OG panel: fills with ~50%+ luminance
  (e.g. brand red `#f8654b`) map to white and vanish. Icons must be `currentColor` line
  art or use fills dark enough for 1-bit — the title-bar badge is a dark-gray rounded
  square with white cutlery: `#666666` is the exact gray the teal `#007a9e` quantizes to
  on 4-bit screens (pixel-verified; brand red was tried and washes out);
  `--color-depth 4` shows how color screens render.
- `data-overflow-max-cols="N"` on `.columns`: framework JS auto-balances `.item` elements
  into up to N columns. Section headers must be `.label` with `data-group-header="true"`
  to stay attached to their meals.
- `framework_version` and `id` in settings.yml are managed by TRMNL sync — don't hand-edit.

## Recipe review

- trmy's review feedback lives only in the TRMNL dashboard
  (`https://trmnl.com/plugin_settings/596218/recipe_review`) — the REST API and MCP tools do
  not expose it; read it in a signed-in browser. Address every item, then hit "ask again" there.
- Its suggested classes/attrs are valid for framework 3.4 — verified against
  `trmnl.com/framework/docs/3.4/element_sizes` and `/clamp`.

## OpenMensa API notes

- `/canteens/{id}/days` lists only upcoming days that have data; `closed: true` marks
  holidays.
- `/canteens/{id}/days/{date}/meals` returns 404 or empty until the canteen publishes
  (often same-day) — hence the multi-candidate-day fetch.
- Meal `notes` are German/Latin phrases: vegan `/vegan/i`, vegetarian
  `/ohne fleisch|vegetar|vegetabil/i` (see transform).
