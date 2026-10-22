package main

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/spf13/cobra"

	stocktdx "github.com/huijiecai/stock/astock/internal/tdx"
)

func newFetchFinanceCmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{Use: "finance", Short: "财务与基本面快照"}
	cmd.AddCommand(newFetchFinanceSnapshotCmd(opts, "snapshot <code> [code...]", "stock"))
	return cmd
}

func newFetchFinanceSnapshotCmd(opts *fetchCommonOptions, use, defaultType string) *cobra.Command {
	var market, kind string
	cmd := &cobra.Command{
		Use:   use,
		Short: "获取 TDX 当前财务快照的全部字段",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "updated_date", "revenue", "net_profit", "total_assets", "total_shares"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchFinance
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, kind, market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				row, fetchErr := tc.FetchFinanceSnapshot(target)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				if row != nil {
					rows = append(rows, *row)
				}
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "code") {
				case "market":
					return lessOrdered(rows[i].Market, rows[j].Market, opts.Order)
				case "updated_date":
					return lessOrdered(int(rows[i].UpdatedDate), int(rows[j].UpdatedDate), opts.Order)
				case "revenue":
					return lessOrdered(rows[i].Revenue, rows[j].Revenue, opts.Order)
				case "net_profit":
					return lessOrdered(rows[i].NetProfit, rows[j].NetProfit, opts.Order)
				case "total_assets":
					return lessOrdered(rows[i].TotalAssets, rows[j].TotalAssets, opts.Order)
				case "total_shares":
					return lessOrdered(rows[i].TotalShares, rows[j].TotalShares, opts.Order)
				default:
					return lessOrdered(rows[i].Market+rows[i].Code, rows[j].Market+rows[j].Code, opts.Order)
				}
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{
					row.Market, row.Code, formatTDXDate(row.UpdatedDate), formatTDXDate(row.IPODate),
					formatFloat(row.Revenue), formatFloat(row.NetProfit), formatFloat(row.TotalAssets),
					formatFloat(row.NetAssets), formatFloat(row.TotalShares), formatFloat(row.FloatShares),
				})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "finance.snapshot", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "updated", "ipo_date", "revenue", "net_profit", "total_assets", "net_assets", "total_shares", "float_shares"}, Widths: []int{8, 8, 12, 12, 16, 16, 16, 16, 16, 16}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "code"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&kind, "type", defaultType, "标的类型: stock/fund/bond")
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	return cmd
}

func formatTDXDate(value uint32) string {
	if value == 0 {
		return ""
	}
	s := fmt.Sprintf("%08d", value)
	return s[:4] + "-" + s[4:6] + "-" + s[6:]
}

func newFetchF10Cmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{Use: "f10", Short: "F10 分类与原文"}
	cmd.AddCommand(newFetchF10CategoriesCmd(opts))
	cmd.AddCommand(newFetchF10ContentCmd(opts))
	cmd.AddCommand(newFetchF10AllCmd(opts))
	return cmd
}

func newFetchF10CategoriesCmd(opts *fetchCommonOptions) *cobra.Command {
	var market string
	cmd := &cobra.Command{
		Use:   "categories <code> [code...]",
		Short: "获取 F10 分类目录",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "name", "filename", "start", "length"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchF10Category
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, "stock", market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				got, fetchErr := tc.FetchF10Categories(target)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				rows = append(rows, got...)
			}
			sortF10Categories(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Name, row.Filename, fmt.Sprint(row.Start), fmt.Sprint(row.Length)})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "f10.categories", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "name", "filename", "start", "length"}, Widths: []int{8, 8, 20, 18, 12, 12}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "name"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	return cmd
}

func newFetchF10ContentCmd(opts *fetchCommonOptions) *cobra.Command {
	var market, name, filename string
	var start, length uint32
	cmd := &cobra.Command{
		Use:   "content <code>",
		Short: "按分类名或文件偏移获取一段 F10 原文",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			target, err := stocktdx.ParseStandardCode(args[0], "stock", market)
			if err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			category := stocktdx.FetchF10Category{Market: target.Market, Code: target.Code, Name: name, Filename: filename, Start: start, Length: length}
			requests := 0
			if filename == "" {
				if name == "" {
					return fmt.Errorf("必须提供 --name，或同时提供 --filename/--start/--length")
				}
				categories, fetchErr := tc.FetchF10Categories(target)
				requests++
				if fetchErr != nil {
					return fetchErr
				}
				matches := filterSlice(categories, func(row stocktdx.FetchF10Category) bool { return strings.Contains(row.Name, name) })
				if len(matches) == 0 {
					return fmt.Errorf("未找到包含 %q 的 F10 分类", name)
				}
				if len(matches) > 1 {
					names := make([]string, len(matches))
					for i, row := range matches {
						names[i] = row.Name
					}
					return fmt.Errorf("分类名不唯一: %s", strings.Join(names, ", "))
				}
				category = matches[0]
			} else if length == 0 {
				return fmt.Errorf("使用 --filename 时 --length 必须大于 0")
			}
			row, err := tc.FetchF10Content(target, category)
			requests++
			if err != nil {
				return err
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "f10.content", Started: started,
				View: fetchView{Data: []*stocktdx.FetchF10Content{row}, Headers: []string{"market", "code", "name", "filename", "start", "length", "content"}, Widths: []int{8, 8, 18, 18, 10, 10, 60}, Rows: [][]string{{row.Market, row.Code, row.Name, row.Filename, fmt.Sprint(row.Start), fmt.Sprint(row.Length), row.Content}}},
				Meta: fetchMeta{Source: "tdx-hq", Requests: requests},
			})
		},
	}
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	cmd.Flags().StringVar(&name, "name", "", "F10 分类名（支持唯一的子串匹配）")
	cmd.Flags().StringVar(&filename, "filename", "", "TDX F10 文件名")
	cmd.Flags().Uint32Var(&start, "start", 0, "文件偏移")
	cmd.Flags().Uint32Var(&length, "length", 0, "读取长度")
	return cmd
}

func newFetchF10AllCmd(opts *fetchCommonOptions) *cobra.Command {
	var market string
	cmd := &cobra.Command{
		Use:   "all <code> [code...]",
		Short: "获取全部 F10 分类及原文",
		Args:  cobra.ArbitraryArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			codes, err := collectFetchCodes(cmd, args, opts.CodesFile)
			if err != nil {
				return err
			}
			if err := validateSort(opts.SortBy, "code", "market", "name", "filename", "start", "length"); err != nil {
				return err
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchF10Content
			var itemErrors []fetchItemError
			requests := 0
			for _, input := range codes {
				target, parseErr := stocktdx.ParseStandardCode(input, "stock", market)
				if parseErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: parseErr.Error()})
					continue
				}
				categories, fetchErr := tc.FetchF10Categories(target)
				requests++
				if fetchErr != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: input, Message: fetchErr.Error()})
					continue
				}
				for _, category := range categories {
					row, contentErr := tc.FetchF10Content(target, category)
					requests++
					if contentErr != nil {
						itemErrors = append(itemErrors, fetchItemError{Target: input + "/" + category.Name, Message: contentErr.Error()})
						continue
					}
					rows = append(rows, *row)
				}
			}
			sortF10Contents(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Market, row.Code, row.Name, row.Filename, fmt.Sprint(row.Start), fmt.Sprint(row.Length), row.Content})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "f10.all", Started: started,
				View:   fetchView{Data: page, Headers: []string{"market", "code", "name", "filename", "start", "length", "content"}, Widths: []int{8, 8, 18, 18, 10, 10, 60}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "name"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&market, "market", "", "强制市场: sh/sz/bj")
	return cmd
}

func sortF10Categories(rows []stocktdx.FetchF10Category, field, order string) {
	field = defaultString(field, "name")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "market":
			return lessOrdered(rows[i].Market, rows[j].Market, order)
		case "filename":
			return lessOrdered(rows[i].Filename, rows[j].Filename, order)
		case "start":
			return lessOrdered(int(rows[i].Start), int(rows[j].Start), order)
		case "length":
			return lessOrdered(int(rows[i].Length), int(rows[j].Length), order)
		default:
			return lessOrdered(rows[i].Name, rows[j].Name, order)
		}
	})
}

func sortF10Contents(rows []stocktdx.FetchF10Content, field, order string) {
	field = defaultString(field, "name")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "market":
			return lessOrdered(rows[i].Market, rows[j].Market, order)
		case "filename":
			return lessOrdered(rows[i].Filename, rows[j].Filename, order)
		case "start":
			return lessOrdered(int(rows[i].Start), int(rows[j].Start), order)
		case "length":
			return lessOrdered(int(rows[i].Length), int(rows[j].Length), order)
		default:
			return lessOrdered(rows[i].Name, rows[j].Name, order)
		}
	})
}
