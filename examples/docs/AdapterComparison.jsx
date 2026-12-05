import {useState} from 'react';
import AdapterExample from './AdapterExample.jsx';
export default function AdapterComparison({integration}) {
  const [selected,setSelected]=useState(integration??'vanilla');
  return <>
    {!integration&&<label className="gpc">Integration <select name="integration" value={selected} onChange={event=>setSelected(event.target.value)}>
      <option value="vanilla">JavaScript</option><option value="react">React</option>
      <option value="three">Three.js</option><option value="postprocessing">pmndrs</option>
      <option value="r3f">React Three Fiber</option><option value="glsl">Raw GLSL</option>
    </select></label>}
    <AdapterExample integration={selected}/>
  </>;
}
