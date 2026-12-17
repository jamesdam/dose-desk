import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { possibleSameDose } from '../decide/links.ts';
import { mayRecordDose, readEntry } from '../decide/verify.ts';
import { POLICIES } from '../knowledge/policies.ts';
import { aliasesIn } from '../knowledge/products.ts';
import type { ProposedLink, Quality } from '../types.ts';
import { bookletLines, readRecollection } from './booklet.ts';
import { dateLikeMatches, writtenDates } from './dates.ts';

const LOT = /\bLot\b/;

/** The booklet as written, with no approvals and no answers: the problems a reviewer or a rerun would meet (spec 008). */
export async function qualityOf(caseDir: string): Promise<Quality> {
  const doseLines = bookletLines(await readFile(join(caseDir, 'booklet.txt'), 'utf8'))
    .slice(1)
    .filter((line) => mayRecordDose(line.text));
  const { duplicates, conflicts } = possibleSameDose(doseLines.flatMap((line) => readEntry(line) ?? []));
  const cite = (lines: ProposedLink) => ({ lines, policy: POLICIES['possible-same-dose'].key });
  return {
    case: basename(caseDir),
    possibleDuplicates: duplicates.map(cite),
    possibleConflicts: conflicts.map(cite),
    missingLot: doseLines.filter((line) => !LOT.test(line.text)).map((line) => line.id),
    unknownProducts: doseLines.flatMap((line) => {
      const aliases = aliasesIn(line.text);
      if (aliases.some((alias) => alias.status === 'approved')) return [];
      const awaiting = aliases.find((alias) => alias.status === 'proposed');
      return [{ line: line.id, ...(awaiting && { awaitingApproval: awaiting.key }) }];
    }),
    twoReadings: doseLines.filter((line) => writtenDates(line.text).some((date) => date.readings.length > 1)).map((line) => line.id),
    // A date in a parsed format with no valid reading, such as 31 February, is unread too: verification rejects it.
    unreadDates: doseLines
      .filter((line) => dateLikeMatches(line.text).length > writtenDates(line.text).filter((date) => date.readings.length > 0).length)
      .map((line) => line.id),
    leads: (await readRecollection(caseDir)).map((line) => line.id),
  };
}
