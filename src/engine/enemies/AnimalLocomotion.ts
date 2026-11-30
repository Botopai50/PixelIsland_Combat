/** The body steers. A delayed sprite can slow a turn, but never steer it. */
export function steerAnimalLocomotion(
  velocity: { x: number; z: number }, desiredYaw: number, bodyYaw: number, spriteYaw = bodyYaw,
) {
  const alignment = Math.min(Math.cos(desiredYaw - bodyYaw), Math.cos(bodyYaw - spriteYaw));
  const forwardScale = Math.max(0, Math.min(1, (alignment - .35) / .5));
  const speed = Math.hypot(velocity.x, velocity.z) * forwardScale;
  velocity.x = Math.sin(bodyYaw) * speed;
  velocity.z = Math.cos(bodyYaw) * speed;
}
