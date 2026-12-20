# Design

> Brand and UI/UX decisions for the MVP. Stack choice: [ADR 0010](adr/0010-ui-stack.md). Requirements: [SPEC.md](SPEC.md). Users: [USERS.md](USERS.md).

## Brand

- **Name:** Dose Desk (unchanged).
- **Positioning:** "The experienced nurse's way of working, at every clinic counter. You decide."
- **Voice:** calm, clinical, plain English. Short sentences, active voice, no exclamation marks, no "warning" or "danger" wording. Say what is known, what is not, and who decides next. Example: "Can't tell yet. Needs a nurse to check line 4." Not: "Error: invalid dose!"
- **Wordmark:** "Dose" in semibold, "Desk" in regular, same size, in the foreground colour, beside a small teal mark (a rounded square holding a clipboard-check icon).

## Look

A calm work surface in the shadcn/ui new-york manner: zinc neutrals on a faintly cool page, white cards with hairline borders and a soft shadow, and one teal used sparingly for the primary action, the current place, focus and source threads. Tokens live in `web/app.css` under shadcn/ui's names.

## Colour tokens

Every text/background pair below is at least 4.5:1 (WCAG AA).

| Token | Value | Use |
| --- | --- | --- |
| `background` / `card` | `#F7F8F8` / `#FFFFFF` | page / cards, tables, app bar |
| `foreground` / `muted-foreground` | `#18181B` / `#5F5F6A` | text / secondary text (5.7:1 on `muted`) |
| `muted` | `#F4F4F5` | table head band, gutters, quiet panels |
| `border` / `input` | `#E4E4E7` / `#D4D4D8` | hairlines / form controls |
| `primary` (= `ring`, `brand`) | `#0F766E` | primary buttons, mark, links, focus ring, marked evidence |

Statuses are soft chips: a tint, a faint inset ring in the text colour, a drawn icon and the word.

| Status | Text on tint | Icon (lucide) + word |
| --- | --- | --- |
| `counts`, `complete`, `settled` | `#047857` on `#ECFDF5` | circle-check · Counts / Complete / Settled |
| `does_not_count` | `#6D28D9` on `#F5F3FF` | ban · Doesn't count |
| `needs_review` | `#92400E` on `#FEF3C7` | circle-help · Needs review |
| `unsupported` | `#52525B` on `#F4F4F5` | square-dashed · Not covered |
| `extraneous` | `#3F3F46` on `#FFFFFF` | circle-plus · Extra dose |
| `due` (plan) | `#0F766E` on `#F0FDFA` | arrow-right · Due |
| `undecided` (an alternative's outcome) | `#52525B` on `#FFFFFF` | circle-dashed · No rule decides |
| `escalated` (a case) | `#334155` on `#F1F5F9` | circle-arrow-up · Escalated |

- Colour never carries meaning alone: every status has its own drawn icon and a word, so statuses stay apart in greyscale. The label's text glyph (✓, ⊘, ?, ▭, +, →, ·, ↑) stays in the page for screen readers.
- No red. `does_not_count` is a rule outcome, not an alarm, so it is violet. Amber `needs_review` is the one status that asks for action; a refused approval or a failed rerun is amber too.
- Dark mode is not designed.

## Typography

**Inter** (variable, self-hosted so the demo works offline, with `cv11` and `ss01`) for all text; **JetBrains Mono** for booklet text, line ids, case ids and rule ids. Dates elsewhere are unambiguous: `3 Apr 2025`. Counts and dates use tabular numerals.

| Role | Size / weight |
| --- | --- |
| Page title | 24–28 px semibold, tight tracking |
| Card and section title | 14–16 px semibold, tight tracking |
| UI base, tables | 14 px regular |
| Question and its answers | 15 px |
| Secondary text, chips, table heads | 12–13 px |

## Layout

- **Shell:** a slim 56 px white app bar on every page: mark and wordmark, the two places (the current one shaded), and a muted "Demo · synthetic data" pill from 768 px.
- **Pages** open with a header: title, a one-line description or meta (dates, counts) with small icons.
- **Spacing** follows a 4/8 px rhythm: 16–24 px inside cards, 16–24 px between them.
- **Cards** are `rounded-xl`, hairline border, soft shadow. A table sits in a bordered frame: its caption is the frame's title bar, its column heads a muted band, its rows about 44 px tall.
- **390 px:** columns stack, padding tightens to 8–12 px, and every table fits without scrolling sideways.

## Case screen

Three columns on a 1280 px or wider screen; the status strip stays visible when scrolling.

```text
+-------------------------------------------------------------------+
| [mark] Dose Desk   All cases   Operations view    Demo · synthetic  |
| Case hard-01 | Visit date · Date of birth        [ⓘ Draft for a nurse] |
+-----------------+----------------------+--------------------------+
| EVIDENCE        | STEPS                | ASSESSMENT               |
| Booklet         | 1 Read booklet       | MMR  dose 1 ✓ Counts     |
|  L4 `03/04/2025`| 2 Date has 2 readings|      dose 2 ? Needs review|
| Earlier clinic  | ┌──────────────────┐ | VAR  dose 1 ✓ Counts     |
|  1 MMR dose     | │ QUESTION         │ | Catch-up plan            |
| Parent (lead)   | │ 3 April or 4 Mar?│ |  MMR ? Needs review      |
|  "airport shot" | │ (•) 3 April      │ |  3 Apr: none due         |
|                 | │ ( ) 4 March      │ |  4 Mar: dose 2 due today |
|                 | │ ( ) I don't know │ | Source: R2 v1 [link]     |
|                 | │ [Confirm]        │ | [Send to senior nurse]   |
+-----------------+----------------------+--------------------------+
```

## Operations view

```text
+-------------------------------------------------------------------+
| Operations · last month · 20 clinics (illustrative)               |
| Cases 412 | Median time 14 min | Held for review 38 | Repeat 9%   |
| Why cases are stuck        | Fix that pays off first              |
| Unknown product    ██████ 21 | "Priorix-X" mapping: 14 cases [Review]|
| Ambiguous date     ███ 11   | After approval: [Rerun 14 cases]     |
+-------------------------------------------------------------------+
```

## Interaction rules

- **Source spans.** Every fact has a source chip (`Booklet L4`, `R2 v1`). Hover, focus or click highlights the exact verbatim span in the evidence column (yellow-free: 2 px brand underline plus tinted background) and scrolls it into view. A fact with no source is not rendered (invariant 2).
- **Why.** Expanding an assessment row shows its why-trace (ADR 0011) as ordered source chips, grouped "From the record" (spans, readings, alias → product → antigen) and "From the rules" (rule and version, NCIS clause, status, approver).
- **Plan flags.** A rule that flags plan rows shows its approved wording once, under the plan table; each flagged row carries a "Flag: R6 v1" marker that links to it.
- **Question.** One question at a time, in a card between the steps, styled as the screen's primary action (teal ring, larger answer tiles). Plain-language prompt, 2–4 answers as large radio buttons, "I don't know" always last and equal in weight. After answering, the changed rows in the assessment are marked "Updated" for a few seconds, and the answer is logged.
- **Needs review.** It states why in one line, shows both readings side by side with consequences, and offers one primary action: "Send to senior nurse". The case then shows "Waiting for [role]" and the decision log. The model's explanation is labelled "Commentary", never styled as a fact.
- **Limits.** A persistent header strip says "Draft for a nurse to check. MMR and varicella only. No contraindication screening." `unsupported` rows say what is not covered. Proposed rules show a "Proposed, not yet approved" tag. Parent recollections show "Lead, not a dose".
- **Empty and failure states** say what happened and what to do next, in the same voice.

- **Approve.** In the operations view, "Approve" stays disabled with a plain message until a basis and approver role are filled in. Every approval shows "Simulated approval". After it, the affected cases' statuses are shown before and after.

## Accessibility and density

- Counter use: keyboard first. Tab order follows evidence, steps, assessment; answers pick with arrow keys, Enter confirms; `?` lists shortcuts.
- Visible teal focus: a field or answer card turns its border teal with a soft 3 px halo; a button gets a 2 px ring, offset; anything else a 2 px outline, offset; interactive targets at least 40 px, apart from links inside a line of text; UI text at least 14 px, secondary text at least 12 px.
- Status and span highlights readable in greyscale; screen-reader labels spell out status and source.
- Dense but calm: tables over cards, one accent, no animation beyond 150 ms colour and chevron transitions; respect `prefers-reduced-motion`.

## Deliberately not designed

Tablet-specific layouts, dark mode, login and roles, patient search, printing, localisation, parent-facing screens, the approvals workflow screens beyond one mapping approval, and charts beyond the two bars above.
