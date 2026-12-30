# Platform · 判断型交易系统平台

正式实现的商用系统。本 README 是新开发者的上手入口：先读文档地图，再搭环境，写代码前看清分层规矩。

## 1. 必读文档（按顺序）

| 顺序 | 文档 | 位置 | 回答什么 |
|---|---|---|---|
| ① | 产品需求文档（PRD） | [`../docs/PRD-判断型交易系统验证与运行平台-v0.1.md`](../docs/PRD-判断型交易系统验证与运行平台-v0.1.md) | 产品是什么、对象边界、已确认结论（§25）、已否决方案（§28） |
| ② | 后端与数据设计 | [`../docs/后端与数据设计-判断型交易系统平台-v0.1.md`](../docs/后端与数据设计-判断型交易系统平台-v0.1.md) | 模块边界、表结构、API、事务、实施顺序（§21）、DoD（§22） |
| ③ | 前端技术设计 | [`../docs/前端技术设计-判断型交易系统平台-v0.1.md`](../docs/前端技术设计-判断型交易系统平台-v0.1.md) | 路由、状态所有权、AI 停靠栏（§8.5）、测试策略 |
| ④ | 开发路线图与状态 | [`../docs/开发路线图与状态.md`](../docs/开发路线图与状态.md) | **当前做到哪个里程碑、下一步、偏差记录**——动手前必看 |
| ⑤ | 可操作原型 | `../prototypes/trading-system-platform/`（`npm run dev` 后访问 <http://127.0.0.1:5173>） | 交互与验收样本（55 条交互测试） |

产品语义冲突时以 PRD 为准；发现文档与实现不符，先改文档再改代码。

## 2. 技术栈

### 2.1 后端（M0 已落地）

| 项 | 选择 | 说明 |
|---|---|---|
| 语言/包管理 | Python 3.13+ / uv | 一切命令用 `uv run`，自动走 `.venv` |
| Web 框架 | FastAPI + Pydantic | OpenAPI 契约自动生成，前端类型由此派生 |
| 数据库 | PostgreSQL 16 | 事务、RLS、复合外键、JSONB、durable jobs 全在 PG |
| 数据库访问 | psycopg 3 + psycopg_pool | 显式 SQL + Repository；**禁止引入 ORM** |
| 迁移 | 编号 SQL（`backend/migrations/`）+ 自研 runner | 禁止在代码构造函数里建表 |
| AI 编排 | PydanticAI | 结构化输出、工具调用；领域审批在其外层 |
| 长任务 | PG durable jobs（`FOR UPDATE SKIP LOCKED`）+ Worker 进程 | 不引入 Redis/Kafka/Temporal |
| 流式 | SSE（Outbox 驱动，支持 Last-Event-ID） | |
| 对象存储 | Stored Object 抽象 + 本地文件适配器 | 生产换 S3 兼容实现，业务代码不动 |
| 密码 | argon2id（argon2-cffi） | 会话只存 token 哈希，HttpOnly cookie |
| 可观测性 | OpenTelemetry + 结构化日志（规划中，M5 收尾） | 全链路 trace_id（M0 已有雏形） |
| 测试 | pytest + 真实 PostgreSQL | 金融约束必须真库验证；架构边界用 import-linter 在 CI 阻断 |

### 2.2 前端（M1.5 已落地 `frontend/`）

| 项 | 选择 | 说明 |
|---|---|---|
| 运行时 | Node.js 22.22.2+ | 与原型一致，CI 固定小版本 |
| 框架 | React 19 + TypeScript 6（strict） | 禁止 `any` 绕过类型 |
| 构建 | Vite 8 | |
| 路由 | React Router 7 | 对象身份可深链 |
| 服务端状态 | TanStack Query 5 | **禁止引入 Redux/Zustand** |
| 组件 | Ant Design 6 + 自有 CSS tokens | 用它的可访问性基座，业务视觉不被默认主题主导 |
| API 类型 | openapi-typescript 自动生成 | 生成文件不手改 |
| 测试 | Vitest + Testing Library + MSW；E2E 用 Playwright | |
| Lint | oxlint + tsc | CI 阻断 |

### 2.3 刻意不引入的（出现真实证据前不要加）

微服务、消息队列（Kafka/RabbitMQ）、工作流引擎（Temporal）、Redis、ORM、Redux/Zustand、前端微应用、通用 CSS 框架。理由见后端设计 §2.1/§3：模块化单体 + PostgreSQL 单组件优先，扩容决策走 ADR。

### 2.4 AI 供应商

通过 PydanticAI 多供应商接入，`.env` 配置 `LLM_*` 三件套即可切换，代码无感知。商用选型（哪家、成本、保留期）是产品决策，排期在 M5 与付费方案一起拍板；开发期复用现有密钥。

## 3. 代码结构

```text
platform/
├── backend/          Python 后端（模块化单体：API + Worker 两类进程）
│   ├── app/          代码包
│   │   ├── api/              HTTP/SSE 入口，不含业务逻辑
│   │   ├── application/      用例层：每个业务动作一个入口，按领域分包
│   │   │   ├── identity/         身份域
│   │   │   ├── uploads/          文件储物间
│   │   │   ├── systems/          交易系统域（M1）
│   │   │   ├── execution/        运行域（M2/M3）
│   │   │   ├── accounts/         账户域（M4）
│   │   │   └── ai/               AI 协作 facade（M1 起最小、逐步完整）
│   │   ├── domain/           纯业务规则，零框架依赖（禁止 import fastapi/psycopg/pydantic）
│   │   ├── infrastructure/   数据库、对象存储、模型适配（实现 application 定义的端口）
│   │   ├── workers/          后台任务（outbox 发送、迁移后更多）
│   │   └── contracts/        请求/事件 Schema（Pydantic）
│   ├── migrations/   编号 SQL 迁移
│   └── tests/        pytest（真实 PG + RLS 矩阵 + 架构测试）
├── frontend/         React 前端（M1 创建，结构见前端设计 §5）
└── docker-compose.yml  platform_postgres（PG16）
```

## 4. 环境与端口总览

| 服务 | 端口 | 说明 |
|---|---|---|
| platform_postgres | **5433** | 新系统专用库 `platform`（PG16，docker compose 启动） |
| 平台后端 API | **8601** | `uvicorn app.api.main:create_app --factory` |
| 平台前端 | **5174** | `frontend/`，`npm run dev`；请访问 `http://127.0.0.1:5174`（本机 v1/web 占用 `[::1]:5174` 时，`localhost` 会进错应用） |
| V1（[`../../v1/`](../../v1/README.md)） | 8501 / PG 5432 | **已冻结**：保持可跑、不再开发、数据库零接触 |
| 产品原型 | 5173+ | `../prototypes/trading-system-platform/` |

## 5. 本地启动

```bash
cd v2/platform
docker compose up -d                      # 启动 PG16（5433）

cd backend
uv sync                                   # 安装依赖
cp .env.example .env                      # 本地默认值即可跑

uv run pytest -q                          # 全部测试（自动建 platform_test 测试库）
uv run lint-imports                       # 架构边界检查

# 起服务（首次启动自动跑迁移到 platform 库）
uv run uvicorn app.api.main:create_app --factory --port 8601
```

冒烟：

```bash
curl -s http://127.0.0.1:8601/api/v1/health
curl -s -X POST http://127.0.0.1:8601/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"me@platform.dev","password":"secret123","display_name":"我"}'
# 响应里的 Set-Cookie 即会话；带 cookie 访问 /api/v1/auth/me 验证
```

## 6. 分层规矩（CI 机器强制，违反即构建失败）

```text
api / workers   →   application   →   domain
（入口）            （用例）          （纯业务规则）
     ▲                  ▲
     └── infrastructure ┘（在最外层实现 application 定义的端口，反向注入）
```

1. 依赖只能朝内：入口 → 用例 → 领域；`domain` 禁止 import fastapi/psycopg/argon2/pydantic。
2. **领域之间互不串门**：`application/systems` 不许 import `application/accounts` 的内部模块；协作只走对方公开端口。
3. 命名 = PRD §26 术语表：代码里就叫 System、StageRun、Deployment，和产品语言是同一套词。
4. 目录即边界：不建 utils 垃圾场；领域子目录内再按 api/queries/components 组织。

配置见 `backend/pyproject.toml` 的 `[tool.importlinter]`。

## 7. M0 已落地的机制（写新代码时直接复用）

| 机制 | 在哪 |
|---|---|
| 迁移 runner（可重复执行 + advisory lock） | `backend/migrations/`、`app/infrastructure/postgres/migrations.py` |
| RLS 租户隔离（每事务 `SET LOCAL app.user_id`） | 迁移 0001/0002、`evidence.py::set_app_user` |
| 登录解析（BYPASSRLS 最小函数，auth_resolver 模式） | 迁移 0001 的 `auth_*` 函数 |
| 交接单（outbox：业务与通知同事务，永不漏传） | `evidence.py::emit_outbox`、`workers/outbox_dispatcher.py` |
| 录像（audit：只许追加） | `evidence.py::emit_audit`（注意：不用 `RETURNING`，见迁移 0002 权限注释） |
| 防手抖（Idempotency-Key 幂等） | `infrastructure/postgres/idempotency.py::run_idempotent` |
| 储物间（stored_objects：封存不可变 + 过期清理） | `application/uploads/`、迁移 0002 触发器 |

写新领域代码的模式：在 `application/<域>/ports.py` 定义端口 → `domain/<域>/` 放纯规则 → `infrastructure/` 实现 → `api/` 装配。参照 `application/identity/` 的现成范例。

## 8. 边界与约定

- V1（`../../v1/`，8501/5432）完全不动；本系统用 8601/5433，数据库独立（`platform` 库）。
- 会话 cookie HttpOnly + SameSite=Lax；数据库只存 token 哈希；密钥不进仓库（`.env` 已 gitignore）。
- `GET /uploads/{id}/content` 是 M0 开发便利入口；M1 起文件下载一律经业务资源授权。
- 模拟撮合、行情（astock）分别从 M4、M2 才接入，当前仓库里没有对应代码。
- 提交信息与文档使用产品术语；里程碑完成后更新路线图的"当前状态"与验收门。
