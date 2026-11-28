// Command arena 是赛事的命令行入口（骨架）。
package main

import (
	"fmt"
	"os"
)

func main() {
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}
	switch os.Args[1] {
	case "build":
		fmt.Println("[骨架] TODO: 编译 bot 并封存源码哈希")
	case "check":
		fmt.Println("[骨架] TODO: 自检并跑一局")
	case "plan":
		fmt.Println("[骨架] TODO: 生成赛程")
	case "run":
		fmt.Println("[骨架] TODO: 运行对局")
	case "rate":
		fmt.Println("[骨架] TODO: Glicko-2 天梯评分")
	default:
		usage()
		os.Exit(2)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "用法: arena <build|check|plan|run|rate>")
}
