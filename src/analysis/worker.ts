/// <reference lib="webworker" />
import { parseBlob } from 'music-metadata';
import { analyzePCM } from './math';
self.onmessage=async({data})=>{
  const {id,kind}=data;
  try {
    if(kind==='metadata') {const m=await parseBlob(data.file,{skipCovers:false});const picture=m.common.picture?.[0];self.postMessage({id,result:{title:m.common.title,artist:m.common.artist,art:picture?new Blob([picture.data as Uint8Array<ArrayBuffer>],{type:picture.format}):undefined}});}
    else {const result=analyzePCM(data.channels,data.sampleRate,data.bpm,(progress)=>self.postMessage({id,progress}));self.postMessage({id,result});}
  }catch(error){self.postMessage({id,error:error instanceof Error?error.message:'Analysis failed'});}
};
