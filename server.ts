import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createDemoRouter } from './server/demoRouter.ts';
import { createEoProxyRouter } from './server/eoProxy.ts';
import { createLabRouter } from './server/labRouter.ts';
import { createSatelliteRouter } from './server/satelliteRouter.ts';
import { handleSynthesisRequest } from './server/synthesisHandler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'orca-marine-agents' });
  });

  app.use('/api', createDemoRouter());
  app.use('/api', createEoProxyRouter());
  app.use('/api', createSatelliteRouter());
  app.use('/api/lab', createLabRouter());

  app.post('/api/synthesize', async (req, res) => {
    const result = await handleSynthesisRequest(req.body);
    if (result.body.error) {
      console.error('[ORCA /api/synthesize warning]', result.body.error);
    }
    res.status(result.status).json(result.body);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ORCA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ORCA server:', err);
  process.exit(1);
});
