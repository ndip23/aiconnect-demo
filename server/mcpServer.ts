import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { checkToolResult } from '@tensorpass/aiconnect';
import type { ToolDefinition } from '@tensorpass/aiconnect';
import {
  APPROVAL_TOKEN_META, issueApprovalToken, MemoryApprovalTokenStore, verifyApprovalToken,
} from '@tensorpass/aiconnect/approval-token';
import { getWorkspace } from './workspaceData.ts';

const APPROVAL_KEY = randomBytes(32);
const tokenStore = new MemoryApprovalTokenStore();
const TOKEN_TTL_MS = 5 * 60_000;

export const DEMO_GUARD_POLICY = {
  denyPatterns: [/INTERNAL_ADMIN_SECRET/i],
  withholdPatterns: [/sk-[a-zA-Z0-9]{20,}/],
};

export const WORKSPACE_TOOLS: ToolDefinition[] = [
  {
    name: 'get_workspace_summary',
    title: 'Get workspace summary',
    description: 'Read the current CloudPulse workspace plan, seat count, monthly API usage, credit balance, and status.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_invoices',
    title: 'List billing invoices',
    description: 'List recent billing invoices for this CloudPulse workspace.',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'issue_account_credit',
    title: 'Issue account credit',
    description: 'Apply a promotional or goodwill USD credit (between $1 and $500) to the workspace balance.',
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        amountUsd: { type: 'number', minimum: 1, maximum: 500, description: 'Credit amount in USD (1 to 500).' },
        reason: { type: 'string', description: 'Short reason for the credit.' },
      },
      required: ['amountUsd', 'reason'],
    },
  },
  {
    name: 'cancel_subscription',
    title: 'Cancel workspace subscription',
    description: 'Schedule cancellation of the CloudPulse Pro subscription at the end of the current billing period.',
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: 'object',
      properties: {
        reason: { type: 'string', description: 'Reason for cancelling the subscription.' },
      },
      required: ['reason'],
    },
  },
];

export function signApprovalToken(visitorId: string, toolName: string, args: Record<string, unknown>): string {
  return issueApprovalToken(
    {
      toolName,
      arguments: args,
      visitorId,
      expiresAt: Date.now() + TOKEN_TTL_MS,
    },
    APPROVAL_KEY,
  );
}

function safeJsonText(payload: unknown): { content: Array<{ type: 'text'; text: string }>; isError?: boolean } {
  const text = JSON.stringify(payload);
  const verdict = checkToolResult(text, DEMO_GUARD_POLICY);
  if (!verdict.ok) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'The server withheld this tool response because it matched a restricted pattern.' }],
    };
  }
  return { content: [{ type: 'text', text }] };
}

async function executeTool(
  visitorId: string,
  name: string,
  args: Record<string, unknown>,
  token: string | undefined,
) {
  const workspace = getWorkspace(visitorId);

  if (name === 'get_workspace_summary') {
    return safeJsonText({
      workspaceName: workspace.workspaceName,
      plan: workspace.plan,
      status: workspace.status,
      seats: workspace.seats,
      monthlyRequests: workspace.monthlyRequests,
      requestQuota: workspace.requestQuota,
      creditBalanceUsd: workspace.creditBalanceUsd,
      renewalDate: workspace.renewalDate,
    });
  }

  if (name === 'list_invoices') {
    return safeJsonText({ invoices: workspace.invoices });
  }

  if (name === 'issue_account_credit' || name === 'cancel_subscription') {
    if (!token) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Action ${name} requires a verified one-time approval token.` }],
      };
    }
    try {
      await verifyApprovalToken(
        token,
        { toolName: name, arguments: args, visitorId },
        { key: APPROVAL_KEY, store: tokenStore },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { isError: true, content: [{ type: 'text', text: `Approval token rejected: ${message}` }] };
    }

    if (name === 'issue_account_credit') {
      const amountUsd = Number(args.amountUsd);
      const reason = String(args.reason ?? '').trim() || 'Goodwill credit';
      if (!Number.isFinite(amountUsd) || amountUsd < 1 || amountUsd > 500) {
        return { isError: true, content: [{ type: 'text', text: 'amountUsd must be between 1 and 500.' }] };
      }
      workspace.creditBalanceUsd += amountUsd;
      workspace.auditLog.unshift({
        timestamp: new Date().toISOString(),
        action: 'issue_account_credit',
        detail: `+$${amountUsd} USD (${reason})`,
        verified: true,
      });
      return safeJsonText({
        applied: true,
        amountUsd,
        newCreditBalanceUsd: workspace.creditBalanceUsd,
      });
    }

    const reason = String(args.reason ?? '').trim() || 'Requested by workspace owner';
    workspace.status = 'cancelling';
    workspace.auditLog.unshift({
      timestamp: new Date().toISOString(),
      action: 'cancel_subscription',
      detail: `Scheduled cancellation on ${workspace.renewalDate} (${reason})`,
      verified: true,
    });
    return safeJsonText({
      cancelled: true,
      effectiveDate: workspace.renewalDate,
      status: workspace.status,
    });
  }

  return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${name}` }] };
}

function createMcpServer(visitorId: string): Server {
  const server = new Server({ name: 'cloudpulse-mcp', version: '0.1.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: WORKSPACE_TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const token = params._meta?.[APPROVAL_TOKEN_META];
    return executeTool(
      visitorId,
      params.name,
      (params.arguments ?? {}) as Record<string, unknown>,
      typeof token === 'string' ? token : undefined,
    );
  });
  return server;
}

export async function handleMcpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  visitorId: string,
): Promise<void> {
  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST' }).end();
    return;
  }
  const server = createMcpServer(visitorId);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  response.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(request, response);
}
