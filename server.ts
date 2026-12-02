import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  CameraFeed,
  DetectionObservation,
  ExtractedFrame,
  ObjectLineage,
  TrackerStoreState,
} from './src/types/tracker.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'tracker-store.json');

const DEFAULT_STORE: TrackerStoreState = {
  cameras: [],
  frames: [],
  detections: [],
  lineages: [],
};

function ensureStoreFile(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, JSON.stringify(DEFAULT_STORE, null, 2), 'utf-8');
  }
}

function readStore(): TrackerStoreState {
  ensureStoreFile();
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<TrackerStoreState>;
    return {
      cameras: Array.isArray(parsed.cameras) ? parsed.cameras : [],
      frames: Array.isArray(parsed.frames) ? parsed.frames : [],
      detections: Array.isArray(parsed.detections) ? parsed.detections : [],
      lineages: Array.isArray(parsed.lineages) ? parsed.lineages : [],
    };
  } catch {
    return { ...DEFAULT_STORE };
  }
}

function writeStore(state: TrackerStoreState): void {
  ensureStoreFile();
  const tempPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tempPath, STORE_PATH);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '60mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'campus-object-tracker', timestamp: new Date().toISOString() });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    const store = readStore();
    res.json(store);
  });

  app.post('/api/cameras/ingest', (req: Request, res: Response) => {
    const body = req.body as {
      camera?: CameraFeed;
      frames?: ExtractedFrame[];
      detections?: DetectionObservation[];
    };

    if (!body.camera || !body.camera.id || !body.camera.cameraId) {
      res.status(400).json({ error: 'Invalid camera feed payload' });
      return;
    }

    const store = readStore();
    store.cameras = [body.camera, ...store.cameras.filter((c) => c.id !== body.camera!.id)];
    const incomingFrames = Array.isArray(body.frames) ? body.frames : [];
    const incomingDetections = Array.isArray(body.detections) ? body.detections : [];

    store.frames = [
      ...store.frames.filter((f) => f.cameraFeedId !== body.camera!.id),
      ...incomingFrames,
    ];
    store.detections = [
      ...store.detections.filter((d) => d.cameraFeedId !== body.camera!.id),
      ...incomingDetections,
    ];

    writeStore(store);
    res.status(201).json({
      camera: body.camera,
      framesStored: incomingFrames.length,
      detectionsStored: incomingDetections.length,
    });
  });

  app.delete('/api/cameras/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const store = readStore();
    const removedDetIds = new Set(
      store.detections.filter((d) => d.cameraFeedId === id).map((d) => d.id)
    );

    store.cameras = store.cameras.filter((c) => c.id !== id);
    store.frames = store.frames.filter((f) => f.cameraFeedId !== id);
    store.detections = store.detections.filter((d) => d.cameraFeedId !== id);
    store.lineages = store.lineages
      .map((lin) => ({
        ...lin,
        observationIds: lin.observationIds.filter((oid) => !removedDetIds.has(oid)),
      }))
      .filter((lin) => lin.observationIds.length > 0);

    writeStore(store);
    res.json({ deleted: id });
  });

  app.patch('/api/detections/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const updates = req.body as Partial<
      Pick<DetectionObservation, 'verifiedStatus' | 'lineageId' | 'notes'>
    >;
    const store = readStore();
    const idx = store.detections.findIndex((d) => d.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Detection observation not found' });
      return;
    }

    const updated: DetectionObservation = {
      ...store.detections[idx],
      ...updates,
    };
    store.detections[idx] = updated;
    writeStore(store);
    res.json(updated);
  });

  app.post('/api/lineages', (req: Request, res: Response) => {
    const body = req.body as Partial<ObjectLineage>;
    if (!body.title || !Array.isArray(body.observationIds) || body.observationIds.length === 0) {
      res.status(400).json({ error: 'Lineage requires title and at least one observationId' });
      return;
    }

    const store = readStore();
    const lineage: ObjectLineage = {
      id: body.id || `lin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: body.title.trim(),
      primaryClass: body.primaryClass || 'backpack',
      observationIds: Array.from(new Set(body.observationIds)),
      createdAt: new Date().toISOString(),
      notes: body.notes || '',
    };

    store.lineages = [lineage, ...store.lineages];
    const idSet = new Set(lineage.observationIds);
    store.detections = store.detections.map((d) =>
      idSet.has(d.id) ? { ...d, lineageId: lineage.id, verifiedStatus: 'confirmed' } : d
    );

    writeStore(store);
    res.status(201).json(lineage);
  });

  app.patch('/api/lineages/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const body = req.body as {
      title?: string;
      notes?: string;
      addObservationId?: string;
      removeObservationId?: string;
    };
    const store = readStore();
    const idx = store.lineages.findIndex((l) => l.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Lineage not found' });
      return;
    }

    const current = store.lineages[idx];
    let obsIds = [...current.observationIds];
    if (body.addObservationId && !obsIds.includes(body.addObservationId)) {
      obsIds.push(body.addObservationId);
      store.detections = store.detections.map((d) =>
        d.id === body.addObservationId ? { ...d, lineageId: id, verifiedStatus: 'confirmed' } : d
      );
    }
    if (body.removeObservationId) {
      obsIds = obsIds.filter((oid) => oid !== body.removeObservationId);
      store.detections = store.detections.map((d) =>
        d.id === body.removeObservationId && d.lineageId === id
          ? { ...d, lineageId: undefined, verifiedStatus: 'unverified' }
          : d
      );
    }

    const updated: ObjectLineage = {
      ...current,
      title: body.title !== undefined ? body.title : current.title,
      notes: body.notes !== undefined ? body.notes : current.notes,
      observationIds: obsIds,
    };
    store.lineages[idx] = updated;
    writeStore(store);
    res.json(updated);
  });

  app.delete('/api/lineages/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const store = readStore();
    store.lineages = store.lineages.filter((l) => l.id !== id);
    store.detections = store.detections.map((d) =>
      d.lineageId === id ? { ...d, lineageId: undefined, verifiedStatus: 'unverified' } : d
    );
    writeStore(store);
    res.json({ deleted: id });
  });

  app.post('/api/reset', (_req: Request, res: Response) => {
    writeStore({ ...DEFAULT_STORE });
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Campus Object Tracker server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
