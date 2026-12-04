// Alert sounds, made with Web Audio: no sound files to ship or load.
// Quiet, short and soft-edged, in the spirit of a starship console. Original tones, not copies of any show's sound effects.
// window.fleetSound.play(name, volume 0-100) plays one; window.fleetSound.render(name, volume) returns the samples (for the test).
(() => {
  // A sound: notes [start s, frequency Hz, length s, wave, level 0-1, glide-to Hz, vibrato Hz], a tone filter (Hz) and an echo.
  const SOUNDS = {
    // three soft panel blips, like a console acknowledging a request
    console: { cut: 2600, echo: [.11, .18], notes: [
      [0, 1318.5, .075, 'triangle', .8], [.1, 987.8, .075, 'triangle', .7], [.2, 1318.5, .11, 'triangle', .85]] },
    // an incoming hail: a gentle rising whistle that settles
    hail: { cut: 3200, echo: [.16, .22], notes: [
      [0, 784, .2, 'sine', .7, 1046.5, 5], [.19, 1046.5, .2, 'sine', .7, 1174.7, 5], [.38, 1174.7, .42, 'sine', .65, 0, 5]] },
    // a sensor ping out in space, with its echo coming back
    sensor: { cut: 2200, echo: [.24, .32], notes: [
      [0, 1174.7, .9, 'sine', .8], [0, 2349.3, .25, 'sine', .12]] },
  };
  const NAMES = Object.keys(SOUNDS);
  const length = name => Math.max(...SOUNDS[name].notes.map(n => n[0] + n[2])) + 1.4;

  function schedule(ctx, name, volume, t0) {
    const S = SOUNDS[name] || SOUNDS.console;
    const master = ctx.createGain(), tone = ctx.createBiquadFilter(), out = ctx.createGain();
    master.gain.value = Math.max(0, Math.min(100, Number(volume) || 0)) / 100 * .32;
    tone.type = 'lowpass'; tone.frequency.value = S.cut; tone.Q.value = .5;
    master.connect(tone); tone.connect(out); out.connect(ctx.destination);
    // a short echo gives it a bit of room instead of a dry beep
    const [time, back] = S.echo, d = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain();
    d.delayTime.value = time; fb.gain.value = back; wet.gain.value = .45;
    tone.connect(d); d.connect(fb); fb.connect(d); d.connect(wet); wet.connect(out);
    for (const [at, f, len, type, lvl, to, vib] of S.notes) {
      const o = ctx.createOscillator(), g = ctx.createGain(), s = t0 + at;
      o.type = type; o.frequency.setValueAtTime(f, s);
      if (to) o.frequency.exponentialRampToValueAtTime(to, s + len * .9);
      if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vib; lg.gain.value = f * .006; l.connect(lg); lg.connect(o.frequency); l.start(s); l.stop(s + len + .4); }
      // soft attack and a smooth fade: nothing sharp
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(lvl, s + Math.min(.03, len / 3));
      g.gain.setTargetAtTime(0, s + len * .45, len / 3.5);
      o.connect(g); g.connect(master);
      o.start(s); o.stop(s + len + .5);
    }
  }

  let shared = null;
  function play(name, volume) {
    if (!NAMES.includes(name) || !(Number(volume) > 0)) return false;
    try {
      shared = shared || new AudioContext();
      if (shared.state === 'suspended') shared.resume();
      schedule(shared, name, volume, shared.currentTime + .03);
      return true;
    } catch (e) { return false; }
  }
  async function render(name, volume) {
    const rate = 44100, ctx = new OfflineAudioContext(1, Math.ceil(rate * length(name)), rate);
    schedule(ctx, name, volume, 0);
    return (await ctx.startRendering()).getChannelData(0);
  }
  window.fleetSound = { play, render, names: NAMES };
})();
