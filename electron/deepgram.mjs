// Streaming speech-to-text relay: PCM chunks from the renderer -> Deepgram -> transcript events.
// Runs in the Electron main process so DEEPGRAM_API_KEY never reaches the page.
import WebSocket from 'ws';

const SAMPLE_RATE = 16_000;

export function createDeepgramStream({ apiKey, model, language, onEvent }) {
  const params = new URLSearchParams({
    model,
    language,
    encoding: 'linear16',
    sample_rate: String(SAMPLE_RATE),
    channels: '1',
    interim_results: 'true',
    smart_format: 'true',
    endpointing: '400', // ms of silence that ends a phrase
    utterance_end_ms: '1200', // word-gap based end of utterance, robust to background noise
    vad_events: 'true',
  });
  const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, {
    headers: { Authorization: `Token ${apiKey}` },
  });
  let closedByUs = false;
  const keepAlive = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'KeepAlive' }));
  }, 8_000);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (msg.type === 'Results') {
      const text = msg.channel?.alternatives?.[0]?.transcript ?? '';
      if (text) onEvent({ type: msg.is_final ? 'final' : 'interim', text });
      if (msg.speech_final) onEvent({ type: 'utterance-end' });
    } else if (msg.type === 'UtteranceEnd') {
      onEvent({ type: 'utterance-end' });
    }
  });
  ws.on('unexpected-response', (_req, res) => {
    onEvent({ type: 'error', text: `Deepgram refused the connection (HTTP ${res.statusCode}). Check DEEPGRAM_API_KEY.` });
  });
  ws.on('error', (error) => onEvent({ type: 'error', text: `Speech-to-text error: ${error.message}` }));
  ws.on('close', () => {
    clearInterval(keepAlive);
    onEvent({ type: 'closed', expected: closedByUs });
  });

  const opened = new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
    ws.once('close', () => reject(new Error('closed before opening')));
  });

  return {
    opened,
    sendAudio(chunk) {
      if (ws.readyState === WebSocket.OPEN) ws.send(Buffer.from(chunk));
    },
    stop() {
      closedByUs = true;
      clearInterval(keepAlive);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'CloseStream' })); // flush the last words, then Deepgram closes
        setTimeout(() => ws.terminate(), 3_000).unref();
      } else {
        ws.terminate();
      }
    },
  };
}
