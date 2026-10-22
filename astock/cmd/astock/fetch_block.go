package main

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/spf13/cobra"

	stocktdx "github.com/huijiecai/stock/astock/internal/tdx"
)

func newFetchBlockCmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{Use: "block", Short: "TDX 板块清单与成分"}
	cmd.AddCommand(newFetchBlockListCmd(opts))
	cmd.AddCommand(newFetchBlockMembersCmd(opts))
	return cmd
}

func newFetchBlockListCmd(opts *fetchCommonOptions) *cobra.Command {
	var file string
	cmd := &cobra.Command{
		Use:   "list",
		Short: "获取概念/风格/指数/行业板块清单",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "code", "name", "type", "member_count"); err != nil {
				return err
			}
			files := []string{file}
			if file == "all" {
				files = []string{"concept", "style", "index", "industry", "general"}
			}
			tc := stocktdx.New()
			defer tc.Close()
			var rows []stocktdx.FetchBlock
			var itemErrors []fetchItemError
			requests := 0
			for _, name := range files {
				got, err := tc.FetchBlocks(name)
				requests += 2 // block data + index mapping config
				if err != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: name, Message: err.Error()})
					continue
				}
				for i := range got {
					got[i].Members = nil
				}
				rows = append(rows, got...)
			}
			sortFetchBlocks(rows, opts.SortBy, opts.Order)
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.Type, row.Code, row.Name, fmt.Sprint(row.MemberCount), row.File})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "block.list", Started: started,
				View:   fetchView{Data: page, Headers: []string{"type", "code", "name", "member_count", "file"}, Widths: []int{10, 8, 20, 14, 18}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "code"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&file, "file", "all", "板块文件: concept/style/index/industry/general/all")
	return cmd
}

func newFetchBlockMembersCmd(opts *fetchCommonOptions) *cobra.Command {
	var file string
	type memberRow struct {
		BlockType string `json:"block_type"`
		BlockCode string `json:"block_code"`
		BlockName string `json:"block_name"`
		Market    string `json:"market"`
		Code      string `json:"code"`
	}
	cmd := &cobra.Command{
		Use:   "members <block-code-or-name> [block...]",
		Short: "获取一个或多个板块的成分代码",
		Args:  cobra.MinimumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			started := time.Now()
			if err := validateSort(opts.SortBy, "block_type", "block_code", "block_name", "market", "code"); err != nil {
				return err
			}
			files := []string{file}
			if file == "all" {
				files = []string{"concept", "style", "index", "industry", "general"}
			}
			tc := stocktdx.New()
			defer tc.Close()
			var blocks []stocktdx.FetchBlock
			var itemErrors []fetchItemError
			requests := 0
			for _, name := range files {
				got, err := tc.FetchBlocks(name)
				requests += 2
				if err != nil {
					itemErrors = append(itemErrors, fetchItemError{Target: name, Message: err.Error()})
					continue
				}
				blocks = append(blocks, got...)
			}
			var rows []memberRow
			for _, query := range args {
				matched := false
				for _, block := range blocks {
					if block.Code != query && block.Name != query {
						continue
					}
					matched = true
					for _, member := range block.Members {
						market, code := "", member
						if len(member) == 8 {
							market, code = member[:2], member[2:]
						}
						rows = append(rows, memberRow{BlockType: block.Type, BlockCode: block.Code, BlockName: block.Name, Market: market, Code: code})
					}
				}
				if !matched {
					itemErrors = append(itemErrors, fetchItemError{Target: query, Message: "未找到板块"})
				}
			}
			sort.SliceStable(rows, func(i, j int) bool {
				switch defaultString(opts.SortBy, "block_code") {
				case "block_type":
					return lessOrdered(rows[i].BlockType, rows[j].BlockType, opts.Order)
				case "block_name":
					return lessOrdered(rows[i].BlockName, rows[j].BlockName, opts.Order)
				case "market":
					return lessOrdered(rows[i].Market, rows[j].Market, opts.Order)
				case "code":
					return lessOrdered(rows[i].Code, rows[j].Code, opts.Order)
				default:
					return lessOrdered(rows[i].BlockCode+rows[i].Market+rows[i].Code, rows[j].BlockCode+rows[j].Market+rows[j].Code, opts.Order)
				}
			})
			page, truncated, next := fetchPage(rows, opts.Offset, opts.Limit, opts.All)
			viewRows := make([][]string, 0, len(page))
			for _, row := range page {
				viewRows = append(viewRows, []string{row.BlockType, row.BlockCode, row.BlockName, row.Market, row.Code})
			}
			return renderFetch(cmd, *opts, fetchOutput{
				Schema: "block.members", Started: started,
				View:   fetchView{Data: page, Headers: []string{"block_type", "block_code", "block_name", "market", "code"}, Widths: []int{12, 12, 20, 8, 8}, Rows: viewRows},
				Meta:   fetchMeta{Source: "tdx-hq", Requests: requests, SortBy: defaultString(opts.SortBy, "block_code"), Order: opts.Order, SortScope: "global", PaginationScope: "global", Offset: opts.Offset, Limit: opts.Limit, Truncated: truncated, NextOffset: next},
				Errors: itemErrors,
			})
		},
	}
	cmd.Flags().StringVar(&file, "file", "all", "搜索文件: concept/style/index/industry/general/all")
	return cmd
}

func sortFetchBlocks(rows []stocktdx.FetchBlock, field, order string) {
	field = defaultString(field, "code")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "name":
			return lessOrdered(rows[i].Name, rows[j].Name, order)
		case "type":
			return lessOrdered(rows[i].Type, rows[j].Type, order)
		case "member_count":
			return lessOrdered(rows[i].MemberCount, rows[j].MemberCount, order)
		default:
			return lessOrdered(strings.ToLower(rows[i].Code), strings.ToLower(rows[j].Code), order)
		}
	})
}

func newFetchFundCmd(opts *fetchCommonOptions) *cobra.Command {
	cmd := &cobra.Command{
		Use:   "fund",
		Short: "基金快捷命令（与标准行情协议同源）",
		Long:  "基金使用 TDX 标准行情协议；这些子命令等价于对应 fetch 命令加 --type fund。",
	}
	cmd.AddCommand(newFetchSecurityCmd(opts, "list", "fund"))
	cmd.AddCommand(newFetchQuoteCmd(opts, "quote <code> [code...]", "fund"))
	cmd.AddCommand(newFetchKlineCmd(opts, "kline <code> [code...]", "fund"))
	cmd.AddCommand(newFetchMinuteCmd(opts, "minute <code> [code...]", "fund"))
	cmd.AddCommand(newFetchTickCmd(opts, "tick <code> [code...]", "fund"))
	cmd.AddCommand(newFetchFinanceSnapshotCmd(opts, "finance <code> [code...]", "fund"))
	cmd.AddCommand(newFetchXDXRCmd(opts, "xdxr <code> [code...]", "fund"))
	return cmd
}
