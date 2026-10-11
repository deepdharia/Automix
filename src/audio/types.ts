export type MixMode = 'off' | 'crossfade' | 'smart';
export interface Analysis {
  version: number;
  duration: number;
  bpm: number | null;
  confidence: number;
  firstBeat: number;
  intro: number;
  outro: number;
  rms: number;
  peak: number;
  waveform: number[];
  energy: number[];
}
export interface Track {
  id: string;
  file: File;
  title: string;
  artist: string;
  art?: string;
  accent?: string;
  status: 'waiting' | 'analyzing' | 'ready' | 'failed';
  progress: number;
  duration?: number;
  analysis?: Analysis;
  error?: string;
}
export interface PlayerState {
  tracks: Track[];
  current: string | null;
  playing: boolean;
  position: number;
  mode: MixMode;
  crossfade: number;
  tempoLimit: number;
  volume: number;
  transition: { incoming: string; start: number; end: number; label: string } | null;
  message: string;
  preparing: boolean;
}
