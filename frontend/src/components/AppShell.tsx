import type { ReactNode } from 'react';
import { NavLink, Link } from 'react-router-dom';

import { ConnectButton } from './ConnectButton';
import { DeploymentSelector } from './DeploymentSelector';
import { ThemeToggle } from './ThemeToggle';
import type { Deployment, DeploymentId } from '../config/deployments';
import { useTheme } from '../hooks/useTheme';

type Props = {
  deployment: Deployment;
  deploymentId: DeploymentId;
  onDeploymentChange: (id: DeploymentId) => void;
  children: ReactNode;
};

const links = [
  { to: '/', label: 'Overview', end: true },
  { to: '/app', label: 'Application' },
  { to: '/app/position', label: 'Position' },
  { to: '/app/risk', label: 'Risk' },
  { to: '/app/performance', label: 'Performance' },
  { to: '/app/transact', label: 'Transact' },
  { to: '/app/controls', label: 'Controls' },
  { to: '/app/contracts', label: 'Contracts' },
  { to: '/docs', label: 'Docs' },
];

export function AppShell({ deployment, deploymentId, onDeploymentChange, children }: Props) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="appShell">
      <a className="skipLink" href="#main-content">Skip to content</a>
      <header className="siteHeader">
        <Link to="/" className="wordmark" aria-label="Keel home">
          KEEL<span className="wordmarkRule" />
        </Link>

        <nav className="primaryNav" aria-label="Primary">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => (isActive ? 'navLink active' : 'navLink')}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="headerActions">
          <DeploymentSelector value={deploymentId} onChange={onDeploymentChange} />
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <ConnectButton />
        </div>
      </header>

      {deployment.warning ? (
        <div className="warningBanner" role="status">
          {deployment.warning}
        </div>
      ) : null}

      <main id="main-content" className="siteMain">{children}</main>

      <footer className="siteFooter">
        <span>Sepolia test deployment · contracts are not audited</span>
        <span>{deployment.network} · block {deployment.deployedAtBlock}</span>
      </footer>
    </div>
  );
}
