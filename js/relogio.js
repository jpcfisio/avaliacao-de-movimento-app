// Relógio com a mesma interface de um <video> (currentTime, play, pause, playbackRate, eventos), para
// tocar só o esqueleto quando o vídeo não está guardado (exemplo ou backup sem vídeos).
export class Relogio extends EventTarget {
  constructor(R) {
    super();
    this.videoWidth = R.w; this.videoHeight = R.h;
    this.duration = Math.max(0, (R.n - 1) * R.passo + (R.desloc || 0));
    this._t = 0; this._base = 0; this._vel = 1; this.paused = true; this.ended = false;
  }
  _avanca() {
    if (this.paused) return;
    const agora = performance.now();
    this._t += (agora - this._base) / 1000 * this._vel; this._base = agora;
    if (this._t >= this.duration) { this._t = this.duration; this.paused = true; this.ended = true; this.dispatchEvent(new Event("pause")); this.dispatchEvent(new Event("ended")); }
  }
  get currentTime() { this._avanca(); return this._t; }
  set currentTime(t) { this._t = Math.max(0, Math.min(this.duration, Number(t) || 0)); this._base = performance.now(); this.ended = false; this.dispatchEvent(new Event("seeked")); }
  get playbackRate() { return this._vel; }
  set playbackRate(r) { this._avanca(); this._vel = r; }
  play() { if (this._t >= this.duration) this._t = 0; this.ended = false; this.paused = false; this._base = performance.now(); this.dispatchEvent(new Event("play")); return Promise.resolve(); }
  pause() { if (this.paused) return; this._avanca(); this.paused = true; this.dispatchEvent(new Event("pause")); }
}
