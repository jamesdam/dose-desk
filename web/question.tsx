import type { Question } from '../src/types.ts';
import { Fact, When } from './fact.tsx';

const isDate = (answer: string) => /^\d{4}-\d{2}-\d{2}$/.test(answer);

/**
 * The case's one question (DESIGN.md "Question"): a native radio group, "I don't know" last as the payload orders it.
 * `sent` is the answer confirmed for this question's line; "I don't know" leaves the question standing, so it is shown
 * back. A date settles the line, and the row shows it instead.
 */
export function QuestionForm({
  question,
  sent,
  pending,
  onConfirm,
}: {
  question: Question;
  sent?: string;
  pending: boolean;
  onConfirm: (answer: string) => void;
}) {
  return (
    <form
      className="question"
      onSubmit={(event) => {
        event.preventDefault();
        const answer = new FormData(event.currentTarget).get('answer');
        if (typeof answer === 'string') onConfirm(answer);
      }}
    >
      <fieldset disabled={pending}>
        <legend data-path="assessment.question.text">{question.text}</legend>
        {question.answers.map((answer, at) => (
          <label key={answer}>
            <input type="radio" name="answer" value={answer} required defaultChecked={answer === sent} />{' '}
            {isDate(answer) ? (
              <When path={`assessment.question.answers.${at}`} value={answer} />
            ) : (
              <Fact path={`assessment.question.answers.${at}`} value={answer} />
            )}
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pending}>
        Confirm
      </button>
      {sent === "I don't know" && <p>Your answer: {sent}</p>}
    </form>
  );
}
