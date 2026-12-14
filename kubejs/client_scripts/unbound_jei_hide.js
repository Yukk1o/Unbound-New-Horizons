// ============================================================
// 折射望远镜系物品 JEI 隐藏（2026-11-29）
//   折射望远镜已整体退役（配方全删），物品从 JEI 隐藏
//   物品本体不动（存档中已有的物品不受影响）
//   注：KubeJS 7 起事件统一为 RecipeViewerEvents（JEIAddedEvents 已废除），
//   且 removeEntries 为 Targeted 事件，第一个参数是查看器类型（'item'/'fluid'）
// ============================================================
RecipeViewerEvents.removeEntries('item', event => {
	event.remove('unbound:refractor_telescope')
	event.remove('unbound:optical_tube')
	event.remove('unbound:upgrade_reflector')
})
