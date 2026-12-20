# 0007. Mask identity before every model call, in three blocking steps

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 7, 11

## Context

The model needs dates, product names and notes. It never needs the child's name, ID number, passport number or address. Detecting names in multilingual free text is unreliable, so detection alone isn't a control.

## Decision

Patient identity is stored apart from the evidence text. Every prompt goes through three steps, and any one of them can block the call:

1. **Exact removal** of the case's known identity values. As built, variants in case or spacing are not removed here: the leak scan (step 3) compares without case or punctuation and blocks the call instead. Transliterations on file are not implemented.
2. **Pattern removal** of ID formats (for example, Singapore NRIC/FIN) in any case, with spaces or hyphens between their parts. The checksum is not checked: over-masking only hides text from the model, because code reads the original lines (amended 2026-12-18, spec 005 decision 4).
3. **Leak scan** of the final prompt for any known identity value, strictly wider than step 1: decoded strings are compared before any serialization, without case or any non-alphanumeric character, and each name token is found anywhere in a string, even joined to other letters. A hit blocks the call and escalates the case.

Sources are referred to as `S1`, `S2`, and so on. Identity never appears in tool schemas: schemas carry spans and ids only.

## Alternatives considered

- **Named-entity detection only.** Misses names in other scripts and languages.
- **Send everything and rely on provider data terms.** This breaks invariant 7 and the customer's data-protection position.

## Consequences

- Image input (scans) is out of scope: masking would need OCR and box redaction first. Designed, not built.
- Test: scan every logged prompt for the case's identity values.
