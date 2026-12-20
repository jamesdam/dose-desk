import type { Alternative, CasePayload, Question } from '../src/types.ts';
import { Button } from './components/ui/button.tsx';
import { Card } from './components/ui/card.tsx';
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
    <Card className="mt-5 gap-0 overflow-hidden border-primary/30 py-0 shadow-sm">
      <form
        className="question p-4 lg:p-5"
        // A different answer sent, or a failed rerun, is a new form: the radios show the saved answer and an undone one leaves none chosen.
        key={`${sent ?? 'unanswered'}:${resets}`}
        onSubmit={(event) => {
          event.preventDefault();
          const answer = new FormData(event.currentTarget).get('answer');
          if (typeof answer === 'string') onConfirm(answer);
        }}
      >
        <fieldset disabled={pending} className="grid min-w-0 gap-2 transition-opacity disabled:opacity-60">
          <legend data-path={`${root}assessment.question.text`} className="mb-4 text-[0.9375rem] leading-snug font-semibold tracking-tight text-pretty">
            {question.text}
          </legend>
          {question.answers.map((answer, at) => {
            return (
              // DESIGN.md "Question": large native radios, each answer an equal target, "I don't know" included.
              <label
                key={answer}
                className="grid min-h-11 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 rounded-lg border bg-card px-3.5 py-3 text-[0.9375rem] font-medium shadow-xs transition-[background-color,border-color,box-shadow] duration-150 hover:border-input hover:bg-muted/40 has-checked:border-primary has-checked:bg-primary/[0.04] has-focus-visible:border-ring has-focus-visible:ring-[3px] has-focus-visible:ring-ring/20 motion-reduce:transition-none [&>.effect]:col-start-2 [&>.effect]:text-[0.8125rem] [&>.effect]:leading-6 [&>.effect]:font-normal [&>.effect]:text-muted-foreground"
              >
                <input
                  type="radio"
                  name="answer"
                  value={answer}
                  required
                  defaultChecked={answer === sent}
                  className="size-4 shrink-0 appearance-none rounded-full border border-input bg-card shadow-xs outline-none transition-[border-width,border-color] duration-150 checked:border-[5px] checked:border-primary motion-reduce:transition-none"
                />{' '}
                {isDate(answer) ? (
                  <When path={`${root}assessment.question.answers.${at}`} value={answer} />
                ) : (
                  <Fact path={`${root}assessment.question.answers.${at}`} value={answer} />
                )}
                {effects.get(answer)?.map((effect) => (
                  <span className="effect" key={effect.path}>
                    <span className="sr-only">{' — '}</span>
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
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={pending} className="min-w-28 shadow-xs">
            Confirm
          </Button>
          {sent !== undefined && (
            <Button type="button" variant="outline" size="lg" disabled={pending} onClick={onUndo}>
              Undo answer
            </Button>
          )}
        </div>
        {sent === "I don't know" && (
          <div className="mt-4 grid gap-1 rounded-lg bg-needs-review-tint p-3.5 text-[0.8125rem] text-needs-review ring-1 ring-needs-review/25 ring-inset">
            <p className="font-medium">Your answer: {sent}</p>
            <p>Next step: ask a senior nurse to check the booklet. This case stays held for review until a date is confirmed.</p>
          </div>
        )}
      </form>
    </Card>
  );
}
