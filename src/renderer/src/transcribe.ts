// リアルタイム文字起こし。システム音声(ループバック)を取り込み、16kHzモノに変換して
// 一定長(既定6秒)ごとに WAV にまとめ、ローカルの whisper.cpp サーバ(/inference)へ送って
// テキストを得る。Zoom(デスクトップ)/Meet/Teams いずれもシステム音声を拾う方式で対応。

const TARGET_SR = 16000
const CHUNK_SEC = 5 // 1チャンクの長さ(短いほど交互発話に強い)
const OVERLAP_SEC = 0.25 // 隣接チャンクの重なり(境界の単語落ち防止)
const MAX_QUEUE = 6 // 未処理チャンクの上限(これを超えたら最古を間引いて遅延を抑える)

export interface TranscribeHandlers {
  onText: (text: string) => void
  onStatus: (s: 'listening' | 'transcribing' | 'error' | 'stopped', detail?: string) => void
}

export type SttSource = 'system' | 'both' | 'mic'

export class Transcriber {
  private streams: MediaStream[] = []
  private ac: AudioContext | null = null
  private proc: ScriptProcessorNode | null = null
  private buf: Float32Array[] = []
  private bufLen = 0
  private srcRate = 48000
  private running = false
  private busy = false
  private queue: Blob[] = []
  private h: TranscribeHandlers

  constructor(h: TranscribeHandlers) {
    this.h = h
  }

  async start(source: SttSource = 'system'): Promise<void> {
    if (this.running) return
    try {
      // 会議中だけ STT サーバを起動(常駐させない)。モデル読み込みに数秒かかる。
      this.h.onStatus('transcribing', 'エンジン起動中…')
      const srv = await window.api.sttServerStart()
      if (!srv.ok) {
        this.h.onStatus('error', srv.error || 'STTサーバを起動できませんでした')
        return
      }
      this.streams = []
      // システム音声(相手の声): getDisplayMedia の loopback
      if (source !== 'mic') {
        const sys = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
        sys.getVideoTracks().forEach((t) => t.stop())
        if (sys.getAudioTracks().length > 0) this.streams.push(sys)
        else if (source === 'system') {
          this.h.onStatus('error', 'システム音声を取得できませんでした')
          this.stop()
          return
        }
      }
      // 自分の声: マイク(エコー抑制ON)
      if (source !== 'system') {
        try {
          const mic = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          })
          this.streams.push(mic)
        } catch {
          if (source === 'mic') {
            this.h.onStatus('error', 'マイクを取得できませんでした')
            this.stop()
            return
          }
        }
      }
      if (this.streams.length === 0) {
        this.h.onStatus('error', '音声ソースを取得できませんでした')
        this.stop()
        return
      }
      this.ac = new AudioContext()
      this.srcRate = this.ac.sampleRate
      // 複数ソースをミキサー(GainNode)で合成
      const mixer = this.ac.createGain()
      for (const st of this.streams) {
        this.ac.createMediaStreamSource(st).connect(mixer)
      }
      this.proc = this.ac.createScriptProcessor(4096, 1, 1)
      // 出力に echo を出さないよう gain 0 を経由して destination に繋ぐ(ノードを動かすため)
      const mute = this.ac.createGain()
      mute.gain.value = 0
      mixer.connect(this.proc)
      this.proc.connect(mute)
      mute.connect(this.ac.destination)
      this.proc.onaudioprocess = (e): void => {
        const ch = e.inputBuffer.getChannelData(0)
        this.buf.push(new Float32Array(ch))
        this.bufLen += ch.length
        if (this.bufLen >= this.srcRate * CHUNK_SEC) this.flush()
      }
      this.running = true
      this.h.onStatus('listening')
    } catch (err) {
      this.h.onStatus('error', String(err).slice(0, 120))
      this.stop()
    }
  }

  stop(): void {
    this.running = false
    // 会議終了: STTサーバも停止(常駐させない)
    try {
      window.api.sttServerStop()
    } catch {
      /* ignore */
    }
    try {
      if (this.proc) this.proc.onaudioprocess = null
      this.proc?.disconnect()
    } catch {
      /* ignore */
    }
    try {
      this.ac?.close()
    } catch {
      /* ignore */
    }
    this.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()))
    this.proc = null
    this.ac = null
    this.streams = []
    this.buf = []
    this.bufLen = 0
    this.queue = []
    this.h.onStatus('stopped')
  }

  private flush(): void {
    if (this.bufLen === 0) return
    // 連結
    const merged = new Float32Array(this.bufLen)
    let o = 0
    for (const b of this.buf) {
      merged.set(b, o)
      o += b.length
    }
    // 次チャンクへ OVERLAP_SEC 分の末尾を持ち越す(境界の単語落ちを防ぐ)
    const overlap = Math.min(merged.length, Math.floor(this.srcRate * OVERLAP_SEC))
    const tail = merged.slice(merged.length - overlap)
    this.buf = overlap > 0 ? [tail] : []
    this.bufLen = overlap

    const ds = downsample(merged, this.srcRate, TARGET_SR)
    // 無音っぽいチャンクは送らない(RMS閾値)
    if (rms(ds) < 0.004) return
    const wav = encodeWav(ds, TARGET_SR)
    // 捨てずにキューへ。溜まり過ぎたら最古を間引いて遅延を抑える(会話は飛ばさない方針)
    this.queue.push(wav)
    while (this.queue.length > MAX_QUEUE) this.queue.shift()
    void this.pump()
  }

  // キューを1件ずつ順番に処理(追いつかない時も取りこぼさない)
  private async pump(): Promise<void> {
    if (this.busy) return
    const wav = this.queue.shift()
    if (!wav) return
    this.busy = true
    this.h.onStatus('transcribing', this.queue.length ? `処理待ち ${this.queue.length}` : undefined)
    try {
      // メインプロセス経由で送る(レンダラー直 fetch は CORS で弾かれるため)
      const ab = await wav.arrayBuffer()
      const res = await window.api.sttTranscribe(ab)
      if (res.ok) {
        const text = (res.text || '').trim()
        if (text) this.h.onText(text)
      } else {
        this.h.onStatus('error', res.error || 'STTサーバ未起動?')
      }
    } catch (e) {
      this.h.onStatus('error', 'STT送信エラー')
    } finally {
      this.busy = false
      if (this.running && this.queue.length === 0) this.h.onStatus('listening')
      // 残っていれば続けて処理
      if (this.queue.length) void this.pump()
    }
  }
}

function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (to >= from) return input
  const ratio = from / to
  const outLen = Math.floor(input.length / ratio)
  const out = new Float32Array(outLen)
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.floor((i + 1) * ratio)
    let sum = 0
    let n = 0
    for (let j = start; j < end && j < input.length; j++) {
      sum += input[j]
      n++
    }
    out[i] = n ? sum / n : 0
  }
  return out
}

function rms(a: Float32Array): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * a[i]
  return Math.sqrt(s / Math.max(1, a.length))
}

function encodeWav(samples: Float32Array, sr: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buf)
  const w = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i))
  }
  w(0, 'RIFF')
  v.setUint32(4, 36 + samples.length * 2, true)
  w(8, 'WAVE')
  w(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, sr, true)
  v.setUint32(28, sr * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  w(36, 'data')
  v.setUint32(40, samples.length * 2, true)
  let off = 44
  for (let i = 0; i < samples.length; i++) {
    let s = Math.max(-1, Math.min(1, samples[i]))
    v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    off += 2
  }
  return new Blob([buf], { type: 'audio/wav' })
}
