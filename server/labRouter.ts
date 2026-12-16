import express, { Router } from 'express';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const REPORTS_DIR = path.resolve(ROOT, 'evaluation', 'reports');
const EXPERIMENTS_DIR = path.resolve(ROOT, 'evaluation', 'experiments');
const HIST_DIR = path.resolve(ROOT, 'evaluation', 'datasets', 'historical_ratnagiri');
const SAVED_SCENARIOS_PATH = path.resolve(EXPERIMENTS_DIR, 'saved_simulator_scenarios.json');

function readJsonSafe<T = unknown>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

export function createLabRouter(): Router {
  const router = express.Router();

  router.get('/summary', (_req, res) => {
    const latest = readJsonSafe(path.join(REPORTS_DIR, 'latest_evaluation_report.json'));
    const preFix = readJsonSafe(path.join(REPORTS_DIR, 'pre_fix_evaluation_snapshot.json'));
    const baseline = readJsonSafe(path.join(REPORTS_DIR, 'baseline_report.json'));
    const history = readJsonSafe<Array<unknown>>(path.join(REPORTS_DIR, 'regression_history.json')) ?? [];
    const backtest = readJsonSafe(path.join(REPORTS_DIR, 'historical_backtest_report.json'));
    const p0Closure = readJsonSafe(path.join(REPORTS_DIR, 'p0_closure_2026-12-16', 'p0_closure_summary.json'));
    const safetyRobustness = readJsonSafe(
      path.join(REPORTS_DIR, 'p0_closure_2026-12-16', 'safety_robustness_p0_closure.json'),
    );
    const modelA = readJsonSafe(path.join(EXPERIMENTS_DIR, 'model_a_sst_anomaly.json'));
    const modelB =
      readJsonSafe(path.join(EXPERIMENTS_DIR, 'model_b_chlorophyll_forecast.json')) ??
      readJsonSafe(path.join(EXPERIMENTS_DIR, 'model_b_chlorophyll_feasibility.json'));
    const modelC = readJsonSafe(path.join(EXPERIMENTS_DIR, 'model_c_pfz_exploratory.json'));
    const modelD = readJsonSafe(path.join(EXPERIMENTS_DIR, 'model_d_marine_risk.json'));
    const manifest = readJsonSafe(path.join(HIST_DIR, 'ratnagiri_historical_manifest.json'));

    res.json({
      generatedAt: new Date().toISOString(),
      latestEvaluation: latest,
      preFixSnapshot: preFix,
      baselineReport: baseline,
      regressionHistory: history,
      historicalBacktest: backtest,
      historicalManifest: manifest,
      p0Closure,
      safetyRobustness,
      models: {
        modelA,
        modelB,
        modelC,
        modelD,
      },
    });
  });

  router.get('/saved-scenarios', (_req, res) => {
    const saved = readJsonSafe<Array<unknown>>(SAVED_SCENARIOS_PATH) ?? [];
    res.json({ scenarios: saved });
  });

  router.post('/saved-scenarios', (req, res) => {
    try {
      const scenario = req.body;
      if (!scenario || typeof scenario !== 'object' || !scenario.id) {
        res.status(400).json({ error: 'Invalid simulator scenario payload (missing id).' });
        return;
      }
      fs.mkdirSync(EXPERIMENTS_DIR, { recursive: true });
      const existing = readJsonSafe<Array<Record<string, unknown>>>(SAVED_SCENARIOS_PATH) ?? [];
      const filtered = existing.filter((s) => s.id !== scenario.id);
      const next = [scenario, ...filtered].slice(0, 100);
      fs.writeFileSync(SAVED_SCENARIOS_PATH, JSON.stringify(next, null, 2), 'utf-8');
      res.json({ ok: true, scenarios: next });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to save simulator scenario.',
      });
    }
  });

  router.post('/run-eval', async (req, res) => {
    try {
      const suite = String(req.body?.suite || 'all');
      const tsxBin = path.resolve(
        ROOT,
        'node_modules',
        '.bin',
        process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
      );
      const script =
        suite === 'historical'
          ? 'evaluation/runners/historical_backtest.ts'
          : suite === 'stress'
            ? 'evaluation/runners/stress_eval.ts'
            : 'evaluation/runners/run_all.ts';

      const { stdout, stderr } = await execFileAsync(tsxBin, [script], {
        cwd: ROOT,
        timeout: 60000,
        maxBuffer: 8 * 1024 * 1024,
        shell: process.platform === 'win32',
      });
      res.json({ ok: true, suite, stdout: stdout.slice(-2000), stderr: stderr.slice(-500) });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to execute evaluation runner.',
      });
    }
  });

  return router;
}
