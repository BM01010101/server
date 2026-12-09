'use strict';

const express = require('express');
const path = require('path');
const auth = require('./auth');

const VIRTUAL_BROWSER_URL = process.env.VIRTUAL_BROWSER_URL || 'http://localhost:8080';

const app = express();
// Trust the proxy in front of the app so req.protocol reflects x-forwarded-proto.
app.set('trust proxy', true);
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// Proxy SDP offer/answer handshake to the virtual browser container
app.post('/api/virtual-browser/offer', async (req, res) => {
  try {
    const response = await fetch(`${VIRTUAL_BROWSER_URL}/offer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });
    if (!response.ok) {
      const errText = await response.text();
      return res.status(response.status).json({ error: errText });
    }
    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error('Virtual browser proxy error:', err.message);
    res.status(502).json({
      error: 'Virtual browser container unreachable. Ensure docker compose is running.',
    });
  }
});

app.use('/api/auth', auth.router);

app.use((err, req, res, next) => {
  console.error('Request error:', err.message);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

module.exports = app;
