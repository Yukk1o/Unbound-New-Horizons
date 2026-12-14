// ============================================================
// EIO 最基础物品导管：导电合金锭 → 钢锭
//   原配方 enderio:item_conduit   BBB / CIC / BBB
//     B = conduit_binder（导管粘合剂，144 个）
//     C = c:ingots/conductive_alloy（导电合金锭 ×2）
//     I = c:ingots/pulsating_alloy（脉动合金锭）
//   新配方完全同骨架，只把 C 位换成 c:ingots/steel
//   （产物仍是 8 个，带 enderio:conduit = enderio:item 组件，原样保留）
// ============================================================
ServerEvents.recipes(event => {

	event.remove({ id: 'enderio:item_conduit' })

	event.custom({
		type: 'minecraft:crafting_shaped',
		category: 'building',
		key: {
			B: { item: 'enderio:conduit_binder' },
			C: { tag: 'c:ingots/steel' },
			I: { tag: 'c:ingots/pulsating_alloy' }
		},
		pattern: ['BBB', 'CIC', 'BBB'],
		result: {
			id: 'enderio:conduit',
			count: 8,
			components: { 'enderio:conduit': 'enderio:item' }
		}
	})

	console.info('[Unbound/EIO导管] 物品导管：导电合金锭×2 → 钢锭×2（骨架 BBB/CIC/BBB、产物 8 不变）')
})
