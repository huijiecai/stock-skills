package tdx

import (
	"fmt"
	"sort"
	"strings"
	"time"

	itdx "github.com/injoyai/tdx"
	"github.com/injoyai/tdx/protocol"
)

type ExClient struct {
	cli *itdx.Client
}

func DialEx() (*ExClient, error) {
	cli, err := itdx.DialExHqDefault(itdx.WithDebug(false))
	if err != nil {
		return nil, fmt.Errorf("tdx exhq dial: %w", err)
	}
	cli.SetTimeout(8 * time.Second)
	// Setup is sent asynchronously by the dependency's connect callback.
	time.Sleep(600 * time.Millisecond)
	return &ExClient{cli: cli}, nil
}

func (c *ExClient) Close() {
	if c != nil && c.cli != nil {
		c.cli.Close()
	}
}

type FetchExMarket struct {
	Market    uint16 `json:"market"`
	Category  uint8  `json:"category"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
}

func (c *ExClient) Markets() ([]FetchExMarket, error) {
	rows, err := c.cli.ExMarkets()
	if err != nil {
		return nil, err
	}
	out := make([]FetchExMarket, 0, len(rows))
	for _, row := range rows {
		out = append(out, FetchExMarket{Market: row.Market, Category: row.Category, Name: row.Name, ShortName: row.ShortName})
	}
	return out, nil
}

type FetchExInstrument struct {
	Category uint8  `json:"category"`
	Market   uint8  `json:"market"`
	Code     string `json:"code"`
	Name     string `json:"name"`
	Desc     string `json:"description"`
}

func (c *ExClient) Instruments(offset, limit int, all bool) ([]FetchExInstrument, int, bool, error) {
	if offset < 0 {
		return nil, 0, false, fmt.Errorf("offset 不能小于 0")
	}
	total, err := c.cli.ExCount()
	if err != nil {
		return nil, 1, false, err
	}
	if offset >= total || (!all && limit == 0) {
		return []FetchExInstrument{}, 1, false, nil
	}
	want := total - offset
	if !all {
		want = min(want, limit+1)
	}
	var raw []protocol.ExInstrument
	requests := 1
	for start, remaining := offset, want; remaining > 0; {
		count := min(500, remaining)
		rows, fetchErr := c.cli.ExInstruments(uint32(start), uint16(count))
		requests++
		if fetchErr != nil {
			return nil, requests, false, fetchErr
		}
		raw = append(raw, rows...)
		if len(rows) < count {
			break
		}
		start += len(rows)
		remaining -= len(rows)
	}
	truncated := !all && len(raw) > limit
	if truncated {
		raw = raw[:limit]
	}
	out := make([]FetchExInstrument, 0, len(raw))
	for _, row := range raw {
		out = append(out, FetchExInstrument{Category: row.Category, Market: row.Market, Code: row.Code, Name: row.Name, Desc: row.Desc})
	}
	return out, requests, truncated, nil
}

type FetchExQuote struct {
	Market      uint8      `json:"market"`
	Code        string     `json:"code"`
	PreClose    float64    `json:"pre_close"`
	Open        float64    `json:"open"`
	High        float64    `json:"high"`
	Low         float64    `json:"low"`
	Price       float64    `json:"price"`
	OpenVolume  uint32     `json:"open_volume"`
	TotalVolume uint32     `json:"total_volume"`
	Volume      uint32     `json:"current_volume"`
	Inner       uint32     `json:"inner_volume"`
	Outer       uint32     `json:"outer_volume"`
	Position    uint32     `json:"position"`
	Bid         [5]float64 `json:"bid"`
	BidVolume   [5]uint32  `json:"bid_volume"`
	Ask         [5]float64 `json:"ask"`
	AskVolume   [5]uint32  `json:"ask_volume"`
}

func (c *ExClient) Quote(market uint8, code string) (*FetchExQuote, error) {
	row, err := c.cli.ExQuote(market, code)
	if err != nil || row == nil {
		return nil, err
	}
	return &FetchExQuote{
		Market: row.Market, Code: row.Code, PreClose: row.PreClose, Open: row.Open, High: row.High, Low: row.Low,
		Price: row.Price, OpenVolume: row.KaiCang, TotalVolume: row.ZongLiang, Volume: row.XianLiang,
		Inner: row.NeiPan, Outer: row.WaiPan, Position: row.ChiCang,
		Bid: row.Bid, BidVolume: row.BidVol, Ask: row.Ask, AskVolume: row.AskVol,
	}, nil
}

type FetchExQuoteListItem struct {
	Market      uint8      `json:"market"`
	Code        string     `json:"code"`
	PreClose    float64    `json:"pre_close"`
	Open        float64    `json:"open"`
	High        float64    `json:"high"`
	Low         float64    `json:"low"`
	Price       float64    `json:"price"`
	TotalVolume uint32     `json:"total_volume"`
	Amount      float64    `json:"amount"`
	Inner       uint32     `json:"inner_volume"`
	Outer       uint32     `json:"outer_volume"`
	Position    uint32     `json:"position"`
	Bid         [5]float64 `json:"bid"`
	BidVolume   [5]uint32  `json:"bid_volume"`
	Ask         [5]float64 `json:"ask"`
	AskVolume   [5]uint32  `json:"ask_volume"`
}

func (c *ExClient) QuoteList(market, category uint8, offset, limit int) ([]FetchExQuoteListItem, bool, error) {
	if offset < 0 || offset > 65535 || limit < 0 || limit > 65534 {
		return nil, false, fmt.Errorf("offset/limit 超出 ExHQ uint16 范围")
	}
	want := limit + 1
	rows, err := c.cli.ExQuoteList(market, category, uint16(offset), uint16(want))
	if err != nil {
		return nil, false, err
	}
	truncated := len(rows) > limit
	if truncated {
		rows = rows[:limit]
	}
	out := make([]FetchExQuoteListItem, 0, len(rows))
	for _, row := range rows {
		out = append(out, FetchExQuoteListItem{
			Market: row.Market, Code: row.Code, PreClose: row.PreClose, Open: row.Open, High: row.High, Low: row.Low,
			Price: row.Price, TotalVolume: row.ZongLiang, Amount: row.Amount, Inner: row.Inner, Outer: row.Outer,
			Position: row.ChiCang, Bid: row.Bid, BidVolume: row.BidVol, Ask: row.Ask, AskVolume: row.AskVol,
		})
	}
	return out, truncated, nil
}

type FetchExBar struct {
	Market     uint8   `json:"market"`
	Code       string  `json:"code"`
	Freq       string  `json:"freq"`
	Datetime   string  `json:"datetime"`
	Open       float64 `json:"open"`
	High       float64 `json:"high"`
	Low        float64 `json:"low"`
	Close      float64 `json:"close"`
	Position   uint32  `json:"position"`
	Volume     uint32  `json:"volume"`
	Settlement float64 `json:"settlement"`
	Amount     float64 `json:"amount,omitempty"`
}

func (c *ExClient) Bars(market uint8, code, freq string, offset, limit int, all bool) ([]FetchExBar, int, bool, error) {
	category, err := KlineCategory(freq)
	if err != nil {
		return nil, 0, false, err
	}
	if offset < 0 || offset > 65535 || limit < 0 {
		return nil, 0, false, fmt.Errorf("offset/limit 无效")
	}
	if !all && limit == 0 {
		return []FetchExBar{}, 0, false, nil
	}
	want := limit
	if all {
		want = 65535 - offset
	} else if want < 65535-offset {
		want++
	}
	var raw []protocol.ExKline
	requests := 0
	for start, remaining := offset, want; remaining > 0; {
		count := min(700, remaining)
		rows, fetchErr := c.cli.ExBars(category, market, code, uint16(start), uint16(count))
		requests++
		if fetchErr != nil {
			return nil, requests, false, fetchErr
		}
		raw = append(raw, rows...)
		if len(rows) < count {
			break
		}
		start += len(rows)
		remaining -= len(rows)
	}
	truncated := !all && len(raw) > limit
	out := make([]FetchExBar, 0, len(raw))
	for _, row := range raw {
		out = append(out, FetchExBar{
			Market: market, Code: code, Freq: freq, Datetime: row.Datetime, Open: row.Open, High: row.High,
			Low: row.Low, Close: row.Close, Position: row.Position, Volume: row.Trade, Settlement: row.Price, Amount: row.Amount,
		})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Datetime < out[j].Datetime })
	out = keepNewest(out, limit, truncated)
	return out, requests, truncated, nil
}

type FetchExMinute struct {
	Market       uint8   `json:"market"`
	Code         string  `json:"code"`
	Date         string  `json:"date"`
	Time         string  `json:"time"`
	Price        float64 `json:"price"`
	AvgPrice     float64 `json:"avg_price"`
	Volume       uint32  `json:"volume"`
	OpenInterest uint32  `json:"open_interest"`
}

func (c *ExClient) Minutes(market uint8, code, date string) ([]FetchExMinute, error) {
	dateNumber, err := parseExDate(date)
	if err != nil {
		return nil, err
	}
	today := time.Now().In(shanghaiLocation).Format("20060102")
	var rows []protocol.ExMinuteTick
	if strings.ReplaceAll(date, "-", "") == today {
		rows, err = c.cli.ExMinute(market, code)
	} else {
		rows, err = c.cli.ExHistMinute(market, code, dateNumber)
	}
	if err != nil {
		return nil, err
	}
	out := make([]FetchExMinute, 0, len(rows))
	for _, row := range rows {
		out = append(out, FetchExMinute{
			Market: market, Code: code, Date: date, Time: fmt.Sprintf("%02d:%02d", row.Hour, row.Minute),
			Price: row.Price, AvgPrice: row.AvgPrice, Volume: row.Volume, OpenInterest: row.OpenInterest,
		})
	}
	return out, nil
}

type FetchExTrade struct {
	Market         uint8  `json:"market"`
	Code           string `json:"code"`
	Date           string `json:"date"`
	Time           string `json:"time"`
	PriceRaw       uint32 `json:"price_raw"`
	Volume         uint32 `json:"volume"`
	PositionChange int32  `json:"position_change"`
	NatureRaw      uint16 `json:"nature_raw"`
	Nature         string `json:"nature"`
	Direction      int    `json:"direction"`
}

func (c *ExClient) Trades(market uint8, code, date string, offset, limit int, all bool) ([]FetchExTrade, int, bool, error) {
	dateNumber, err := parseExDate(date)
	if err != nil {
		return nil, 0, false, err
	}
	if offset < 0 || offset > 65535 || limit < 0 {
		return nil, 0, false, fmt.Errorf("offset/limit 无效")
	}
	if !all && limit == 0 {
		return []FetchExTrade{}, 0, false, nil
	}
	want := limit
	if all {
		want = 65535 - offset
	} else if want < 65535-offset {
		want++
	}
	today := time.Now().In(shanghaiLocation).Format("20060102")
	var raw []protocol.ExTradeTick
	requests := 0
	for start, remaining := offset, want; remaining > 0; {
		count := min(1800, remaining)
		var rows []protocol.ExTradeTick
		if strings.ReplaceAll(date, "-", "") == today {
			rows, err = c.cli.ExTrade(market, code, uint16(start), uint16(count))
		} else {
			rows, err = c.cli.ExHistTrade(market, code, dateNumber, uint16(start), uint16(count))
		}
		requests++
		if err != nil {
			return nil, requests, false, err
		}
		raw = append(raw, rows...)
		if len(rows) < count {
			break
		}
		start += len(rows)
		remaining -= len(rows)
	}
	truncated := !all && len(raw) > limit
	out := make([]FetchExTrade, 0, len(raw))
	for _, row := range raw {
		out = append(out, FetchExTrade{
			Market: market, Code: code, Date: date, Time: fmt.Sprintf("%02d:%02d:%02d", row.Hour, row.Minute, row.Second),
			PriceRaw: row.Price, Volume: row.Volume, PositionChange: row.ZengCang,
			NatureRaw: row.Nature, Nature: row.NatureName, Direction: row.Direction,
		})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Time < out[j].Time })
	out = keepNewest(out, limit, truncated)
	return out, requests, truncated, nil
}

func (c *ExClient) Range(market uint8, code, from, to string) ([]FetchExBar, error) {
	fromNumber, err := parseExDate(from)
	if err != nil {
		return nil, err
	}
	toNumber, err := parseExDate(to)
	if err != nil {
		return nil, err
	}
	if fromNumber > toNumber {
		return nil, fmt.Errorf("from 不能晚于 to")
	}
	rows, err := c.cli.ExBarsRange(market, code, fromNumber, toNumber)
	if err != nil {
		return nil, err
	}
	out := make([]FetchExBar, 0, len(rows))
	for _, row := range rows {
		out = append(out, FetchExBar{
			Market: market, Code: code, Freq: "range", Datetime: row.Datetime, Open: row.Open, High: row.High,
			Low: row.Low, Close: row.Close, Position: row.Position, Volume: row.Trade, Settlement: row.SettlementPrice,
		})
	}
	return out, nil
}

func parseExDate(value string) (uint32, error) {
	value = strings.ReplaceAll(value, "-", "")
	parsed, err := time.Parse("20060102", value)
	if err != nil {
		return 0, fmt.Errorf("日期必须是 YYYY-MM-DD")
	}
	var result uint32
	_, _ = fmt.Sscan(parsed.Format("20060102"), &result)
	return result, nil
}
