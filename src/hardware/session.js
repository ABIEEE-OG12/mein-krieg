import { groupMotionHello, handshake, hardwareConfig as config, legacyMotion, motionCommands } from './config.js';

const allowed = new Set(motionCommands);
const message = error => error?.message || String(error);

export async function within(task, milliseconds, reason) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(reason)), milliseconds);
  });
  try { return await Promise.race([task(), deadline]); }
  finally { clearTimeout(timer); }
}

export function createHardwareSession({ onState, onWrite, onError, onDrop }) {
  let active;
  let state = 'disconnected';

  function setState(next) {
    state = next;
    onState(next);
  }

  function clearQueue(link) {
    link.queue.length = 0;
    link.generation++;
  }

  function clearReplies(link) {
    clearTimeout(link.replyTimer);
    link.reply = null;
    link.control = null;
  }

  function haltHeartbeat(link) {
    clearInterval(link.heartbeatTimer);
    link.heartbeat = false;
  }

  function write(link, command) {
    return within(() => link.channel.write(command), config.writeTimeoutMs, `Write timed out (${command})`);
  }

  async function close(link, reason) {
    if (!link || link.closing) return;
    link.closing = true;
    setState('closing');
    link.openAbort.abort();
    clearTimeout(link.bootTimer);
    clearReplies(link);
    clearQueue(link);
    haltHeartbeat(link);
    try {
      await link.opening?.catch(() => {});
      await link.writing?.catch(() => {});
      if (link.identified && !link.writeFailed && !link.stopWritten && link.channel?.writable()) {
        await write(link, 'STOP');
        onWrite({ command: 'STOP', source: reason });
      }
    } catch (error) { onError(message(error)); }
    finally {
      try {
        if (link.channel) await within(() => link.channel.close(), config.controlTimeoutMs, 'Connection cleanup timed out');
      } catch (error) { onError(message(error)); }
      active = undefined;
      setState('disconnected');
    }
  }

  function fault(link, error) {
    if (link.closing || active !== link) return;
    onError(message(error));
    void close(link, 'Transport fault');
  }

  function schedule(link) {
    if (link.scheduled || link.writing || link.closing) return;
    link.scheduled = true;
    queueMicrotask(() => {
      link.scheduled = false;
      void drain(link);
    });
  }

  function startHeartbeat(link) {
    link.lastHeartbeat = performance.now();
    link.heartbeatTimer = setInterval(() => {
      if (heartbeatExpired(link)) return;
      link.heartbeat = true;
      schedule(link);
    }, config.heartbeatMs);
  }

  function heartbeatExpired(link) {
    if (performance.now() - link.lastHeartbeat < config.heartbeatGapMs) return false;
    stop('Heartbeat gap');
    return true;
  }

  function receive(link, line) {
    if (!line || link.closing || active !== link) return;
    if (line === 'ERR' || line.startsWith('ERR ')) {
      fault(link, new Error(line));
      return;
    }
    const reply = link.reply;
    const supportsGroups = reply?.command === 'HELLO' && line === groupMotionHello;
    if (!reply || (line !== reply.expected && !supportsGroups)) return;
    clearReplies(link);
    if (reply.command === 'HELLO') {
      link.identified = true;
      link.groupMotion = supportsGroups;
      setState('ready');
    } else if (reply.command === 'ARM') {
      startHeartbeat(link);
      setState('armed');
    } else if (reply.command === 'STOP') setState('ready');
    schedule(link);
  }

  function nextMotion(link) {
    if (state !== 'armed' || heartbeatExpired(link)) return;
    if (link.heartbeat) {
      link.heartbeat = false;
      link.lastHeartbeat = performance.now();
      return { command: 'HEARTBEAT', source: 'Watchdog' };
    }
    while (link.queue.length) {
      const item = link.queue.shift();
      if (item.generation !== link.generation) continue;
      if (performance.now() < item.expiresAt) return item;
      onDrop(item, 'Expired');
      if (item.command === 'MODE SILENCE') { stop('Silence command expired'); return; }
    }
  }

  async function drain(link) {
    if (link.closing || active !== link || link.writing) return;
    while (!link.closing && !link.reply) {
      const item = link.control ?? nextMotion(link);
      if (!item) return;
      link.control = null;
      const expected = handshake[item.command] ?? (link.channel.replyTimeoutMs && `OK ${item.command}`);
      if (expected) {
        const wait = item.command === 'HELLO' ? config.handshakeTimeoutMs :
          handshake[item.command] ? config.controlTimeoutMs : link.channel.replyTimeoutMs;
        link.reply = { command: item.command, expected };
        link.replyTimer = setTimeout(() => fault(link, new Error(`No acknowledgment for ${item.command}`)), wait);
      }
      if (item.command === 'ARM') link.stopWritten = false;
      const writing = write(link, item.command).catch(error => { link.writeFailed = true; throw error; });
      link.writing = writing;
      try {
        await writing;
        if (item.command === 'STOP') link.stopWritten = true;
        onWrite(item);
      } catch (error) {
        fault(link, error);
        return;
      } finally { link.writing = null; }
    }
  }

  function control(link, command, source) {
    // STOP takes the next write slot even if a normal wireless reply is pending.
    clearReplies(link);
    link.control = { command, source };
    schedule(link);
  }

  function stop(reason = 'Operator') {
    const link = active;
    if (!link || link.closing) return;
    clearQueue(link);
    haltHeartbeat(link);
    if (state !== 'armed' && state !== 'arming') return;
    setState('stopping');
    control(link, 'STOP', reason);
  }

  return {
    async connect(openChannel, endpoint) {
      if (active) return;
      const link = { queue: [], generation: 0, openAbort: new AbortController() };
      active = link;
      setState('connecting');
      try {
        link.opening = openChannel({ endpoint, signal: link.openAbort.signal,
          onLine: line => receive(link, line), onFault: error => fault(link, error) })
          .then(channel => { link.channel = channel; });
        await link.opening;
        if (link.closing) return;
        if (link.channel.bootDelayMs) {
          link.bootTimer = setTimeout(() => control(link, 'HELLO', 'Handshake'), link.channel.bootDelayMs);
        } else control(link, 'HELLO', 'Handshake');
      } catch (error) { fault(link, error); }
    },
    arm() {
      if (state !== 'ready') return;
      setState('arming');
      control(active, 'ARM', 'Operator');
    },
    stop,
    disconnect() { return close(active, 'Disconnect'); },
    invalidate() { if (active) clearQueue(active); },
    enqueue(item) {
      if (state !== 'armed' || !allowed.has(item.command)) return false;
      const command = active.groupMotion ? item.command : (legacyMotion[item.command] ?? item.command);
      if (command === 'MODE SILENCE') clearQueue(active);
      if (active.queue.length >= config.queueLimit) {
        onDrop(item, 'Queue full');
        return false;
      }
      active.queue.push({ ...item, command, generation: active.generation });
      schedule(active);
      return true;
    },
  };
}
