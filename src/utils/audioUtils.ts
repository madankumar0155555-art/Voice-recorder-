import type { Recording, SortDirection, SortField } from '../types/recorder';

/** Format seconds as MM:SS or HH:MM:SS with leading zeros. */
export function formatDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

/** Format recording live timer as MM:SS.d or HH:MM:SS.d */
export function formatLiveTimer(elapsedMs: number): string {
  const safeMs = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const totalSeconds = Math.floor(safeMs / 1000);
  const tenths = Math.floor((safeMs % 1000) / 100);
  return `${formatDuration(totalSeconds)}.${tenths}`;
}

/** Format byte counts into human-readable sizes (B, KB, MB, GB). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return idx === 0 ? `${Math.round(value)} B` : `${value.toFixed(value >= 10 ? 1 : 2)} ${units[idx]}`;
}

/** Format timestamp relative to now in plain language. */
export function formatRecordingDate(timestamp: number, nowMs: number = Date.now()): string {
  const date = new Date(timestamp);
  const now = new Date(nowMs);
  const diffDays = Math.floor((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (diffDays === 0) return `Today, ${timeStr}`;
  if (diffDays === 1) return `Yesterday, ${timeStr}`;
  if (diffDays > 1 && diffDays < 7) {
    return `${date.toLocaleDateString([], { weekday: 'short' })}, ${timeStr}`;
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Generate a safe downloadable filename preserving readable title characters. */
export function sanitizeFilename(title: string, extension: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 64);
  const base = cleaned.length > 0 ? cleaned : 'recording';
  const ext = extension.replace(/^\./, '').toLowerCase() || 'wav';
  return `${base}.${ext}`;
}

/** Downsample or resample an amplitude array to a fixed number of normalized bars (0.08–1). */
export function normalizeWaveform(samples: number[], targetBars = 56): number[] {
  if (targetBars <= 0) return [];
  if (!samples.length) {
    return Array.from({ length: targetBars }, () => 0.14);
  }
  const result: number[] = [];
  const step = samples.length / targetBars;
  let maxVal = 0;

  for (let i = 0; i < targetBars; i += 1) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.min(samples.length, Math.floor((i + 1) * step)));
    let peak = 0;
    for (let j = start; j < end; j += 1) {
      const v = Math.abs(samples[j]);
      if (v > peak) peak = v;
    }
    if (peak > maxVal) maxVal = peak;
    result.push(peak);
  }

  const divisor = maxVal > 0.001 ? maxVal : 1;
  return result.map((v) => Math.max(0.08, Math.min(1, Number((v / divisor).toFixed(3)))));
}

/** Extract a deterministic preview waveform for sample/fallback metadata. */
export function generateWaveformPattern(seed: number, bars = 56): number[] {
  const values: number[] = [];
  let s = Math.abs(Math.floor(seed)) || 1337;
  for (let i = 0; i < bars; i += 1) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const rand = (s % 1000) / 1000;
    const envelope = Math.sin((i / Math.max(1, bars - 1)) * Math.PI);
    const phrase = 0.5 + 0.5 * Math.sin(i * 0.48 + seed * 0.1);
    const value = 0.14 + (rand * 0.48 + phrase * 0.38) * (0.45 + 0.55 * envelope);
    values.push(Math.max(0.08, Math.min(1, Number(value.toFixed(3)))));
  }
  return values;
}

export interface LibraryFilterOptions {
  query: string;
  folderId: string | 'all' | 'favorites' | 'unfiled';
  tag: string | null;
  sortField: SortField;
  sortDirection: SortDirection;
}

/** Return snippet showing where spoken-word search matched inside a transcript or summary. */
export function findTranscriptMatchSnippet(recording: Recording, rawQuery: string): string | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return null;

  const sources: string[] = [];
  if (recording.transcript) sources.push(recording.transcript);
  if (recording.aiInsights?.summary) sources.push(recording.aiInsights.summary);
  if (recording.aiInsights?.notes) sources.push(recording.aiInsights.notes);
  if (recording.translations) {
    for (const tr of Object.values(recording.translations)) {
      sources.push(tr.text);
    }
  }

  for (const text of sources) {
    const idx = text.toLowerCase().indexOf(q);
    if (idx !== -1) {
      const start = Math.max(0, idx - 32);
      const end = Math.min(text.length, idx + q.length + 52);
      const prefix = start > 0 ? '...' : '';
      const suffix = end < text.length ? '...' : '';
      return `${prefix}${text.slice(start, end).trim()}${suffix}`;
    }
  }
  return null;
}

/** Filter and sort recordings by title, tags, spoken words, folder, and favourite state. */
export function filterAndSortRecordings(
  recordings: Recording[],
  options: LibraryFilterOptions,
): Recording[] {
  const q = options.query.trim().toLowerCase();

  const filtered = recordings.filter((rec) => {
    if (options.folderId === 'favorites' && !rec.isFavorite) return false;
    if (options.folderId === 'unfiled' && rec.folderId !== null) return false;
    if (
      options.folderId !== 'all' &&
      options.folderId !== 'favorites' &&
      options.folderId !== 'unfiled' &&
      rec.folderId !== options.folderId
    ) {
      return false;
    }

    if (options.tag && !rec.tags.some((t) => t.toLowerCase() === options.tag!.toLowerCase())) {
      return false;
    }

    if (!q) return true;

    const haystacks = [
      rec.title,
      rec.language || '',
      ...rec.tags,
      rec.transcript || '',
      rec.aiInsights?.summary || '',
      rec.aiInsights?.notes || '',
      ...(rec.aiInsights?.keyPoints || []),
      ...Object.values(rec.translations || {}).map((t) => t.text),
    ];

    return haystacks.some((h) => h.toLowerCase().includes(q));
  });

  const dir = options.sortDirection === 'asc' ? 1 : -1;

  return filtered.sort((a, b) => {
    switch (options.sortField) {
      case 'name':
        return a.title.localeCompare(b.title) * dir;
      case 'duration':
        return (a.durationSec - b.durationSec) * dir;
      case 'size':
        return (a.sizeBytes - b.sizeBytes) * dir;
      case 'date':
      default:
        return (a.createdAt - b.createdAt) * dir;
    }
  });
}

/** Encode mono Float32 PCM samples into a valid RIFF WAVE (16-bit PCM) ArrayBuffer. */
export function encodeWavBuffer(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numChannels = 1;
  const bytesPerSample = 2;
  const dataLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk length
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

/** Normalize user-entered tag text cleanly. */
export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 28);
}

/** Compute aggregate storage stats for recordings list. */
export function computeStorageStats(recordings: Recording[]): {
  totalBytes: number;
  totalDurationSec: number;
  count: number;
  transcribedCount: number;
} {
  let totalBytes = 0;
  let totalDurationSec = 0;
  let transcribedCount = 0;
  for (const r of recordings) {
    totalBytes += r.sizeBytes;
    totalDurationSec += r.durationSec;
    if (r.transcript && r.transcript.trim().length > 0) transcribedCount += 1;
  }
  return {
    totalBytes,
    totalDurationSec,
    count: recordings.length,
    transcribedCount,
  };
}
