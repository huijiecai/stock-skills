package main

import (
	"errors"
	"fmt"
	"os"

	"github.com/joho/godotenv"
	"github.com/spf13/cobra"

	"github.com/huijiecai/stock/astock/internal/config"
)

// cfg 全局配置，在 main() 中初始化，子命令通过此包变量访问。
var cfg *config.Config

var rootCmd = &cobra.Command{
	Use:           "astock",
	Short:         "A股量化数据 CLI（ClickHouse + TDX）",
	Long:          `astock —— 基于 ClickHouse 的本地行情仓库 + TDX 直连工具。`,
	Version:       "0.2.0-dev",
	SilenceErrors: true,
	SilenceUsage:  true,
}

func init() {
	rootCmd.PersistentFlags().Bool("json", false, "输出 JSON 格式（供 AI/脚本消费）")
}

// isJSON 检查全局 --json flag 是否开启。
func isJSON(cmd *cobra.Command) bool {
	v, _ := cmd.Root().PersistentFlags().GetBool("json")
	return v
}

func main() {
	// 加载 .env（不存在不报错，回退环境变量默认值）
	_ = godotenv.Load()
	cfg = config.Load()

	if err := rootCmd.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(commandExitCode(err))
	}
}

// commandError lets a command report a documented non-default exit code.
// fetch uses code 2 when at least one requested item succeeded and another failed.
type commandError struct {
	code int
	msg  string
}

func (e *commandError) Error() string { return e.msg }

func commandExitCode(err error) int {
	var target *commandError
	if errors.As(err, &target) {
		return target.code
	}
	return 1
}
