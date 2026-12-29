import { formatNumber } from '../lib/format';
import type { Recommendation } from '../types';

type PriceRangeMeterProps = {
  rec: Recommendation;
  compact?: boolean;
};

/**
 * Calibrated horizontal price track displaying Stop Loss, Buy Band, Entry, LTP, and Target.
 */
export function PriceRangeMeter({ rec, compact = false }: PriceRangeMeterProps) {
  const isHistory = rec.status === 'history';
  const markerPrice = isHistory ? rec.exit_price : rec.ltp;

  const candidates = [rec.buy_low, rec.buy_high];
  if (rec.stop_loss !== null) candidates.push(rec.stop_loss);
  if (rec.target !== null) candidates.push(rec.target);
  if (markerPrice !== null) candidates.push(markerPrice);
  if (rec.entry_price !== null) candidates.push(rec.entry_price);

  const rawMin = Math.min(...candidates);
  const rawMax = Math.max(...candidates);
  const pad = Math.max((rawMax - rawMin) * 0.08, rawMin * 0.02, 1);
  const min = rawMin - pad;
  const max = rawMax + pad;
  const span = Math.max(max - min, 1);

  const pos = (v: number) => Math.max(0, Math.min(100, ((v - min) / span) * 100));

  const bandLeft = pos(rec.buy_low);
  const bandWidth = Math.max(2, pos(rec.buy_high) - bandLeft);
  const markerPos = markerPrice !== null ? pos(markerPrice) : null;
  const stopPos = rec.stop_loss !== null ? pos(rec.stop_loss) : null;
  const targetPos = rec.target !== null ? pos(rec.target) : null;
  const entryPos = rec.entry_price !== null ? pos(rec.entry_price) : null;

  const inRange = !isHistory && rec.ltp !== null && rec.ltp >= rec.buy_low && rec.ltp <= rec.buy_high;
  const above = !isHistory && rec.ltp !== null && rec.ltp > rec.buy_high;
  const isSuccess = isHistory && (rec.result === 'Success' || (!rec.result && rec.outcome === 'Hit'));
  const isFailure = isHistory && (rec.result === 'Failure' || (!rec.result && rec.outcome === 'Miss'));

  return (
    <div className={compact ? 'min-w-[148px] w-full max-w-[190px]' : 'w-full'}>
      <div className="relative h-5 flex items-center">
        {/* Base rail */}
        <div className="w-full h-1.5 rounded-full bg-surface-alt border border-line/70 relative overflow-hidden">
          {/* Buy band zone */}
          <div
            className="absolute top-0 bottom-0 bg-accent/25 dark:bg-accent/35"
            style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
          />
        </div>

        {/* Stop loss tick */}
        {stopPos !== null && (
          <div
            title={`Stop loss: ${formatNumber(rec.stop_loss, rec.currency)}`}
            className="absolute top-1 bottom-1 w-[2px] bg-down -translate-x-1/2"
            style={{ left: `${stopPos}%` }}
          />
        )}

        {/* Target tick */}
        {targetPos !== null && (
          <div
            title={`Target: ${formatNumber(rec.target, rec.currency)}`}
            className="absolute top-1 bottom-1 w-[2px] bg-up -translate-x-1/2"
            style={{ left: `${targetPos}%` }}
          />
        )}

        {/* Entry diamond marker */}
        {entryPos !== null && !compact && (
          <div
            title={`Entry: ${formatNumber(rec.entry_price, rec.currency)}`}
            className="absolute top-1/2 w-2 h-2 bg-surface border border-ink rotate-45 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${entryPos}%` }}
          />
        )}

        {/* Current LTP (active) or Exit price (history) marker */}
        {markerPos !== null && (
          <div
            title={`${isHistory ? 'Exit price' : 'LTP'}: ${formatNumber(markerPrice, rec.currency)}`}
            className={`absolute top-1/2 w-3 h-3 rounded-full border-2 border-surface -translate-x-1/2 -translate-y-1/2 shadow-xs ${
              isHistory
                ? isSuccess
                  ? 'bg-up'
                  : isFailure
                  ? 'bg-down'
                  : 'bg-muted'
                : inRange
                ? 'bg-up'
                : above
                ? 'bg-accent'
                : 'bg-warn'
            }`}
            style={{ left: `${markerPos}%` }}
          />
        )}
      </div>

      {!compact && (
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-muted mt-1">
          <span className="text-down">SL {formatNumber(rec.stop_loss, rec.currency)}</span>
          <span>Buy {formatNumber(rec.buy_low, rec.currency)}–{formatNumber(rec.buy_high, rec.currency)}</span>
          <span className="text-up">Tgt {formatNumber(rec.target, rec.currency)}</span>
        </div>
      )}
    </div>
  );
}
