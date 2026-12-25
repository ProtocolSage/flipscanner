import { money, type Valuation, type Verdict } from '@/lib/pricing';
import { VERDICT_WORD } from './scan-row';

const TAG_COLOR = { BUY: 'bg-mint', MAYBE: 'bg-foil', PASS: 'bg-coral' } as const;

function basisText({ basis, count }: Valuation, buying: boolean): string {
  const n = (one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  switch (basis) {
    case 'your-sales':
      return `Based on ${n('sold price', 'sold prices')} you entered.`;
    case 'web-sales':
      return `Based on ${n('sale', 'sales')} found online. eBay's own sold prices need your login, so check them below.`;
    case 'web-prices':
      return `Based on ${n('asking or guide price', 'asking or guide prices')}, not sales. Things often sell for less, so check sold prices below.`;
    case 'estimate':
      return `This is a guess. No real prices were found. Check sold prices below before you ${buying ? 'buy' : 'list'}.`;
  }
}

/** The answer, on a swing tag. The tag's color is the verdict. */
export function PriceTag({
  valuation,
  verdict,
  askingPrice,
}: {
  valuation: Valuation;
  verdict: Verdict | null;
  askingPrice: number | null;
}) {
  const { prices } = valuation;
  const proven = valuation.basis === 'your-sales' || valuation.basis === 'web-sales';
  return (
    <div>
      {/* The key replays the swing when the answer changes. */}
      <div
        key={`${verdict?.action}-${prices.fair}`}
        className={`swing-tag animate-swing py-5 pl-14 pr-5 text-velvet ${verdict ? TAG_COLOR[verdict.action] : 'bg-foil'}`}
      >
        {verdict ? (
          <>
            <p className="font-tag text-8xl font-black leading-[0.8]">{VERDICT_WORD[verdict.action]}</p>
            <p className="mt-4 text-lg font-semibold leading-snug">
              {verdict.maxBuy > 0 ? `Pay up to ${money(verdict.maxBuy)}. ` : 'Not worth buying to resell. '}
              They want {money(askingPrice)}.
            </p>
          </>
        ) : prices.fair === 0 ? (
          <>
            <p className="font-tag text-6xl font-black leading-[0.8]">No price yet</p>
            <p className="mt-4 text-lg font-semibold">Add sold prices below to set one.</p>
          </>
        ) : (
          <>
            <p className="text-lg font-semibold">List it for</p>
            <p className="mt-2 font-tag text-8xl font-black leading-[0.8]">{money(prices.fair)}</p>
            <p className="mt-4 font-semibold">
              {money(prices.quick)} to sell fast, {money(prices.high)} if you can wait
            </p>
          </>
        )}
      </div>
      <p className={`mt-3 border-l-4 pl-3 ${proven ? 'border-mint' : 'border-foil'}`}>
        {verdict?.heldBack && 'The numbers say buy, but the evidence is thin. '}
        {basisText(valuation, verdict !== null)}
      </p>
    </div>
  );
}
