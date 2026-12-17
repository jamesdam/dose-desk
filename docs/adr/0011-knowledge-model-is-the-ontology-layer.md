# 0011. The typed knowledge model is the ontology layer

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 2, 6, 9, 11, 12

## Context

The knowledge base (products, aliases, antigens, rules, policies) already carries a source and a version on every item, and a status on every item that can decide a verdict (policies only ask or escalate, so they have none), and the model can only point at evidence (ADR 0001). To be trusted, that structure has to be visible: the medical lead and the informatics lead need to see why a verdict follows, and to change knowledge only through a controlled step. Industrial "ontology layers" converge on three things: typed objects and links, provenance on every fact, and writes only through gated actions. Putting ontology text into prompts has shown no clear accuracy gain, so the value here is traceability and control, not model accuracy.

## Decision

The typed TypeScript knowledge modules are the ontology layer. There is no second store.

1. **Links are typed keys.** An alias points at a product key, and a product at one or more antigens. A dangling reference doesn't compile. Ids are `{ id, version }`, shown as `R2 v1`. Knowledge is `Readonly`. Constraints the types can express are compile-time, not runtime checks; this refines ADR 0006's loader consequence.
2. **The assessment carries a why-trace of references, not copies.** Each derived fact names:
   - the rule `{ id, version }`;
   - the inputs it used: span ids, readings, alias→product→antigen links (including proposed ones) and approvals.

   A sourced fact is a type (a value plus a span or rule reference), so a fact without a source doesn't compile. For `needs_review`, alternatives are bounded by the `splitBy` dimensions, not by worlds. Escalations that happen before any split exists (a coverage failure, the world cap) keep their reason and the evidence available. The trace is in a fixed order, so it is part of the byte-identical assessment (invariant 9).
3. **Approval is a typed record and an input to the engine.** The record holds:
   - the item `{ id, version }`;
   - the approver role;
   - the basis;
   - the date;
   - a "simulated approval" marker.

   It pins one ADR 0002 dimension (a proposed item in force), exactly as a nurse's answer pins a date reading. The rerun makes no model call. Approving does not create a new item version. The approval set is part of the knowledge input for invariants 9 and 11, and it is written to the run log; its key is the item `{ id, version }`.
4. **Approvals are validated at the boundary.** A submission is rejected unless it names the exact current proposed item and version, with the medical-lead role, a non-blank basis, a date and the marker. Only that item changes, so siblings (for example, other aliases of the same product) are unaffected.
5. **Names are aligned, not conforming.** No code identifier is renamed for a standard.

| Dose Desk | Standard term | Industrial analogue |
| --- | --- | --- |
| Child | FHIR Patient | Asset |
| Dose (administration) | FHIR Immunization | Event |
| Reading of a source span | SOSA Observation | Sensor observation |
| Alias → product → antigen | SKOS altLabel / exactMatch (SNOMED CT) | Equipment taxonomy |
| Rule `{ id, version }` | PROV Plan | Procedure / spec |
| Approval | PROV Activity, wasAssociatedWith | Engineering sign-off |
| Why-trace | PROV wasDerivedFrom | Lineage |

Agent tools are classified (query, function, handoff) in this ADR only. Tool descriptions and prompts don't change, so recordings stay valid (ADR 0008).

## Alternatives considered

- **An RDF/JSON-LD export with SHACL shapes in CI.** It repeats constraints the types already hold, and nothing consumes it. Designed, not built, next to the FHIR adapter.
- **LinkML as the single schema.** The TypeScript output is weak (enums become strings), and it adds a Python toolchain.
- **An in-app SPARQL store, or a graph database.** A second source of truth. The engines considered either need a server, are archived, or ship megabytes of WebAssembly.
- **OWL reasoning.** Inferred facts must never decide a verdict.
- **Ontology text in prompts.** No measured gain over retrieval, and it invalidates recordings.
- **Agent-curated knowledge.** It breaks invariant 6: only a person approves.

## Consequences

- The UI shows "why" by expanding an assessment row into its ordered source chips (DESIGN.md).
- Tests:
  - every trace reference resolves;
  - an invalid or stale approval is rejected;
  - approving one alias leaves its siblings and unrelated cases unchanged;
  - replaying the same approvals in any order gives a byte-identical assessment with zero model calls.
- The approver role is a recorded field, not access control. The demo must not present it as such.
