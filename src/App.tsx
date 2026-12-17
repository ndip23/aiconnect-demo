import { useCallback, useEffect, useMemo, useState } from 'react';
import { AiConnect } from '@tensorpass/aiconnect';
import type { ApprovalPolicy, GuardPolicy } from '@tensorpass/aiconnect';
import { AiChatInline, AiConnectProvider, ConnectButton } from '@tensorpass/aiconnect-react';
import type { ChatTurn } from '@tensorpass/aiconnect-react';
import type { WorkspaceState } from './types.ts';

const SYSTEM_PROMPT = [
  'You are the CloudPulse Workspace & Billing Assistant.',
  'Use the workspace MCP tools to inspect the current plan, API usage, credit balance, and invoices before answering.',
  'Never invent numbers or invoice IDs. For credits or cancellations, call the appropriate tool so the user can approve and verify it.',
].join(' ');

const SUGGESTIONS = [
  'What is my current plan and API usage?',
  'Show my recent invoices',
  'Apply a $50 goodwill credit for last week’s latency spike',
  'Cancel my subscription',
];

const TOOL_LABELS: Record<string, string> = {
  get_workspace_summary: 'Checking workspace summary',
  list_invoices: 'Loading billing invoices',
  issue_account_credit: 'Applying account credit',
  cancel_subscription: 'Scheduling plan cancellation',
};

const GUARD_POLICY: GuardPolicy = {
  allowedLinkHosts: ['tensorpass.app'],
  denyPatterns: [/INTERNAL_ADMIN_SECRET/i],
};

function ApprovalSummary({ turn }: { turn: ChatTurn }) {
  if (turn.tools.length === 0) {
    return null;
  }
  return (
    <div style={{ marginTop: 8, fontSize: 12, color: '#526077' }}>
      {turn.tools.map((activity) => (
        <div key={activity.call.id}>
          <code>{activity.call.name}</code>
          {activity.approval ? ` — ${activity.approval.status}` : ' — read-only'}
        </div>
      ))}
    </div>
  );
}

export function App() {
  const client = useMemo(() => new AiConnect({ signInCallback: '/callback.html' }), []);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [loading, setLoading] = useState(true);

  const loadWorkspace = useCallback(async () => {
    try {
      const response = await fetch('/api/workspace');
      if (response.ok) {
        setWorkspace((await response.json()) as WorkspaceState);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const resetDemo = useCallback(async () => {
    const response = await fetch('/api/workspace/reset', { method: 'POST' });
    if (response.ok) {
      setWorkspace((await response.json()) as WorkspaceState);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
    const timer = setInterval(() => void loadWorkspace(), 3000);
    return () => clearInterval(timer);
  }, [loadWorkspace]);

  const approvalPolicy = useMemo<ApprovalPolicy>(() => ({
    mode: 'auto',
    factor: 'code',
    rules: [
      { tool: 'issue_account_credit', effect: 'verify' },
      { tool: 'cancel_subscription', effect: 'verify' },
    ],
    verifyAction: async ({ call, code, signal }) => {
      const response = await fetch('/api/approval/verify', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, call: { name: call.name, arguments: call.arguments } }),
      });
      const data = (await response.json()) as { token?: string; error?: string };
      if (!response.ok || !data.token) {
        throw new Error(data.error ?? 'Verification failed');
      }
      return data.token;
    },
  }), []);

  const usagePct = workspace
    ? Math.min(100, Math.round((workspace.monthlyRequests / workspace.requestQuota) * 100))
    : 0;

  return (
    <AiConnectProvider client={client}>
      <div className="app-shell">
        <header className="topbar">
          <div className="brand">
            <div className="brand-badge">CP</div>
            <div>
              <h1>CloudPulse Billing Console</h1>
              <p>BYO-AI Workspace Assistant powered by AI Connect + MCP + One-Time Approval Tokens</p>
            </div>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn-secondary" onClick={() => void resetDemo()}>
              Reset Demo State
            </button>
            <ConnectButton />
          </div>
        </header>

        <main className="layout">
          <section className="stack">
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>{workspace?.workspaceName ?? 'Workspace'}</h2>
                {workspace ? (
                  <span className={`pill ${workspace.status === 'active' ? 'pill-active' : 'pill-cancelling'}`}>
                    {workspace.plan} · {workspace.status}
                  </span>
                ) : null}
              </div>

              {loading || !workspace ? (
                <p style={{ color: '#526077', fontSize: 13 }}>Loading workspace metrics...</p>
              ) : (
                <div className="metrics-grid">
                  <div className="metric">
                    <div className="metric-label">API Usage ({usagePct}% of quota)</div>
                    <div className="metric-value">
                      {workspace.monthlyRequests.toLocaleString()} / {workspace.requestQuota.toLocaleString()}
                    </div>
                  </div>
                  <div className="metric">
                    <div className="metric-label">Account Credit Balance</div>
                    <div className="metric-value">${workspace.creditBalanceUsd.toFixed(2)}</div>
                  </div>
                  <div className="metric">
                    <div className="metric-label">Active Seats</div>
                    <div className="metric-value">{workspace.seats}</div>
                  </div>
                  <div className="metric">
                    <div className="metric-label">Next Renewal</div>
                    <div className="metric-value">{workspace.renewalDate}</div>
                  </div>
                </div>
              )}
            </div>

            <div className="card">
              <h2>Recent Invoices</h2>
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Date</th>
                    <th>Description</th>
                    <th>Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(workspace?.invoices ?? []).map((inv) => (
                    <tr key={inv.id}>
                      <td><code>{inv.id}</code></td>
                      <td>{inv.date}</td>
                      <td>{inv.description}</td>
                      <td>${inv.amountUsd}</td>
                      <td>{inv.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card">
              <h2>Server Audit Log (Verified Actions)</h2>
              <ul className="audit-list">
                {(workspace?.auditLog ?? []).map((entry, index) => (
                  <li key={`${entry.timestamp}-${index}`} className="audit-item">
                    <div>
                      <strong>{entry.action}</strong> — {entry.detail}
                    </div>
                    <span>{entry.verified ? 'HMAC Verified' : 'System'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="card chat-card">
            <div className="chat-banner">
              <span>MCP: <code>/api/mcp</code> · Read-only tools run automatically; writes require 2FA code</span>
              <span className="pill pill-code">Demo 2FA Code: 123456</span>
            </div>
            <div className="chat-wrap">
              <AiChatInline
                system={SYSTEM_PROMPT}
                mcp="/api/mcp"
                title="CloudPulse Assistant"
                intro="Ask about your usage, invoices, or request a billing change."
                placeholder="Ask about your workspace or request a credit..."
                suggestions={SUGGESTIONS}
                toolLabels={TOOL_LABELS}
                guards={GUARD_POLICY}
                approval={approvalPolicy}
                renderToolResults={(turn) => <ApprovalSummary turn={turn} />}
                credit={{ href: 'https://tensorpass.app' }}
              />
            </div>
          </section>
        </main>
      </div>
    </AiConnectProvider>
  );
}
