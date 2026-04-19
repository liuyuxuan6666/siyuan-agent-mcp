import { spawn } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import fs from 'node:fs';
import path from 'node:path';

const root = '/home/user/code/siyuan-mcp';
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const defaultNotebook = config?.siyuan?.defaultNotebook;

if (!defaultNotebook || String(defaultNotebook).startsWith('replace-with-your-')) {
  throw new Error('请先在 config.json 中设置真实的 siyuan.defaultNotebook，再运行 http-mcp-smoke-test.mjs');
}

const server = spawn('node', ['scripts/sync-config.mjs'], { cwd: root, stdio: 'inherit' });
await new Promise((resolve, reject) => {
  server.on('close', code => code === 0 ? resolve() : reject(new Error(`sync-config exit ${code}`)));
  server.on('error', reject);
});

const proc = spawn('node', ['server.mjs'], { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
proc.stderr.on('data', d => process.stderr.write(d));

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
await sleep(1200);

const client = new Client({ name: 'local-http-test', version: '0.1.0' });
const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1:3000/mcp'));

try {
  await client.connect(transport);

  const tools = await client.listTools();
  const listRes = await client.callTool({ name: 'list_notebooks', arguments: {} });
  const createRes = await client.callTool({
    name: 'create_doc',
    arguments: {
      title: `HTTP联调测试-${Date.now()}`,
      parentId: defaultNotebook,
      content: 'HTTP MCP 联调开始\n\n这是一条通过 HTTP MCP 写入的测试数据。'
    }
  });
  const createObj = JSON.parse(createRes.content[0].text);
  const docId = createObj?.data?.id;
  const readRes = await client.callTool({ name: 'read_doc', arguments: { docId } });
  const updateRes = await client.callTool({
    name: 'update_doc',
    arguments: {
      docId,
      content: 'HTTP MCP 联调开始\n\n这是一条通过 HTTP MCP 更新后的测试数据。\n\n- 来源: siyuan-agent-mcp\n- 结果: 成功\n- 保留: 用于人工确认'
    }
  });
  const readAfterRes = await client.callTool({ name: 'read_doc', arguments: { docId } });

  console.log(JSON.stringify({
    tools,
    list_notebooks: listRes,
    docId,
    create_doc: createRes,
    read_doc: readRes,
    update_doc: updateRes,
    read_doc_after: readAfterRes
  }, null, 2));
} finally {
  await client.close();
  proc.kill();
}
