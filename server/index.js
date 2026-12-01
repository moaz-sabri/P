import express from 'express';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const app = express();
app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.use(express.static(dist, {
  setHeaders(res, path) {
    // Hashed files never change; everything else is revalidated so updates are seen.
    res.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(path)
      ? 'public, max-age=31536000, immutable' : 'no-cache');
  },
}));

const port = process.env.PORT || 3000;
const server = app.listen(port, () => console.log(`Listening on port ${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
