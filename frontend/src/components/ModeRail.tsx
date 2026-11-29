import { MODES } from '../lib/format';

type Props = {
  mode?: number;
};

export function ModeRail({ mode }: Props) {
  return (
    <div className="modeRail" role="img" aria-label={`Current mode: ${mode === undefined ? 'unknown' : MODES[mode]}`}>
      {MODES.map((label, index) => (
        <div
          key={label}
          className={`modeRailItem ${mode === index ? 'active' : ''} ${mode !== undefined && index > mode ? 'restricted' : ''}`}
        >
          <span className="modeRailIndex">{String(index).padStart(2, '0')}</span>
          <span>{label}</span>
          {mode === index ? <span className="modeNeedle" aria-hidden="true" /> : null}
        </div>
      ))}
    </div>
  );
}
