import reviewedPhotos from './mood-product-photos.json'

export function moodPieces(products, mood) {
  return mood.ids.map(id => products.find(p => p.id === id && p.active !== false)).filter(Boolean)
}

export function moodPhotos(product) {
  if (!product) return []
  const photos = [{url: product.image, label: 'Product photo', kind: 'product'}]
  const reviewed = reviewedPhotos[product.id]
  const photo = reviewed && product.gallery?.find(photo => photo.url?.split('?')[0].endsWith(`/${reviewed.path}`))
  if (photo && photo.url !== product.image) photos.push({url: photo.url, label: reviewed.label, kind: 'scene'})
  return photos
}
