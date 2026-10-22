package main

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	stocktdx "github.com/huijiecai/stock/astock/internal/tdx"
)

func normalizeFetchDate(value string) (string, error) {
	if value == "" {
		return time.Now().In(fetchShanghaiLocation).Format("2006-01-02"), nil
	}
	parsed, err := time.ParseInLocation("2006-01-02", value, fetchShanghaiLocation)
	if err != nil {
		return "", fmt.Errorf("日期 %q 必须是 YYYY-MM-DD", value)
	}
	return parsed.Format("2006-01-02"), nil
}

func parseDateRange(from, to string) (*time.Time, *time.Time, error) {
	parse := func(value string) (*time.Time, error) {
		if value == "" {
			return nil, nil
		}
		parsed, err := time.ParseInLocation("2006-01-02", value, fetchShanghaiLocation)
		if err != nil {
			return nil, fmt.Errorf("日期 %q 必须是 YYYY-MM-DD", value)
		}
		return &parsed, nil
	}
	start, err := parse(from)
	if err != nil {
		return nil, nil, err
	}
	end, err := parse(to)
	if err != nil {
		return nil, nil, err
	}
	if start != nil && end != nil && start.After(*end) {
		return nil, nil, fmt.Errorf("--from 不能晚于 --to")
	}
	return start, end, nil
}

func filterBarsByDate(rows []stocktdx.FetchBar, from, to *time.Time) []stocktdx.FetchBar {
	if from == nil && to == nil {
		return rows
	}
	return filterSlice(rows, func(row stocktdx.FetchBar) bool {
		value := row.Datetime
		if len(value) >= 10 {
			value = value[:10]
		}
		date, err := time.ParseInLocation("2006-01-02", value, fetchShanghaiLocation)
		if err != nil {
			return false
		}
		return (from == nil || !date.Before(*from)) && (to == nil || !date.After(*to))
	})
}

// adjustFetchBars uses the affine relationship between pre- and post-event
// prices. For an event, post = (pre-c)/m where:
// m=(10+transfer+rights)/10 and c=(dividend-rights*rightsPrice)/10.
func adjustFetchBars(rows []stocktdx.FetchBar, actions []stocktdx.FetchCorporateAction, mode string) {
	if len(rows) == 0 || mode == "none" {
		return
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].Datetime < rows[j].Datetime })
	events := make([]stocktdx.FetchCorporateAction, 0, len(actions))
	for _, action := range actions {
		if action.Category == 1 {
			events = append(events, action)
		}
	}
	sort.SliceStable(events, func(i, j int) bool { return events[i].Date < events[j].Date })
	today := time.Now().In(fetchShanghaiLocation).Format("2006-01-02")
	events = filterSlice(events, func(event stocktdx.FetchCorporateAction) bool { return event.Date <= today })
	if mode == "qfq" {
		a, b := 1.0, 0.0
		eventIndex := len(events) - 1
		for i := len(rows) - 1; i >= 0; i-- {
			date := rows[i].Datetime[:10]
			for eventIndex >= 0 && events[eventIndex].Date > date {
				m, c := actionAffine(events[eventIndex])
				if m != 0 {
					oldA := a
					a = oldA / m
					b -= oldA * c / m
				}
				eventIndex--
			}
			applyBarAffine(&rows[i], a, b)
		}
	} else {
		a, b := 1.0, 0.0
		eventIndex := 0
		for i := range rows {
			date := rows[i].Datetime[:10]
			for eventIndex < len(events) && events[eventIndex].Date <= date {
				m, c := actionAffine(events[eventIndex])
				oldA := a
				a = oldA * m
				b += oldA * c
				eventIndex++
			}
			applyBarAffine(&rows[i], a, b)
		}
	}
	for i := range rows {
		if i > 0 {
			rows[i].PreClose = rows[i-1].Close
		}
	}
}

func actionAffine(action stocktdx.FetchCorporateAction) (m, c float64) {
	return (10 + action.C3 + action.C4) / 10, (action.C1 - action.C4*action.C2) / 10
}

func applyBarAffine(row *stocktdx.FetchBar, a, b float64) {
	row.Open = roundFetchPrice(a*row.Open + b)
	row.High = roundFetchPrice(a*row.High + b)
	row.Low = roundFetchPrice(a*row.Low + b)
	row.Close = roundFetchPrice(a*row.Close + b)
	row.PreClose = roundFetchPrice(a*row.PreClose + b)
}

func roundFetchPrice(value float64) float64 { return math.Round(value*100) / 100 }

func sortFetchBars(rows []stocktdx.FetchBar, field, order string) {
	field = defaultString(field, "datetime")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "market":
			return lessOrdered(rows[i].Market, rows[j].Market, order)
		case "open":
			return lessOrdered(rows[i].Open, rows[j].Open, order)
		case "high":
			return lessOrdered(rows[i].High, rows[j].High, order)
		case "low":
			return lessOrdered(rows[i].Low, rows[j].Low, order)
		case "close":
			return lessOrdered(rows[i].Close, rows[j].Close, order)
		case "volume":
			return lessOrdered(rows[i].Volume, rows[j].Volume, order)
		case "amount":
			return lessOrdered(rows[i].Amount, rows[j].Amount, order)
		default:
			return lessOrdered(rows[i].Datetime, rows[j].Datetime, order)
		}
	})
}

func sortFetchMinutes(rows []stocktdx.FetchMinute, field, order string) {
	field = defaultString(field, "time")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "market":
			return lessOrdered(rows[i].Market, rows[j].Market, order)
		case "price":
			return lessOrdered(rows[i].Price, rows[j].Price, order)
		case "volume":
			return lessOrdered(rows[i].Volume, rows[j].Volume, order)
		default:
			return lessOrdered(rows[i].Date+rows[i].Time, rows[j].Date+rows[j].Time, order)
		}
	})
}

func sortFetchTrades(rows []stocktdx.FetchTrade, field, order string) {
	field = defaultString(field, "time")
	sort.SliceStable(rows, func(i, j int) bool {
		switch field {
		case "code":
			return lessOrdered(rows[i].Code, rows[j].Code, order)
		case "market":
			return lessOrdered(rows[i].Market, rows[j].Market, order)
		case "price":
			return lessOrdered(rows[i].Price, rows[j].Price, order)
		case "volume":
			return lessOrdered(rows[i].Volume, rows[j].Volume, order)
		case "amount":
			return lessOrdered(rows[i].Amount, rows[j].Amount, order)
		case "side":
			return lessOrdered(rows[i].Side, rows[j].Side, order)
		default:
			return lessOrdered(rows[i].Date+rows[i].Time, rows[j].Date+rows[j].Time, order)
		}
	})
}

func normalizeMatch(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}
