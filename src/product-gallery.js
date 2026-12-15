// Same photograph re-exported at a different size or compression; visually reviewed.
const imageAliases={
  "996a193ed74373ca0abb98e41ed8f307e69381e93fa4947c9a50d162bb6166a2": "33dbde444039322265197862d2938dc11cf9391378637fcf8ebb28bcf3821595",
  "69fa86c0d3b3985c62c032d2e27d512e695ef5235ba0e974a871faee2eab7589": "712fc93aef5b6b83bf2201156623eead0b82cde3ce36f97f2117a49dd687bdae"
}
// Cutouts are the same product pose prepared for the room designer, not another view.
// Content-addressed filenames also identify the same source stored in two folders.
export function uniqueProductImages(images=[]){
 const candidates=images.filter(im=>im&&(im.path||im.url))
 const hasPhoto=candidates.some(im=>im.role==='product')
 const seen=new Set()
 return candidates.filter(im=>{
  if(hasPhoto&&im.role==='cutout')return false
  const path=im.path||im.url
  const hash=path.match(/(?:^|\/)([a-f0-9]{64})\.(?:webp|png|jpe?g)(?:[?#].*)?$/i)?.[1]
  const identity=hash?.toLowerCase()
  const key=identity?(imageAliases[identity]||identity):path
  if(seen.has(key))return false
  seen.add(key);return true
 })
}
