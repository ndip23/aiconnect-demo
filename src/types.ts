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
