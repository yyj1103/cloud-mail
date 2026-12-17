import http from '@/axios/index.js';

export function getPushSetting() {
    return http.get('/push/setting')
}

export function savePushSetting(data) {
    return http.post('/push/setting', data)
}
