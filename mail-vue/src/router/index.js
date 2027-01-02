import {createRouter, createWebHistory} from 'vue-router'
import NProgress from 'nprogress';
import {useUiStore} from "@/store/ui.js";
import {useSettingStore} from "@/store/setting.js";
import {cvtR2Url} from "@/utils/convert.js";

const routes = [
    {
        path: '/',
        name: 'layout',
        redirect: '/inbox',
        component: () => import('@/layout/index.vue'),
        children: [
            {
                path: '/inbox',
                name: 'email',
                component: () => import('@/views/email/index.vue'),
                meta: {
                    title: 'inbox',
                    name: 'email',
                    menu: true
                }
            },
            {
                path: '/:mailbox(inbox|starred|sent|all-mail)/messages',
                name: 'content',
                component: () => import('@/views/content/index.vue'),
                meta: {
                    title: 'message',
                    name: 'content',
                    menu: false
                }
            },
            {
                path: '/settings',
                name: 'setting',
                component: () => import('@/views/setting/index.vue'),
                meta: {
                    title: 'settings',
                    name: 'setting',
                    menu: true
                }
            },
            {
                // 微信「我」页式全屏个人页：手机端底部「我的」进这里
                path: '/me',
                name: 'me',
                component: () => import('@/views/me/index.vue'),
                meta: {
                    title: 'myProfile',
                    name: 'me',
                    menu: true
                }
            },
            {
                // 抖音去水印工作台（只做抖音，先只开放给管理员，入口在「我的」页）
                path: '/douyin',
                name: 'douyin',
                component: () => import('@/views/douyin/index.vue'),
                meta: {
                    title: 'douyin',
                    name: 'douyin',
                    menu: false
                }
            },
            {
                path: '/starred',
                name: 'star',
                component: () => import('@/views/star/index.vue'),
                meta: {
                    title: 'starred',
                    name: 'star',
                    menu: true
                }
            },
            {
                path: '/dm',
                name: 'dm',
                component: () => import('@/views/dm/index.vue'),
                meta: {
                    title: 'dm',
                    name: 'dm',
                    menu: true
                }
            },
            {
                path: '/contacts',
                name: 'contacts',
                component: () => import('@/views/contacts/index.vue'),
                meta: {
                    title: 'contacts',
                    name: 'contacts',
                    menu: true
                }
            },
            {
                path: '/race',
                name: 'race',
                component: () => import('@/views/race/index.vue'),
                meta: {
                    title: 'cmfly',
                    name: 'race',
                    menu: true,
                    fullscreen: true
                }
            },
            {
                path: '/piano',
                name: 'piano',
                component: () => import('@/views/piano/index.vue'),
                meta: {
                    title: 'piano',
                    name: 'piano',
                    menu: true,
                    fullscreen: true
                }
            },
            {
                // 钢铁黎明：单人即时战略（打 AI），游戏本体在 public/games/steel-dawn/index.html
                path: '/ra',
                name: 'ra',
                component: () => import('@/views/ra/index.vue'),
                meta: {
                    title: 'steelDawn',
                    name: 'ra',
                    menu: true,
                    fullscreen: true
                }
            },
            {
                // 霓虹湾飞车：联机竞速（邀请好友一起跑），游戏本体在 public/games/vice-bay-speed/
                path: '/vbs',
                name: 'vbs',
                component: () => import('@/views/vbs/index.vue'),
                meta: {
                    title: 'viceBay',
                    name: 'vbs',
                    menu: true,
                    fullscreen: true
                }
            },
            {
                // 老的炫舞邀请链接（/dance?code=）跳到钢琴，房间码带上
                path: '/dance',
                redirect: to => ({ name: 'piano', query: to.query })
            },
        ]

    },
    {
        path: '/messages',
        redirect: '/inbox/messages'
    },
    {
        path: '/login',
        name: 'login',
        component: () => import('@/views/login/index.vue')
    },
    {
        path: '/test',
        name: 'test',
        component: () => import('@/views/test/index.vue')
    },
    {
        path: '/:pathMatch(.*)*',
        name: '404',
        component: () => import('@/views/404/index.vue')
    }
]


const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes
})

NProgress.configure({
    showSpinner: false,   // 不显示旋转图标
    trickleSpeed: 50,    // 自动递增速度
    minimum: 0.1          // 最小百分比
});

let timer
let first = true

router.beforeEach((to, from, next) => {

    if (timer) {
        clearTimeout(timer)
    }

    if (!first) {
        timer = setTimeout(() => {
            NProgress.start()
        }, 100)
    }

    const token = localStorage.getItem('token')

    if (!token && !to.path.startsWith('/login')) {
        return next({name: 'login'})
    }

    if (!token && to.path.startsWith('/login')) {
        loadBackground(next)
        return
    }

    if (token && to.path.startsWith('/login')) {
        return next(from.path)
    }

    next()

})

function loadBackground(next) {

    const settingStore = useSettingStore();

    if (settingStore.settings.background) {

        const src = cvtR2Url(settingStore.settings.background);

        const img = new Image();
        img.src = src;

        img.onload = () => {
            next()
        };

        img.onerror = () => {
            console.warn("背景图片加载失败:", img.src);
            next()
        };

        setTimeout(() => {
            console.warn("背景加载超时，已放行");
            next()
        }, 3000)

    } else {
        next()
    }

}

router.afterEach((to) => {

    clearTimeout(timer)
    if (first) {
        removeLoading()
    } else {
        NProgress.done();
    }

    const uiStore = useUiStore()
    if (to.meta.menu) {
        if (['content', 'email', 'send'].includes(to.meta.name)) {
            uiStore.accountShow = window.innerWidth > 767;
        } else {
            uiStore.accountShow = false
        }
    }

    if (window.innerWidth < 1025) {
        uiStore.asideShow = false
    }

    first = false
})

function removeLoading() {
    const doc = document.getElementById('loading-first');
    if (!doc) {
        return;
    }

    doc.remove()
}

export default router
