// Planning estimates only. Each profile gives assembled size in cm, net kg,
// and the assumed packing method for a single unit.
const profiles={
 sofa:['W 220 × D 95 × H 85',55,'seating'],
 armchair:['W 75 × D 85 × H 80',19,'seating'],
 'rocking-chair':['W 70 × D 95 × H 95',14],
 'dining-chair':['W 50 × D 55 × H 80',6],
 stool:['Ø 40 × H 45',4],ottoman:['W 60 × D 50 × H 40',7],
 'coffee-table':['L 110 × W 60 × H 40',15,'flat'],
 'side-table':['Ø 45 × H 50',5],
 'dining-table':['L 180 × W 90 × H 75',47,'flat'],
 desk:['W 120 × D 60 × H 75',24,'flat'],
 'bedside-table':['W 50 × D 40 × H 55',12],
 'tv-console':['W 180 × D 40 × H 55',38],
 'chest-of-drawers':['W 80 × D 45 × H 100',42],
 shelving:['W 80 × D 30 × H 180',28,'shelf'],
 bed:['W 175 × L 215 × H 110',68,'bed'],
 'bathroom-vanity':['W 100 × D 50 × H 85',45],
 mirror:['W 70 × H 100',10,'fragile'],
 print:['W 50 × H 70',2,'fragile'],cushion:['W 45 × D 45 × H 15',0.6],
 rug:['W 160 × L 230',8,'roll'],
 'floor-lamp':['W 45 × D 45 × H 155',6,'lamp'],
 'table-lamp':['Ø 25 × H 40',1.8],
 'pendant-light':['Shade: Ø 40 × H 30',1.5],
 'wall-light':['W 25 × D 20 × H 30',1.2],
 'ceiling-light':['Ø 50 × H 30',3]
}
function sides(size){
 const {W,D,H,L,Ø}=Object.fromEntries([...size.matchAll(/([WDHLØ])\s*(\d+)/g)].map(([,key,value])=>[key,Number(value)]))
 return [L||Ø||W,L?W:Ø||D||4,H||4]
}
export function estimateParcel(product,notes={}){
 const profile=profiles[product.product_type]
 if(!profile)return {}
 const [base,kg,mode]=profile
 const size=notes.estimated_dimensions||base+' cm'
 const [x,y,z]=sides(size)
 const volume=sides(base).reduce((a,b)=>a*b)
 const material=notes.material_groups||[]
 const factor=material.includes('stone-look')?1.35:material.includes('glass-look')?1.15:1
 const net=Math.round(kg*10*(x*y*z/volume)**0.65*factor)*100
 const gross=net+Math.max(300,Math.ceil(net*(mode==='fragile'?0.2:0.1)/100)*100)
 let box=[x+6,y+6,z+6]
 if(mode==='flat')box=[x+8,y+8,22]
 if(mode==='shelf')box=[Math.max(x,z)+8,y+8,28]
 if(mode==='bed')box=[Math.max(x,z)+8,y+8,36]
 if(mode==='seating')box=[x+6,y+6,z-6] // feet removed
 if(mode==='fragile')box=[x+12,Math.max(z,y)+12,14]
 if(mode==='roll')box=[y+5,20,20]
 if(mode==='lamp')box=[Math.ceil(z/2)+8,x+8,y+8]
 const [package_cm_l,package_cm_w,package_cm_h]=box.sort((a,b)=>b-a)
 return {estimated_size:size,estimated_weight_g:net,package_g:gross,package_cm_l,package_cm_w,package_cm_h,package_estimated:true}
}
