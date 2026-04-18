import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';

const SIYUAN_SKILL_DIR = process.env.SIYUAN_SKILL_DIR || '/home/user/code/siyuan-skill';
const NODE_BIN = process.env.NODE_BIN || 'node';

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

function jsonText(obj) {
  return { content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] };
}

const server = new Server(
  { name: 'siyuan-mcp', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'list_notebooks',
      description: 'List Siyuan notebooks after applying configured whitelist/blacklist filtering.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }
    },
    {
      name: 'get_notebook',
      description: 'Get a single allowed notebook by notebook id.',
      inputSchema: {
        type: 'object',
        properties: { notebookId: { type: 'string' } },
        required: ['notebookId'],
        additionalProperties: false
      }
    },
    {
      name: 'create_doc',
      description: 'Create a document in an allowed Siyuan notebook or parent doc.',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          parentId: { type: 'string' },
          content: { type: 'string' }
        },
        required: ['title', 'parentId', 'content'],
        additionalProperties: false
      }
    },
    {
      name: 'read_doc',
      description: 'Read an allowed Siyuan document by id.',
      inputSchema: {
        type: 'object',
        properties: { docId: { type: 'string' } },
        required: ['docId'],
        additionalProperties: false
      }
    },
    {
      name: 'update_doc',
      description: 'Update an allowed Siyuan document by id.',
      inputSchema: {
        type: 'object',
        properties: {
          docId: { type: 'string' },
          content: { type: 'string' }
        },
        required: ['docId', 'content'],
        additionalProperties: false
      }
    },
    {
      name: 'search_notes',
      description: 'Search allowed Siyuan notes using the existing skill script.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          mode: { type: 'string', enum: ['legacy', 'keyword', 'semantic', 'hybrid'] }
        },
        required: ['query'],
        additionalProperties: false
      }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: rawArgs } = request.params;

  try {
    switch (name) {
      case 'list_notebooks': {
        const result = await runScript('notebooks.js');
        return jsonText(JSON.parse(result.stdout));
      }
      case 'get_notebook': {
        const args = z.object({ notebookId: z.string().min(1) }).parse(rawArgs ?? {});
        const result = await runScript('notebooks.js', [args.notebookId]);
        return jsonText(JSON.parse(result.stdout));
      }
      case 'create_doc': {
        const args = z.object({ title: z.string().min(1), parentId: z.string().min(1), content: z.string() }).parse(rawArgs ?? {});
        const result = await runScript('create.js', [args.title, '--parent-id', args.parentId, '--content', args.content]);
        return jsonText(JSON.parse(result.stdout));
      }
      case 'read_doc': {
        const args = z.object({ docId: z.string().min(1) }).parse(rawArgs ?? {});
        const result = await runScript('content.js', [args.docId]);
        return jsonText(JSON.parse(result.stdout));
      }
      case 'update_doc': {
        const args = z.object({ docId: z.string().min(1), content: z.string() }).parse(rawArgs ?? {});
        const result = await runScript('update.js', [args.docId, '--content', args.content]);
        return jsonText(JSON.parse(result.stdout));
      }
      case 'search_notes': {
        const args = z.object({ query: z.string().min(1), mode: z.enum(['legacy', 'keyword', 'semantic', 'hybrid']).optional() }).parse(rawArgs ?? {});
        const scriptArgs = [args.query];
        if (args.mode) scriptArgs.push('--mode', args.mode);
        const result = await runScript('search.js', scriptArgs);
        return jsonText(JSON.parse(result.stdout));
      }
      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return {
      content: [{ type: 'text', text: `Error: ${error.message}` }],
      isError: true
    };
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
