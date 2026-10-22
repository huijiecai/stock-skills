# stock — A 股量化 + AI 交易平台

> 个人 A 股量化数据平台 + AI 驱动的预期交易系统。
> 最近一次更新：2026-10-22（目录结构按版本重整：v0 / v1 / v2 / astock）
>
> **AI 接手须读**：本文件是项目级入口，任何 AI（ZCode / Claude Code / Codex 等）首次进入本仓库时先完整读完本文再开始任何工作。产品语义以 `v2/docs/` 的 PRD 为准，旧实现不能反向覆盖产品结论。

## 0. 一句话定位

用 `astock` 把 A 股全市场行情落到本地（TDX → ClickHouse），在其上运行 AI 驱动的预期交易系统；**当前主力为 V1（trader），V2（platform）正在开发评估中**。所有行情数据**只能通过 astock 访问**，禁止任何形式绕库直读。

## 1. 三代演进（先建立地图）

| 代际 | 目录 | 形态 | 时段 | 状态 |
|---|---|---|---|---|
| V0 | `v0/` | AI Skill 方法论（预期驱动交易系统 v2.0）+ 运营脚本 | 2026-03 ~ 2026-08 | 方法论已由 V1 迁移工程化；`scripts/` 运营工具（涨停链复盘等）仍在使用 |
| V1 | `v1/` | PydanticAI 交易 agent + FastAPI 平台 + Web | 2026-06 ~ 2026-08 | **现任正式主力**。冻结开发（不加新功能），V2 采纳前继续运行 |
| V2 | `v2/` | 判断型交易系统验证与运行平台（商用重写） | 2026-10 起 | **开发评估中**：M0~M1.5 完成，M2 单阶段试跑进行中；是否最终采用以路线图里程碑验证为准 |
| — | `astock/` | Go CLI 行情数据底座（TDX → ClickHouse + 直连 fetch） | 2026-06 起 | 活跃。V0/V1 在用；V2 计划 M2 经 MarketDataPort 接入 |

每个版本目录自带 docs / prototypes / 实现，互不依赖（行情数据统一走 `astock` 能力边界）。

## 2. 目录结构

```text
stock/
├── README.md          ← 本文件（项目地图）
├── v0/                ← V0 方法论：SKILL.md + system/ + operations/ + scripts/(运营工具) + data/(日报台账)
├── v1/                ← V1 trader：agent(trader/) + Web(web/) + docs/(12 篇设计 + ADR)
├── v2/                ← V2 platform：docs/(PRD/设计/路线图) + prototypes/(两原型) + platform/(实现)
├── astock/            ← 行情底座：cmd/ + internal/ + docs/ + docker-compose(ClickHouse) + scripts/
└── .github/           ← CI（v2/platform 后端）
```

## 3. V1 vs V2（当前如何选择）

| | V1（`v1/`） | V2（`v2/`） |
|---|---|---|
| 定位 | 在用主力 | 评估中的下一代 |
| 后端 | PydanticAI agent + FastAPI（8501） | FastAPI + psycopg3 无 ORM（8601），RLS 多用户 |
| 数据库 | PG 5432（stock_postgres，库 trader）+ ClickHouse | PG 5433（platform_postgres，库 platform） |
| 前端 | `v1/web`（5173） | `v2/platform/frontend`（5174） |
| 行情 | 经 astock CLI 直调 | M2 起经 MarketDataPort 接 astock |
| 文档入口 | `v1/README.md` + `v1/docs/` | `v2/README.md` + `v2/docs/`（PRD 为正本） |

V2 通过里程碑验证并正式采纳前，日常运行用 V1；V2 的产品定义不受 V1 实现反向约束。

## 4. 快速启动

数据层容器（与目录结构无耦合）：

```bash
docker compose -f astock/docker-compose.yml up -d        # astock-clickhouse 8123/9000
docker compose -f v2/platform/docker-compose.yml up -d   # platform_postgres 5433
# stock_postgres（V1 的 PG，5432）已改为 docker 命名卷 stock_pgdata 存储（2026-10-22 重建为空库，
# 原库数据因目录重整误删且无备份不可恢复；V1 启动时自动重建 schema，可正常运行）
```

V2（开发评估中）：

```bash
cd v2/platform/backend && uv sync && cp .env.example .env
uv run uvicorn app.api.main:create_app --factory --port 8601   # API
cd ../frontend && npm install && npm run dev                   # http://localhost:5174
```

V1（现任主力）：

```bash
cd v1 && uv run python -m trader.api       # API 8501
cd web && npm install && npm run dev       # http://localhost:5173
# 交易闭环：uv run python -m trader.runner premarket|live|close（详见 v1/README）
```

原型（V2 交互验收样本）：

```bash
cd v2/prototypes/trading-system-platform && npm run dev    # 主原型（用户完整闭环）
cd v2/prototypes/market-research-platform && npm run dev   # 行情研究专项
```

## 5. 文档地图

| 想了解 | 读哪里 |
|---|---|
| 项目总览与版本关系 | 本文件 |
| V2 产品定义与进度 | `v2/README.md` → `v2/docs/PRD-…-v0.1.md` → `v2/docs/开发路线图与状态.md` |
| V2 工程上手 | `v2/platform/README.md` |
| V1 使用与架构 | `v1/README.md`（一天三步）→ `v1/docs/系统架构与数据模型.md` |
| V0 方法论 | `v0/SKILL.md` |
| astock 命令与设计 | `astock/README.md` → `astock/docs/` |

## 6. 历史注记

- 2026-10-22 目录重整：`trader/` → `v1/`，`skills/trading-system/` → `v0/`，`platform/` + `product/` 合并为 `v2/`；全仓库路径引用已同步更新。
- 同日事故与修复：根 `data/postgres`（旧 README 误标"废弃"）实为 stock_postgres 容器的活库挂载，删除导致 V1 数据库丢失且无备份；已重建空库（命名卷 stock_pgdata），V1 代码经测试恢复正常可跑。根目录 `web/`（mock 原型）已删除。
