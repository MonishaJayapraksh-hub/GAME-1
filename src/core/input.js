/**
 * Unified keyboard, mouse, and touch input state tracker.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class InputManager {
    constructor(canvas, handlers = {}) {
      this.canvas = canvas;
      this.handlers = handlers;
      this.keys = new Set();
      this.pointer = {
        x: 0,
        y: 0,
        down: false,
        id: null,
      };

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onKeyUp = this._onKeyUp.bind(this);
      this._onBlur = this._onBlur.bind(this);
      this._onPointerDown = this._onPointerDown.bind(this);
      this._onPointerMove = this._onPointerMove.bind(this);
      this._onPointerUp = this._onPointerUp.bind(this);
      this._onWheel = this._onWheel.bind(this);

      this.attach();
    }

    attach() {
      window.addEventListener("keydown", this._onKeyDown);
      window.addEventListener("keyup", this._onKeyUp);
      window.addEventListener("blur", this._onBlur);
      this.canvas.addEventListener("pointerdown", this._onPointerDown);
      this.canvas.addEventListener("wheel", this._onWheel, { passive: false });
      window.addEventListener("pointermove", this._onPointerMove);
      window.addEventListener("pointerup", this._onPointerUp);
      window.addEventListener("pointercancel", this._onPointerUp);
    }

    destroy() {
      window.removeEventListener("keydown", this._onKeyDown);
      window.removeEventListener("keyup", this._onKeyUp);
      window.removeEventListener("blur", this._onBlur);
      this.canvas.removeEventListener("pointerdown", this._onPointerDown);
      this.canvas.removeEventListener("wheel", this._onWheel);
      window.removeEventListener("pointermove", this._onPointerMove);
      window.removeEventListener("pointerup", this._onPointerUp);
      window.removeEventListener("pointercancel", this._onPointerUp);
    }

    isDown(code) {
      return this.keys.has(code);
    }

    isAnyDown(codes) {
      for (let i = 0; i < codes.length; i += 1) {
        if (this.keys.has(codes[i])) return true;
      }
      return false;
    }

    _onKeyDown(event) {
      const code = event.code;
      if (
        code === "Space" ||
        code === "ArrowUp" ||
        code === "ArrowDown" ||
        code === "ArrowLeft" ||
        code === "ArrowRight"
      ) {
        event.preventDefault();
      }

      const isRepeat = this.keys.has(code);
      this.keys.add(code);

      if (!isRepeat && this.handlers.onKeyPress) {
        this.handlers.onKeyPress(code, event);
      }
    }

    _onKeyUp(event) {
      this.keys.delete(event.code);
    }

    _onBlur() {
      this.keys.clear();
      this.pointer.down = false;
      this.pointer.id = null;
    }

    _updatePointerPos(event) {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = event.clientX - rect.left;
      this.pointer.y = event.clientY - rect.top;
    }

    _onPointerDown(event) {
      this._updatePointerPos(event);
      this.pointer.down = true;
      this.pointer.id = event.pointerId;
      if (this.handlers.onPointerDown) {
        this.handlers.onPointerDown(this.pointer.x, this.pointer.y, event);
      }
    }

    _onPointerMove(event) {
      this._updatePointerPos(event);
      if (this.handlers.onPointerMove) {
        this.handlers.onPointerMove(this.pointer.x, this.pointer.y, event);
      }
    }

    _onPointerUp(event) {
      if (this.pointer.id === event.pointerId || event.type === "pointercancel") {
        this.pointer.down = false;
        this.pointer.id = null;
        if (this.handlers.onPointerUp) {
          this.handlers.onPointerUp(this.pointer.x, this.pointer.y, event);
        }
      }
    }

    _onWheel(event) {
      this._updatePointerPos(event);
      if (this.handlers.onWheel) {
        const handled = this.handlers.onWheel(this.pointer.x, this.pointer.y, event.deltaY, event);
        if (handled) event.preventDefault();
      }
    }
  }

  FM.InputManager = InputManager;
})(window);
