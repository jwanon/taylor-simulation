import {coefficients,MAX_DEGREE} from './engine.js';
self.onmessage=event=>{
  const {id,tree,a}=event.data;
  try{const start=performance.now();const c=coefficients(tree,a,MAX_DEGREE);self.postMessage({id,c,ms:performance.now()-start});}
  catch(error){self.postMessage({id,error:error.message});}
};
