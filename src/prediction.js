import { stepPlayerMovement, terrainHeight } from '../shared/movement.js';

// Render movement immediately. The server still decides all interactions and
// periodically corrects the prediction using the very same collision rules.
export class MovementPrediction {
  constructor() { this.reset(); }
  reset() { this.position = null; this.authority = null; this.commands = []; this.changedAt = 0; this.lastCommand = ''; }
  record(seq, input, now) {
    this.commands.push({ seq, input: { ...input }, now });
    if (this.commands.length > 120) this.commands.shift();
  }
  receive(player, now) {
    if (!player) return;
    const teleported = !this.position || player.respawns !== this.authority?.respawns || player.lifeState !== this.authority?.lifeState || Math.hypot(player.x - this.position.x, player.z - this.position.z) > 4;
    this.authority = { ...player }; this.receivedAt = now;
    const acknowledged = this.commands.filter(c => c.seq <= (player.inputSeq || 0));
    this.acknowledged = acknowledged.at(-1)?.input || this.acknowledged || {};
    this.commands = this.commands.filter(c => c.seq > (player.inputSeq || 0));
    if (teleported) this.position = { ...player };
  }
  update(input, dt, now) {
    if (!this.authority) return null;
    if ((this.authority.lifeState && this.authority.lifeState !== 'active') || this.authority.movementBlocked) {
      // Capture movement belongs to the server; the camera smooths its path.
      this.position = { ...this.authority }; return this.position;
    }
    const signature = `${input.forward || 0},${input.strafe || 0}`;
    if (signature !== this.lastCommand) { this.lastCommand = signature; this.changedAt = now; }
    const movingState = { ...this.position, heldFishId: this.authority.heldFishId, speedBoost: this.authority.speedBoost, lifeState: 'active' };
    this.position = { ...movingState, ...stepPlayerMovement(movingState, input, dt) };
    // Extrapolate the newest confirmed position only a little. Avoid pulling
    // against a fresh key press before its packet can reach the server.
    if (now - this.changedAt > 140 && now - this.receivedAt < 350) {
      let expected = { ...this.authority };
      let ahead = Math.min(.15, (now - this.receivedAt) / 1000 + .025);
      while (ahead > 0) { const step = Math.min(1 / 60, ahead); expected = { ...expected, ...stepPlayerMovement(expected, this.acknowledged, step) }; ahead -= step; }
      const error = Math.hypot(expected.x - this.position.x, expected.z - this.position.z);
      if (error > .10) {
        const blend = 1 - Math.exp(-dt * (error > 1 ? 14 : 4));
        const x = this.position.x + (expected.x - this.position.x) * blend;
        const z = this.position.z + (expected.z - this.position.z) * blend;
        // Never take a correction shortcut through the inside river corner.
        if (Math.abs(x) >= 18.35 || Math.abs(z) <= 2.65) { this.position.x = x; this.position.z = z; }
        this.position.y = terrainHeight(this.position.x, this.position.z);
      }
    }
    return this.position;
  }
}
