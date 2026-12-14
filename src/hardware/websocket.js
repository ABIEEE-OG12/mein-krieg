import { hardwareConfig as config } from './config.js';

export async function openWebSocket({ endpoint, signal, onLine, onFault }) {
  let url;
  try { url = new URL(endpoint); } catch { throw new Error('Enter a valid WebSocket endpoint.'); }
  if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error('Use a ws:// or wss:// endpoint without credentials or a fragment.');
  }
  const Socket = globalThis.WebSocket;
  if (!Socket) throw new Error('WebSocket is unavailable in this browser.');
  signal.throwIfAborted();
  const socket = new Socket(url.href);
  let closing = false;

  function close() {
    closing = true;
    if (socket.readyState === Socket.CLOSED) return;
    return new Promise(resolve => {
      socket.addEventListener('close', resolve, { once: true });
      socket.close();
    });
  }

  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => finish(new Error(`ESP32 Wi-Fi connection timed out (${url.host})`)),
        config.wifiConnectTimeoutMs);
      const open = () => finish();
      const failed = () => finish(new Error(`Could not connect to ${url.host}. Check the ESP32 Wi-Fi and browser permission.`));
      const abort = () => finish(signal.reason);
      function finish(error) {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        socket.removeEventListener('open', open);
        socket.removeEventListener('error', failed);
        socket.removeEventListener('close', failed);
        if (error) reject(error);
        else resolve();
      }
      socket.addEventListener('open', open);
      socket.addEventListener('error', failed);
      socket.addEventListener('close', failed);
      signal.addEventListener('abort', abort, { once: true });
    });
  } catch (error) {
    // The failed socket was never authorized. Closing it cancels pending connection attempts.
    void close();
    throw error;
  }

  socket.addEventListener('message', ({ data }) => {
    if (closing) return;
    const line = typeof data === 'string' && data.replace(/\r?\n$/, '');
    if (!line || line.length > config.responseLimit || /[^ -~]/.test(line)) {
      onFault(new Error('Invalid ESP32 WebSocket reply'));
    } else onLine(line);
  });
  socket.addEventListener('error', () => { if (!closing) onFault(new Error('ESP32 WebSocket error')); });
  socket.addEventListener('close', () => { if (!closing) onFault(new Error('ESP32 Wi-Fi connection closed')); });

  return {
    replyTimeoutMs: config.wifiReplyTimeoutMs,
    writable: () => socket.readyState === Socket.OPEN,
    write(command) {
      if (socket.readyState !== Socket.OPEN) throw new Error('ESP32 WebSocket is closed');
      if (socket.bufferedAmount > 256) throw new Error('ESP32 WebSocket send buffer stalled');
      socket.send(`${command}\n`);
    },
    close,
  };
}
