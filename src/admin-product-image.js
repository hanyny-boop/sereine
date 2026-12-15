import {adminRequest} from './admin-api.js'

export const MAX_PRODUCT_IMAGE_BYTES = 8 * 1024 * 1024
export function validateProductImage(file) {
 if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Choose a JPG, PNG or WebP image. Convert HEIC photos to JPG first.')
 if (!file.size || file.size > MAX_PRODUCT_IMAGE_BYTES) throw Error('Choose an image smaller than 8 MB.')
}
export async function uploadProductImage(client, file) {
 validateProductImage(file)
 const body=new FormData();body.append('image',file)
 return adminRequest(client,body,'admin-product-image')
}
