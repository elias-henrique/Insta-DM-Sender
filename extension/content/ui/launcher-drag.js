/**
 * Lets the user drag the floating launcher anywhere on the page, so it never has to sit on top
 * of Instagram's own buttons or of the launchers of other extensions.
 *
 * A press that does not move stays a click. The spot is kept in chrome.storage.local, anchored to
 * the nearest corner of the window (so it stays put when the window is resized) and shared by
 * every Instagram tab. Without a stored spot the launcher keeps the place its CSS gives it.
 */

/** Pixels the pointer must travel before a press becomes a drag; below that it is a click. */
const DRAG_THRESHOLD_PX = 5;
/** Smallest gap kept between the launcher and the edges of the window. */
const EDGE_MARGIN_PX = 8;

/**
 * @typedef {Object} LauncherPosition
 * @property {"left"|"right"} side  horizontal edge it is anchored to
 * @property {number} x             distance from that edge, in px
 * @property {"top"|"bottom"} edge  vertical edge it is anchored to
 * @property {number} y             distance from that edge, in px
 */

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/** The area fixed elements are placed in (without the page's scrollbar). */
const viewport = () => ({
  width: document.documentElement.clientWidth || window.innerWidth,
  height: document.documentElement.clientHeight || window.innerHeight,
});

/**
 * Anchors the top-left point of the launcher to the nearest corner of the window. Pure.
 * @param {{ left: number, top: number }} point
 * @param {{ width: number, height: number }} size of the launcher
 * @param {{ width: number, height: number }} view size of the window
 * @returns {LauncherPosition}
 */
export function toPosition({ left, top }, size, view) {
  const onLeft = left + size.width / 2 < view.width / 2;
  const onTop = top + size.height / 2 < view.height / 2;
  return {
    side: onLeft ? "left" : "right",
    x: Math.round(onLeft ? left : view.width - left - size.width),
    edge: onTop ? "top" : "bottom",
    y: Math.round(onTop ? top : view.height - top - size.height),
  };
}

/**
 * The top-left point of a stored position in a window of this size, always inside it. Pure.
 * @param {LauncherPosition} position
 * @param {{ width: number, height: number }} size of the launcher
 * @param {{ width: number, height: number }} view size of the window
 * @returns {{ left: number, top: number }}
 */
export function toPoint(position, size, view) {
  const left = position.side === "left" ? position.x : view.width - size.width - position.x;
  const top = position.edge === "top" ? position.y : view.height - size.height - position.y;
  return {
    left: clamp(left, EDGE_MARGIN_PX, view.width - size.width - EDGE_MARGIN_PX),
    top: clamp(top, EDGE_MARGIN_PX, view.height - size.height - EDGE_MARGIN_PX),
  };
}

/** @returns {value is LauncherPosition} */
export function isPosition(value) {
  return (
    (value?.side === "left" || value?.side === "right") &&
    (value?.edge === "top" || value?.edge === "bottom") &&
    Number.isFinite(value?.x) &&
    Number.isFinite(value?.y)
  );
}

/**
 * Makes the launcher draggable and restores the spot where the user left it.
 * @param {HTMLElement} launcher
 * @param {string} storageKey chrome.storage.local key of the spot
 */
export function makeDraggable(launcher, storageKey) {
  /** @type {LauncherPosition|null} */
  let position = null;
  let drag = null;
  let swallowClick = false;

  const size = () => ({ width: launcher.offsetWidth, height: launcher.offsetHeight });

  const place = ({ left, top }) => {
    Object.assign(launcher.style, { left: `${left}px`, top: `${top}px`, right: "auto", bottom: "auto" });
  };

  /** Puts the launcher on the stored spot, or back where its CSS places it. */
  const apply = () => {
    if (position) place(toPoint(position, size(), viewport()));
    else Object.assign(launcher.style, { left: "", top: "", right: "", bottom: "" });
  };

  const save = async () => {
    try {
      await chrome.storage.local.set({ [storageKey]: position });
    } catch {
      // storage unavailable (extension reloaded): the launcher stays where it was dropped
    }
  };

  for (const image of launcher.querySelectorAll("img")) image.draggable = false;

  launcher.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    swallowClick = false;
    drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      // offsetLeft/offsetTop ignore the hover transform
      origin: { left: launcher.offsetLeft, top: launcher.offsetTop },
      point: null,
    };
    try {
      launcher.setPointerCapture(event.pointerId); // keeps the moves coming when the pointer outruns the launcher
    } catch {
      // the pointer is already gone: the drag ends with its pointerup/pointercancel
    }
  });

  launcher.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.point && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    if (!drag.point) launcher.classList.add("launcher--dragging");
    const view = viewport();
    const { width, height } = size();
    drag.point = {
      left: clamp(drag.origin.left + dx, EDGE_MARGIN_PX, view.width - width - EDGE_MARGIN_PX),
      top: clamp(drag.origin.top + dy, EDGE_MARGIN_PX, view.height - height - EDGE_MARGIN_PX),
    };
    place(drag.point);
  });

  const drop = (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const { point } = drag;
    drag = null;
    launcher.classList.remove("launcher--dragging");
    if (!point) return; // a plain click: the panel opens as usual
    position = toPosition(point, size(), viewport());
    apply();
    void save();
    if (event.type === "pointerup") {
      // The click that follows this drop must not open the panel. It comes right after
      // pointerup; the timeout makes sure a later click (keyboard) is never swallowed.
      swallowClick = true;
      setTimeout(() => (swallowClick = false), 0);
    }
  };
  launcher.addEventListener("pointerup", drop);
  launcher.addEventListener("pointercancel", drop);

  launcher.addEventListener(
    "click",
    (event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );

  window.addEventListener("resize", apply);

  // Moved in another Instagram tab: follow it here too. (Optional: dragging must never keep the panel from loading.)
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if ((area && area !== "local") || !(storageKey in changes) || drag) return;
    const value = changes[storageKey].newValue;
    position = isPosition(value) ? value : null;
    apply();
  });

  (async () => {
    try {
      const stored = (await chrome.storage.local.get(storageKey))[storageKey];
      if (!drag && isPosition(stored)) {
        position = stored;
        apply();
      }
    } catch {
      // storage unavailable: the launcher keeps its default place
    }
  })();
}
