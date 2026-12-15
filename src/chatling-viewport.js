// Use the visible viewport so pinch zoom, panning and the keyboard leave the
// panel inside the part of the page the user can actually see.
export function chatlingViewport({width,height,left=0,top=0,layoutWidth=width,touch=false}){
 const x=Math.ceil(left),y=Math.ceil(top)
 const w=Math.max(1,Math.floor(left+width)-x),h=Math.max(1,Math.floor(top+height)-y)
 const mobile=touch&&layoutWidth<=640
 const edgeX=Math.min(20,Math.floor(w/20)),edgeY=Math.min(20,Math.floor(h/20))
 const launcherSize=Math.max(1,Math.min(55,w-edgeX*2,h-edgeY*2))
 // On short desktop windows, keep the composer accessible and use the close
 // button in the chat header instead of reserving a second row for the icon.
 const compact=!mobile&&h<470
 const bottom=mobile?0:compact?edgeY:edgeY+launcherSize+16
 const inset=mobile?0:edgeX
 const frameWidth=mobile?w:Math.min(380,w-inset*2)
 const frameHeight=mobile?h:Math.min(560,h-bottom-edgeY)
 return {width:frameWidth,height:frameHeight,left:x+w-inset-frameWidth,top:y+h-bottom-frameHeight,
  launcherLeft:x+w-edgeX-launcherSize,launcherTop:y+h-edgeY-launcherSize,launcherSize,mobile,compact}
}

export function watchChatlingViewport(win=window,doc=document){
 const viewport=win.visualViewport,root=doc.documentElement
 const touch=win.matchMedia?.('(hover: none) and (pointer: coarse)')
 let raf=0
 const update=()=>{
  raf=0
  const layoutWidth=root.clientWidth||win.innerWidth
  const box=chatlingViewport({width:Math.min(viewport?.width||layoutWidth,layoutWidth),
   height:viewport?.height||win.innerHeight,left:viewport?.offsetLeft||0,top:viewport?.offsetTop||0,
   layoutWidth,touch:touch?.matches})
  const frame=doc.getElementById('chtl-chat-iframe')
  if(frame){
   for(const key of ['width','height','left','top'])frame.style.setProperty(`--sereine-chat-${key}`,`${box[key]}px`)
   frame.dataset.sereineChatLayout=box.mobile?'mobile':box.compact?'compact':'floating'
   // Keep both the rendered box and browsing viewport synchronized in place.
   for(const key of ['width','height']){
    const value=String(box[key])
    if(frame.getAttribute(key)!==value)frame.setAttribute(key,value)
   }
  }
  const launcher=doc.getElementById('chtl-chat-icon-container')
  if(launcher){
   for(const key of ['Left','Top','Size']){
    launcher.style.setProperty(`--sereine-chat-launcher-${key.toLowerCase()}`,`${box[`launcher${key}`]}px`)
   }
  }
 }
 const schedule=()=>{if(!raf)raf=win.requestAnimationFrame(update)}
 update()
 win.addEventListener('resize',schedule)
 viewport?.addEventListener('resize',schedule)
 viewport?.addEventListener('scroll',schedule)
 touch?.addEventListener('change',schedule)
 return()=>{
  win.cancelAnimationFrame(raf)
  win.removeEventListener('resize',schedule)
  viewport?.removeEventListener('resize',schedule)
  viewport?.removeEventListener('scroll',schedule)
  touch?.removeEventListener('change',schedule)
 }
}
