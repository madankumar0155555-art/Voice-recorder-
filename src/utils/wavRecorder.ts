import type { AudioFormatId, FormatCapability } from '../types/recorder';
import { encodeWavBuffer, normalizeWaveform } from './audioUtils';

/** Detect real browser audio recording format support honestly. */
export function getFormatCapabilities(): FormatCapability[] {
  const hasMediaRecorder = typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
  const canRecord = (mime: string): boolean => {
    if (!hasMediaRecorder || typeof MediaRecorder.isTypeSupported !== 'function') return false;
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  };

  const m4aMime = canRecord('audio/mp4;codecs=mp4a.40.2')
    ? 'audio/mp4;codecs=mp4a.40.2'
    : canRecord('audio/mp4')
      ? 'audio/mp4'
      : 'audio/mp4';

  const webmMime = canRecord('audio/webm;codecs=opus')
    ? 'audio/webm;codecs=opus'
    : canRecord('audio/webm')
      ? 'audio/webm'
      : 'audio/webm';

  const mp3Supported = canRecord('audio/mpeg');

  return [
    {
      id: 'wav',
      label: 'WAV',
      extension: 'wav',
      mimeType: 'audio/wav',
      supported: true,
      note: 'Lossless 16-bit PCM (universal)',
    },
    {
      id: 'm4a',
      label: 'M4A / AAC',
      extension: 'm4a',
      mimeType: m4aMime,
      supported: canRecord(m4aMime),
      note: canRecord(m4aMime) ? 'Hardware-efficient AAC' : 'Not supported in this browser engine',
    },
    {
      id: 'webm',
      label: 'WebM / Opus',
      extension: 'webm',
      mimeType: webmMime,
      supported: canRecord(webmMime),
      note: canRecord(webmMime) ? 'Compact high-clarity Opus' : 'Not supported in this browser engine',
    },
    {
      id: 'mp3',
      label: 'MP3',
      extension: 'mp3',
      mimeType: 'audio/mpeg',
      supported: mp3Supported,
      note: mp3Supported ? 'MPEG Layer-3 audio' : 'Browser encodes WAV/Opus instead',
    },
  ];
}

export function resolveSupportedFormat(preferred: AudioFormatId): FormatCapability {
  const caps = getFormatCapabilities();
  const match = caps.find((c) => c.id === preferred && c.supported);
  if (match) return match;
  return caps.find((c) => c.supported) || caps[0];
}

/** Merge Float32 PCM chunks into a single contiguous WAV Blob. */
export function buildWavBlobFromChunks(chunks: Float32Array[], sampleRate: number): Blob {
  let totalLength = 0;
  for (const chunk of chunks) totalLength += chunk.length;
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  const wavBuffer = encodeWavBuffer(merged, sampleRate);
  return new Blob([wavBuffer], { type: 'audio/wav' });
}

/** Extract a normalized waveform array from any playable audio Blob. */
export async function extractWaveformFromBlob(blob: Blob, bars = 56): Promise<{ waveform: number[]; durationSec: number }> {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) throw new Error('Web Audio unavailable');
    const ctx = new AudioCtx();
    try {
      const arrayBuffer = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      const channel = decoded.getChannelData(0);
      const sampleCount = Math.min(channel.length, 4096);
      const step = Math.max(1, Math.floor(channel.length / sampleCount));
      const sampled: number[] = [];
      for (let i = 0; i < channel.length; i += step) {
        sampled.push(channel[i]);
      }
      return {
        waveform: normalizeWaveform(sampled, bars),
        durationSec: decoded.duration || 0,
      };
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return {
      waveform: Array.from({ length: bars }, () => 0.25),
      durationSec: 0,
    };
  }
}

/** Apply real client-side voice clarity enhancement (high-pass rumble cut + soft compressor) and export WAV. */
export async function enhanceAudioBlob(sourceBlob: Blob): Promise<{ blob: Blob; durationSec: number; waveform: number[] }> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is not available in this browser.');
  }
  const decodeCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    const raw = await sourceBlob.arrayBuffer();
    decoded = await decodeCtx.decodeAudioData(raw);
  } finally {
    await decodeCtx.close().catch(() => {});
  }

  const sampleRate = Math.min(decoded.sampleRate, 48000);
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * sampleRate)), sampleRate);

  const source = offline.createBufferSource();
  source.buffer = decoded;

  // Gentle 110Hz high-pass removes hum/wind rumble.
  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 110;

  // Subtle presence boost around speech clarity band (2.8kHz).
  const presence = offline.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2800;
  presence.Q.value = 1.1;
  presence.gain.value = 2.5;

  // Gentle low-pass removes harsh high-frequency hiss.
  const lowpass = offline.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 9500;

  // Dynamics compressor evens out quiet and loud speakers.
  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 18;
  compressor.ratio.value = 3.5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;

  source.connect(highpass);
  highpass.connect(presence);
  presence.connect(lowpass);
  lowpass.connect(compressor);
  compressor.connect(offline.destination);

  source.start(0);
  const rendered = await offline.startRendering();
  const mono = rendered.getChannelData(0);
  const wavBuf = encodeWavBuffer(mono, sampleRate);
  const enhancedBlob = new Blob([wavBuf], { type: 'audio/wav' });

  const step = Math.max(1, Math.floor(mono.length / 2048));
  const sampled: number[] = [];
  for (let i = 0; i < mono.length; i += step) sampled.push(mono[i]);

  return {
    blob: enhancedBlob,
    durationSec: rendered.duration,
    waveform: normalizeWaveform(sampled, 56),
  };
}

/** Synthesize a clean, pleasant acoustic demo chime/voice-cadence WAV so sample entries genuinely play & scrub. */
export function synthesizeSampleWavBlob(durationSec: number, baseFreq = 261.63, seed = 1): Blob {
  const sampleRate = 16000;
  const totalSamples = Math.max(1, Math.floor(durationSec * sampleRate));
  const data = new Float32Array(totalSamples);
  const chords = [
    [baseFreq, baseFreq * 1.25, baseFreq * 1.5],
    [baseFreq * 1.125, baseFreq * 1.33, baseFreq * 1.66],
    [baseFreq * 0.9, baseFreq * 1.2, baseFreq * 1.5],
  ];

  for (let i = 0; i < totalSamples; i += 1) {
    const t = i / sampleRate;
    const sectionIdx = Math.floor((t / Math.max(1, durationSec)) * chords.length) % chords.length;
    const notes = chords[sectionIdx];
    const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * (0.8 + (seed % 3) * 0.25) * t);
    const fadeIn = Math.min(1, t / 0.25);
    const fadeOut = Math.min(1, (durationSec - t) / 0.4);
    const wave =
      (Math.sin(2 * Math.PI * notes[0] * t) * 0.55 +
        Math.sin(2 * Math.PI * notes[1] * t) * 0.28 +
        Math.sin(2 * Math.PI * notes[2] * t) * 0.17) *
      (0.18 + 0.22 * pulse) *
      fadeIn *
      fadeOut;
    data[i] = wave;
  }

  return new Blob([encodeWavBuffer(data, sampleRate)], { type: 'audio/wav' });
}

/** Convert an audio Blob into a clean base64 string (without data URL prefix). */
export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio data.'));
    reader.readAsDataURL(blob);
  });
}

/** List available audio input devices (including Bluetooth & wired headsets after mic permission). */
export async function listAudioInputDevices(): Promise<MediaDeviceInfo[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  } catch {
    return [];
  }
}
