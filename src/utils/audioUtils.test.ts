import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStorageStats,
  encodeWavBuffer,
  filterAndSortRecordings,
  findTranscriptMatchSnippet,
  formatBytes,
  formatDuration,
  formatLiveTimer,
  normalizeTag,
  normalizeWaveform,
  sanitizeFilename,
} from './audioUtils';
import type { Recording } from '../types/recorder';

const sampleRecordings: Recording[] = [
  {
    id: 'r1',
    title: 'Client Kickoff Notes',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    durationSec: 185,
    sizeBytes: 2_400_000,
    mimeType: 'audio/wav',
    format: 'wav',
    sampleRate: 16000,
    folderId: 'work',
    isFavorite: true,
    tags: ['Client', 'Meeting'],
    waveform: [0.3, 0.7, 0.4],
    transcript: 'We confirmed the launch deadline for Friday and reviewed budget milestones.',
    language: 'English',
  },
  {
    id: 'r2',
    title: 'Grocery List Voice Memo',
    createdAt: 1700050000000,
    updatedAt: 1700050000000,
    durationSec: 42,
    sizeBytes: 512_000,
    mimeType: 'audio/wav',
    format: 'wav',
    sampleRate: 16000,
    folderId: 'personal',
    isFavorite: false,
    tags: ['Home'],
    waveform: [0.2, 0.5],
    transcript: 'Kal subah doodh, paneer, aur fresh dhaniya laana hai.',
    language: 'Hinglish',
  },
  {
    id: 'r3',
    title: 'App Design Idea',
    createdAt: 1700020000000,
    updatedAt: 1700020000000,
    durationSec: 96,
    sizeBytes: 1_100_000,
    mimeType: 'audio/webm',
    format: 'webm',
    sampleRate: 48000,
    folderId: null,
    isFavorite: false,
    tags: ['Design'],
    waveform: [0.6, 0.8],
    language: 'Hindi',
  },
];

test('formatDuration handles minutes, hours, and edge cases', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(-5), '00:00');
  assert.equal(formatDuration(65), '01:05');
  assert.equal(formatDuration(3661), '01:01:01');
});

test('formatLiveTimer includes tenths of a second', () => {
  assert.equal(formatLiveTimer(0), '00:00.0');
  assert.equal(formatLiveTimer(12340), '00:12.3');
  assert.equal(formatLiveTimer(61890), '01:01.8');
});

test('formatBytes formats bytes cleanly across scales', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1024), '1.00 KB');
  assert.equal(formatBytes(15 * 1024 * 1024), '15.0 MB');
});

test('sanitizeFilename strips invalid filesystem characters', () => {
  assert.equal(sanitizeFilename('Q4 Review: Deck / Plan?', 'wav'), 'Q4_Review_Deck_Plan.wav');
  assert.equal(sanitizeFilename('   ', '.M4A'), 'recording.m4a');
});

test('normalizeWaveform produces bounded values matching requested bar count', () => {
  const out = normalizeWaveform([0, 0.5, -1, 0.25, 0.8, 0.1], 6);
  assert.equal(out.length, 6);
  assert.ok(out.every((v) => v >= 0.08 && v <= 1));
  assert.equal(out[2], 1);
});

test('filterAndSortRecordings filters by spoken words, folder, favorites, and tag', () => {
  const spokenMatch = filterAndSortRecordings(sampleRecordings, {
    query: 'paneer',
    folderId: 'all',
    tag: null,
    sortField: 'date',
    sortDirection: 'desc',
  });
  assert.deepEqual(
    spokenMatch.map((r) => r.id),
    ['r2'],
  );

  const favs = filterAndSortRecordings(sampleRecordings, {
    query: '',
    folderId: 'favorites',
    tag: null,
    sortField: 'date',
    sortDirection: 'desc',
  });
  assert.deepEqual(
    favs.map((r) => r.id),
    ['r1'],
  );

  const byDurationAsc = filterAndSortRecordings(sampleRecordings, {
    query: '',
    folderId: 'all',
    tag: null,
    sortField: 'duration',
    sortDirection: 'asc',
  });
  assert.deepEqual(
    byDurationAsc.map((r) => r.id),
    ['r2', 'r3', 'r1'],
  );
});

test('findTranscriptMatchSnippet locates spoken word context', () => {
  const snippet = findTranscriptMatchSnippet(sampleRecordings[0], 'budget');
  assert.ok(snippet && snippet.toLowerCase().includes('budget'));
  assert.equal(findTranscriptMatchSnippet(sampleRecordings[0], 'nonexistent'), null);
});

test('encodeWavBuffer creates a valid 16-bit mono RIFF WAVE header', () => {
  const pcm = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const buf = encodeWavBuffer(pcm, 16000);
  assert.equal(buf.byteLength, 44 + pcm.length * 2);
  const view = new DataView(buf);
  const riff = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3),
  );
  assert.equal(riff, 'RIFF');
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint16(34, true), 16);
});

test('normalizeTag cleans hashtags and whitespace', () => {
  assert.equal(normalizeTag('  ##Field Notes  '), 'Field Notes');
});

test('computeStorageStats aggregates totals accurately', () => {
  const stats = computeStorageStats(sampleRecordings);
  assert.equal(stats.count, 3);
  assert.equal(stats.transcribedCount, 2);
  assert.equal(stats.totalDurationSec, 323);
  assert.equal(stats.totalBytes, 4_012_000);
});
