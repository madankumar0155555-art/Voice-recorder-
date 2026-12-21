import {
  AlertCircle,
  CheckCircle2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Square,
  Trash2,
  Upload,
  ChevronRight,
  Headphones,
} from 'lucide-react';
import { useRef } from 'react';
import {
  SUPPORTED_LANGUAGES,
  type AudioFormatId,
  type RecorderSettings,
  type Recording,
  type RecordingStatus,
  type RecoveryDraft,
  type SupportedLanguage,
} from '../types/recorder';
import { formatBytes, formatDuration, formatLiveTimer, formatRecordingDate } from '../utils/audioUtils';
import { getFormatCapabilities } from '../utils/wavRecorder';
import { LiveWaveform } from './LiveWaveform';
import type { PermissionStateKind } from '../hooks/useVoiceRecorder';

interface RecordViewProps {
  status: RecordingStatus;
  elapsedMs: number;
  error: string | null;
  notice: string | null;
  permissionState: PermissionStateKind;
  inputDevices: MediaDeviceInfo[];
  activeDeviceLabel: string;
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  settings: RecorderSettings;
  isDark: boolean;
  recentRecordings: Recording[];
  recoveryDraft: RecoveryDraft | null;
  onStart: () => Promise<void>;
  onPause: () => void;
  onResume: () => void;
  onStop: () => Promise<void>;
  onCancel: () => Promise<void>;
  onUpdateSettings: (patch: Partial<RecorderSettings>) => void;
  onImportAudioFile: (file: File) => Promise<void>;
  onOpenRecording: (id: string) => void;
  onOpenLibrary: () => void;
  onRecoverDraft: () => Promise<void>;
  onDiscardDraft: () => Promise<void>;
  onDismissMessages: () => void;
}

export function RecordView({
  status,
  elapsedMs,
  error,
  notice,
  permissionState,
  inputDevices,
  activeDeviceLabel,
  analyserRef,
  settings,
  isDark,
  recentRecordings,
  recoveryDraft,
  onStart,
  onPause,
  onResume,
  onStop,
  onCancel,
  onUpdateSettings,
  onImportAudioFile,
  onOpenRecording,
  onOpenLibrary,
  onRecoverDraft,
  onDiscardDraft,
  onDismissMessages,
}: RecordViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formats = getFormatCapabilities();
  const activeFormat = formats.find((f) => f.id === settings.defaultFormat && f.supported) || formats[0];
  const isActive = status === 'recording' || status === 'paused';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      await onImportAudioFile(file);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
      {/* Interrupted Recording Recovery Banner */}
      {recoveryDraft && status === 'idle' && (
        <div className="mb-6 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <RotateCcw className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-950 dark:text-amber-100">
                Unfinished recording found
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 font-mono tabular-nums">
                {formatDuration(recoveryDraft.durationSec)} · {formatBytes(recoveryDraft.sizeBytes)} · {recoveryDraft.format.toUpperCase()}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onDiscardDraft()}
              className="min-h-[40px] px-3 rounded-xl text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => void onRecoverDraft()}
              className="min-h-[40px] px-4 rounded-xl text-xs font-medium bg-amber-800 dark:bg-amber-400 text-white dark:text-amber-950 hover:opacity-90 transition-opacity"
            >
              Save to Library
            </button>
          </div>
        </div>
      )}

      {/* Alerts / notices */}
      {error && (
        <div
          role="alert"
          className="mb-6 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 p-4 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#C02F21] dark:text-[#F87171] shrink-0 mt-0.5" />
            <p className="text-sm text-red-950 dark:text-red-100 leading-relaxed">{error}</p>
          </div>
          <button
            type="button"
            onClick={onDismissMessages}
            className="text-xs font-medium text-red-800 dark:text-red-300 hover:underline whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {notice && !error && (
        <div
          role="status"
          className="mb-6 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 p-3.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <p className="text-sm text-emerald-950 dark:text-emerald-100">{notice}</p>
          </div>
          <button
            type="button"
            onClick={onDismissMessages}
            className="text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Primary Recorder Deck */}
        <section
          aria-label="Voice recorder studio"
          className="lg:col-span-7 xl:col-span-8 rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-6 sm:p-8 flex flex-col justify-between min-h-[470px] sm:min-h-[540px]"
        >
          {/* Quiet Header Info Line */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1] text-balance">
                {status === 'recording'
                  ? 'Recording in progress'
                  : status === 'paused'
                    ? 'Recording paused'
                    : status === 'saving'
                      ? 'Saving recording...'
                      : 'Ready to record'}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#62625D] dark:text-[#9A9CA2]">
                {activeFormat.label} · {settings.preferredLanguage === 'Auto' ? 'Auto language' : settings.preferredLanguage}
                {settings.noiseSuppression ? ' · Noise suppression on' : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#62625D] dark:text-[#9A9CA2]">
              <Headphones className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[160px] sm:max-w-[220px]">{activeDeviceLabel}</span>
            </div>
          </div>

          {/* Center Timer + Live Waveform Canvas */}
          <div className="my-6 sm:my-8 flex flex-col items-center">
            <div
              data-testid="live-timer"
              className={`font-mono text-5xl sm:text-6xl lg:text-7xl font-medium tracking-tight tabular-nums transition-colors ${
                status === 'recording'
                  ? 'text-[#D93829] dark:text-[#F05243]'
                  : 'text-[#141413] dark:text-[#F4F4F1]'
              }`}
            >
              {formatLiveTimer(elapsedMs)}
            </div>
            <p className="mt-2 text-xs text-[#62625D] dark:text-[#9A9CA2] min-h-[16px]">
              {status === 'recording'
                ? 'Audio saves privately on this device when stopped'
                : status === 'paused'
                  ? 'Tap Resume to continue or Stop to save'
                  : permissionState === 'denied'
                    ? 'Microphone blocked — allow access in browser settings or import audio'
                    : 'No time limit — saved directly to device storage'}
            </p>

            <div className="w-full mt-6 px-2 py-3 rounded-2xl bg-[#F7F7F5] dark:bg-[#111215] border border-[#EBEBE6] dark:border-[#22242A]">
              <LiveWaveform status={status} analyserRef={analyserRef} isDark={isDark} />
            </div>
          </div>

          {/* Tactile Primary Controls */}
          <div className="flex flex-col items-center gap-5">
            <div className="flex items-center justify-center gap-6 sm:gap-8">
              {isActive ? (
                <>
                  <button
                    type="button"
                    onClick={() => void onCancel()}
                    aria-label="Discard recording"
                    className="w-14 h-14 rounded-full bg-[#F2F2EE] dark:bg-[#22242A] text-[#52524E] dark:text-[#B4B6BC] hover:text-[#D93829] dark:hover:text-[#F05243] flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>

                  <div className="relative flex items-center justify-center">
                    {status === 'recording' && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full bg-[#D93829]/25 dark:bg-[#F05243]/25 animate-record-ring"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => void onStop()}
                      aria-label="Stop and save recording"
                      className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#D93829] dark:bg-[#F05243] text-white flex items-center justify-center shadow-lg hover:opacity-95 active:scale-[0.96] transition-transform"
                    >
                      <Square className="w-7 h-7 sm:w-8 sm:h-8 fill-current rounded-[4px]" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={status === 'recording' ? onPause : onResume}
                    aria-label={status === 'recording' ? 'Pause recording' : 'Resume recording'}
                    className="w-14 h-14 rounded-full bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] flex items-center justify-center hover:opacity-90 active:scale-[0.96] transition-all"
                  >
                    {status === 'recording' ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>
                </>
              ) : (
                <div className="relative flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => void onStart()}
                    disabled={status === 'saving'}
                    aria-label="Start recording"
                    className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#D93829] dark:bg-[#F05243] text-white flex items-center justify-center shadow-lg hover:scale-[1.03] active:scale-[0.95] disabled:opacity-60 transition-transform focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#D93829]/35"
                  >
                    <Mic className="w-8 h-8 sm:w-9 sm:h-9" />
                  </button>
                </div>
              )}
            </div>

            {/* Secondary Upload Audio Action */}
            {!isActive && (
              <div className="flex flex-wrap items-center justify-center gap-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-medium text-[#3F3F3B] dark:text-[#D4D6DA] bg-[#F2F2EE] dark:bg-[#22242A] hover:bg-[#E7E7E1] dark:hover:bg-[#2C2F37] flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import Audio File
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Studio Controls & Recent Recordings Column */}
        <aside className="lg:col-span-5 xl:col-span-4 flex flex-col gap-6">
          {/* Quick Capture Settings */}
          <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">
              Capture Settings
            </h2>

            <div className="mt-4 space-y-4">
              {/* Format */}
              <div>
                <label htmlFor="quick-format" className="block text-xs text-[#62625D] dark:text-[#9A9CA2] mb-1.5">
                  Audio format
                </label>
                <select
                  id="quick-format"
                  value={activeFormat.id}
                  disabled={isActive}
                  onChange={(e) => onUpdateSettings({ defaultFormat: e.target.value as AudioFormatId })}
                  className="w-full min-h-[44px] pl-3 pr-8 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1] focus:outline-none focus:ring-2 focus:ring-[#D93829]/40 disabled:opacity-50"
                >
                  {formats.map((f) => (
                    <option key={f.id} value={f.id} disabled={!f.supported}>
                      {f.label} {f.supported ? (f.id === 'wav' ? '· Lossless PCM' : '') : '(unsupported)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Language */}
              <div>
                <label htmlFor="quick-language" className="block text-xs text-[#62625D] dark:text-[#9A9CA2] mb-1.5">
                  Transcription language
                </label>
                <select
                  id="quick-language"
                  value={settings.preferredLanguage}
                  onChange={(e) => onUpdateSettings({ preferredLanguage: e.target.value as SupportedLanguage })}
                  className="w-full min-h-[44px] px-3 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1] focus:outline-none focus:ring-2 focus:ring-[#D93829]/40"
                >
                  {SUPPORTED_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang === 'Auto' ? 'Auto-detect language' : lang}
                    </option>
                  ))}
                </select>
              </div>

              {/* Input Device (Bluetooth / Wired / Built-in) */}
              {inputDevices.length > 1 && (
                <div>
                  <label htmlFor="quick-device" className="block text-xs text-[#62625D] dark:text-[#9A9CA2] mb-1.5">
                    Microphone input
                  </label>
                  <select
                    id="quick-device"
                    value={settings.audioDeviceId}
                    disabled={isActive}
                    onChange={(e) => onUpdateSettings({ audioDeviceId: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1] focus:outline-none focus:ring-2 focus:ring-[#D93829]/40 disabled:opacity-50"
                  >
                    <option value="default">System default microphone</option>
                    {inputDevices.map((d, i) => (
                      <option key={d.deviceId || i} value={d.deviceId}>
                        {d.label || `Microphone ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Noise Suppression Toggle */}
              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">Noise suppression</p>
                  <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">Filter background hum & wind</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.noiseSuppression}
                  aria-label="Toggle noise suppression"
                  disabled={isActive}
                  onClick={() => onUpdateSettings({ noiseSuppression: !settings.noiseSuppression })}
                  className={`relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                    settings.noiseSuppression ? 'bg-[#D93829] dark:bg-[#F05243]' : 'bg-[#D4D4CE] dark:bg-[#2F323A]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-1 ${
                      settings.noiseSuppression ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-[#ECECE7] dark:border-[#23252A] flex items-start gap-2.5 text-xs text-[#62625D] dark:text-[#9A9CA2]">
              <Shield className="w-4 h-4 shrink-0 mt-0.5 text-[#141413] dark:text-[#F4F4F1]" />
              <p className="leading-relaxed">
                Stored privately on this device. Audio is never uploaded unless you request AI transcription.
              </p>
            </div>
          </div>

          {/* Recent Recordings */}
          <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6 flex-1 flex flex-col">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">
                Recent Recordings
              </h2>
              <button
                type="button"
                onClick={onOpenLibrary}
                className="text-xs font-medium text-[#62625D] dark:text-[#9A9CA2] hover:text-[#141413] dark:hover:text-[#F4F4F1] transition-colors whitespace-nowrap"
              >
                View all
              </button>
            </div>

            {recentRecordings.length === 0 ? (
              <p className="mt-6 text-sm text-[#62625D] dark:text-[#9A9CA2]">
                Your saved recordings will appear here.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#ECECE7] dark:divide-[#23252A]">
                {recentRecordings.slice(0, 4).map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => onOpenRecording(rec.id)}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:opacity-80 transition-opacity min-h-[56px]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1] truncate">
                        {rec.title}
                      </p>
                      <p className="text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums mt-0.5 truncate">
                        {formatDuration(rec.durationSec)} · {formatRecordingDate(rec.createdAt)}
                        {rec.language ? ` · ${rec.language}` : ''}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#8E8E88] shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
