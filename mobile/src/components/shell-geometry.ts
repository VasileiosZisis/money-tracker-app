export const addDiameter = 56;
export const addTop = 4;
const railTop = 26;
const notchRadius = 34;
const centerY = addTop + addDiameter / 2;
const joinY = 40;
const joinDX = Math.sqrt(notchRadius ** 2 - (joinY - centerY) ** 2);
const controlDY = 12;
const controlDX = controlDY * (joinY - centerY) / joinDX;

export function fittedNotch(width: number) {
  const x = width / 2;
  const path = `M0 ${railTop} H${x - 55}
    C${x - 43} ${railTop} ${x - joinDX - controlDX} ${joinY - controlDY} ${x - joinDX} ${joinY}
    A${notchRadius} ${notchRadius} 0 0 0 ${x + joinDX} ${joinY}
    C${x + joinDX + controlDX} ${joinY - controlDY} ${x + 43} ${railTop} ${x + 55} ${railTop}
    H${width}`;
  return { edge: path, fill: `${path} V1000 H0 Z`, center: x, centerY, radius: notchRadius };
}

export function settleDrawer(open: boolean, progress: number, velocityX: number, canceled: boolean) {
  "worklet";
  if (canceled) return open;
  if (velocityX > 500) return true;
  if (velocityX < -500) return false;
  return open ? progress > 0.62 : progress >= 0.34;
}

export function drawerEdgeHitSlop(android: boolean) {
  // Start just inside the system Back area on Android. System gestures keep priority.
  return android ? { left: -14, width: 24 } : { left: 0, width: 38 };
}
