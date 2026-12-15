const surfaces={cream:'Wood',sun:'Neutral',bathroom:'Stone',tabletop:'Wood',ceiling:'Neutral','linen-oak':'Wood','warm-walnut':'Wood','ivory-limestone':'Stone','travertine-tabletop':'Stone'}
export const backgroundSurface=scene=>surfaces[scene.id]||'Neutral'
export const backgroundCategories=scenes=>['All',...new Set(scenes.map(backgroundSurface))]
export const filterBackgrounds=(scenes,value)=>scenes.filter(scene=>value==='All'||backgroundSurface(scene)===value)
