import { describe, expect, it } from 'vitest';
import type { Comp } from '@/lib/evidence';
import { ebayFees, judgeBuy, median, money, parsePrice, profitFor, roundPrice, valueItem } from '@/lib/pricing';

const comp = (price: number, kind: Comp['kind'], sourced = true): Comp => ({
  title: 't', price, kind, differs: '', sourced, source: 's', url: 'https://x.test/a', date: null,
});
const GUESS = { low: 4, high: 10, reasoning: '' };

describe('valueItem', () => {
  it('trusts prices the user entered over everything else', () => {
    const v = valueItem([comp(500, 'sold')], [20, 24, 22], GUESS);
    expect(v).toMatchObject({ basis: 'your-sales', count: 3, low: 20, high: 24 });
    expect(v.prices.fair).toBe(22);
  });
  it('never mixes asking prices into sales', () => {
    const v = valueItem([comp(20, 'sold'), comp(900, 'asking')], [], GUESS);
    expect(v).toMatchObject({ basis: 'web-sales', count: 1, high: 20 });
  });
  it('prices the item itself, not its lookalikes', () => {
    // A real search: a black sculpture asking $17-21 among gold ones asking $49-70.
    const gold = [48.95, 59, 70, 58].map((p) => ({ ...comp(p, 'asking'), differs: 'gold, not black' }));
    const v = valueItem([...gold, comp(20.99, 'asking'), comp(17, 'asking')], [], GUESS);
    expect(v).toMatchObject({ basis: 'web-prices', count: 2, prices: { fair: 19 } });
  });
  it('keeps the guess when every price is for a lookalike', () => {
    // A closer look at the same sculpture once moved it from $17 to $70 this way.
    const lookalikes = [comp(70, 'asking'), comp(192, 'sold')].map((c) => ({ ...c, differs: 'gold, not black' }));
    expect(valueItem(lookalikes, [], GUESS)).toMatchObject({ basis: 'estimate', count: 0, prices: { fair: 7 } });
    expect(valueItem([...lookalikes, comp(20, 'asking')], [], GUESS)).toMatchObject({ basis: 'web-prices', count: 1, prices: { fair: 20 } });
  });
  it('ignores comps whose page was never opened', () => {
    const v = valueItem([comp(900, 'sold', false)], [], GUESS);
    expect(v.basis).toBe('estimate');
    expect(v.prices.fair).toBe(7);
  });
  it('labels asking prices as such', () => {
    expect(valueItem([comp(30, 'asking')], [], GUESS).basis).toBe('web-prices');
  });
  it('keeps one freak sale from setting the high price', () => {
    expect(valueItem([], [10, 11, 12, 13, 400], GUESS).prices.high).toBe(13);
  });
  it('keeps quick <= fair <= high', () => {
    for (const set of [[1], [3, 3], [9.99, 10.01], [5, 50, 500, 5000]]) {
      const { quick, fair, high } = valueItem([], set, GUESS).prices;
      expect(quick).toBeLessThanOrEqual(fair);
      expect(fair).toBeLessThanOrEqual(high);
    }
  });
});

describe('fees and profit', () => {
  it('matches the published example: $100 costs $14.00', () => {
    expect(ebayFees(100, 'beanie')).toBe(14);
  });
  it('charges 30 cents per order up to $10 and 40 cents above', () => {
    expect(ebayFees(10, 'toys')).toBe(1.66);
    expect(ebayFees(10.01, 'toys')).toBe(1.76);
  });
  it('drops to the lower rate only on the part above $7,500', () => {
    expect(ebayFees(8500, 'cards')).toBe(1017.65);
  });
  it('charges the fee on shipping too', () => {
    expect(profitFor(20, 5, 5, 'beanie')).toMatchObject({ fees: 3.8, profit: 11.2 });
  });
});

describe('judgeBuy', () => {
  const sold = (p: number) => valueItem([], [p], GUESS);
  it('says buy, maybe or pass as the asking price rises', () => {
    const at = (ask: number) => judgeBuy(ask, sold(100), 5, 'beanie', 90).action;
    expect([at(20), at(60), at(80), at(200)]).toEqual(['BUY', 'MAYBE', 'PASS', 'PASS']);
  });
  it('pays exactly the most it said it would', () => {
    const { maxBuy } = judgeBuy(1, sold(100), 5, 'beanie', 90);
    expect(judgeBuy(maxBuy, sold(100), 5, 'beanie', 90).action).toBe('BUY');
    expect(judgeBuy(maxBuy + 0.01, sold(100), 5, 'beanie', 90).action).toBe('MAYBE');
  });
  it('will not say buy on a guess', () => {
    const v = judgeBuy(1, valueItem([], [], { low: 90, high: 110, reasoning: '' }), 5, 'beanie', 90);
    expect(v).toMatchObject({ action: 'MAYBE', heldBack: 'unproven' });
  });
  it('will not say buy when unsure what the item is', () => {
    const web = valueItem([comp(100, 'sold')], [], { low: 0, high: 0, reasoning: '' });
    expect(judgeBuy(1, web, 5, 'beanie', 40)).toMatchObject({ action: 'MAYBE', heldBack: 'unsure' });
    expect(judgeBuy(1, web, 5, 'beanie', 60)).toMatchObject({ action: 'BUY', heldBack: null });
  });
  it('trusts sold prices the user matched by eye, even for an item it is unsure of', () => {
    const mine = valueItem([], [100], { low: 0, high: 0, reasoning: '' });
    expect(judgeBuy(1, mine, 5, 'beanie', 40)).toMatchObject({ action: 'BUY', heldBack: null });
  });
  it('passes when there is no price at all', () => {
    expect(judgeBuy(0, valueItem([], [], { low: 0, high: 0, reasoning: '' }), 5, 'other', 90).action).toBe('PASS');
  });
});

it('takes the median of odd, even and empty lists', () => {
  expect([median([3, 1, 2]), median([4, 1, 3, 2]), median([])]).toEqual([2, 2.5, 0]);
});
it('rounds to prices people use', () => {
  expect([roundPrice(0), roundPrice(0.1), roundPrice(7.3), roundPrice(24.6)]).toEqual([0, 0.5, 7.5, 25]);
});
it('reads prices and rejects everything else', () => {
  expect(['24.99', '$5', ' 1,250 '].map(parsePrice)).toEqual([24.99, 5, 1250]);
  expect(['', '0', '-4', '1e5', 'abc', '5.999', 'Infinity'].map(parsePrice)).toEqual(Array(7).fill(null));
});
it('formats money', () => {
  expect([money(5), money(5.5), money(1234.5), money(null), money(NaN)]).toEqual(['$5', '$5.50', '$1,235', '—', '—']);
});
