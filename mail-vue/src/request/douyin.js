import http from '@/axios/index.js';

export function parseDouyin(text) {
    return http.post('/douyin/parse', {text}, {noMsg: true})
}

export function douyinHistory() {
    return http.get('/douyin/history', {noMsg: true})
}

export function deleteDouyinHistory(id) {
    return http.delete(`/douyin/history/${id}`, {noMsg: true})
}
