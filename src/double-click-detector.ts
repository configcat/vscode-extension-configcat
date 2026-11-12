// VS Code tree views don't expose a double-click event, so we detect two consecutive clicks on the same item.
export class DoubleClickDetector {
  private lastClickedId: string | null = null;
  private lastClickTime = 0;

  constructor(private readonly thresholdMs = 500) {
  }

  isDoubleClick(id: string): boolean {
    const now = Date.now();
    const isDoubleClick = this.lastClickedId === id && now - this.lastClickTime < this.thresholdMs;
    if (isDoubleClick) {
      this.lastClickedId = null;
      this.lastClickTime = 0;
    } else {
      this.lastClickedId = id;
      this.lastClickTime = now;
    }
    return isDoubleClick;
  }
}
