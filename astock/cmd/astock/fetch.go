package main

import (
	"crypto/sha256"
	"fmt"
	"os"
	"sort"
	"strings"
	"time"

	itdx "github.com/injoyai/tdx"
	"github.com/spf13/cobra"

	"github.com/huijiecai/stock/astock/internal/model"
	stocktdx "github.com/huijiecai/stock/astock/internal/tdx"
)

type fetchQuoteRow struct {
	Market string `json:"market"`
	Type   string `json:"type"`
	*model.Quote
}

func init() {
	rootCmd.AddCommand(newFetchCmd())
}

func newFetchCmd() *cobra.Command {
	opts := &fetchCommonOptions{}
	cmd := &cobra.Command{
		Use:   "fetch",
		Short: "直连数据源获取原始数据（不读写 ClickHouse）",
		Long: `fetch 只连接 TDX 标准行情/扩展行情服务，不读取 ClickHouse，也不做策略衍生。

默认输出表格；--json 输出带 schema/meta/errors 的稳定 envelope；--csv 输出平面记录。
批量请求部分失败时保留成功数据并以退出码 2 结束。`,
	}
	addFetchCommonFlags(cmd, opts)
	cmd.PersistentPreRunE = func(cmd *cobra.Command, args []string) error {
		if err := validateFetchCommon(*opts); err != nil {
			return err
		}
		_, err := resolveFetchFormat(cmd, *opts)
		return err
	}

	cmd.AddCommand(newFetchServerCmd(opts))
	cmd.AddCommand(newFetchSecurityCmd(opts, "security", ""))
	cmd.AddCommand(newFetchQuoteCmd(opts, "quote <code> [code...]", "stock"))
	cmd.AddCommand(newFetchMarketCmd(opts))
	cmd.AddCommand(newFetchKlineCmd(opts, "kline <code> [code...]", "stock"))
	cmd.AddCommand(newFetchMinuteCmd(opts, "minute <code> [code...]", "stock"))
	cmd.AddCommand(newFetchTickCmd(opts, "tick <code> [code...]", "stock"))
	cmd.AddCommand(newFetchAuctionCmd(opts))
	cmd.AddCommand(newFetchXDXRCmd(opts, "xdxr <code> [code...]", "stock"))
	cmd.AddCommand(newFetchFinanceCmd(opts))
	cmd.AddCommand(newFetchF10Cmd(opts))
	cmd.AddCommand(newFetchBlockCmd(opts))
	cmd.AddCommand(newFetchFundCmd(opts))
	cmd.AddCommand(newFetchGlobalCmd(opts))
	cmd.AddCommand(newFetchReportCmd(opts))
	return cmd
}

func newFetchServerCmd(opts *fetchCommonOptions) *cobra.Command {
	var protocolName string
	cmd := &cobra.Command{
		Use:   "server",
		Short: "列出内置 TDX 服务器",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "protocol", "address"); err != nil {
				return err
			}
			type row struct {
				Protocol string `json:"protocol"`
				Address  string `json:"address"`
			}
			var rows []row
			if protocolName == "hq" || protocolName == "all" {
				for _, host := range itdx.Hosts {
					if !strings.Contains(host, ":") {
						host += ":7709"
					}
					rows = append(rows, row{Protocol: "hq", Address: host})
				}
			}
			if protocolName == "exhq" || protocolName == "all" {
				for _, host := range itdx.ExHosts {
					if !strings.Contains(host, ":") {
						host += ":7727"
					}
					rows = append(rows, row{Protocol: "exhq", Address: host})
				}
			}
			sort.SliceStable(rows, func(i, j int) bool {
				if defaultString(opts.SortBy, "protocol") == "address" {
					return lessOrdered(rows[i].Address, rows[j].Address, opts.Order)
				}
				return lessOrdered(rows[i].Protocol+rows[i].Address, rows[j].Protocol+rows[j].Address, opts.Order)
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Protocol, row.Address})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "server", Started: started,
				View: fetchView{Data: page, Headers: []string{"protocol", "address"}, Widths: []int{10, 24}, Rows: viewRows},
				Meta: fetchMeta{Source: "astock-config", SortBy: defaultString(opts.SortBy, "protocol"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
			})
		},
	}
	cmd.Flags().StringVar(&protocolName, "protocol", "all", "服务器类型: hq/exhq/all")
	cmd.PreRunE = func(cmd *cobra.Command, args []string) error {
		if protocolName != "hq" && protocolName != "exhq" && protocolName != "all" {
			return fmt.Errorf("--protocol 必须是 hq、exhq 或 all")
		}
		if err := validateFetchCommon(*opts); err != nil {
			return err
		}
		_, err := resolveFetchFormat(cmd, *opts)
		return err
	}
	return cmd
}

func newFetchSecurityCmd(opts *fetchCommonOptions, use, fixedType string) *cobra.Command {
	var market, securityType string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取完整证券代码表（股票/指数/基金/债券/其他）",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if fixedType != "" {
				securityType = fixedType
			}
			if err := validateSecurityFilter(market, securityType); err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "market", "code", "type", "name", "last_price"); err != nil {
				return err
			}
			markets := []string{"sh", "sz", "bj"}
			if market != "all" {
				markets = []string{market}
			}
			tc := stocktdx.New()
			defer tc.Close()
			rows, requests, err := tc.FetchSecurities(markets)
			if err != nil {
				return err
			}
			if securityType != "all" {
				rows = filterSlice(rows, func(row stocktdx.FetchSecurity) bool { return row.Type == securityType })
			}
			sortFetchSecurities(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{
					row.Market, row.Code, row.Type, row.Name, fmt.Sprint(row.Multiple), fmt.Sprint(row.Decimal), formatFloat(row.LastPrice),
				})
			}
			source := "tdx-hq"
			if market == "bj" || market == "all" {
				source = "tdx-hq+bse-http"
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "security", Started: started,
				View: fetchView{Data: page, Headers: []string{"market", "code", "type", "name", "multiple", "decimal", "last_price"}, Widths: []int{8, 8, 8, 18, 10, 8, 12}, Rows: viewRows},
				Meta: fetchMeta{Source: source, Requests: requests, SortBy: defaultString(opts.SortBy, "code"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
			})
		},
	}
	cmd.Flags().StringVar(&market, "market", "all", "市场: sh/sz/bj/all")
	cmd.Flags().StringVar(&securityType, "type", "all", "证券类型: stock/index/fund/bond/other/all")
	return cmd
}

func validateSecurityFilter(market, securityType string) error {
	if market != "sh" && market != "sz" && market != "bj" && market != "all" {
		return fmt.Errorf("--market 必须是 sh、sz、bj 或 all")
	}
	if securityType != "stock" && securityType != "index" && securityType != "fund" && securityType != "bond" && securityType != "other" && securityType != "all" {
		return fmt.Errorf("--type 必须是 stock、index、fund、bond、other 或 all")
	}
	return nil
}

func sortFetchSecurities(rows []stocktdx.FetchSecurity, field, order string) {
	if field == "" {
		field = "code"
	}
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "market":
			return lessOrdered(rows[i].Market, rows[j].Market, order)
		case "type":
			return lessOrdered(rows[i].Type, rows[j].Type, order)
		case "name":
			return lessOrdered(rows[i].Name, rows[j].Name, order)
		case "last_price":
			return lessOrdered(rows[i].LastPrice, rows[j].LastPrice, order)
		default:
			return lessOrdered(rows[i].Market+rows[i].Code, rows[j].Market+rows[j].Code, order)
		}
	})
}

func newFetchQuoteCmd(opts *fetchCommonOptions, use, defaultType string) *cobra.Command {
	var kind, market string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取实时快照与五档盘口",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if kind == "" {
				kind = defaultType
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "price", "change_pct", "volume", "amount"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []fetchQuoteRow
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, kind, market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				var quotes []*model.Quote
				if target.Type == "index" || target.Type == "block" {
					quotes, err = tc.GetIndexQuotes([]string{target.Code})
				} else {
					quotes, err = tc.GetQuotes([]string{target.Prefixed()})
				}
				requests++
				if err != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: err.Error()})
					continue
				}
				if len(quotes) == 0 {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: "TDX 返回空报价"})
					continue
				}
				quotes[0].Code = target.Code
				rows = append(rows, fetchQuoteRow{Market: target.Market, Type: target.Type, Quote: quotes[0]})
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "code") {
				case "market":
					return lessOrdered(rows[i].Market, rows[j].Market, opts.Order)
				case "price":
					return lessOrdered(rows[i].Price, rows[j].Price, opts.Order)
				case "change_pct":
					return lessOrdered(rows[i].ChangePct, rows[j].ChangePct, opts.Order)
				case "volume":
					return lessOrdered(rows[i].Volume, rows[j].Volume, opts.Order)
				case "amount":
					return lessOrdered(rows[i].Amount, rows[j].Amount, opts.Order)
				default:
					return lessOrdered(rows[i].Market+rows[i].Code, rows[j].Market+rows[j].Code, opts.Order)
				}
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Type, formatFloat(row.Price), formatFloat(row.PreClose), formatFloat(row.ChangePct), formatFloat(row.Open), formatFloat(row.High), formatFloat(row.Low), fmt.Sprint(row.Volume), row.VolumeUnit, formatFloat(row.Amount), row.AsOf})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "quote", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "type", "price", "pre_close", "change_pct", "open", "high", "low", "volume", "volume_unit", "amount", "as_of"}, Widths: []int{8, 8, 8, 10, 10, 12, 10, 10, 10, 12, 12, 14, 26}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "code"), Order: opts.Order, SortScope: "requested", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&kind, "type", defaultType, "标的类型: stock/index/block/fund/bond")
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	return cmd
}

func newFetchMarketCmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{Use: "market", Short: "全市场服务端排行"}
	var market string
	rank := &cobra.Command{
		Use:   "rank",
		Short: "使用 TDX 0x054B 服务端排序接口",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "code", "price", "volume", "amount", "change", "amplitude", "pe", "entrust-ratio", "inout-ratio", "locked-ratio", "locked-amount", "open-amount", "volume-ratio", "turnover", "float-cap", "total-cap", "strength", "speed", "activity", "short-turnover", "volume-speed", "main-net-amount", "amount-2m"); err != nil {
				return err
			}
			sortBy := defaultString(opts.SortBy, "change")
			if opts.All {
				return fmt.Errorf("market rank 是服务端分页接口，不支持 --all；请按 next_offset 翻页")
			}
			tc := stocktdx.New()
			defer tc.Close()
			rows, err := tc.GetMarketRank(stocktdx.MarketRankRequest{Market: market, Sort: sortBy, Order: opts.Order, Offset: opts.Offset, Limit: opts.Limit})
			if err != nil {
				return err
			}
			viewRows := make([][]string, 0, len(rows))
			for _, row := range rows {
				viewRows = append(viewRows, []string{row.Market, row.Code, formatFloat(row.Price), formatFloat(row.PreClose), formatFloat(row.ChangePct), formatFloat(row.AmplitudePct), fmt.Sprint(row.Volume), formatFloat(row.Amount), formatFloat(row.RiseSpeed)})
			}
			truncated := len(rows) == opts.Limit
			var next *int
			if truncated {
				n := opts.Offset + len(rows)
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "market.rank", Started: started,
				View: fetchView{Data: rows, Headers: []string{"market", "code", "price", "pre_close", "change_pct", "amplitude_pct", "volume", "amount", "rise_speed"}, Widths: []int{8, 8, 10, 10, 12, 14, 12, 14, 12}, Rows: viewRows},
				Meta: fetchMeta{Source: "tdx-hq", Requests: 1, SortBy: sortBy, Order: opts.Order, SortScope: "source", PaginationScope: "source", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
			})
		},
	}
	rank.Flags().StringVar(&market, "market", "all", "市场: sh/sz/bj/all")
	cmd.AddCommand(rank)
	return cmd
}

func newFetchKlineCmd(opts *fetchCommonOptions, use, defaultType string) *cobra.Command {
	var kind, market, freq, from, to, adjust string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取 K 线（完整频率与源端分页）",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if _, err := stocktdx.KlineCategory(freq); err != nil {
				return err
			}
			if adjust != "none" && adjust != "qfq" && adjust != "hfq" {
				return fmt.Errorf("--adjust 必须是 none、qfq 或 hfq")
			}
			fromDate, toDate, err := parseDateRange(from, to)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "datetime", "open", "high", "low", "close", "volume", "amount"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchBar
			var itemErrors []fetchItemError
			requests := 0
			truncated := false
			dateFiltered := from != "" || to != ""
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, kind, market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				if adjust != "none" && (target.Type == "index" || target.Type == "block") {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: "指数和板块不适用复权"})
					continue
				}
				sourceOffset, sourceAll := opts.Offset, opts.All
				if dateFiltered {
					sourceOffset, sourceAll = 0, true
				}
				bars, n, cut, fetchErr := tc.FetchKlines(target, freq, sourceOffset, opts.Limit, sourceAll)
				requests += n
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				if adjust != "none" && len(bars) > 0 {
					actions, actionErr := tc.FetchCorporateActions(target)
					requests++
					if actionErr != nil {
						itemErrors = append(itemErrors, fetchItemError{Target: input, Message: "复权数据: " + actionErr.Error()})
						continue
					}
					adjustFetchBars(bars, actions, adjust)
				}
				bars = filterBarsByDate(bars, fromDate, toDate)
				rows = append(rows, bars...)
				truncated = truncated || cut
			}
			sortFetchBars(rows, opts.SortBy, opts.Order)
			paginationScope := "per_symbol_source"
			if dateFiltered {
				paginationScope = "global"
				rows, truncated, _ = fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			}
			viewRows := make([][]string, 0, len(rows))
			for _, row := range rows {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Type, row.Freq, row.Datetime, formatFloat(row.Open), formatFloat(row.High), formatFloat(row.Low), formatFloat(row.Close), formatFloat(row.PreClose), fmt.Sprint(row.Volume), row.VolumeUnit, formatFloat(row.Amount)})
			}
			var next *int
			if truncated {
				n := opts.Offset + opts.Limit
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "kline", Started: started,
				View:   fetchView{Data: rows, Headers: []string{"market", "code", "type", "freq", "datetime", "open", "high", "low", "close", "pre_close", "volume", "volume_unit", "amount"}, Widths: []int{8, 8, 8, 8, 20, 10, 10, 10, 10, 10, 12, 12, 14}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "datetime"), Order: opts.Order, SortScope: "returned_page", PaginationScope: paginationScope, Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&kind, "type", defaultType, "标的类型: stock/index/block/fund/bond")
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	cmd.Flags().StringVar(&freq, "freq", "day", "频率: 1m/5m/15m/30m/60m/day/week/month/quarter/year")
	cmd.Flags().StringVar(&from, "from", "", "起始日期 YYYY-MM-DD（会拉取完整可用序列再过滤）")
	cmd.Flags().StringVar(&to, "to", "", "结束日期 YYYY-MM-DD（含）")
	cmd.Flags().StringVar(&adjust, "adjust", "none", "复权: none/qfq/hfq")
	return cmd
}

func newFetchMinuteCmd(opts *fetchCommonOptions, use, defaultType string) *cobra.Command {
	var kind, market, date string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取当日或历史分时",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			date, err = normalizeFetchDate(date)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "time", "price", "volume"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchMinute
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, kind, market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, fetchErr := tc.FetchMinutes(target, date)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortFetchMinutes(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Type, row.Date, row.Time, formatFloat(row.Price), fmt.Sprint(row.Volume), row.VolumeUnit})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "minute", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "type", "date", "time", "price", "volume", "volume_unit"}, Widths: []int{8, 8, 8, 12, 8, 10, 12, 12}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "time"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&kind, "type", defaultType, "标的类型: stock/index/block/fund/bond")
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	cmd.Flags().StringVar(&date, "date", "", "日期 YYYY-MM-DD（默认今天）")
	return cmd
}

func newFetchTickCmd(opts *fetchCommonOptions, use, defaultType string) *cobra.Command {
	var kind, market, date string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取当日或历史分笔成交",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			date, err = normalizeFetchDate(date)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "time", "price", "volume", "amount", "side"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchTrade
			var itemErrors []fetchItemError
			requests := 0
			truncated := false
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, kind, market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, n, cut, fetchErr := tc.FetchTrades(target, date, opts.Offset, opts.Limit, opts.All)
				requests += n
				truncated = truncated || cut
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortFetchTrades(rows, opts.SortBy, opts.Order)
			viewRows := make([][]string, 0, len(rows))
			for _, row := range rows {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Date, row.Time, formatFloat(row.Price), fmt.Sprint(row.Volume), row.VolumeUnit, formatFloat(row.Amount), row.Side, fmt.Sprint(row.OrderCount)})
			}
			var next *int
			if truncated {
				n := opts.Offset + opts.Limit
				next = &n
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "tick", Started: started,
				View:   fetchView{Data: rows, Headers: []string{"market", "code", "date", "time", "price", "volume", "volume_unit", "amount", "side", "orders"}, Widths: []int{8, 8, 12, 8, 10, 12, 12, 14, 8, 8}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "time"), Order: opts.Order, SortScope: "returned_page", PaginationScope: "per_symbol_source", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&kind, "type", defaultType, "标的类型: stock/fund/bond")
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	cmd.Flags().StringVar(&date, "date", "", "日期 YYYY-MM-DD（默认今天）")
	return cmd
}

func newFetchAuctionCmd(opts *fetchCommonOptions) *cobra.Command {
	var market string
	cmd := &cobra.Command{
		Use:   "auction <code> [code...]",
		Short: "获取集合竞价明细",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "code", "market", "time", "price", "matched", "unmatched", "side"); err != nil {
				return err
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchAuction
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, "stock", market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, fetchErr := tc.FetchAuction(target)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "time") {
				case "code":
					return lessOrdered(rows[i].Code, rows[j].Code, opts.Order)
				case "market":
					return lessOrdered(rows[i].Market, rows[j].Market, opts.Order)
				case "price":
					return lessOrdered(rows[i].Price, rows[j].Price, opts.Order)
				case "matched":
					return lessOrdered(rows[i].Matched, rows[j].Matched, opts.Order)
				case "unmatched":
					return lessOrdered(rows[i].Unmatched, rows[j].Unmatched, opts.Order)
				case "side":
					return lessOrdered(rows[i].Side, rows[j].Side, opts.Order)
				default:
					return lessOrdered(rows[i].Time, rows[j].Time, opts.Order)
				}
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Time, formatFloat(row.Price), fmt.Sprint(row.Matched), fmt.Sprint(row.Unmatched), row.Side})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "auction", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "time", "price", "matched", "unmatched", "side"}, Widths: []int{8, 8, 10, 10, 12, 12, 8}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "time"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	return cmd
}

func newFetchXDXRCmd(opts *fetchCommonOptions, use, defaultType string) *cobra.Command {
	var market, kind string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取全部股本变动/除权除息类别（GBBQ）",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "code", "market", "date", "category", "category_name", "c1", "c2", "c3", "c4"); err != nil {
				return err
			}
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchCorporateAction
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, kind, market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, fetchErr := tc.FetchCorporateActions(target)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "date") {
				case "code":
					return lessOrdered(rows[i].Code, rows[j].Code, opts.Order)
				case "market":
					return lessOrdered(rows[i].Market, rows[j].Market, opts.Order)
				case "category":
					return lessOrdered(rows[i].Category, rows[j].Category, opts.Order)
				case "category_name":
					return lessOrdered(rows[i].CategoryName, rows[j].CategoryName, opts.Order)
				case "c1":
					return lessOrdered(rows[i].C1, rows[j].C1, opts.Order)
				case "c2":
					return lessOrdered(rows[i].C2, rows[j].C2, opts.Order)
				case "c3":
					return lessOrdered(rows[i].C3, rows[j].C3, opts.Order)
				case "c4":
					return lessOrdered(rows[i].C4, rows[j].C4, opts.Order)
				default:
					return lessOrdered(rows[i].Date, rows[j].Date, opts.Order)
				}
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Date, fmt.Sprint(row.Category), row.CategoryName, formatFloat(row.C1), formatFloat(row.C2), formatFloat(row.C3), formatFloat(row.C4)})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "xdxr", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "date", "category", "category_name", "c1", "c2", "c3", "c4"}, Widths: []int{8, 8, 12, 10, 28, 10, 10, 10, 10}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "date"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&kind, "type", defaultType, "标的类型: stock/fund/bond")
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	return cmd
}

func newFetchReportCmd(opts *fetchCommonOptions) *cobra.Command {
	var output string
	var force bool
	cmd := &cobra.Command{
		Use:   "report <remote-file>",
		Short: "下载 TDX report-file 原始文件",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if output == "" {
				return fmt.Errorf("必须通过 --output 指定保存路径")
			}
			if !force {
				if _, err := os.Stat(output); err == nil {
					return fmt.Errorf("文件已存在: %s（使用 --force 覆盖）", output)
				} else if !os.IsNotExist(err) {
					return err
				}
			}
			started := time.Now()
			tc := stocktdx.New()
			defer tc.Close()
			data, err := tc.FetchReportFile(args[0])
			if err != nil {
				return err
			}
			mode := os.O_WRONLY | os.O_CREATE
			if force {
				mode |= os.O_TRUNC
			} else {
				mode |= os.O_EXCL
			}
			f, err := os.OpenFile(output, mode, 0o644)
			if err != nil {
				return err
			}
			if _, err = f.Write(data); err != nil {
				_ = f.Close()
				return err
			}
			if err = f.Close(); err != nil {
				return err
			}
			type reportResult struct {
				RemoteFile string `json:"remote_file"`
				Output     string `json:"output"`
				Bytes      int    `json:"bytes"`
				SHA256     string `json:"sha256"`
			}
			result := reportResult{RemoteFile: args[0], Output: output, Bytes: len(data), SHA256: fmt.Sprintf("%x", sha256.Sum256(data))}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "report", Started: started,
				View: fetchView{Data: []reportResult{result}, Headers: []string{"remote_file", "output", "bytes", "sha256"}, Widths: []int{20, 32, 12, 64}, Rows: [][]string{{result.RemoteFile, result.Output, fmt.Sprint(result.Bytes), result.SHA256}}},
				Meta: fetchMeta{Source: "tdx-hq", Requests: 1},
			})
		},
	}
	cmd.Flags().StringVarP(&output, "output", "o", "", "本地输出文件")
	cmd.Flags().BoolVar(&force, "force", false, "覆盖已存在文件")
	return cmd
}

func filterSlice[T any](rows []T, keep func(T) bool) []T {
	out := rows[:0]
	for _, row := range rows {
		if keep(row) {
			out = append(out, row)
		}
	}
	return out
}

func defaultString(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}
