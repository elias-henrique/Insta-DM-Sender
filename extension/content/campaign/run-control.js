import { log } from "../core/logger.js";
import { sleep } from "../core/runtime.js";

/**
 * Stop flag shared by the long-running loops, interruptible waits,
 * and the pause while the tab is hidden.
 */
export class RunControl {
  #stopped = false;

  get stopped() {
    return this.#stopped;
  }

  reset() {
    this.#stopped = false;
  }

  stop() {
    this.#stopped = true;
  }

  /**
   * Waits `ms`, one second at a time, so Pause and Cancel act right away.
   * @param {(secondsLeft: number) => void} [onTick]
   */
  async countdown(ms, onTick) {
    const end = Date.now() + ms;
    while (!this.#stopped) {
      const left = end - Date.now();
      if (left <= 0) return;
      onTick?.(Math.ceil(left / 1000));
      await sleep(Math.min(1000, left));
    }
  }

  /**
   * Instagram's interface does not work reliably in a hidden tab, so sending waits until it is visible.
   * @param {() => void} [onPause] called once if it has to wait
   */
  async waitUntilVisible(onPause) {
    if (!document.hidden) return;
    onPause?.();
    log("aba escondida: envio em pausa até ela voltar a ficar visível");
    while (document.hidden && !this.#stopped) await sleep(1000);
  }
}
