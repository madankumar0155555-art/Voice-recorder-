import { Pause, Play, RotateCcw, RotateCw, Square, SlidersHorizontal, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Recording } from '../types/recorder';
import { formatDuration } from '../utils/audioUtils';

interface WaveformPlayerProps {
  recording: Recording;
  audioUrl: string | null;
  onEnhanceAudio?: () => Promise<void>;
  enhancing?: boolean;
}

const SPEEDS = [0.5, 1, 1.5, 2] as const;

export function WaveformPlayer({ recording, audioUrl, onEnhanceAudio, enhancing = false }: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(recording.durationSec || 0);
  const [speed, setSpeed] = useState<number>(1);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Reset playback cleanly when switching recordings
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(recording.durationSec || 0);
    setLoadError(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.playbackRate = speed;
    }
  }, [recording.id, audioUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = speed;
    }
  }, [speed]);

  // Wire lock-screen & Bluetooth headset Media Session playback controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: recording.title,
        artist: recording.language ? `${recording.language} · Voice Recorder AI` : 'Voice Recorder AI',
        album: 'On-Device Recordings',
        artwork: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
      });
      navigator.mediaSession.setActionHandler('play', () => {
        audioRef.current?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        audioRef.current?.pause();
      });
      navigator.mediaSession.setActionHandler('stop', () => {
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
          setCurrentTime(0);
        }
      });
      navigator.mediaSession.setActionHandler('seekbackward', (details) => {
        seekBy(-(details.seekOffset || 10));
      });
      navigator.mediaSession.setActionHandler('seekforward', (details) => {
        seekBy(details.seekOffset || 10);
      });
    } catch {
      // MediaSession is optional across browser environments.
    }
    return () => {
      try {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('stop', null);
        navigator.mediaSession.setActionHandler('seekbackward', null);
        navigator.mediaSession.setActionHandler('seekforward', null);
      } catch {}
    };
  }, [recording.id, recording.title, recording.language, duration]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !audioUrl) return;
    setLoadError(null);
    if (isPlaying) {
      el.pause();
    } else {
      try {
        el.playbackRate = speed;
        await el.play();
      } catch {
        setLoadError('Unable to play this audio file in the current browser.');
      }
    }
  };

  const handleStop = () => {
    const el = audioRef.current;
    if (!el) return;
    el.pause();
    el.currentTime = 0;
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const seekBy = (deltaSec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const maxD = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const next = Math.max(0, Math.min(maxD, el.currentTime + deltaSec));
    el.currentTime = next;
    setCurrentTime(next);
  };

  const seekToRatio = (ratio: number) => {
    const el = audioRef.current;
    const clamped = Math.max(0, Math.min(1, ratio));
    const maxD = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
    const target = clamped * maxD;
    if (el) el.currentTime = target;
    setCurrentTime(target);
  };

  const handleTrackPointer = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current) return;
    const rect = trackRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    seekToRatio((e.clientX - rect.left) / rect.width);
  };

  const effectiveDuration = duration > 0 ? duration : recording.durationSec || 1;
  const progress = Math.max(0, Math.min(1, currentTime / effectiveDuration));
  const bars = recording.waveform.length ? recording.waveform : Array.from({ length: 56 }, () => 0.25);

  return (
    <div className="rounded-2xl bg-[#F3F3EF] dark:bg-[#121316] border border-[#E4E4E0] dark:border-[#25272C] p-4 sm:p-5">
      <audio
        ref={audioRef}
        src={audioUrl || undefined}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (audioRef.current) audioRef.current.currentTime = 0;
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onError={() => {
          setIsPlaying(false);
          setLoadError('Audio file could not be loaded.');
        }}
      />

      {/* Interactive Waveform Seek Bar */}
      <div
        ref={trackRef}
        onClick={handleTrackPointer}
        role="slider"
        tabIndex={0}
        aria-label="Seek audio position"
        aria-valuemin={0}
        aria-valuemax={Math.round(effectiveDuration)}
        aria-valuenow={Math.round(currentTime)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') seekBy(5);
          if (e.key === 'ArrowLeft') seekBy(-5);
          if (e.key === ' ') {
            e.preventDefault();
            void togglePlay();
          }
        }}
        className="relative h-16 w-full flex items-center gap-[3px] cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D93829] rounded-lg px-1"
      >
        {bars.map((amp, i) => {
          const ratio = i / Math.max(1, bars.length - 1);
          const passed = ratio <= progress;
          const heightPct = Math.max(14, Math.min(96, amp * 94));
          return (
            <div
              key={i}
              style={{ height: `${heightPct}%` }}
              className={`flex-1 rounded-full transition-colors duration-100 ${
                passed
                  ? 'bg-[#D93829] dark:bg-[#F05243]'
                  : 'bg-[#D1D1CA] dark:bg-[#2F323A]'
              }`}
            />
          );
        })}
        {/* Active playhead cursor */}
        <div
          style={{ left: `${progress * 100}%` }}
          className="pointer-events-none absolute top-1 bottom-1 w-[2px] -translate-x-1/2 bg-[#141413] dark:bg-[#F4F4F1] rounded-full"
        />
      </div>

      {/* Time Readouts */}
      <div className="mt-2 flex items-center justify-between font-mono text-xs tabular-nums text-[#62625D] dark:text-[#9A9CA2]">
        <span data-testid="player-current-time">{formatDuration(currentTime)}</span>
        <span>{formatDuration(effectiveDuration)}</span>
      </div>

      {loadError && (
        <p className="mt-2 text-xs text-[#C02F21] dark:text-[#F87171]">{loadError}</p>
      )}

      {/* Primary Transport Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => seekBy(-10)}
            disabled={!audioUrl}
            aria-label="Back 10 seconds"
            title="Back 10 seconds"
            className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center rounded-xl text-[#3F3F3B] dark:text-[#D4D6DA] hover:bg-[#E7E7E1] dark:hover:bg-[#22242A] disabled:opacity-40 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span className="text-[10px] font-mono tabular-nums mt-0.5 leading-none">-10</span>
          </button>

          <button
            type="button"
            onClick={() => void togglePlay()}
            disabled={!audioUrl}
            aria-label={isPlaying ? 'Pause recording' : 'Play recording'}
            className="min-h-[48px] min-w-[48px] rounded-full bg-[#141413] dark:bg-[#F4F4F1] text-white dark:text-[#141413] flex items-center justify-center hover:opacity-90 active:scale-[0.97] disabled:opacity-40 transition-all shadow-sm"
          >
            {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={handleStop}
            disabled={!audioUrl || (!isPlaying && currentTime === 0)}
            aria-label="Stop playback"
            title="Stop"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#3F3F3B] dark:text-[#D4D6DA] hover:bg-[#E7E7E1] dark:hover:bg-[#22242A] disabled:opacity-35 transition-colors"
          >
            <Square className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={() => seekBy(10)}
            disabled={!audioUrl}
            aria-label="Forward 10 seconds"
            title="Forward 10 seconds"
            className="min-h-[44px] min-w-[44px] flex flex-col items-center justify-center rounded-xl text-[#3F3F3B] dark:text-[#D4D6DA] hover:bg-[#E7E7E1] dark:hover:bg-[#22242A] disabled:opacity-40 transition-colors"
          >
            <RotateCw className="w-4 h-4" />
            <span className="text-[10px] font-mono tabular-nums mt-0.5 leading-none">+10</span>
          </button>
        </div>

        {/* Playback Speed Selector */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E8E8E2] dark:bg-[#1D1F24]" role="group" aria-label="Playback speed">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSpeed(s)}
              className={`min-h-[34px] px-2.5 rounded-lg font-mono text-xs font-medium tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                speed === s
                  ? 'bg-white dark:bg-[#2C2F37] text-[#141413] dark:text-[#F4F4F1] shadow-xs'
                  : 'text-[#62625D] dark:text-[#9A9CA2] hover:text-[#141413] dark:hover:text-[#F4F4F1]'
              }`}
            >
              {s}x
            </button>
          ))}
        </div>
      </div>

      {/* Optional client-side voice enhancement */}
      {onEnhanceAudio && (
        <div className="mt-4 pt-3 border-t border-[#E4E4E0] dark:border-[#23252A] flex items-center justify-between gap-3">
          <p className="text-xs text-[#62625D] dark:text-[#9A9CA2]">
            {recording.noiseReduced
              ? 'Voice clarity enhancement applied.'
              : 'Reduce rumble & even out voice volume on-device.'}
          </p>
          <button
            type="button"
            onClick={() => void onEnhanceAudio()}
            disabled={!audioUrl || enhancing}
            className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[#141413] dark:text-[#F4F4F1] bg-white dark:bg-[#1F2127] border border-[#DCDBD5] dark:border-[#2E3138] hover:bg-[#F7F7F5] dark:hover:bg-[#272A32] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {enhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <SlidersHorizontal className="w-3.5 h-3.5" />}
            {enhancing ? 'Enhancing...' : recording.noiseReduced ? 'Re-enhance' : 'Enhance Audio'}
          </button>
        </div>
      )}
    </div>
  );
}
