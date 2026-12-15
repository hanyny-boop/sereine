// Positions are fractions of the same 3:2 canvas used by the background.
// These are visual fits, not measurements: the source catalogue has no dimensions.
export const placementLabels={floor:'On the floor',standing:'Floor mirror',tabletop:'On a tabletop',wall:'On the wall',pendant:'Pendant setting',ceiling:'Ceiling setting',rug:'On the floor'}
const fits={
 sofa:[.68,.43],armchair:[.30,.54],'dining-chair':[.25,.54],
 'rocking-chair':[.29,.54],ottoman:[.30,.30],stool:[.24,.42],
 'coffee-table':[.52,.29],'side-table':[.29,.40],'dining-table':[.58,.42],
 desk:[.59,.40],bed:[.69,.62],'bedside-table':[.30,.37],
 'chest-of-drawers':[.33,.52],'tv-console':[.68,.32],shelving:[.38,.68],
 'floor-lamp':[.26,.69],'bathroom-vanity':[.44,.48],
 'table-lamp':[.34,.48],mirror:[.36,.49],'wall-light':[.27,.41],
 'pendant-light':[.43,.52],'ceiling-light':[.41,.29],rug:[.68,.29]
}
export function cutoutAspect(product){
 const box=product?.cutoutBounds?.viewBox?.split(/\s+/).map(Number)
 if(box?.length===4&&box.every(Number.isFinite)&&box[2]>0&&box[3]>0)return box[2]/box[3]
 const g=product?.gallery?.find(g=>g.path===product.cutout_image||g.url===product.cutoutImage)
 return g?.width&&g?.height?g.width/g.height:1
}
export function placementFor(product){
 const type=product?.product_type
 if(type==='mirror')return cutoutAspect(product)<.67?'standing':'wall'
 return {'table-lamp':'tabletop','wall-light':'wall','pendant-light':'pendant','ceiling-light':'ceiling',rug:'rug'}[type]||'floor'
}
export function scenesFor(scenes,room,placement){
 return scenes.filter(s=>s.placements.includes(placement)&&(!s.rooms||s.rooms.includes(room)))
}
export function recommendedScene(scenes,room,placement){
 const available=scenesFor(scenes,room,placement)
 return available.find(s=>s.preferredRooms?.includes(room))||available[0]
}
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
export function layoutFor(product,scene,adjust={scale:1,x:0,y:0}){
 const placement=placementFor(product),aspect=cutoutAspect(product)
 const [targetWidth,maxHeight]=fits[product.product_type]||[.38,.5]
 let width=targetWidth,height=width*1.5/aspect
 if(placement==='rug'){height=.255}
 else if(height>maxHeight){height=maxHeight;width=height*aspect/1.5}
 // Wide vanities have the same presence as other large floor furniture.
 if(product.product_type==='bathroom-vanity'&&aspect>1.7){width=.63;height=Math.min(.48,width*1.5/aspect)}
 if(placement==='standing'){height=.69;width=height*aspect/1.5}
 const scale=clamp(Number(adjust.scale)||1,.7,1.3)
 width*=scale;height*=scale
 const factor=Math.min(1,.84/width,.78/height);width*=factor;height*=factor
 const baseline=placement==='tabletop'?scene.surfaceY:
   placement==='wall'?.67:
   placement==='pendant'?.15+height:
   placement==='ceiling'?.23+height:
   placement==='rug'?.91:scene.floorY
 const x=clamp(.5+(Number(adjust.x)||0),width/2+.04,.96-width/2)
 const bottom=clamp((baseline??.88)+(Number(adjust.y)||0),height+.05,.95)
 return {placement,x,bottom,width,height,top:bottom-height,shadow:['floor','standing','tabletop'].includes(placement)}
}
