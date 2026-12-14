import { eventRoutes } from './config.js';

export const gameEvents = new EventTarget();

export function emit(sceneId, type, data = {}) {
  gameEvents.dispatchEvent(new CustomEvent('game-event', {
    detail: { sceneId, type, data, route: eventRoutes[type], at: performance.now() },
  }));
}
