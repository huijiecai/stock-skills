package main

import (
	"math"
	"testing"
	"time"

	stocktdx "github.com/huijiecai/stock/astock/internal/tdx"
)

func TestAdjustFetchBarsQFQAndHFQ(t *testing.T) {
	makeBars := func() []stocktdx.FetchBar {
		return []stocktdx.FetchBar{
			{Datetime: "2024-05-31 15:00:00", Open: 10, High: 11, Low: 9, Close: 10, PreClose: 9.8},
			{Datetime: "2024-06-03 15:00:00", Open: 9.5, High: 10, Low: 9, Close: 9.5, PreClose: 10},
		}
	}
	actions := []stocktdx.FetchCorporateAction{{Date: "2024-06-03", Category: 1, C1: 5}}

	qfq := makeBars()
	adjustFetchBars(qfq, actions, "qfq")
	assertClose(t, qfq[0].Close, 9.5)
	assertClose(t, qfq[1].Close, 9.5)
	assertClose(t, qfq[1].PreClose, 9.5)

	hfq := makeBars()
	adjustFetchBars(hfq, actions, "hfq")
	assertClose(t, hfq[0].Close, 10)
	assertClose(t, hfq[1].Close, 10)
	assertClose(t, hfq[1].PreClose, 10)
}

func TestAdjustFetchBarsTransferAndFutureEvent(t *testing.T) {
	bars := []stocktdx.FetchBar{
		{Datetime: "2024-05-31 15:00:00", Open: 20, High: 20, Low: 20, Close: 20},
		{Datetime: "2024-06-03 15:00:00", Open: 10, High: 10, Low: 10, Close: 10},
	}
	actions := []stocktdx.FetchCorporateAction{
		{Date: "2024-06-03", Category: 1, C3: 10},
		{Date: "2099-01-01", Category: 1, C1: 100},
		{Date: "2024-06-03", Category: 2, C1: 999},
	}
	adjustFetchBars(bars, actions, "qfq")
	assertClose(t, bars[0].Close, 10)
	assertClose(t, bars[1].Close, 10)
}

func TestParseDateRange(t *testing.T) {
	from, to, err := parseDateRange("2024-01-01", "2024-12-31")
	if err != nil || from == nil || to == nil {
		t.Fatalf("from=%v to=%v err=%v", from, to, err)
	}
	if _, _, err := parseDateRange("2024-12-31", "2024-01-01"); err == nil {
		t.Fatal("expected reversed range error")
	}
	if _, err := normalizeFetchDate("2024/01/01"); err == nil {
		t.Fatal("expected invalid date")
	}
	want := time.Now().In(fetchShanghaiLocation).Format("2006-01-02")
	if got, err := normalizeFetchDate(""); err != nil || got != want {
		t.Fatalf("got=%s err=%v", got, err)
	}
}

func TestParseExTarget(t *testing.T) {
	got, err := parseExTarget("12:A_IXIC")
	if err != nil || got.Market != 12 || got.Code != "A_IXIC" {
		t.Fatalf("got=%#v err=%v", got, err)
	}
	for _, value := range []string{"A_IXIC", "x:A_IXIC", "256:A", "12:TOO-LONG-CODE"} {
		if _, err := parseExTarget(value); err == nil {
			t.Fatalf("expected error for %q", value)
		}
	}
}

func assertClose(t *testing.T, got, want float64) {
	t.Helper()
	if math.Abs(got-want) > 1e-9 {
		t.Fatalf("got %.12f want %.12f", got, want)
	}
}
