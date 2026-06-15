import * as electron from 'electron'
import * as http from 'http'
import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import { spawn } from 'child_process'

// ローカルサーバ(Ollama/whisper)への通信は Node 純正 http を使う。
// Electron の main fetch はデフォルトセッション(広告ブロッカー/ヘッダ改変/プロキシ)を
// 経由してしまい、localhost への通信が干渉される/失敗するため。
function httpGetJson(host: string, port: number, p: string, timeoutMs = 8000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host, port, path: p, method: 'GET', timeout: timeoutMs }, (res) => {
      let d = ''
      res.on('data', (c) => (d += c))
      res.on('end', () => {
        try {
          resolve(JSON.parse(d))
        } catch (e) {
          reject(e)
        }
      })
    })
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.end()
  })
}
function httpPostJson(host: string, port: number, p: string, obj: unknown, timeoutMs = 90000): Promise<unknown> {
  const body = Buffer.from(JSON.stringify(obj))
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port,
        path: p,
        method: 'POST',
        timeout: timeoutMs,
        headers: { 'Content-Type': 'application/json', 'Content-Length': body.length }
      },
      (res) => {
        let d = ''
        res.on('data', (c) => (d += c))
        res.on('end', () => {
          try {
            resolve(JSON.parse(d))
          } catch (e) {
            reject(e)
          }
        })
      }
    )
    req.on('error', reject)
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.write(body)
    req.end()
  })
}
function httpPing(host: string, port: number, p = '/', timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request({ host, port, path: p, method: 'GET', timeout: timeoutMs }, (res) => {
      res.resume()
      resolve((res.statusCode || 0) > 0)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
    req.end()
  })
}
// Ollama が落ちていたら自動起動して待つ(要約・分析の自己修復)
let ollamaStarting = false
async function ensureOllama(): Promise<boolean> {
  if (await httpPing('localhost', 11434, '/api/tags', 1500)) return true
  const candidates = [
    'E:\\Ollama\\ollama.exe',
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'Ollama', 'ollama.exe')
  ]
  const exe = candidates.find((p) => fs.existsSync(p))
  if (exe && !ollamaStarting) {
    ollamaStarting = true
    try {
      spawn(exe, ['serve'], {
        windowsHide: true,
        stdio: 'ignore',
        detached: true,
        env: { ...process.env, OLLAMA_MODELS: 'E:\\OllamaModels' }
      })
    } catch {
      /* ignore */
    }
  }
  for (let i = 0; i < 40; i++) {
    if (await httpPing('localhost', 11434, '/api/tags', 1500)) {
      ollamaStarting = false
      return true
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  ollamaStarting = false
  return false
}

// 文字起こしサーバ(whisper.cpp)を「会議中だけ」起動する。常駐させない。
const STT_DIR = 'E:\\whisper\\Release'
const STT_EXE = 'E:\\whisper\\Release\\whisper-server.exe'
// 精度と軽さのバランスで優先順に選ぶ(存在する最初のもの)
const STT_MODELS = [
  'E:\\whisper\\models\\ggml-large-v3-turbo-q5_0.bin',
  'E:\\whisper\\models\\ggml-small.bin',
  'E:\\whisper\\models\\ggml-base.bin',
  'E:\\whisper\\models\\ggml-medium.bin'
]
function pickSttModel(): string | null {
  for (const m of STT_MODELS) {
    if (fs.existsSync(m)) return m
  }
  return null
}
let sttProc: ReturnType<typeof spawn> | null = null
async function startSttServer(): Promise<{ ok: boolean; error?: string }> {
  // 既に応答するなら起動済みとみなす
  if (await httpPing('127.0.0.1', 11435)) return { ok: true }
  try {
    if (!fs.existsSync(STT_EXE)) return { ok: false, error: 'whisper-server.exe が見つかりません' }
    const model = pickSttModel()
    if (!model) return { ok: false, error: 'whisperモデルが見つかりません' }
    // ポート11435を掴んだままの残留プロセスを掃除してから起動。
    // ※必ず taskkill の完了を待ってから新規起動する(待たないと新しいwhisper自身を巻き込んで落とすため)
    await new Promise<void>((res) => {
      try {
        const tk = spawn('taskkill', ['/F', '/IM', 'whisper-server.exe', '/T'], { windowsHide: true })
        tk.on('exit', () => res())
        tk.on('error', () => res())
      } catch {
        res()
      }
    })
    await new Promise((res) => setTimeout(res, 400))
    let spawnErr = ''
    // OpenBLAS のスレッドと whisper の -t スレッドが競合してメモリ破壊→クラッシュするため、
    // OpenBLAS/OMP のスレッドを 1 に固定する(whisper 側 -t で並列する)。
    // stdio:'ignore' で出力パイプの詰まりも防ぐ。
    sttProc = spawn(
      STT_EXE,
      ['-m', model, '--host', '127.0.0.1', '--port', '11435', '-l', 'ja', '-t', '8'],
      {
        cwd: STT_DIR,
        windowsHide: true,
        stdio: 'ignore',
        env: { ...process.env, OPENBLAS_NUM_THREADS: '1', OMP_NUM_THREADS: '1' }
      }
    )
    sttProc.on('error', (err) => {
      spawnErr = String(err)
    })
    sttProc.on('exit', () => {
      sttProc = null
    })
    // ブラウザにCPUを譲るため低優先度に
    try {
      if (sttProc.pid) os.setPriority(sttProc.pid, 10)
    } catch {
      /* best-effort */
    }
    // 起動待ち(モデル読み込み: 数秒〜十数秒)
    for (let i = 0; i < 80; i++) {
      if (await httpPing('127.0.0.1', 11435)) return { ok: true }
      if (!sttProc) return { ok: false, error: 'STTサーバが起動直後に終了しました(' + (spawnErr || '原因不明') + ')' }
      await new Promise((res) => setTimeout(res, 300))
    }
    return { ok: false, error: 'STTサーバの起動がタイムアウトしました' }
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 120) }
  }
}
function stopSttServer(): void {
  try {
    if (sttProc) {
      sttProc.kill()
      sttProc = null
    }
  } catch {
    /* ignore */
  }
}
electron.ipcMain.handle('stt:start', () => startSttServer())
electron.ipcMain.handle('stt:stop', () => {
  stopSttServer()
  return { ok: true }
})


electron.ipcMain.handle('stt:transcribe', async (_e, buf) => {
  try {
    const wav = Buffer.from(buf as ArrayBuffer)
    const boundary = '----sbwhisper' + Date.now()
    const pre = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="chunk.wav"\r\nContent-Type: audio/wav\r\n\r\n`
    )
    const post = Buffer.from(
      `\r\n--${boundary}\r\nContent-Disposition: form-data; name="response_format"\r\n\r\njson\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="temperature"\r\n\r\n0\r\n--${boundary}--\r\n`
    )
    const body = Buffer.concat([pre, wav, post])
    const data: { text?: string } = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: 11435,
          path: '/inference',
          method: 'POST',
          timeout: 60000,
          headers: {
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
            'Content-Length': body.length
          }
        },
        (res) => {
          let d = ''
          res.on('data', (c) => (d += c))
          res.on('end', () => {
            try {
              resolve(JSON.parse(d))
            } catch (e) {
              reject(e)
            }
          })
        }
      )
      req.on('error', reject)
      req.on('timeout', () => req.destroy(new Error('timeout')))
      req.write(body)
      req.end()
    })
    return { ok: true, text: (data.text || '').trim() }
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 120) }
  }
})

function buildAiPrompt(r) {
  const kw = r.topKeywords.slice(0, 10).map((k) => k.word).join('、')
  const cats = r.categories.map((c) => `${c.cat}(${c.count})`).join('、')
  const hosts = r.topHosts.slice(0, 6).map((h) => h.host).join('、')
  return [
    'あなたはユーザーのWeb閲覧傾向を分析するアシスタントです。',
    '以下のデータから、ユーザーの興味の傾向と、関連して興味を持ちそうなテーマのおすすめを、',
    '日本語で親しみやすく4〜6文でまとめてください。箇条書きは使わず自然な文章で。',
    '',
    `よく見るカテゴリ: ${cats || 'なし'}`,
    `関心キーワード: ${kw || 'なし'}`,
    `よく見るサイト: ${hosts || 'なし'}`,
    `既存の所見: ${r.tendencies.join(' ')}`
  ].join('\n')
}
// 利用するモデルを選ぶ。低スペック機でも実用的なよう軽量モデル(3b/1b)を優先する。
function pickModel(models) {
  if (!models || !models.length) return undefined
  const by = (re) => models.find((m) => re.test(m.name))?.name
  return by(/[:-]3b/i) || by(/[:-]1\.?5b/i) || by(/[:-]1b/i) || by(/[:-]7b/i) || models[0].name
}
// 要約モデルをバックグラウンドで事前ロードして保持(初回要約の待ち/失敗を防ぐ)
async function warmupOllama(): Promise<void> {
  try {
    const tagData = (await httpGetJson('localhost', 11434, '/api/tags').catch(() => null)) as {
      models?: { name: string }[]
    } | null
    const model = pickModel(tagData?.models)
    if (!model) return
    await httpPostJson(
      'localhost',
      11434,
      '/api/generate',
      { model, prompt: 'hi', stream: false, keep_alive: '30m', options: { num_gpu: 0, num_predict: 1 } },
      60000
    ).catch(() => null)
  } catch {
    /* Ollama 未起動など */
  }
}
electron.ipcMain.handle('ai:insight', async (_e, report) => {
  try {
    const tagData = (await httpGetJson('localhost', 11434, '/api/tags').catch(() => null)) as {
      models?: { name: string }[]
    } | null
    if (!tagData) return { ok: false }
    const model = pickModel(tagData.models)
    if (!model) return { ok: false }
    const data = (await httpPostJson(
      'localhost',
      11434,
      '/api/generate',
      { model, prompt: buildAiPrompt(report), stream: false, keep_alive: '30m', options: { num_gpu: 0 } },
      60000
    ).catch(() => null)) as { response?: string } | null
    if (!data) return { ok: false }
    return { ok: true, text: (data.response || '').trim() }
  } catch {
    return { ok: false }
  }
})
electron.ipcMain.handle('ai:summarize', async (_e, payload) => {
  try {
    // Ollama の起動直後など一時的失敗に備え 1 回だけ再試行
    let tagData: { models?: { name: string }[] } | null = null
    for (let attempt = 0; attempt < 2; attempt++) {
      tagData = (await httpGetJson('localhost', 11434, '/api/tags').catch(() => null)) as {
        models?: { name: string }[]
      } | null
      if (tagData) break
      await new Promise((res) => setTimeout(res, 600))
    }
    if (!tagData) return { ok: false }
    const model = pickModel(tagData.models)
    if (!model) return { ok: false }
    const isTranscript = payload.kind === 'transcript'
    const text = (payload.text || '').slice(0, 14e3)
    const prompt = isTranscript
      ? `以下は動画の字幕(文字起こし)です。日本語で詳しく要約してください。\n` +
        `【概要】3〜4文で全体像。\n【要点】具体的な箇条書きで6〜10個(数字・固有名詞は省略しない)。\n` +
        `【見どころ/結論】2〜3文。\n動画タイトル: ${payload.title || ''}\n---字幕---\n${text}\n---`
      : `次のWebページを日本語で詳しく要約してください。\n` +
        `【概要】3〜4文で全体像。\n【要点】具体的な箇条書きで6〜10個(重要な数字・固有名詞を含める)。\n` +
        `【キーワード】重要語を5個。\nタイトル: ${payload.title || ''}\n---\n${text}\n---`
    // num_gpu:0=CPU強制 / keep_alive=モデルを保持(コールド起動による失敗・遅延を防ぐ) / num_predict=出力長確保
    const data = (await httpPostJson(
      'localhost',
      11434,
      '/api/generate',
      { model, prompt, stream: false, keep_alive: '30m', options: { num_gpu: 0, num_predict: 700 } },
      120000
    ).catch(() => null)) as { response?: string } | null
    if (!data) return { ok: false }
    return { ok: true, text: (data.response || '').trim() }
  } catch {
    return { ok: false }
  }
})