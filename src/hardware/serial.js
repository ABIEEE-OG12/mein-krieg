import { hardwareConfig as config } from './config.js';
import { within } from './session.js';

const encoder = new TextEncoder();

async function choosePort(api, signal) {
  let abort;
  try {
    return await Promise.race([
      // Keep requestPort on the explicit Connect activation.
      api.requestPort(),
      new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
      }),
    ]);
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
  }
}

export async function openSerial({ signal, onLine, onFault }) {
  const api = globalThis.navigator?.serial;
  if (!api?.requestPort) throw new Error('Web Serial is unavailable in this browser or context.');

  const port = await choosePort(api, signal);
  signal.throwIfAborted();
  await port.open({ baudRate: config.baudRate });
  let reader;
  let writer;
  let closing = false;
  let gone = false;

  const disconnected = () => {
    gone = true;
    if (!closing) onFault(new Error('Serial device disconnected'));
  };
  async function close() {
    closing = true;
    port.removeEventListener('disconnect', disconnected);
    try {
      await within(() => Promise.allSettled([reader?.cancel(), writer?.abort()]),
        config.writeTimeoutMs, 'Serial stream cleanup timed out');
    } finally {
      reader?.releaseLock();
      writer?.releaseLock();
      if (!gone) await port.close();
    }
  }

  async function read() {
    let line = '';
    let overflow = false;
    try {
      while (!closing) {
        const { value, done } = await reader.read();
        if (done) {
          if (!closing) onFault(new Error('Serial stream closed'));
          return;
        }
        for (const byte of value) {
          if (byte === 10) {
            if (!overflow) onLine(line.replace(/\r$/, ''));
            line = '';
            overflow = false;
          } else if ((byte < 32 && byte !== 13) || byte > 126 || line.length >= config.responseLimit) {
            overflow = true;
          } else if (!overflow) line += String.fromCharCode(byte);
        }
      }
    } catch (error) {
      if (!closing) onFault(error);
    }
  }

  try {
    signal.throwIfAborted();
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    port.addEventListener('disconnect', disconnected);
    void read();
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }

  return {
    bootDelayMs: config.bootDelayMs,
    writable: () => !gone && !closing,
    write: command => writer.write(encoder.encode(`${command}\n`)),
    close,
  };
}
