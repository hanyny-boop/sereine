export const colorOptions=[
 {id:'white',label:'White / ivory',swatch:'#f1eee5'},
 {id:'beige',label:'Beige / taupe',swatch:'#cbbca5'},
 {id:'grey',label:'Grey',swatch:'#898b89'},
 {id:'black',label:'Black / charcoal',swatch:'#292929'},
 {id:'brown',label:'Brown / wood tones',swatch:'#855b3d'},
 {id:'green',label:'Green / olive',swatch:'#748269'},
 {id:'blue',label:'Blue',swatch:'#617d94'},
 {id:'pink',label:'Pink / rose',swatch:'#bd8d91'},
 {id:'purple',label:'Plum',swatch:'#674b63'},
 {id:'red',label:'Red',swatch:'#964337'},
 {id:'terracotta',label:'Rust / terracotta',swatch:'#b57050'},
 {id:'yellow',label:'Yellow / ochre',swatch:'#b99a42'},
 {id:'gold',label:'Gold tone',swatch:'#b2995e'},
 {id:'silver',label:'Silver tone',swatch:'#b7babd'},
 {id:'clear',label:'Clear / translucent',swatch:'linear-gradient(135deg,#fff 45%,#dce1e1 50%,#fff 55%)'}
]
export const materialOptions=[
 {id:'wood-look',label:'Wood finish'},
 {id:'upholstery',label:'Fabric upholstery'},
 {id:'leather-look',label:'Leather look'},
 {id:'woven-look',label:'Woven texture'},
 {id:'textile',label:'Textile'},
 {id:'metal-look',label:'Metal finish'},
 {id:'glass-look',label:'Glass look'},
 {id:'stone-look',label:'Stone look'},
 {id:'mirror',label:'Mirror'},
 {id:'smooth-finish',label:'Smooth finish'}
]
const legacyColors={white:'white',ivory:'white',cream:'white',beige:'beige',taupe:'beige',sand:'beige',grey:'grey',gray:'grey',charcoal:'black',black:'black',brown:'brown',wood:'brown',green:'green',olive:'green',blue:'blue',pink:'pink',rose:'pink',plum:'purple',red:'red',rust:'terracotta',terracotta:'terracotta',yellow:'yellow',ochre:'yellow',gold:'gold',silver:'silver',clear:'clear'}
export function productAttributes(product,notes={}){
 const supplied=(product.colors||[]).map(x=>String(x).trim()).filter(Boolean)
 const groups=supplied.length?[...new Set(supplied.flatMap(c=>c.toLowerCase().split(/[\s/,-]+/).map(x=>legacyColors[x]).filter(Boolean)))]:notes.color_groups||[]
 return {colors:supplied.length?supplied:groups.map(id=>colorOptions.find(c=>c.id===id)?.label).filter(Boolean),colorGroups:groups,materialGroups:notes.material_groups||[]}
}
// Multiple choices within a group are alternatives; different groups intersect.
export const matchesAttributes=(p,colors=[],materials=[])=>
 (!colors.length||colors.some(c=>p.colorGroups?.includes(c)))&&(!materials.length||materials.some(m=>p.materialGroups?.includes(m)))
