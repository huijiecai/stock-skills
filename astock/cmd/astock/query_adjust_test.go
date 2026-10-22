package main

import (
	"testing"
	"time"
)

func TestApplyQFQUsesAffineCashAdjustment(t *testing.T) {
	bars := []*dailyBar{
		{TradeDate: "2024-05-31", Open: 10, High: 11, Low: 9, Close: 10, PreClose: 9.8},
		{TradeDate: "2024-06-03", Open: 9.5, High: 10, Low: 9, Close: 9.5, PreClose: 10},
	}
	events := []*xdxrRow{{ExDate: time.Date(2024, 6, 3, 0, 0, 0, 0, fetchShanghaiLocation), Dividend: 5}}
	applyQFQ(bars, events)
	if bars[0].Close != 9.5 || bars[1].Close != 9.5 || bars[1].PreClose != 9.5 {
		t.Fatalf("bars=%#v %#v", bars[0], bars[1])
	}
}

func TestApplyQFQComposesTransferAndRights(t *testing.T) {
	bars := []*dailyBar{
		{TradeDate: "2024-05-31", Open: 30, High: 30, Low: 30, Close: 30, PreClose: 30},
		{TradeDate: "2024-06-03", Open: 20, High: 20, Low: 20, Close: 20, PreClose: 30},
	}
	// 10送2配3，配股价10：m=1.5,c=-3，pre=30 -> post=(30+3)/1.5=22。
	events := []*xdxrRow{{
		ExDate:   time.Date(2024, 6, 3, 0, 0, 0, 0, fetchShanghaiLocation),
		Transfer: 2, Peigu: 3, Peigujia: 10,
	}}
	applyQFQ(bars, events)
	if bars[0].Close != 22 {
		t.Fatalf("close=%f", bars[0].Close)
	}
}

func TestApplyQFQComparesCalendarDatesNotTimeZones(t *testing.T) {
	bars := []*dailyBar{
		{TradeDate: "2024-05-31", Close: 10},
		{TradeDate: "2024-06-03", Close: 9.5},
	}
	// A ClickHouse Date may scan as UTC. The event must not be applied to the
	// ex-date bar merely because UTC midnight is later than Shanghai midnight.
	events := []*xdxrRow{{ExDate: time.Date(2024, 6, 3, 0, 0, 0, 0, time.UTC), Dividend: 5}}
	applyQFQ(bars, events)
	if bars[0].Close != 9.5 || bars[1].Close != 9.5 {
		t.Fatalf("bars=%#v %#v", bars[0], bars[1])
	}
}
