type Props = {
  label: string;
  value: string;
  hint?: string;
  status?: 'live' | 'reference' | 'pending' | 'unavailable' | 'stale';
};

export function Metric({ label, value, hint, status = 'live' }: Props) {
  return (
    <div className="metric">
      <div className="metricTop">
        <span className="metricLabel">{label}</span>
        <span className={`metricStatus status${status}`}>{status}</span>
      </div>
      <div className="metricValue">{value}</div>
      {hint ? <div className="metricHint">{hint}</div> : null}
    </div>
  );
}
