import {translate as uiText,useLanguage,localeTag} from './i18n'
import RoomFilter from './RoomFilter'
import {backgroundCategories,filterBackgrounds} from './room-background-filter'
import {Price} from './Promotions'
import React,{useEffect,useRef,useState} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {ArrowLeft,ChevronLeft,ChevronRight,ChevronDown,SlidersHorizontal,Heart,Plus,Maximize2,RotateCcw,X} from 'lucide-react'
import {rooms,vnd,canBuy,productMeta,roomProducts,mediaUrl} from './catalog'
import suppliedScenes from './room-scenes.json'
import {placementFor,placementLabels,scenesFor,recommendedScene,layoutFor} from './room-layout'
import './room-designer.css'
export const roomPath=name=>`/rooms/${name.toLowerCase().replaceAll(' ','-')}`
const scenes=suppliedScenes.map(s=>({...s,src:mediaUrl(s.src)}))
const defaultFit={scale:1,x:0,y:0}
function Cutout({product,flat=false}){useLanguage();
 const bounds=product.cutoutBounds
 if(!bounds)return <img src={product.cutoutImage} alt={product.name} draggable="false"/>
 if(flat){
  const [x,y,w,h]=bounds.viewBox.split(/\s+/).map(Number),steps=64
  // Project the existing rug onto the floor: the far edge is smaller.
  // Small SVG strips preserve the whole pattern instead of clipping its edges.
  const project=t=>t/(1+.25*(1-t))
  return <svg viewBox="0 0 1000 500" preserveAspectRatio="none" role="img" aria-label={product.name}>{Array.from({length:steps},(_,i)=>{
   const a=i/steps,b=(i+1)/steps,scale=1/(1+.25*(1-(a+b)/2))
   return <svg key={i} x={(1-scale)*500} y={project(a)*500} width={scale*1000} height={(project(b)-project(a))*500+.2} viewBox={`${x} ${y+a*h} ${w} ${h/steps}`} preserveAspectRatio="none" style={{overflow:'hidden'}} aria-hidden="true"><image href={product.cutoutImage} width={bounds.width} height={bounds.height}/></svg>
  })}</svg>
 }
 return <svg viewBox={bounds.viewBox} preserveAspectRatio={flat?'none':'xMidYMid meet'} role="img" aria-label={product.name}><image href={product.cutoutImage} width={bounds.width} height={bounds.height}/></svg>
}
function SceneCanvas({product,scene,fit,lighting,onOpen,onMove}){useLanguage();
 const layout=layoutFor(product,scene,fit),wallZoom=layout.placement==='wall'?(scene.wallZoom||1):1
 const position={left:`${layout.x*100}%`,top:`${layout.bottom*100}%`,width:`${layout.width*100}%`,height:`${layout.height*100}%`}
 return <div className="rd-canvas" tabIndex={0} role="region" aria-label={uiText(`${product.name} · ${placementLabels[layout.placement]}`)} onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==='ArrowRight'){e.preventDefault();onMove(1)}if(e.key==='ArrowLeft'){e.preventDefault();onMove(-1)}}} data-placement={layout.placement}>
  <img className="rd-backdrop" src={scene.src} alt={uiText(scene.description||scene.name)} style={{transform:`scale(${wallZoom})`,transformOrigin:'50% 15%'}} draggable="false"/>
  {layout.shadow&&<span className="rd-contact-shadow" style={{left:position.left,top:position.top,width:`${layout.width*74}%`}} aria-hidden="true"/>}
  <button type="button" className={`rd-placed-product rd-placement-${layout.placement}`} style={position} aria-label={uiText(`View ${product.name} details`)} onClick={onOpen}><Cutout product={product} flat={layout.placement==='rug'}/></button>
  <div className={`rd-light-wash rd-light-${lighting}`} aria-hidden="true"/>
 </div>
}
export default function RoomDesigner({products,add,toggleWish,wish,catalogLoading=false}){useLanguage();
 const path=useLocation().pathname,room=rooms.find(r=>roomPath(r.name)===path)
 const [selection,setSelection]=useState({path:'',category:'All',index:0}),[detail,setDetail]=useState(false),[panel,setPanel]=useState('products')
 const [backgroundFilter,setBackgroundFilter]=useState({context:'',value:'All'})
 const [sceneChoice,setSceneChoice]=useState(null),[adjustment,setAdjustment]=useState(null)
 const [lighting,setLighting]=useState('natural'),[custom,setCustom]=useState(null),[uploadError,setUploadError]=useState('')
 const zoom=useRef(null),category=selection.path===path?selection.category:'All'
 useEffect(()=>()=>{if(custom?.src)URL.revokeObjectURL(custom.src)},[custom])
 useEffect(()=>{setDetail(false);zoom.current?.close()},[path])
 const allPieces=room?roomProducts(products,room.slug):[],categories=['All',...new Set(allPieces.map(p=>p.typeLabel))]
 const pieces=allPieces.filter(p=>category==='All'||p.typeLabel===category)
 const index=Math.min(selection.path===path?selection.index:0,Math.max(0,pieces.length-1)),product=pieces[index]
 const placement=placementFor(product),context=`${room?.slug}:${placement}`,options=scenesFor(scenes,room?.slug,placement)
 const surface=backgroundFilter.context===context?backgroundFilter.value:'All',backgroundOptions=filterBackgrounds(options,surface)
 const selectedScene=sceneChoice?.context===context?(sceneChoice.id==='custom'?custom:options.find(s=>s.id===sceneChoice.id)):null
 const scene=selectedScene||recommendedScene(scenes,room?.slug,placement)
 const fitKey=`${room?.slug}:${product?.id}:${scene?.id}:${custom?.src||''}`,fit=adjustment?.key===fitKey?adjustment:defaultFit
 function choose(i){setSelection({path,category,index:i});setDetail(false)}
 function move(delta){if(pieces.length>1)choose((index+delta+pieces.length)%pieces.length)}
 function changeFit(name,value){setAdjustment({...fit,key:fitKey,[name]:Number(value)})}
 function uploadBackground(e){
  const file=e.target.files?.[0];if(!file)return
  if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)||file.size>10*1024*1024){setUploadError('Choose a JPG, PNG, WebP or AVIF image under 10 MB.');return}
  setUploadError('');const src=URL.createObjectURL(file)
  setCustom({id:'custom',name:'Your room',src,floorY:.87,surfaceY:.68,wallZoom:1,description:'Your uploaded room'})
  setSceneChoice({context,id:'custom'})
 }
 if(!room)return <main className="section page-start"><h1>{uiText("Room not found.")}</h1><Link to="/rooms">{uiText("Back to rooms")}</Link></main>
 return <main className="room-designer">
  <header className="rd-header"><Link className="rd-back" to="/rooms"><ArrowLeft size={16}/>{uiText(" All rooms")}</Link><nav aria-label={uiText("Choose room")}>{rooms.map(r=><Link key={r.slug} aria-current={r.slug===room.slug?'page':undefined} to={roomPath(r.name)}>{uiText(r.name)}</Link>)}</nav></header>
  <div className="rd-heading"><div><p className="rd-eyebrow">{uiText(room.copy)}</p><h1>{uiText(room.name)}<em>{uiText(" Make it yours.")}</em></h1></div><p>{uiText("Find the piece. Feel it in your space.")}</p></div>
  {catalogLoading&&!product?<div className="rd-empty" role="status">{uiText("Loading pieces…")}</div>:!product||!scene?<div className="rd-empty"><h2>{uiText("No pieces available for this room.")}</h2><Link to="/shop">{uiText("Explore the shop")}</Link></div>:<div className="rd-workspace">
   <section className="rd-preview" aria-label={uiText(`${uiText(room.name)} product collection`)}>
    <div className="rd-scene"><SceneCanvas product={product} scene={scene} fit={fit} lighting={lighting} onOpen={()=>setDetail(true)} onMove={move}/><div className="rd-scene-badge"><span/>{uiText(placementLabels[placement])}</div><button className="rd-enlarge" type="button" onClick={()=>zoom.current?.showModal()} aria-label={uiText("Enlarge room preview")}><Maximize2 size={17}/></button></div>
    <div className="rd-preview-caption"><div><small>{uiText(scene.name)}</small><strong>{product.name}</strong></div><div className="rd-navigation"><button type="button" aria-label={uiText("Previous product")} disabled={pieces.length<2} onClick={()=>move(-1)}><ChevronLeft size={20}/></button><span>{uiText(String(index+1).padStart(2,'0'))} / {uiText(String(pieces.length).padStart(2,'0'))}</span><button type="button" aria-label={uiText("Next product")} disabled={pieces.length<2} onClick={()=>move(1)}><ChevronRight size={20}/></button></div></div>
    <details className="rd-fit-controls" key={fitKey}><summary><span className="rd-fit-icon" aria-hidden="true"><SlidersHorizontal size={21}/></span><span className="rd-fit-copy"><strong>{uiText("Adjust position & size")}</strong><small>{uiText("Move and resize this piece")}</small></span><ChevronDown className="rd-fit-chevron" size={21} aria-hidden="true"/></summary><div className="rd-sliders">
     <label>{uiText("Size ")}<output>{uiText(Math.round(fit.scale*100))}%</output><input aria-label={uiText("Product size")} type="range" min=".7" max="1.3" step=".02" value={fit.scale} onChange={e=>changeFit('scale',e.target.value)}/></label>
     <label>{uiText("Left / right")}<input aria-label={uiText("Horizontal position")} type="range" min="-.16" max=".16" step=".01" value={fit.x} onChange={e=>changeFit('x',e.target.value)}/></label>
     <label>{uiText("Up / down")}<input aria-label={uiText("Vertical position")} type="range" min="-.15" max=".08" step=".01" value={fit.y} onChange={e=>changeFit('y',e.target.value)}/></label>
     <button type="button" className="rd-reset" onClick={()=>setAdjustment(null)}><RotateCcw size={14}/>{uiText(" Reset fit")}</button>
    </div></details>
    <p className="rd-disclaimer">{uiText("A visual styling preview. Confirm product dimensions before choosing your space.")}</p>
   </section>
   <aside className="rd-panel">
    <div className="rd-panel-tabs" role="tablist" aria-label={uiText("Room tools")} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?'products':e.key==='End'?'backgrounds':panel==='products'?'backgrounds':'products';setPanel(next);e.currentTarget.querySelectorAll('[role=tab]')[next==='products'?0:1]?.focus()}}}>
     <button id="rd-products-tab" role="tab" aria-controls="rd-tools-panel" tabIndex={panel==='products'?0:-1} aria-selected={panel==='products'} onClick={()=>setPanel('products')}>{uiText("Products ")}<span>{uiText(allPieces.length)}</span></button>
     <button id="rd-backgrounds-tab" role="tab" aria-controls="rd-tools-panel" tabIndex={panel==='backgrounds'?0:-1} aria-selected={panel==='backgrounds'} onClick={()=>setPanel('backgrounds')}>{uiText("Backgrounds")}</button>
    </div>
    <div id="rd-tools-panel" role="tabpanel" aria-labelledby={panel==='products'?'rd-products-tab':'rd-backgrounds-tab'}>
    {panel==='products'?<section className="rd-products" aria-label={uiText("Products in this room")}>
     <div className="rd-products-heading"><h2>{uiText("Find your piece")}</h2></div>
     <div className="rd-filter-toolbar"><RoomFilter key={path} label="Category" value={category} options={categories} onChange={type=>{setSelection({path,category:type,index:0});setDetail(false)}}/><span className="rd-filter-count" role="status">{uiText(`${pieces.length} ${pieces.length===1?'piece':'pieces'}`)}</span></div>
     <nav className="rd-catalog" aria-label={uiText("Preview products")}>{pieces.map((p,i)=><button key={p.id} type="button" className={i===index?'is-active':''} aria-pressed={i===index} onClick={()=>choose(i)}><div className="rd-card-image"><Cutout product={p}/></div><span className="rd-card-copy"><small>{uiText(p.typeLabel)}</small><span>{p.name}</span><Price product={p}/></span></button>)}</nav>
    </section>:<section className="rd-background-options" aria-label={uiText("Room backgrounds")}>
     <div className="rd-products-heading"><h2>{uiText("A setting that fits.")}</h2></div><p>{uiText("Choose a background suited to this piece. The view adapts to its placement.")}</p>
     <button className="rd-auto-scene" type="button" aria-pressed={!selectedScene} onClick={()=>{setSceneChoice(null);setAdjustment(null)}}>{uiText("Use recommended setting ")}<span>↗</span></button>
     <div className="rd-filter-toolbar"><RoomFilter key={context} label="Surface" value={surface} options={backgroundCategories(options)} onChange={value=>setBackgroundFilter({context,value})}/><span className="rd-filter-count" role="status">{uiText(`${backgroundOptions.length} ${backgroundOptions.length===1?'background':'backgrounds'}`)}</span></div>
     <div className="rd-background-grid">{backgroundOptions.map(bg=><button key={bg.id} type="button" aria-pressed={scene.id===bg.id} onClick={()=>setSceneChoice({context,id:bg.id})}><img src={bg.src} alt=""/><span>{uiText(bg.name)}</span><small>{uiText(bg.caption)}</small></button>)}</div>
     <fieldset className="rd-light-options"><legend>{uiText("Light & atmosphere")}</legend>{['natural','warm','soft'].map(v=><button key={v} type="button" aria-pressed={lighting===v} onClick={()=>setLighting(v)}>{uiText(v==='natural'?'Daylight':v==='warm'?'Warm':'Soft')}</button>)}</fieldset>
     <details className="rd-upload-options"><summary>{uiText("Try your own room")}</summary><label className="rd-upload">{uiText("Choose a room photo")}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={uploadBackground}/></label><small>{uiText("Your photo stays in this browser. Use position & size to fit your own room.")}</small>{custom&&<button type="button" className="rd-custom-choice" onClick={()=>setSceneChoice({context,id:'custom'})}>{uiText("Use your room")}</button>}{uploadError&&<p role="alert">{uiText(uploadError)}</p>}</details>
    </section>}
    </div>
    <section className="rd-info" aria-live="polite"><div className="rd-info-top"><span>{uiText(product.typeLabel)}</span><button type="button" className="rd-wish" onClick={()=>toggleWish(product.id)} aria-label={uiText(`${wish.includes(product.id)?'Remove from':'Add to'} wishlist`)} aria-pressed={wish.includes(product.id)}><Heart size={18} fill={wish.includes(product.id)?'currentColor':'none'}/></button></div>
     <h2>{product.name}</h2><p>{uiText(productMeta(product))}</p><Price product={product} className="rd-price"/>{product.price_status==='indicative'&&<p className="price-note">{uiText("Indicative price")}</p>}
     <button className="rd-primary" type="button" disabled={!canBuy(product)} onClick={()=>add(product.id)}>{uiText(canBuy(product)?'Add to cart':'Unavailable')}<Plus size={18}/></button>
     <button className="rd-detail-toggle" type="button" aria-expanded={detail} onClick={()=>setDetail(v=>!v)}>{uiText(detail?'Hide details':'Product details')} <span>{uiText(detail?'−':'+')}</span></button>{detail&&<p className="rd-description">{uiText(product.description)}</p>}
    </section>
   </aside>
  </div>}
  {product&&scene&&<dialog className="rd-zoom-dialog" ref={zoom}><header><strong>{product.name}</strong><button type="button" onClick={()=>zoom.current.close()} aria-label={uiText("Close enlarged preview")}><X size={22}/></button></header><SceneCanvas product={product} scene={scene} fit={fit} lighting={lighting} onOpen={()=>zoom.current.close()} onMove={move}/><p>{uiText(scene.name)} · {uiText(placementLabels[placement])}</p></dialog>}
 </main>
}
