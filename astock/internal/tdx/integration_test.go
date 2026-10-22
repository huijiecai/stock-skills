package tdx

import (
	"os"
	"testing"
	"time"
)

func TestTDXIntegration(t *testing.T) {
	if os.Getenv("ASTOCK_TDX_INTEGRATION") != "1" {
		t.Skip("set ASTOCK_TDX_INTEGRATION=1 to test public TDX servers")
	}
	target, err := ParseStandardCode("sh:600519", "stock", "")
	if err != nil {
		t.Fatal(err)
	}
	client := New()
	defer client.Close()

	t.Run("quote", func(t *testing.T) {
		rows, err := client.GetQuotes([]string{target.Prefixed()})
		if err != nil || len(rows) != 1 || rows[0].Price <= 0 {
			t.Fatalf("rows=%d err=%v", len(rows), err)
		}
	})
	t.Run("kline", func(t *testing.T) {
		rows, requests, truncated, err := client.FetchKlines(target, "day", 0, 3, false)
		if err != nil || len(rows) != 3 || requests < 1 || !truncated {
			t.Fatalf("rows=%d requests=%d truncated=%v err=%v", len(rows), requests, truncated, err)
		}
	})
	t.Run("finance", func(t *testing.T) {
		row, err := client.FetchFinanceSnapshot(target)
		if err != nil || row == nil || row.TotalShares <= 0 {
			t.Fatalf("row=%#v err=%v", row, err)
		}
	})
	t.Run("corporate-actions", func(t *testing.T) {
		rows, err := client.FetchCorporateActions(target)
		if err != nil || len(rows) == 0 {
			t.Fatalf("rows=%d err=%v", len(rows), err)
		}
	})
	t.Run("f10", func(t *testing.T) {
		rows, err := client.FetchF10Categories(target)
		if err != nil || len(rows) == 0 {
			t.Fatalf("rows=%d err=%v", len(rows), err)
		}
		content, err := client.FetchF10Content(target, rows[0])
		if err != nil || content == nil || content.Content == "" {
			t.Fatalf("content=%#v err=%v", content, err)
		}
	})
	t.Run("security-list", func(t *testing.T) {
		rows, requests, err := client.FetchSecurities([]string{"sh"})
		if err != nil || len(rows) < 1000 || requests < 1 {
			t.Fatalf("rows=%d requests=%d err=%v", len(rows), requests, err)
		}
	})
	t.Run("blocks", func(t *testing.T) {
		rows, err := client.FetchBlocks("concept")
		if err != nil || len(rows) == 0 {
			t.Fatalf("rows=%d err=%v", len(rows), err)
		}
	})
	t.Run("market-rank", func(t *testing.T) {
		rows, err := client.GetMarketRank(MarketRankRequest{Market: "all", Sort: "change", Order: "desc", Limit: 3})
		if err != nil || len(rows) == 0 {
			t.Fatalf("rows=%d err=%v", len(rows), err)
		}
	})
}

func TestExHQIntegration(t *testing.T) {
	if os.Getenv("ASTOCK_TDX_INTEGRATION") != "1" {
		t.Skip("set ASTOCK_TDX_INTEGRATION=1 to test public TDX servers")
	}
	client, err := DialEx()
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()

	markets, err := client.Markets()
	if err != nil || len(markets) == 0 {
		t.Fatalf("markets=%d err=%v", len(markets), err)
	}
	instruments, requests, _, err := client.Instruments(0, 3, false)
	if err != nil || len(instruments) != 3 || requests < 2 {
		t.Fatalf("instruments=%d requests=%d err=%v", len(instruments), requests, err)
	}
	quote, err := client.Quote(12, "A_IXIC")
	if err != nil || quote == nil || quote.Price <= 0 {
		t.Fatalf("quote=%#v err=%v", quote, err)
	}
	bars, _, _, err := client.Bars(12, "A_IXIC", "day", 0, 3, false)
	if err != nil || len(bars) == 0 {
		t.Fatalf("bars=%d err=%v", len(bars), err)
	}
	_, err = client.Minutes(12, "A_IXIC", time.Now().In(shanghaiLocation).Format("2006-01-02"))
	if err != nil {
		t.Fatal(err)
	}
}
