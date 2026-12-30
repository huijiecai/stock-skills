package main

import (
	"bufio"
	"context"
	"fmt"
	"time"

	"github.com/huijiecai/stock/astock/internal/dwh"
	"github.com/spf13/cobra"
)

// replay exports fixed, read-only TSV layouts for the research runner.
func init() {
	rootCmd.AddCommand(&cobra.Command{Use: "replay-export daily|themes|bars YYYY-MM-DD YYYY-MM-DD", Short: "导出回放日线、概念或五分钟数据（TSV）", Args: cobra.ExactArgs(3), RunE: exportReplay})
}
func exportReplay(cmd *cobra.Command, args []string) error {
	for _, v := range args[1:] {
		if _, err := time.Parse("2006-01-02", v); err != nil {
			return err
		}
	}
	ctx, cancel := context.WithTimeout(cmd.Context(), 2*time.Minute)
	defer cancel()
	ch, err := dwh.New(ctx, cfg)
	if err != nil {
		return err
	}
	defer ch.Close()
	db := ch.DB()
	var query string
	switch args[0] {
	case "daily":
		query = fmt.Sprintf(`SELECT concat(toString(trade_date),'\t',if(type='index','INDEX',code),'\t',toString(pre_close),'\t',toString(close),'\t',toString(amount)) FROM %s.kline_daily FINAL WHERE trade_date BETWEEN '%s' AND '%s' AND ((type='stock' AND code IN (SELECT code FROM %s.securities FINAL WHERE type='stock' AND name NOT LIKE '%%ST%%' AND market IN ('sh','sz') AND left(code,2) IN ('00','30','60','68'))) OR (type='index' AND code='000001'))`, db, args[1], args[2], db)

	case "themes":
		query = fmt.Sprintf(`SELECT concat(block_code,'\t',stock_code) FROM %s.block_constituents FINAL WHERE block_code IN (SELECT code FROM %s.blocks FINAL WHERE type='concept')`, db, db)
	case "bars":
		query = fmt.Sprintf(`SELECT concat(toString(toDate(dt)),'\t',if(type='index','INDEX',code),'\t',formatDateTime(dt,'%%H:%%i'),'\t',toString(close),'\t',toString(amount)) FROM %s.kline_minute FINAL WHERE freq='5m' AND toDate(dt) BETWEEN '%s' AND '%s' AND (type='stock' OR (type='index' AND code='000001'))`, db, args[1], args[2])
	default:
		return fmt.Errorf("unknown replay dataset")
	}
	rows, err := ch.Conn().Query(ctx, query)
	if err != nil {
		return err
	}
	defer rows.Close()
	w := bufio.NewWriter(cmd.OutOrStdout())
	for rows.Next() {
		var line string
		if err := rows.Scan(&line); err != nil {
			return err
		}
		if _, err := fmt.Fprintln(w, line); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return w.Flush()
}
