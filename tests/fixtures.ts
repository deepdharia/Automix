/** Original synthetic audio: accent clicks + quiet tone, no copyrighted recordings. */
export function wav(bpm = 120, seconds = 10, offset = .25): Buffer {
  const rate = 24000, length = Math.floor(seconds * rate), out = Buffer.alloc(44 + length * 2);
  out.write('RIFF'); out.writeUInt32LE(out.length - 8,4); out.write('WAVEfmt ',8); out.writeUInt32LE(16,16); out.writeUInt16LE(1,20); out.writeUInt16LE(1,22); out.writeUInt32LE(rate,24); out.writeUInt32LE(rate*2,28); out.writeUInt16LE(2,32); out.writeUInt16LE(16,34); out.write('data',36); out.writeUInt32LE(length*2,40);
  for (let i=0;i<length;i++) { const time=i/rate; const beat=(time-offset)/(60/bpm), phase=beat-Math.floor(beat); const click=beat>=0 && phase*(60/bpm)<.015 ? .45*Math.exp(-phase*(60/bpm)*220)*Math.cos(2*Math.PI*1000*time)*(Math.floor(beat)%4===0?1:.65) : 0; const tone=time>offset && time<seconds-.15 ? .025*Math.sin(2*Math.PI*220*time):0; out.writeInt16LE(Math.round((tone+click)*32767),44+i*2); }
  return out;
}
