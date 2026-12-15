import {translate as uiText,useLanguage,localeTag} from './i18n'
import React,{useEffect,useState} from 'react'
import {mediaUrl} from './catalog'
import {validateProductImage} from './admin-product-image'

export default function AdminProductImage({value,file,onFile,onChange,disabled}) {useLanguage();
 const [preview,setPreview]=useState(''),[error,setError]=useState('')
 useEffect(()=>{
  setError('')
  if(!file){setPreview('');return}
  const url=URL.createObjectURL(file);setPreview(url)
  return()=>URL.revokeObjectURL(url)
 },[file,value])
 function choose(event){
  const selected=event.target.files?.[0];event.target.value=''
  if(!selected)return
  try{validateProductImage(selected);setError('');onFile(selected)}catch(e){setError(e.message)}
 }
 return <fieldset className="admin-product-image" disabled={disabled}>
  <legend>{uiText("Product image")}</legend>
  <div className="admin-image-preview">{preview||value?<img src={preview||mediaUrl(value)} alt={uiText("Product image preview")} onError={()=>setError('This image could not be displayed. Choose another image or check the URL.')}/>:<span>{uiText("No image selected")}</span>}</div>
  <div className="admin-image-controls">
   <label>{uiText("Choose an image")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={choose}/></label>
   <p>{uiText("JPG, PNG or WebP · up to 8 MB. The image uploads when you save the product.")}</p>
   {file&&<p role="status">{uiText("Selected: ")}{uiText(file.name)} <button type="button" onClick={()=>onFile(null)}>{uiText("Undo selection")}</button></p>}
   <details><summary>{uiText("Or use an existing image URL")}</summary><label>{uiText("Image URL or catalogue path")}<input value={value||''} onChange={e=>{onFile(null);onChange(e.target.value)}} placeholder={uiText("https://…")}/></label></details>
   {error&&<p className="error" role="alert">{uiText(error)}</p>}
  </div>
 </fieldset>
}
