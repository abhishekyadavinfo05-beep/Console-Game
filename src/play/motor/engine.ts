import type { Stage } from '../stage';
import type { Driver } from './physics';

// A combustion pulse train with cylinder-to-cylinder variation and filtered
// road noise. Playback speed follows the simulated crankshaft and gearbox.
export function powertrain(s: Stage, dirt: boolean) {
  let context: AudioContext | undefined;
  let engine: AudioBufferSourceNode, road: AudioBufferSourceNode, filter: BiquadFilterNode;
  let master: GainNode, load: GainNode, tyres: GainNode;
  function start() {
    if (!window.AudioContext || context || localStorage.audio === 'off') return;
    const c = (context = new AudioContext());
    master = c.createGain();
    master.gain.value = 0;
    master.connect(c.destination);
    filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    load = c.createGain();
    tyres = c.createGain();
    load.connect(filter);
    filter.connect(master);
    const rolling = c.createBiquadFilter();
    rolling.type = 'bandpass';
    rolling.frequency.value = dirt ? 790 : 1330;
    rolling.Q.value = 0.75;
    tyres.connect(rolling);
    rolling.connect(master);
    const samples = 48000,
      buf = c.createBuffer(1, samples, samples),
      noise = c.createBuffer(1, samples, samples);
    const a = buf.getChannelData(0),
      b = noise.getChannelData(0);
    const firing = dirt ? 48 : 80;
    for (let j = 0; j < samples; j++) {
      const cycle = (j * firing) / samples,
        k = Math.floor(cycle),
        f = cycle - k;
      const factor = [1, 0.68, 0.83, 0.64, 0.96, 0.72, 0.87, 0.76][k % 8];
      const puff = Math.sin(f * 7.4) * Math.exp(-f * 3.8) + 0.17 * Math.sin(f * 15.3) * Math.exp(-f * 5);
      a[j] = (puff + (Math.random() - 0.5) * 0.19 * Math.exp(-f * 6)) * factor;
      b[j] = Math.random() * 2 - 1;
    }
    function loop(buffer: AudioBuffer, out: AudioNode) {
      const node = c.createBufferSource();
      node.buffer = buffer;
      node.loop = true;
      node.connect(out);
      node.start();
      return node;
    }
    engine = loop(buf, load);
    road = loop(noise, tyres);
  }
  const gesture = () => {
    start();
    if (context?.state === 'suspended') void context.resume().catch(() => {});
  };
  window.addEventListener('pointerup', gesture);
  window.addEventListener('keydown', gesture);
  s.silence = () => {
    if (context) master.gain.setTargetAtTime(0, context.currentTime, 0.015);
  };
  s.cleanup.push(() => {
    window.removeEventListener('pointerup', gesture);
    window.removeEventListener('keydown', gesture);
    if (context) {
      engine.stop();
      road.stop();
      void context.close();
    }
  });
  if (navigator.userActivation?.hasBeenActive) start();
  return (d: Driver) => {
    if (!context) return;
    if (localStorage.audio === 'off' || s.done) {
      s.silence?.();
      return;
    }
    const t = context.currentTime;
    engine.playbackRate.setTargetAtTime(d.rpm / (dirt ? 1440 : 1200), t, 0.05);
    load.gain.setTargetAtTime(0.21 + 0.31 * d.engine, t, 0.07);
    filter.frequency.setTargetAtTime(330 + d.rpm * 0.14 + d.engine * 480, t, 0.05);
    road.playbackRate.setTargetAtTime(0.68 + d.speed * 0.012, t, 0.12);
    tyres.gain.setTargetAtTime(
      Math.min(0.35, d.speed * 0.0026 + Math.abs(d.side) * 0.034 + (d.braking && d.speed > 5 ? 0.084 : 0)),
      t,
      0.05,
    );
    master.gain.setTargetAtTime(0.45, t, 0.035);
  };
}
