import { AudioSettings, EQ_FREQS, EQ_PRESETS } from './audio-settings'

interface AudioTab {
  id: string
  title: string
  url: string
}

interface Props {
  settings: AudioSettings
  onChange: (s: AudioSettings) => void
  speed: number
  onSpeed: (v: number) => void
  onClose: () => void
  // 任意: タブ別の音量/再生中(旧オーブ機能をこのパネルに統合)
  tabs?: AudioTab[]
  activeId?: string
  playingTabs?: Record<string, boolean>
  tabVol?: Record<string, number>
  tabMuted?: Record<string, boolean>
  setTabVolume?: (id: string, v: number) => void
  toggleMute?: (id: string) => void
  setActiveId?: (id: string) => void
}

function freqLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

export default function AudioPanel({
  settings,
  onChange,
  speed,
  onSpeed,
  onClose,
  tabs,
  activeId,
  playingTabs = {},
  tabVol = {},
  tabMuted = {},
  setTabVolume,
  toggleMute,
  setActiveId
}: Props): JSX.Element {
  const set = (patch: Partial<AudioSettings>): void => onChange({ ...settings, ...patch })

  const setBand = (i: number, v: number): void => {
    const eq = settings.eq.slice()
    eq[i] = v
    set({ eq, preset: 'custom' })
  }

  const applyPreset = (name: string): void => {
    const eq = EQ_PRESETS[name]
    if (eq) set({ eq: eq.slice(), preset: name })
  }

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

  return (
    <div className="audio-panel">
      <div className="ap-head">
        <span>🎧 オーディオ / 動画</span>
        <button onClick={onClose} className="ap-close">
          ×
        </button>
      </div>

      <label className="ap-row ap-master">
        <input
          type="checkbox"
          checked={settings.enabled}
          onChange={(e) => set({ enabled: e.target.checked })}
        />
        音声処理を有効化
      </label>

      {/* タブ別 音量 / 再生中(旧オーブ) */}
      {tabs && tabs.length > 0 && setTabVolume && toggleMute && (
        <div className="ap-section">
          <div className="ap-label">
            再生中・タブ別音量（{tabs.filter((t) => playingTabs[t.id] && !tabMuted[t.id]).length}件 再生中）
          </div>
          <div className="au-mixer ap-mixer">
            {tabs.map((t) => {
              const v = tabMuted[t.id] ? 0 : tabVol[t.id] ?? 1
              const audible = playingTabs[t.id] && !tabMuted[t.id]
              return (
                <div
                  key={t.id}
                  className={'au-mrow' + (t.id === activeId ? ' cur' : '') + (audible ? '' : ' silent')}
                >
                  <span className="au-eq">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span
                    className="au-nm"
                    title={t.title}
                    onClick={() => setActiveId && setActiveId(t.id)}
                  >
                    {t.title || hostOf(t.url)}
                  </span>
                  <span className="au-rmute" onClick={() => toggleMute(t.id)}>
                    {v === 0 ? '🔇' : '🔊'}
                  </span>
                  <input
                    className="au-mb"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={v}
                    onChange={(e) => setTabVolume(t.id, parseFloat(e.target.value))}
                  />
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 倍速 */}
      <div className="ap-section">
        <div className="ap-label">再生速度: {speed}×</div>
        <div className="ap-speeds">
          {SPEEDS.map((s) => (
            <button
              key={s}
              className={'ap-chip' + (s === speed ? ' on' : '')}
              onClick={() => onSpeed(s)}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>

      {/* 音量 */}
      <div className="ap-section">
        <div className="ap-label">音量(ゲイン): {Math.round(settings.preGain * 100)}%</div>
        <input
          type="range"
          min={0}
          max={2}
          step={0.05}
          value={settings.preGain}
          onChange={(e) => set({ preGain: parseFloat(e.target.value) })}
        />
      </div>

      {/* イコライザ */}
      <div className="ap-section">
        <div className="ap-label">イコライザ</div>
        <div className="ap-presets">
          {Object.keys(EQ_PRESETS).map((p) => (
            <button
              key={p}
              className={'ap-chip' + (settings.preset === p ? ' on' : '')}
              onClick={() => applyPreset(p)}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="ap-eq">
          {EQ_FREQS.map((f, i) => (
            <div key={f} className="ap-band">
              <input
                className="ap-vslider"
                type="range"
                min={-12}
                max={12}
                step={1}
                value={settings.eq[i]}
                onChange={(e) => setBand(i, parseInt(e.target.value))}
              />
              <span className="ap-bandval">{settings.eq[i] > 0 ? '+' + settings.eq[i] : settings.eq[i]}</span>
              <span className="ap-bandfreq">{freqLabel(f)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* ボーカル(カラオケ/抽出) */}
      <div className="ap-section">
        <div className="ap-label">ボーカル</div>
        <div className="ap-presets">
          {(
            [
              ['off', 'OFF'],
              ['remove', '🎤 除去(カラオケ)'],
              ['only', '🎙 ボーカルのみ']
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              className={'ap-chip' + (settings.vocalMode === v ? ' on' : '')}
              onClick={() => set({ vocalMode: v })}
            >
              {label}
            </button>
          ))}
        </div>
        {settings.vocalMode !== 'off' && (
          <div className="ap-note">※ センター定位の音を処理する簡易方式。曲により効果が変わります</div>
        )}
      </div>

      {/* 音量均一化 */}
      <label className="ap-row">
        <input
          type="checkbox"
          checked={settings.normalize}
          onChange={(e) => set({ normalize: e.target.checked })}
        />
        音量均一化(動画ごとの音量差をならす)
      </label>

      {/* 高音質化 */}
      <label className="ap-row">
        <input
          type="checkbox"
          checked={settings.enhance}
          onChange={(e) => set({ enhance: e.target.checked })}
        />
        高音質化(高域の明瞭さUP)
      </label>
      {settings.enhance && (
        <div className="ap-section">
          <div className="ap-label">強さ: +{settings.enhanceAmount}dB</div>
          <input
            type="range"
            min={0}
            max={12}
            step={1}
            value={settings.enhanceAmount}
            onChange={(e) => set({ enhanceAmount: parseInt(e.target.value) })}
          />
        </div>
      )}

      {/* ハイレゾ化 */}
      <label className="ap-row">
        <input
          type="checkbox"
          checked={settings.hires}
          onChange={(e) => set({ hires: e.target.checked })}
        />
        ハイレゾ化(倍音で解像感・空気感UP)
      </label>
      {settings.hires && (
        <div className="ap-section">
          <div className="ap-label">強さ: {settings.hiresAmount}</div>
          <input
            type="range"
            min={0}
            max={10}
            step={1}
            value={settings.hiresAmount}
            onChange={(e) => set({ hiresAmount: parseInt(e.target.value) })}
          />
        </div>
      )}

      {/* 立体音響 */}
      <label className="ap-row">
        <input
          type="checkbox"
          checked={settings.spatial}
          onChange={(e) => set({ spatial: e.target.checked })}
        />
        立体音響(ステレオ拡張)
      </label>
      {settings.spatial && (
        <div className="ap-section">
          <div className="ap-label">拡がり: {settings.spatialWidth.toFixed(1)}×</div>
          <input
            type="range"
            min={1}
            max={2.5}
            step={0.1}
            value={settings.spatialWidth}
            onChange={(e) => set({ spatialWidth: parseFloat(e.target.value) })}
          />
        </div>
      )}

      <div className="ap-note">設定は自動保存されます</div>
    </div>
  )
}
