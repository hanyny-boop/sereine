// Opt-in local QA instrumentation. No data is transmitted or stored.
if (['127.0.0.1','localhost'].includes(location.hostname) && new URLSearchParams(location.search).has('performance-audit')) {
 const metrics={url:location.pathname,lcp:0,cls:0,longTasks:0,blockingMs:0}, shifts=[]
 const observers=[]
 for(const type of ['largest-contentful-paint','layout-shift','longtask'])try{
  const observer=new PerformanceObserver(list=>{for(const entry of list.getEntries()){
   if(type==='largest-contentful-paint')metrics.lcp=Math.round(entry.startTime)
   if(type==='layout-shift'&&!entry.hadRecentInput){metrics.cls+=entry.value;shifts.push({value:entry.value,sources:entry.sources?.map(s=>({element:s.node?.className||s.node?.nodeName,from:s.previousRect?.y,to:s.currentRect?.y}))})}
   if(type==='longtask'){metrics.longTasks++;metrics.blockingMs+=Math.max(0,entry.duration-50)}
  }});observer.observe({type,buffered:true});observers.push(observer)
 }catch{}
 setTimeout(()=>{const nav=performance.getEntriesByType('navigation')[0],paint=performance.getEntriesByType('paint').find(e=>e.name==='first-contentful-paint');console.info('SEREINE_PERFORMANCE '+JSON.stringify({...metrics,cls:+metrics.cls.toFixed(4),blockingMs:Math.round(metrics.blockingMs),fcp:paint?Math.round(paint.startTime):null,domReady:nav?Math.round(nav.domContentLoadedEventEnd):null,transferredBytes:performance.getEntriesByType('resource').reduce((n,e)=>n+e.transferSize,0),viewport:innerWidth,shifts:shifts.sort((a,b)=>b.value-a.value).slice(0,5)}));for(const observer of observers)observer.disconnect()},8000)
}
