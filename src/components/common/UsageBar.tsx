import { PercentageBar } from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';

interface UsageBarProps {
  /** Name of the measured quantity, for the tooltip and assistive technology */
  name: string;
  used: number;
  total: number;
  /** Text next to the bar. Carries the numbers, so the bar's colour is never the only cue. */
  label: React.ReactNode;
}

/**
 * How much of a total is in use. Only the used part is drawn: Headlamp's bar supplies a
 * track that suits the theme, and it hides all but the last of several segments.
 */
export function UsageBar({ name, used, total, label }: UsageBarProps) {
  if (total <= 0) return <>{label}</>;
  const ratio = used / total;
  const fill = ratio >= 0.9 ? '#d32f2f' : ratio >= 0.7 ? '#f57c00' : undefined;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <div
        role="meter"
        aria-label={name}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={Math.min(used, total)}
        style={{ width: '120px', flexShrink: 0 }}
      >
        <PercentageBar data={[{ name, value: Math.min(used, total), fill }]} total={total} />
      </div>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>{label}</span>
    </div>
  );
}
