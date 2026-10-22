package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"os"
	"testing"

	"github.com/spf13/cobra"
)

func TestFetchCLIIntegration(t *testing.T) {
	if os.Getenv("ASTOCK_TDX_INTEGRATION") != "1" {
		t.Skip("set ASTOCK_TDX_INTEGRATION=1 to test public TDX servers")
	}
	for _, test := range []struct {
		name   string
		args   []string
		schema string
	}{
		{"quote", []string{"fetch", "quote", "sh:600519", "--json"}, "astock.fetch.quote/v1"},
		{"kline", []string{"fetch", "kline", "sh:600519", "--limit", "3", "--sort-by", "close", "--order", "desc", "--json"}, "astock.fetch.kline/v1"},
		{"finance", []string{"fetch", "finance", "snapshot", "sh:600519", "--json"}, "astock.fetch.finance.snapshot/v1"},
		{"block", []string{"fetch", "block", "list", "--file", "concept", "--limit", "2", "--json"}, "astock.fetch.block.list/v1"},
		{"global", []string{"fetch", "global", "quote", "12:A_IXIC", "--json"}, "astock.fetch.global.quote/v1"},
	} {
		t.Run(test.name, func(t *testing.T) {
			envelope, err := executeFetchIntegration(test.args)
			if err != nil {
				t.Fatal(err)
			}
			if envelope.Schema != test.schema || envelope.Meta.Count == 0 || envelope.Meta.Partial || len(envelope.Errors) != 0 {
				t.Fatalf("envelope=%#v", envelope)
			}
		})
	}

	t.Run("partial", func(t *testing.T) {
		envelope, err := executeFetchIntegration([]string{"fetch", "quote", "sh:600519", "bad", "--json"})
		var commandErr *commandError
		if !errors.As(err, &commandErr) || commandErr.code != 2 {
			t.Fatalf("err=%v", err)
		}
		if envelope.Meta.Count != 1 || !envelope.Meta.Partial || len(envelope.Errors) != 1 {
			t.Fatalf("envelope=%#v", envelope)
		}
	})
}

func executeFetchIntegration(args []string) (fetchEnvelope, error) {
	root := &cobra.Command{Use: "astock", SilenceUsage: true, SilenceErrors: true}
	root.PersistentFlags().Bool("json", false, "")
	root.AddCommand(newFetchCmd())
	var out bytes.Buffer
	root.SetOut(&out)
	root.SetErr(&out)
	root.SetArgs(args)
	execErr := root.Execute()
	var envelope fetchEnvelope
	decodeErr := json.Unmarshal(out.Bytes(), &envelope)
	if decodeErr != nil {
		return envelope, decodeErr
	}
	return envelope, execErr
}
