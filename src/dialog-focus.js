// Keep keyboard navigation inside our native dialogs, including Safari.
export function trapDialogFocus(event){
 if(event.key!=='Tab')return
 const nodes=[...event.currentTarget.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex="0"]')].filter(el=>el.getClientRects().length)
 const first=nodes[0],last=nodes[nodes.length-1]
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
}
