# siyuan-agent-mcp

`siyuan-agent-mcp` 是一个 **最小改动版 MCP 封装层**，用于把现有的 `siyuan-skill` CLI 脚本封装成可由支持 MCP 的 Agent 调用的工具服务。

## 项目作用

这个项目本身**不直接重写思源笔记的业务逻辑**，而是：

- 复用已有的 `siyuan-skill/scripts/*.js`
- 继续沿用 `siyuan-skill/config.json`
- 使用主流 Node MCP 技术栈提供标准化工具接口
- 让 Agent 通过 MCP 调用，而不是直接散落地执行脚本

当前已封装的 MCP tools 包括：

- `list_notebooks`
- `get_notebook`
- `create_doc`
- `read_doc`
- `update_doc`
- `search_notes`

## 设计原则

- **尽量少改动**：不直接重写思源 API 交互逻辑
- **复用现有资产**：把已有 CLI 脚本作为 MCP 的执行后端
- **保留原始配置方式**：权限、白名单、token 仍由 `siyuan-skill/config.json` 控制
- **便于后续替换**：未来如果要把 CLI 逻辑逐步替换成原生 MCP 实现，也可以平滑演进

## 与原项目的关系（务必保留原始出处）

本项目是对以下原始项目的**二次封装与适配**，不是从零独立实现：

### 原始项目

- `siyuan-skill`
- 仓库地址：<https://github.com/dazexcl/siyuan-skill>

本项目**复用并依赖**该项目中的 CLI 脚本与配置逻辑，请在分发、修改、二次开发时务必保留对原始项目的出处说明。

## 运行方式

```bash
cd /home/user/code/siyuan-mcp
npm install
npm start
```

可选环境变量：

- `SIYUAN_SKILL_DIR`：默认 `/home/user/code/siyuan-skill`
- `NODE_BIN`：默认 `node`

## 当前安全边界

- 真正的权限控制仍然来自 `siyuan-skill/config.json`
- MCP 只是增加了一层更清晰的调用边界
- 本项目不会自动提升思源访问权限
- 如果要进一步收口权限，应优先继续增强 `siyuan-skill` 白名单 / 过滤逻辑

## 许可证

本项目采用 **MIT License**。

但请注意：

- 本项目是对原始项目的封装
- 使用、再分发、二次开发时，除了遵守本项目许可证，也应同时关注并遵守原始项目 `siyuan-skill` 的许可证与署名要求
