package main

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/spf13/cobra"
)

func fetchTestCommand(t *testing.T, jsonFlag bool) *cobra.Command {
	t.Helper()
	root := &cobra.Command{Use: "test"}
	root.PersistentFlags().Bool("json", false, "")
	if err := root.PersistentFlags().Set("json", map[bool]string{true: "true", false: "false"}[jsonFlag]); err != nil {
		t.Fatal(err)
	}
	child := &cobra.Command{Use: "fetch"}
	root.AddCommand(child)
	return child
}

func TestResolveFetchFormat(t *testing.T) {
	cmd := fetchTestCommand(t, false)
	for _, test := range []struct {
		name string
		opts fetchCommonOptions
		want string
	}{
		{"default", fetchCommonOptions{}, "table"},
		{"format", fetchCommonOptions{Format: "json"}, "json"},
		{"csv", fetchCommonOptions{CSV: true}, "csv"},
		{"table", fetchCommonOptions{Table: true}, "table"},
	} {
		t.Run(test.name, func(t *testing.T) {
			got, err := resolveFetchFormat(cmd, test.opts)
			if err != nil || got != test.want {
				t.Fatalf("got=%q err=%v", got, err)
			}
		})
	}
	jsonCmd := fetchTestCommand(t, true)
	if got, err := resolveFetchFormat(jsonCmd, fetchCommonOptions{}); err != nil || got != "json" {
		t.Fatalf("global json got=%q err=%v", got, err)
	}
	if _, err := resolveFetchFormat(jsonCmd, fetchCommonOptions{CSV: true}); err == nil {
		t.Fatal("expected conflicting format")
	}
	if _, err := resolveFetchFormat(cmd, fetchCommonOptions{Format: "yaml"}); err == nil {
		t.Fatal("expected invalid format")
	}
}

func TestValidateFetchCommon(t *testing.T) {
	valid := fetchCommonOptions{Limit: 1, Order: "asc"}
	if err := validateFetchCommon(valid); err != nil {
		t.Fatal(err)
	}
	for _, opts := range []fetchCommonOptions{
		{Offset: -1, Limit: 1, Order: "asc"},
		{Limit: 0, Order: "asc"},
		{Limit: 1, Order: "sideways"},
	} {
		if err := validateFetchCommon(opts); err == nil {
			t.Fatalf("expected error for %#v", opts)
		}
	}
	if err := validateFetchCommon(fetchCommonOptions{All: true, Limit: 0, Order: "desc"}); err != nil {
		t.Fatal(err)
	}
}

func TestCollectFetchCodes(t *testing.T) {
	cmd := &cobra.Command{}
	cmd.SetIn(strings.NewReader("600000, 000001\n# comment\n159915;600000\n"))
	got, err := collectFetchCodes(cmd, []string{"sh:600000,600519"}, "-")
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"sh:600000", "600519", "600000", "000001", "159915"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}

	path := filepath.Join(t.TempDir(), "codes.txt")
	if err := os.WriteFile(path, []byte("600519\n000001\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	got, err = collectFetchCodes(cmd, nil, path)
	if err != nil || !reflect.DeepEqual(got, []string{"600519", "000001"}) {
		t.Fatalf("got=%v err=%v", got, err)
	}
}

func TestFetchPage(t *testing.T) {
	page, truncated, next := fetchPage([]int{0, 1, 2, 3}, 1, 2, false)
	if !reflect.DeepEqual(page, []int{1, 2}) || !truncated || next == nil || *next != 3 {
		t.Fatalf("page=%v truncated=%v next=%v", page, truncated, next)
	}
	page, truncated, next = fetchPage([]int{0, 1}, 2, 1, false)
	if len(page) != 0 || truncated || next != nil {
		t.Fatalf("page=%v truncated=%v next=%v", page, truncated, next)
	}
}

func TestRenderFetchJSONPartial(t *testing.T) {
	cmd := fetchTestCommand(t, false)
	var out bytes.Buffer
	cmd.SetOut(&out)
	err := renderFetch(cmd, fetchCommonOptions{Format: "json", Limit: 100, Order: "asc"}, fetchOutput{
		Schema: "test", Started: time.Now(),
		View: fetchView{Data: []map[string]int{{"id": 1}}, Headers: []string{"id"}, Rows: [][]string{{"1"}}},
		Meta: fetchMeta{Source: "fixture", Requests: 2}, Errors: []fetchItemError{{Target: "bad", Message: "failed"}},
	})
	var commandErr *commandError
	if !errors.As(err, &commandErr) || commandErr.code != 2 {
		t.Fatalf("err=%v", err)
	}
	var envelope fetchEnvelope
	if err := json.Unmarshal(out.Bytes(), &envelope); err != nil {
		t.Fatal(err)
	}
	if envelope.Schema != "astock.fetch.test/v1" || !envelope.Meta.Partial || envelope.Meta.Count != 1 || len(envelope.Errors) != 1 {
		t.Fatalf("envelope=%#v", envelope)
	}
}

func TestRenderFetchCSV(t *testing.T) {
	cmd := fetchTestCommand(t, false)
	var out bytes.Buffer
	cmd.SetOut(&out)
	err := renderFetch(cmd, fetchCommonOptions{CSV: true, Limit: 100, Order: "asc"}, fetchOutput{
		Schema: "test", View: fetchView{Data: []string{"a,b"}, Headers: []string{"value"}, Rows: [][]string{{"a,b"}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	records, err := csv.NewReader(&out).ReadAll()
	if err != nil || !reflect.DeepEqual(records, [][]string{{"value"}, {"a,b"}}) {
		t.Fatalf("records=%v err=%v", records, err)
	}
}

func TestCommandExitCode(t *testing.T) {
	if got := commandExitCode(&commandError{code: 2, msg: "partial"}); got != 2 {
		t.Fatalf("got %d", got)
	}
	if got := commandExitCode(errors.New("failed")); got != 1 {
		t.Fatalf("got %d", got)
	}
}

func TestFetchCommandTree(t *testing.T) {
	cmd := newFetchCmd()
	want := []string{"auction", "block", "f10", "finance", "fund", "global", "kline", "market", "minute", "quote", "report", "security", "server", "tick", "xdxr"}
	got := make([]string, 0, len(cmd.Commands()))
	for _, child := range cmd.Commands() {
		got = append(got, child.Name())
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestFetchServerCommandJSON(t *testing.T) {
	root := &cobra.Command{Use: "astock", SilenceUsage: true, SilenceErrors: true}
	root.PersistentFlags().Bool("json", false, "")
	root.AddCommand(newFetchCmd())
	var out bytes.Buffer
	root.SetOut(&out)
	root.SetErr(&out)
	root.SetArgs([]string{"fetch", "server", "--protocol", "hq", "--limit", "2", "--json"})
	if err := root.Execute(); err != nil {
		t.Fatal(err)
	}
	var envelope fetchEnvelope
	if err := json.Unmarshal(out.Bytes(), &envelope); err != nil {
		t.Fatalf("output=%s err=%v", out.String(), err)
	}
	if envelope.Schema != "astock.fetch.server/v1" || envelope.Meta.Count != 2 || !envelope.Meta.Truncated {
		t.Fatalf("envelope=%#v", envelope)
	}
}

func TestFetchRejectsInvalidOptionsBeforeNetwork(t *testing.T) {
	for _, args := range [][]string{
		{"fetch", "quote", "600000", "--format", "yaml"},
		{"fetch", "kline", "600000", "--freq", "2m"},
		{"fetch", "market", "rank", "--sort-by", "unknown"},
		{"fetch", "quote", "600000", "--limit", "0"},
	} {
		root := &cobra.Command{Use: "astock", SilenceUsage: true, SilenceErrors: true}
		root.PersistentFlags().Bool("json", false, "")
		root.AddCommand(newFetchCmd())
		root.SetArgs(args)
		if err := root.Execute(); err == nil {
			t.Fatalf("expected error for %v", args)
		}
	}
}
