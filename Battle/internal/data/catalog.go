// Package data 存放真实装备数据（中美俄均使用各自外贸/对外军售型号）。
//
// 每件装备/武器用分级数值 + 置信度 + 出处描述，避免伪精确。
package data

// Confidence 表示数据置信度。
type Confidence string

const (
	ConfidenceHigh Confidence = "high"
	ConfidenceMid  Confidence = "mid"
	ConfidenceLow  Confidence = "low"
)

// TODO: 定义 Weapon / Platform / SquadLoadout 等数据表与分级字段。
