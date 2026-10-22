# V2 · 判断型交易系统验证与运行平台

> **状态：开发评估中。** V2 是对 V1（[`../v1/`](../v1/README.md)，trader）的商用重写。在通过里程碑验证并正式采纳之前，日常运行仍以 V1 为主力；本目录的 PRD 是产品定义正本，不受 V1 实现反向约束。是否最终采用，以[开发路线图](docs/开发路线图与状态.md)的里程碑验收为准。

## 目录

```text
v2/
├── README.md        ← 本文件（V2 总入口）
├── docs/            ← 产品正本：PRD、后端/前端技术设计、开发路线图（活文档）、产品想法
├── prototypes/      ← 交互原型（独立前端应用，非正式代码）
│   ├── trading-system-platform/     主原型：系统开发→试跑→验证→发布→账户闭环
│   └── market-research-platform/    专项原型：行情、自选、机会和个股研究
└── platform/        ← 正式实现：backend（FastAPI + PG）+ frontend（React）+ docker-compose
```

## 阅读顺序

1. 完整阅读 [`docs/PRD-判断型交易系统验证与运行平台-v0.1.md`](docs/PRD-判断型交易系统验证与运行平台-v0.1.md)——产品正本。
2. 查看 [`docs/开发路线图与状态.md`](docs/开发路线图与状态.md)——当前里程碑、下一步、偏差记录（**动手前必看**）。
3. 操作 [`prototypes/trading-system-platform/`](prototypes/trading-system-platform/) 主原型，建立交互直觉。
4. 开发再读：[`docs/后端与数据设计-判断型交易系统平台-v0.1.md`](docs/后端与数据设计-判断型交易系统平台-v0.1.md)、[`docs/前端技术设计-判断型交易系统平台-v0.1.md`](docs/前端技术设计-判断型交易系统平台-v0.1.md)、[`platform/README.md`](platform/README.md)（工程上手）。

## 当前进度（详见路线图）

- ✅ M0 工程地基、M1 定义世界 + 最小 AI 协作、M1.5 前端拉齐
- 🚧 M2 单阶段试跑：stage_runs / worker / MarketDataPort 接 astock / 运行档案卡 + SSE

## 启动

正式实现（[platform/README.md](platform/README.md) §5 有完整步骤）：

```bash
docker compose -f platform/docker-compose.yml up -d        # PG16 → 5433
cd platform/backend && uv sync && cp .env.example .env
uv run uvicorn app.api.main:create_app --factory --port 8601
cd ../frontend && npm install && npm run dev               # http://localhost:5174
```

原型（各自独立依赖，端口以 dev server 输出为准）：

```bash
cd prototypes/trading-system-platform && npm install && npm run dev
cd prototypes/market-research-platform && npm install && npm run dev
```

## 两个原型的关系

| 原型 | 回答的问题 | 不负责什么 |
|---|---|---|
| 交易系统平台 | 用户如何开发阶段、试跑策略、查看运行证据、验证草稿、发布版本并连接账户 | 不深入定义所有行情终端页面和真实数据接入 |
| 行情研究平台 | 用户如何查看市场、自选股、机会、个股和数据来源 | 不定义交易系统版本、阶段运行、实验和账户执行 |

两个原型互不导入源码，也不依赖正式实现代码；正式开发按两份技术设计在 `platform/` 实现，不机械合并两套原型。市场数据仍只能通过 [`../astock/`](../astock/README.md) 能力边界访问。
