export class Input {
  readonly keys = new Set<string>();
  mouseX = 160;
  mouseY = 90;
  mouseDown = false;
  mouseClicked = false;
  loadoutLatch = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("mousemove", this.onMouseMove);
    canvas.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  axis(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y += 1;
    if (x !== 0 && y !== 0) {
      const inv = Math.SQRT1_2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  consumeClick(): boolean {
    const clicked = this.mouseClicked;
    this.mouseClicked = false;
    return clicked;
  }

  slotHeld(slot: number): boolean {
    return this.keys.has(`Digit${slot}`) || this.keys.has(`Numpad${slot}`);
  }

  skipPressed(): boolean {
    return this.keys.has("Space") || this.keys.has("Enter") || this.keys.has("Escape");
  }

  consumeLoadoutToggle(): boolean {
    const pressed = this.keys.has("KeyI") || this.keys.has("Tab");
    if (pressed && !this.loadoutLatch) {
      this.loadoutLatch = true;
      return true;
    }
    if (!pressed) this.loadoutLatch = false;
    return false;
  }

  canvasPoint(): { x: number; y: number } {
    return { x: this.mouseX, y: this.mouseY };
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    this.keys.add(event.code);
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
      event.preventDefault();
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private onMouseMove = (event: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    this.mouseX = (event.clientX - rect.left) * scaleX;
    this.mouseY = (event.clientY - rect.top) * scaleY;
  };

  private onMouseDown = (event: MouseEvent): void => {
    if (event.button !== 0) return;
    this.mouseDown = true;
    this.mouseClicked = true;
    this.onMouseMove(event);
  };

  private onMouseUp = (): void => {
    this.mouseDown = false;
  };
}
