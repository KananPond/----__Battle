/**
 * 样例 State / Orders。形状与 RULES.md R-9.1 / R-9.2 一致，用于测试与演示。
 */

/**
 * @typedef {Object} Unit
 * @property {string} id
 * @property {string} kind
 * @property {'squad'|'team'|'straggler'} [form]
 * @property {string|null} [parent]
 * @property {[number,number]} pos
 * @property {number} [facing]
 * @property {'march'|'combat'} [posture]
 * @property {boolean} [concealed]
 * @property {number} suppression
 * @property {'formed'|'shaken'|'rout'} cohesion
 * @property {number} [strength]
 * @property {boolean} in_net
 * @property {Record<string,number>} [ammo]
 * @property {Record<string,number>} [supply]
 * @property {{order_id:string, ready_turn:number, delay:number}|null} [pending]
 */

/** 地图规模，与 R-1.1 一致。 */
const GRID_REF = { cols: 30, rows: 30 };

/**
 * 一帧完整的 State 样例。
 * @returns {object}
 */
export function sampleState() {
  return {
    version: 1,
    turn: 7,
    phase: 'planning',
    side: 'blue',
    units: /** @type {Unit[]} */ ([
      {
        id: 'b-101',
        kind: 'cn_rifle_squad',
        form: 'squad',
        parent: null,
        pos: [12, 8],
        facing: 90,
        posture: 'combat',
        concealed: false,
        suppression: 0.3,
        cohesion: 'formed',
        strength: 6,
        in_net: true,
        ammo: { small_arms: 9, atgm: 1 },
        pending: { order_id: 'o-7', ready_turn: 8, delay: 1 },
      },
      {
        id: 'b-102a',
        kind: 'cn_rifle_squad',
        form: 'team',
        parent: 'b-102',
        pos: [12, 9],
        facing: 90,
        posture: 'combat',
        concealed: false,
        suppression: 0.6,
        cohesion: 'shaken',
        strength: 2,
        in_net: true,
        ammo: { small_arms: 4 },
        pending: null,
      },
      {
        id: 'b-103',
        kind: 'cn_rifle_squad',
        form: 'squad',
        parent: null,
        pos: [11, 8],
        facing: 90,
        posture: 'combat',
        concealed: false,
        suppression: 0,
        cohesion: 'formed',
        strength: 6,
        in_net: true,
        ammo: { small_arms: 12, atgm: 1 },
        pending: null,
      },
      {
        id: 'b-201',
        kind: 'cn_vt4',
        pos: [14, 8],
        facing: 90,
        posture: 'combat',
        concealed: false,
        suppression: 0,
        cohesion: 'formed',
        in_net: true,
        ammo: { ap: 12, he: 8, smoke: 2 },
        pending: null,
      },
      {
        id: 'b-901',
        kind: 'cn_supply_truck',
        pos: [13, 8],
        posture: 'march',
        suppression: 0,
        cohesion: 'formed',
        in_net: true,
        supply: { ap: 40, he: 48, atgm: 8, smoke: 12, small_arms: 60 },
        supply_max_targets: 3,
      },
      {
        id: 'b-801',
        kind: 'cn_plz52',
        pos: [8, 3],
        facing: 90,
        posture: 'combat',
        suppression: 0,
        cohesion: 'formed',
        in_net: true,
        ammo: { he: 24, smoke: 6 },
      },
      {
        id: 'b-hq',
        kind: 'cn_battalion_hq',
        pos: [10, 2],
        suppression: 0,
        cohesion: 'formed',
        in_net: true,
        supply: { ap: 20, he: 24, atgm: 4, smoke: 6, small_arms: 30 },
        supply_max_targets: 1,
      },
    ]),
    visible_enemies: [
      {
        id: 'r-204',
        cls: 'vehicle',
        kind: 'mbt',
        pos: [15, 9],
        confidence: 'identified',
        facing: 270,
        stale: false,
        last_seen_turn: 6,
      },
      {
        id: 'r-301',
        cls: 'inf',
        pos: [16, 10],
        confidence: 'last_known',
        stale: true,
        last_seen_turn: 4,
      },
    ],
    terrain: { grid: [GRID_REF.cols, GRID_REF.rows], cells: [] },
    objectives: [
      { id: 'O1', pos: [15, 20], owner: 'neutral' },
      { id: 'O2', pos: [20, 10], owner: 'blue' },
      { id: 'O3', pos: [13, 28], owner: 'neutral' },
      { id: 'O4', pos: [6, 2], owner: 'red' },
      { id: 'O5', pos: [22, 27], owner: 'neutral' },
    ],
    friendly_fire_warning: [
      { order_id: 'ind-12', cause: 'FF-IND', friendlies_in_radius: 2, estimated_p_ff: 0.21 },
    ],
    rejections: [{ order_id: 'ind-13', reason: 'FF-BLOCKED' }],
  };
}

/**
 * 一帧 Orders 样例，覆盖全部命令类型。
 * @returns {object}
 */
export function sampleOrders() {
  return {
    orders: [
      { id: 'o-1', unit: 'b-101', type: 'move', path: [[12, 8], [12, 9], [12, 10]] },
      { id: 'o-2', unit: 'b-201', type: 'fire', target: 'r-204', ammo: 'ap' },
      { id: 'o-3', unit: 'b-103', type: 'overwatch', sector: [60, 120] },
      { id: 'o-4', unit: 'b-102a', type: 'conceal' },
      { id: 'o-5', unit: 'b-901', type: 'supply', targets: ['b-101', 'b-102a'] },
      {
        id: 'o-6',
        unit: 'b-801',
        type: 'indirect_fire',
        target_pos: [16, 10],
        rounds: 6,
        accept_fratricide: false,
        abort_if_warning: true,
      },
      { id: 'o-7', unit: 'b-201', type: 'posture', value: 'combat' },
      { id: 'o-8', unit: 'b-hq', type: 'guide' },
      { id: 'o-9', unit: 'b-801', type: 'abort', order_id: 'ind-12' },
    ],
  };
}

/**
 * 一份最小的合法 orbat（M1 只校验结构，不做预算裁决）。
 * @returns {object}
 */
export function sampleOrbat() {
  return {
    version: 1,
    side: 'blue',
    country: 'CN',
    companies: [
      {
        id: 'c1',
        hq: 'b-c1hq',
        units: ['b-101', 'b-102', 'b-201', 'b-901'],
      },
    ],
    units: [
      { id: 'b-hq', kind: 'cn_battalion_hq' },
      { id: 'b-c1hq', kind: 'cn_company_hq' },
      { id: 'b-101', kind: 'cn_rifle_squad' },
      { id: 'b-102', kind: 'cn_rifle_squad' },
      { id: 'b-201', kind: 'cn_vt4' },
      { id: 'b-901', kind: 'cn_supply_truck' },
    ],
  };
}
