import { useEffect, useRef } from 'react';
import type { RecordingStatus } from '../types/recorder';

interface LiveWaveformProps {
  status: RecordingStatus;
  analyserRef: React.MutableRefObject<AnalyserNode | null>;
  isDark: boolean;
}

export function LiveWaveform({ status, analyserRef, isDark }: LiveWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothedRef = useRef<number[]>(Array.from({ length: 48 }, () => 0.08));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const barCount = 48;
    const freqData = new Uint8Array(128);
    let phase = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w, h };
    };

    const draw = () => {
      const { w, h } = resize();
      ctx.clearRect(0, 0, w, h);

      const centerY = h / 2;
      const gap = Math.max(3, Math.floor(w / (barCount * 2.6)));
      const barW = Math.max(2.5, (w - gap * (barCount - 1)) / barCount);

      if (status === 'recording' && analyserRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        for (let i = 0; i < barCount; i += 1) {
          // Symmetrical frequency mirror so voice looks balanced & studio-crisp
          const mirrorIdx = Math.abs(i - barCount / 2);
          const bin = Math.min(freqData.length - 1, Math.floor((mirrorIdx / (barCount / 2)) * 42));
          const raw = freqData[bin] / 255;
          const boosted = Math.max(0.08, Math.min(1, Math.pow(raw, 0.78) * 1.15));
          smoothedRef.current[i] = smoothedRef.current[i] * 0.65 + boosted * 0.35;
        }
      } else if (status === 'paused') {
        for (let i = 0; i < barCount; i += 1) {
          smoothedRef.current[i] = smoothedRef.current[i] * 0.92 + 0.08 * 0.08;
        }
      } else {
        phase += 0.025;
        for (let i = 0; i < barCount; i += 1) {
          const envelope = Math.sin((i / (barCount - 1)) * Math.PI);
          const gentle = 0.07 + 0.045 * envelope * (0.5 + 0.5 * Math.sin(phase + i * 0.28));
          smoothedRef.current[i] = smoothedRef.current[i] * 0.88 + gentle * 0.12;
        }
      }

      // Subtle center hairline baseline
      ctx.fillStyle = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,19,0.07)';
      ctx.fillRect(0, centerY - 0.5, w, 1);

      for (let i = 0; i < barCount; i += 1) {
        const amp = smoothedRef.current[i];
        const barH = Math.max(4, amp * (h * 0.82));
        const x = i * (barW + gap);
        const y = centerY - barH / 2;

        if (status === 'recording') {
          ctx.fillStyle = amp > 0.38 ? (isDark ? '#F05243' : '#D93829') : isDark ? '#EAEAE6' : '#1E1E1C';
        } else if (status === 'paused') {
          ctx.fillStyle = isDark ? 'rgba(244,244,241,0.32)' : 'rgba(20,20,19,0.28)';
        } else {
          ctx.fillStyle = isDark ? 'rgba(244,244,241,0.18)' : 'rgba(20,20,19,0.16)';
        }

        const radius = Math.min(barW / 2, barH / 2);
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, radius);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [status, analyserRef, isDark]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="live-waveform-canvas"
      className="w-full h-36 md:h-44 block"
      aria-label={status === 'recording' ? 'Live audio waveform' : 'Audio waveform preview'}
    />
  );
}
