class RomiPcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._active = true;
    this.port.onmessage = (event) => {
      if (event && event.data && event.data.type === "stop") {
        this._active = false;
      } else if (event && event.data && event.data.type === "start") {
        this._active = true;
      }
    };
  }

  process(inputs) {
    if (!this._active) {
      return false;
    }

    const input = inputs && inputs[0];
    if (!input || input.length === 0) {
      return true;
    }

    const channel = input[0];
    if (!channel || channel.length === 0) {
      return true;
    }

    const length = channel.length;
    const pcm = new Int16Array(length);
    let sumSquares = 0;

    for (let i = 0; i < length; i += 1) {
      const sample = Math.max(-1, Math.min(1, channel[i]));
      sumSquares += sample * sample;
      pcm[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
    }

    const rms = Math.sqrt(sumSquares / length);

    this.port.postMessage(
      {
        pcmBuffer: pcm.buffer,
        rms,
      },
      [pcm.buffer],
    );

    return true;
  }
}

registerProcessor("romi-pcm-processor", RomiPcmProcessor);
