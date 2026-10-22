# 金融交易平台产品设计

本目录是金融交易平台的产品与实现设计正本，集中保存需求文档（PRD）、前后端技术设计和可操作原型。它不依赖人工智能会话记忆，也不受旧后端实体反向约束。

## 阅读顺序

1. 完整阅读 [`docs/PRD-判断型交易系统验证与运行平台-v0.1.md`](docs/PRD-判断型交易系统验证与运行平台-v0.1.md)。
2. 操作 [`prototypes/trading-system-platform/`](prototypes/trading-system-platform/) 中的主原型。
3. 前端开发阅读 [`docs/前端技术设计-判断型交易系统平台-v0.1.md`](docs/前端技术设计-判断型交易系统平台-v0.1.md)。
4. 后端开发阅读 [`docs/后端与数据设计-判断型交易系统平台-v0.1.md`](docs/后端与数据设计-判断型交易系统平台-v0.1.md)。
5. 讨论行情研究时，再操作 [`prototypes/market-research-platform/`](prototypes/market-research-platform/) 中的专项原型。

## 目录边界

```text
product/
├── docs/                                  PRD、前端设计、后端/API/数据设计
└── prototypes/
    ├── trading-system-platform/           交易系统开发、运行、验证与账户闭环
    └── market-research-platform/           行情、自选、机会和个股研究专项

trader/                                    交易智能体与平台的正式实现
astock/                                    A 股行情访问与数据能力的正式实现
```

两个原型都是独立的前端应用，各自拥有依赖、构建配置和启动命令。不要让一个原型直接导入另一个原型的源码，也不要让原型直接依赖正式实现代码。

## 两个原型的关系

| 原型 | 回答的问题 | 不负责什么 |
|---|---|---|
| 交易系统平台 | 用户如何开发阶段、试跑策略、查看运行证据、验证草稿、发布版本并连接账户 | 不深入定义所有行情终端页面和真实数据接入 |
| 行情研究平台 | 用户如何查看市场、自选股、机会、个股和数据来源 | 不定义交易系统版本、阶段运行、实验和账户执行 |

交易系统平台中的“行情研究”入口可以保持为领域入口或浅层占位；行情研究平台用于把这个领域单独讨论清楚。正式开发应按两份技术设计在 `trader/` 中重新实现，不直接机械合并两套原型代码；市场数据仍只能通过 `astock/` 能力边界访问。

## 启动

```bash
cd product/prototypes/trading-system-platform
npm install
npm run dev
```

```bash
cd product/prototypes/market-research-platform
npm install
npm run dev
```

端口以各开发服务器的终端输出为准。
