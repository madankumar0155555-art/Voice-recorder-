import { Download, HardDrive, Mic, Moon, Shield, Smartphone, Sun, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  SUPPORTED_LANGUAGES,
  type AudioFormatId,
  type RecorderSettings,
  type Recording,
  type SupportedLanguage,
} from '../types/recorder';
import { computeStorageStats, formatBytes, formatDuration } from '../utils/audioUtils';
import { getBrowserStorageQuota } from '../utils/storage';
import { getFormatCapabilities } from '../utils/wavRecorder';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { PermissionStateKind } from '../hooks/useVoiceRecorder';
import { ConsentModal } from './ConsentModal';

interface SettingsViewProps {
  settings: RecorderSettings;
  recordings: Recording[];
  permissionState: PermissionStateKind;
  inputDevices: MediaDeviceInfo[];
  onUpdateSettings: (patch: Partial<RecorderSettings>) => void;
  onRequestMicTest: () => Promise<boolean>;
  onClearAllData: () => Promise<void>;
}

export function SettingsView({
  settings,
  recordings,
  permissionState,
  inputDevices,
  onUpdateSettings,
  onRequestMicTest,
  onClearAllData,
}: SettingsViewProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [quota, setQuota] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [micTesting, setMicTesting] = useState(false);

  const formats = getFormatCapabilities();
  const stats = computeStorageStats(recordings);

  useEffect(() => {
    void getBrowserStorageQuota().then(setQuota);
  }, [recordings.length]);

  const permissionLabel =
    permissionState === 'granted'
      ? 'Allowed'
      : permissionState === 'denied'
        ? 'Blocked in browser settings'
        : permissionState === 'unsupported'
          ? 'Unsupported browser'
          : 'Not requested yet';

  const usagePct = quota && quota.quotaBytes > 0 ? Math.min(100, (quota.usageBytes / quota.quotaBytes) * 100) : 0;

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#62625D] dark:text-[#9A9CA2]">
          Audio quality, microphone inputs, privacy, storage, and app installation.
        </p>
      </div>

      {/* Appearance & App Install */}
      <section className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6 space-y-5">
        <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">Appearance & App</h2>

        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">Theme</p>
            <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">Switch between light and dark studio surfaces</p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3F3EF] dark:bg-[#111215]">
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                settings.theme === 'light'
                  ? 'bg-white text-[#141413] shadow-xs'
                  : 'text-[#62625D] dark:text-[#9A9CA2]'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                settings.theme === 'dark'
                  ? 'bg-[#25272E] text-[#F4F4F1] shadow-xs'
                  : 'text-[#62625D] dark:text-[#9A9CA2]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        <div className="pt-4 border-t border-[#ECECE7] dark:border-[#23252A] flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Smartphone className="w-5 h-5 text-[#141413] dark:text-[#F4F4F1] mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">Install on Home Screen</p>
              <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">
                {isInstalled
                  ? 'Running as an installed standalone app.'
                  : 'Use Voice Recorder AI offline like a native mobile app.'}
              </p>
            </div>
          </div>
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void install()}
              className="min-h-[40px] px-4 rounded-xl text-xs font-medium bg-[#D93829] dark:bg-[#F05243] text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Install App
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="min-h-[40px] px-3.5 rounded-xl text-xs font-medium bg-[#F2F2EE] dark:bg-[#22242A] text-[#141413] dark:text-[#F4F4F1] whitespace-nowrap shrink-0"
            >
              How to install
            </button>
          )}
        </div>
      </section>

      {/* Audio & Microphone */}
      <section className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">Audio & Microphone</h2>
          <button
            type="button"
            disabled={micTesting}
            onClick={() => {
              setMicTesting(true);
              void onRequestMicTest().finally(() => setMicTesting(false));
            }}
            className="min-h-[36px] px-3 rounded-lg text-xs font-medium bg-[#F2F2EE] dark:bg-[#22242A] text-[#141413] dark:text-[#F4F4F1] flex items-center gap-1.5"
          >
            <Mic className="w-3.5 h-3.5" />
            {micTesting ? 'Checking...' : 'Check Mic Permission'}
          </button>
        </div>

        <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">
          Microphone status: <span className="font-medium text-[#141413] dark:text-[#F4F4F1]">{permissionLabel}</span>
        </p>

        {/* Input device */}
        <div>
          <label htmlFor="settings-mic" className="block text-xs text-[#62625D] dark:text-[#9A9CA2] mb-1.5">
            Microphone input (built-in, wired headset, or Bluetooth)
          </label>
          <select
            id="settings-mic"
            value={settings.audioDeviceId}
            onChange={(e) => onUpdateSettings({ audioDeviceId: e.target.value })}
            className="w-full min-h-[44px] px-3 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1]"
          >
            <option value="default">System default microphone</option>
            {inputDevices.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Audio Input ${i + 1}`}
              </option>
            ))}
          </select>
        </div>

        {/* Recording Format Support */}
        <div>
          <p className="text-xs text-[#62625D] dark:text-[#9A9CA2] mb-2">Recording format</p>
          <div className="divide-y divide-[#ECECE7] dark:divide-[#23252A] rounded-2xl border border-[#ECECE7] dark:border-[#23252A] overflow-hidden">
            {formats.map((f) => {
              const selected = settings.defaultFormat === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={!f.supported}
                  onClick={() => onUpdateSettings({ defaultFormat: f.id as AudioFormatId })}
                  className={`w-full px-4 py-3 flex items-center justify-between text-left transition-colors disabled:opacity-50 ${
                    selected ? 'bg-[#F3F3EE] dark:bg-[#202229]' : 'hover:bg-[#F9F9F6] dark:hover:bg-[#1C1E23]'
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">{f.label}</p>
                    <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">{f.note}</p>
                  </div>
                  <span className="text-xs font-medium text-[#52524E] dark:text-[#B4B6BC]">
                    {selected ? 'Selected' : f.supported ? 'Supported' : 'Unavailable'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Processing toggles */}
        <div className="space-y-4 pt-2">
          {[
            {
              key: 'noiseSuppression' as const,
              title: 'Noise suppression',
              desc: 'Reduces constant background hum, fans, and wind noise.',
            },
            {
              key: 'echoCancellation' as const,
              title: 'Echo cancellation',
              desc: 'Helps keep speech clear when recording in reflective rooms.',
            },
            {
              key: 'autoGainControl' as const,
              title: 'Automatic gain control',
              desc: 'Balances quiet and louder voices automatically.',
            },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">{item.title}</p>
                <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">{item.desc}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings[item.key]}
                aria-label={item.title}
                onClick={() => onUpdateSettings({ [item.key]: !settings[item.key] })}
                className={`relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors ${
                  settings[item.key] ? 'bg-[#D93829] dark:bg-[#F05243]' : 'bg-[#D4D4CE] dark:bg-[#2F323A]'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-1 ${
                    settings[item.key] ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Language & Privacy */}
      <section className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#141413] dark:text-[#F4F4F1]" />
          <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">Language & Privacy</h2>
        </div>

        <div>
          <label htmlFor="settings-lang" className="block text-xs text-[#62625D] dark:text-[#9A9CA2] mb-1.5">
            Default transcription language
          </label>
          <select
            id="settings-lang"
            value={settings.preferredLanguage}
            onChange={(e) => onUpdateSettings({ preferredLanguage: e.target.value as SupportedLanguage })}
            className="w-full min-h-[44px] px-3 rounded-xl text-sm bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1]"
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {lang === 'Auto' ? 'Auto-detect language' : lang}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-[#62625D] dark:text-[#9A9CA2]">
            Supports Hindi, English, Hinglish, Tamil, Telugu, Bengali, Marathi, Gujarati, Punjabi, and Urdu.
          </p>
        </div>

        <div className="flex items-center justify-between gap-4 pt-2">
          <div>
            <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">Remember AI upload permission</p>
            <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">
              When off, the app asks before sending any recording to Gemini for transcription or notes.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.aiUploadConsentGranted}
            aria-label="Remember AI upload permission"
            onClick={() => onUpdateSettings({ aiUploadConsentGranted: !settings.aiUploadConsentGranted })}
            className={`relative inline-flex h-7 w-12 shrink-0 rounded-full transition-colors ${
              settings.aiUploadConsentGranted ? 'bg-[#D93829] dark:bg-[#F05243]' : 'bg-[#D4D4CE] dark:bg-[#2F323A]'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform mt-1 ${
                settings.aiUploadConsentGranted ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Storage Management */}
      <section className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-[#141413] dark:text-[#F4F4F1]" />
          <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F4F1]">On-Device Storage</h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
          <div>
            <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">Recordings</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#141413] dark:text-[#F4F4F1] mt-0.5">
              {stats.count}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">Total duration</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#141413] dark:text-[#F4F4F1] mt-0.5">
              {formatDuration(stats.totalDurationSec)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">Space used</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#141413] dark:text-[#F4F4F1] mt-0.5">
              {formatBytes(stats.totalBytes)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">Transcribed</p>
            <p className="text-xl font-semibold font-mono tabular-nums text-[#141413] dark:text-[#F4F4F1] mt-0.5">
              {stats.transcribedCount}
            </p>
          </div>
        </div>

        {quota && quota.quotaBytes > 0 && (
          <div>
            <div className="h-2 rounded-full bg-[#ECECE7] dark:bg-[#23252A] overflow-hidden">
              <div
                style={{ width: `${Math.max(1.5, usagePct)}%` }}
                className="h-full bg-[#141413] dark:bg-[#F4F4F1] rounded-full"
              />
            </div>
            <p className="mt-1.5 text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums">
              {formatBytes(quota.usageBytes)} used of {formatBytes(quota.quotaBytes)} browser storage
            </p>
          </div>
        )}

        <div className="pt-2">
          <button
            type="button"
            disabled={recordings.length === 0}
            onClick={() => setConfirmClearAll(true)}
            className="min-h-[42px] px-4 rounded-xl text-xs font-medium text-[#C02F21] dark:text-[#F87171] border border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40 flex items-center gap-2 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Permanently Delete All Recordings
          </button>
        </div>
      </section>

      <ConsentModal
        open={confirmClearAll}
        title="Erase all recordings?"
        description="This permanently deletes every recording, audio file, transcript, and folder stored on this device. This cannot be undone."
        confirmLabel="Delete Everything"
        destructive
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={() => {
          setConfirmClearAll(false);
          void onClearAllData();
        }}
      />

      <ConsentModal
        open={showIOSGuide}
        title="Install on iPhone or iPad"
        description="Tap the Share button in Safari, then choose Add to Home Screen to launch Voice Recorder AI offline like an app."
        confirmLabel="Got it"
        cancelLabel="Close"
        onCancel={() => setShowIOSGuide(false)}
        onConfirm={() => setShowIOSGuide(false)}
      />
    </div>
  );
}
