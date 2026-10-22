# astock fetch v1 契约

## 定位

`fetch` 是 astock 的数据源能力层。它直连 TDX HQ（TCP 7709）或 ExHQ（TCP 7727），
不读写 ClickHouse，不执行涨停、连板、板块广度等业务衍生。

- `fetch`：完整、可分页、面向脚本和后续 Web API 的源数据接口。
- `live`：面向盘中操作的组合视图，保留交易时段守门和看盘语义。
- `sync`：把源数据写入 ClickHouse。
- `query`：查询本地仓库及其衍生结果。
- `replay`：基于历史仓库构造回放视图。

## 命令树

```text
fetch
├── server
├── security
├── quote <code...>
├── market rank
├── kline <code...>
├── minute <code...>
├── tick <code...>
├── auction <code...>
├── xdxr <code...>
├── finance snapshot <code...>
├── f10 categories|content|all
├── block list|members
├── fund list|quote|kline|minute|tick|finance|xdxr
├── global markets|instruments|quote|quote-list|kline|minute|tick|range
└── report <remote-file> --output <path>
```

基金子树是标准 HQ 命令的快捷入口。板块或指数的行情/K 线通过标准命令的
`--type block|index` 获取，避免重复命令。

## 公共参数

| 参数 | 约定 |
|---|---|
| `--format table|json|csv` | 默认 `table`；也可用 `--json`、`--csv`、`--table` |
| `--codes-file PATH` | 与位置代码合并；支持逗号、分号、空白分隔，`#` 注释，`-` 读 stdin |
| `--sort-by FIELD` | 字段非法时在联网前报错 |
| `--order asc|desc` | 默认 `asc` |
| `--offset N` | 非负；源端分页命令中 0 表示最新页 |
| `--limit N` | 默认 100；未使用 `--all` 时必须大于 0 |
| `--all` | 显式拉取全部可用记录，不静默截断 |

批量代码按首次出现顺序去重。标准代码支持 `600519`、`sh600519`、`sh:600519`；
ExHQ 必须使用 `market:code`，例如 `12:A_IXIC`。

## JSON envelope

```json
{
  "schema": "astock.fetch.quote/v1",
  "data": [],
  "meta": {
    "source": "tdx-hq",
    "fetched_at": "2026-09-01T15:30:00+08:00",
    "elapsed_ms": 12,
    "requests": 2,
    "count": 2,
    "sort_by": "change_pct",
    "order": "desc",
    "sort_scope": "requested",
    "pagination_scope": "global",
    "offset": 0,
    "limit": 100,
    "partial": false,
    "truncated": false
  },
  "errors": []
}
```

`schema` 固定为 `astock.fetch.<noun>/v1`。字段只在新版本 schema 中做破坏性调整。
CSV 只输出扁平表头和记录，不混入元数据或 warning。表格 warning 写 stderr。

退出码：0 表示成功（空结果也是有效成功），1 表示整体失败，2 表示批量请求部分成功。
部分成功时 JSON 的成功记录仍在 `data`，逐目标错误在 `errors`。

## 分页和排序

`pagination_scope` 明确分页含义：

- `global`：合并、排序后对整个结果分页。
- `source`：TDX 服务端列表的 offset/limit。
- `per_symbol_source`：每个代码独立使用相同的源端 offset/limit。

标准和扩展 K 线、分笔的 TDX `offset=0` 都表示最新页；返回记录会规范化为指定排序。
实现会多取一条探测下一页，仅在确认还有数据时设置 `truncated=true` 和 `next_offset`。

`sort_scope` 为 `source`、`global`、`requested` 或 `returned_page`，调用方不能把单页排序误解为
全数据排序。`market rank` 的排序由 TDX 0x054B 服务端执行。

## 单位与复权

- 标准 HQ 价格统一为元。
- 股票/基金成交量保留 TDX 原始口径，并显式输出 `volume_unit=hand`。
- ExHQ 分笔缺少品种小数位上下文，保留 `price_raw`，不做猜测性换算。
- `kline --adjust none|qfq|hfq` 在客户端按 GBBQ category=1 做仿射复权。
- 复权公式同时处理现金分红、送转和配股，排除尚未生效的未来事件。

## 数据来源

| `meta.source` | 含义 |
|---|---|
| `tdx-hq` | 标准行情 TCP 协议 |
| `tdx-exhq` | 扩展行情 TCP 协议 |
| `astock-config` | 二进制内置服务器清单 |
| `tdx-hq+bse-http` | 含北交所证券代码表补充来源 |

北交所例外只影响证券清单。当前依赖库因 TDX 服务器没有完整 BJ 代码表而访问北交所网站；
其他标准标的接口不读取 ClickHouse。

## Web 接入

后续 Web 后端应调用同一 `internal/tdx` 能力层或复用等价 service，不解析 table 文本。
HTTP 响应沿用 `schema/data/meta/errors`，WebSocket 只承载 quote/tick 等持续更新事件；历史 K 线、
F10、财务、板块清单继续走分页 HTTP。这样 CLI 与 Web 共享协议映射、单位和错误语义。
