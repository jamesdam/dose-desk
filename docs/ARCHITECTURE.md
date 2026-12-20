# Architecture

> How Dose Desk is put together, and where the trust boundaries are. Decisions and their reasons are in [adr/](adr/README.md); requirements in [SPEC.md](SPEC.md).

## 1. Components and trust boundaries

The model sits inside a box with no access to identity, ground truth or verdicts. Everything that decides is deterministic code outside that box.

```mermaid
flowchart LR
  subgraph SRC["Evidence (synthetic)"]
    B["Booklet text<br/>(foreign language, mixed dates)"]
    C["Earlier clinic record"]
    P["Parent statement"]
    N["NIR extract"]
    ID[("Identity<br/>names, IDs")]
  end

  subgraph DATA["Data layer (code)"]
    AD["Adapters<br/>one per source type"]
    NO["Normalise<br/>all date readings,<br/>whole-word aliases"]
    DU["Duplicate proposals<br/>(never merge)"]
    CF["Conflicts preserved"]
  end

  subgraph KNOW["Knowledge layer (ADR 0011): typed modules,<br/>source · version · status · approver"]
    PR["Products and aliases<br/>SNOMED CT contains-only codes"]
    RU["NCIS rules<br/>R1–R7 approved, P1–P5 proposed"]
    PO["Investigation policies"]
  end

  subgraph MASK["Masking (ADR 0007)"]
    M1["1 exact identity removal"] --> M2["2 ID patterns, no checksum"] --> M3["3 leak scan (blocks)"]
  end

  subgraph AGENT["Agent box: model + fixed tools, step budget 8"]
    LLM["Model<br/>(provider configurable,<br/>replay by default)"]
    T["Tools: getPatientRecords · readBooklet · resolveAlias ·<br/>findPossibleDuplicates · compareEvidence ·<br/>evaluateSchedule · requestClarification · escalate"]
    LLM <--> T
  end

  subgraph DECIDE["Decision (pure code)"]
    VE["Verify pointers<br/>span verbatim? coverage complete?"]
    WO["Enumerate worlds<br/>readings × proposed items (ADR 0002)"]
    EN["Rules engine<br/>CDSi vocabulary (ADR 0003)"]
    AS["Assessment (typed union) + why-trace<br/>counts · does_not_count ·<br/>needs_review · unsupported"]
  end

  UI["UI<br/>evidence | steps | assessment<br/>+ operations view"]
  NURSE(("Nurse"))
  LOG[("Run log<br/>JSON lines")]
  GT[("data/expected/<br/>ground truth")]
  EV["Eval harness"]

  B & C & P & N --> AD --> NO --> DU --> CF
  CF --> MASK --> LLM
  ID -. "never crosses" .-x MASK
  T -- "pointers: spans, links,<br/>proposed mappings, question text" --> VE
  KNOW --> T
  KNOW --> EN
  CF --> VE
  VE --> WO --> EN --> AS
  AS --> UI
  LLM -- "explanation text only" --> UI
  UI <--> NURSE
  NURSE -- "answers, confirmations,<br/>approval records" --> WO
  AGENT & DECIDE --> LOG
  GT --> EV
  AS --> EV
  GT -. "never loaded at runtime" .-x AGENT
```

**Reading the diagram**

- **The model only points.** The only path from the agent box into the decision is *pointers*: spans, possible links, proposed mappings and question text. Code checks each pointer against the source, and parses dates itself.
- **A nurse's answer or an approval reruns code, not the model.** Each pins a dimension in world enumeration. That's why live changes in the demo work with no API key.
- **Two dotted edges mark separations enforced by tests and lint rules.** Identity never crosses into the model, and ground truth never reaches runtime.

## 2. The hard case, step by step

```mermaid
sequenceDiagram
  autonumber
  participant N as Nurse
  participant UI
  participant D as Data layer
  participant A as Agent (masked)
  participant V as Verify + worlds
  participant E as Rules engine

  D->>A: S1 booklet, S2 clinic record, S3 parent statement (masked)
  A->>V: S1 line 4 "03/04/2025" is a dose entry (MMR)
  A->>V: S3 is a recollection → lead only
  A->>V: S1 line 4 may equal S2 entry → proposed link
  V->>V: span verbatim ✓, coverage ✓, date readings: 2025-03-04 | 2025-04-03
  V->>E: world 1 (4 March), world 2 (3 April)
  E-->>V: dose 2: does_not_count | counts
  V-->>UI: needs_review, splitBy date:S1-4, question
  UI->>N: "Is 03/04/2025 3 April or 4 March?"
  alt Nurse answers
    N->>V: 3 April
    V->>E: one world
    E-->>UI: counts, series complete
  else "I don't know"
    N->>V: unknown
    V-->>UI: stays needs_review → routed to senior nurse
  end
```

## 3. How a rule is resolved

The rules are typed data in `src/knowledge/`, each with an id, a version, a status and its source. The engine in `src/decide/` is plain code that reads them. It never asks the model, and it never guesses: whatever it is unsure of becomes a *dimension*, and it judges every combination.

```mermaid
flowchart TD
  K["Knowledge tables<br/>rules R1–R7 approved · P1–P5 proposed<br/>products · names · policies"]
  E["A case's verified dose entries"]
  R["Rules that can touch these doses<br/>(by antigen; P1 when two vaccines)"]
  D["Dimensions: what is uncertain<br/>· a date with two readings<br/>· an unknown product's contents<br/>· each proposed rule: in force | out of force<br/>· a possible same dose: one | two"]
  A["Approvals and nurse answers<br/>pin a dimension to one reading"]
  W["Worlds: every combination<br/>(over 4096: escalate the case)"]
  J["In each world, walk each antigen's doses<br/>in date order under the rules"]
  C{"Do all worlds<br/>agree on this dose?"}
  S["Settled verdict<br/>with its trace: rules, dates, interval"]
  H["Held: needs review<br/>splitBy names what decides it,<br/>for example rule:P4"]
  O["Operations view<br/>card for P4: cases it holds"]

  K --> R
  E --> R --> D
  A --> D
  D --> W --> J --> C
  C -- yes --> S
  C -- no --> H --> O
  O -. "medical lead approves" .-> A
```

**Example: P4.** A child under 13 had varicella dose 2 six weeks after dose 1. The approved R3 judges a past dose 2 only at 3 months or more, so no approved rule decides this one; P4, proposed, would count it from 28 days. The engine judges two worlds: with P4 in force the dose counts, and with P4 out of force it is undecided. The worlds disagree, so the verdict is *needs review*, split by `rule:P4`, and the case is one of the 34 on P4's card. Had the gap been 4 months, both worlds would agree under R3: the verdict settles, and P4 appears in the trace only as consulted. That's why P2 and P5 hold no cases: no case turns on them alone.

**Approving** a proposed item leaves it one reading, *in force*. The same code then reruns, with no model, and the cases it alone held settle. A new version of a rule is a new key (`R3 v2`), so every verdict's trace names the exact version it was judged by.

## 4. Code layout (target)

```
src/
  knowledge/   products, NCIS rules, investigation policies (typed, versioned)
  data/        adapters, normalisation (dates, aliases), duplicates, conflicts
  agent/       tool loop, tools, masking, model client (replay/record/live), budget
  decide/      pointer verification, coverage, worlds, rules engine, assessment
  server/      small HTTP API
web/           Vite + React UI
data/          synthetic cases (data/expected/ = ground truth, eval only)
evals/         harness, variants, results.md
test/          unit tests; test/invariants/ = one file per invariant
```
