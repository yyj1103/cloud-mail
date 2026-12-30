<template>
  <!-- 手机端底部导航 + 右下角 + 按钮：只在 ≤767px 显示（纯 CSS media query，按屏幕宽度切，不用 User-Agent；窗口拉窄拉宽实时切换，不用刷新）。
       电脑端完全隐藏。私信聊天窗口内也隐藏（dmStore.inChat）。 -->
  <div class="mobile-chrome" v-show="chromeVisible">
    <!-- 右下角快捷菜单 -->
    <el-dropdown v-if="route.name !== 'me'" trigger="click" placement="top-end" @command="handleFabCommand">
      <button class="fab" :aria-label="$t('compose')">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="m4 16 11-11 4 4L8 20l-5 1zM16 4l2-2q1-1 2 0l2 2q1 1 0 2l-2 2z"/>
        </svg>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-if="hasPerm('email:send')" command="compose">
            <Icon icon="quill:write" width="16" height="16" />
            <span>{{ $t('compose') }}</span>
          </el-dropdown-item>
          <el-dropdown-item command="dm">
            <Icon icon="solar:chat-line-bold" width="16" height="16" />
            <span>{{ $t('startDm') }}</span>
          </el-dropdown-item>
          <el-dropdown-item command="piano">
            <Icon icon="mdi:music" width="16" height="16" />
            <span>{{ $t('piano') }}</span>
          </el-dropdown-item>
          <el-dropdown-item command="ra">
            <Icon icon="mdi:sword" width="16" height="16" />
            <span>{{ $t('steelDawn') }}</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <!-- 底部导航：邮件 / 私信 / 联系人 / 设置 / 我的（游戏不占导航，从私信里的 + 号进） -->
    <nav class="mobile-nav">
      <button class="nav-item" :class="{ active: ['email', 'star', 'send', 'draft', 'all-email'].includes(activeTab) }" @click="goHome">
        <span class="nav-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none">
            <rect x="2" y="4" width="20" height="16" rx="4"/><path d="m3 6 9 7 9-7"/>
          </svg>
        </span>
        <span class="nav-label">{{ $t('mailTab') }}</span>
      </button>
      <button class="nav-item" :class="{ active: activeTab === 'dm' }" @click="goDm">
        <span class="nav-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round">
            <path d="M21.5 11.5a9.5 8.5 0 0 1-12.8 8L3 21l1.5-4.3a9.5 8.5 0 1 1 17-5.2Z"/>
          </svg>
          <span v-if="dmStore.unread > 0" class="badge">{{ dmStore.unread > 99 ? '99+' : dmStore.unread }}</span>
        </span>
        <span class="nav-label">{{ $t('dm') }}</span>
      </button>
      <button class="nav-item" :class="{ active: activeTab === 'contacts' }" @click="goContacts">
        <Icon icon="si:user-alt-2-line" width="24" height="24" />
        <span class="nav-label">{{ $t('contacts') }}</span>
      </button>
      <button class="nav-item" :class="{ active: activeTab === 'setting' }" @click="goSetting">
        <Icon icon="fluent:settings-48-regular" width="24" height="24" />
        <span class="nav-label">{{ $t('settings') }}</span>
      </button>
      <button class="nav-item" :class="{ active: activeTab === 'me' }" @click="goMe">
        <span class="nav-avatar">
          <img v-if="userStore.user.avatar" :src="userStore.user.avatar" alt="" />
          <span v-else class="nav-avatar-letter">{{ initial }}</span>
        </span>
        <span class="nav-label">{{ $t('myProfile') }}</span>
      </button>
    </nav>
  </div>
</template>

<script setup>
import { hasPerm } from '@/perm/perm.js'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Icon } from '@iconify/vue'
import { useDmStore } from '@/store/dm.js'
import { useUiStore } from '@/store/ui.js'
import { useUserStore } from '@/store/user.js'

const route = useRoute()
const router = useRouter()
const dmStore = useDmStore()
const uiStore = useUiStore()
const userStore = useUserStore()

const activeTab = computed(() => route.meta?.name || '')
// 私信聊天窗口内隐藏整条底部导航 + FAB；其余手机页面都显示
const chromeVisible = computed(() => route.name !== 'content' && !(route.name === 'dm' && dmStore.inChat))
const initial = computed(() => (userStore.user?.name || userStore.user?.email || '我').charAt(0).toUpperCase())

function goHome() {
  // 邮件入口返回收件箱
  if (route.name !== 'email') {
    router.push({ name: 'email' })
  }
}
function goDm() {
  // 右下角 + 菜单里的“发起私信”仍进私信页，/dm 路由保留
  if (route.name === 'dm') {
    // 已在私信页：回到会话列表
    uiStore.dmListSignal++
  } else {
    router.push({ name: 'dm' })
  }
}
function goContacts() {
  router.push({ name: 'contacts' })
}
function goSetting() {
  router.push({ name: 'setting' })
}
function goMe() {
  // 微信「我」页式全屏个人页（以前打开右上角小账号卡，显示不对）
  if (route.name !== 'me') {
    router.push({ name: 'me' })
  }
}
function handleFabCommand(cmd) {
  if (cmd === 'compose') {
    uiStore.writerRef?.open()
  } else if (cmd === 'dm') {
    goDm()
  } else if (cmd === 'piano') {
    router.push({ name: 'piano' })
  } else if (cmd === 'ra') {
    router.push({ name: 'ra' })
  }
}
</script>

<style scoped lang="scss">
// 默认（电脑端）不显示
.mobile-chrome {
  display: none;
}

@media (max-width: 767px) {
  .mobile-chrome {
    display: block;
  }

  // 右下角快捷菜单，浮在悬浮胶囊导航上方（胶囊顶边在 12+56=68px 处，+ 按钮底边在 84px，留 16px 空隙）
  .fab {
    position: fixed;
    right: 16px;
    bottom: calc(84px + env(safe-area-inset-bottom, 0px));
    z-index: 9;
    width: 56px;
    height: 56px;
    border: none;
    border-radius: 50%;
    background: var(--el-color-primary);
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
  }

  // 底部五个导航：Telegram 式悬浮圆角胶囊——不贴满全宽、不贴底边，
  // 左右各留 16px、底边留 12px（再加手势条安全距离），圆角 28px，带阴影
  .mobile-nav {
    position: fixed;
    left: 16px;
    right: 16px;
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    z-index: 9;
    height: 56px;
    border-radius: 28px;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    box-shadow: 0 4px 18px rgb(0 30 60 / 12%);
    padding: 3px;
    backdrop-filter: blur(18px);
    background: color-mix(in srgb, var(--el-bg-color) 92%, transparent);
    display: flex;
    box-sizing: border-box;
  }

  .nav-item {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    color: var(--el-text-color-secondary);

    border-radius: 25px;
    &:active, &.active {
      background: color-mix(in srgb, var(--el-color-primary) 12%, transparent);
      color: var(--mobile-accent);
    }
  }

  .nav-icon {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 24px;
  }

  .nav-label {
    font-size: 11px;
    line-height: 1;
  }

  .nav-avatar {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  .nav-avatar-letter {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--el-color-primary-light-7);
    color: var(--mobile-accent);
    font-size: 13px;
    font-weight: bold;
  }
}
@media (max-width: 767px) {
  .badge {
    position: absolute;
    top: -3px;
    left: 65%;
    padding: 0 4px;
    min-width: 16px;
    line-height: 16px;
    border-radius: 10px;
    background: var(--el-color-primary);
    color: white;
    font-size: 10px;
  }
  .nav-label { max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .nav-item:focus-visible, .fab:focus-visible { outline: 2px solid var(--el-color-primary); }
}


</style>
