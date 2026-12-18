---
name: ui-craft
description: >-
  Melch.Cloud UI craft bar for layout, motion, loading, empty states, URL state,
  and focus. Use when building or changing interface code. Locked to Melch Media
  brand guidelines v2 and the shared components in src/components/ui.
---

# UI craft

Use this when changing what a person sees or operates in Melch.Cloud. Read the rules below before editing. The longer checklist is in [references/rules.md](references/rules.md).

## Brand lock

Melch Media v2 is the only theme.

- Ground `#0D0D0D`, raised surface `#222222`, fields `#333333`, text white, accent Cream `#C8B89A`. Brown `#8B7550` is the muted chart mark. Sage and coral are the existing good/bad chart marks.
- Use the tokens already in `tailwind.config.ts` (`brand.*`, `chart.*`, `line`, `surface`) and the shared pieces in `src/components/ui` (Panel, KpiCard, SectionHeading, pills, brand marks, SkeletonBlock).
- Do not add a color, a second type stack, or a one-off surface that the shared components already cover.
- Do not restyle or recolor a screen to satisfy a generic craft rule. Fit the rule to this theme.

## Verify, then say what you did not

After a UI change, exercise the affected flow. In the summary, name what you verified and what you could not (auth wall, missing data, viewport you did not open). Do not describe an unchecked path as done.

## Non-negotiables

- Filters, tabs, sort, and selection that define the view live in the URL. Omit defaults. Keep unrelated params.
- `prefers-reduced-motion: reduce` disables smooth scrolling, pulse, and transitions (see `src/app/globals.css`).
- `color-scheme: dark` stays on `html`.
- No `transition: all`. No animating `width`, `height`, or other layout properties. Name `transform` or `opacity`, or `transition-colors`.
- Keyboard actions used constantly (`⌘K`, arrow keys, Escape) appear and dismiss with no animation. Collapse of the desktop sidebar is instant. The collapsed `<aside>` box is the icon rail (`SIDEBAR_COLLAPSED_WIDTH`, 70px).
- Loading UI matches the shape of the finished cards or table. Use `SkeletonBlock`. Copy uses the single character `…`.
- Empty states say which case it is: nothing here, filters hid it, or the request failed. Each one has a concrete next action.
- Relative times stay relative through 7 days, then become an absolute date (`freshnessLabel`).
- A pending button keeps its width. Press feedback (`scale(0.96)`) is only for an occasional primary action, never for a control used all day.
