'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus = 'starting' | 'live' | 'denied' | 'unavailable';

const MAX_EDGE = 1600;

type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraint = MediaTrackConstraintSet & { torch: boolean };

/** Runs the rear camera while the screen is showing, and frees it when it isn't. */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const [status, setStatus] = useState<CameraStatus>('starting');
  /** null when this phone's browser can't control the light. */
  const [torch, setTorch] = useState<boolean | null>(null);

  useEffect(() => {
    let run = 0;
    const stop = () => {
      run += 1;
      trackRef.current?.stop();
      trackRef.current = null;
    };
    const start = async () => {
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
        video.srcObject = stream;
        await video.play();
        const capabilities = track.getCapabilities?.() as TorchCapabilities | undefined;
        setTorch(capabilities?.torch ? false : null);
        setStatus('live');
      } catch (e) {
        if (mine !== run) return;
        setStatus(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'unavailable');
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
  }, []);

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

  return { videoRef, status, torch, toggleTorch, capture };
}
