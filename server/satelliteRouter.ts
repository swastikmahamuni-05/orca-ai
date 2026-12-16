import express, { Router } from 'express';
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const PROJECT_ROOT = process.cwd();
const VENV_PYTHON_WIN = path.resolve(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe');
const VENV_PYTHON_POSIX = path.resolve(PROJECT_ROOT, '.venv', 'bin', 'python');
const PYTHON_BIN = fs.existsSync(VENV_PYTHON_WIN)
  ? VENV_PYTHON_WIN
  : fs.existsSync(VENV_PYTHON_POSIX)
    ? VENV_PYTHON_POSIX
    : process.platform === 'win32'
      ? 'python'
      : 'python3';
const BACKEND_PATH = path.resolve(PROJECT_ROOT, 'backend');

async function invokePythonCli<T = unknown>(
  command: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 60000,
): Promise<T> {
  const env = {
    ...process.env,
    PYTHONPATH: BACKEND_PATH,
  };
  const { stdout } = await execFileAsync(
    PYTHON_BIN,
    ['-m', 'orca_ingestion.cli', command, JSON.stringify(payload)],
    {
      cwd: PROJECT_ROOT,
      env,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  const trimmed = stdout.trim();
  const parsed = JSON.parse(trimmed) as T & { error?: string };
  return parsed;
}

function spawnBackgroundJobWorker(jobId: string): void {
  const child = spawn(
    PYTHON_BIN,
    ['-m', 'orca_ingestion.cli', 'run_job', JSON.stringify({ job_id: jobId })],
    {
      cwd: PROJECT_ROOT,
      env: {
        ...process.env,
        PYTHONPATH: BACKEND_PATH,
      },
      detached: true,
      stdio: 'ignore',
    },
  );
  child.unref();
}

function validateJobId(raw: string): string | null {
  return /^[a-zA-Z0-9_-]{4,64}$/.test(raw) ? raw : null;
}

/**
 * Modular Express router mounted on port 3000 exposing:
 *   GET  /api/satellite/catalog
 *   POST /api/satellite/search
 *   POST /api/satellite/download
 *   GET  /api/satellite/jobs/:job_id
 *   GET  /api/satellite/products
 *   GET  /api/ocean/chlorophyll
 *   GET  /api/marine/warnings
 *   GET  /api/marine/tides
 */
export function createSatelliteRouter(): Router {
  const router = express.Router();

  router.get('/satellite/catalog', async (req, res) => {
    try {
      const live = String(req.query.live || 'false').toLowerCase() === 'true';
      const data = await invokePythonCli('catalog', { live }, 15000);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Satellite catalog lookup failed',
      });
    }
  });

  router.get('/satellite/status', async (req, res) => {
    try {
      const verifyNasa = String(req.query.verify_nasa || 'true').toLowerCase() !== 'false';
      const data = await invokePythonCli('status_audit', { verify_nasa: verifyNasa }, 20000);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Satellite status audit failed',
      });
    }
  });

  router.post('/satellite/search', async (req, res) => {
    try {
      const body = typeof req.body === 'object' && req.body ? req.body : {};
      const data = await invokePythonCli('search', body, 20000);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Satellite search failed',
      });
    }
  });

  router.post('/satellite/download', async (req, res) => {
    try {
      const body = typeof req.body === 'object' && req.body ? req.body : {};
      const job = await invokePythonCli<{ job_id?: string; status?: string }>(
        'create_download_job',
        body,
        15000,
      );
      if (job.job_id && job.status === 'queued') {
        spawnBackgroundJobWorker(job.job_id);
      }
      res.status(202).json(job);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to enqueue satellite download job',
      });
    }
  });

  router.get('/satellite/jobs/:job_id', async (req, res) => {
    try {
      const jobId = validateJobId(String(req.params.job_id || ''));
      if (!jobId) {
        res.status(400).json({ error: 'Invalid job_id format' });
        return;
      }
      const data = await invokePythonCli<{ error?: string }>('job_status', { job_id: jobId }, 10000);
      if (data.error === 'Job not found') {
        res.status(404).json(data);
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Job status query failed',
      });
    }
  });

  router.get('/satellite/products', async (_req, res) => {
    try {
      const data = await invokePythonCli('products', {}, 10000);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to list satellite products',
      });
    }
  });

  router.get('/ocean/chlorophyll', async (req, res) => {
    try {
      const refresh = String(req.query.refresh || 'false').toLowerCase() === 'true';
      const daysBack = Math.max(1, Math.min(90, Number(req.query.days_back || 30)));
      const lat = Number(req.query.lat);
      const lon = Number(req.query.lon);
      const payload: Record<string, unknown> = { refresh, days_back: daysBack };
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        payload.bbox = {
          west: Number((lon - 0.6).toFixed(3)),
          south: Number((lat - 0.6).toFixed(3)),
          east: Number((lon + 0.6).toFixed(3)),
          north: Number((lat + 0.6).toFixed(3)),
        };
      }
      const data = await invokePythonCli('chlorophyll', payload, 240000);
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chlorophyll extraction failed',
      });
    }
  });

  router.get('/marine/warnings', async (req, res) => {
    try {
      const data = await invokePythonCli(
        'warnings',
        {
          state: String(req.query.state || 'Maharashtra'),
          district: String(req.query.district || 'Ratnagiri'),
          harbor_id: String(req.query.harbor_id || 'ratnagiri'),
          lat: Number(req.query.lat ?? 16.9944),
          lon: Number(req.query.lon ?? 73.2756),
        },
        15000,
      );
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Marine warnings query failed',
      });
    }
  });

  router.get('/marine/tides', async (req, res) => {
    try {
      const data = await invokePythonCli(
        'tides',
        {
          harbor_name: String(req.query.harbor_name || 'Ratnagiri (Mirkarwada)'),
          lat: Number(req.query.lat ?? 16.9944),
          lon: Number(req.query.lon ?? 73.2756),
          tidal_amplitude_m: Number(req.query.tidal_amplitude_m ?? 1.42),
        },
        15000,
      );
      res.json(data);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Marine tides query failed',
      });
    }
  });

  return router;
}
