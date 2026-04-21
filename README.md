# siyuan-agent-mcp

`siyuan-agent-mcp` 是一个基于 HTTP / Streamable HTTP 的 MCP 服务，用来把现有 `siyuan-skill` 的 CLI 脚本封装成标准 MCP tools，供支持 MCP 的 Agent 调用。

它的定位不是重写思源业务逻辑，而是先复用原有脚本能力与权限控制逻辑，提供一个更标准、可远程部署的 MCP 接入层。

## 已提供的 MCP tools

当前已封装：

- `list_notebooks`
- `get_notebook`
- `create_doc`
- `read_doc`
- `update_doc`
- `delete_doc`
- `get_structure`
- `list_docs`
- `search_notes`
- `move_doc`

## 与原项目的关系

本项目是对以下原始项目的二次封装与适配：

- 原项目：`siyuan-skill`
- 仓库：<https://github.com/dazexcl/siyuan-skill>
- License：MIT

当前仓库整合并复用了原项目部分代码与脚本，保留原始出处与 MIT 许可。

## 配置说明

项目根目录中的 `config.json` 是统一配置入口。启动时会自动同步到：

- `vendor/siyuan-skill/config.json`

建议从示例文件开始：

```bash
cp config.example.json config.json
```

最小配置示例：

```json
{
  "siyuan": {
    "baseURL": "http://127.0.0.1:6806",
    "token": "replace-with-your-siyuan-token",
    "defaultNotebook": "replace-with-your-default-notebook-id",
    "permissionMode": "whitelist",
    "notebookList": ["replace-with-your-allowed-notebook-id"]
  },
  "runtime": {
    "siyuanSkillDir": "./vendor/siyuan-skill",
    "nodeBin": "node"
  }
}
```

通常只需要关心这几项：

- `siyuan.baseURL`：思源服务地址
- `siyuan.token`：思源 API token
- `siyuan.defaultNotebook`：默认笔记本 ID
- `siyuan.permissionMode`：`whitelist` 或 `blacklist`
- `siyuan.notebookList`：允许或禁止的笔记本 ID 列表

如果启动时没有 `config.json`，项目会自动从 `config.example.json` 复制出一份，方便首次使用；但正式使用前你仍应改成自己的真实配置。

## 本地运行

```bash
npm install
cp config.example.json config.json
# 按需修改 config.json
npm start
```

默认会启动一个 HTTP MCP 服务：

- MCP endpoint: `http://127.0.0.1:3000/mcp`
- health check: `http://127.0.0.1:3000/health`

## 常用脚本

```bash
npm run smoke:http
npm run smoke:docker
npm run smoke:legacy
npm run package:image
```

说明：

- `smoke:http`：本地 HTTP MCP 冒烟测试
- `smoke:docker`：Docker 模式 HTTP MCP 冒烟测试
- `smoke:legacy`：旧 stdio 冒烟脚本，仅保留作历史对照
- `package:image`：构建并导出本地镜像 tar

## Docker 使用

### 1）构建镜像

```bash
docker build -t siyuan-agent-mcp:local .
```

或者：

```bash
npm run package:image
```

默认会：

1. 构建本地镜像 `siyuan-agent-mcp:local`
2. 导出镜像到 `image-output/siyuan-agent-mcp-local.tar`

### 2）推荐：外置挂载 config.json

为了方便在镜像运行前修改思源地址、token、权限模式等信息，推荐把配置文件从宿主机挂进去，而不是改镜像内文件。

例如先在宿主机准备：

```bash
cp config.example.json /path/to/my-config.json
# 然后按需修改 /path/to/my-config.json
```

运行容器：

```bash
docker run -d \
  --name siyuan-agent-mcp \
  -p 3000:3000 \
  -v /path/to/my-config.json:/app/config.json:ro \
  siyuan-agent-mcp:local
```

这样做的好处：

- 配置可独立于镜像维护
- 不需要重新 build 镜像就能改 token / baseURL / notebook 权限
- 更适合生产环境

### 3）可选：为特殊网络环境增加 hosts 映射

大多数用户**不需要**这一步。

只有当你的思源地址依赖：

- 内网 DNS
- 本地 `hosts`
- 特定局域网 IP 映射

而 Docker 容器内又无法直接解析该域名时，才需要显式加 hosts。

例如：

```bash
docker run -d \
  --name siyuan-agent-mcp \
  -p 3000:3000 \
  -v /path/to/my-config.json:/app/config.json:ro \
  --add-host siyuan.example.internal:192.168.1.10 \
  siyuan-agent-mcp:local
```

说明：

- `--add-host` 是**可选项**
- 只有在容器无法解析 `config.json` 里的 `siyuan.baseURL` 域名时才需要
- 如果你的思源本来就是公网域名，或者容器本身已能正常解析，就不要加

### 4）docker-compose：生产环境（外接思源）

```bash
cp config.example.json config.json
# 修改为你的真实思源配置

docker compose -f docker-compose.prod.yml up -d --build
```

这个 compose 文件默认只启动：

- `siyuan-agent-mcp`

适合生产环境中“思源实例已独立存在”的情况。

### 5）docker-compose：本地联调（集成思源）

```bash
cp config.local.example.json config.json
# 按需修改本地测试配置

docker compose -f docker-compose.local.yml up -d --build
```

这个 compose 文件会一起启动：

- `siyuan`
- `siyuan-agent-mcp`

其中本地 compose 推荐把：

- `siyuan.baseURL` 设为 `http://siyuan:6806`

适合本地联调或 demo。

> 注意：这里的思源容器只是便于本地测试，不等于生产推荐部署方式。

## 验证服务

```bash
curl http://127.0.0.1:3000/health
```

正常会返回：

```json
{"ok":true,"service":"siyuan-agent-mcp"}
```

## MCP 数据流说明

该服务返回的是 **tool 执行结果数据**，不是脚本源码本身。

链路大致是：

1. Agent 连接 MCP server
2. MCP server 返回可用 tools
3. Agent 调用某个 tool
4. MCP server 在服务端执行对应脚本 / 逻辑
5. 脚本再去请求思源 API
6. MCP server 把最终结果返回给 Agent

也就是说，当前 MCP 层是一个标准化的工具代理 / 适配层。

## 权限说明

当前权限边界主要仍来自整合后的 `siyuan-skill`：

- `whitelist`
- `blacklist`
- notebook 过滤逻辑

MCP 层不会自动提升思源权限。

## 当前开源前建议

如果准备公开仓库，建议至少保持以下约束：

- 不提交真实 `config.json`
- 仓库只保留 `config.example.json` / `config.local.example.json`
- 不在 README、脚本、compose 文件中硬编码真实 token / 域名 / notebook id
- 如果做历史整理，也要检查旧 commit 中是否出现过真实连接信息

## License

MIT
