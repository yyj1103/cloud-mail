<template>
  <!-- 抖音去水印工作台（只做抖音，管理员 + VIP用户可用）：
       粘贴分享链接/整段文案 → 解析无水印直链 → 选画质下载/复制。
       服务器不存视频文件，历史只存元数据，直链过期点重新解析。 -->
  <div class="dy-page">
    <div class="dy-inner">
      <section class="dy-card">
        <h1 class="dy-title">抖音去水印工作台</h1>
        <p class="dy-sub">粘贴抖音分享链接或整段分享文案，拿无水印原图/视频直链。只支持抖音，管理员 + VIP用户可用。</p>
        <template v-if="canUse">
          <el-input
            v-model="input"
            type="textarea"
            :rows="4"
            placeholder="把抖音分享链接或整段分享文案粘贴到这里"
            clearable
          />
          <div class="dy-actions">
            <el-button @click="pasteFromClipboard">粘贴</el-button>
            <el-button type="primary" :loading="loading" @click="doParse(input)">解析</el-button>
          </div>
          <p v-if="error" class="dy-error">{{ error }}</p>
        </template>
        <p v-else class="dy-error">这个功能管理员 + VIP用户可用。</p>
      </section>

      <section v-if="result" class="dy-card">
        <div class="dy-result-head">
          <img v-if="result.cover" class="dy-cover" :src="result.cover" alt="" referrerpolicy="no-referrer">
          <div class="dy-result-text">
            <div class="dy-result-title">{{ result.title || '(无标题)' }}</div>
            <div class="dy-result-meta">
              <span v-if="result.author?.name">@{{ result.author.name }}</span>
              <span v-if="result.duration"> · {{ formatDuration(result.duration) }}</span>
              <span> · {{ typeLabel }}</span>
            </div>
            <div class="dy-result-links">
              <el-button size="small" @click="openUrl(result.originalUrl)">打开原帖</el-button>
            </div>
          </div>
        </div>

        <template v-if="result.type === 'video' && result.qualities?.length">
          <div class="dy-section-label">选画质（原画优先）</div>
          <el-radio-group v-model="selectedQuality" class="dy-qualities">
            <el-radio
              v-for="(q, i) in result.qualities"
              :key="q.url"
              :value="i"
              class="dy-quality"
            >
              {{ q.label }}<span v-if="q.width && q.height"> · {{ q.width }}×{{ q.height }}</span><span v-if="q.size"> · {{ formatSize(q.size) }}</span>
            </el-radio>
          </el-radio-group>
          <div class="dy-actions">
            <el-button type="primary" @click="downloadUrl(currentQuality?.url)">下载视频</el-button>
            <el-button @click="copyText(currentQuality?.url)">复制直链</el-button>
          </div>
          <p class="dy-hint">点下载会在新页面打开直链，手机上长按视频或用浏览器菜单保存。直链会过期，过期回来重新解析。</p>
        </template>

        <template v-if="result.images?.length">
          <div class="dy-section-label">图集原图（{{ result.images.length }} 张）</div>
          <div class="dy-images">
            <div v-for="(img, i) in result.images" :key="img" class="dy-image-item">
              <img :src="img" alt="" referrerpolicy="no-referrer" loading="lazy">
              <div class="dy-image-actions">
                <el-button size="small" @click="downloadUrl(img)">下载</el-button>
                <el-button size="small" @click="copyText(img)">复制直链</el-button>
              </div>
              <div v-if="liveVideoOf(img)" class="dy-image-actions">
                <el-button size="small" @click="downloadUrl(liveVideoOf(img))">实况视频</el-button>
              </div>
              <span class="dy-image-index">{{ i + 1 }}</span>
            </div>
          </div>
        </template>

        <template v-if="result.music?.url">
          <div class="dy-section-label">背景音乐</div>
          <div class="dy-music">
            <span>{{ result.music.title }}<span v-if="result.music.author"> · {{ result.music.author }}</span></span>
            <span>
              <el-button size="small" @click="downloadUrl(result.music.url)">下载</el-button>
              <el-button size="small" @click="copyText(result.music.url)">复制直链</el-button>
            </span>
          </div>
        </template>
      </section>

      <section v-if="canUse" class="dy-card">
        <div class="dy-history-head">
          <span class="dy-section-label" style="margin:0">解析历史</span>
          <el-button size="small" text :loading="historyLoading" @click="loadHistory">刷新</el-button>
        </div>
        <p v-if="!history.length" class="dy-hint">还没有记录，解析成功后会出现在这里。历史只存标题和链接，不存视频文件。</p>
        <div v-for="item in history" :key="item.id" class="dy-history-item">
          <img v-if="item.cover" class="dy-history-cover" :src="item.cover" alt="" referrerpolicy="no-referrer" loading="lazy">
          <div class="dy-history-text">
            <div class="dy-history-title">{{ item.title || '(无标题)' }}</div>
            <div class="dy-history-meta">@{{ item.author }} · {{ item.type === 'video' ? '视频' : '图集' }} · {{ formatTime(item.createdAt) }}</div>
          </div>
          <div class="dy-history-actions">
            <el-button size="small" :loading="loading" @click="reparse(item)">重新解析</el-button>
            <el-button size="small" type="danger" plain @click="removeHistory(item)">删除</el-button>
          </div>
        </div>
      </section>

      <div class="dy-version">抖音工作台 v2 · 2027-01-02</div>
    </div>
  </div>
</template>

<script setup>
import {computed, onMounted, ref} from 'vue'
import {ElMessage} from 'element-plus'
import {useUserStore} from '@/store/user.js'
import {parseDouyin, douyinHistory, deleteDouyinHistory} from '@/request/douyin.js'

const userStore = useUserStore()
const canUse = computed(() => {
  const u = userStore.user || {}
  if ((u.permKeys || []).includes('*')) return true
  const roleName = (u.role?.name || '').trim()
  const roleKey = (u.role?.key || '').trim()
  return ['VIP用户', '至尊VIP新悦会员'].includes(roleName) || /vip/i.test(roleKey)
})

const input = ref('')
const loading = ref(false)
const error = ref('')
const result = ref(null)
const selectedQuality = ref(0)
const history = ref([])
const historyLoading = ref(false)

const currentQuality = computed(() => result.value?.qualities?.[selectedQuality.value] || null)
const typeLabel = computed(() => {
  if (!result.value) return ''
  return result.value.type === 'video' ? '视频' : (result.value.type === 'live' ? '实况图集' : '图集')
})

function liveVideoOf(img) {
  const hit = (result.value?.livePhotos || []).find(p => p.image === img)
  return hit ? hit.video : ''
}

async function pasteFromClipboard() {
  try {
    input.value = await navigator.clipboard.readText()
  } catch (e) {
    ElMessage({message: '浏览器不让直接读剪贴板，长按输入框粘贴吧', type: 'warning', plain: true})
  }
}

async function doParse(text) {
  if (!text || !String(text).trim()) {
    error.value = '先粘贴抖音分享链接或整段分享文案'
    return
  }
  loading.value = true
  error.value = ''
  try {
    const data = await parseDouyin(String(text).trim())
    result.value = data
    selectedQuality.value = 0
    ElMessage({message: '解析成功', type: 'success', plain: true})
    loadHistory()
  } catch (e) {
    error.value = e?.message || '解析失败，稍后再试'
  } finally {
    loading.value = false
  }
}

function reparse(item) {
  input.value = item.sourceUrl
  doParse(item.sourceUrl)
  window.scrollTo({top: 0, behavior: 'smooth'})
}

async function loadHistory() {
  if (!canUse.value) return
  historyLoading.value = true
  try {
    const data = await douyinHistory()
    history.value = data?.list || []
  } catch (e) {
    // 历史加载失败不挡解析
  } finally {
    historyLoading.value = false
  }
}

async function removeHistory(item) {
  try {
    await deleteDouyinHistory(item.id)
    history.value = history.value.filter(h => h.id !== item.id)
  } catch (e) {
    ElMessage({message: e?.message || '删除失败', type: 'error', plain: true})
  }
}

function openUrl(url) {
  if (url) window.open(url, '_blank', 'noopener')
}

function downloadUrl(url) {
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

async function copyText(text) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage({message: '直链已复制', type: 'success', plain: true})
  } catch (e) {
    ElMessage({message: '复制失败，长按链接手动复制', type: 'error', plain: true})
  }
}

function formatSize(bytes) {
  const n = Number(bytes || 0)
  if (!n) return ''
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function formatDuration(sec) {
  const s = Number(sec || 0)
  if (!s) return ''
  const m = Math.floor(s / 60)
  const r = s % 60
  return m ? `${m}分${r}秒` : `${r}秒`
}

function formatTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const p = n => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}-${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

onMounted(loadHistory)
</script>

<style scoped lang="scss">
.dy-page {
  min-height: 100%;
  padding: 16px 12px 24px;
  box-sizing: border-box;
}
.dy-inner {
  max-width: 640px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dy-card {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 14px;
  padding: 18px 16px;
}
.dy-title {
  margin: 0 0 6px;
  font-size: 20px;
  color: var(--el-text-color-primary);
}
.dy-sub, .dy-hint {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}
.dy-hint { margin: 10px 0 0; }
.dy-actions {
  display: flex;
  gap: 10px;
  margin-top: 12px;
  flex-wrap: wrap;
}
.dy-error {
  margin: 12px 0 0;
  font-size: 14px;
  color: var(--el-color-danger);
}
.dy-result-head {
  display: flex;
  gap: 14px;
}
.dy-cover {
  width: 96px;
  height: 128px;
  object-fit: cover;
  border-radius: 10px;
  flex-shrink: 0;
  background: var(--el-fill-color-light);
}
.dy-result-text { flex: 1; min-width: 0; }
.dy-result-title {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--el-text-color-primary);
  word-break: break-word;
}
.dy-result-meta {
  margin-top: 6px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
.dy-result-links { margin-top: 10px; }
.dy-section-label {
  margin: 18px 0 10px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}
.dy-qualities {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.dy-quality { margin-right: 0; }
.dy-images {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 12px;
}
.dy-image-item {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  img {
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border-radius: 10px;
    background: var(--el-fill-color-light);
  }
}
.dy-image-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.dy-image-index {
  position: absolute;
  top: 6px;
  left: 6px;
  background: rgba(0, 0, 0, .55);
  color: #fff;
  font-size: 12px;
  border-radius: 999px;
  padding: 2px 8px;
}
.dy-music {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 14px;
  color: var(--el-text-color-primary);
}
.dy-history-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.dy-history-item {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
  &:last-child { border-bottom: none; padding-bottom: 0; }
}
.dy-history-cover {
  width: 48px;
  height: 64px;
  object-fit: cover;
  border-radius: 8px;
  flex-shrink: 0;
  background: var(--el-fill-color-light);
}
.dy-history-text { flex: 1; min-width: 0; }
.dy-history-title {
  font-size: 14px;
  color: var(--el-text-color-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dy-history-meta {
  margin-top: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.dy-history-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}
.dy-version {
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 4px 0;
}

/* 仙侠主题：深蓝紫玻璃拟态，跟「我的」页一致 */
:global(html[data-theme="xianxia"]) .dy-card {
  background: linear-gradient(160deg, rgba(38, 42, 102, .72), rgba(20, 22, 64, .78));
  border-color: rgba(143, 141, 255, .35);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 8px 28px rgba(6, 8, 40, .35);
}
:global(html[data-theme="xianxia"]) .dy-title,
:global(html[data-theme="xianxia"]) .dy-result-title,
:global(html[data-theme="xianxia"]) .dy-section-label,
:global(html[data-theme="xianxia"]) .dy-music,
:global(html[data-theme="xianxia"]) .dy-history-title { color: #f2f4ff; }
:global(html[data-theme="xianxia"]) .dy-sub,
:global(html[data-theme="xianxia"]) .dy-hint,
:global(html[data-theme="xianxia"]) .dy-result-meta,
:global(html[data-theme="xianxia"]) .dy-history-meta,
:global(html[data-theme="xianxia"]) .dy-version { color: #aab4e8; }
:global(html[data-theme="xianxia"]) .dy-history-item { border-bottom-color: rgba(143, 141, 255, .22); }
:global(html[data-theme="xianxia"]) .dy-quality { color: #dbe2ff; }
</style>
