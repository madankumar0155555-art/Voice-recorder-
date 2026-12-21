import { FolderOpen, Library, Mic, Moon, Settings, Sun, WifiOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type AppView,
  type Folder,
  type RecorderSettings,
  type Recording,
  type RecoveryDraft,
} from './types/recorder';
import { computeStorageStats, formatBytes, formatDuration } from './utils/audioUtils';
import {
  clearAllLocalData,
  clearRecoveryDraft,
  deleteFolder,
  deleteRecording,
  loadFolders,
  loadRecordings,
  loadRecoveryDraft,
  loadSettings,
  saveFolder,
  saveRecording,
  saveSettings,
  seedInitialLibraryIfNeeded,
} from './utils/storage';
import { extractWaveformFromBlob } from './utils/wavRecorder';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useVoiceRecorder, type FinishedRecording } from './hooks/useVoiceRecorder';
import { RecordView } from './components/RecordView';
import { LibraryView } from './components/LibraryView';
import { FoldersView } from './components/FoldersView';
import { SettingsView } from './components/SettingsView';

export default function App() {
  const [settings, setSettings] = useState<RecorderSettings>(() => loadSettings());
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab === 'library' || tab === 'folders' || tab === 'settings' || tab === 'record') {
      return tab;
    }
    return 'record';
  });

  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [selectedRecordingId, setSelectedRecordingId] = useState<string | null>(null);
  const [activeFolderFilter, setActiveFolderFilter] = useState<string | 'all' | 'favorites' | 'unfiled'>('all');
  const [recoveryDraft, setRecoveryDraft] = useState<RecoveryDraft | null>(null);
  const [booted, setBooted] = useState(false);

  const isOnline = useOnlineStatus();
  const isDark = settings.theme === 'dark';

  // Keep <html> .dark class synchronized with user theme choice
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveSettings(settings);
  }, [settings, isDark]);

  // Initial database boot & seed sample recordings once
  const refreshAll = useCallback(async () => {
    const [recs, flds, draft] = await Promise.all([
      loadRecordings(),
      loadFolders(),
      loadRecoveryDraft(),
    ]);
    setRecordings(recs);
    setFolders(flds);
    setRecoveryDraft(draft?.meta || null);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await seedInitialLibraryIfNeeded();
        await refreshAll();
      } catch {
        // Leave empty state usable even if IndexedDB is blocked.
      } finally {
        setBooted(true);
      }
    })();
  }, [refreshAll]);

  const updateSettings = useCallback((patch: Partial<RecorderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleRecordingSaved = useCallback(async (result: FinishedRecording) => {
    const now = Date.now();
    const labelTime = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const rec: Recording = {
      id: `rec-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: `Recording ${labelTime}`,
      createdAt: now,
      updatedAt: now,
      durationSec: result.durationSec,
      sizeBytes: result.blob.size,
      mimeType: result.mimeType,
      format: result.format,
      sampleRate: result.sampleRate,
      folderId: null,
      isFavorite: false,
      tags: [],
      waveform: result.waveform,
      sourceDevice: result.sourceDevice,
      noiseReduced: result.noiseReduced,
    };
    await saveRecording(rec, result.blob);
    setRecordings((prev) => [rec, ...prev]);
    setSelectedRecordingId(rec.id);
    setRecoveryDraft(null);
  }, []);

  const recorder = useVoiceRecorder({
    settings,
    onRecordingSaved: handleRecordingSaved,
  });

  // Trigger quick recording shortcut when launched via home-screen shortcut (?action=record)
  useEffect(() => {
    if (!booted) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') === 'record' && recorder.status === 'idle') {
      window.history.replaceState({}, '', '/');
      void recorder.startRecording();
    }
  }, [booted]);

  const handleImportAudioFile = useCallback(async (file: File) => {
    const now = Date.now();
    const extracted = await extractWaveformFromBlob(file, 64);
    const ext = (file.name.split('.').pop() || 'wav').toLowerCase();
    const fmt = ext === 'mp3' ? 'mp3' : ext === 'm4a' || ext === 'aac' ? 'm4a' : ext === 'webm' ? 'webm' : 'wav';
    const baseName = file.name.replace(/\.[^.]+$/, '').trim() || 'Imported Audio';
    const rec: Recording = {
      id: `imp-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: baseName,
      createdAt: now,
      updatedAt: now,
      durationSec: extracted.durationSec || 1,
      sizeBytes: file.size,
      mimeType: file.type || (fmt === 'mp3' ? 'audio/mpeg' : fmt === 'm4a' ? 'audio/mp4' : fmt === 'webm' ? 'audio/webm' : 'audio/wav'),
      format: fmt,
      sampleRate: 44100,
      folderId: null,
      isFavorite: false,
      tags: ['Imported'],
      waveform: extracted.waveform,
      sourceDevice: 'Imported File',
    };
    await saveRecording(rec, file);
    setRecordings((prev) => [rec, ...prev]);
    setSelectedRecordingId(rec.id);
    setView('library');
  }, []);

  const handleUpdateRecording = useCallback(async (updated: Recording, newBlob?: Blob) => {
    await saveRecording(updated, newBlob);
    setRecordings((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }, []);

  const handleDeleteRecording = useCallback(async (id: string) => {
    await deleteRecording(id);
    setRecordings((prev) => prev.filter((r) => r.id !== id));
    setSelectedRecordingId((cur) => (cur === id ? null : cur));
  }, []);

  const handleCreateFolder = useCallback(async (name: string) => {
    const fld: Folder = {
      id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      createdAt: Date.now(),
    };
    await saveFolder(fld);
    setFolders((prev) => [...prev, fld]);
  }, []);

  const handleRenameFolder = useCallback(async (id: string, name: string) => {
    const target = folders.find((f) => f.id === id);
    if (!target) return;
    const updated = { ...target, name };
    await saveFolder(updated);
    setFolders((prev) => prev.map((f) => (f.id === id ? updated : f)));
  }, [folders]);

  const handleDeleteFolder = useCallback(async (id: string) => {
    await deleteFolder(id);
    setFolders((prev) => prev.filter((f) => f.id !== id));
    setRecordings((prev) => prev.map((r) => (r.folderId === id ? { ...r, folderId: null } : r)));
    setActiveFolderFilter((cur) => (cur === id ? 'all' : cur));
  }, []);

  const handleRecoverDraft = useCallback(async () => {
    const stored = await loadRecoveryDraft();
    if (!stored) return;
    const rec: Recording = {
      id: `rec-recovered-${Date.now()}`,
      title: stored.meta.title,
      createdAt: stored.meta.startedAt,
      updatedAt: Date.now(),
      durationSec: stored.meta.durationSec,
      sizeBytes: stored.blob.size,
      mimeType: stored.meta.mimeType,
      format: stored.meta.format,
      sampleRate: 16000,
      folderId: null,
      isFavorite: false,
      tags: ['Recovered'],
      waveform: stored.meta.waveform,
    };
    await saveRecording(rec, stored.blob);
    await clearRecoveryDraft();
    setRecoveryDraft(null);
    setRecordings((prev) => [rec, ...prev]);
    setSelectedRecordingId(rec.id);
    setView('library');
  }, []);

  const handleDiscardDraft = useCallback(async () => {
    await clearRecoveryDraft();
    setRecoveryDraft(null);
  }, []);

  const handleClearAllData = useCallback(async () => {
    await clearAllLocalData();
    setRecordings([]);
    setFolders([]);
    setSelectedRecordingId(null);
    setRecoveryDraft(null);
    setActiveFolderFilter('all');
  }, []);

  const stats = useMemo(() => computeStorageStats(recordings), [recordings]);

  const navItems: Array<{ id: AppView; label: string; icon: typeof Mic }> = [
    { id: 'record', label: 'Record', icon: Mic },
    { id: 'library', label: 'Library', icon: Library },
    { id: 'folders', label: 'Folders', icon: FolderOpen },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#F7F7F5] dark:bg-[#0E0F11] text-[#141413] dark:text-[#F4F4F1] flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 xl:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-[#E4E4E0] dark:border-[#23252A] bg-white/80 dark:bg-[#131417] px-4 py-6 justify-between">
        <div>
          <button
            type="button"
            onClick={() => setView('record')}
            className="flex items-center gap-3 px-2 py-1 text-left w-full"
          >
            <img
              src="/pwa-192x192.png"
              alt="Voice Recorder AI"
              className="w-8 h-8 rounded-lg shrink-0"
              referrerPolicy="no-referrer"
            />
            <span className="text-base font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1] whitespace-nowrap">
              Voice Recorder AI
            </span>
          </button>

          <nav aria-label="Main navigation" className="mt-8 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`w-full min-h-[44px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413]'
                      : 'text-[#52524E] dark:text-[#A4A7AE] hover:bg-[#F2F2EE] dark:hover:bg-[#1E2026] hover:text-[#141413] dark:hover:text-[#F4F4F1]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'record' && recorder.status === 'recording' && (
                    <span className="ml-auto text-[11px] font-mono text-[#F05243]">REC</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quiet bottom utility block */}
        <div className="space-y-4 px-2">
          <div className="pt-4 border-t border-[#ECECE7] dark:border-[#23252A] text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums space-y-1">
            <p>{stats.count} recordings · {formatDuration(stats.totalDurationSec)}</p>
            <p>{formatBytes(stats.totalBytes)} on device</p>
          </div>
          <button
            type="button"
            onClick={() => updateSettings({ theme: isDark ? 'light' : 'dark' })}
            className="w-full min-h-[40px] px-3 rounded-xl text-xs font-medium bg-[#F3F3EF] dark:bg-[#1E2026] text-[#3F3F3B] dark:text-[#D4D6DA] hover:bg-[#E8E8E2] dark:hover:bg-[#272A32] flex items-center justify-center gap-2 transition-colors"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Top Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] pt-safe bg-[#F7F7F5]/90 dark:bg-[#0E0F11]/90 backdrop-blur-md border-b border-[#E4E4E0] dark:border-[#23252A] px-4 flex items-center justify-between">
        <span className="text-base font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1] whitespace-nowrap truncate">
          Voice Recorder AI
        </span>
        <button
          type="button"
          onClick={() => updateSettings({ theme: isDark ? 'light' : 'dark' })}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#52524E] dark:text-[#B4B6BC]"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 pb-20 lg:pb-8">
        {!isOnline && (
          <div className="bg-amber-100 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/50 px-4 py-2 flex items-center justify-center gap-2 text-xs text-amber-950 dark:text-amber-100">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline — recording and local playback continue to work normally.</span>
          </div>
        )}

        {view === 'record' && (
          <RecordView
            status={recorder.status}
            elapsedMs={recorder.elapsedMs}
            error={recorder.error}
            notice={recorder.notice}
            permissionState={recorder.permissionState}
            inputDevices={recorder.inputDevices}
            activeDeviceLabel={recorder.activeDeviceLabel}
            analyserRef={recorder.analyserRef}
            settings={settings}
            isDark={isDark}
            recentRecordings={recordings}
            recoveryDraft={recoveryDraft}
            onStart={recorder.startRecording}
            onPause={recorder.pauseRecording}
            onResume={recorder.resumeRecording}
            onStop={recorder.stopRecording}
            onCancel={recorder.cancelRecording}
            onUpdateSettings={updateSettings}
            onImportAudioFile={handleImportAudioFile}
            onOpenRecording={(id) => {
              setSelectedRecordingId(id);
              setView('library');
            }}
            onOpenLibrary={() => setView('library')}
            onRecoverDraft={handleRecoverDraft}
            onDiscardDraft={handleDiscardDraft}
            onDismissMessages={recorder.clearMessages}
          />
        )}

        {view === 'library' && (
          <LibraryView
            recordings={recordings}
            folders={folders}
            settings={settings}
            selectedId={selectedRecordingId}
            activeFolderFilter={activeFolderFilter}
            onSelectRecording={setSelectedRecordingId}
            onChangeFolderFilter={setActiveFolderFilter}
            onUpdateRecording={handleUpdateRecording}
            onDeleteRecording={handleDeleteRecording}
            onGrantAIConsent={() => updateSettings({ aiUploadConsentGranted: true })}
            onStartRecordNav={() => setView('record')}
          />
        )}

        {view === 'folders' && (
          <FoldersView
            folders={folders}
            recordings={recordings}
            onCreateFolder={handleCreateFolder}
            onRenameFolder={handleRenameFolder}
            onDeleteFolder={handleDeleteFolder}
            onOpenFolderInLibrary={(folderId) => {
              setActiveFolderFilter(folderId);
              setSelectedRecordingId(null);
              setView('library');
            }}
          />
        )}

        {view === 'settings' && (
          <SettingsView
            settings={settings || DEFAULT_SETTINGS}
            recordings={recordings}
            permissionState={recorder.permissionState}
            inputDevices={recorder.inputDevices}
            onUpdateSettings={updateSettings}
            onRequestMicTest={recorder.requestMicrophoneTest}
            onClearAllData={handleClearAllData}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-[#F7F7F5]/95 dark:bg-[#131417]/95 backdrop-blur-md border-t border-[#E4E4E0] dark:border-[#23252A] grid grid-cols-4 items-center"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setView(item.id);
                if (item.id === 'library') setSelectedRecordingId(null);
              }}
              aria-label={item.label}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active
                  ? 'text-[#D93829] dark:text-[#F05243]'
                  : 'text-[#62625D] dark:text-[#8E9199]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
