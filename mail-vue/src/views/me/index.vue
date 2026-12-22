<template>
  <!-- 微信「我」页式全屏页面：顶部头像昵称邮箱 + 分组菜单列表。
       手机端点底部「我的」进这里（以前是右上角小账号卡弹窗，显示不对）；
       桌面端也可打开，内容居中限宽，不破坏原布局。 -->
  <div class="me-page">
    <div class="me-inner">
      <!-- 顶部个人卡：点头像换头像，点邮箱复制 -->
      <section class="me-card me-profile">
        <button class="me-avatar" :title="$t('avatarChange')" @click="avatarInput?.click()">
          <img v-if="userStore.user.avatar" :src="userStore.user.avatar" alt="">
          <span v-else class="me-avatar-letter">{{ initial }}</span>
        </button>
        <input ref="avatarInput" type="file" accept="image/jpeg,image/png,image/gif,image/webp" style="display:none" @change="onAvatarFile">
        <div class="me-profile-text">
          <div class="me-name">{{ userStore.user.name || userStore.user.email }}</div>
          <button class="me-email" @click="copyEmail">{{ userStore.user.email }}</button>
          <div class="me-role" v-if="userStore.user.role?.name">
            <el-tag size="small">{{ userStore.user.role.name }}</el-tag>
          </div>
        </div>
        <Icon class="me-arrow" icon="mingcute:right-line" width="20" height="20" @click="goSetting"/>
      </section>

      <!-- 设置组 -->
      <section class="me-card me-group">
        <button class="me-row" @click="goSetting">
          <span class="me-row-icon icon-setting"><Icon icon="fluent:settings-48-regular" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('settings') }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
        <button class="me-row" @click="themeOpen = !themeOpen">
          <span class="me-row-icon icon-theme"><Icon icon="solar:palette-bold" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('themeStyle') }}</span>
          <span class="me-row-value">{{ currentThemeLabel }}</span>
          <Icon class="me-arrow" :class="{ open: themeOpen }" icon="mingcute:right-line" width="18" height="18"/>
        </button>
        <div v-if="themeOpen" class="me-theme-box">
          <ThemeSelector/>
        </div>
        <button class="me-row" @click="goSetting">
          <span class="me-row-icon icon-push"><Icon icon="solar:bell-bold" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('pushTitle') }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
        <button class="me-row" @click="copyEmail">
          <span class="me-row-icon icon-mail"><Icon icon="eva:email-fill" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('emailAccount') }}</span>
          <span class="me-row-value me-row-email">{{ userStore.user.email }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
      </section>

      <!-- 游戏组：站内真实游戏入口 -->
      <section class="me-card me-group">
        <button class="me-row" @click="router.push({name:'race'})">
          <span class="me-row-icon icon-game"><Icon icon="mdi:run-fast" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('cmfly') }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
        <button class="me-row" @click="router.push({name:'piano'})">
          <span class="me-row-icon icon-piano"><Icon icon="mdi:music" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('piano') }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
        <button class="me-row" @click="router.push({name:'vbs'})">
          <span class="me-row-icon icon-car"><Icon icon="mdi:car-sports" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('viceBay') }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
        <button class="me-row" @click="router.push({name:'ra'})">
          <span class="me-row-icon icon-ra"><Icon icon="mdi:sword" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('steelDawn') }}</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </button>
      </section>

      <!-- 关于组 -->
      <section class="me-card me-group">
        <a class="me-row" href="https://www.qixuan.ccwu.cc" target="_blank" rel="noopener">
          <span class="me-row-icon icon-home"><Icon icon="solar:home-bold" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('meHomepage') }}</span>
          <span class="me-row-value">www.qixuan.ccwu.cc</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </a>
        <a class="me-row" href="https://blog.qixuan.ccwu.cc" target="_blank" rel="noopener">
          <span class="me-row-icon icon-blog"><Icon icon="hugeicons:quill-write-01" width="20" height="20"/></span>
          <span class="me-row-label">{{ $t('meBlog') }}</span>
          <span class="me-row-value">blog.qixuan.ccwu.cc</span>
          <Icon class="me-arrow" icon="mingcute:right-line" width="18" height="18"/>
        </a>
      </section>

      <!-- 退出登录：微信式整行，带确认 -->
      <section class="me-card me-group">
        <button class="me-row me-logout" :disabled="logoutLoading" @click="clickLogout">
          <span class="me-row-label">{{ $t('logOut') }}</span>
        </button>
      </section>

      <div class="me-version">七玄Mail · 七玄仙尊 © 2026</div>
    </div>
  </div>
</template>

<script setup>
import {computed, ref} from 'vue'
import {useRouter} from 'vue-router'
import {Icon} from '@iconify/vue'
import {ElMessage, ElMessageBox} from 'element-plus'
import {useI18n} from 'vue-i18n'
import ThemeSelector from '@/components/theme-selector/index.vue'
import {useUserStore} from '@/store/user.js'
import {useUiStore} from '@/store/ui.js'
import {useDmStore} from '@/store/dm.js'
import {logout} from '@/request/login.js'
import {setAvatar} from '@/request/my.js'

const {t} = useI18n()
const router = useRouter()
const userStore = useUserStore()
const uiStore = useUiStore()
const themeOpen = ref(false)
const logoutLoading = ref(false)
const avatarInput = ref(null)

const initial = computed(() => (userStore.user?.name || userStore.user?.email || '我').charAt(0).toUpperCase())
const currentThemeLabel = computed(() => {
  if (uiStore.xianxia !== false) return t('xianxiaTheme')
  return uiStore.dark ? t('originalDarkTheme') : t('originalLightTheme')
})

function goSetting() {
  router.push({name: 'setting'})
}

async function copyEmail() {
  try {
    await navigator.clipboard.writeText(userStore.user.email)
    ElMessage({message: t('copySuccessMsg'), type: 'success', plain: true})
  } catch (e) {
    ElMessage({message: t('copyFailMsg'), type: 'error', plain: true})
  }
}

// 换头像：复用现有 setAvatar 接口。动图原样上传，静态图居中裁 512 方图
async function onAvatarFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) {
    ElMessage({message: t('avatarInvalidType'), type: 'error', plain: true})
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    ElMessage({message: t('avatarTooLarge'), type: 'error', plain: true})
    return
  }
  try {
    let dataUrl
    if (file.type === 'image/gif' || file.type === 'image/webp') {
      dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
    } else {
      const url = URL.createObjectURL(file)
      try {
        const img = await new Promise((resolve, reject) => {
          const i = new Image()
          i.onload = () => resolve(i)
          i.onerror = reject
          i.src = url
        })
        const side = Math.min(img.naturalWidth, img.naturalHeight)
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 512
        canvas.getContext('2d').drawImage(
          img,
          (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side,
          0, 0, 512, 512
        )
        dataUrl = canvas.toDataURL('image/jpeg', 0.85)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    await setAvatar(dataUrl)
    userStore.user.avatar = dataUrl
    ElMessage({message: t('avatarUpdated'), type: 'success', plain: true})
  } catch (e) {
    // 服务端错误已由请求拦截器提示
  }
}

async function clickLogout() {
  try {
    await ElMessageBox.confirm(t('meLogoutConfirm'), t('logOut'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning',
    })
  } catch (e) {
    return
  }
  logoutLoading.value = true
  logout().then(() => {
    try { useDmStore().clearCache() } catch (e) {}
    localStorage.removeItem('token')
    router.replace('/login')
  }).finally(() => {
    logoutLoading.value = false
  })
}
</script>

<style scoped lang="scss">
.me-page {
  min-height: 100%;
  padding: 16px 12px 24px;
  box-sizing: border-box;
}
.me-inner {
  max-width: 560px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.me-card {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 14px;
  overflow: hidden;
}
.me-profile {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 22px 18px;
}
.me-avatar {
  flex-shrink: 0;
  width: 68px;
  height: 68px;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  padding: 0;
  img { width: 100%; height: 100%; object-fit: cover; }
}
.me-avatar-letter {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 30px;
  font-weight: bold;
}
.me-profile-text { flex: 1; min-width: 0; }
.me-name {
  font-size: 20px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.me-email {
  display: block;
  margin-top: 4px;
  padding: 0;
  font-size: 14px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.me-role { margin-top: 8px; }
.me-group { display: flex; flex-direction: column; }
.me-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 54px;
  padding: 0 16px;
  box-sizing: border-box;
  background: none;
  border: none;
  cursor: pointer;
  text-align: left;
  text-decoration: none;
  color: var(--el-text-color-primary);
  font-size: 16px;
  position: relative;
  &:not(:last-child)::after {
    content: '';
    position: absolute;
    left: 56px;
    right: 0;
    bottom: 0;
    height: 1px;
    background: var(--el-border-color-lighter);
  }
  &:active { background: var(--el-fill-color-light); }
}
.me-row-icon {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.icon-setting { background: #5b6cff; }
.icon-theme { background: #8b5cf6; }
.icon-push { background: #f59e0b; }
.icon-mail { background: #06b6d4; }
.icon-game { background: #ef4444; }
.icon-piano { background: #ec4899; }
.icon-car { background: #3b82f6; }
.icon-ra { background: #64748b; }
.icon-home { background: #10b981; }
.icon-blog { background: #14b8a6; }
.me-row-label { flex: 1; min-width: 0; }
.me-row-value {
  font-size: 13px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 45%;
}
.me-arrow {
  flex-shrink: 0;
  color: var(--el-text-color-placeholder);
  transition: transform .2s;
  &.open { transform: rotate(90deg); }
}
.me-theme-box { padding: 14px 16px 18px 56px; }
.me-logout {
  justify-content: center;
  color: var(--el-color-danger);
  font-size: 16px;
  .me-row-label { flex: none; }
  &:disabled { opacity: .6; }
}
.me-version {
  text-align: center;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  padding: 8px 0 4px;
}

/* 仙侠主题：深蓝紫玻璃拟态，跟整体一致 */
:global(html[data-theme="xianxia"]) .me-card {
  background: linear-gradient(160deg, rgba(38, 42, 102, .72), rgba(20, 22, 64, .78));
  border-color: rgba(143, 141, 255, .35);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  box-shadow: 0 8px 28px rgba(6, 8, 40, .35);
}
:global(html[data-theme="xianxia"]) .me-name,
:global(html[data-theme="xianxia"]) .me-row { color: #f2f4ff; }
:global(html[data-theme="xianxia"]) .me-email,
:global(html[data-theme="xianxia"]) .me-row-value,
:global(html[data-theme="xianxia"]) .me-version { color: #aab4e8; }
:global(html[data-theme="xianxia"]) .me-arrow { color: #8f9bd8; }
:global(html[data-theme="xianxia"]) .me-row:not(:last-child)::after { background: rgba(143, 141, 255, .22); }
:global(html[data-theme="xianxia"]) .me-row:active { background: rgba(143, 141, 255, .16); }
:global(html[data-theme="xianxia"]) .me-logout { color: #ff8fa3; }
</style>
