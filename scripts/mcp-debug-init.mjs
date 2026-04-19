import { spawn } from 'node:child_process';

const root = '/home/user/code/siyuan-mcp';
const child = spawn('npm', ['start'], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
let stderr = '';
child.stderr.on('data', d => { stderr += d.toString(); process.stderr.write(d); });
child.stdout.on('data', d => { process.stderr.write(d); });

function send(msg) {
  const body = JSON.stringify(msg);
  child.stdin.write(`Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`);
}

function waitForMessage(timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('timeout waiting for MCP message'));
    }, timeoutMs);

    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (true) {
        const str = buffer.toString('utf8');
        const idx = str.indexOf('\r\n\r\n');
        if (idx === -1) return;
        const header = str.slice(0, idx);
        const match = header.match(/Content-Length: (\d+)/i);
        if (!match) {
          cleanup();
          reject(new Error('missing Content-Length'));
          return;
        }
        const len = Number(match[1]);
        const bodyStart = idx + 4;
        const totalNeeded = bodyStart + len;
        if (buffer.length < totalNeeded) return;
        const body = buffer.slice(bodyStart, totalNeeded).toString('utf8');
        buffer = buffer.slice(totalNeeded);
        cleanup();
        resolve(JSON.parse(body));
        return;
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      child.stdout.off('data', onData);
    };

    child.stdout.on('data', onData);
  });
}

try {
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'debug-client', version: '0.1.0' } } });
  const init = await waitForMessage();
  console.log('INIT', JSON.stringify(init, null, 2));

  send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const tools = await waitForMessage();
  console.log('TOOLS', JSON.stringify(tools, null, 2));
} catch (e) {
  console.error('ERR', e.message);
  console.error(stderr);
  process.exitCode = 1;
} finally {
  child.kill();
}
