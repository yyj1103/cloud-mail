<template>
  <div class="header">
    <div class="header-btn">
      <hanburger @click="changeAside"></hanburger>
      <!-- 手机端品牌名：Telegram 图里左上角的“Telegram”对应位置，手机端显示“七玄Mail” -->
      <span class="brand-name">七玄Mail</span>
      <!-- 全屏时钟：只在全屏时显示。安卓浏览器进全屏（requestFullscreen）是沉浸式，
           系统状态栏（包括时间）整个被藏起来，页面样式叫不回状态栏，所以全屏时在顶栏放一个实时时钟 -->
      <span v-if="isFullscreen" class="fs-clock">{{ clockText }}</span>
      <span class="breadcrumb-item">{{ $t(route.meta.title) }}</span>
    </div>
    <div v-perm="'email:send'" class="writer-box">
      <el-button
        class="writer"
        size="default"
        :aria-label="$t('compose')"
        @click="openSend"
      >
        <el-icon :size="23">
          <Icon icon="hugeicons:quill-write-01"/>
        </el-icon>
      </el-button>
    </div>
    <email-search
      v-if="showInboxSearch"
      :store="emailStore"
      :search-options="inboxSearchOptions"
      :class="{ 'account-show': accountPanelShow }"
      @search="returnToList('email')"
      @reset="returnToList('email')"
    />
    <email-search
      v-else-if="showSentSearch"
      :store="sendStore"
      :search-options="sentSearchOptions"
      :class="{ 'account-show': accountPanelShow }"
      @search="returnToList('send')"
      @reset="returnToList('send')"
    />
    <all-email-search
      v-else-if="showAllMailSearch"
      :class="{ 'account-show': accountPanelShow }"
      @search="returnToList('all-email')"
      @reset="returnToList('all-email')"
    />
    <div class="toolbar">
      <!-- 右上角头像：不再弹下拉卡，点击进微信式「我的」全屏页 -->
      <div class="avatar" @click="router.push({name: 'me'})">
        <img v-if="userStore.user.avatar" class="avatar-img" :src="userStore.user.avatar" alt="">
        <div v-else class="avatar-text">
          <div>{{ formatName(userStore.user.email) }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import router from "@/router";
import hanburger from '@/components/hamburger/index.vue'
import {Icon} from "@iconify/vue";
import {useUiStore} from "@/store/ui.js";
import {useUserStore} from "@/store/user.js";
import {useRoute} from "vue-router";
import {computed, onBeforeUnmount, onMounted, ref} from "vue";
import {hasPerm} from "@/perm/perm.js"
import {useI18n} from "vue-i18n";
import emailSearch from '@/components/email-search/index.vue'
import allEmailSearch from '@/components/all-email-search/index.vue'
import {useEmailStore} from '@/store/email.js'
import {useSendStore} from '@/store/send.js'

const {t} = useI18n();
const route = useRoute();
const userStore = useUserStore();
const uiStore = useUiStore();
const emailStore = useEmailStore()
const sendStore = useSendStore()

// 全屏时钟：安卓浏览器进全屏（requestFullscreen）是沉浸式，系统状态栏（包括时间）
// 整个被藏起来，这是浏览器全屏本身的行为，页面改样式叫不回状态栏；
// 所以全屏时在顶栏放一个实时时钟（时:分），普通模式下不出现、不占地方。
const isFullscreen = ref(false)
const clockText = ref('')
let clockTimer = null
let clockTimeout = null

function tickClock() {
  const now = new Date()
  clockText.value = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
}

function stopClock() {
  if (clockTimeout) {
    clearTimeout(clockTimeout)
    clockTimeout = null
  }
  if (clockTimer) {
    clearInterval(clockTimer)
    clockTimer = null
  }
}

function startClock() {
  stopClock()
  tickClock()
  // 对齐到下一分钟的开头再每分钟更新一次，时间不会慢半拍
  const now = new Date()
  const delay = (60 - now.getSeconds()) * 1000 - now.getMilliseconds()
  clockTimeout = setTimeout(() => {
    tickClock()
    clockTimer = setInterval(tickClock, 60000)
  }, delay)
}

function onFullscreenChange() {
  isFullscreen.value = !!(document.fullscreenElement || document.webkitFullscreenElement)
  if (isFullscreen.value) {
    startClock()
  } else {
    stopClock()
  }
}
const inboxSearchOptions = computed(() => [
  {label: t('subject'), type: 'subject'},
  {label: t('searchSummaryContent'), type: 'content'},
  {label: t('sender'), type: 'sender'},
  {label: t('searchSenderAddress'), type: 'senderAddress'},
])
const sentSearchOptions = computed(() => [
  {label: t('subject'), type: 'subject'},
  {label: t('searchSummaryContent'), type: 'content'},
  {label: t('searchRecipientAddress'), type: 'recipientAddress'},
])
const accountPanelShow = computed(() => uiStore.accountShow && hasPerm('account:query'))
const showInboxSearch = computed(() =>
  route.meta.name === 'email' || isMailboxDetail('inbox')
)
const showSentSearch = computed(() =>
  route.meta.name === 'send' || isMailboxDetail('sent')
)
const showAllMailSearch = computed(() =>
  route.meta.name === 'all-email' || isMailboxDetail('all-mail')
)

function isMailboxDetail(mailbox) {
  return route.meta.name === 'content' && route.params.mailbox === mailbox
}

function returnToList(listName) {
  if (route.meta.name !== 'content') return
  router.push({name: listName})
}

function openSend() {
  uiStore.writerRef.open()
}

function changeAside() {
  uiStore.asideShow = !uiStore.asideShow
}

function formatName(email) {
  return email[0]?.toUpperCase() || ''
}

onMounted(() => {
  // 全屏时钟：刷新页面时如果已经在全屏，时钟也要立刻出现
  onFullscreenChange()
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('webkitfullscreenchange', onFullscreenChange)
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
  stopClock()
})

</script>
<style lang="scss" scoped>

.header {
  text-align: right;
  font-size: 12px;
  display: grid;
  height: 100%;
  gap: 10px;
  grid-template-columns: auto 1fr;
  position: relative;
}

@media (max-width: 767px) {
  .header {
    display: flex;
    align-items: center;
  }

  .header-btn {
    flex: 1;
  }

  .toolbar {
    padding-left: 5px;
    flex-shrink: 0;
  }
}

.writer-box {
  display: none;

  @media (max-width: 767px) {
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-left: 0;
    flex-shrink: 0;

    .writer {
      width: 32px;
      height: 32px;
      padding: 0;
      border: none;
      background: transparent;
      box-shadow: none;
      --el-button-bg-color: transparent;
      --el-button-border-color: transparent;
      --el-button-hover-bg-color: transparent;
      --el-button-hover-border-color: transparent;
      --el-button-active-bg-color: transparent;
      --el-button-active-border-color: transparent;
      --el-button-outline-color: transparent;
    }
  }
}

.header-btn {
  display: inline-flex;
  align-items: center;
  height: 100%;
  min-width: 0;
}

.breadcrumb-item {
  font-weight: bold;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

// 全屏时钟：只在全屏时渲染（v-if），普通模式下不出现、不占地方；
// 放在品牌名旁边，字号比品牌名小一号，颜色和顶栏文字一致
.fs-clock {
  margin-left: 8px;
  font-size: 15px;
  font-weight: bold;
  color: var(--el-text-color-primary);
  white-space: nowrap;
}

// 手机端品牌名：默认（电脑端）不显示
.brand-name {
  display: none;
}

@media (max-width: 767px) {
  // 手机端顶栏显示品牌名“七玄Mail”，页面标题（面包屑）隐藏
  .brand-name {
    display: inline;
    font-weight: bold;
    font-size: 18px;
    color: var(--el-text-color-primary);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .breadcrumb-item {
    display: none;
  }
}

.toolbar {
  display: flex;
  justify-content: end;
  align-items: center;
  gap: 15px;
  @media (max-width: 767px) {
    gap: 10px;
  }

  .icon-item {
    align-self: center;
    width: 30px;
    height: 30px;
    border-radius: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  .icon-item:hover {
    background: var(--base-fill);
  }

  .avatar {
    display: flex;
    align-items: center;
    cursor: pointer;

    .avatar-img {
      box-sizing: border-box;
      height: 32px;
      width: 32px;
      border-radius: 8px;
      border: 1px solid var(--dark-border);
      object-fit: cover;
    }

    .avatar-text {
      box-sizing: border-box;
      background: var(--el-bg-color);
      color: var(--el-text-color-primary);
      height: 32px;
      width: 32px;
      display: flex;
      justify-content: center;
      align-items: center;
      border-radius: 8px;
      border: 1px solid var(--dark-border);
    }

  }

}

.el-tooltip__trigger:first-child:focus-visible {
  outline: unset;
}
@media (max-width: 767px) {
  .header {
    padding-right: 12px;
    gap: 4px;
    background: var(--mobile-bar);
    color: white;
    .brand-name, .fs-clock, .writer, :deep(.mobile-search-button) { color: white; }
    .writer, :deep(.mobile-search-button), :deep(.email-search) { width: 42px; height: 42px; }
    .toolbar .avatar .avatar-text, .toolbar .avatar .avatar-img { border-radius: 50%; border: 1px solid #ffffff70; }
    .toolbar .avatar .avatar-text { background: #ffffff26; color: white; font-size: 15px; font-weight: 600; }
  }
}


</style>
