import type { Alternative, CasePayload, Question } from '../src/types.ts';
import { Fact, StatusLabel, When } from './fact.tsx';

const isDate = (answer: string) => /^\d{4}-\d{2}-\d{2}$/.test(answer);

/** What a reading does for some antigens on one record line: the alternative they share, its payload path, the line and each antigen's own verdict path. */
type Effect = {
  readonly line: { readonly id: string; readonly path: string };
  readonly path: string;
  readonly alternative: Alternative;
  readonly antigens: { readonly antigen: string; readonly path: string }[];
};

/**
 * What each reading of the question's date does, as the payload that asked it holds it, per verdict: verdicts whose
 * alternative on that reading is identical, on the same record line, are shown once, naming all their antigens; any that
 * differ, or are about another dose, each show with their line.
 */
function effectsOf(payload: CasePayload, question: Question) {
  const { assessment } = payload;
  const effects = new Map<string, Effect[]>();
  if (assessment.kind !== 'assessed') return effects;
  assessment.verdicts.forEach((verdict, at) => {
    if (verdict.status !== 'needs_review') return;
    verdict.alternatives.forEach((alternative, a) => {
      if (alternative.dimension !== question.dimension) return;
      const known = effects.get(alternative.reading) ?? [];
      const same = known.find(
        ({ line, alternative: other }) =>
          line.id === verdict.line && JSON.stringify([other.outcomes, other.intervals]) === JSON.stringify([alternative.outcomes, alternative.intervals]),
      );
      const antigen = { antigen: verdict.antigen, path: `assessment.verdicts.${at}.antigen` };
      if (same) same.antigens.push(antigen);
      else
        known.push({
          line: { id: verdict.line, path: `assessment.verdicts.${at}.line` },
          path: `assessment.verdicts.${at}.alternatives.${a}`,
          alternative,
          antigens: [antigen],
        });
      effects.set(alternative.reading, known);
    });
  });
  return effects;
}

/**
 * One date question (DESIGN.md "Question"): a native radio group, "I don't know" last as the payload orders it, with what
 * each answer does beside it. `asked` is the payload the question was shown under and `root` its prefix in a fact's path, so
 * the explanation stays as it was when the answer was made. `sent` is the answer confirmed for this line: the card stays,
 * with that answer chosen, so it can be changed or undone.
 */
export function QuestionForm({
  question,
  asked,
  root,
  sent,
  pending,
  resets,
  onConfirm,
  onUndo,
}: {
  question: Question;
  asked: CasePayload;
  root: string;
  sent?: string;
  pending: boolean;
  /** How many reruns failed so far: each one puts the card back to the saved answer. */
  resets: number;
  onConfirm: (answer: string) => void;
  onUndo: () => void;
}) {
  const effects = effectsOf(asked, question);
  return (
    <form
      className="question"
      // A different answer sent, or a failed rerun, is a new form: the radios show the saved answer and an undone one leaves none chosen.
      key={`${sent ?? 'unanswered'}:${resets}`}
      onSubmit={(event) => {
        event.preventDefault();
        const answer = new FormData(event.currentTarget).get('answer');
        if (typeof answer === 'string') onConfirm(answer);
      }}
    >
      <fieldset disabled={pending}>
        <legend data-path={`${root}assessment.question.text`}>{question.text}</legend>
        {question.answers.map((answer, at) => {
          return (
            <label key={answer}>
              <input type="radio" name="answer" value={answer} required defaultChecked={answer === sent} />{' '}
              {isDate(answer) ? (
                <When path={`${root}assessment.question.answers.${at}`} value={answer} />
              ) : (
                <Fact path={`${root}assessment.question.answers.${at}`} value={answer} />
              )}
              {effects.get(answer)?.map((effect) => (
                <span className="effect" key={effect.path}>
                  {' — '}
                  <span data-path={`${root}${effect.line.path}`}>{effect.line.id}</span>{' '}
                  {effect.antigens.map(({ antigen, path }, i) => (
                    <span key={antigen}>
                      {i > 0 && ', '}
                      <span data-path={`${root}${path}`}>{antigen}</span>
                    </span>
                  ))}
                  {': '}
                  {effect.alternative.outcomes.map((outcome, o) => (
                    <span key={outcome}>
                      {o > 0 && ', '}
                      <StatusLabel path={`${root}${effect.path}.outcomes.${o}`} status={outcome} />
                    </span>
                  ))}
                  {effect.alternative.intervals.map((interval, i) => (
                    <span key={`${interval.from} ${interval.days}`}>
                      , <span data-path={`${root}${effect.path}.intervals.${i}.days`}>{interval.days}</span> days from{' '}
                      <span data-path={`${root}${effect.path}.intervals.${i}.from`}>{interval.from}</span>
                    </span>
                  ))}
                </span>
              ))}
            </label>
          );
        })}
      </fieldset>
      <button type="submit" disabled={pending}>
        Confirm
      </button>
      {sent !== undefined && (
        <button type="button" disabled={pending} onClick={onUndo}>
          Undo answer
        </button>
      )}
      {sent === "I don't know" && (
        <>
          <p>Your answer: {sent}</p>
          <p>Next step: ask a senior nurse to check the booklet. This case stays held for review until a date is confirmed.</p>
        </>
      )}
    </form>
  );
}
