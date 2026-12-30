import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, RotateCcw, Trash2, Upload, VideoOff } from 'lucide-react';

interface CameraCaptureProps {
  value: File | null;
  onChange: (file: File | null) => void;
}

export function CameraCapture({ value, onChange }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Sync object URL for captured / selected file
  useEffect(() => {
    if (!value) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(value);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [value]);

  // Attach active MediaStream reliably after <video> mounts
  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  const formatCameraError = (err: unknown): string => {
    const e = err as { name?: string; message?: string };
    const name = e?.name || 'Error';

    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Camera permission denied (NotAllowedError). Click the lock/camera icon in your browser address bar and allow Camera access, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera detected on this device (NotFoundError). Connect/enable a webcam or tap "Use Device Camera" to choose/take a photo.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Camera is currently in use by another app or tab (NotReadableError). Close Zoom/Teams/other camera tabs and try again.';
    }
    if (name === 'SecurityError') {
      return 'Live camera requires HTTPS or http://localhost (SecurityError). Use "Use Device Camera" below instead.';
    }
    if (name === 'OverconstrainedError') {
      return 'Requested camera mode is unsupported on this device (OverconstrainedError). Try again or use "Use Device Camera".';
    }
    return `Could not start live camera (${name}: ${e?.message || 'unknown error'}). Use "Use Device Camera" below instead.`;
  };

  const acquireStream = async (
    mode: 'environment' | 'user',
    deviceId?: string
  ): Promise<MediaStream> => {
    // Attempt 1: explicit deviceId if user switched cameras
    if (deviceId) {
      return navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });
    }

    // Use facingMode only on mobile/touch devices; plain { video: true } avoids
    // colliding handles on Windows laptop webcams (especially in Firefox).
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const primaryConstraint: MediaTrackConstraints | boolean = isMobile
      ? { facingMode: { ideal: mode } }
      : true;

    try {
      return await navigator.mediaDevices.getUserMedia({
        video: primaryConstraint,
        audio: false,
      });
    } catch (err) {
      const name = (err as { name?: string })?.name;
      // Only retry with plain { video: true } for constraint errors — never spam
      // back-to-back calls on NotReadableError (locks Windows webcam driver).
      if (isMobile && (name === 'OverconstrainedError' || name === 'TypeError')) {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      throw err;
    }
  };

  const startCamera = async (mode: 'environment' | 'user' = facingMode, deviceId?: string) => {
    setError(null);
    setStarting(true);
    stopStream();

    if (!window.isSecureContext) {
      setStarting(false);
      setError(
        'Live camera requires HTTPS or http://localhost. Open on localhost or tap "Use Device Camera" below.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStarting(false);
      setError(
        'This browser/webview does not expose live camera access. Open http://localhost:5173 in Chrome/Edge or tap "Use Device Camera" below.'
      );
      return;
    }

    try {
      const stream = await acquireStream(mode, deviceId);
      streamRef.current = stream;
      setCameraOpen(true);

      // Populate available cameras after permission grant
      const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      setDevices(allDevices.filter((d) => d.kind === 'videoinput'));
    } catch (err) {
      setError(formatCameraError(err));
      setCameraOpen(false);
    } finally {
      setStarting(false);
    }
  };

  const handleSwitchCamera = () => {
    if (devices.length > 1 && streamRef.current) {
      const currentTrack = streamRef.current.getVideoTracks()[0];
      const currentId = currentTrack?.getSettings().deviceId;
      const idx = devices.findIndex((d) => d.deviceId === currentId);
      const nextDevice = devices[(idx + 1) % devices.length];
      if (nextDevice?.deviceId) {
        startCamera(facingMode, nextDevice.deviceId);
        return;
      }
    }
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraOpen) {
      startCamera(next);
    }
  };

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0) {
      setError('Camera frame is still loading — wait a moment and tap Capture again.');
      return;
    }

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `visitor-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        onChange(file);
        stopStream();
        setCameraOpen(false);
      },
      'image/jpeg',
      0.85
    );
  };

  const handleCancel = () => {
    stopStream();
    setCameraOpen(false);
  };

  const handleNativeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file) {
      onChange(file);
      stopStream();
      setCameraOpen(false);
      setError(null);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
        Visitor Photo (Device Camera)
      </label>

      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleNativeFile}
        className="hidden"
      />

      {/* Captured preview */}
      {previewUrl && !cameraOpen && (
        <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2.5">
          <img
            src={previewUrl}
            alt="Captured visitor"
            className="w-full max-h-56 object-cover rounded-xl bg-slate-900"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Retake Photo
            </button>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold"
            >
              <Trash2 className="w-3.5 h-3.5" /> Remove
            </button>
          </div>
        </div>
      )}

      {/* Live camera stream */}
      {cameraOpen && (
        <div className="rounded-2xl overflow-hidden border-2 border-emerald-500 bg-slate-950">
          <div className="relative aspect-[4/3] bg-slate-950">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
            />
            <button
              type="button"
              onClick={handleSwitchCamera}
              title="Switch camera"
              className="absolute top-2.5 right-2.5 p-2 rounded-full bg-slate-900/70 text-white hover:bg-slate-900"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 bg-slate-900 flex items-center gap-2">
            <button
              type="button"
              onClick={handleCapture}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold"
            >
              <Camera className="w-4 h-4" /> Capture Photo
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Idle buttons */}
      {!previewUrl && !cameraOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={starting}
            onClick={() => startCamera(facingMode)}
            className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm disabled:opacity-60"
          >
            <Camera className="w-4 h-4" />
            {starting ? 'Starting Camera...' : 'Open Live Camera'}
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
          >
            <Upload className="w-4 h-4" /> Use Device Camera
          </button>
        </div>
      )}

      {error && (
        <p className="text-xs text-amber-800 dark:text-amber-300 flex items-start gap-1.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2 leading-relaxed">
          <VideoOff className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
