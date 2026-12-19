import type { Alternative, CasePayload, Question } from '../src/types.ts';
import { Fact, StatusLabel, When } from './fact.tsx';

const isDate = (answer: string) => /^\d{4}-\d{2}-\d{2}$/.test(answer);

/** What each reading of the question's date does, as the payload that asked it holds it: the first alternative on that date in any verdict. */
function effectsOf(payload: CasePayload, question: Question) {
  const { assessment } = payload;
  const effects = new Map<string, { path: string; alternative: Alternative }>();
  if (assessment.kind !== 'assessed') return effects;
  assessment.verdicts.forEach((verdict, at) => {
    if (verdict.status !== 'needs_review') return;
    verdict.alternatives.forEach((alternative, a) => {
      const { dimension, reading } = alternative;
      if (dimension === question.dimension && !effects.has(reading)) effects.set(reading, { path: `assessment.verdicts.${at}.alternatives.${a}`, alternative });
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
  onConfirm,
  onUndo,
}: {
  question: Question;
  asked: CasePayload;
  root: string;
  sent?: string;
  pending: boolean;
  onConfirm: (answer: string) => void;
  onUndo: () => void;
}) {
  const effects = effectsOf(asked, question);
  return (
    <form
      className="question"
      // A different answer sent is a new form, so the radios show it and an undone answer leaves none chosen.
      key={sent ?? 'unanswered'}
      onSubmit={(event) => {
        event.preventDefault();
        const answer = new FormData(event.currentTarget).get('answer');
        if (typeof answer === 'string') onConfirm(answer);
      }}
    >
      <fieldset disabled={pending}>
        <legend data-path={`${root}assessment.question.text`}>{question.text}</legend>
        {question.answers.map((answer, at) => {
          const effect = effects.get(answer);
          return (
            <label key={answer}>
              <input type="radio" name="answer" value={answer} required defaultChecked={answer === sent} />{' '}
              {isDate(answer) ? (
                <When path={`${root}assessment.question.answers.${at}`} value={answer} />
              ) : (
                <Fact path={`${root}assessment.question.answers.${at}`} value={answer} />
              )}
              {effect && (
                <span className="effect">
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
              )}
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
