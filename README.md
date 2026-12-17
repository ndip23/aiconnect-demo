# CloudPulse — AI Connect Solutions Engineering Demo

A B2B SaaS billing & workspace console built with **TensorPass AI Connect** (`@tensorpass/aiconnect` + `@tensorpass/aiconnect-react`).

## What This Demonstrates

1. **Zero-Backend-Key BYO-AI**
   - Visitors connect their own AI account via **AI Wallet** or **OpenRouter** (`AiConnectProvider`, `ConnectButton`, and `/callback.html` with `finishSignIn()`).
2. **Streamable HTTP MCP Server (`/api/mcp`)**
   - Read-only tools (`get_workspace_summary`, `list_invoices`) annotated with `readOnlyHint: true` run seamlessly.
   - Write/destructive tools (`issue_account_credit`, `cancel_subscription`) require human-in-the-loop approval.
3. **Second-Factor Approval + Single-Use HMAC Approval Tokens**
   - Configured with `mode: 'auto'`, `factor: 'code'`, and `verifyAction`.
   - `/api/approval/verify` validates the demo 2FA code (`123456`) and issues a single-use HMAC-SHA256 token via `issueApprovalToken` (`@tensorpass/aiconnect/approval-token`) bound to the exact tool name, canonical arguments, and visitor cookie.
   - The MCP server verifies and consumes the token via `verifyApprovalToken` + `MemoryApprovalTokenStore` before mutating workspace state.
4. **Defense-in-Depth Guards**
   - Client-side `GuardPolicy` (`allowedLinkHosts`, `denyPatterns`) and server-side `checkToolResult` before returning MCP responses.

## Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`, connect AI Wallet or OpenRouter, and try:
- *"What is my current plan and API usage?"* (auto-runs read-only MCP tool)
- *"Apply a $50 goodwill credit for last week's latency spike"* (prompts for 2FA code `123456`, verifies HMAC token, and updates the live dashboard & audit log)
