import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { signApprovalToken } from './mcpServer.ts';
import { getWorkspace, resetWorkspace } from './workspaceData.ts';

const VISITOR_COOKIE = 'cloudpulse-visitor';
export const DEMO_SECURITY_CODE = '123456';

export function visitorOf(request: IncomingMessage, response: ServerResponse): string {
  const raw = request.headers.cookie
    ?.split(/;\s*/)
    .find((part) => part.startsWith(`${VISITOR_COOKIE}=`));
  if (raw) {
    return raw.slice(VISITOR_COOKIE.length + 1);
  }
  const id = randomUUID();
  response.setHeader('Set-Cookie', `${VISITOR_COOKIE}=${id}; Path=/; HttpOnly; SameSite=Strict`);
  return id;
}

async function readJson<T>(request: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as T;
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

export async function handleApiRequest(
  request: IncomingMessage,
  response: ServerResponse,
  visitorId: string,
): Promise<boolean> {
  const url = new URL(request.url ?? '/', 'http://localhost');

  if (request.method === 'GET' && url.pathname === '/api/workspace') {
    sendJson(response, 200, getWorkspace(visitorId));
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/workspace/reset') {
    sendJson(response, 200, resetWorkspace(visitorId));
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/approval/verify') {
    const body = await readJson<{
      code?: string;
      call?: { name?: string; arguments?: Record<string, unknown> };
    }>(request);

    if (body.code?.trim() !== DEMO_SECURITY_CODE) {
      sendJson(response, 403, { error: 'Invalid security code. Use 123456 for this demo.' });
      return true;
    }

    const toolName = body.call?.name;
    const args = body.call?.arguments ?? {};
    if (toolName !== 'issue_account_credit' && toolName !== 'cancel_subscription') {
      sendJson(response, 400, { error: 'Unsupported tool for verification.' });
      return true;
    }

    const token = signApprovalToken(visitorId, toolName, args);
    sendJson(response, 200, { token });
    return true;
  }

  return false;
}
