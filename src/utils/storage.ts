import { DEFAULT_SETTINGS, type Folder, type RecorderSettings, type Recording, type RecoveryDraft } from '../types/recorder';
import { generateWaveformPattern } from './audioUtils';
import { synthesizeSampleWavBlob } from './wavRecorder';

const DB_NAME = 'voice_recorder_ai_db';
const DB_VERSION = 1;
const STORE_RECORDINGS = 'recordings';
const STORE_BLOBS = 'audio_blobs';
const STORE_FOLDERS = 'folders';
const STORE_DRAFT = 'recovery_draft';

const SETTINGS_KEY = 'voice_recorder_settings_v1';
const SEEDED_KEY = 'voice_recorder_seeded_v1';

interface StoredDraft {
  meta: RecoveryDraft;
  blob: Blob;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_RECORDINGS)) {
        db.createObjectStore(STORE_RECORDINGS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_FOLDERS)) {
        db.createObjectStore(STORE_FOLDERS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_DRAFT)) {
        db.createObjectStore(STORE_DRAFT);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open local storage database.'));
  });
}

function txPromise<T>(tx: IDBTransaction, req?: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    let result: T;
    if (req) {
      req.onsuccess = () => {
        result = req.result;
      };
      req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
    }
    tx.oncomplete = () => resolve(result!);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function loadRecordings(): Promise<Recording[]> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_RECORDINGS, 'readonly');
    const store = tx.objectStore(STORE_RECORDINGS);
    const items = await txPromise<Recording[]>(tx, store.getAll());
    return (items || []).sort((a, b) => b.createdAt - a.createdAt);
  } finally {
    db.close();
  }
}

export async function saveRecording(recording: Recording, blob?: Blob): Promise<void> {
  const db = await openDB();
  try {
    const stores = blob ? [STORE_RECORDINGS, STORE_BLOBS] : [STORE_RECORDINGS];
    const tx = db.transaction(stores, 'readwrite');
    tx.objectStore(STORE_RECORDINGS).put(recording);
    if (blob) {
      tx.objectStore(STORE_BLOBS).put(blob, recording.id);
    }
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export async function getRecordingBlob(id: string): Promise<Blob | null> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const blob = await txPromise<Blob | undefined>(tx, tx.objectStore(STORE_BLOBS).get(id));
    return blob || null;
  } finally {
    db.close();
  }
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction([STORE_RECORDINGS, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_RECORDINGS).delete(id);
    tx.objectStore(STORE_BLOBS).delete(id);
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export async function loadFolders(): Promise<Folder[]> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_FOLDERS, 'readonly');
    const items = await txPromise<Folder[]>(tx, tx.objectStore(STORE_FOLDERS).getAll());
    return (items || []).sort((a, b) => a.createdAt - b.createdAt);
  } finally {
    db.close();
  }
}

export async function saveFolder(folder: Folder): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_FOLDERS, 'readwrite');
    tx.objectStore(STORE_FOLDERS).put(folder);
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export async function deleteFolder(folderId: string): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction([STORE_FOLDERS, STORE_RECORDINGS], 'readwrite');
    tx.objectStore(STORE_FOLDERS).delete(folderId);
    const recStore = tx.objectStore(STORE_RECORDINGS);
    const req = recStore.getAll();
    req.onsuccess = () => {
      const recs: Recording[] = req.result || [];
      for (const rec of recs) {
        if (rec.folderId === folderId) {
          recStore.put({ ...rec, folderId: null, updatedAt: Date.now() });
        }
      }
    };
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export async function saveRecoveryDraft(meta: RecoveryDraft, blob: Blob): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_DRAFT, 'readwrite');
    tx.objectStore(STORE_DRAFT).put({ meta, blob } as StoredDraft, 'latest');
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export async function loadRecoveryDraft(): Promise<StoredDraft | null> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_DRAFT, 'readonly');
    const draft = await txPromise<StoredDraft | undefined>(tx, tx.objectStore(STORE_DRAFT).get('latest'));
    return draft || null;
  } finally {
    db.close();
  }
}

export async function clearRecoveryDraft(): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction(STORE_DRAFT, 'readwrite');
    tx.objectStore(STORE_DRAFT).delete('latest');
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export async function clearAllLocalData(): Promise<void> {
  const db = await openDB();
  try {
    const tx = db.transaction([STORE_RECORDINGS, STORE_BLOBS, STORE_FOLDERS, STORE_DRAFT], 'readwrite');
    tx.objectStore(STORE_RECORDINGS).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.objectStore(STORE_FOLDERS).clear();
    tx.objectStore(STORE_DRAFT).clear();
    await txPromise(tx);
  } finally {
    db.close();
  }
}

export function loadSettings(): RecorderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) {
      const legacyTheme = localStorage.getItem('voice_recorder_theme');
      if (legacyTheme === 'light' || legacyTheme === 'dark') {
        return { ...DEFAULT_SETTINGS, theme: legacyTheme };
      }
      return { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<RecorderSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: RecorderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem('voice_recorder_theme', settings.theme);
  } catch {
    // Ignore storage quota errors for preference persistence.
  }
}

export async function seedInitialLibraryIfNeeded(): Promise<void> {
  try {
    if (localStorage.getItem(SEEDED_KEY) === '1') return;
    const existing = await loadRecordings();
    if (existing.length > 0) {
      localStorage.setItem(SEEDED_KEY, '1');
      return;
    }

    const now = Date.now();
    const folders: Folder[] = [
      { id: 'fld-meetings', name: 'Meetings', createdAt: now - 86_400_000 * 5 },
      { id: 'fld-ideas', name: 'Voice Notes', createdAt: now - 86_400_000 * 4 },
      { id: 'fld-personal', name: 'Personal', createdAt: now - 86_400_000 * 3 },
    ];

    for (const f of folders) {
      await saveFolder(f);
    }

    const samples: Array<{ rec: Omit<Recording, 'sizeBytes'>; freq: number; seed: number }> = [
      {
        rec: {
          id: 'sample-product-sync',
          title: 'Weekly Product Review',
          createdAt: now - 1000 * 60 * 60 * 3,
          updatedAt: now - 1000 * 60 * 60 * 3,
          durationSec: 18,
          mimeType: 'audio/wav',
          format: 'wav',
          sampleRate: 16000,
          folderId: 'fld-meetings',
          isFavorite: true,
          tags: ['Product', 'Action Items'],
          waveform: generateWaveformPattern(41, 64),
          language: 'English',
          sourceDevice: 'Built-in Microphone',
          noiseReduced: true,
          isSample: true,
          transcript:
            'Let us finalize the offline storage check before Friday release. The audio player needs 1.5x and 2x playback speed, waveform scrubbing, and clean Hindi and English transcription support. Next week we will review customer feedback from Android beta testers.',
          aiInsights: {
            summary: 'Team aligned on finalizing offline storage verification ahead of Friday release, prioritizing variable-speed playback and bilingual Hindi/English transcription.',
            keyPoints: [
              'Complete offline storage QA before Friday launch.',
              'Ensure 1.5x and 2x playback speeds with waveform scrubbing.',
              'Collect Android beta tester feedback next week.',
            ],
            notes: '• Deadline: Friday release milestone\n• Priority features: Variable playback speed, waveform seek, Hindi/English transcription\n• Follow-up: Schedule feedback review with beta testers next Monday',
            detectedLanguage: 'English',
            suggestedTags: ['Release', 'QA', 'Beta'],
            generatedAt: now - 1000 * 60 * 60 * 2,
          },
        },
        freq: 261.63,
        seed: 1,
      },
      {
        rec: {
          id: 'sample-hinglish-memo',
          title: 'Travel Plan — Jaipur Trip',
          createdAt: now - 1000 * 60 * 60 * 28,
          updatedAt: now - 1000 * 60 * 60 * 28,
          durationSec: 14,
          mimeType: 'audio/wav',
          format: 'wav',
          sampleRate: 16000,
          folderId: 'fld-personal',
          isFavorite: true,
          tags: ['Travel', 'Hinglish'],
          waveform: generateWaveformPattern(88, 64),
          language: 'Hinglish',
          sourceDevice: 'Bluetooth Headset',
          noiseReduced: true,
          isSample: true,
          transcript:
            'Kal subah 6 baje Jaipur ke liye nikalna hai. Hotel check-in confirmation print kar lena aur Hawa Mahal aur Amer Fort ke tickets online book kar dena. Dinner ke liye MI Road par ek accha restaurant shortlist karna hai.',
          aiInsights: {
            summary: 'Early 6 AM departure planned for Jaipur with pending bookings for Hawa Mahal and Amer Fort tickets plus dinner selection near MI Road.',
            keyPoints: [
              'Depart at 6:00 AM tomorrow morning.',
              'Print hotel check-in confirmation before leaving.',
              'Book Hawa Mahal and Amer Fort tickets online.',
              'Shortlist a dinner restaurant near MI Road.',
            ],
            notes: '• Departure: 6:00 AM\n• Bookings pending: Hawa Mahal, Amer Fort\n• Evening: Dinner on MI Road',
            detectedLanguage: 'Hinglish',
            suggestedTags: ['Jaipur', 'Trip', 'Checklist'],
            generatedAt: now - 1000 * 60 * 60 * 27,
          },
        },
        freq: 293.66,
        seed: 2,
      },
      {
        rec: {
          id: 'sample-hindi-note',
          title: 'Lecture Summary — Clean Energy',
          createdAt: now - 1000 * 60 * 60 * 52,
          updatedAt: now - 1000 * 60 * 60 * 52,
          durationSec: 16,
          mimeType: 'audio/wav',
          format: 'wav',
          sampleRate: 16000,
          folderId: 'fld-ideas',
          isFavorite: false,
          tags: ['Study', 'Hindi'],
          waveform: generateWaveformPattern(125, 64),
          language: 'Hindi',
          sourceDevice: 'Wired Earphones Mic',
          noiseReduced: false,
          isSample: true,
          transcript:
            'आज के लेक्चर में हमने सौर ऊर्जा और बैटरी स्टोरेज तकनीक के महत्व पर चर्चा की। अगले कुछ वर्षों में घरेलू स्तर पर स्वच्छ ऊर्जा का उपयोग तेजी से बढ़ने की संभावना है।',
          aiInsights: {
            summary: 'Lecture covered the growing role of solar power and battery storage in accelerating residential clean energy adoption over the coming years.',
            keyPoints: [
              'Solar energy and battery storage are key pillars of clean energy.',
              'Household clean energy adoption is projected to grow rapidly.',
            ],
            notes: '• मुख्य विषय: सौर ऊर्जा और बैटरी स्टोरेज\n• निष्कर्ष: घरेलू स्तर पर स्वच्छ ऊर्जा का तेज़ विस्तार',
            detectedLanguage: 'Hindi',
            suggestedTags: ['Energy', 'Lecture'],
            generatedAt: now - 1000 * 60 * 60 * 50,
          },
        },
        freq: 329.63,
        seed: 3,
      },
    ];

    for (const s of samples) {
      const blob = synthesizeSampleWavBlob(s.rec.durationSec, s.freq, s.seed);
      await saveRecording({ ...s.rec, sizeBytes: blob.size }, blob);
    }

    localStorage.setItem(SEEDED_KEY, '1');
  } catch {
    // Do not block app startup if private browsing restricts IndexedDB.
  }
}

export async function getBrowserStorageQuota(): Promise<{ usageBytes: number; quotaBytes: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: est.usage || 0,
      quotaBytes: est.quota || 0,
    };
  } catch {
    return null;
  }
}
