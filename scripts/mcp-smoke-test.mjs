import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = '/home/user/code/siyuan-mcp';
const config = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
const defaultNotebook = config?.siyuan?.defaultNotebook;

if (!defaultNotebook || String(defaultNotebook).startsWith('replace-with-your-')) {
  throw new Error('请先在 config.json 中设置真实的 siyuan.defaultNotebook，再运行 mcp-smoke-test.mjs');
}

const child = spawn('node', ['server.mjs'], {
  cwd: root,
  stdio: ['pipe', 'pipe', 'pipe']
});

let stderr = '';
child.stderr.on('data', (d) => { stderr += d.toString(); });

function send(msg) {
  const body = JSON.stringify(msg);
  child.stdin.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
}

function readOneMessage() {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      const str = buffer.toString('utf8');
      const idx = str.indexOf('\r\n\r\n');
      if (idx === -1) return;
      const header = str.slice(0, idx);
      const match = header.match(/Content-Length: (\d+)/i);
      if (!match) {
        cleanup();
        reject(new Error('No Content-Length header'));
        return;
      }
      const len = Number(match[1]);
      const bodyStart = idx + 4;
      const bodyBuf = buffer.slice(bodyStart);
      if (bodyBuf.length < len) return;
      const body = bodyBuf.slice(0, len).toString('utf8');
      cleanup();
      resolve(JSON.parse(body));
    };
    const onErr = (err) => { cleanup(); reject(err); };
    const cleanup = () => {
      child.stdout.off('data', onData);
      child.off('error', onErr);
    };
    child.stdout.on('data', onData);
    child.on('error', onErr);
  });
}

const results = {};

try {
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'legacy-local-test', version: '0.1.0' } } });
  results.initialize = await readOneMessage();
  send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });

  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  results.tools = await readOneMessage();

  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_notebooks', arguments: {} } });
  results.list_notebooks = await readOneMessage();

  send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'create_doc', arguments: { title: `Legacy MCP联调测试-${Date.now()}`, parentId: defaultNotebook, content: 'Legacy MCP 联调开始\n\n这是一条通过 MCP 写入的测试数据。' } } });
  results.create_doc = await readOneMessage();

  const createText = results.create_doc?.result?.content?.[0]?.text || '{}';
  const createObj = JSON.parse(createText);
  const docId = createObj?.data?.id;
  results.docId = docId;

  send({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'read_doc', arguments: { docId } } });
  results.read_doc = await readOneMessage();

  send({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'update_doc', arguments: { docId, content: `Legacy MCP 联调开始\n\n这是一条通过 MCP 更新后的测试数据。\n\n- 来源: siyuan-agent-mcp\n- 结果: 成功\n- 保留: 用于人工确认` } } });
  results.update_doc = await readOneMessage();

  send({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'read_doc', arguments: { docId } } });
  results.read_doc_after = await readOneMessage();

  console.log(JSON.stringify(results, null, 2));
} catch (err) {
  console.error(JSON.stringify({ error: err.message, stderr }, null, 2));
  process.exitCode = 1;
} finally {
  child.kill();
}
