package main

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	stocktdx "github.com/huijiecai/stock/astock/internal/tdx"
)

type exTarget struct {
	Market uint8
	Code   string
}

func parseExTarget(value string) (exTarget, error) {
	parts := strings.SplitN(strings.TrimSpace(value), ":", 2)
	if len(parts) != 2 || parts[1] == "" {
		return exTarget{}, fmt.Errorf("扩展行情代码 %q 必须使用 market:code，例如 12:A_IXIC", value)
	}
	market, err := strconv.ParseUint(parts[0], 10, 8)
	if err != nil {
		return exTarget{}, fmt.Errorf("扩展市场 %q 必须是 0-255", parts[0])
	}
	if len(parts[1]) > 9 {
		return exTarget{}, fmt.Errorf("扩展行情代码 %q 最长 9 字节", parts[1])
	}
	return exTarget{Market: uint8(market), Code: parts[1]}, nil
}

func newFetchGlobalCmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{Use: "global", Short: "TDX 扩展行情（期货/港股/外汇/全球指数）"}
	cmd.AddCommand(newFetchGlobalMarketsCmd(opts))
	cmd.AddCommand(newFetchGlobalInstrumentsCmd(opts))
	cmd.AddCommand(newFetchGlobalQuoteCmd(opts))
	cmd.AddCommand(newFetchGlobalQuoteListCmd(opts))
	cmd.AddCommand(newFetchGlobalKlineCmd(opts))
	cmd.AddCommand(newFetchGlobalMinuteCmd(opts))
	cmd.AddCommand(newFetchGlobalTickCmd(opts))
	cmd.AddCommand(newFetchGlobalRangeCmd(opts))
	return cmd
}

func newFetchGlobalMarketsCmd(opts *fetchCommonOptions) *cobra.Command {
	return &cobra.Command{
		Use:   "markets",
		Short: "获取扩展市场代码表",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "category", "name", "short_name"); err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			rows, err := cli.Markets()
			if err != nil {
				return err
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "market") {
				case "category":
					return lessOrdered(int(rows[i].Category), int(rows[j].Category), opts.Order)
				case "name":
					return lessOrdered(rows[i].Name, rows[j].Name, opts.Order)
				case "short_name":
					return lessOrdered(rows[i].ShortName, rows[j].ShortName, opts.Order)
				default:
					return lessOrdered(int(rows[i].Market), int(rows[j].Market), opts.Order)
				}
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{fmt.Sprint(row.Market), fmt.Sprint(row.Category), row.Name, row.ShortName})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.markets", Started: started,
				View: fetchView{Data: page, Headers: []string{"market", "category", "name", "short_name"}, Widths: []int{8, 10, 22, 12}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: 1, SortBy: defaultString(opts.SortBy, "market"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
			})
		},
	}
}

func newFetchGlobalInstrumentsCmd(opts *fetchCommonOptions) *cobra.Command {
	var market int
	var category int
	cmd := &cobra.Command{
		Use:   "instruments",
		Short: "分页获取扩展品种清单",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "category", "code", "name"); err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			// Filters require a complete source scan because ExHQ only paginates globally.
			filtered := market >= 0 || category >= 0
			sourceOffset, sourceAll := opts.Offset, opts.All
			if filtered {
				sourceOffset, sourceAll = 0, true
			}
			rows, requests, truncated, err := cli.Instruments(sourceOffset, opts.Limit, sourceAll)
			if err != nil {
				return err
			}
			if market >= 0 {
				rows = filterSlice(rows, func(row stocktdx.FetchExInstrument) bool { return int(row.Market) == market })
			}
			if category >= 0 {
				rows = filterSlice(rows, func(row stocktdx.FetchExInstrument) bool { return int(row.Category) == category })
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "market") {
				case "category":
					return lessOrdered(int(rows[i].Category), int(rows[j].Category), opts.Order)
				case "code":
					return lessOrdered(rows[i].Code, rows[j].Code, opts.Order)
				case "name":
					return lessOrdered(rows[i].Name, rows[j].Name, opts.Order)
				default:
					return lessOrdered(int(rows[i].Market), int(rows[j].Market), opts.Order)
				}
			})
			paginationScope := "source"
			if filtered {
				paginationScope = "global"
				rows, truncated, _ = fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			}
			viewRows := make([][]string, 0, len(rows))
			for _, row := range rows {
				viewRows = append(viewRows, []string{fmt.Sprint(row.Market), fmt.Sprint(row.Category), row.Code, row.Name, row.Desc})
			}
			var next *int
			if truncated {
				n := opts.Offset + len(rows)
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.instruments", Started: started,
				View: fetchView{Data: rows, Headers: []string{"market", "category", "code", "name", "description"}, Widths: []int{8, 10, 12, 20, 30}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "market"), Order: opts.Order, SortScope: "returned_page", PaginationScope: paginationScope, Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
			})
		},
	}
	cmd.Flags().IntVar(&market, "market", -1, "过滤扩展市场编号（默认不过滤）")
	cmd.Flags().IntVar(&category, "category", -1, "过滤品种分类（默认不过滤）")
	return cmd
}

func newFetchGlobalQuoteCmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{
		Use:   "quote <market:code> [market:code...]",
		Short: "获取一个或多个扩展品种五档行情",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "market", "code", "price", "total_volume", "position"); err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			var rows []stocktdx.FetchExQuote
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := parseExTarget(input)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				row, fetchErr := cli.Quote(target.Market, target.Code)
				requests++
				if fetchErr != nil || row == nil {
					message := "TDX 返回空报价"
					if fetchErr != nil {
						message = fetchErr.Error()
					}
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: message})
					continue
				}
				rows = append(rows, *row)
			}
			sortExQuotes(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{fmt.Sprint(row.Market), row.Code, formatFloat(row.Price), formatFloat(row.PreClose), formatFloat(row.Open), formatFloat(row.High), formatFloat(row.Low), fmt.Sprint(row.TotalVolume), fmt.Sprint(row.Position)})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.quote", Started: started,
				View: fetchView{Data: page, Headers: []string{"market", "code", "price", "pre_close", "open", "high", "low", "total_volume", "position"}, Widths: []int{8, 12, 12, 12, 12, 12, 12, 14, 12}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "market"), Order: opts.Order, SortScope: "requested", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next}, Errors: itemErrors,
			})
		},
	}
	return cmd
}

func newFetchGlobalQuoteListCmd(opts *fetchCommonOptions) *cobra.Command {
	var market, category uint8
	cmd := &cobra.Command{
		Use:   "quote-list",
		Short: "获取扩展市场服务端行情列表（category 2=港股，3=期货）",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "code", "price", "pre_close", "volume", "amount", "position"); err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			var rows []stocktdx.FetchExQuoteListItem
			requests := 0
			truncated := false
			if opts.All {
				for offset := opts.Offset; ; offset += 500 {
					page, more, fetchErr := cli.QuoteList(market, category, offset, 500)
					requests++
					if fetchErr != nil {
						return fetchErr
					}
					rows = append(rows, page...)
					if !more || len(page) == 0 {
						break
					}
				}
			} else {
				rows, truncated, err = cli.QuoteList(market, category, opts.Offset, opts.Limit)
				requests++
				if err != nil {
					return err
				}
			}
			sortExQuoteList(rows, opts.SortBy, opts.Order)
			viewRows := make([][]string, 0, len(rows))
			for _, row := range rows {
				viewRows = append(viewRows, []string{fmt.Sprint(row.Market), row.Code, formatFloat(row.Price), formatFloat(row.PreClose), formatFloat(row.Open), formatFloat(row.High), formatFloat(row.Low), fmt.Sprint(row.TotalVolume), formatFloat(row.Amount), fmt.Sprint(row.Position)})
			}
			var next *int
			if truncated {
				n := opts.Offset + len(rows)
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.quote-list", Started: started,
				View: fetchView{Data: rows, Headers: []string{"market", "code", "price", "pre_close", "open", "high", "low", "total_volume", "amount", "position"}, Widths: []int{8, 12, 12, 12, 12, 12, 12, 14, 16, 12}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "code"), Order: opts.Order, SortScope: "returned_page", PaginationScope: "source", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
			})
		},
	}
	cmd.Flags().Uint8Var(&market, "market", 0, "扩展市场编号")
	cmd.Flags().Uint8Var(&category, "category", 3, "行情分类: 2=港股, 3=期货")
	return cmd
}

func newFetchGlobalKlineCmd(opts *fetchCommonOptions) *cobra.Command {
	var freq string
	cmd := &cobra.Command{
		Use:   "kline <market:code> [market:code...]",
		Short: "获取扩展品种 K 线",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "code", "datetime", "open", "high", "low", "close", "position", "volume", "settlement", "amount"); err != nil {
				return err
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if _, err := stocktdx.KlineCategory(freq); err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			var rows []stocktdx.FetchExBar
			var itemErrors []fetchItemError
			requests := 0
			truncated := false
			for _, input := range codes {
				target, parseErr := parseExTarget(input)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, n, cut, fetchErr := cli.Bars(target.Market, target.Code, freq, opts.Offset, opts.Limit, opts.All)
				requests += n
				truncated = truncated || cut
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortExBars(rows, opts.SortBy, opts.Order)
			viewRows := exBarViewRows(rows)
			var next *int
			if truncated {
				n := opts.Offset + opts.Limit
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.kline", Started: started,
				View: fetchView{Data: rows, Headers: exBarHeaders(), Widths: []int{8, 12, 8, 20, 12, 12, 12, 12, 12, 12, 12, 14}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "datetime"), Order: opts.Order, SortScope: "returned_page", PaginationScope: "per_symbol_source", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next}, Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&freq, "freq", "day", "频率: 1m/5m/15m/30m/60m/day/week/month/quarter/year")
	return cmd
}

func newFetchGlobalMinuteCmd(opts *fetchCommonOptions) *cobra.Command {
	var date string
	cmd := &cobra.Command{
		Use:   "minute <market:code> [market:code...]",
		Short: "获取扩展品种当日或历史分时",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "code", "time", "price", "avg_price", "volume", "open_interest"); err != nil {
				return err
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			date, err = normalizeFetchDate(date)
			if err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			var rows []stocktdx.FetchExMinute
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := parseExTarget(input)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, fetchErr := cli.Minutes(target.Market, target.Code, date)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortExMinutes(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{fmt.Sprint(row.Market), row.Code, row.Date, row.Time, formatFloat(row.Price), formatFloat(row.AvgPrice), fmt.Sprint(row.Volume), fmt.Sprint(row.OpenInterest)})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.minute", Started: started,
				View: fetchView{Data: page, Headers: []string{"market", "code", "date", "time", "price", "avg_price", "volume", "open_interest"}, Widths: []int{8, 12, 12, 8, 12, 12, 12, 14}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "time"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next}, Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&date, "date", "", "日期 YYYY-MM-DD（默认今天）")
	return cmd
}

func newFetchGlobalTickCmd(opts *fetchCommonOptions) *cobra.Command {
	var date string
	cmd := &cobra.Command{
		Use:   "tick <market:code> [market:code...]",
		Short: "获取扩展品种当日或历史分笔",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "code", "time", "price_raw", "volume", "position_change", "nature", "direction"); err != nil {
				return err
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			date, err = normalizeFetchDate(date)
			if err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			var rows []stocktdx.FetchExTrade
			var itemErrors []fetchItemError
			requests := 0
			truncated := false
			for _, input := range codes {
				target, parseErr := parseExTarget(input)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, n, cut, fetchErr := cli.Trades(target.Market, target.Code, date, opts.Offset, opts.Limit, opts.All)
				requests += n
				truncated = truncated || cut
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortExTrades(rows, opts.SortBy, opts.Order)
			viewRows := make([][]string, 0, len(rows))
			for _, row := range rows {
				viewRows = append(viewRows, []string{fmt.Sprint(row.Market), row.Code, row.Date, row.Time, fmt.Sprint(row.PriceRaw), fmt.Sprint(row.Volume), fmt.Sprint(row.PositionChange), row.Nature, fmt.Sprint(row.Direction)})
			}
			var next *int
			if truncated {
				n := opts.Offset + opts.Limit
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.tick", Started: started,
				View: fetchView{Data: rows, Headers: []string{"market", "code", "date", "time", "price_raw", "volume", "position_change", "nature", "direction"}, Widths: []int{8, 12, 12, 10, 14, 12, 16, 12, 10}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "time"), Order: opts.Order, SortScope: "returned_page", PaginationScope: "per_symbol_source", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next}, Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&date, "date", "", "日期 YYYY-MM-DD（默认今天）")
	return cmd
}

func newFetchGlobalRangeCmd(opts *fetchCommonOptions) *cobra.Command {
	var from, to string
	cmd := &cobra.Command{
		Use:   "range <market:code> [market:code...]",
		Short: "按日期区间获取扩展历史 K 线",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "market", "code", "datetime", "open", "high", "low", "close", "position", "volume", "settlement"); err != nil {
				return err
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if from == "" || to == "" {
				return fmt.Errorf("--from 和 --to 都必须提供")
			}
			if _, _, err := parseDateRange(from, to); err != nil {
				return err
			}
			cli, err := stocktdx.DialEx()
			if err != nil {
				return err
			}
			defer cli.Close()
			var rows []stocktdx.FetchExBar
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := parseExTarget(input)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, fetchErr := cli.Range(target.Market, target.Code, from, to)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortExBars(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "global.range", Started: started,
				View: fetchView{Data: page, Headers: exBarHeaders(), Widths: []int{8, 12, 8, 20, 12, 12, 12, 12, 12, 12, 12, 14}, Rows: exBarViewRows(page)},
				Meta: fetchMeta{Source: "tdx-exhq", Requests: requests, SortBy: defaultString(opts.SortBy, "datetime"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next}, Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&from, "from", "", "起始日期 YYYY-MM-DD")
	cmd.Flags().StringVar(&to, "to", "", "结束日期 YYYY-MM-DD")
	return cmd
}

func sortExQuotes(rows []stocktdx.FetchExQuote, field, order string) {
	field = defaultString(field, "market")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "price":
			return lessOrdered(rows[i].Price, rows[j].Price, order)
		case "total_volume":
			return lessOrdered(int64(rows[i].TotalVolume), int64(rows[j].TotalVolume), order)
		case "position":
			return lessOrdered(int64(rows[i].Position), int64(rows[j].Position), order)
		default:
			return lessOrdered(int(rows[i].Market), int(rows[j].Market), order)
		}
	})
}

func sortExQuoteList(rows []stocktdx.FetchExQuoteListItem, field, order string) {
	field = defaultString(field, "code")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "market":
			return lessOrdered(int(rows[i].Market), int(rows[j].Market), order)
		case "price":
			return lessOrdered(rows[i].Price, rows[j].Price, order)
		case "pre_close":
			return lessOrdered(rows[i].PreClose, rows[j].PreClose, order)
		case "volume":
			return lessOrdered(int64(rows[i].TotalVolume), int64(rows[j].TotalVolume), order)
		case "amount":
			return lessOrdered(rows[i].Amount, rows[j].Amount, order)
		case "position":
			return lessOrdered(int64(rows[i].Position), int64(rows[j].Position), order)
		default:
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		}
	})
}

func sortExBars(rows []stocktdx.FetchExBar, field, order string) {
	field = defaultString(field, "datetime")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "market":
			return lessOrdered(int(rows[i].Market), int(rows[j].Market), order)
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "open":
			return lessOrdered(rows[i].Open, rows[j].Open, order)
		case "high":
			return lessOrdered(rows[i].High, rows[j].High, order)
		case "low":
			return lessOrdered(rows[i].Low, rows[j].Low, order)
		case "close":
			return lessOrdered(rows[i].Close, rows[j].Close, order)
		case "position":
			return lessOrdered(int64(rows[i].Position), int64(rows[j].Position), order)
		case "volume":
			return lessOrdered(int64(rows[i].Volume), int64(rows[j].Volume), order)
		case "settlement":
			return lessOrdered(rows[i].Settlement, rows[j].Settlement, order)
		case "amount":
			return lessOrdered(rows[i].Amount, rows[j].Amount, order)
		default:
			return lessOrdered(rows[i].Datetime, rows[j].Datetime, order)
		}
	})
}

func sortExMinutes(rows []stocktdx.FetchExMinute, field, order string) {
	field = defaultString(field, "time")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "market":
			return lessOrdered(int(rows[i].Market), int(rows[j].Market), order)
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "price":
			return lessOrdered(rows[i].Price, rows[j].Price, order)
		case "avg_price":
			return lessOrdered(rows[i].AvgPrice, rows[j].AvgPrice, order)
		case "volume":
			return lessOrdered(int64(rows[i].Volume), int64(rows[j].Volume), order)
		case "open_interest":
			return lessOrdered(int64(rows[i].OpenInterest), int64(rows[j].OpenInterest), order)
		default:
			return lessOrdered(rows[i].Date+rows[i].Time, rows[j].Date+rows[j].Time, order)
		}
	})
}

func sortExTrades(rows []stocktdx.FetchExTrade, field, order string) {
	field = defaultString(field, "time")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "market":
			return lessOrdered(int(rows[i].Market), int(rows[j].Market), order)
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "price_raw":
			return lessOrdered(int64(rows[i].PriceRaw), int64(rows[j].PriceRaw), order)
		case "volume":
			return lessOrdered(int64(rows[i].Volume), int64(rows[j].Volume), order)
		case "position_change":
			return lessOrdered(int64(rows[i].PositionChange), int64(rows[j].PositionChange), order)
		case "nature":
			return lessOrdered(rows[i].Nature, rows[j].Nature, order)
		case "direction":
			return lessOrdered(rows[i].Direction, rows[j].Direction, order)
		default:
			return lessOrdered(rows[i].Date+rows[i].Time, rows[j].Date+rows[j].Time, order)
		}
	})
}

func exBarHeaders() []string {
	return []string{"market", "code", "freq", "datetime", "open", "high", "low", "close", "position", "volume", "settlement", "amount"}
}

func exBarViewRows(rows []stocktdx.FetchExBar) [][]string {
	out := make([][]string, 0, len(rows))
	for _, row := range rows {
		out = append(out, []string{fmt.Sprint(row.Market), row.Code, row.Freq, row.Datetime, formatFloat(row.Open), formatFloat(row.High), formatFloat(row.Low), formatFloat(row.Close), fmt.Sprint(row.Position), fmt.Sprint(row.Volume), formatFloat(row.Settlement), formatFloat(row.Amount)})
	}
	return out
}
