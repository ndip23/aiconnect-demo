import type { Connect, Plugin } from 'vite';
import { handleApiRequest, visitorOf } from './approvalApi.ts';
import { handleMcpRequest } from './mcpServer.ts';

function addMiddleware(middlewares: Connect.Server): void {
  middlewares.use('/api/mcp', (request, response, next) => {
    const visitorId = visitorOf(request, response);
    handleMcpRequest(request, response, visitorId).catch(next);
  });

  middlewares.use((request, response, next) => {
    const url = request.url ?? '';
    if (!url.startsWith('/api/workspace') && !url.startsWith('/api/approval')) {
      next();
      return;
    }
    const visitorId = visitorOf(request, response);
    handleApiRequest(request, response, visitorId)
      .then((handled) => {
        if (!handled) {
          next();
        }
      })
      .catch(next);
  });
}

export function demoPlugin(): Plugin {
  return {
    name: 'cloudpulse-demo-server',
    configureServer: (server) => addMiddleware(server.middlewares),
    configurePreviewServer: (server) => addMiddleware(server.middlewares),
  };
}
