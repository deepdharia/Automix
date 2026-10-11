import { scheduleBlend } from '../src/audio/scheduling';
async function continuity(mode: 'off'|'crossfade') {
  const rate=24000, ctx=new OfflineAudioContext(1,rate*8,rate);
  const a=ctx.createBuffer(1,rate*5,rate), b=ctx.createBuffer(1,rate*5,rate);
  for(let i=0;i<a.length;i++) { a.getChannelData(0)[i]=.2*Math.sin(2*Math.PI*220*i/rate); b.getChannelData(0)[i]=.2*Math.cos(2*Math.PI*330*i/rate); }
  const sourceA=ctx.createBufferSource(),sourceB=ctx.createBufferSource(),gainA=ctx.createGain(),gainB=ctx.createGain();
  sourceA.buffer=a;sourceB.buffer=b;sourceA.connect(gainA);sourceB.connect(gainB);gainA.connect(ctx.destination);gainB.connect(ctx.destination);
  const start=mode==='off'?5:3,duration=mode==='off'?0:2;
  sourceA.start(0);sourceB.start(start);scheduleBlend(gainA,gainB,start,duration);
  const output=(await ctx.startRendering()).getChannelData(0);
  let peak=0,minRms=1,maxRms=0,maxJump=0,last=0;
  for(let i=rate*2;i<rate*7;i+=240) { let energy=0;for(let j=i;j<i+240;j++) {energy+=output[j]**2;peak=Math.max(peak,Math.abs(output[j]));} const rms=Math.sqrt(energy/240);minRms=Math.min(minRms,rms);maxRms=Math.max(maxRms,rms);if(last)maxJump=Math.max(maxJump,Math.abs(rms-last));last=rms; }
  return {mode,peak,minRms,maxRms,maxJump};
}
declare global { interface Window { audioHarness: { continuity: typeof continuity }; } }
window.audioHarness={continuity};
