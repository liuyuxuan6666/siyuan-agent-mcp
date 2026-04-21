#!/usr/bin/env node
/**
 * list-docs.js - 扁平列出笔记本/文档下的文档清单
 *
 * 目标：给 MCP / Agent 一个适合做索引和批处理的扁平列表接口，
 * 避免每次都解析完整树结构。
 */
const SiyuanConnector = require('./lib/connector');
const { parseArgs } = require('./lib/args-parser');
const { checkPermission, checkPermissionResult } = require('./lib/permission');

const HELP_TEXT = `用法: list-docs [<notebookId|docId>] [选项]

扁平列出指定笔记本或文档下的所有文档

位置参数:
  notebookId|docId    笔记本ID或文档ID（可选，与 --path 二选一）

选项:
  --path <path>       文档路径（与位置参数二选一）
  --depth <n>         递归深度（默认 5，-1 表示无限）
  --force             路径匹配多个文档时强制使用第一个
  --include-root      输入为文档ID时，结果包含根文档本身
  --raw               直接输出原始 JSON 数组
  -h, --help          显示帮助信息`;

function buildAPath(notebookName, hPath) {
  return notebookName ? `/${notebookName}${hPath}` : hPath || '/';
}

function formatSiyuanTimestamp(unixTimestamp) {
  const date = new Date(unixTimestamp * 1000);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${year}${month}${day}${hours}${minutes}${seconds}`;
}

function isValidSiyuanId(id) {
  return /^\d{14}-\w{7}$/.test(id);
}

function findNotebook(notebooks, identifier) {
  if (isValidSiyuanId(identifier)) {
    return notebooks.find(nb => nb.id === identifier) || null;
  }
  return notebooks.find(nb => nb.name === identifier) || null;
}

function resolveNotebook(pathParts, notebooks, defaultNotebook = null) {
  const notebook = findNotebook(notebooks, pathParts[0]);
  if (notebook) {
    return { id: notebook.id, name: notebook.name, found: true };
  }
  if (defaultNotebook) {
    const defaultNb = notebooks.find(nb => nb.id === defaultNotebook);
    return { id: defaultNotebook, name: defaultNb?.name || null, found: false };
  }
  return { id: notebooks[0]?.id || null, name: notebooks[0]?.name || null, found: false };
}

async function getNotebooks(connector) {
  const result = await connector.request('/api/notebook/lsNotebooks');
  return result && result.notebooks ? result.notebooks : [];
}

async function collectDocs(connector, notebookId, notebookName, startPath = '/', depth = 5, parentHPath = '') {
  const items = [];
  if (depth === 0) return items;

  const result = await connector.request('/api/filetree/listDocsByPath', {
    notebook: notebookId,
    path: startPath
  });

  if (!result || !Array.isArray(result.files)) {
    return items;
  }

  for (const file of result.files) {
    const docName = String(file.name || '').replace(/\.sy$/, '');
    const docPath = file.path;
    const docId = file.id;
    const hasChildren = (file.subFileCount || 0) > 0;
    const docHPath = parentHPath ? `${parentHPath}/${docName}` : `/${docName}`;

    items.push({
      id: docId,
      title: docName,
      notebookId,
      notebookName,
      path: {
        apath: buildAPath(notebookName, docHPath),
        storage: docPath,
        hpath: docHPath
      },
      updated: file.mtime ? formatSiyuanTimestamp(file.mtime) : null,
      created: file.ctime ? formatSiyuanTimestamp(file.ctime) : null,
      size: file.size || 0,
      hasChildren,
      subFileCount: file.subFileCount || 0
    });

    if (hasChildren && depth !== 1) {
      const nextDepth = depth === -1 ? -1 : depth - 1;
      const children = await collectDocs(connector, notebookId, notebookName, docPath, nextDepth, docHPath);
      items.push(...children);
    }
  }

  return items;
}

async function resolveFromPath(connector, config, inputPath, force) {
  const notebooks = await getNotebooks(connector);
  if (!notebooks.length) throw new Error('未找到任何笔记本');

  const normalized = String(inputPath || '').trim();
  if (!normalized.startsWith('/')) {
    throw new Error('路径必须以 / 开头');
  }

  const parts = normalized.split('/').filter(Boolean);
  const notebookInfo = resolveNotebook(parts, notebooks, config.siyuan?.defaultNotebook);
  if (!notebookInfo.id) throw new Error('无法解析目标笔记本');

  const perm = checkPermissionResult(config, notebookInfo.id);
  if (!perm.allowed) {
    throw new Error(perm.message || '无权限访问该笔记本');
  }

  if (parts.length <= 1 && notebookInfo.found) {
    return {
      type: 'notebook',
      notebookId: notebookInfo.id,
      notebookName: notebookInfo.name,
      storagePath: '/',
      hpath: '/'
    };
  }

  const relativePath = notebookInfo.found ? `/${parts.slice(1).join('/')}` : normalized;
  const searchSql = `SELECT id, hpath, path, box FROM blocks WHERE type = 'd' AND box = '${notebookInfo.id}' AND hpath = '${relativePath.replace(/'/g, "''")}'`;
  const rows = await connector.request('/api/query/sql', { stmt: searchSql });

  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`未找到路径对应的文档: ${normalized}`);
  }
  if (rows.length > 1 && !force) {
    throw new Error(`路径匹配到多个文档，请加 --force: ${normalized}`);
  }

  const doc = rows[0];
  return {
    type: 'doc',
    docId: doc.id,
    notebookId: doc.box,
    notebookName: notebookInfo.name,
    storagePath: doc.path,
    hpath: doc.hpath
  };
}

async function resolveFromId(connector, config, id) {
  const notebooks = await getNotebooks(connector);
  const notebook = notebooks.find(nb => nb.id === id);
  if (notebook) {
    checkPermission(config, notebook.id);
    return {
      type: 'notebook',
      notebookId: notebook.id,
      notebookName: notebook.name,
      storagePath: '/',
      hpath: '/'
    };
  }

  const pathInfo = await connector.request('/api/filetree/getPathByID', { id });
  if (!pathInfo || !pathInfo.notebook) {
    throw new Error(`未找到 ID 对应的笔记本或文档: ${id}`);
  }
  checkPermission(config, pathInfo.notebook);
  const hPath = await connector.request('/api/filetree/getHPathByID', { id });
  const notebookName = notebooks.find(nb => nb.id === pathInfo.notebook)?.name || null;
  return {
    type: 'doc',
    docId: id,
    notebookId: pathInfo.notebook,
    notebookName,
    storagePath: pathInfo.path,
    hpath: hPath
  };
}

async function getDocMeta(connector, docId, notebookId, notebookName, fallbackPath, fallbackHPath) {
  const blocks = await connector.request('/api/query/sql', {
    stmt: `SELECT type, content, updated, created FROM blocks WHERE id = '${String(docId).replace(/'/g, "''")}'`
  });
  const block = Array.isArray(blocks) && blocks[0] ? blocks[0] : {};
  return {
    id: docId,
    title: block.content || null,
    notebookId,
    notebookName,
    path: {
      apath: buildAPath(notebookName, fallbackHPath),
      storage: fallbackPath,
      hpath: fallbackHPath
    },
    updated: block.updated || null,
    created: block.created || null,
    size: null,
    hasChildren: true,
    subFileCount: null
  };
}

async function main() {
  const args = process.argv.slice(2);
  const { options, positionalArgs } = parseArgs(args, {
    hasValueOpts: ['path', 'depth'],
    shortOpts: { h: 'help', r: 'raw' }
  });

  if (options.help) {
    console.log(HELP_TEXT);
    process.exit(0);
  }

  const targetId = positionalArgs[0] || null;
  const inputPath = options.path || null;
  if (targetId && inputPath) {
    console.error('错误: 位置参数和 --path 不能同时提供');
    process.exit(1);
  }

  const depth = options.depth !== undefined ? Number(options.depth) : 5;
  if (Number.isNaN(depth)) {
    console.error('错误: --depth 必须是数字');
    process.exit(1);
  }

  try {
    const connector = SiyuanConnector.get();
    const config = connector.getConfig();

    let target;
    if (inputPath) {
      target = await resolveFromPath(connector, config, inputPath, !!options.force);
    } else if (targetId) {
      target = await resolveFromId(connector, config, targetId);
    } else {
      const notebooks = await getNotebooks(connector);
      const defaultNotebookId = config.siyuan?.defaultNotebook || notebooks[0]?.id;
      if (!defaultNotebookId) throw new Error('未配置默认笔记本，且系统中无可用笔记本');
      const notebookName = notebooks.find(nb => nb.id === defaultNotebookId)?.name || null;
      checkPermission(config, defaultNotebookId);
      target = {
        type: 'notebook',
        notebookId: defaultNotebookId,
        notebookName,
        storagePath: '/',
        hpath: '/'
      };
    }

    const items = [];
    if (target.type === 'doc' && options['include-root']) {
      items.push(await getDocMeta(
        connector,
        target.docId,
        target.notebookId,
        target.notebookName,
        target.storagePath,
        target.hpath
      ));
    }

    const descendants = await collectDocs(
      connector,
      target.notebookId,
      target.notebookName,
      target.storagePath,
      depth,
      target.type === 'doc' ? target.hpath : ''
    );
    items.push(...descendants);

    const result = {
      success: true,
      target,
      total: items.length,
      items,
      timestamp: Date.now()
    };

    if (options.raw) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(JSON.stringify(result, null, 2));
    }
    process.exit(0);
  } catch (error) {
    console.error(error.message || String(error));
    process.exit(1);
  }
}

main();
