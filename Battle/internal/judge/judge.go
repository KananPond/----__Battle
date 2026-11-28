// Package judge 负责运行 bot 进程、校验协议、限制用时并做确定性复核。
//
// 借鉴 war-of-desert：bot 以独立进程运行，stdin/stdout JSON 通信，
// 超时/崩溃按规则判罚，同种子对局应得到逐字节一致的结果。
package judge
