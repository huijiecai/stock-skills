# Live：盘中纸面决策

> 2026-11-25 起用。只做纸面，不下真实单。

## 文件

- `positions.md`：账户（现金/持仓/成本/可卖）；开盘前先看这张。
- `decisions.csv`：每次决策一行（时间/代码/动作/价格/仓位/理由/推翻条件）。

## 输入（只读这些）

- 系统：`docs/trading-system-dao.md`
- 分类：`docs/kb/个股归类.md` + `docs/kb/daily/2026-11-24.md`
- 账户：`docs/kb/live/positions.md`

## 数据

```bash
./astock/build/astock live quote <code>          # 实时报价 + 五档
./astock/build/astock live tick <code>           # 分笔
./astock/build/astock live minute <code>         # 当日分时
./astock/build/astock live block rank            # 板块实时涨幅
./astock/build/astock live block members <code>  # 板块成分实时
./astock/build/astock live market                # 全市场实时排序/涨跌停
./astock/build/astock live index                 # 指数 + 涨跌家数
./astock/build/astock fetch auction <code>       # 9:25 集合竞价
```

`live` 在 9:30 前会拒绝；9:25 用 `fetch auction`。

## 时点

| 时点 | 只看 | 产出 |
|---|---|---|
| 09:15 | 昨收 + 账户 + 分类 | 今日计划（条件句，不预测） |
| 09:25 | `fetch auction` | 竞价验证：核心强/弱，计划做/不做 |
| 09:35 | `live quote/tick` + `live block rank` | 第一次决策：买/卖/等 |
| 10:30 | `live market` + `live block rank` | 加/减/不动 |
| 14:45 | `live quote` | 过夜 / 清 |
| 15:05 | 全天数据 | 对账 + 更新 KB |

## 硬规则

- 每个时点只准调当时的 `live`/`fetch`，不准回头查 `kline_minute` 的未来数据。
- 认不出的票（KB 里没有、身份不明）不交易。
- 纸面账户，不补真实单；错了只记 R，不改规则。
