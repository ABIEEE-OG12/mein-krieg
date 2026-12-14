// A reaction is one finite HIT. Firmware owns travel, intensity, and return.
const small = { command: 'HIT LEFT', repeatMs: 420 };
const strong = 'HIT TOP';
const feel = { command: 'HIT WIDE TOP', onceAs: 'feel' };

export const cues = {
  awakening: {
    AWAKENING_OPENING_CONFIRM: 'HIT WIDE LEFT',
    AWAKENING_SEE_CONFIRM: 'HIT WIDE RIGHT',
    AWAKENING_AUDIO_PLAYING: { command: 'HIT HEAR', repeatMs: 0 },
    AWAKENING_HEAR_CONFIRM: 'HIT WIDE LEFT',
    AWAKENING_HAPTIC_TRIGGER: feel,
    AWAKENING_HAPTIC_UNAVAILABLE: feel,
    AWAKENING_FEEL_CONFIRM: 'HIT WIDE LEFT',
  },
  memory: {
    BRAIN_RESET_START: 'HIT HAMMER',
    BRAIN_RESET_AUDIO_START: 'MODE CHAOS',
    BRAIN_RESET_COMPLETE: 'MODE SILENCE',
    LIGHTER_VIDEO_START: 'MODE LIGHTER',
    LIGHTER_VIDEO_END: 'MODE SILENCE',
    LIGHTER_VIDEO_ERROR: 'MODE SILENCE',
    SMOKE_BREAK_COMPLETE: 'MODE SILENCE',
  },
  survival: {
    MINESWEEPER_CELL_REVEAL: { ...small, command: 'HIT WIDE LEFT', when: ({ status }) => status === 'safe' || status === 'clear' },
    MINESWEEPER_MINE_HIT: 'HIT WIDE TOP',
    BSOD_APPEAR: 'MODE CHAOS',
    BOMB_RAIN_START: 'MODE CHAOS',
    BIRD_COLLISION: { command: strong, carryTo: 'interlude-1' },
    SURVIVAL_COMPLETE: 'MODE SILENCE',
  },
  'interlude-1': {
    AFTERMATH_ENTER: 'MODE SILENCE',
    INTRUSIVE_TEXT_START: 'MODE CHAOS',
    INTRUSIVE_TEXT_END: 'MODE SILENCE',
  },
  mining: {
    MINING_START: 'MODE SILENCE',
    PICKAXE_IMPACT_LEFT: { command: 'HIT LEFT', miningImpact: true },
    PICKAXE_IMPACT_RIGHT: { command: 'HIT RIGHT', miningImpact: true },
    PICKAXE_IMPACT_TOP: { command: 'HIT TOP', miningImpact: true },
    CUBE_BREAK: 'MODE SILENCE',
    DINOSAUR_EMERGE: strong,
    RUN_START: 'MODE PULSE',
    DINOSAUR_JUMP: { command: 'HIT RIGHT', repeatMs: 350 },
    OBSTACLE_COLLISION: { command: strong, repeatMs: 420 },
    EXIT_ENVIRONMENT_ENTER: 'MODE SILENCE',
    STAIR_STEP: small,
    DOOR_ENTER: 'MODE SILENCE',
    GAME_END: 'MODE SILENCE',
    CREDITS_START: 'MODE SILENCE',
    CREDITS_END: 'MODE SILENCE',
  },
};
