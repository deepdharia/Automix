import { guess } from 'web-audio-beat-detector';
import type { Analysis } from '../audio/types';
import { readAnalysis, writeAnalysis } from './cache';
const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
let counter=0;
const requests=new Map<number,{resolve:(value:unknown)=>void;reject:(error:Error)=>void;progress?:(value:number)=>void}>();
worker.onmessage=({data})=>{const request=requests.get(data.id);if(!request)return;if('progress'in data){request.progress?.(data.progress);return;}requests.delete(data.id);if(data.error)request.reject(new Error(data.error));else request.resolve(data.result);};
worker.onerror=()=>{for(const r of requests.values())r.reject(new Error('The analysis worker stopped. Reload the app to retry.'));requests.clear();};
function request<T>(payload:Record<string,unknown>, transfer:Transferable[]=[],progress?:(value:number)=>void):Promise<T>{const id=counter++;return new Promise((resolve,reject)=>{requests.set(id,{resolve:value=>resolve(value as T),reject,progress});worker.postMessage({id,...payload},transfer);});}
export async function metadata(file:File){return request<{title?:string;artist?:string;art?:Blob}>({kind:'metadata',file});}
export async function analyze(file:File,buffer:AudioBuffer,progress:(value:number)=>void):Promise<{analysis:Analysis;cached:boolean;warning?:string}> {
  let cacheAvailable=true;
  try {const cached=await readAnalysis(file);if(cached)return {analysis:cached,cached:true};}catch{cacheAvailable=false;}
  progress(.25);let bpm:number|null=null;
  try { const result=await guess(buffer,0,Math.min(45,buffer.duration),{minTempo:60,maxTempo:180});bpm=result.bpm; }catch{ /* No stable beat: the UI and planner will report plain crossfade. */ }
  progress(.4);
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).slice());
  const analysis=await request<Analysis>({kind:'analyze',channels,sampleRate:buffer.sampleRate,bpm},channels.map(x=>x.buffer),progress);
  if(cacheAvailable)try{await writeAnalysis(file,analysis);}catch{cacheAvailable=false;}
  return {analysis,cached:false,warning:cacheAvailable?undefined:'Analysis cache is unavailable. Playback still works; allow browser storage to retain analysis.'};
}
