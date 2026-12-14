export const hardwareConfig = Object.freeze({
  baudRate: 115200,
  bootDelayMs: 1500,
  wifiEndpoint: 'ws://192.168.4.1:81/',
  wifiConnectTimeoutMs: 4500,
  wifiReplyTimeoutMs: 160,
  handshakeTimeoutMs: 2500,
  controlTimeoutMs: 1000,
  writeTimeoutMs: 240,
  heartbeatMs: 250,
  heartbeatGapMs: 600,
  hitExpiryMs: 180,
  modeExpiryMs: 400,
  queueLimit: 12,
  logLimit: 60,
  responseLimit: 128,
});

export const handshake = Object.freeze({
  HELLO: 'OK HELLO MEIN_KRIEG 1',
  ARM: 'OK ARM',
  STOP: 'OK STOP',
});

export const groupMotionHello = 'OK HELLO MEIN_KRIEG 2';

// Older firmware keeps using its original vocabulary until it is updated.
export const legacyMotion = Object.freeze({
  'HIT WIDE LEFT': 'HIT LEFT', 'HIT WIDE RIGHT': 'HIT RIGHT', 'HIT WIDE TOP': 'HIT TOP',
  'HIT HEAR': 'MODE SILENCE', 'HIT HAMMER': 'HIT LEFT', 'MODE LIGHTER': 'MODE DRAG',
});

export const motionCommands = Object.freeze([
  'MODE SILENCE', 'MODE IDLE', 'MODE PULSE', 'MODE DRAG', 'MODE CHAOS',
  'HIT LEFT', 'HIT RIGHT', 'HIT TOP',
  ...Object.keys(legacyMotion),
]);
