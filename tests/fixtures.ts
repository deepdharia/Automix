/** Original synthetic audio: accent clicks + quiet tone, no copyrighted recordings. */
export function wav(bpm = 120, seconds = 10, offset = 0.25): Buffer {
  const rate = 24000,
    length = Math.floor(seconds * rate),
    out = Buffer.alloc(44 + length * 2);
  out.write('RIFF');
  out.writeUInt32LE(out.length - 8, 4);
  out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36);
  out.writeUInt32LE(length * 2, 40);
  for (let i = 0; i < length; i++) {
    const time = i / rate;
    const beat = (time - offset) / (60 / bpm),
      phase = beat - Math.floor(beat);
    const click =
      beat >= 0 && phase * (60 / bpm) < 0.015
        ? 0.45 *
          Math.exp(-phase * (60 / bpm) * 220) *
          Math.cos(2 * Math.PI * 1000 * time) *
          (Math.floor(beat) % 4 === 0 ? 1 : 0.65)
        : 0;
    const tone =
      time > offset && time < seconds - 0.15 ? 0.025 * Math.sin(2 * Math.PI * 220 * time) : 0;
    out.writeInt16LE(Math.round((tone + click) * 32767), 44 + i * 2);
  }
  return out;
}
export function taggedWav() {
  const audio = wav(120, 12),
    cover = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#fa603c"/></svg>',
    );
  const frame = (id: string, data: Buffer) => {
    const h = Buffer.alloc(10);
    h.write(id);
    h.writeUInt32BE(data.length, 4);
    return Buffer.concat([h, data]);
  };
  const body = Buffer.concat([
    frame('TIT2', Buffer.from('\0Amber Current')),
    frame('TPE1', Buffer.from('\0Synthetic Artist')),
    frame('APIC', Buffer.concat([Buffer.from('\0image/svg+xml\0\x03\0'), cover])),
  ]);
  const h = Buffer.alloc(10);
  h.write('ID3');
  h[3] = 3;
  for (let i = 0; i < 4; i++) h[6 + i] = (body.length >> ((3 - i) * 7)) & 127;
  const tag = Buffer.concat([h, body]),
    chunk = Buffer.alloc(8);
  chunk.write('id3 ');
  chunk.writeUInt32LE(tag.length, 4);
  const result = Buffer.concat([
    audio,
    chunk,
    tag,
    tag.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0),
  ]);
  result.writeUInt32LE(result.length - 8, 4);
  return result;
}
