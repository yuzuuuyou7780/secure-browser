// 音響設定の型とデフォルト値、プリセット。renderer 側で共有する。

export interface AudioSettings {
  enabled: boolean // 音声処理全体のON/OFF
  preGain: number // 入力ゲイン(音量) 0〜2
  eq: number[] // 10バンドEQ(各 -12〜+12 dB)
  normalize: boolean // 音量均一化(コンプレッサ)
  enhance: boolean // 高音質化(高域シェルフ)
  enhanceAmount: number // 高音質化の強さ dB
  hires: boolean // ハイレゾ化(ハーモニクス・エキサイター)
  hiresAmount: number // ハイレゾ化の強さ 0〜10
  spatial: boolean // 立体音響(ステレオ拡張)
  spatialWidth: number // 拡がり 1.0(原音)〜2.5
  vocalMode: 'off' | 'remove' | 'only' // ボーカル: 除去(カラオケ) / 抽出 / OFF
  preset: string
}

export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]

export const DEFAULT_AUDIO: AudioSettings = {
  enabled: true,
  preGain: 1,
  eq: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  normalize: false,
  enhance: false,
  enhanceAmount: 4,
  hires: false,
  hiresAmount: 5,
  spatial: false,
  spatialWidth: 1.4,
  vocalMode: 'off',
  preset: 'flat'
}

// EQプリセット(10バンド分のdB)
export const EQ_PRESETS: Record<string, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  vocal: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1],
  treble: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6],
  rock: [4, 3, 2, 0, -1, 0, 2, 3, 4, 4],
  podcast: [-4, -3, 0, 3, 4, 4, 3, 1, -1, -2]
}
