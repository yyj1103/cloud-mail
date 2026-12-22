import {useUserStore} from "@/store/user.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {loginUserInfo} from "@/request/my.js";
import {permsToRouter} from "@/perm/perm.js";
import router from "@/router";
import {websiteConfig} from "@/request/setting.js";
import i18n from "@/i18n/index.js";

export async function init() {
    document.title = '\u200B'

    const settingStore = useSettingStore();
    const userStore = useUserStore();
    const accountStore = useAccountStore();

    const token = localStorage.getItem('token');
    if (!settingStore.lang) {
        let lang = navigator.language.split('-')[0]
        lang = lang === 'zh' ? lang : 'en'
        settingStore.lang = lang
    }

    i18n.global.locale.value = settingStore.lang

    let setting = null;

    // 初始化接口冷启动偶发失败时自动重试，别让首屏卡死在加载页
    async function loadWebsiteConfig() {
        let lastError = null;
        for (let i = 0; i < 3; i++) {
            try {
                return await websiteConfig();
            } catch (e) {
                lastError = e;
                if (i < 2) await new Promise(r => setTimeout(r, 800 * (i + 1)));
            }
        }
        console.error('websiteConfig 加载失败，使用兜底配置', lastError);
        return {
            title: '七玄Mail',
            domainList: ['qixuan.ccwu.cc', 'yeqixuan.loc.cc', 'yyjsrkl1103.loc.cc', 'yqxmail.us.ci'],
            loginOpacity: 1,
        };
    }

    if (token) {
        const userPromise = loginUserInfo().catch(e => {
            console.error(e);
            return null;
        });

        const [s, user] = await Promise.all([loadWebsiteConfig(), userPromise]);
        setting = s;
        settingStore.settings = setting;
        settingStore.domainList = setting.domainList;
        document.title = setting.title;

        if (user) {
            accountStore.currentAccountId = user.account.accountId;
            accountStore.currentAccount = user.account;
            userStore.user = user;

            const routers = permsToRouter(user.permKeys);
            routers.forEach(routerData => {
                router.addRoute('layout', routerData);
            });
        }

    } else {
        setting = await loadWebsiteConfig();
        settingStore.settings = setting;
        settingStore.domainList = setting.domainList;
        document.title = setting.title;
    }
}
