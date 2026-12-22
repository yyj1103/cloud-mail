import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
    state: () => ({
        asideShow: window.innerWidth > 1024,
        accountShow: false,
        backgroundLoading: true,
        changeNotice: 0,
        writerRef: null,
        changePreview: 0,
        previewData: {},
        key: 0,
        dark: true,
        // 仙侠主题（默认）/ 原始主题切换，见 components/theme-selector
        xianxia: true,
        // 手机端底部导航信号：私信页回到会话列表
        dmListSignal: 0,
        // 手机端底部导航信号：打开右上角头像/账号卡
        userCardSignal: 0,
        asideCount: {
            email: 0,
            send: 0,
            sysEmail: 0
        }
    }),
    actions: {
        showNotice() {
            this.changeNotice ++
        },
        previewNotice(data) {
            this.previewData = data
            this.changePreview ++
        }
    },
    persist: {
        pick: ['accountShow','dark','xianxia'],
    },
})
