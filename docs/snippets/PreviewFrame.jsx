
export function PreviewFrame({html,title,height}) {
  const frame=useRef(null);
  const [measuredHeight,setHeight]=useState(height),[expanded,setExpanded]=useState(false);
  const sync=()=>frame.current?.contentWindow?.postMessage({type:'shader-docs-theme',dark:document.documentElement.classList.contains('dark')},'*');
  useEffect(()=>{
    const observer=new MutationObserver(sync);
    const receive=event=>{
      if(event.source!==frame.current?.contentWindow)return;
      if(event.data?.type==='shader-docs-size'&&Number.isFinite(event.data.height))setHeight(Math.max(200,Math.min(30000,Math.ceil(event.data.height))));
      if(event.data?.type==='shader-docs-inspector')setExpanded(event.data.open===true);
    };
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    window.addEventListener('message',receive);sync();
    return()=>{observer.disconnect();window.removeEventListener('message',receive);};
  },[]);
  useEffect(()=>{
    if(!expanded)return;
    const element=frame.current,previous=document.body.style.overflow;document.body.style.overflow='hidden';
    if('popover' in HTMLElement.prototype){element.setAttribute('popover','manual');element.showPopover();}
    return()=>{if(element.hasAttribute('popover')){element.hidePopover();element.removeAttribute('popover');}document.body.style.overflow=previous;};
  },[expanded]);
  return <div style={{height:measuredHeight}}><iframe ref={frame} title={title} onLoad={sync} style={{width:'100%',height:expanded?'100dvh':measuredHeight,border:0,borderRadius:expanded?0:16,colorScheme:'inherit',...(expanded?{position:'fixed',inset:0,zIndex:9999,margin:0,padding:0,maxWidth:'none',maxHeight:'none'}:{})}} srcDoc={html}/></div>;
}
