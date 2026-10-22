# V0 · 预期驱动交易系统（方法论起源）

> **状态：方法论已完成历史使命。** 预期驱动的完整方法论（预期库为真相源、三维确认、买卖纪律）已由 V1（[`../v1/`](../v1/README.md)，trader）完整迁移并工程化。本目录保留两部分仍在产生价值的东西：`scripts/` 运营工具链（日常仍在使用）与 `data/` 运营台账（2026-03 ~ 2026-08 的完整记录）。方法论本体见 [`SKILL.md`](SKILL.md)（预期驱动交易系统 v2.0）。

## 目录

| 内容 | 说明 |
|---|---|
| `SKILL.md` | 方法论入口：预期驱动，三维确认决定买卖，AI 全权自决 |
| `system/` | 核心框架、买卖规则 |
| `operations/` | 作业规范：盘前分析、模拟看盘、真实看盘、预期研究、数据验证、看盘公共规范 |
| `reference/` | 公司分析、行业分析、每日文档模板 |
| `scripts/` | **运营工具链**（在用）：依赖仓库根 `astock/astock` 二进制 |
| `data/` | 运营台账：state/trades/lessons、signal_ledger.json、research（预期库/池）、daily（每日四件套） |

## 常用运营工具

```bash
cd v0/scripts
python3 op_limit_chain.py --open      # 涨停全链路复盘 HTML（竞价→上板→炸板→回封→明日锚点）
python3 op_direction_live.py          # 方向实时监控
bash op_index_live.sh                 # 指数分时监控
bash op_holdings_live.sh              # 持仓实时监控
```

工具通过脚本位置自动定位仓库根的 astock 二进制，也可用 `ASTOCK_BIN` 环境变量覆盖。
