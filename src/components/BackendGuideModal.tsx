import React, { useState } from 'react';
import { CheckCircle2, RefreshCw, Server, Terminal, X, AlertCircle } from 'lucide-react';
import type { BackendConfig } from '../types/tracker';
import { checkPythonBackendHealth } from '../services/apiClient';

interface BackendGuideModalProps {
  open: boolean;
  onClose: () => void;
  config: BackendConfig;
  onUpdateConfig: (next: BackendConfig) => void;
  pythonStatus: {
    reachable: boolean;
    model?: string;
    opencvVersion?: string;
    error?: string;
  };
  onRefreshStatus: (url: string) => Promise<void>;
}

export const BackendGuideModal: React.FC<BackendGuideModalProps> = ({
  open,
  onClose,
  config,
  onUpdateConfig,
  pythonStatus,
  onRefreshStatus,
}) => {
  const [urlInput, setUrlInput] = useState(config.pythonUrl);
  const [checking, setChecking] = useState(false);
  const [localTestResult, setLocalTestResult] = useState<string | null>(null);

  if (!open) return null;

  const handleTestConnection = async () => {
    setChecking(true);
    setLocalTestResult(null);
    const clean = urlInput.trim() || 'http://localhost:8000';
    onUpdateConfig({ ...config, pythonUrl: clean });
    const res = await checkPythonBackendHealth(clean);
    await onRefreshStatus(clean);
    setChecking(false);
    if (res.reachable) {
      setLocalTestResult(
        `Connected: ${res.model || 'YOLOv8'} with OpenCV ${res.opencvVersion || ''}`
      );
    } else {
      setLocalTestResult(`Unavailable (${res.error || 'Could not reach backend'})`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="backend-modal-title"
        className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Server className="h-4 w-4 text-blue-600" />
            <h2 id="backend-modal-title" className="text-base font-semibold text-slate-900">
              Detection Engine & Python OpenCV Backend
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-900">
              Active Inference Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onUpdateConfig({ ...config, mode: 'browser-yolo' })}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  config.mode === 'browser-yolo'
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">
                  Browser YOLO (Built-in ONNX)
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Runs pre-trained {config.browserModel} directly in your browser using HTML5
                  canvas frame extraction. Works immediately with zero external setup.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onUpdateConfig({ ...config, mode: 'python-backend' })}
                className={`text-left p-4 rounded-lg border transition-colors ${
                  config.mode === 'python-backend'
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">
                  Python OpenCV + YOLOv8 Server
                </div>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Offloads video decoding (<code className="font-mono">cv2.VideoCapture</code>) and
                  Ultralytics YOLOv8 inference to an external Python FastAPI service.
                </p>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-900">
                External Python Backend Endpoint
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                {pythonStatus.reachable ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-emerald-700">
                      Connected ({pythonStatus.model || 'YOLOv8'})
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                    <span className="text-amber-700">Not connected</span>
                  </>
                )}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="http://localhost:8000"
                className="flex-1 px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={checking}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                <span>Test Connection</span>
              </button>
            </div>

            {localTestResult && (
              <p className="text-xs text-slate-600 font-mono">{localTestResult}</p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
              <Terminal className="h-4 w-4 text-slate-500" />
              <span>Features Requiring the External Python Backend</span>
            </div>
            <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-5 leading-relaxed">
              <li>
                High-throughput OpenCV decoding (<code className="font-mono">cv2.VideoCapture</code>
                ) for RTSP streams, AVI/MKV formats, or long multi-minute CCTV recordings.
              </li>
              <li>
                Native Ultralytics <code className="font-mono">yolov8n.pt</code> /{' '}
                <code className="font-mono">yolov8s.pt</code> GPU-accelerated inference.
              </li>
              <li>
                Server-side OpenCV HSV histogram & Re-ID feature extraction for heavy batches.
              </li>
            </ul>

            <div className="rounded-lg bg-slate-900 text-slate-100 p-4 font-mono text-xs overflow-x-auto space-y-1">
              <div className="text-slate-400"># Run the included Python backend locally:</div>
              <div>cd backend</div>
              <div>python -m venv .venv && source .venv/bin/activate</div>
              <div>pip install -r requirements.txt</div>
              <div>uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload</div>
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
