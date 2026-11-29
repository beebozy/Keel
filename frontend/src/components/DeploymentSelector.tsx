import { deployments, type DeploymentId } from '../config/deployments';

type Props = {
  value: DeploymentId;
  onChange: (id: DeploymentId) => void;
};

export function DeploymentSelector({ value, onChange }: Props) {
  return (
    <label className="fieldInline">
      <span>Deployment</span>
      <select value={value} onChange={(event) => onChange(event.target.value as DeploymentId)}>
        {Object.values(deployments).map((deployment) => (
          <option key={deployment.id} value={deployment.id}>
            {deployment.label}
          </option>
        ))}
      </select>
    </label>
  );
}
