const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const app = express();
const PORT = process.env.PORT || 3000;
const CACHE_DIR = path.join(__dirname, 'tts-cache');

if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

app.use(express.static(__dirname));

const ALLOWED_VOICES = new Set(['ru-RU-SvetlanaNeural', 'ru-RU-DmitryNeural']);

app.get('/api/tts', async (req, res) => {
  if (req.query.health) {
    return res.json({ status: 'ok', voices: Array.from(ALLOWED_VOICES) });
  }

  const text = String(req.query.text || '').trim().slice(0, 500);
  if (!text) return res.status(400).send('Parâmetro text é obrigatório.');

  const voice = ALLOWED_VOICES.has(req.query.voice) ? req.query.voice : 'ru-RU-SvetlanaNeural';
  const rateNum = Math.min(1.5, Math.max(0.5, parseFloat(req.query.rate) || 0.95));
  const ratePct = Math.round((rateNum - 1) * 100);
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;

  const hash = crypto.createHash('sha1').update(`${voice}|${rateStr}|${text}`).digest('hex');
  const filePath = path.join(CACHE_DIR, `${hash}.mp3`);

  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  if (fs.existsSync(filePath)) {
    return fs.createReadStream(filePath).pipe(res);
  }

  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { rate: rateStr });

    const out = fs.createWriteStream(filePath);
    audioStream.pipe(out);
    audioStream.pipe(res);
    audioStream.on('error', () => {
      try { fs.unlinkSync(filePath); } catch (_) {}
      if (!res.headersSent) res.status(500).send('Erro ao gerar áudio.');
    });
  } catch (err) {
    console.error('Erro TTS:', err);
    if (!res.headersSent) res.status(500).send('Serviço TTS temporariamente indisponível.');
  }
});

app.listen(PORT, () => {
  console.log(`Русский Мир rodando em http://localhost:${PORT}`);
});