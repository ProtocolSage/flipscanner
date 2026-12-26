import { valuationOf } from './ebay';
import { judgeBuy, type Valuation, type Verdict } from './pricing';
import type { ReadyScan } from './types';

export const VERDICT_WORD = { BUY: 'Buy', MAYBE: 'Maybe', PASS: 'Pass' } as const;
const VERDICT_COLOR = { BUY: 'bg-lime', MAYBE: 'bg-tang', PASS: 'bg-punch' } as const;

export interface Judgment {
  valuation: Valuation;
  /** null for things the user already owns. */
  verdict: Verdict | null;
  /** True once real sales, not asking prices or a guess, stand behind the number. */
  proven: boolean;
  /** Background classes. Unproven answers are hatched wherever they appear. */
  sticker: string;
}

export function judge(scan: ReadyScan): Judgment {
  const { analysis } = scan.state.result;
  const valuation = valuationOf(scan);
  const asking = scan.request.askingPrice;
  const verdict =
    asking === null
      ? null
      : judgeBuy(asking, valuation, analysis.listing.shipping.cost, analysis.category, analysis.identification.confidence);
  const proven = valuation.basis === 'your-sales' || valuation.basis === 'web-sales';
  const color = verdict ? VERDICT_COLOR[verdict.action] : 'bg-lemon';
  return { valuation, verdict, proven, sticker: proven ? color : `${color} hatched` };
}
