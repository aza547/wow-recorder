import { useEffect, useRef, useState } from 'react';
import { killVideoPeaksPerSecond } from 'main/constants';

interface WaveformProps {
  peaks: number[];
  from: number; // Seconds into the audio to draw from.
  to: number; // Seconds into the audio to draw to.
  color: string;
  gain?: number; // Volume, scales the waveform.
  envelope?: (time: number) => number; // Fades, given seconds into the audio.
  className?: string;
}

// The quietest sound drawn, in decibels. Drawing on a decibel scale rather
// than a linear one keeps quiet game audio visible next to loud music.
const floorDb = -48;

// Browsers refuse to draw canvases much wider than this.
const maxCanvasWidth = 16384;

const toHeight = (amplitude: number) => {
  if (amplitude <= 0) return 0;
  const db = 20 * Math.log10(amplitude);
  return Math.max(0, Math.min(1, (db - floorDb) / -floorDb));
};

/**
 * Draws part of an audio waveform, filling its container. Mirrored around
 * the middle like most editors do.
 */
const Waveform = (props: WaveformProps) => {
  const { peaks, from, to, color, gain = 1, envelope, className } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });

    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || size.width < 1) return;

    const scale = Math.min(
      window.devicePixelRatio || 1,
      maxCanvasWidth / size.width,
    );

    const width = Math.round(size.width * scale);
    const height = Math.round(size.height * scale);
    canvas.width = width;
    canvas.height = height;
    context.clearRect(0, 0, width, height);
    context.fillStyle = color;

    const middle = height / 2;
    const barWidth = Math.max(1, Math.round(scale));

    // A flat line along the middle, so silence (or no audio at all) still
    // shows as a waveform rather than nothing.
    context.fillRect(0, middle - barWidth / 2, width, barWidth);

    const span = to - from;
    if (span <= 0 || peaks.length < 1) return;

    for (let x = 0; x < width; x += barWidth) {
      const t0 = from + (x / width) * span;
      const t1 = from + ((x + barWidth) / width) * span;
      const p0 = Math.floor(t0 * killVideoPeaksPerSecond);
      const p1 = Math.max(p0 + 1, Math.ceil(t1 * killVideoPeaksPerSecond));

      let peak = 0;

      for (let p = Math.max(0, p0); p < Math.min(p1, peaks.length); p++) {
        if (peaks[p] > peak) peak = peaks[p];
      }

      const level = envelope ? envelope((t0 + t1) / 2) : 1;
      const bar = toHeight(peak * gain * level) * middle;

      if (bar > 0) {
        context.fillRect(x, middle - bar, barWidth, bar * 2);
      }
    }
  }, [peaks, from, to, color, gain, envelope, size]);

  return (
    <canvas
      ref={canvasRef}
      className={['w-full h-full pointer-events-none', className].join(' ')}
    />
  );
};

export default Waveform;
