<template>
  <div class="vbs-page" ref="pageRef" @pointerdown.once="enterImmersive">
    <!-- 主页：建房 / 进房 / 单人练习 -->
    <div v-if="screen === 'home'" class="vbs-panel">
      <div class="vbs-logo">🏎️</div>
      <div class="vbs-title">{{ $t('viceBay') }}</div>
      <p class="vbs-howto">{{ $t('vbsHowTo') }}</p>
      <el-button v-if="dmFriendId" type="primary" size="large" class="home-btn" :loading="busy" @click="doInviteFriend">
        {{ $t('vbsInviteFriend') }}
      </el-button>
      <el-button type="primary" size="large" class="home-btn" :loading="busy" @click="doCreate">
        {{ $t('raceCreateRoom') }}
      </el-button>
      <div class="join-row">
        <el-input v-model="joinCode" :placeholder="$t('raceEnterCode')" maxlength="6" clearable
                  @keyup.enter="doJoin" />
        <el-button size="large" :loading="busy" @click="doJoin">{{ $t('raceJoinRoom') }}</el-button>
      </div>
      <el-button size="large" class="home-btn" @click="startPractice">{{ $t('racePractice') }}</el-button>
      <el-button size="large" class="home-btn" @click="toggleFs">⛶ {{ $t('vbsFullscreen') }}</el-button>
      <p class="vbs-desc">{{ $t('vbsPracticeDesc') }}</p>
      <button class="panel-exit" type="button" @click="exitGame" aria-label="close">✕</button>
    </div>

    <!-- 结算：排名 -->
    <div v-else-if="screen === 'results'" class="vbs-panel">
      <h2>{{ $t('raceRanking') }}</h2>
      <div v-for="(p, i) in results" :key="p.userId" class="result-row">
        <span class="result-rank">{{ i + 1 }}</span>
        <el-avatar :size="40" :src="p.avatar || undefined" :style="{ background: colorOf(p.userId) }">
          {{ (p.name || p.email || '?').charAt(0).toUpperCase() }}
        </el-avatar>
        <div class="player-info">
          <div class="player-name">{{ p.name }}<span v-if="p.userId === myId"> ({{ $t('raceYou') }})</span><span v-if="p.userId === flyKingId" class="fly-king">👑 {{ $t('vbsFlyKing') }}</span></div>
          <div class="player-sub">{{ fmtResult(p) }}</div>
        </div>
        <span class="result-score">{{ Math.floor(p.distance) }}m</span>
      </div>
      <el-button type="primary" size="large" class="home-btn" @click="playAgain">
        {{ $t('racePlayAgain') }}
      </el-button>
      <el-button size="large" class="home-btn" @click="backHome">{{ $t('raceBack') }}</el-button>
    </div>

    <!-- 大厅 + 比赛共用同一块游戏画面：大厅时在游戏标题屏上选天气涂装，比赛时全屏 -->
    <div v-else class="vbs-stage">
      <div v-if="screen === 'lobby'" class="lobby-bar">
        <div class="lobby-main">
          <div class="room-code-label">{{ $t('raceRoomCode') }} <span class="room-code">{{ roomCode }}</span></div>
          <div class="player-chips">
            <span v-for="p in players" :key="p.userId" class="player-chip">
              <span class="chip-dot" :style="{ background: colorOf(p.userId) }"></span>
              {{ p.name }}<span v-if="p.userId === myId"> ({{ $t('raceYou') }})</span>
              <el-tag v-if="p.userId === room?.hostUserId" type="warning" size="small">{{ $t('raceHost') }}</el-tag>
            </span>
          </div>
          <p v-if="players.length < 2" class="vbs-desc">{{ $t('raceWaitingPlayers') }}</p>
          <p v-else-if="!isHost" class="vbs-desc">{{ $t('raceWaitingHost') }}</p>
        </div>
        <div class="lobby-actions">
          <el-button size="large" @click="toggleFs">⛶ {{ $t('vbsFullscreen') }}</el-button>
          <el-button size="large" @click="copyInvite">{{ $t('raceCopyInvite') }}</el-button>
          <el-button v-if="isHost" type="primary" size="large" :loading="busy" @click="doStart">
            {{ $t('raceStart') }}
          </el-button>
          <el-button link @click="doLeave">{{ $t('raceLeave') }}</el-button>
        </div>
      </div>

      <div class="game-wrap">
        <iframe ref="iframeRef" class="game-frame" :src="GAME_URL"
                :title="$t('viceBay')" allow="autoplay; fullscreen" @load="onGameLoad" />

        <template v-if="screen === 'race'">
          <button class="hud-exit" type="button" @click="exitGame" aria-label="close">✕</button>
          <button class="hud-fs" type="button" @click="toggleFs" aria-label="fullscreen">⛶</button>
          <div class="hud-timer">{{ fmtClock }}<span class="hud-sub">{{ Math.floor(me.distance) }}m · {{ meKmh }} km/h · ✈️ {{ meAlt }}m</span></div>
          <div v-if="showRotateHint" class="rotate-hint" @click="showRotateHint = false">横过来玩更爽</div>
          <div class="race-progress">
            <div class="progress-track">
              <div class="progress-fill" :style="{ width: pct(me.distance) + '%' }" />
              <div v-for="p in standings" :key="p.userId" class="progress-dot"
                   :style="{ left: pct(p.distance) + '%', background: colorOf(p.userId) }"
                   :title="p.name" />
              <div class="progress-flag">🏁</div>
              <div class="me-bubble" :style="{ left: pct(me.distance) + '%' }">我</div>
            </div>
            <div class="standing-chips">
              <span v-for="p in standings" :key="p.userId" class="standing-chip">
                <span class="chip-dot" :style="{ background: colorOf(p.userId) }"></span>
                {{ p.name }} {{ Math.floor(p.distance) }}m · ✈️{{ altOf(p.score) }}m<span v-if="p.finished"> 🏁</span>
              </span>
            </div>
          </div>
          <div v-if="countdown > 0" class="countdown">{{ countdown }}</div>
          <div v-if="me.finished" class="finish-tip">{{ $t('raceFinished') }} {{ $t('vbsWaitOthers') }}</div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useUserStore } from '@/store/user.js'
import { createVrace, joinVrace, getVraceRoom, startVrace, updateVraceProgress, leaveVrace } from '@/request/vrace.js'
import { sendMessage } from '@/request/dm.js'

// —— 玩法：distance = 先跑满 3000 米冲线；timed = 限时 90 秒比谁跑得远 ——
const MODE = 'distance'
const TRACK = MODE === 'distance' ? 3000 : 100000
// 游戏本体放在 loc.cc（GitHub Pages，比邮箱域名快），跨域用 postMessage 桥读速度/高度、发开跑指令
const GAME_URL = 'https://yeqixuan.loc.cc/'
const GAME_ORIGIN = 'https://yeqixuan.loc.cc'
const TIME_LIMIT_MS = 90000
const COLORS = ['#ff5a5a', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#ec4899']

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const screen = ref('home') // home | lobby | race | results
const busy = ref(false)
const joinCode = ref('')
const roomCode = ref('')
const room = ref(null)
const players = ref([])
const trackLength = ref(TRACK)
const countdown = ref(0)
const iframeRef = ref(null)
const pageRef = ref(null)
const isFs = ref(false)
const results = ref([])
const practiceMode = ref(false)
const elapsedMs = ref(0)
const meKmh = ref(0)
const meAlt = ref(0)
const showRotateHint = ref(false)

const myId = computed(() => userStore.user?.userId || 0)
const myName = computed(() => userStore.user?.name || (userStore.user?.email || '').split('@')[0] || '我')
const isHost = computed(() => !!room.value && room.value.hostUserId === myId.value)
// 私信里点 + 进来的：route.query.dm 是好友的 userId，主页会多一个“邀请好友一起跑”
const dmFriendId = computed(() => Number(route.query.dm) || 0)
const runners = ref([])
const standings = computed(() => {
  const list = runners.value.map(r => ({
    userId: r.userId, name: r.name, email: r.email || '', avatar: r.avatar || '',
    distance: r.distance, score: r.score, finished: r.finished, finishMs: r.finishMs
  }))
  return list.sort((a, b) => b.distance - a.distance)
})
const me = computed(() => runners.value.find(r => r.userId === myId.value)
  || { userId: myId.value, name: myName.value, distance: 0, score: 0, finished: false })
// 顶上计时胶囊：distance 模式显示已用时间，timed 模式显示剩余时间；冲线后停在完赛用时上
const fmtClock = computed(() => {
  const ms = (me.value.finished && me.value.finishMs != null)
    ? me.value.finishMs
    : (MODE === 'timed' ? Math.max(0, TIME_LIMIT_MS - elapsedMs.value) : elapsedMs.value)
  const s = Math.floor(ms / 1000)
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
})

let raceStartClient = 0
let goAt = 0
let firstFinishAt = 0
let lobbyTimer = null
let roomTimer = null
let progressTimer = null
let countdownTimer = null
let tickTimer = null
let goTimer = null
let lastTick = 0
let pendingStart = false
let startRetryTimer = null

function colorOf(userId) {
  return COLORS[Math.abs(Number(userId) || 0) % COLORS.length]
}
function pct(d) {
  if (MODE === 'timed') {
    const max = Math.max(1, ...runners.value.map(r => r.distance || 0))
    return Math.max(0, Math.min(100, (d / max) * 100))
  }
  return Math.max(0, Math.min(100, (d / trackLength.value) * 100))
}
function fmtMs(ms) {
  if (ms == null) return ''
  return `${(ms / 1000).toFixed(1)}s`
}
// score 打包：最高飞高(米)×1000 + 最高时速(km/h)
function altOf(score) { return Math.floor((score || 0) / 1000) }
function topOf(score) { return (score || 0) % 1000 }
const flyKingId = computed(() => {
  let best = null
  for (const r of runners.value) {
    if (altOf(r.score) > 0 && (!best || altOf(r.score) > altOf(best.score))) best = r
  }
  return best ? best.userId : 0
})
function fmtResult(p) {
  const extra = `${t('vbsFlyHigh')} ${altOf(p.score)}m · ${t('vbsTopSpeed')} ${topOf(p.score)} km/h`
  if (p.finished && p.finishMs != null) return `${t('raceTime')}: ${fmtMs(p.finishMs)} · ${extra}`
  return `${t('raceDistance')}: ${Math.floor(p.distance)}m · ${extra}`
}
function makeRunner(userId, name, avatar, email) {
  return {
    userId, name, avatar: avatar || '', email: email || '',
    distance: 0, score: 0, finished: false, finishMs: null
  }
}

// —— 游戏本体桥：游戏在 loc.cc 的 iframe 里（跨域），游戏每 200ms 把速度/高度/标题屏状态报过来，壳子发开跑指令 ——
const bridgeState = { kmh: 0, alt: 0, titleVisible: true, at: 0 }
function bridgeFresh() { return Date.now() - bridgeState.at < 2000 }
function onBridgeMessage(e) {
  if (e.origin !== GAME_ORIGIN) return
  const d = e.data || {}
  if (d.type !== 'vbs-state') return
  bridgeState.kmh = Number(d.kmh) || 0
  bridgeState.alt = Number(d.alt) || 0
  bridgeState.titleVisible = !!d.titleVisible
  bridgeState.at = Date.now()
}
function sendGameCmd(cmd) {
  try { iframeRef.value?.contentWindow?.postMessage({ type: 'vbs-cmd', cmd }, GAME_ORIGIN) } catch {}
}
function gdoc() {
  try { return iframeRef.value?.contentDocument || null } catch (e) { return null }
}
function readKmh() {
  if (bridgeFresh()) return bridgeState.kmh
  const el = gdoc()?.getElementById('ui-kmh')
  return el ? (parseFloat(el.textContent) || 0) : 0
}
function readAlt() {
  if (bridgeFresh()) return bridgeState.alt
  const el = gdoc()?.getElementById('ui-lap')
  return el ? (parseFloat(el.textContent) || 0) : 0
}
function titleVisible() {
  if (bridgeFresh()) return bridgeState.titleVisible
  const el = gdoc()?.getElementById('overlay-title')
  return !!el && el.classList.contains('visible')
}
function onGameLoad() {
  sendGameCmd('ping')
  if (pendingStart) tryStartGame()
}
// 到出发时间：还在标题屏就直接点开始（保留选好的天气涂装）；已经自己开跑了就重载再开始，防抢跑
function startGameAtGo() {
  if (titleVisible()) {
    tryStartGame()
  } else {
    pendingStart = true
    const f = iframeRef.value
    if (f) f.src = GAME_URL + '?r=' + Date.now()
  }
}
function tryStartGame() {
  let tries = 0
  const attempt = () => {
    sendGameCmd('start')
    const btn = gdoc()?.getElementById('btn-start')
    if (btn) btn.click()
    if (!titleVisible() || tries > 25) {
      pendingStart = false
      if (startRetryTimer) { clearInterval(startRetryTimer); startRetryTimer = null }
      return
    }
    tries++
  }
  attempt()
  if (startRetryTimer) clearInterval(startRetryTimer)
  startRetryTimer = setInterval(attempt, 200)
}

// —— 全屏 + 横屏锁定：进全屏藏掉状态栏，锁横屏不让晃动翻成竖屏 ——
async function enterImmersive() {
  try {
    const el = pageRef.value
    if (el && !document.fullscreenElement && el.requestFullscreen) {
      try { await el.requestFullscreen({ navigationUI: 'hide' }) } catch { await el.requestFullscreen() }
    }
  } catch {}
  try { await screen.orientation.lock('landscape') } catch {}
}

function exitImmersive() {
  try { screen.orientation.unlock() } catch {}
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}

function toggleFs() {
  if (document.fullscreenElement) { exitImmersive(); return }
  const el = pageRef.value
  if (!el || !el.requestFullscreen) {
    ElMessage({ message: t('vbsFsUnsupported'), type: 'warning', plain: true })
    return
  }
  enterImmersive()
}

function onFsChange() {
  isFs.value = !!document.fullscreenElement
  if (!isFs.value) { try { screen.orientation.unlock() } catch {} }
}

// —— 房间操作 ——
async function doCreate() {
  enterImmersive()
  busy.value = true
  try {
    const data = await createVrace(myName.value, TRACK)
    roomCode.value = data.code
    trackLength.value = data.trackLength || TRACK
    screen.value = 'lobby'
    startLobbyPoll()
  } finally {
    busy.value = false
  }
}

// 私信 + 进来的邀请：建房 → 把邀请链接发到和好友的私信 → 进大厅等好友点链接加入
async function doInviteFriend() {
  if (!dmFriendId.value) return
  enterImmersive()
  busy.value = true
  try {
    const data = await createVrace(myName.value, TRACK)
    const link = `${location.origin}/vbs?code=${data.code}`
    await sendMessage(dmFriendId.value, t('vbsInviteMsg', { link }))
    ElMessage({ message: t('raceInviteSent'), type: 'success', plain: true })
    roomCode.value = data.code
    trackLength.value = data.trackLength || TRACK
    screen.value = 'lobby'
    startLobbyPoll()
  } finally {
    busy.value = false
  }
}

async function doJoin(code) {
  const c = (code || joinCode.value || '').trim().toUpperCase()
  if (!c) return
  enterImmersive()
  busy.value = true
  try {
    await joinVrace(c, myName.value)
    roomCode.value = c
    screen.value = 'lobby'
    startLobbyPoll()
  } catch (e) {
    // 服务端报错已由拦截器提示；房间码不存在时额外给一句中文提示
    if (e && e.code === 404) ElMessage({ message: t('raceRoomNotFound'), type: 'warning', plain: true })
  } finally {
    busy.value = false
  }
}

let roomFailCount = 0
async function refreshRoom() {
  if (!roomCode.value) return null
  try {
    const data = await getVraceRoom(roomCode.value)
    roomFailCount = 0
    room.value = data
    players.value = data.players || []
    trackLength.value = data.trackLength || TRACK
    return data
  } catch (e) {
    // 房间没了（房主解散）：连着两次拿不到就回主页，不一直弹报错
    roomFailCount++
    if (roomFailCount >= 2) roomGone()
    return null
  }
}

function roomGone() {
  stopAllTimers()
  roomCode.value = ''
  room.value = null
  players.value = []
  runners.value = []
  practiceMode.value = false
  screen.value = 'home'
  joinCode.value = ''
  ElMessage({ message: t('raceRoomGone'), type: 'warning', plain: true })
}

function startLobbyPoll() {
  stopLobbyPoll()
  refreshRoom()
  lobbyTimer = setInterval(async () => {
    const data = await refreshRoom()
    if (data && data.status === 'racing') {
      stopLobbyPoll()
      enterRace(false)
    }
  }, 2000)
}
function stopLobbyPoll() {
  if (lobbyTimer) { clearInterval(lobbyTimer); lobbyTimer = null }
}

function copyInvite() {
  const link = `${location.origin}/vbs?code=${roomCode.value}`
  const done = () => ElMessage({ message: t('raceInviteCopied'), type: 'success', plain: true })
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(link).then(done).catch(() => fallbackCopy(link, done))
  } else {
    fallbackCopy(link, done)
  }
}
function fallbackCopy(text, done) {
  const ta = document.createElement('textarea')
  ta.value = text
  document.body.appendChild(ta)
  ta.select()
  try { document.execCommand('copy'); done() } catch (e) { /* 复制失败就不提示 */ }
  document.body.removeChild(ta)
}

async function doStart() {
  if (!isHost.value) return
  enterImmersive()
  busy.value = true
  try {
    await startVrace(roomCode.value)
    const data = await refreshRoom()
    stopLobbyPoll()
    if (data) enterRace(false)
  } finally {
    busy.value = false
  }
}

async function doLeave() {
  stopAllTimers()
  const code = roomCode.value
  roomCode.value = ''
  room.value = null
  players.value = []
  runners.value = []
  if (code && !practiceMode.value) {
    leaveVrace(code).catch(() => {})
  }
  practiceMode.value = false
  screen.value = 'home'
  joinCode.value = ''
}

function backHome() {
  doLeave()
}

// ✕：先离房（在房间里就退掉房间），再退出游戏回上一页；没有历史就回私信页
async function exitGame() {
  exitImmersive()
  if (screen.value !== 'home') await doLeave()
  if (window.history.length > 1) router.back()
  else router.push({ name: 'dm' })
}

async function playAgain() {
  // 练习：直接再跑一局；多人：房主建个新房进大厅，客人回主页
  if (practiceMode.value) {
    startPractice()
    return
  }
  const wasHost = isHost.value
  await doLeave()
  if (wasHost) doCreate()
}

// —— 练习模式：一个人跑满赛道计时 ——
function startPractice() {
  enterImmersive()
  practiceMode.value = true
  roomCode.value = ''
  trackLength.value = TRACK
  runners.value = [makeRunner(myId.value, myName.value, userStore.user?.avatar, userStore.user?.email)]
  enterRace(true)
}

// —— 开跑：按服务器开跑时间同步倒数 3 秒，到点自动进游戏 ——
function enterRace(isPractice) {
  practiceMode.value = isPractice
  if (!isPractice) {
    runners.value = (players.value || []).map(p => makeRunner(p.userId, p.name, p.avatar, p.email))
    const mine = runners.value.find(r => r.userId === myId.value)
    if (!mine) runners.value.push(makeRunner(myId.value, myName.value, userStore.user?.avatar, userStore.user?.email))
    raceStartClient = (room.value?.startedAt || Date.now())
  } else {
    raceStartClient = Date.now()
  }
  firstFinishAt = 0
  goAt = raceStartClient + 3000
  elapsedMs.value = 0
  meKmh.value = 0
  meAlt.value = 0
  screen.value = 'race'
  showRotateHint.value = window.innerHeight > window.innerWidth
  const remain = Math.max(0, goAt - Date.now())
  countdown.value = Math.ceil(remain / 1000)
  nextTick(() => {
    lastTick = performance.now()
    tickTimer = setInterval(tick, 200)
    if (countdown.value > 0) {
      countdownTimer = setInterval(() => {
        countdown.value = Math.max(0, Math.ceil((goAt - Date.now()) / 1000))
        if (countdown.value <= 0) {
          clearInterval(countdownTimer)
          countdownTimer = null
        }
      }, 200)
    }
    goTimer = setTimeout(startGameAtGo, remain)
    if (!isPractice) {
      progressTimer = setInterval(postProgress, 500)
      roomTimer = setInterval(pollRace, 1000)
    }
  })
}

// 距离按速度表积分：每 200ms 读一次时速，乘上真实间隔。切后台时游戏停帧，这里也停算，免得白涨距离
function tick() {
  const now = performance.now()
  const dt = Math.min(0.5, Math.max(0, (now - lastTick) / 1000))
  lastTick = now
  const m = runners.value.find(r => r.userId === myId.value)
  if (!m) return
  const kmh = readKmh()
  meKmh.value = Math.round(kmh)
  const alt = readAlt()
  meAlt.value = Math.round(alt)
  if (Date.now() >= goAt && !m.finished && !document.hidden) {
    m.distance += (kmh / 3.6) * dt
    // 飞高挑战：最高飞高和最高时速打包进 score 一起上报
    const maxAlt = Math.max(altOf(m.score), Math.round(alt))
    const topKmh = Math.max(topOf(m.score), Math.round(kmh))
    m.score = maxAlt * 1000 + topKmh
  }
  elapsedMs.value = Math.max(0, Date.now() - goAt)
  if (practiceMode.value) {
    if (!m.finished && ((MODE === 'distance' && m.distance >= trackLength.value)
      || (MODE === 'timed' && elapsedMs.value >= TIME_LIMIT_MS))) {
      m.finished = true
      m.finishMs = elapsedMs.value
      showResults()
    }
  }
}

function myFinishedNow() {
  const m = runners.value.find(r => r.userId === myId.value)
  if (!m) return false
  if (m.finished) return true
  if (MODE === 'distance') return m.distance >= trackLength.value
  return elapsedMs.value >= TIME_LIMIT_MS
}

async function postProgress() {
  const m = runners.value.find(r => r.userId === myId.value)
  if (!m || m.finished) return
  try {
    const data = await updateVraceProgress(roomCode.value, Math.floor(m.distance), m.score, myFinishedNow())
    if (data && data.finished) {
      m.finished = true
      m.finishMs = data.finishMs
      ElMessage({ message: t('raceFinished'), type: 'success', plain: true })
    }
  } catch (e) { /* 掉线就等下次轮询 */ }
  checkFinish()
}

async function pollRace() {
  const data = await refreshRoom()
  if (!data) return
  if (data.status !== 'racing') return
  for (const p of data.players || []) {
    const r = runners.value.find(x => x.userId === p.userId)
    if (!r) {
      runners.value.push(makeRunner(p.userId, p.name, p.avatar, p.email))
      continue
    }
    if (r.userId === myId.value) {
      if (p.finished && !r.finished) { r.finished = true; r.finishMs = p.finishMs }
      continue
    }
    // 对手位置以服务器为准；最高时速和完赛状态也同步过来
    r.distance = Math.max(r.distance, p.distance || 0)
    r.score = p.score || 0
    if (p.finished && !r.finished) {
      r.finished = true
      r.finishMs = p.finishMs
    }
  }
  checkFinish()
}

function checkFinish() {
  const finished = runners.value.filter(r => r.finished)
  if (!finished.length) return
  if (!firstFinishAt) firstFinishAt = Date.now()
  const allDone = runners.value.length > 0 && finished.length === runners.value.length
  const timeout = Date.now() - firstFinishAt > 30000
  if (allDone || timeout) showResults()
}

function showResults() {
  stopAllTimers()
  const list = runners.value.map(r => ({
    userId: r.userId, name: r.name, email: r.email || '', avatar: r.avatar || '',
    distance: r.distance, score: r.score, finished: r.finished, finishMs: r.finishMs
  }))
  list.sort((a, b) => {
    if (MODE === 'timed') return b.distance - a.distance
    if (a.finished && b.finished) return (a.finishMs || 0) - (b.finishMs || 0)
    if (a.finished) return -1
    if (b.finished) return 1
    return b.distance - a.distance
  })
  results.value = list
  screen.value = 'results'
}

function stopAllTimers() {
  stopLobbyPoll()
  if (roomTimer) { clearInterval(roomTimer); roomTimer = null }
  if (progressTimer) { clearInterval(progressTimer); progressTimer = null }
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null }
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null }
  if (goTimer) { clearTimeout(goTimer); goTimer = null }
  if (startRetryTimer) { clearInterval(startRetryTimer); startRetryTimer = null }
  pendingStart = false
}

onMounted(() => {
  window.addEventListener('message', onBridgeMessage)
  document.addEventListener('fullscreenchange', onFsChange)
  const code = (route.query.code || '').toString().trim()
  if (code) doJoin(code)
})

onUnmounted(() => {
  window.removeEventListener('message', onBridgeMessage)
  document.removeEventListener('fullscreenchange', onFsChange)
  exitImmersive()
  stopAllTimers()
  if (roomCode.value && !practiceMode.value) {
    leaveVrace(roomCode.value).catch(() => {})
  }
})
</script>

<style scoped>
.vbs-page {
  height: 100dvh;
  width: 100%;
  box-sizing: border-box;
  overflow: hidden;
  background: #070a0f;
  color: #e8f4ff;
}
.vbs-panel {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px 20px calc(24px + env(safe-area-inset-bottom, 0px));
  box-sizing: border-box;
  overflow-y: auto;
}
.vbs-logo { font-size: 64px; line-height: 1; }
.vbs-title { font-size: 28px; font-weight: 800; letter-spacing: 1px; }
.vbs-howto, .vbs-desc { color: #9db8cc; text-align: center; max-width: 420px; margin: 0; }
.home-btn { width: min(340px, 88vw); }
.join-row { display: flex; gap: 8px; width: min(340px, 88vw); }
.join-row .el-input { flex: 1; }
.panel-exit {
  position: fixed;
  top: calc(12px + env(safe-area-inset-top, 0px));
  right: 12px;
  width: 36px; height: 36px;
  border: none; border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  color: #e8f4ff;
  font-size: 16px;
  cursor: pointer;
  z-index: 50;
}
.result-row {
  display: flex; align-items: center; gap: 12px;
  width: min(420px, 92vw);
  background: rgba(255, 255, 255, 0.06);
  border-radius: 12px;
  padding: 10px 14px;
}
.result-rank { font-size: 20px; font-weight: 800; width: 24px; text-align: center; }
.player-info { flex: 1; min-width: 0; }
.player-name { font-weight: 700; }
.player-sub { color: #9db8cc; font-size: 13px; }
.result-score { font-weight: 800; color: #22d3ee; }
.fly-king { margin-left: 8px; color: #fbbf24; font-size: 13px; font-weight: 800; }

.vbs-stage { height: 100%; display: flex; flex-direction: column; }
.lobby-bar {
  display: flex; flex-wrap: wrap; gap: 10px;
  align-items: center; justify-content: space-between;
  padding: calc(10px + env(safe-area-inset-top, 0px)) 14px 10px;
  background: rgba(10, 18, 28, 0.95);
}
.room-code-label { font-size: 14px; color: #9db8cc; }
.room-code { font-size: 22px; font-weight: 800; letter-spacing: 3px; color: #22d3ee; margin-left: 6px; }
.player-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.player-chip, .standing-chip {
  display: inline-flex; align-items: center; gap: 6px;
  background: rgba(255, 255, 255, 0.08);
  border-radius: 999px; padding: 4px 10px; font-size: 13px;
}
.chip-dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
.lobby-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

.game-wrap { position: relative; flex: 1; min-height: 0; }
.game-frame { display: block; width: 100%; height: 100%; border: 0; }
.hud-exit {
  position: fixed;
  top: calc(12px + env(safe-area-inset-top, 0px));
  right: 12px;
  width: 36px; height: 36px;
  border: none; border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 16px;
  cursor: pointer;
  z-index: 50;
}
.hud-fs {
  position: fixed;
  top: calc(12px + env(safe-area-inset-top, 0px));
  right: 56px;
  width: 36px; height: 36px;
  border: none; border-radius: 50%;
  background: rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 16px;
  cursor: pointer;
  z-index: 50;
}
.hud-timer {
  position: absolute;
  top: calc(12px + env(safe-area-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  background: rgba(7, 10, 15, 0.72);
  border: 1px solid rgba(34, 211, 238, 0.45);
  border-radius: 999px;
  padding: 4px 12px;
  font-size: 17px; font-weight: 800;
  z-index: 40;
  white-space: nowrap;
}
.hud-sub { font-size: 12px; font-weight: 600; color: #9db8cc; margin-left: 8px; }
.rotate-hint {
  position: absolute;
  top: calc(116px + env(safe-area-inset-top, 0px));
  left: 50%;
  transform: translateX(-50%);
  background: rgba(7, 10, 15, 0.72);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  z-index: 40;
  cursor: pointer;
}
.race-progress {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  top: calc(52px + env(safe-area-inset-top, 0px));
  width: min(340px, 54vw);
  z-index: 40;
  pointer-events: none;
}
.progress-track {
  position: relative;
  height: 6px;
  background: rgba(255, 255, 255, 0.16);
  border-radius: 999px;
}
.progress-fill {
  height: 100%;
  background: linear-gradient(90deg, #22d3ee, #e879f9);
  border-radius: 999px;
  transition: width 0.3s linear;
}
.progress-dot {
  position: absolute;
  top: 50%;
  width: 10px; height: 10px;
  border-radius: 50%;
  border: 1.5px solid #fff;
  transform: translate(-50%, -50%);
  transition: left 0.3s linear;
}
.progress-flag { position: absolute; right: -4px; top: -11px; font-size: 11px; }
.me-bubble {
  position: absolute;
  top: 9px;
  transform: translateX(-50%);
  background: #22d3ee;
  color: #06202b;
  font-size: 9px; font-weight: 800;
  border-radius: 999px;
  padding: 0 5px;
  transition: left 0.3s linear;
}
.standing-chips {
  display: flex; flex-wrap: wrap; gap: 4px; justify-content: center;
  margin-top: 16px;
}
.standing-chip { font-size: 11px; padding: 2px 7px; }
.countdown {
  position: absolute;
  inset: 0;
  display: flex; align-items: center; justify-content: center;
  font-size: 96px; font-weight: 900;
  color: #22d3ee;
  text-shadow: 0 0 32px rgba(34, 211, 238, 0.65);
  background: rgba(7, 10, 15, 0.35);
  z-index: 45;
  pointer-events: none;
}
.finish-tip {
  position: absolute;
  top: 38%;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(7, 10, 15, 0.8);
  border: 1px solid rgba(34, 211, 238, 0.5);
  border-radius: 14px;
  padding: 12px 20px;
  font-size: 18px; font-weight: 800;
  z-index: 45;
  white-space: nowrap;
}
</style>
