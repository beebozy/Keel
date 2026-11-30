import { useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';

import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { defaultDeploymentId, deployments, type DeploymentId } from './config/deployments';
import { ContractsPage } from './pages/ContractsPage';
import { ControlsPage } from './pages/ControlsPage';
import { DocsPage } from './pages/DocsPage';
import { LandingPage } from './pages/LandingPage';
import { OverviewPage } from './pages/OverviewPage';
import { PerformancePage } from './pages/PerformancePage';
import { PositionPage } from './pages/PositionPage';
import { RiskPage } from './pages/RiskPage';
import { TransactionsPage } from './pages/TransactionsPage';

export default function App() {
  const [deploymentId, setDeploymentId] = useState<DeploymentId>(defaultDeploymentId);
  const deployment = deployments[deploymentId];
  const location = useLocation();

  return (
    <AppShell
      deployment={deployment}
      deploymentId={deploymentId}
      onDeploymentChange={setDeploymentId}
    >
      <ErrorBoundary key={`${deploymentId}:${location.pathname}`}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/app" element={<OverviewPage deployment={deployment} />} />
          <Route path="/app/position" element={<PositionPage deployment={deployment} />} />
          <Route path="/app/risk" element={<RiskPage deployment={deployment} />} />
          <Route path="/app/performance" element={<PerformancePage deployment={deployment} />} />
          <Route path="/app/transact" element={<TransactionsPage deployment={deployment} />} />
          <Route path="/app/controls" element={<ControlsPage deployment={deployment} />} />
          <Route path="/app/contracts" element={<ContractsPage deployment={deployment} />} />
          <Route path="/docs" element={<DocsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
    </AppShell>
  );
}
