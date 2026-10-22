package tdx

import (
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/injoyai/tdx/protocol"
)

// StandardCode is an unambiguous standard-HQ instrument identifier.
type StandardCode struct {
	Market string `json:"market"`
	Code   string `json:"code"`
	Type   string `json:"type"`
}

func (c StandardCode) Prefixed() string { return c.Market + c.Code }

// ParseStandardCode accepts 600000, sh600000, or sh:600000. Plain ambiguous
// codes are resolved by kind first, then by the normal stock-market rules.
func ParseStandardCode(input, kind, market string) (StandardCode, error) {
	value := strings.ToLower(strings.TrimSpace(input))
	market = strings.ToLower(strings.TrimSpace(market))
	if strings.Contains(value, ":") {
		parts := strings.Split(value, ":")
		if len(parts) != 2 {
			return StandardCode{}, fmt.Errorf("代码 %q 格式错误", input)
		}
		if market != "" && market != parts[0] {
			return StandardCode{}, fmt.Errorf("代码 %q 与 --market %s 冲突", input, market)
		}
		market, value = parts[0], parts[1]
	} else if len(value) == 8 && validStandardMarket(value[:2]) {
		if market != "" && market != value[:2] {
			return StandardCode{}, fmt.Errorf("代码 %q 与 --market %s 冲突", input, market)
		}
		market, value = value[:2], value[2:]
	}
	if len(value) != 6 {
		return StandardCode{}, fmt.Errorf("代码 %q 必须是 6 位，或使用 sh:600000 格式", input)
	}
	if _, err := strconv.ParseUint(value, 10, 32); err != nil {
		return StandardCode{}, fmt.Errorf("代码 %q 包含非数字字符", input)
	}
	if kind == "" {
		kind = "stock"
	}
	switch kind {
	case "stock", "index", "block", "fund", "bond", "other":
	default:
		return StandardCode{}, fmt.Errorf("type 必须是 stock、index、block、fund、bond 或 other")
	}
	if market == "" {
		if kind == "index" || kind == "block" {
			market = MarketOfIndex(value)
		} else {
			market = MarketOf(value)
			if kind == "fund" {
				market = fundMarket(value)
			} else if kind == "bond" {
				market = bondMarket(value)
			}
		}
	}
	if !validStandardMarket(market) {
		return StandardCode{}, fmt.Errorf("无法判断代码 %q 的市场，请使用 sh:/sz:/bj: 前缀或 --market", input)
	}
	return StandardCode{Market: market, Code: value, Type: kind}, nil
}

func validStandardMarket(value string) bool {
	return value == "sh" || value == "sz" || value == "bj"
}

func fundMarket(code string) string {
	if len(code) != 6 {
		return ""
	}
	if strings.HasPrefix(code, "15") || strings.HasPrefix(code, "16") {
		return "sz"
	}
	for _, prefix := range []string{"50", "51", "52", "53", "56", "58"} {
		if strings.HasPrefix(code, prefix) {
			return "sh"
		}
	}
	return MarketOf(code)
}

func bondMarket(code string) string {
	if len(code) != 6 {
		return ""
	}
	for _, prefix := range []string{"110", "111", "113", "118"} {
		if strings.HasPrefix(code, prefix) {
			return "sh"
		}
	}
	for _, prefix := range []string{"123", "127", "128"} {
		if strings.HasPrefix(code, prefix) {
			return "sz"
		}
	}
	return MarketOf(code)
}

type FetchSecurity struct {
	Market    string  `json:"market"`
	Code      string  `json:"code"`
	Type      string  `json:"type"`
	Name      string  `json:"name"`
	Multiple  uint16  `json:"multiple"`
	Decimal   int8    `json:"decimal"`
	LastPrice float64 `json:"last_price"`
}

// FetchSecurities returns the complete code tables. Shanghai and Shenzhen are
// TDX protocol data. The dependency currently obtains Beijing's table from the
// BSE website because standard TDX servers do not expose it.
func (c *Client) FetchSecurities(markets []string) ([]FetchSecurity, int, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, 0, err
	}
	var out []FetchSecurity
	requests := 0
	for _, market := range markets {
		ex, err := parseExchange(market)
		if err != nil {
			return nil, requests, err
		}
		if ex == protocol.ExchangeBJ {
			resp, err := cli.GetCodeAll(ex)
			requests++
			if err != nil {
				return nil, requests, fmt.Errorf("get code all bj: %w", err)
			}
			out = appendSecurityRows(out, market, resp.List)
			continue
		}
		for start := uint16(0); ; start += 1000 {
			resp, err := cli.GetCode(ex, start)
			requests++
			if err != nil {
				return nil, requests, fmt.Errorf("get code %s offset %d: %w", market, start, err)
			}
			out = appendSecurityRows(out, market, resp.List)
			if resp.Count < 1000 {
				break
			}
		}
	}
	return out, requests, nil
}

func appendSecurityRows(out []FetchSecurity, market string, rows []*protocol.Code) []FetchSecurity {
	for _, row := range rows {
		out = append(out, FetchSecurity{
			Market: market, Code: row.Code, Type: securityType(market, row.Code), Name: row.Name,
			Multiple: row.Multiple, Decimal: row.Decimal, LastPrice: row.LastPrice,
		})
	}
	return out
}

func securityType(market, code string) string {
	prefixed := market + code
	switch {
	case isStockSecurity(market, code):
		return "stock"
	case protocol.IsETF(prefixed):
		return "fund"
	case isIndex(market, code):
		return "index"
	case isBondCode(market, code):
		return "bond"
	default:
		return "other"
	}
}

func isBondCode(market, code string) bool {
	if len(code) != 6 {
		return false
	}
	switch market {
	case "sh":
		return strings.HasPrefix(code, "10") || strings.HasPrefix(code, "11") || strings.HasPrefix(code, "12")
	case "sz":
		return strings.HasPrefix(code, "10") || strings.HasPrefix(code, "11") || strings.HasPrefix(code, "12")
	}
	return false
}

func parseExchange(market string) (protocol.Exchange, error) {
	switch strings.ToLower(market) {
	case "sh":
		return protocol.ExchangeSH, nil
	case "sz":
		return protocol.ExchangeSZ, nil
	case "bj":
		return protocol.ExchangeBJ, nil
	default:
		return 0, fmt.Errorf("market 必须是 sh、sz 或 bj")
	}
}

type FetchBar struct {
	Market     string  `json:"market"`
	Code       string  `json:"code"`
	Type       string  `json:"type"`
	Freq       string  `json:"freq"`
	Datetime   string  `json:"datetime"`
	Open       float64 `json:"open"`
	High       float64 `json:"high"`
	Low        float64 `json:"low"`
	Close      float64 `json:"close"`
	PreClose   float64 `json:"pre_close"`
	Volume     int64   `json:"volume"`
	VolumeUnit string  `json:"volume_unit"`
	Amount     float64 `json:"amount"`
	Orders     int     `json:"orders,omitempty"`
	UpCount    int     `json:"up_count,omitempty"`
	DownCount  int     `json:"down_count,omitempty"`
}

func KlineCategory(freq string) (uint8, error) {
	switch strings.ToLower(freq) {
	case "1m":
		return protocol.TypeKlineMinute, nil
	case "5m":
		return protocol.TypeKline5Minute, nil
	case "15m":
		return protocol.TypeKline15Minute, nil
	case "30m":
		return protocol.TypeKline30Minute, nil
	case "60m", "1h":
		return protocol.TypeKline60Minute, nil
	case "day", "1d":
		return protocol.TypeKlineDay, nil
	case "week", "1w":
		return protocol.TypeKlineWeek, nil
	case "month", "1mo":
		return protocol.TypeKlineMonth, nil
	case "quarter", "1q":
		return protocol.TypeKlineQuarter, nil
	case "year", "1y":
		return protocol.TypeKlineYear, nil
	default:
		return 0, fmt.Errorf("freq 必须是 1m/5m/15m/30m/60m/day/week/month/quarter/year")
	}
}

// FetchKlines uses TDX's source offset (0 is the newest page). Returned rows
// are normalized into chronological order independent of protocol page order.
func (c *Client) FetchKlines(target StandardCode, freq string, offset, limit int, all bool) ([]FetchBar, int, bool, error) {
	category, err := KlineCategory(freq)
	if err != nil {
		return nil, 0, false, err
	}
	if offset < 0 || offset > 65535 {
		return nil, 0, false, fmt.Errorf("offset 必须在 0-65535 之间")
	}
	if !all && limit == 0 {
		return []FetchBar{}, 0, false, nil
	}
	cli, err := c.Raw()
	if err != nil {
		return nil, 0, false, err
	}
	want := limit
	if all {
		want = 65535 - offset
	} else if want < 65535-offset {
		want++ // one-record lookahead establishes truncation without guessing
	}
	var rawRows []*protocol.Kline
	requests := 0
	for start, remaining := offset, want; remaining > 0; {
		count := min(800, remaining)
		var resp *protocol.KlineResp
		if target.Type == "index" || target.Type == "block" {
			resp, err = cli.GetIndex(category, target.Prefixed(), uint16(start), uint16(count))
		} else {
			resp, err = cli.GetKline(category, target.Prefixed(), uint16(start), uint16(count))
		}
		requests++
		if err != nil {
			return nil, requests, false, fmt.Errorf("get kline %s: %w", target.Code, err)
		}
		if resp == nil || len(resp.List) == 0 {
			break
		}
		rawRows = append(rawRows, resp.List...)
		got := len(resp.List)
		start += got
		remaining -= got
		if got < count || start >= 65535 {
			break
		}
	}
	truncated := !all && len(rawRows) > limit
	out := make([]FetchBar, 0, len(rawRows))
	for _, row := range rawRows {
		out = append(out, FetchBar{
			Market: target.Market, Code: target.Code, Type: target.Type, Freq: freq,
			Datetime: row.Time.In(shanghaiLocation).Format("2006-01-02 15:04:05"),
			Open:     row.Open.Float64(), High: row.High.Float64(), Low: row.Low.Float64(),
			Close: row.Close.Float64(), PreClose: row.Last.Float64(), Volume: row.Volume, VolumeUnit: "hand",
			Amount: row.Amount.Float64(), Orders: row.Order, UpCount: row.UpCount, DownCount: row.DownCount,
		})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Datetime < out[j].Datetime })
	out = keepNewest(out, limit, truncated)
	return out, requests, truncated, nil
}

type FetchMinute struct {
	Market     string  `json:"market"`
	Code       string  `json:"code"`
	Type       string  `json:"type"`
	Date       string  `json:"date"`
	Time       string  `json:"time"`
	Price      float64 `json:"price"`
	Volume     int64   `json:"volume"`
	VolumeUnit string  `json:"volume_unit"`
}

func (c *Client) FetchMinutes(target StandardCode, date string) ([]FetchMinute, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	resp, err := cli.GetHistoryMinute(strings.ReplaceAll(date, "-", ""), target.Prefixed())
	if err != nil {
		return nil, fmt.Errorf("get minute %s: %w", target.Code, err)
	}
	if resp == nil {
		return []FetchMinute{}, nil
	}
	out := make([]FetchMinute, 0, len(resp.List))
	for _, row := range resp.List {
		out = append(out, FetchMinute{
			Market: target.Market, Code: target.Code, Type: target.Type, Date: date,
			Time: row.Time, Price: row.Price.Float64(), Volume: int64(row.Number), VolumeUnit: "hand",
		})
	}
	return out, nil
}

type FetchTrade struct {
	Market     string  `json:"market"`
	Code       string  `json:"code"`
	Type       string  `json:"type"`
	Date       string  `json:"date"`
	Time       string  `json:"time"`
	Price      float64 `json:"price"`
	Volume     int64   `json:"volume"`
	VolumeUnit string  `json:"volume_unit"`
	Amount     float64 `json:"amount"`
	Side       string  `json:"side"`
	OrderCount int     `json:"order_count"`
}

func (c *Client) FetchTrades(target StandardCode, date string, offset, limit int, all bool) ([]FetchTrade, int, bool, error) {
	if offset < 0 || offset > 65535 {
		return nil, 0, false, fmt.Errorf("offset 必须在 0-65535 之间")
	}
	if !all && limit == 0 {
		return []FetchTrade{}, 0, false, nil
	}
	cli, err := c.Raw()
	if err != nil {
		return nil, 0, false, err
	}
	historical := strings.ReplaceAll(date, "-", "") != liveSnapshotTime().Format("20060102")
	pageMax := 1800
	if historical {
		pageMax = 2000
	}
	want := limit
	if all {
		want = 65535 - offset
	} else if want < 65535-offset {
		want++
	}
	var rawRows protocol.Trades
	requests := 0
	for start, remaining := offset, want; remaining > 0; {
		count := min(pageMax, remaining)
		var resp *protocol.TradeResp
		if historical {
			resp, err = cli.GetHistoryTrade(strings.ReplaceAll(date, "-", ""), target.Prefixed(), uint16(start), uint16(count))
		} else {
			resp, err = cli.GetTrade(target.Prefixed(), uint16(start), uint16(count))
		}
		requests++
		if err != nil {
			return nil, requests, false, fmt.Errorf("get tick %s: %w", target.Code, err)
		}
		if resp == nil || len(resp.List) == 0 {
			break
		}
		rawRows = append(rawRows, resp.List...)
		got := len(resp.List)
		start += got
		remaining -= got
		if got < count || start >= 65535 {
			break
		}
	}
	truncated := !all && len(rawRows) > limit
	out := make([]FetchTrade, 0, len(rawRows))
	for _, row := range rawRows {
		side := "neutral"
		if row.Status == 0 {
			side = "buy"
		} else if row.Status == 1 {
			side = "sell"
		}
		out = append(out, FetchTrade{
			Market: target.Market, Code: target.Code, Type: target.Type, Date: date,
			Time: row.Time.Format("15:04:05"), Price: row.Price.Float64(), Volume: int64(row.Volume),
			VolumeUnit: "hand", Amount: float64(row.Volume) * 100 * row.Price.Float64(), Side: side, OrderCount: row.Number,
		})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Time < out[j].Time })
	out = keepNewest(out, limit, truncated)
	return out, requests, truncated, nil
}

type FetchAuction struct {
	Market    string  `json:"market"`
	Code      string  `json:"code"`
	Time      string  `json:"time"`
	Price     float64 `json:"price"`
	Matched   int64   `json:"matched"`
	Unmatched int64   `json:"unmatched"`
	Side      string  `json:"side"`
}

func (c *Client) FetchAuction(target StandardCode) ([]FetchAuction, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	resp, err := cli.GetCallAuction(target.Prefixed())
	if err != nil {
		return nil, fmt.Errorf("get auction %s: %w", target.Code, err)
	}
	if resp == nil {
		return []FetchAuction{}, nil
	}
	out := make([]FetchAuction, 0, len(resp.List))
	for _, row := range resp.List {
		side := "buy"
		if row.Flag < 0 {
			side = "sell"
		}
		out = append(out, FetchAuction{
			Market: target.Market, Code: target.Code, Time: row.Time.Format("15:04:05"),
			Price: row.Price.Float64(), Matched: row.Match, Unmatched: row.Unmatched, Side: side,
		})
	}
	return out, nil
}

type FetchCorporateAction struct {
	Market            string   `json:"market"`
	Code              string   `json:"code"`
	Date              string   `json:"date"`
	Category          int      `json:"category"`
	CategoryName      string   `json:"category_name"`
	C1                float64  `json:"c1"`
	C2                float64  `json:"c2"`
	C3                float64  `json:"c3"`
	C4                float64  `json:"c4"`
	Dividend          *float64 `json:"dividend_per_10,omitempty"`
	RightsPrice       *float64 `json:"rights_price,omitempty"`
	Transfer          *float64 `json:"transfer_per_10,omitempty"`
	RightsRatio       *float64 `json:"rights_per_10,omitempty"`
	BeforeFloatShares *float64 `json:"before_float_shares,omitempty"`
	BeforeTotalShares *float64 `json:"before_total_shares,omitempty"`
	AfterFloatShares  *float64 `json:"after_float_shares,omitempty"`
	AfterTotalShares  *float64 `json:"after_total_shares,omitempty"`
}

func (c *Client) FetchCorporateActions(target StandardCode) ([]FetchCorporateAction, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	resp, err := cli.GetGbbq(target.Prefixed())
	if err != nil {
		return nil, fmt.Errorf("get xdxr %s: %w", target.Code, err)
	}
	if resp == nil {
		return []FetchCorporateAction{}, nil
	}
	out := make([]FetchCorporateAction, 0, len(resp.List))
	for _, row := range resp.List {
		action := FetchCorporateAction{
			Market: target.Market, Code: target.Code, Date: row.Time.Format("2006-01-02"),
			Category: row.Category, CategoryName: corporateActionCategoryName(row.Category),
			C1: row.C1, C2: row.C2, C3: row.C3, C4: row.C4,
		}
		if row.Category == 1 {
			action.Dividend, action.RightsPrice = floatPtr(row.C1), floatPtr(row.C2)
			action.Transfer, action.RightsRatio = floatPtr(row.C3), floatPtr(row.C4)
		} else if row.Category != 11 && row.Category != 12 && row.Category != 13 && row.Category != 14 {
			action.BeforeFloatShares, action.BeforeTotalShares = floatPtr(row.C1), floatPtr(row.C2)
			action.AfterFloatShares, action.AfterTotalShares = floatPtr(row.C3), floatPtr(row.C4)
		}
		out = append(out, action)
	}
	return out, nil
}

func floatPtr(value float64) *float64 { return &value }

func corporateActionCategoryName(category int) string {
	return map[int]string{
		1: "dividend_rights", 2: "bonus_listing", 3: "nontradable_listing", 4: "unknown_equity_change",
		5: "equity_change", 6: "additional_issue", 7: "share_buyback", 8: "additional_issue_listing",
		9: "transferred_rights_listing", 10: "convertible_bond_listing", 11: "share_scale",
		12: "nontradable_share_reduction", 13: "call_warrant_bonus", 14: "put_warrant_bonus",
	}[category]
}

type FetchFinance struct {
	Market              string  `json:"market"`
	Code                string  `json:"code"`
	UpdatedDate         uint32  `json:"updated_date"`
	IPODate             uint32  `json:"ipo_date"`
	Province            uint16  `json:"province_code"`
	Industry            uint16  `json:"industry_code"`
	FloatShares         float64 `json:"float_shares"`
	TotalShares         float64 `json:"total_shares"`
	StateShares         float64 `json:"state_shares"`
	FounderLegalShares  float64 `json:"founder_legal_shares"`
	LegalShares         float64 `json:"legal_shares"`
	BShares             float64 `json:"b_shares"`
	HShares             float64 `json:"h_shares"`
	EmployeeShares      float64 `json:"employee_shares"`
	TotalAssets         float64 `json:"total_assets"`
	CurrentAssets       float64 `json:"current_assets"`
	FixedAssets         float64 `json:"fixed_assets"`
	IntangibleAssets    float64 `json:"intangible_assets"`
	ShareholderCount    float64 `json:"shareholder_count"`
	CurrentLiabilities  float64 `json:"current_liabilities"`
	LongTermLiabilities float64 `json:"long_term_liabilities"`
	CapitalReserve      float64 `json:"capital_reserve"`
	NetAssets           float64 `json:"net_assets"`
	Revenue             float64 `json:"revenue"`
	MainProfit          float64 `json:"main_profit"`
	AccountsReceivable  float64 `json:"accounts_receivable"`
	OperatingProfit     float64 `json:"operating_profit"`
	InvestmentIncome    float64 `json:"investment_income"`
	OperatingCashFlow   float64 `json:"operating_cash_flow"`
	TotalCashFlow       float64 `json:"total_cash_flow"`
	Inventory           float64 `json:"inventory"`
	ProfitTotal         float64 `json:"profit_total"`
	AfterTaxProfit      float64 `json:"after_tax_profit"`
	NetProfit           float64 `json:"net_profit"`
	UndistributedProfit float64 `json:"undistributed_profit"`
	Reserved1           float64 `json:"reserved_1"`
	Reserved2           float64 `json:"reserved_2"`
}

func (c *Client) FetchFinanceSnapshot(target StandardCode) (*FetchFinance, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	ex, _ := parseExchange(target.Market)
	row, err := cli.GetFinanceInfo(ex, target.Code)
	if err != nil {
		return nil, fmt.Errorf("get finance %s: %w", target.Code, err)
	}
	if row == nil {
		return nil, nil
	}
	return &FetchFinance{
		Market: target.Market, Code: target.Code, UpdatedDate: row.UpdatedDate, IPODate: row.IPODate,
		Province: row.Province, Industry: row.Industry, FloatShares: row.LiuTongGuBen, TotalShares: row.ZongGuBen,
		StateShares: row.GuoJiaGu, FounderLegalShares: row.FaQiRenFaRenGu, LegalShares: row.FaRenGu,
		BShares: row.BGu, HShares: row.HGu, EmployeeShares: row.ZhiGongGu, TotalAssets: row.ZongZiChan,
		CurrentAssets: row.LiuDongZiChan, FixedAssets: row.GuDingZiChan, IntangibleAssets: row.WuXingZiChan,
		ShareholderCount: row.GuDongRenShu, CurrentLiabilities: row.LiuDongFuZhai,
		LongTermLiabilities: row.ChangQiFuZhai, CapitalReserve: row.ZiBenGongJiJin, NetAssets: row.JingZiChan,
		Revenue: row.ZhuYingShouRu, MainProfit: row.ZhuYingLiRun, AccountsReceivable: row.YingShouZhangKuan,
		OperatingProfit: row.YingYeLiRun, InvestmentIncome: row.TouZiShouYi,
		OperatingCashFlow: row.JingYingXianJinLiu, TotalCashFlow: row.ZongXianJinLiu, Inventory: row.CunHuo,
		ProfitTotal: row.LiRunZongHe, AfterTaxProfit: row.ShuiHouLiRun, NetProfit: row.JingLiRun,
		UndistributedProfit: row.WeiFenLiRun, Reserved1: row.BaoLiu1, Reserved2: row.BaoLiu2,
	}, nil
}

type FetchF10Category struct {
	Market   string `json:"market"`
	Code     string `json:"code"`
	Name     string `json:"name"`
	Filename string `json:"filename"`
	Start    uint32 `json:"start"`
	Length   uint32 `json:"length"`
}

type FetchF10Content struct {
	Market   string `json:"market"`
	Code     string `json:"code"`
	Name     string `json:"name,omitempty"`
	Filename string `json:"filename"`
	Start    uint32 `json:"start"`
	Length   uint32 `json:"length"`
	Content  string `json:"content"`
}

func (c *Client) FetchF10Categories(target StandardCode) ([]FetchF10Category, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	ex, _ := parseExchange(target.Market)
	rows, err := cli.GetCompanyCategory(ex, target.Code)
	if err != nil {
		return nil, fmt.Errorf("get f10 categories %s: %w", target.Code, err)
	}
	out := make([]FetchF10Category, 0, len(rows))
	for _, row := range rows {
		out = append(out, FetchF10Category{
			Market: target.Market, Code: target.Code, Name: row.Name, Filename: row.Filename,
			Start: row.Start, Length: row.Length,
		})
	}
	return out, nil
}

func (c *Client) FetchF10Content(target StandardCode, category FetchF10Category) (*FetchF10Content, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	ex, _ := parseExchange(target.Market)
	content, err := cli.GetCompanyContent(ex, target.Code, category.Filename, category.Start, category.Length)
	if err != nil {
		return nil, fmt.Errorf("get f10 content %s/%s: %w", target.Code, category.Name, err)
	}
	return &FetchF10Content{
		Market: target.Market, Code: target.Code, Name: category.Name, Filename: category.Filename,
		Start: category.Start, Length: category.Length, Content: content,
	}, nil
}

type FetchBlock struct {
	File        string   `json:"file"`
	Type        string   `json:"type"`
	Code        string   `json:"code,omitempty"`
	Name        string   `json:"name"`
	MemberCount int      `json:"member_count"`
	Members     []string `json:"members,omitempty"`
}

func (c *Client) FetchBlocks(file string) ([]FetchBlock, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	filename, blockType, err := blockFile(file)
	if err != nil {
		return nil, err
	}
	rows, err := cli.GetBlockDataWithIndex(filename)
	if err != nil {
		return nil, fmt.Errorf("get block %s: %w", filename, err)
	}
	out := make([]FetchBlock, 0, len(rows))
	for _, row := range rows {
		members := make([]string, 0, len(row.Codes))
		for _, member := range row.Codes {
			market := ""
			if len(member) == 7 {
				if member[0] == '1' {
					market = "sh"
				} else if member[0] == '0' {
					market = "sz"
				}
				member = member[1:]
			}
			members = append(members, market+member)
		}
		out = append(out, FetchBlock{
			File: filename, Type: blockType, Code: row.Index, Name: row.Name,
			MemberCount: len(members), Members: members,
		})
	}
	return out, nil
}

func blockFile(value string) (filename, blockType string, err error) {
	switch strings.ToLower(value) {
	case "concept", "gn", protocol.BlockFileGN:
		return protocol.BlockFileGN, "concept", nil
	case "style", "region", "fg", protocol.BlockFileFG:
		return protocol.BlockFileFG, "style", nil
	case "index", "zs", protocol.BlockFileZS:
		return protocol.BlockFileZS, "index", nil
	case "industry", "hy", protocol.BlockFileHY:
		return protocol.BlockFileHY, "industry", nil
	case "general", "block", protocol.BlockFile:
		return protocol.BlockFile, "general", nil
	default:
		return "", "", fmt.Errorf("file 必须是 concept/style/index/industry/general 或 block_*.dat")
	}
}

func (c *Client) FetchReportFile(filename string) ([]byte, error) {
	cli, err := c.Raw()
	if err != nil {
		return nil, err
	}
	data, err := cli.GetReportFile(filename)
	if err != nil {
		return nil, fmt.Errorf("get report file %s: %w", filename, err)
	}
	return data, nil
}

func keepNewest[T any](rows []T, limit int, truncated bool) []T {
	if !truncated {
		return rows
	}
	return rows[len(rows)-limit:]
}
