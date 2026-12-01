import http from '@/axios/index.js'

// 霓虹湾飞车联机竞速：建房、进房、查房、开跑、上报进度、离房（接口和厘米FLY同形，房间分开存）
export function createVrace(name, trackLength) {
    return http.post('/vrace/create', {name, trackLength})
}

export function joinVrace(code, name) {
    return http.post('/vrace/join', {code, name})
}

export function getVraceRoom(code) {
    // 轮询用：房间没了也不弹报错，由调用方自己处理
    return http.get('/vrace/room', {params: {code}, noMsg: true})
}

export function startVrace(code) {
    return http.post('/vrace/start', {code})
}

export function updateVraceProgress(code, distance, score, finished) {
    return http.post('/vrace/progress', {code, distance, score, finished})
}

export function leaveVrace(code) {
    return http.post('/vrace/leave', {code})
}
