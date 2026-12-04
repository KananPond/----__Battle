// Command bot 是选手包里的模板 bot（骨架）。
//
// 从 stdin 逐行读取引擎下发的回合状态 JSON，向 stdout 写一行本回合命令 JSON。
// 字段定义见 internal/protocol 与 workspace/RULES.md。
package main

import (
	"bufio"
	"encoding/json"
	"os"
)

func main() {
	sc := bufio.NewScanner(os.Stdin)
	sc.Buffer(make([]byte, 0, 1<<20), 1<<24)
	enc := json.NewEncoder(os.Stdout)

	for sc.Scan() {
		var state map[string]any
		if err := json.Unmarshal(sc.Bytes(), &state); err != nil {
			os.Exit(1)
		}

		// TODO: 根据 state 生成本回合各单位的命令。
		orders := map[string]any{
			"orders": []any{},
		}
		if err := enc.Encode(orders); err != nil {
			os.Exit(1)
		}
	}
}
