import {createEchoApiApp} from './_api.mjs';

const app = createEchoApiApp();

app.all('/api/*', (_req, res) => {
  res.status(404).json({error: 'API route not found.'});
});

export const config = {
  maxDuration: 60,
};

export default app;
