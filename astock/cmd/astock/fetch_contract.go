package main

import (
	"bufio"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"
)

const fetchSchemaPrefix = "astock.fetch."

var fetchShanghaiLocation = time.FixedZone("Asia/Shanghai", 8*60*60)

type fetchCommonOptions struct {
	Format    string
	CSV       bool
	Table     bool
	CodesFile string
	SortBy    string
	Order     string
	Offset    int
	Limit     int
	All       bool
}

type fetchEnvelope struct {
	Schema string           `json:"schema"`
	Data   any              `json:"data"`
	Meta   fetchMeta        `json:"meta"`
	Errors []fetchItemError `json:"errors"`
}

type fetchMeta struct {
	Source          string `json:"source"`
	FetchedAt       string `json:"fetched_at"`
	ElapsedMS       int64  `json:"elapsed_ms"`
	Requests        int    `json:"requests"`
	Count           int    `json:"count"`
	SortBy          string `json:"sort_by,omitempty"`
	Order           string `json:"order,omitempty"`
	SortScope       string `json:"sort_scope,omitempty"`
	PaginationScope string `json:"pagination_scope,omitempty"`
	Offset          int    `json:"offset,omitempty"`
	Limit           int    `json:"limit,omitempty"`
	Partial         bool   `json:"partial"`
	Truncated       bool   `json:"truncated"`
	NextOffset      *int   `json:"next_offset,omitempty"`
}

type fetchItemError struct {
	Target  string `json:"target,omitempty"`
	Message string `json:"message"`
}

type fetchView struct {
	Data    any
	Headers []string
	Widths  []int
	Rows    [][]string
}

type fetchOutput struct {
	Schema  string
	View    fetchView
	Meta    fetchMeta
	Errors  []fetchItemError
	Started time.Time
}

func addFetchCommonFlags(cmd *cobra.Command, opts *fetchCommonOptions) {
	flags := cmd.PersistentFlags()
	flags.StringVar(&opts.Format, "format", "", "输出格式: table/json/csv")
	flags.BoolVar(&opts.CSV, "csv", false, "输出 CSV（等价于 --format csv）")
	flags.BoolVar(&opts.Table, "table", false, "输出表格（等价于 --format table）")
	flags.StringVar(&opts.CodesFile, "codes-file", "", "从文件读取代码；- 表示 stdin")
	flags.StringVar(&opts.SortBy, "sort-by", "", "排序字段（各子命令支持字段见帮助）")
	flags.StringVar(&opts.Order, "order", "asc", "排序方向: asc/desc")
	flags.IntVar(&opts.Offset, "offset", 0, "从第 N 条开始")
	flags.IntVar(&opts.Limit, "limit", 100, "最多返回 N 条（必须大于 0；--all 忽略此项）")
	flags.BoolVar(&opts.All, "all", false, "拉取全部可用数据")
}

func resolveFetchFormat(cmd *cobra.Command, opts fetchCommonOptions) (string, error) {
	formats := make([]string, 0, 4)
	if opts.Format != "" {
		formats = append(formats, strings.ToLower(opts.Format))
	}
	if opts.CSV {
		formats = append(formats, "csv")
	}
	if opts.Table {
		formats = append(formats, "table")
	}
	if isJSON(cmd) {
		formats = append(formats, "json")
	}
	formats = slices.Compact(formats)
	if len(formats) > 1 {
		return "", fmt.Errorf("输出格式冲突: %s", strings.Join(formats, ", "))
	}
	if len(formats) == 0 {
		return "table", nil
	}
	switch formats[0] {
	case "table", "json", "csv":
		return formats[0], nil
	default:
		return "", fmt.Errorf("--format 必须是 table、json 或 csv")
	}
}

func validateFetchCommon(opts fetchCommonOptions) error {
	if opts.Offset < 0 {
		return fmt.Errorf("--offset 不能小于 0")
	}
	if !opts.All && opts.Limit < 1 {
		return fmt.Errorf("未使用 --all 时，--limit 必须大于 0")
	}
	if opts.Order != "asc" && opts.Order != "desc" {
		return fmt.Errorf("--order 必须是 asc 或 desc")
	}
	return nil
}

func collectFetchCodes(cmd *cobra.Command, args []string, filename string) ([]string, error) {
	split := func(value string) []string {
		return strings.FieldsFunc(value, func(r rune) bool {
			return r == ',' || r == ';' || r == '\t' || r == ' '
		})
	}
	var values []string
	for _, arg := range args {
		values = append(values, split(arg)...)
	}
	if filename != "" {
		var (
			r   io.Reader
			f   io.ReadCloser
			err error
		)
		if filename == "-" {
			r = cmd.InOrStdin()
		} else {
			f, err = openRead(filename)
			if err != nil {
				return nil, fmt.Errorf("读取代码文件: %w", err)
			}
			defer f.Close()
			r = f
		}
		scanner := bufio.NewScanner(r)
		for scanner.Scan() {
			line := scanner.Text()
			if i := strings.IndexByte(line, '#'); i >= 0 {
				line = line[:i]
			}
			values = append(values, split(line)...)
		}
		if err := scanner.Err(); err != nil {
			return nil, fmt.Errorf("读取代码文件: %w", err)
		}
	}

	seen := make(map[string]struct{}, len(values))
	out := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		key := strings.ToLower(value)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, value)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("至少提供一个代码参数或 --codes-file")
	}
	return out, nil
}

// openRead is a variable so code-file behavior can be isolated in tests.
var openRead = func(name string) (io.ReadCloser, error) { return openFile(name) }

func renderFetch(cmd *cobra.Command, opts fetchCommonOptions, output fetchOutput) error {
	format, err := resolveFetchFormat(cmd, opts)
	if err != nil {
		return err
	}
	if output.Started.IsZero() {
		output.Started = time.Now()
	}
	output.Meta.FetchedAt = time.Now().In(fetchShanghaiLocation).Format(time.RFC3339)
	output.Meta.ElapsedMS = time.Since(output.Started).Milliseconds()
	output.Meta.Count = len(output.View.Rows)
	output.Meta.Partial = len(output.Errors) > 0 && len(output.View.Rows) > 0

	switch format {
	case "json":
		enc := json.NewEncoder(cmd.OutOrStdout())
		enc.SetIndent("", "  ")
		err = enc.Encode(fetchEnvelope{
			Schema: fetchSchemaPrefix + output.Schema + "/v1",
			Data:   output.View.Data, Meta: output.Meta, Errors: nonNilFetchErrors(output.Errors),
		})
	case "csv":
		w := csv.NewWriter(cmd.OutOrStdout())
		if len(output.View.Headers) > 0 {
			_ = w.Write(output.View.Headers)
		}
		for _, row := range output.View.Rows {
			_ = w.Write(row)
		}
		w.Flush()
		err = w.Error()
	case "table":
		t := &table{}
		for i, header := range output.View.Headers {
			width := max(8, len([]rune(header)))
			if i < len(output.View.Widths) && output.View.Widths[i] > 0 {
				width = output.View.Widths[i]
			}
			t.cols = append(t.cols, col{header: header, width: width})
		}
		for _, row := range output.View.Rows {
			t.Row(row...)
		}
		t.PrintTo(cmd.OutOrStdout())
		for _, itemErr := range output.Errors {
			fmt.Fprintf(cmd.ErrOrStderr(), "warning: %s: %s\n", itemErr.Target, itemErr.Message)
		}
	}
	if err != nil {
		return err
	}
	if len(output.Errors) > 0 {
		if len(output.View.Rows) > 0 {
			return &commandError{code: 2, msg: fmt.Sprintf("部分成功: %d 条结果，%d 个错误", len(output.View.Rows), len(output.Errors))}
		}
		return fmt.Errorf("取数失败: %s", output.Errors[0].Message)
	}
	return nil
}

func nonNilFetchErrors(in []fetchItemError) []fetchItemError {
	if in == nil {
		return []fetchItemError{}
	}
	return in
}

func fetchPage[T any](items []T, offset, limit int, all bool) (page []T, truncated bool, next *int) {
	if offset >= len(items) {
		return []T{}, false, nil
	}
	end := len(items)
	if !all && offset+limit < end {
		end = offset + limit
		truncated = true
		n := end
		next = &n
	}
	return items[offset:end], truncated, next
}

func validateSort(field string, allowed ...string) error {
	if field == "" || slices.Contains(allowed, field) {
		return nil
	}
	return fmt.Errorf("--sort-by %q 不受支持，可选: %s", field, strings.Join(allowed, ", "))
}

func lessOrdered[T ~string | ~int | ~int64 | ~float64](a, b T, order string) bool {
	if order == "desc" {
		return a > b
	}
	return a < b
}

func formatFloat(value float64) string { return strconv.FormatFloat(value, 'f', -1, 64) }
