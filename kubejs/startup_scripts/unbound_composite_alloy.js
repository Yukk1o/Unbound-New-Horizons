// ============================================================
// 现代化多层复合合金材料 三件套（2026-11-25 用户定稿）
//
//   名称链：复合合金锭（composite_alloy_ingot）→ 更名为「现代化多层复合合金材料」
//           新链路：三粉 →(工作台) 材料坯 →(IE 电弧炉) 材料 ×1
//
//   composite_alloy_ingot  现代化多层复合合金材料（id 保留，仅改显示名）
//   hs_iron_alloy_dust     高强度铁合金粉（EVO construction_alloy_ingot 磨成）
//   vivid_alloy_dust       生动合金粉    （EVO vivid_alloy_ingot 磨成）
//   composite_alloy_billet 现代化多层复合合金材料坯（三粉工作台合成）
//
//   贴图：tmp_dust/gen_composite_billet.py
//         · 两种粉 = MEK/IE 粉形状（dust_iron alpha）按锭色重染
//         · 坯 = 直接继承 purified_billet_iron 的轮廓/黑描边/三段明暗，主体换三色斑块
//   ⚠ 物品注册属 startup 阶段：改这里必须重启游戏，/reload 无效
//   ⚠ 本版 ItemBuilder 没有 .tooltip()，调用会让整段注册失败 —— 不要加
// ============================================================
StartupEvents.registry('item', event => {
	// 原有：复合合金锭 → 改名「现代化多层复合合金材料」（id 不变，配方/标签全部沿用）
	event.create('composite_alloy_ingot')
		.texture('kubejs:item/composite_alloy_ingot')
		.maxStackSize(64)

	// 新增：航天级复合合金材料锭（2026-11-28，现代复合锭重染钛银金铜配色；
	//       HTR 由 强化黑曜石锭+高强度铁合金锭+板岩钢锭 烧成，见 server_scripts/unbound_aerospace_alloy.js）
	event.create('aerospace_composite_ingot')
		.texture('kubejs:item/aerospace_composite_ingot')
		.maxStackSize(64)

	// 新增：两种金属粉（只能由锭在粉碎机磨成，见 server_scripts/unbound_composite_alloy.js）
	event.create('hs_iron_alloy_dust')
		.texture('kubejs:item/hs_iron_alloy_dust')
		.maxStackSize(64)

	event.create('vivid_alloy_dust')
		.texture('kubejs:item/vivid_alloy_dust')
		.maxStackSize(64)

	// 新增：材料坯（三粉在工作台压成；只能进 IE 电弧炉烧成材料）
	event.create('composite_alloy_billet')
		.texture('kubejs:item/composite_alloy_billet')
		.maxStackSize(64)

	// 新增：材料板（2026-11-25）—— 偏蓝深灰，四条产线同 IE 板规格；
	//   4 板 →(工作台 2×2) 1 现代化机器外壳
	event.create('composite_alloy_plate')
		.texture('kubejs:item/composite_alloy_plate')
		.maxStackSize(64)

	// 新增：材料棒 / 材料环（2026-11-25，用户要求；配方暂缓，先只注册物品）
	event.create('composite_alloy_rod')
		.texture('kubejs:item/composite_alloy_rod')
		.maxStackSize(64)

	event.create('composite_alloy_ring')
		.texture('kubejs:item/composite_alloy_ring')
		.maxStackSize(64)

	// 新增：航天级复合合金棒（2026-12-10 二轮，用户要求「航天级复合合金锭棒」的「棒」）
	//   锭已存在（aerospace_composite_ingot），棒补上：
	//   来源 = 板材辊压机 1 锭 + 杆模具（净零）→ 2 棒，240t / 30 FE·t
	event.create('aerospace_composite_rod')
		.texture('kubejs:item/aerospace_composite_rod')
		.maxStackSize(64)

	// 新增：环模具（2026-11-25）—— 冲压机压材料环专用
	//   IE 原生模具只有 板/棒/齿轮/线缆/弹壳/打包/解包，没有环模 → 自制
	//   与 cube_mold / bolt_mold 同规格：模具属工具，最大堆叠 1
	//   贴图：tmp_dust/gen_ring_mold.py（钢板 + 亮色圆环浮雕 + 1px 纯黑外框）
	event.create('ring_mold')
		.texture('kubejs:item/ring_mold')
		.maxStackSize(1)

	// 新增：条模具（2026-12-04）—— 流体固化机的长条腔模具
	//   用途：四氟乙烯 100mB → 四氟乙烯条（jar 侧 FluidSolidifierBlockEntity 的配方表按 id 匹配）
	//   与 ring_mold / bolt_mold 同规格：模具属工具，固化时只判定不消耗，最大堆叠 1
	//   贴图：tmp_tex/gen_rod_mold.py（钢板 + 中央竖条腔，沿用环模具配色）
	event.create('rod_mold')
		.texture('kubejs:item/rod_mold')
		.maxStackSize(1)

	// 剪线钳专用模具（2026-12-13）：装配台模具蓝图（钢板+剪线钳）产出，属工具不消耗，堆叠 1
	//   cutter_head_mold：冲压机压复合/钛钳头；cutter_grip_mold：流体固化机成型电木/橡胶/PTFE 握把
	event.create('cutter_head_mold')
		.texture('kubejs:item/cutter_head_mold')   // 专用：交叉钳口型腔
		.maxStackSize(1)
	event.create('cutter_grip_mold')
		.texture('kubejs:item/cutter_grip_mold')   // 专用：双 C 握把型腔
		.maxStackSize(1)

	// 电极模具（2026-12-16 用户定稿）：冲压机压阳极芯/阴极芯专用
	//   贴图：tmp_tex/gen_electrode_mold.py（钢板 + 双竖电极型腔 + 1px 纯黑外框）
	//   与 cube_mold / bolt_mold 同规格：属工具、不消耗、最大堆叠 1
	event.create('electrode_mold')
		.texture('kubejs:item/electrode_mold')
		.maxStackSize(1)

	console.info('[现代化复合合金] 注册 材料锭 + 2 粉 + 材料坯 + 材料板 + 材料棒 + 材料环 + 环模具 + 条模具 + 剪线钳头/把模具 + 电极模具')
})
