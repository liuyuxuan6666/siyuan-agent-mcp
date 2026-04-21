import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectConfigPath = path.join(__dirname, 'config.json');
const projectConfig = fs.existsSync(projectConfigPath)
  ? JSON.parse(fs.readFileSync(projectConfigPath, 'utf8'))
  : {};

const SIYUAN_SKILL_DIR = path.resolve(
  __dirname,
  process.env.SIYUAN_SKILL_DIR || projectConfig?.runtime?.siyuanSkillDir || './vendor/siyuan-skill'
);
const NODE_BIN = process.env.NODE_BIN || projectConfig?.runtime?.nodeBin || 'node';
const HOST = process.env.HOST || projectConfig?.server?.host || '0.0.0.0';
const PORT = Number(process.env.PORT || projectConfig?.server?.port || 3000);
const ALLOWED_HOSTS = (
  process.env.ALLOWED_HOSTS
    ? process.env.ALLOWED_HOSTS.split(',')
    : Array.isArray(projectConfig?.server?.allowedHosts)
      ? projectConfig.server.allowedHosts
      : []
)
  .map((host) => String(host).trim())
  .filter(Boolean);

function runScript(scriptName, args = []) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(SIYUAN_SKILL_DIR, 'scripts', scriptName);
    const child = spawn(NODE_BIN, [scriptPath, ...args], {
      cwd: SIYUAN_SKILL_DIR,
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout: stdout.trim(), stderr: stderr.trim(), code });
      } else {
        reject(new Error((stderr || stdout || `script exited with code ${code}`).trim()));
      }
    });
  });
}

const server = new McpServer(
  { name: 'siyuan-agent-mcp', version: '0.1.0' },
  { capabilities: { logging: {} } }
);

server.registerTool('list_notebooks', {
  description: 'List Siyuan notebooks after applying configured whitelist/blacklist filtering.',
  inputSchema: {}
}, async () => {
  const result = await runScript('notebooks.js');
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('get_notebook', {
  description: 'Get a single allowed notebook by notebook id.',
  inputSchema: { notebookId: z.string() }
}, async ({ notebookId }) => {
  const result = await runScript('notebooks.js', [notebookId]);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('create_doc', {
  description: 'Create a document in an allowed Siyuan notebook or parent doc.',
  inputSchema: {
    title: z.string(),
    parentId: z.string(),
    content: z.string()
  }
}, async ({ title, parentId, content }) => {
  const result = await runScript('create.js', [title, '--parent-id', parentId, '--content', content]);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('read_doc', {
  description: 'Read an allowed Siyuan document by id.',
  inputSchema: { docId: z.string() }
}, async ({ docId }) => {
  const result = await runScript('content.js', [docId]);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('update_doc', {
  description: 'Update an allowed Siyuan document by id.',
  inputSchema: {
    docId: z.string(),
    content: z.string()
  }
}, async ({ docId, content }) => {
  const result = await runScript('update.js', [docId, '--content', content]);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('delete_doc', {
  description: 'Delete an allowed Siyuan document by id. May require confirmTitle depending on delete protection config.',
  inputSchema: {
    docId: z.string(),
    confirmTitle: z.string().optional()
  }
}, async ({ docId, confirmTitle }) => {
  const scriptArgs = [docId];
  if (confirmTitle) scriptArgs.push('--confirm-title', confirmTitle);
  const result = await runScript('delete.js', scriptArgs);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('get_structure', {
  description: 'Get allowed notebook/document structure tree for listing files. Requires explicit id or path for safety; supports notebookId/docId/path and optional depth.',
  inputSchema: {
    id: z.string().optional(),
    path: z.string().optional(),
    depth: z.number().int().optional(),
    force: z.boolean().optional()
  }
}, async ({ id, path: docPath, depth, force }) => {
  if (!id && !docPath) {
    throw new Error('get_structure requires explicit id or path');
  }
  const scriptArgs = [];
  if (id) scriptArgs.push(id);
  if (docPath) scriptArgs.push('--path', docPath);
  if (typeof depth === 'number') scriptArgs.push('--depth', String(depth));
  if (force) scriptArgs.push('--force');
  scriptArgs.push('--raw');
  const result = await runScript('structure.js', scriptArgs);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('list_docs', {
  description: 'List allowed Siyuan docs as a flat list for indexing/batch workflows. Requires explicit id or path for safety; supports notebookId/docId/path, depth, force and includeRoot.',
  inputSchema: {
    id: z.string().optional(),
    path: z.string().optional(),
    depth: z.number().int().optional(),
    force: z.boolean().optional(),
    includeRoot: z.boolean().optional()
  }
}, async ({ id, path: docPath, depth, force, includeRoot }) => {
  if (!id && !docPath) {
    throw new Error('list_docs requires explicit id or path');
  }
  const scriptArgs = [];
  if (id) scriptArgs.push(id);
  if (docPath) scriptArgs.push('--path', docPath);
  if (typeof depth === 'number') scriptArgs.push('--depth', String(depth));
  if (force) scriptArgs.push('--force');
  if (includeRoot) scriptArgs.push('--include-root');
  scriptArgs.push('--raw');
  const result = await runScript('list-docs.js', scriptArgs);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('move_doc', {
  description: 'Move an allowed Siyuan document to another allowed notebook/document path or parent doc id.',
  inputSchema: {
    docId: z.string(),
    targetParentId: z.string(),
    newTitle: z.string().optional()
  }
}, async ({ docId, targetParentId, newTitle }) => {
  const scriptArgs = [docId, targetParentId];
  if (newTitle) scriptArgs.push('--new-title', newTitle);
  const result = await runScript('move.js', scriptArgs);
  return { content: [{ type: 'text', text: result.stdout }] };
});

server.registerTool('search_notes', {
  description: 'Search allowed Siyuan notes using the existing skill script. Defaults to legacy mode when mode is omitted.',
  inputSchema: {
    query: z.string(),
    mode: z.enum(['legacy', 'keyword', 'semantic', 'hybrid']).default('legacy')
  }
}, async ({ query, mode = 'legacy' }) => {
  const scriptArgs = [query, '--mode', mode];
  const result = await runScript('search.js', scriptArgs);
  return { content: [{ type: 'text', text: result.stdout }] };
});

const app = createMcpExpressApp({
  host: HOST,
  allowedHosts: ALLOWED_HOSTS.length > 0 ? ALLOWED_HOSTS : undefined
});
app.use(express.json({ limit: '2mb' }));

app.post('/mcp', async (req, res) => {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
    res.on('close', () => {
      transport.close();
      server.close();
    });
  } catch (error) {
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: error.message || 'Internal server error' },
        id: null
      });
    }
  }
});

app.get('/health', (_req, res) => {
  console.error(`[${new Date().toISOString()}] Health check received`);
  res.json({ ok: true, service: 'siyuan-agent-mcp' });
});

app.listen(PORT, HOST, () => {
  console.error(
    `[${new Date().toISOString()}] siyuan-agent-mcp listening on ${HOST}:${PORT}/mcp, allowedHosts=${ALLOWED_HOSTS.length > 0 ? ALLOWED_HOSTS.join(',') : '(sdk default)'}`
  );
});

process.on('uncaughtException', (error) => {
  console.error(`[${new Date().toISOString()}] Uncaught exception:`, error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error(`[${new Date().toISOString()}] Unhandled rejection at:`, promise, 'reason:', reason);
});
