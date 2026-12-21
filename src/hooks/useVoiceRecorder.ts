import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudioFormatId, RecorderSettings, RecordingStatus, RecoveryDraft } from '../types/recorder';
import { normalizeWaveform } from '../utils/audioUtils';
import { clearRecoveryDraft, saveRecoveryDraft } from '../utils/storage';
import { buildWavBlobFromChunks, listAudioInputDevices, resolveSupportedFormat } from '../utils/wavRecorder';

export interface FinishedRecording {
  blob: Blob;
  durationSec: number;
  mimeType: string;
  format: AudioFormatId;
  sampleRate: number;
  waveform: number[];
  sourceDevice: string;
  noiseReduced: boolean;
}

export type PermissionStateKind = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported';

interface UseVoiceRecorderOptions {
  settings: RecorderSettings;
  onRecordingSaved: (result: FinishedRecording) => Promise<void>;
}

export function useVoiceRecorder({ settings, onRecordingSaved }: UseVoiceRecorderOptions) {
  const [status, setStatus] = useState<RecordingStatus>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState<PermissionStateKind>('unknown');
  const [inputDevices, setInputDevices] = useState<MediaDeviceInfo[]>([]);
  const [activeDeviceLabel, setActiveDeviceLabel] = useState<string>('Default Microphone');
  const [level, setLevel] = useState(0);

  const statusRef = useRef<RecordingStatus>('idle');
  const elapsedAccumMsRef = useRef(0);
  const segmentStartMsRef = useRef(0);
  const timerIntervalRef = useRef<number | null>(null);
  const draftIntervalRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);

  const wavChunksRef = useRef<Float32Array[]>([]);
  const mediaChunksRef = useRef<Blob[]>([]);
  const sampleHistoryRef = useRef<number[]>([]);
  const activeFormatRef = useRef<AudioFormatId>('wav');
  const activeMimeRef = useRef<string>('audio/wav');
  const activeSampleRateRef = useRef<number>(16000);
  const startedAtRef = useRef<number>(0);
  const isStoppingRef = useRef(false);

  const setSafeStatus = (next: RecordingStatus) => {
    statusRef.current = next;
    setStatus(next);
  };

  const refreshDevices = useCallback(async () => {
    const devices = await listAudioInputDevices();
    setInputDevices(devices);
    return devices;
  }, []);

  const checkPermission = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      return 'unsupported' as const;
    }
    if (!navigator.permissions?.query) {
      setPermissionState('prompt');
      return 'prompt' as const;
    }
    try {
      const res = await navigator.permissions.query({ name: 'microphone' as PermissionName });
      const state = res.state as PermissionStateKind;
      setPermissionState(state);
      res.onchange = () => {
        setPermissionState(res.state as PermissionStateKind);
      };
      return state;
    } catch {
      setPermissionState('prompt');
      return 'prompt' as const;
    }
  }, []);

  useEffect(() => {
    void checkPermission();
    void refreshDevices();

    const handleDeviceChange = () => {
      void refreshDevices();
    };
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
    };
  }, [checkPermission, refreshDevices]);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
      }
    } catch {
      wakeLockRef.current = null;
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> } };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Wake lock is best-effort and unsupported in some iframes/browsers.
    }
  }, []);

  const cleanupHardware = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (draftIntervalRef.current !== null) {
      window.clearInterval(draftIntervalRef.current);
      draftIntervalRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    void releaseWakeLock();
  }, [releaseWakeLock]);

  const getCurrentElapsedMs = useCallback(() => {
    if (statusRef.current === 'recording') {
      return elapsedAccumMsRef.current + (Date.now() - segmentStartMsRef.current);
    }
    return elapsedAccumMsRef.current;
  }, []);

  const snapshotRecoveryDraft = useCallback(async () => {
    try {
      const durationSec = Math.max(1, getCurrentElapsedMs() / 1000);
      if (durationSec < 2) return;
      let blob: Blob | null = null;
      if (activeFormatRef.current === 'wav' && wavChunksRef.current.length > 0) {
        blob = buildWavBlobFromChunks(wavChunksRef.current, activeSampleRateRef.current);
      } else if (mediaChunksRef.current.length > 0) {
        blob = new Blob(mediaChunksRef.current, { type: activeMimeRef.current });
      }
      if (!blob || blob.size < 128) return;
      const meta: RecoveryDraft = {
        id: `draft-${startedAtRef.current}`,
        title: `Recovered Recording ${new Date(startedAtRef.current).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        startedAt: startedAtRef.current,
        durationSec,
        mimeType: activeMimeRef.current,
        format: activeFormatRef.current,
        waveform: normalizeWaveform(sampleHistoryRef.current, 64),
        sizeBytes: blob.size,
      };
      await saveRecoveryDraft(meta, blob);
    } catch {
      // Recovery snapshots are best-effort.
    }
  }, [getCurrentElapsedMs]);

  const stopRecording = useCallback(async (reasonNotice?: string) => {
    if (isStoppingRef.current) return;
    if (statusRef.current !== 'recording' && statusRef.current !== 'paused') return;

    isStoppingRef.current = true;
    const finalElapsedMs = getCurrentElapsedMs();
    setSafeStatus('saving');

    try {
      let finalBlob: Blob;
      if (activeFormatRef.current === 'wav') {
        finalBlob = buildWavBlobFromChunks(wavChunksRef.current, activeSampleRateRef.current);
      } else if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        finalBlob = await new Promise<Blob>((resolve) => {
          const rec = mediaRecorderRef.current!;
          rec.onstop = () => {
            resolve(new Blob(mediaChunksRef.current, { type: activeMimeRef.current }));
          };
          try {
            rec.stop();
          } catch {
            resolve(new Blob(mediaChunksRef.current, { type: activeMimeRef.current }));
          }
        });
      } else {
        finalBlob = new Blob(mediaChunksRef.current, { type: activeMimeRef.current });
      }

      const waveform = normalizeWaveform(sampleHistoryRef.current, 64);
      const result: FinishedRecording = {
        blob: finalBlob,
        durationSec: Math.max(0.5, finalElapsedMs / 1000),
        mimeType: activeMimeRef.current,
        format: activeFormatRef.current,
        sampleRate: activeSampleRateRef.current,
        waveform,
        sourceDevice: activeDeviceLabel,
        noiseReduced: settings.noiseSuppression,
      };

      cleanupHardware();
      wavChunksRef.current = [];
      mediaChunksRef.current = [];
      sampleHistoryRef.current = [];
      elapsedAccumMsRef.current = 0;
      setElapsedMs(0);
      setLevel(0);

      await onRecordingSaved(result);
      await clearRecoveryDraft();
      setNotice(reasonNotice || 'Recording saved privately on this device.');
    } catch (err) {
      cleanupHardware();
      setError(err instanceof Error ? err.message : 'Failed to save recording.');
    } finally {
      isStoppingRef.current = false;
      setSafeStatus('idle');
    }
  }, [activeDeviceLabel, cleanupHardware, getCurrentElapsedMs, onRecordingSaved, settings.noiseSuppression]);

  const startRecording = useCallback(async () => {
    setError(null);
    setNotice(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      setError('This browser does not support microphone recording. You can still import an audio file below.');
      return;
    }

    try {
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
      };
      if (settings.audioDeviceId && settings.audioDeviceId !== 'default') {
        audioConstraints.deviceId = { ideal: settings.audioDeviceId };
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      streamRef.current = stream;
      setPermissionState('granted');

      const track = stream.getAudioTracks()[0];
      const trackLabel = track?.label || 'Default Microphone';
      setActiveDeviceLabel(trackLabel);
      void refreshDevices();

      // Handle unexpected disconnection (e.g., Bluetooth headset off or phone call interruption)
      if (track) {
        track.onended = () => {
          if (statusRef.current === 'recording' || statusRef.current === 'paused') {
            void stopRecording('Microphone disconnected or interrupted — your recording was saved automatically.');
          }
        };
      }

      const resolved = resolveSupportedFormat(settings.defaultFormat);
      activeFormatRef.current = resolved.id;
      activeMimeRef.current = resolved.mimeType;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume().catch(() => {});
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      analyserRef.current = analyser;

      wavChunksRef.current = [];
      mediaChunksRef.current = [];
      sampleHistoryRef.current = [];
      activeSampleRateRef.current = audioCtx.sampleRate;
      startedAtRef.current = Date.now();
      elapsedAccumMsRef.current = 0;
      segmentStartMsRef.current = Date.now();
      setElapsedMs(0);

      if (resolved.id === 'wav') {
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        processor.onaudioprocess = (event) => {
          if (statusRef.current !== 'recording') return;
          const channel = event.inputBuffer.getChannelData(0);
          wavChunksRef.current.push(new Float32Array(channel));
          let peak = 0;
          for (let i = 0; i < channel.length; i += 8) {
            const abs = Math.abs(channel[i]);
            if (abs > peak) peak = abs;
          }
          sampleHistoryRef.current.push(peak);
          if (sampleHistoryRef.current.length > 2400) {
            // Downsample history to keep memory tiny during multi-hour recordings.
            const compact: number[] = [];
            for (let i = 0; i < sampleHistoryRef.current.length; i += 2) {
              compact.push(Math.max(sampleHistoryRef.current[i], sampleHistoryRef.current[i + 1] || 0));
            }
            sampleHistoryRef.current = compact;
          }
        };
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);
        processorRef.current = processor;
      } else {
        const recorder = new MediaRecorder(stream, { mimeType: resolved.mimeType });
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            mediaChunksRef.current.push(ev.data);
          }
        };
        recorder.onerror = () => {
          void stopRecording('Recording interrupted — saved audio captured so far.');
        };
        recorder.start(1000);
        mediaRecorderRef.current = recorder;
      }

      setSafeStatus('recording');
      void requestWakeLock();

      const timeData = new Uint8Array(analyser.fftSize);
      timerIntervalRef.current = window.setInterval(() => {
        if (statusRef.current === 'recording') {
          setElapsedMs(elapsedAccumMsRef.current + (Date.now() - segmentStartMsRef.current));
          if (analyserRef.current) {
            analyserRef.current.getByteTimeDomainData(timeData);
            let maxDev = 0;
            for (let i = 0; i < timeData.length; i += 2) {
              const dev = Math.abs(timeData[i] - 128) / 128;
              if (dev > maxDev) maxDev = dev;
            }
            setLevel(maxDev);
            if (activeFormatRef.current !== 'wav') {
              sampleHistoryRef.current.push(maxDev);
            }
          }
        } else {
          setLevel(0);
        }
      }, 60);

      draftIntervalRef.current = window.setInterval(() => {
        if (statusRef.current === 'recording' || statusRef.current === 'paused') {
          void snapshotRecoveryDraft();
        }
      }, Math.max(8, settings.autoSaveIntervalSec) * 1000);
    } catch (err) {
      cleanupHardware();
      setSafeStatus('idle');
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setPermissionState('denied');
        setError('Microphone permission was denied. Enable microphone access in your browser site settings, or import an audio file below.');
      } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        setError('No microphone device was found. Connect a microphone or headset, or import an audio file below.');
      } else if (domName === 'NotReadableError') {
        setError('Microphone is currently in use by another app or call. Close it and try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to start microphone recording.');
      }
    }
  }, [cleanupHardware, refreshDevices, requestWakeLock, settings, snapshotRecoveryDraft, stopRecording]);

  const pauseRecording = useCallback(() => {
    if (statusRef.current !== 'recording') return;
    elapsedAccumMsRef.current += Date.now() - segmentStartMsRef.current;
    setElapsedMs(elapsedAccumMsRef.current);
    setLevel(0);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.pause();
      } catch {}
    }
    setSafeStatus('paused');
    void snapshotRecoveryDraft();
  }, [snapshotRecoveryDraft]);

  const resumeRecording = useCallback(() => {
    if (statusRef.current !== 'paused') return;
    segmentStartMsRef.current = Date.now();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      try {
        mediaRecorderRef.current.resume();
      } catch {}
    }
    setSafeStatus('recording');
  }, []);

  const cancelRecording = useCallback(async () => {
    cleanupHardware();
    wavChunksRef.current = [];
    mediaChunksRef.current = [];
    sampleHistoryRef.current = [];
    elapsedAccumMsRef.current = 0;
    setElapsedMs(0);
    setLevel(0);
    setSafeStatus('idle');
    await clearRecoveryDraft();
    setNotice('Recording discarded.');
  }, [cleanupHardware]);

  const requestMicrophoneTest = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermissionState('unsupported');
      setError('Microphone API is unavailable in this browser.');
      return false;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      setPermissionState('granted');
      await refreshDevices();
      setNotice('Microphone access granted and ready.');
      return true;
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setPermissionState('denied');
        setError('Microphone permission denied. Please allow microphone access in browser settings.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not access microphone.');
      }
      return false;
    }
  }, [refreshDevices]);

  // Save a recovery snapshot if the tab/page unloads mid-recording.
  useEffect(() => {
    const handlePageHide = () => {
      if (statusRef.current === 'recording' || statusRef.current === 'paused') {
        void snapshotRecoveryDraft();
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      cleanupHardware();
    };
  }, [cleanupHardware, snapshotRecoveryDraft]);

  return {
    status,
    elapsedMs,
    level,
    error,
    notice,
    permissionState,
    inputDevices,
    activeDeviceLabel,
    analyserRef,
    clearMessages: () => {
      setError(null);
      setNotice(null);
    },
    startRecording,
    pauseRecording,
    resumeRecording,
    stopRecording: () => stopRecording(),
    cancelRecording,
    refreshDevices,
    requestMicrophoneTest,
  };
}
