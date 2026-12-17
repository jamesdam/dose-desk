# Design

> Brand and UI/UX decisions for the MVP. Stack choice: [ADR 0010](adr/0010-ui-stack.md). Requirements: [SPEC.md](SPEC.md). Users: [USERS.md](USERS.md).

## Brand

- **Name:** Dose Desk (unchanged).
- **Positioning:** "The experienced nurse's way of working, at every clinic counter. You decide."
- **Voice:** calm, clinical, plain English. Short sentences, active voice, no exclamation marks, no "warning" or "danger" wording. Say what is known, what is not, and who decides next. Example: "Can't tell yet. Needs a nurse to check line 4." Not: "Error: invalid dose!"
- **Wordmark:** text only. "Dose" in semibold, "Desk" in regular, same size, deep teal; no logo or icon image.

## Colour tokens

Neutral base, one brand accent, four status colours. Text/background pairs below are designed for at least 4.5:1 (WCAG AA); S4 checks them with a contrast tool.

| Token | Value | Use |
| --- | --- | --- |
| `bg` / `surface` | `#FAFAF9` / `#FFFFFF` | page / panels |
| `ink` / `ink-muted` | `#1C1917` / `#57534E` | text |
| `line` | `#D6D3D1` | borders |
| `brand` | `#0F5F6B` | wordmark, links, focus ring |

| Status | Text on tint | Icon + label |
| --- | --- | --- |
| `counts` | `#166534` on `#DCFCE7` | ✓ Counts |
| `does_not_count` | `#5B21B6` on `#EDE9FE` | ⊘ Doesn't count |
| `needs_review` | `#854D0E` on `#FEF9C3` | ? Needs review |
| `unsupported` | `#44403C` on `#E7E5E4`, dashed border | ▭ Not covered |
| `extraneous` | `#44403C` on `#F5F5F4`, solid border | + Extra dose |
| `due` (plan) | `#0F5F6B` on `#E0F2F1` | → Due |
| `complete` (plan) | `#166534` on `#DCFCE7`, as `counts` | ✓ Complete |
| `undecided` (an alternative's outcome) | `#57534E` on `#FFFFFF`, dotted border | · No rule decides |

- Colour never carries meaning alone: every status has an icon, a word and its own border style.
- No red. `does_not_count` is a rule outcome, not an alarm, so it is violet. Amber `needs_review` is the one status that asks for action.
- Dark mode is not designed.

## Typography

**Inter** (variable, self-hosted so the demo works offline) for text, 15 px base. **JetBrains Mono** for source spans, dates as written and ids. Dates elsewhere are unambiguous: `3 Apr 2025`.

## Case screen

Three columns on a 1280 px or wider screen; the status strip stays visible when scrolling.

```text
+-------------------------------------------------------------------+
| Dose Desk   Case hard-01 · age 2y   [Limits ⓘ]   Draft, not advice |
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
- **Question.** One question at a time, in a card between the steps. Plain-language prompt, 2–4 answers as large radio buttons, "I don't know" always last and equal in weight. After answering, the changed rows in the assessment are marked "Updated" for a few seconds, and the answer is logged.
- **Needs review.** It states why in one line, shows both readings side by side with consequences, and offers one primary action: "Send to senior nurse". The case then shows "Waiting for [role]" and the decision log. The model's explanation is labelled "Commentary", never styled as a fact.
- **Limits.** A persistent header strip says "Draft for a nurse to check. MMR and varicella only. No contraindication screening." `unsupported` rows say what is not covered. Proposed rules show a "Proposed, not yet approved" tag. Parent recollections show "Lead, not a dose".
- **Empty and failure states** say what happened and what to do next, in the same voice.

- **Approve.** In the operations view, "Approve" stays disabled with a plain message until a basis and approver role are filled in. Every approval shows "Simulated approval". After it, the affected cases' statuses are shown before and after.

## Accessibility and density

- Counter use: keyboard first. Tab order follows evidence, steps, assessment; answers pick with arrow keys, Enter confirms; `?` lists shortcuts.
- Visible 2 px focus ring; targets at least 40 px; body text at least 15 px.
- Status and span highlights readable in greyscale; screen-reader labels spell out status and source.
- Dense but calm: tables over cards, one accent, no animation beyond a 150 ms fade; respect `prefers-reduced-motion`.

## Deliberately not designed

Mobile and tablet layouts, dark mode, login and roles, patient search, printing, localisation, parent-facing screens, the approvals workflow screens beyond one mapping approval, and charts beyond the two bars above.
