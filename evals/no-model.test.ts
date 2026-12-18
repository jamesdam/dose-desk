import { expect, test, vi } from 'vitest';
import { modelFor } from '../src/agent/model.ts';
import { readIndex } from '../src/server/ops.ts';
import { codeRead, variantOne } from './results.ts';

// Spec 010 check 5 (PR B code review, finding 2): the table's "Model calls: 0" is enforced, not assumed. Every model
// call, replay included, goes through a model `modelFor` builds, so building one during a row fails the row here.
vi.mock('../src/agent/model.ts', async (original) => ({
  ...(await original<typeof import('../src/agent/model.ts')>()),
  modelFor: vi.fn(() => {
    throw new Error('A model was built during a row of the results table');
  }),
}));

test.each([
  ['variant 1', variantOne],
  ['the code-read assessment', codeRead],
])(
  '%s makes no model call on any of the cases',
  async (_, row) => {
    for (const { case: id } of await readIndex('data/generated')) await row(id);
    expect(modelFor).not.toHaveBeenCalled();
  },
  60_000,
);
