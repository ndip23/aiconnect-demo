export interface Invoice {
  id: string;
  date: string;
  amountUsd: number;
  status: 'paid' | 'open';
  description: string;
}

export interface WorkspaceState {
  workspaceName: string;
  plan: 'Pro' | 'Enterprise' | 'Free';
  status: 'active' | 'cancelling';
  seats: number;
  monthlyRequests: number;
  requestQuota: number;
  creditBalanceUsd: number;
  renewalDate: string;
  invoices: Invoice[];
  auditLog: Array<{ timestamp: string; action: string; detail: string; verified: boolean }>;
}

const DEFAULT_WORKSPACE = (): WorkspaceState => ({
  workspaceName: 'Acme Cloud Production',
  plan: 'Pro',
  status: 'active',
  seats: 12,
  monthlyRequests: 1_840_200,
  requestQuota: 2_500_000,
  creditBalanceUsd: 25,
  renewalDate: '2027-01-15',
  invoices: [
    { id: 'INV-2026-12', date: '2026-12-01', amountUsd: 240, status: 'paid', description: 'Pro Plan (12 seats)' },
    { id: 'INV-2026-11', date: '2026-11-01', amountUsd: 240, status: 'paid', description: 'Pro Plan (12 seats)' },
    { id: 'INV-2026-10', date: '2026-10-01', amountUsd: 200, status: 'paid', description: 'Pro Plan (10 seats)' },
  ],
  auditLog: [
    {
      timestamp: new Date().toISOString(),
      action: 'workspace_initialized',
      detail: 'Demo workspace ready (Pro plan, 12 seats)',
      verified: false,
    },
  ],
});

const workspaces = new Map<string, WorkspaceState>();

export function getWorkspace(visitorId: string): WorkspaceState {
  let state = workspaces.get(visitorId);
  if (!state) {
    state = DEFAULT_WORKSPACE();
    workspaces.set(visitorId, state);
  }
  return state;
}

export function resetWorkspace(visitorId: string): WorkspaceState {
  const fresh = DEFAULT_WORKSPACE();
  workspaces.set(visitorId, fresh);
  return fresh;
}
