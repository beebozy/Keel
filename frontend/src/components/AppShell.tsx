import type { ReactNode } from 'react';
import { NavLink, Link } from 'react-router-dom';

import { ConnectButton } from './ConnectButton';
import { DeploymentSelector } from './DeploymentSelector';
import { KeelMark } from './KeelMark';
import { ThemeToggle } from './ThemeToggle';
import type { Deployment, DeploymentId } from '../config/deployments';
import { useTheme } from '../hooks/useTheme';

type Props = {
  deployment: Deployment;
  deploymentId: DeploymentId;
  onDeploymentChange: (id: DeploymentId) => void;
  children: ReactNode;
};

// The primary links follow the order someone reads the vault: what it is,
// where the capital sits, what can go wrong, how it performed, then how to act.
// Controls and reference material sit behind a divider because they are not part
// of that read path. The wordmark is the link back to the landing page.
const primaryLinks = [
  { to: '/app', label: 'Overview', end: true },
  { to: '/app/position', label: 'Position' },
  { to: '/app/risk', label: 'Risk' },
  { to: '/app/performance', label: 'Performance' },
  { to: '/app/transact', label: 'Transact' },
];

const secondaryLinks = [
  { to: '/app/controls', label: 'Controls' },
  { to: '/app/contracts', label: 'Contracts' },
  { to: '/docs', label: 'Docs' },
];

function NavItems({
  links,
}: {
  links: Array<{ to: string; label: string; end?: boolean }>;
}) {
  return (
    <>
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
    </>
  );
}

export function AppShell({ deployment, deploymentId, onDeploymentChange, children }: Props) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="appShell">
      <a className="skipLink" href="#main-content">Skip to content</a>
      <header className="siteHeader">
        <Link to="/" className="wordmark" aria-label="Keel home">
          <KeelMark className="wordmarkMark" />
          KEEL
        </Link>

        <nav className="primaryNav" aria-label="Primary">
          <NavItems links={primaryLinks} />
          <span className="navDivider" aria-hidden="true" />
          <NavItems links={secondaryLinks} />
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
