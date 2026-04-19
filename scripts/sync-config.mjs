#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const projectConfigPath = path.join(rootDir, 'config.json');
const exampleConfigPath = path.join(rootDir, 'config.example.json');
const vendorConfigPath = path.join(rootDir, 'vendor', 'siyuan-skill', 'config.json');

if (!fs.existsSync(projectConfigPath)) {
  if (!fs.existsSync(exampleConfigPath)) {
    throw new Error('config.json 不存在，且未找到 config.example.json');
  }
  fs.copyFileSync(exampleConfigPath, projectConfigPath);
  console.log('config.json not found, copied from config.example.json');
}

const projectConfig = JSON.parse(fs.readFileSync(projectConfigPath, 'utf8'));
const siyuan = projectConfig.siyuan || {};

const vendorConfig = {
  baseURL: siyuan.baseURL || 'http://127.0.0.1:6806',
  token: siyuan.token || '',
  defaultNotebook: siyuan.defaultNotebook || null,
  permissionMode: siyuan.permissionMode || 'all',
  notebookList: Array.isArray(siyuan.notebookList) ? siyuan.notebookList : []
};

fs.mkdirSync(path.dirname(vendorConfigPath), { recursive: true });
fs.writeFileSync(vendorConfigPath, JSON.stringify(vendorConfig, null, 2) + '\n', 'utf8');
console.log(`Synced vendor config to ${vendorConfigPath}`);
