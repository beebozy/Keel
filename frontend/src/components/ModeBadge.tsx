import { bytes32Label, modeLabel } from '../lib/format';

type Props = {
  mode?: number;
  reason?: string | null;
};

export function ModeBadge({ mode, reason }: Props) {
  const label = modeLabel(mode);
  const className =
    mode === 0 ? 'modeHealthy' : mode === 1 ? 'modeWatch' : mode === 2 ? 'modeDegraded' : mode === 3 ? 'modeExit' : 'modeUnknown';

  const safeReason = reason ? bytes32Label(reason) : null;

  return (
    <div className={`modeBadge ${className}`} aria-live="polite">
      <span className="modeDot" aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        {safeReason && safeReason !== 'NONE' ? <small>Last reason: {safeReason}</small> : null}
      </span>
    </div>
  );
}
