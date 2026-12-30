# AI 接手指南

更新于 2026-12-14。工作区为 stock 仓库中的 trading-system-lab。目标是从第一性原理建立可验证的 A 股短线判断系统。用户希望直接指出错误、少用术语、结论先行。大量历史研究使用本机配置的 DeepSeek API 和本地程序，Codex 负责工程、研究设计、审核与总结。

## 新会话从这里开始

先读[仓库说明](../README.md)、[讨论共识](交易系统核心认知与讨论共识.md)、[认知系统设计](V2.0%20AI市场认知系统设计.md)和[9月回放](replay/README.md)。按需要再读[冻结规则](system-v1.0.md)、[案例索引](README.md)。本项目的 V2.0 指实验室认知系统，仓库 v2/platform 是另一个产品。旧时间线仅提供历史资料。

**当前进度** 见[收盘实验](cognition/README.md)。三日离线、9 月四组和 10 至 12 月两组回放已完成。连续记忆优势未证实。下一步冻结规则、登记未读区间，前向对照，暂不接实盘。

## 已有资产与已知失败

- [v0.1](system-v0.1.md) 是理论，[v1.0](system-v1.0.md) 是冻结研究参数。V2.0 当前仅有设计。保留基准版本。
- 案例01至08覆盖2026年10月至12月的机器人行情，含事后选段。历史标签、连续交易日和重叠题材都可能造成偏差。数字要回查表格，AI 曾混用分母、误读时序和复述问题。
- 9月11日至24日回放28个节点信号，打板模拟成交4笔，最差一笔扣费−12.48%。只有12个信号能匹配对照，分布在5天。未通过验证。成分及名称用回溯口径，9月也已用于调研。
- 26个跨题材信号只分布在4天。删除来源走弱条件后，25个仍在同一时刻触发。[审计](replay/september/rotation.csv)只核对原有目标，不包含去掉条件后新增的候选。下一版先确定原有预期和变化，再列候选。
- DeepSeek 对孤立截面28个全部保留。记忆是否改善判断仍待检验。尚无人工同期对照，不补造决策。

## 程序与权限

从仓库根执行。需要 Go、可导入 numpy 和 pandas 的 python3，以及可用的 astock 本地行情库。行情只经 astock。工作区可能有其他未提交改动，先查看 git status。

```bash
go -C astock test ./cmd/astock
trading-system-lab/replay/run.sh
```

脚本将编译含 [replay-export](../astock/cmd/astock/replay_export.go) 的临时 CLI，输出到终端打印的独立临时目录。给 run.sh 加 --ai 可做付费截面审核。审计需在该临时目录运行仓库内 replay/audit_rotation.py 的绝对路径。历史结果保存在 [replay/september](replay/september)，不要依赖旧会话的临时脚本。

[signals.py](replay/signals.py) 读取数据并计算窗口，导入即加载，日期写死；[run.py](replay/run.py) 生成信号、模拟成交退出；[review.py](replay/review.py) 调用 DeepSeek；[report.py](replay/report.py) 做账户和对照统计。V2 可复用计算逻辑，先把时间截断放到输入层，禁止将含未来结果的整张表交给模型。

用户已授权本项目使用 DeepSeek 官方 API 做研究。已有脚本从本机 ~/.claude/settings.json 的 env 读取 ANTHROPIC_BASE_URL 和 ANTHROPIC_AUTH_TOKEN，使用 deepseek-v4-flash。只发送必要脱敏事实，凭证不得写入脚本、日志或文档。批量调用前先检查样例、缓存与预算。人工或 AI 的观点都要保留当时证据再核验。

## 可直接发送给新会话

> 请先读 trading-system-lab/AI接手指南.md，按 V2.0 设计准备未读区间的前向对照。保留 v1.0 对照。历史研究使用已授权的 DeepSeek API，本地复算，给我结论和可复核的文件。
