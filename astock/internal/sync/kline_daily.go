package sync

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/huijiecai/stock/astock/internal/dwh"
	"github.com/huijiecai/stock/astock/internal/model"
	"github.com/huijiecai/stock/astock/internal/tdx"
)

// Daily 同步日 K 线到 kline_daily 表。
// dataType 决定 TDX 路由（stock vs index），仅在单 code 模式下使用；
// all 模式下按 securities 表实际 type 字段分发，dataType 参数被忽略。
// progress 可选：--all 路径下每只股处理前回调，供 CLI 层打进度。
func Daily(ctx context.Context, ch *dwh.Client, tc *tdx.Client, code string, dataType model.DataType, all bool, count uint16, progress func(i, total int, code string)) (int, error) {
	start := time.Now()
	var total int

	if code != "" {
		if dataType == "" {
			dataType = model.TypeStock
		}
		n, err := syncDailyOne(ctx, ch, tc, code, dataType, count)
		if err != nil {
			return 0, err
		}
		total = n
	} else if all {
		var codes []stockInfo
		var err error
		if dataType == model.TypeBlock {
			codes, err = listBlockCodes(ctx, ch)
		} else {
			codes, err = listStockCodes(ctx, ch)
		}
		if err != nil {
			return 0, err
		}
		for i, sc := range codes {
			if progress != nil {
				progress(i, len(codes), sc.Code)
			}
			n, err := syncDailyOne(ctx, ch, tc, sc.Code, sc.Type, count)
			if err != nil {
				fmt.Fprintf(os.Stderr, "  ⚠ %s failed: %v\n", sc.Code, err)
				continue
			}
			total += n
		}
	}

	// Keep the local trading calendar in step with stored index bars. This is
	// intentionally local and deterministic; it adds no TDX request.
	if _, _, err := RefreshTradeCalendarFromDaily(ctx, ch); err != nil {
		return total, fmt.Errorf("refresh trade calendar: %w", err)
	}

	_ = WriteLog(ctx, ch, &LogEntry{Task: "sync_kline_daily", Target: code, StartAt: start, Rows: uint64(total), Status: "ok"})
	return total, nil
}

func syncDailyOne(ctx context.Context, ch *dwh.Client, tc *tdx.Client, code string, dataType model.DataType, count uint16) (int, error) {
	var bars []*model.Bar
	var err error
	if count == 0 {
		bars, err = tc.GetKlineDayAll(code, dataType)
	} else {
		bars, err = tc.GetKlineDay(code, dataType, count)
	}
	if err != nil {
		return 0, err
	}
	if len(bars) == 0 {
		return 0, nil
	}

	// 查询 ClickHouse 中该 code 已有的 trade_date，防止重复写入。
	// ReplacingMergeTree 只在后台 merge 时去重，查询时重复行全部可见，
	// 因此必须在写入侧保证幂等：已有日期的 bar 跳过不插。
	// 按实际存在的日期集合判断，而非 [min,max] 区间：历史中段缺口
	// （某日漏同步）在区间判断下会被一并跳过，导致缺口永远无法补齐。
	var existing map[string]bool
	var maxExist string
	if len(bars) > 0 {
		lo, _ := time.Parse("2006-01-02", bars[0].TradeDate)
		hi := lo
		for _, b := range bars {
			td, _ := time.Parse("2006-01-02", b.TradeDate)
			if td.Before(lo) {
				lo = td
			}
			if td.After(hi) {
				hi = td
			}
		}
		rows, err := ch.Conn().Query(ctx, fmt.Sprintf(
			`SELECT DISTINCT trade_date FROM %s.kline_daily FINAL WHERE code = ? AND type = ? AND trade_date >= ? AND trade_date <= ?`, ch.DB()),
			code, string(dataType), lo, hi)
		if err == nil {
			existing = make(map[string]bool, len(bars))
			for rows.Next() {
				var td time.Time
				if err := rows.Scan(&td); err == nil {
					ds := td.Format("2006-01-02")
					existing[ds] = true
					if ds > maxExist {
						maxExist = ds
					}
				}
			}
			rows.Close()
		}
	}

	// 过滤掉已有日期的 bar，但允许覆盖最新日期（已有数据的最大日期）。
	// 原因：盘中 sync 可能写入不完整的竞价/盘中数据（close=open、volume极小），
	// 收盘后再次 sync 时必须用正确的收盘数据覆盖最新日期。
	// ReplacingMergeTree 在 merge 时保留最后插入行，自动去重。
	// 其余已有历史日期严格跳过，防止重复；中段缺口日期不在集合内，正常补写。
	filtered := make([]*model.Bar, 0, len(bars))
	for _, b := range bars {
		if existing != nil && existing[b.TradeDate] && b.TradeDate != maxExist {
			continue // 已存在的历史日期，跳过
		}
		filtered = append(filtered, b)
	}
	bars = filtered
	if len(bars) == 0 {
		return 0, nil
	}

	// 首根 pre_close 兜底：TDX 单根/孤根请求场景下首根 PreClose=0，
	// 查 ClickHouse 上一交易日 close 反填，避免 query block rank 等下游公式被短路成 0%。
	// 适用 stock/index/block 全部 type；前提是 CH 已存有上一交易日数据，否则容忍首根为 0。
	if bars[0].PreClose == 0 {
		firstDate, _ := time.Parse("2006-01-02", bars[0].TradeDate)
		var prevClose float64
		row := ch.Conn().QueryRow(ctx,
			fmt.Sprintf(`SELECT close FROM %s.kline_daily FINAL WHERE code = ? AND type = ? AND trade_date < ? ORDER BY trade_date DESC LIMIT 1`, ch.DB()),
			code, string(dataType), firstDate)
		if err := row.Scan(&prevClose); err == nil && prevClose > 0 {
			bars[0].PreClose = prevClose
		}
	}

	batch, err := ch.Conn().PrepareBatch(ctx,
		fmt.Sprintf(`INSERT INTO %s.kline_daily (code, type, trade_date, open, high, low, close, pre_close, volume, amount, turnover)`, ch.DB()))
	if err != nil {
		return 0, fmt.Errorf("prepare batch: %w", err)
	}
	for _, b := range bars {
		td, _ := time.Parse("2006-01-02", b.TradeDate)
		if err := batch.Append(b.Code, string(b.Type), td, b.Open, b.High, b.Low, b.Close, b.PreClose, uint64(b.Volume), b.Amount, float32(b.Turnover)); err != nil {
			return 0, fmt.Errorf("append: %w", err)
		}
	}
	if err := batch.Send(); err != nil {
		return 0, fmt.Errorf("send batch: %w", err)
	}
	return len(bars), nil
}

// stockInfo 用于遍历 securities 表（包内共享，xdxr/finance 也使用）。
type stockInfo struct {
	Code string
	Type model.DataType
}

// listStockCodes 从 CH securities 表读取全部 stock+index 代码列表。
func listStockCodes(ctx context.Context, ch *dwh.Client) ([]stockInfo, error) {
	rows, err := ch.Conn().Query(ctx,
		fmt.Sprintf(`SELECT code, type FROM %s.securities FINAL WHERE type IN ('stock','index') ORDER BY code`, ch.DB()))
	if err != nil {
		return nil, fmt.Errorf("query securities: %w", err)
	}
	defer rows.Close()

	var out []stockInfo
	for rows.Next() {
		var code, typ string
		if err := rows.Scan(&code, &typ); err != nil {
			return nil, err
		}
		out = append(out, stockInfo{Code: code, Type: model.DataType(typ)})
	}
	return out, nil
}

// listBlockCodes 从 CH blocks 表读取全部板块代码（880xxx）。
// 仅被 sync kline --type block --all 使用。板块不入 securities 表，独立表维护。
func listBlockCodes(ctx context.Context, ch *dwh.Client) ([]stockInfo, error) {
	rows, err := ch.Conn().Query(ctx,
		fmt.Sprintf(`SELECT code FROM %s.blocks FINAL ORDER BY code`, ch.DB()))
	if err != nil {
		return nil, fmt.Errorf("query blocks: %w", err)
	}
	defer rows.Close()

	var out []stockInfo
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			return nil, err
		}
		out = append(out, stockInfo{Code: code, Type: model.TypeBlock})
	}
	return out, nil
}

// dataTypeForCode 已删除：默认 stock 由 CLI 层 --type 参数显式控制，避免
// 000001（平安银行 vs 上证综指）等代码段歧义被自动推断到错误通道。
