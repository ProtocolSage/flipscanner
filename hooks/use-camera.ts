'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * denied: the user or browser said no. missing: there is no camera to use.
 * stuck: there is one, but no picture comes, often because another app holds it.
 */
export type CameraStatus = 'starting' | 'live' | 'denied' | 'missing' | 'stuck';

const MAX_EDGE = 1600;
/** Out of 255. Below this, even the brightest tenth of the picture is too dim to show detail. */
const DIM = 70;
const FIRST_PICTURE_MS = 4000;
const MAX_STARTS = 3;

class NoPictureError extends Error {}

/** Resolves once there is something to see. A stream can be live and never send a frame. */
function firstPicture(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve, reject) => {
    const arrived = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      video.removeEventListener('loadeddata', arrived);
      reject(new NoPictureError('No picture arrived from the camera'));
    }, FIRST_PICTURE_MS);
    video.addEventListener('loadeddata', arrived, { once: true });
  });
}

function reasonFor(e: unknown): CameraStatus {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  return ['NotFoundError', 'NotSupportedError', 'OverconstrainedError'].includes(name) ? 'missing' : 'stuck';
}

function brightestTenth(video: HTMLVideoElement, canvas: HTMLCanvasElement): number {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 255;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const luma: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    luma.push(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }
  luma.sort((a, b) => b - a);
  return luma[Math.floor(luma.length / 10)];
}

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraint = MediaTrackConstraintSet & { torch: boolean };

/** Runs the rear camera while the screen is showing, and frees it when it isn't. */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [status, setStatus] = useState<CameraStatus>('starting');
  /** null when this phone's browser can't control the light. */
  const [torch, setTorch] = useState<boolean | null>(null);
  const [dark, setDark] = useState(false);
  /** Counts manual restarts. A new number starts the camera over. */
  const [round, setRound] = useState(0);

  useEffect(() => {
    let run = 0;
    const stop = () => {
      run += 1;
      trackRef.current?.stop();
      trackRef.current = null;
    };
    const start = async () => {
      for (let attempt = 1; ; attempt++) {
        stop();
        const mine = run;
        try {
          if (!navigator.mediaDevices) throw new DOMException('No camera API', 'NotSupportedError');
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
          });
          const [track] = stream.getVideoTracks();
          const video = videoRef.current;
          if (mine !== run || !video) {
            track.stop(); // The screen closed while the permission prompt was up.
            return;
          }
          trackRef.current = track;
          const picture = firstPicture(video);
          video.srcObject = stream;
          await Promise.all([picture, video.play()]).catch((e: unknown) => {
            throw new NoPictureError(String(e)); // The camera was allowed, so don't blame access.
          });
          if (mine !== run) return;
          const capabilities = track.getCapabilities?.() as TorchCapabilities | undefined;
          setTorch(capabilities?.torch ? false : null);
          setStatus('live');
          return;
        } catch (e) {
          if (mine !== run) return;
          if (e instanceof NoPictureError && attempt < MAX_STARTS) continue;
          stop();
          setStatus(reasonFor(e));
          return;
        }
      }
    };
    // iOS freezes the picture after the app was in the background.
    const onVisibility = () => (document.hidden ? stop() : void start());
    void start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [round]);

  const restart = useCallback(() => {
    setStatus('starting');
    setRound((n) => n + 1);
  }, []);

  useEffect(() => {
    if (status !== 'live') return;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 24;
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (video?.videoWidth) setDark(brightestTenth(video, canvas) < DIM);
    }, 700);
    return () => clearInterval(timer);
  }, [status]);

  const toggleTorch = useCallback(async () => {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next } as TorchConstraint] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }, [torch]);

  /** Saves exactly what the viewfinder shows, not the wider frame around it. */
  const capture = useCallback((): Promise<Blob> => {
    const video = videoRef.current;
    if (!video?.videoWidth) return Promise.reject(new Error('The camera is still starting.'));
    const view = video.clientWidth / video.clientHeight;
    const width = Math.min(video.videoWidth, video.videoHeight * view);
    const height = width / view;
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas
      .getContext('2d')
      ?.drawImage(
        video,
        (video.videoWidth - width) / 2,
        (video.videoHeight - height) / 2,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height
      );
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('That photo didn’t save. Try again.'))),
        'image/jpeg',
        0.88
      )
    );
  }, []);

  return { videoRef, status, dark, torch, toggleTorch, capture, restart };
}
