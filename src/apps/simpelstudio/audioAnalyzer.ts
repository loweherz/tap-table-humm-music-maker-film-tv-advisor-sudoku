import { TrackNote } from './musicTheory';

export interface RawMelodicNote {
  step: number;
  rawMidi: number;
  len: number;
}

export interface AudioAnalysisResult {
  melodicRaw: RawMelodicNote[];
  drumNotes: TrackNote[];
}

function detectPitchAutocorrelation(samples: Float32Array, sampleRate: number): number | null {
  const size = samples.length;
  let rms = 0;
  for (let i = 0; i < size; i++) rms += samples[i] * samples[i];
  rms = Math.sqrt(rms / size);
  if (rms < 0.015) return null;

  const minLag = Math.floor(sampleRate / 900); // ~900 Hz
  const maxLag = Math.min(Math.floor(sampleRate / 75), Math.floor(size / 2)); // ~75 Hz

  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let norm1 = 0;
    let norm2 = 0;
    for (let i = 0; i < size - lag; i += 2) {
      const a = samples[i];
      const b = samples[i + lag];
      corr += a * b;
      norm1 += a * a;
      norm2 += b * b;
    }
    const denom = Math.sqrt(norm1 * norm2) || 1;
    const score = corr / denom;
    if (score > bestCorr) {
      bestCorr = score;
      bestLag = lag;
    }
  }

  if (bestLag === -1 || bestCorr < 0.52) return null;
  return sampleRate / bestLag;
}

function computeZeroCrossingRate(samples: Float32Array): number {
  let crossings = 0;
  for (let i = 1; i < samples.length; i++) {
    if ((samples[i - 1] >= 0 && samples[i] < 0) || (samples[i - 1] < 0 && samples[i] >= 0)) {
      crossings++;
    }
  }
  return crossings / samples.length;
}

export function analyzeAudioBuffer(
  audioBuf: AudioBuffer,
  bpm: number,
  totalSteps: number,
): AudioAnalysisResult {
  const sr = audioBuf.sampleRate;
  const ch0 = audioBuf.getChannelData(0);
  const stepDur = 60 / bpm / 4;
  const samplesPerStep = Math.floor(sr * stepDur);

  // Skip leading silence
  let startSample = 0;
  for (let i = 0; i < ch0.length; i += 64) {
    if (Math.abs(ch0[i]) > 0.025) {
      startSample = Math.max(0, i - Math.floor(sr * 0.02));
      break;
    }
  }

  const melodicRaw: RawMelodicNote[] = [];
  const drumNotes: TrackNote[] = [];
  let prevRms = 0;
  let lastNote: RawMelodicNote | null = null;

  for (let step = 0; step < totalSteps; step++) {
    const segStart = startSample + step * samplesPerStep;
    if (segStart >= ch0.length - 256) break;
    const segEnd = Math.min(ch0.length, segStart + samplesPerStep);
    const slice = ch0.subarray(segStart, segEnd);

    let sumSq = 0;
    for (let i = 0; i < slice.length; i++) sumSq += slice[i] * slice[i];
    const rms = Math.sqrt(sumSq / Math.max(1, slice.length));

    const isOnset = rms > 0.022 && (rms > prevRms * 1.25 || step === 0);
    if (isOnset) {
      const zcr = computeZeroCrossingRate(slice);
      const drumMidi = zcr > 0.16 ? 42 : zcr > 0.075 ? 38 : 36;
      drumNotes.push({ step, midi: drumMidi, len: 1 });
    }

    const winLen = Math.min(2048, slice.length);
    const freq = detectPitchAutocorrelation(slice.subarray(0, winLen), sr);
    if (freq && freq >= 75 && freq <= 1100) {
      const rawMidi = 69 + 12 * Math.log2(freq / 440);
      if (
        lastNote &&
        lastNote.step + lastNote.len === step &&
        Math.abs(lastNote.rawMidi - rawMidi) < 0.75 &&
        !isOnset
      ) {
        lastNote.len = Math.min(8, lastNote.len + 1);
      } else {
        const nextNote: RawMelodicNote = { step, rawMidi, len: 1 };
        melodicRaw.push(nextNote);
        lastNote = nextNote;
      }
    } else {
      lastNote = null;
    }

    prevRms = rms;
  }

  return { melodicRaw, drumNotes };
}
