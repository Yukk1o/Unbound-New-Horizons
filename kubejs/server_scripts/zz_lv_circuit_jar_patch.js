// ============================================================
// LV 电路标签兜底（2026-12-12 用户定案）
//   c:circuits/lv = [ltxi:t1_circuit, unbound:micro_elite_circuit]
//   电路芯片与「微型精英集成电路」配方共用：任何以电路芯片为输入的
//   配方，两种物品都能投料。
//
//   ⚠ 本脚本只处理【jar 自带、reload 前已加载】的配方（ltxi 的 32 条
//     shaped/fabricating 用到了电路芯片作输入）。这些配方各 server 脚本
//     源码里无法直接改写，只能靠 event.replaceInput。
//   ⚠ 我们在其它脚本里已逐条改成 #c:circuits/lv 的配方，其输入已是 tag，
//     不会命中下面的 item 替换，天然安全。
//   ⚠ 产出 t1 的配方（ltxi:t1_circuit 的 result）输入里根本没有 t1，
//     不会被误改。
// ============================================================
ServerEvents.recipes(event => {
	var n = event.replaceInput({ input: 'ltxi:t1_circuit' }, 'ltxi:t1_circuit', '#c:circuits/lv')
	console.info('[LV电路标签] jar 配方输入替换：电路芯片 → #c:circuits/lv，命中 ' + n + ' 条')
	var n2 = event.replaceInput({ input: 'ltxi:t2_circuit' }, 'ltxi:t2_circuit', '#c:circuits/mv')
	console.info('[MV电路标签] jar 配方输入替换：高级电路芯片 → #c:circuits/mv，命中 ' + n2 + ' 条')
})
