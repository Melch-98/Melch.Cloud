# UI craft rules

Actionable checks for Melch.Cloud. Sources are MIT / Apache-2.0 rule sets, trimmed to what this product should apply. Impeccable restyle and colorize rules are not included.

Express every fix with the existing Tailwind tokens and `src/components/ui`. Do not add a styling system.

## URL, focus, keyboard, type

From Vercel Web Interface Guidelines.

- The URL is the view. Date range, platform, status, sort, pagination, open row, and selected record are query params. A reload and a shared link open the same view. Follow `/partnerships`: read once on mount, write with `router.replace` and `{ scroll: false }`, delete a param when it is the default, and leave unknown params in place.
- Links that go somewhere are `<a>` or `next/link`, so command-click and middle-click work. Buttons are for actions.
- Icon-only buttons have an accessible name. Decorative icons are `aria-hidden`.
- Focus uses `:focus-visible`. Do not remove the outline unless the gold focus ring from `globals.css` still shows.
- `⌘K` and Ctrl+K open the command palette. Escape closes transient UI. Arrow keys move through a list without a motion delay.
- Placeholders and loading copy end with `…`, never three periods.
- Numbers that sit in a column or update in place use tabular numerals (already on `.font-mono`).
- Flex text that truncates sits in a child with `min-w-0`.
- Dates and money go through `Intl` or the existing `makeFmt` helper.

## Motion and dark UI

- `color-scheme: dark` is set on `html` so scrollbars and native controls match the ground.
- `@media (prefers-reduced-motion: reduce)` turns off smooth scrolling, pulse, and transitions.
- Transitions list properties. `transition-colors duration-150` for color. Never `transition-all`.
- Do not animate layout: `width`, `height`, `top`, `left`, `margin`, `padding`. The desktop sidebar width changes in one frame.
- A drawer or sheet that does animate uses a fast ease-out curve, `cubic-bezier(0.32, 0.72, 0, 1)`, and stays under 500ms. It must be interruptible.
- Something the person does 100 times a day does not animate. That includes the command palette, arrow-key movement, and Escape.

## Feel

From make-interfaces-feel-better, applied inside the v2 surfaces.

- Optical alignment beats geometric centering when an icon is asymmetric (a play triangle sits a couple of pixels toward its point). Icon-side padding can be 2px tighter than the text side.
- Nested radii: outer radius = inner radius + padding, when the gap is small. This product's panels are already 10px. Do not invent a new radius scale.
- Surface hierarchy is the one already shipped: Primary Dark ground, Graphite raised cards, Charcoal fields, a 1px line for structure. Do not add a new elevation color.
- A button that changes label while pending (`Save` → `Saving…`) is wide enough for both labels so neighbors do not jump. Keep the spinner inside that width.
- Tactile press (`transform: scale(0.96)`, never below `0.95`) is for an occasional primary action. Do not put it on filter chips, table sorts, sidebar rows, or anything hit all day. Motion is never the only signal: color, label, or icon still changes.

## Time

From emil-design-eng and the UI cheatsheet.

- Under a minute: `just now`. Then minutes, hours, and days through `7d ago`.
- After 7 days, format an absolute date (`Dec 18, 2026`). Do not show `340d ago`.
- Use `freshnessLabel` in `src/lib/freshness.ts`. Do not add a second relative-time helper.

## States

From Impeccable `polish`, `harden`, and `clarify` only.

- Polish is a pass over the existing screen: loading, empty, error, success, disabled, and focus. It is not a redesign.
- Harden the edges the person will hit: long names truncate, a failed request stays on screen with a recovery, a slow load keeps the layout, reduced motion still leaves the screen usable.
- Clarify the words. An empty state names the case and the next action:
  - Nothing in this range or account: say that, and offer a wider range or the setup screen that already exists.
  - Filters hid every row: say that filters are the cause, and offer reset.
  - The request failed: say what failed in product language and how to retry or who can fix the connection. Do not lead with an internal code.
- Button labels name the outcome (`Show last 90 days`, `Reset filters`), not `OK` or `Submit`.
- Do not invent metrics, brand names, or account ids to fill an empty state.

## Out of scope

- Impeccable commands that restyle, recolor, or replace the visual system.
- New chart colors. Meta blue and Google green already mark those platforms on Campaigns; do not spread them.
- Database schemas, auth gates, and API contracts. A craft pass does not change who can open a route or what a route returns.
