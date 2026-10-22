package tdx

import (
	"reflect"
	"testing"
)

func TestParseStandardCode(t *testing.T) {
	tests := []struct {
		name, input, kind, market string
		want                      StandardCode
	}{
		{"plain stock", "600000", "stock", "", StandardCode{Market: "sh", Code: "600000", Type: "stock"}},
		{"colon", "sz:000001", "stock", "", StandardCode{Market: "sz", Code: "000001", Type: "stock"}},
		{"prefixed", "SH000001", "index", "", StandardCode{Market: "sh", Code: "000001", Type: "index"}},
		{"index inference", "399001", "index", "", StandardCode{Market: "sz", Code: "399001", Type: "index"}},
		{"block inference", "880472", "block", "", StandardCode{Market: "sh", Code: "880472", Type: "block"}},
		{"fund inference", "159915", "fund", "", StandardCode{Market: "sz", Code: "159915", Type: "fund"}},
		{"fund sh", "510300", "fund", "", StandardCode{Market: "sh", Code: "510300", Type: "fund"}},
		{"bond inference", "123001", "bond", "", StandardCode{Market: "sz", Code: "123001", Type: "bond"}},
		{"forced", "123456", "bond", "sz", StandardCode{Market: "sz", Code: "123456", Type: "bond"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := ParseStandardCode(tt.input, tt.kind, tt.market)
			if err != nil {
				t.Fatal(err)
			}
			if got != tt.want {
				t.Fatalf("got %#v want %#v", got, tt.want)
			}
		})
	}
}

func TestParseStandardCodeRejectsInvalid(t *testing.T) {
	for _, test := range []struct{ input, kind, market string }{
		{"60000", "stock", ""},
		{"abcdef", "stock", "sh"},
		{"hk:000001", "stock", ""},
		{"sh:600000", "stock", "sz"},
		{"123456", "stock", ""},
		{"600000", "option", ""},
	} {
		if _, err := ParseStandardCode(test.input, test.kind, test.market); err == nil {
			t.Fatalf("expected error for %#v", test)
		}
	}
}

func TestKlineCategory(t *testing.T) {
	for _, value := range []string{"1m", "5m", "15m", "30m", "60m", "day", "week", "month", "quarter", "year"} {
		if _, err := KlineCategory(value); err != nil {
			t.Fatalf("%s: %v", value, err)
		}
	}
	if _, err := KlineCategory("2m"); err == nil {
		t.Fatal("expected invalid frequency")
	}
}

func TestSecurityType(t *testing.T) {
	tests := map[string]string{
		"sh/600000": "stock",
		"sz/000001": "stock",
		"bj/430047": "stock",
		"sh/000001": "index",
		"sz/399001": "index",
		"sh/510300": "fund",
		"sz/159915": "fund",
		"sh/113001": "bond",
		"sz/123001": "bond",
		"sh/900901": "other",
	}
	for key, want := range tests {
		parts := []byte(key)
		got := securityType(string(parts[:2]), string(parts[3:]))
		if got != want {
			t.Fatalf("%s got %s want %s", key, got, want)
		}
	}
}

func TestBlockFileAliases(t *testing.T) {
	file, typ, err := blockFile("concept")
	if err != nil || file != "block_gn.dat" || typ != "concept" {
		t.Fatalf("file=%s type=%s err=%v", file, typ, err)
	}
	if _, _, err := blockFile("bad"); err == nil {
		t.Fatal("expected invalid block file")
	}
}

func TestKeepNewest(t *testing.T) {
	rows := []int{1, 2, 3, 4}
	if got := keepNewest(rows, 3, true); !reflect.DeepEqual(got, []int{2, 3, 4}) {
		t.Fatalf("got %v", got)
	}
	if got := keepNewest(rows, 3, false); !reflect.DeepEqual(got, rows) {
		t.Fatalf("got %v", got)
	}
}

func TestParseExDate(t *testing.T) {
	got, err := parseExDate("2026-09-01")
	if err != nil || got != 20260901 {
		t.Fatalf("got=%d err=%v", got, err)
	}
	if _, err := parseExDate("20260932"); err == nil {
		t.Fatal("expected invalid date")
	}
}
