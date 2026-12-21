export type SupportedLanguage =
  | 'Auto'
  | 'English'
  | 'Hindi'
  | 'Hinglish'
  | 'Tamil'
  | 'Telugu'
  | 'Bengali'
  | 'Marathi'
  | 'Gujarati'
  | 'Punjabi'
  | 'Urdu';

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  'Auto',
  'English',
  'Hindi',
  'Hinglish',
  'Tamil',
  'Telugu',
  'Bengali',
  'Marathi',
  'Gujarati',
  'Punjabi',
  'Urdu',
];

export const TARGET_TRANSLATION_LANGUAGES: Exclude<SupportedLanguage, 'Auto'>[] = [
  'English',
  'Hindi',
  'Hinglish',
  'Tamil',
  'Telugu',
  'Bengali',
  'Marathi',
  'Gujarati',
  'Punjabi',
  'Urdu',
];

export type AudioFormatId = 'webm' | 'm4a' | 'wav' | 'mp3';

export interface FormatCapability {
  id: AudioFormatId;
  label: string;
  extension: string;
  mimeType: string;
  supported: boolean;
  note: string;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export interface AIInsights {
  summary: string;
  keyPoints: string[];
  notes: string;
  detectedLanguage?: string;
  suggestedTags?: string[];
  generatedAt: number;
}

export interface TranslationEntry {
  language: Exclude<SupportedLanguage, 'Auto'>;
  text: string;
  generatedAt: number;
}

export interface Recording {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  durationSec: number;
  sizeBytes: number;
  mimeType: string;
  format: AudioFormatId;
  sampleRate: number;
  folderId: string | null;
  isFavorite: boolean;
  tags: string[];
  waveform: number[];
  transcript?: string;
  language?: string;
  aiInsights?: AIInsights;
  translations?: Record<string, TranslationEntry>;
  sourceDevice?: string;
  noiseReduced?: boolean;
  isSample?: boolean;
}

export interface RecoveryDraft {
  id: string;
  title: string;
  startedAt: number;
  durationSec: number;
  mimeType: string;
  format: AudioFormatId;
  waveform: number[];
  sizeBytes: number;
}

export type SortField = 'date' | 'duration' | 'name' | 'size';
export type SortDirection = 'asc' | 'desc';

export type AppView = 'record' | 'library' | 'folders' | 'settings';
export type RecordingStatus = 'idle' | 'recording' | 'paused' | 'saving';

export interface RecorderSettings {
  theme: 'light' | 'dark';
  defaultFormat: AudioFormatId;
  preferredLanguage: SupportedLanguage;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  audioDeviceId: string;
  aiUploadConsentGranted: boolean;
  autoSaveIntervalSec: number;
}

export const DEFAULT_SETTINGS: RecorderSettings = {
  theme: 'dark',
  defaultFormat: 'wav',
  preferredLanguage: 'Auto',
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
  audioDeviceId: 'default',
  aiUploadConsentGranted: false,
  autoSaveIntervalSec: 15,
};
