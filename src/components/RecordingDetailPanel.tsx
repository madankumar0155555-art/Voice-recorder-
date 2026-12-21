import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  Folder as FolderIcon,
  Languages,
  ListChecks,
  Loader2,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  SUPPORTED_LANGUAGES,
  TARGET_TRANSLATION_LANGUAGES,
  type Folder,
  type RecorderSettings,
  type Recording,
  type SupportedLanguage,
} from '../types/recorder';
import {
  formatBytes,
  formatDuration,
  formatRecordingDate,
  normalizeTag,
  sanitizeFilename,
} from '../utils/audioUtils';
import { blobToBase64, enhanceAudioBlob } from '../utils/wavRecorder';
import { getRecordingBlob, saveRecording } from '../utils/storage';
import { ConsentModal } from './ConsentModal';
import { WaveformPlayer } from './WaveformPlayer';

interface RecordingDetailPanelProps {
  recording: Recording;
  folders: Folder[];
  settings: RecorderSettings;
  onUpdateRecording: (updated: Recording, newBlob?: Blob) => Promise<void>;
  onDeleteRecording: (id: string) => Promise<void>;
  onGrantAIConsent: () => void;
  onBackMobile?: () => void;
}

type StudioTab = 'transcript' | 'summary' | 'points' | 'notes' | 'translate';

export function RecordingDetailPanel({
  recording,
  folders,
  settings,
  onUpdateRecording,
  onDeleteRecording,
  onGrantAIConsent,
  onBackMobile,
}: RecordingDetailPanelProps) {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('transcript');

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(recording.title);
  const [newTag, setNewTag] = useState('');
  const [addingTag, setAddingTag] = useState(false);

  const [preferredLang, setPreferredLang] = useState<SupportedLanguage>(settings.preferredLanguage);
  const [targetLang, setTargetLang] = useState<Exclude<SupportedLanguage, 'Auto'>>('Hindi');

  const [transcribing, setTranscribing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [enhancing, setEnhancing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingAIAction, setPendingAIAction] = useState<null | 'transcribe' | 'analyze' | 'translate'>(null);

  useEffect(() => {
    setTitleDraft(recording.title);
    setEditingTitle(false);
    setAiError(null);
    setFeedback(null);
  }, [recording.id, recording.title]);

  useEffect(() => {
    let url: string | null = null;
    let active = true;
    (async () => {
      const blob = await getRecordingBlob(recording.id);
      if (!active) return;
      if (blob) {
        url = URL.createObjectURL(blob);
        setAudioUrl(url);
      } else {
        setAudioUrl(null);
      }
    })();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recording.id, recording.sizeBytes, recording.updatedAt]);

  const showTempFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2800);
  };

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showTempFeedback('Copy unavailable in this browser.');
    }
  };

  const handleRenameSave = async () => {
    const clean = titleDraft.trim();
    if (!clean) {
      setTitleDraft(recording.title);
      setEditingTitle(false);
      return;
    }
    if (clean !== recording.title) {
      await onUpdateRecording({ ...recording, title: clean, updatedAt: Date.now() });
    }
    setEditingTitle(false);
  };

  const handleAddTag = async (raw: string) => {
    const clean = normalizeTag(raw);
    if (!clean) return;
    if (recording.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setNewTag('');
      setAddingTag(false);
      return;
    }
    await onUpdateRecording({
      ...recording,
      tags: [...recording.tags, clean],
      updatedAt: Date.now(),
    });
    setNewTag('');
    setAddingTag(false);
  };

  const handleRemoveTag = async (tag: string) => {
    await onUpdateRecording({
      ...recording,
      tags: recording.tags.filter((t) => t !== tag),
      updatedAt: Date.now(),
    });
  };

  const handleExportAudio = async () => {
    const blob = await getRecordingBlob(recording.id);
    if (!blob) {
      setAiError('Audio data could not be loaded for export.');
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename(recording.title, recording.format);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showTempFeedback('Audio exported.');
  };

  const handleExportTranscript = () => {
    const parts: string[] = [recording.title, `Recorded: ${new Date(recording.createdAt).toLocaleString()}`];
    if (recording.language) parts.push(`Language: ${recording.language}`);
    if (recording.transcript) parts.push(`\n--- Transcript ---\n${recording.transcript}`);
    if (recording.aiInsights?.summary) parts.push(`\n--- Summary ---\n${recording.aiInsights.summary}`);
    if (recording.aiInsights?.keyPoints?.length) {
      parts.push(`\n--- Key Points ---\n${recording.aiInsights.keyPoints.map((k) => `• ${k}`).join('\n')}`);
    }
    if (recording.aiInsights?.notes) parts.push(`\n--- Notes ---\n${recording.aiInsights.notes}`);

    const blob = new Blob([parts.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename(`${recording.title}_notes`, 'txt');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showTempFeedback('Notes exported as text.');
  };

  const handleShare = async () => {
    const blob = await getRecordingBlob(recording.id);
    if (navigator.share && blob) {
      const file = new File([blob], sanitizeFilename(recording.title, recording.format), {
        type: recording.mimeType || 'audio/wav',
      });
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: recording.title,
            text: recording.aiInsights?.summary || recording.transcript?.slice(0, 200) || recording.title,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: recording.title,
          text: recording.aiInsights?.summary || recording.transcript || recording.title,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await handleExportAudio();
  };

  const handleEnhanceAudio = async () => {
    setEnhancing(true);
    setAiError(null);
    try {
      const blob = await getRecordingBlob(recording.id);
      if (!blob) throw new Error('Audio data is unavailable.');
      const enhanced = await enhanceAudioBlob(blob);
      const updated: Recording = {
        ...recording,
        format: 'wav',
        mimeType: 'audio/wav',
        sizeBytes: enhanced.blob.size,
        durationSec: enhanced.durationSec || recording.durationSec,
        waveform: enhanced.waveform,
        noiseReduced: true,
        updatedAt: Date.now(),
      };
      await saveRecording(updated, enhanced.blob);
      await onUpdateRecording(updated, enhanced.blob);
      showTempFeedback('Voice clarity enhanced and saved on-device.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Audio enhancement failed.');
    } finally {
      setEnhancing(false);
    }
  };

  const runTranscribe = async () => {
    setTranscribing(true);
    setAiError(null);
    try {
      const blob = await getRecordingBlob(recording.id);
      if (!blob) throw new Error('Audio file is not available locally.');
      const audioBase64 = await blobToBase64(blob);
      const res = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: recording.mimeType || blob.type || 'audio/wav',
          preferredLanguage: preferredLang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Transcription failed (${res.status}).`);
      }
      await onUpdateRecording({
        ...recording,
        transcript: data.transcript,
        language: data.detectedLanguage || recording.language,
        updatedAt: Date.now(),
      });
      setActiveTab('transcript');
      showTempFeedback('Transcription complete.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const runAnalyze = async () => {
    if (!recording.transcript?.trim()) {
      setAiError('Transcribe the recording first to generate summary and notes.');
      return;
    }
    setAnalyzing(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: recording.transcript,
          title: recording.title,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `AI analysis failed (${res.status}).`);
      }
      await onUpdateRecording({
        ...recording,
        language: data.detectedLanguage || recording.language,
        aiInsights: {
          summary: data.summary,
          keyPoints: data.keyPoints || [],
          notes: data.notes || '',
          detectedLanguage: data.detectedLanguage,
          suggestedTags: data.suggestedTags || [],
          generatedAt: data.generatedAt || Date.now(),
        },
        updatedAt: Date.now(),
      });
      setActiveTab('summary');
      showTempFeedback('Summary, key points, and notes generated.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const runTranslate = async () => {
    if (!recording.transcript?.trim()) {
      setAiError('Transcribe the recording first before translating.');
      return;
    }
    setTranslating(true);
    setAiError(null);
    try {
      const res = await fetch('/api/ai/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: recording.transcript,
          targetLanguage: targetLang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Translation failed (${res.status}).`);
      }
      await onUpdateRecording({
        ...recording,
        translations: {
          ...(recording.translations || {}),
          [targetLang]: {
            language: targetLang,
            text: data.text,
            generatedAt: data.generatedAt || Date.now(),
          },
        },
        updatedAt: Date.now(),
      });
      setActiveTab('translate');
      showTempFeedback(`Translated to ${targetLang}.`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Translation failed.');
    } finally {
      setTranslating(false);
    }
  };

  const requestAIAction = (action: 'transcribe' | 'analyze' | 'translate') => {
    if (settings.aiUploadConsentGranted) {
      if (action === 'transcribe') void runTranscribe();
      if (action === 'analyze') void runAnalyze();
      if (action === 'translate') void runTranslate();
      return;
    }
    setPendingAIAction(action);
  };

  const activeTranslation = recording.translations?.[targetLang];

  const tabs: Array<{ id: StudioTab; label: string; icon: typeof FileText }> = [
    { id: 'transcript', label: 'Transcript', icon: FileText },
    { id: 'summary', label: 'Summary', icon: Sparkles },
    { id: 'points', label: 'Key Points', icon: ListChecks },
    { id: 'notes', label: 'Notes', icon: FileText },
    { id: 'translate', label: 'Translate', icon: Languages },
  ];

  return (
    <div className="rounded-3xl bg-white dark:bg-[#17181B] border border-[#E4E4E0] dark:border-[#27292E] p-5 sm:p-6 flex flex-col gap-5">
      {/* Header row with title, rename, favourite, share, export, delete */}
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            {onBackMobile && (
              <button
                type="button"
                onClick={onBackMobile}
                aria-label="Back to recordings list"
                className="lg:hidden min-h-[40px] min-w-[40px] -ml-2 flex items-center justify-center rounded-xl text-[#52524E] dark:text-[#B4B6BC] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0 flex-1">
              {editingTitle ? (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={titleDraft}
                    autoFocus
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleRenameSave();
                      if (e.key === 'Escape') {
                        setTitleDraft(recording.title);
                        setEditingTitle(false);
                      }
                    }}
                    aria-label="Recording title"
                    className="w-full min-h-[40px] px-3 rounded-xl text-base font-semibold bg-[#F7F7F5] dark:bg-[#111215] border border-[#D93829] text-[#141413] dark:text-[#F4F4F1] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRenameSave()}
                    aria-label="Save title"
                    className="min-h-[40px] min-w-[40px] rounded-xl bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] flex items-center justify-center shrink-0"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F4F1] truncate">
                    {recording.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setEditingTitle(true)}
                    aria-label="Rename recording"
                    className="min-h-[34px] min-w-[34px] rounded-lg text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center justify-center shrink-0"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Quiet unboxed metadata */}
              <p className="mt-1 text-xs text-[#62625D] dark:text-[#9A9CA2] font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{formatRecordingDate(recording.createdAt)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(recording.durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(recording.sizeBytes)}</span>
                <span aria-hidden="true">·</span>
                <span className="uppercase">{recording.format}</span>
                {recording.language && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{recording.language}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              void onUpdateRecording({
                ...recording,
                isFavorite: !recording.isFavorite,
                updatedAt: Date.now(),
              })
            }
            aria-label={recording.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
            className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] transition-colors shrink-0"
          >
            <Star
              className={`w-5 h-5 ${
                recording.isFavorite
                  ? 'fill-amber-400 text-amber-400'
                  : 'text-[#8E8E88] dark:text-[#787B82]'
              }`}
            />
          </button>
        </div>

        {/* Folder & Quick Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <FolderIcon className="w-4 h-4 text-[#62625D] dark:text-[#9A9CA2] shrink-0" />
            <select
              aria-label="Move recording to folder"
              value={recording.folderId || ''}
              onChange={(e) =>
                void onUpdateRecording({
                  ...recording,
                  folderId: e.target.value || null,
                  updatedAt: Date.now(),
                })
              }
              className="min-h-[36px] pl-2.5 pr-7 rounded-lg text-xs font-medium bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1]"
            >
              <option value="">No folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleShare()}
              className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[#3F3F3B] dark:text-[#D4D6DA] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
            <button
              type="button"
              onClick={() => void handleExportAudio()}
              className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[#3F3F3B] dark:text-[#D4D6DA] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete recording"
              className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[#C02F21] dark:text-[#F87171] hover:bg-red-50 dark:hover:bg-red-950/35 flex items-center gap-1 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>

        {/* Clean Tag Line */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {recording.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-[#52524E] dark:text-[#B4B6BC] bg-[#F3F3EF] dark:bg-[#22242A] px-2.5 py-1 rounded-lg"
            >
              <span>{tag}</span>
              <button
                type="button"
                onClick={() => void handleRemoveTag(tag)}
                aria-label={`Remove tag ${tag}`}
                className="text-[#8E8E88] hover:text-[#141413] dark:hover:text-[#F4F4F1]"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
          {addingTag ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAddTag(newTag);
              }}
              className="inline-flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="Tag name"
                onBlur={() => {
                  if (!newTag.trim()) setAddingTag(false);
                }}
                className="w-28 min-h-[28px] px-2 rounded-lg text-xs bg-[#F7F7F5] dark:bg-[#111215] border border-[#D93829] text-[#141413] dark:text-[#F4F4F1] focus:outline-none"
              />
              <button
                type="submit"
                className="min-h-[28px] px-2 rounded-lg bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] text-xs font-medium"
              >
                Add
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingTag(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F3F3EF] dark:hover:bg-[#22242A] transition-colors"
            >
              <Plus className="w-3 h-3" />
              Add tag
            </button>
          )}
          {recording.aiInsights?.suggestedTags
            ?.filter((st) => !recording.tags.some((t) => t.toLowerCase() === st.toLowerCase()))
            .slice(0, 2)
            .map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => void handleAddTag(st)}
                className="text-[#62625D] dark:text-[#9A9CA2] hover:text-[#141413] dark:hover:text-[#F4F4F1] underline decoration-dotted underline-offset-2"
              >
                + {st}
              </button>
            ))}
        </div>
      </div>

      {/* Audio Player */}
      <WaveformPlayer
        recording={recording}
        audioUrl={audioUrl}
        onEnhanceAudio={handleEnhanceAudio}
        enhancing={enhancing}
      />

      {/* Feedback / AI Error */}
      {feedback && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">{feedback}</p>
      )}
      {aiError && (
        <div role="alert" className="rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 p-3 text-xs text-red-900 dark:text-red-200">
          {aiError}
        </div>
      )}

      {/* AI Studio Tabs */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3F3EF] dark:bg-[#111215] overflow-x-auto" role="tablist" aria-label="AI insights">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-white dark:bg-[#23252C] text-[#141413] dark:text-[#F4F4F1] shadow-xs'
                    : 'text-[#62625D] dark:text-[#9A9CA2] hover:text-[#141413] dark:hover:text-[#F4F4F1]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Transcript Tab */}
        {activeTab === 'transcript' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  aria-label="Transcription language"
                  value={preferredLang}
                  onChange={(e) => setPreferredLang(e.target.value as SupportedLanguage)}
                  className="min-h-[38px] pl-2.5 pr-7 rounded-lg text-xs bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l === 'Auto' ? 'Auto detect' : l}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => requestAIAction('transcribe')}
                  disabled={transcribing}
                  className="min-h-[38px] px-3.5 rounded-lg text-xs font-medium bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
                >
                  {transcribing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {transcribing ? 'Transcribing...' : recording.transcript ? 'Re-transcribe' : 'Transcribe with AI'}
                </button>
              </div>
              {recording.transcript && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void copyText(recording.transcript || '', 'transcript')}
                    className="min-h-[36px] px-2.5 rounded-lg text-xs text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center gap-1"
                  >
                    {copiedKey === 'transcript' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === 'transcript' ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportTranscript}
                    className="min-h-[36px] px-2.5 rounded-lg text-xs text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .txt
                  </button>
                </div>
              )}
            </div>

            {recording.transcript ? (
              <div className="rounded-2xl bg-[#F7F7F5] dark:bg-[#111215] border border-[#ECECE7] dark:border-[#23252A] p-4">
                <p className="text-sm leading-7 text-[#262623] dark:text-[#E5E6E9] whitespace-pre-wrap">
                  {recording.transcript}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-[#D8D8D2] dark:border-[#2E3138] p-6 text-center">
                <p className="text-sm font-medium text-[#141413] dark:text-[#F4F4F1]">No transcript yet</p>
                <p className="mt-1 text-xs text-[#62625D] dark:text-[#9A9CA2]">
                  Convert speech into text across Hindi, English, Hinglish, Tamil, Telugu, Bengali, Marathi, Gujarati, Punjabi, and Urdu.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Summary Tab */}
        {activeTab === 'summary' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => requestAIAction('analyze')}
                disabled={analyzing || !recording.transcript}
                className="min-h-[38px] px-3.5 rounded-lg text-xs font-medium bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] hover:opacity-90 disabled:opacity-45 flex items-center gap-1.5 whitespace-nowrap"
              >
                {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {analyzing ? 'Generating...' : recording.aiInsights?.summary ? 'Regenerate Summary & Notes' : 'Generate Summary & Notes'}
              </button>
              {recording.aiInsights?.summary && (
                <button
                  type="button"
                  onClick={() => void copyText(recording.aiInsights?.summary || '', 'summary')}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs text-[#62625D] dark:text-[#9A9CA2] hover:bg-[#F2F2EE] dark:hover:bg-[#22242A] flex items-center gap-1"
                >
                  {copiedKey === 'summary' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'summary' ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>

            {recording.aiInsights?.summary ? (
              <div className="rounded-2xl bg-[#F7F7F5] dark:bg-[#111215] border border-[#ECECE7] dark:border-[#23252A] p-4">
                <p className="text-sm leading-7 text-[#262623] dark:text-[#E5E6E9]">
                  {recording.aiInsights.summary}
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#62625D] dark:text-[#9A9CA2] py-4">
                {recording.transcript
                  ? 'Generate a concise AI summary, key points, and structured notes from this transcript.'
                  : 'Transcribe this recording first to unlock AI summaries and notes.'}
              </p>
            )}
          </div>
        )}

        {/* Key Points Tab */}
        {activeTab === 'points' && (
          <div className="space-y-4">
            {recording.aiInsights?.keyPoints?.length ? (
              <ul className="space-y-2.5 rounded-2xl bg-[#F7F7F5] dark:bg-[#111215] border border-[#ECECE7] dark:border-[#23252A] p-4">
                {recording.aiInsights.keyPoints.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-[#262623] dark:text-[#E5E6E9]">
                    <span className="font-mono text-xs text-[#62625D] dark:text-[#9A9CA2] mt-1 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="space-y-3 py-2">
                <p className="text-sm text-[#62625D] dark:text-[#9A9CA2]">
                  {recording.transcript
                    ? 'Generate AI insights to extract the most important points.'
                    : 'Transcribe this recording first to extract important points.'}
                </p>
                <button
                  type="button"
                  onClick={() => requestAIAction('analyze')}
                  disabled={analyzing || !recording.transcript}
                  className="min-h-[38px] px-3.5 rounded-lg text-xs font-medium bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] disabled:opacity-45"
                >
                  {analyzing ? 'Extracting...' : 'Extract Key Points'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Notes Tab */}
        {activeTab === 'notes' && (
          <div className="space-y-3">
            {recording.aiInsights?.notes ? (
              <div className="rounded-2xl bg-[#F7F7F5] dark:bg-[#111215] border border-[#ECECE7] dark:border-[#23252A] p-4">
                <p className="text-sm leading-7 text-[#262623] dark:text-[#E5E6E9] whitespace-pre-wrap">
                  {recording.aiInsights.notes}
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#62625D] dark:text-[#9A9CA2] py-4">
                Structured AI notes will appear here after generating summary and notes.
              </p>
            )}
            <div className="flex items-center gap-2">
              {recording.aiInsights?.notes && (
                <button
                  type="button"
                  onClick={() => void copyText(recording.aiInsights?.notes || '', 'notes')}
                  className="min-h-[36px] px-3 rounded-lg text-xs font-medium bg-[#F2F2EE] dark:bg-[#22242A] text-[#141413] dark:text-[#F4F4F1] flex items-center gap-1.5"
                >
                  {copiedKey === 'notes' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'notes' ? 'Copied' : 'Copy Notes'}
                </button>
              )}
              <button
                type="button"
                onClick={handleExportTranscript}
                className="min-h-[36px] px-3 rounded-lg text-xs font-medium bg-[#F2F2EE] dark:bg-[#22242A] text-[#141413] dark:text-[#F4F4F1] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export All Notes (.txt)
              </button>
            </div>
          </div>
        )}

        {/* Translate Tab */}
        {activeTab === 'translate' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Target translation language"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value as Exclude<SupportedLanguage, 'Auto'>)}
                className="min-h-[38px] px-3 rounded-lg text-xs bg-[#F7F7F5] dark:bg-[#111215] border border-[#E4E4E0] dark:border-[#27292E] text-[#141413] dark:text-[#F4F4F1]"
              >
                {TARGET_TRANSLATION_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => requestAIAction('translate')}
                disabled={translating || !recording.transcript}
                className="min-h-[38px] px-3.5 rounded-lg text-xs font-medium bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] hover:opacity-90 disabled:opacity-45 flex items-center gap-1.5 whitespace-nowrap"
              >
                {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Languages className="w-3.5 h-3.5" />}
                {translating ? 'Translating...' : `Translate to ${targetLang}`}
              </button>
            </div>

            {activeTranslation ? (
              <div className="rounded-2xl bg-[#F7F7F5] dark:bg-[#111215] border border-[#ECECE7] dark:border-[#23252A] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#62625D] dark:text-[#9A9CA2]">
                    {activeTranslation.language}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(activeTranslation.text, `tr-${targetLang}`)}
                    className="text-xs text-[#62625D] dark:text-[#9A9CA2] hover:text-[#141413] dark:hover:text-[#F4F4F1] flex items-center gap-1"
                  >
                    {copiedKey === `tr-${targetLang}` ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy
                  </button>
                </div>
                <p className="text-sm leading-7 text-[#262623] dark:text-[#E5E6E9] whitespace-pre-wrap">
                  {activeTranslation.text}
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#62625D] dark:text-[#9A9CA2] py-2">
                {recording.transcript
                  ? 'Select a target language above and click Translate.'
                  : 'Transcribe this recording first to translate it into Hindi, English, Tamil, Telugu, Bengali, Marathi, Gujarati, Punjabi, Urdu, or Hinglish.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Delete Confirmation */}
      <ConsentModal
        open={confirmDelete}
        title="Delete recording permanently?"
        description={`"${recording.title}" and its audio file will be permanently erased from this device. This cannot be undone.`}
        confirmLabel="Delete Permanently"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void onDeleteRecording(recording.id);
        }}
      />

      {/* Explicit Privacy Upload Consent Modal */}
      <ConsentModal
        open={pendingAIAction !== null}
        title="Allow AI processing?"
        description="Your recordings stay privately on this device by default. To transcribe, summarize, or translate this recording, only this item's audio or transcript will be sent securely to Google Gemini for processing and will not be stored server-side."
        confirmLabel="Continue"
        showRememberCheckbox
        onCancel={() => setPendingAIAction(null)}
        onConfirm={(remember) => {
          const action = pendingAIAction;
          setPendingAIAction(null);
          if (remember) onGrantAIConsent();
          if (action === 'transcribe') void runTranscribe();
          if (action === 'analyze') void runAnalyze();
          if (action === 'translate') void runTranslate();
        }}
      />
    </div>
  );
}
