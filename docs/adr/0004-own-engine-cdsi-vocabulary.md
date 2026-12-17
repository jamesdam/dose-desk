# 0004. A small in-house rules engine using CDSi vocabulary, not an adopted forecaster

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 1, 6, 9

## Context

Immunisation forecasters exist. The US CDC publishes the Clinical Decision Support for Immunization (CDSi) logic specification, supporting data and about 1,100 test cases, and says its data can be adjusted for other countries' rules. The open-source engines include:
- ICE, mature, written in Java with a Drools rule engine, LGPL licence;
- Cicada, in Dart, MIT licence, claiming CDSi conformance;
- smaller engines in Rust and C#.

None is in TypeScript, none encodes Singapore's NCIS, and none has a notion of approved vs proposed rules or of ambiguous input.

## Decision

Keep a small, pure TypeScript engine (a function from evidence, approved rules and date to an assessment), and **speak CDSi's language**:
- absolute minimum age, minimum age and minimum interval;
- grace periods set per rule rather than globally;
- live-virus conflict rules;
- an "extraneous" status for doses beyond the series;
- CDSi's calendar arithmetic, unless the medical lead decides otherwise.

Adapt the public CDSi MMR and varicella test cases as a conformance set, labelling each Singapore deviation.

## Alternatives considered

- **Adopt ICE.** Production-grade, but it's a Java service with US rules, it would need porting to the NCIS, and it can't express proposed-rule escalation.
- **Adopt Cicada.** Its licence fits, but Dart adds a second language, and its non-US mode is unvalidated.
- **Express rules in CQL or DMN.** Standard formats, but no immunisation engine evaluates past doses with them, and they add tooling the team must learn.
- **Fully custom vocabulary.** Faster on day 1, but the results can't be compared with anything external.

## Consequences

- The Head of Clinical Informatics' question becomes "do we agree with these Singapore deviations from a public standard?", not "do we trust your rules?".
- We own the engine's correctness. The conformance cases and property tests are the safety net.
- Cross-checking against ICE or Cicada as oracles is designed, not built.
