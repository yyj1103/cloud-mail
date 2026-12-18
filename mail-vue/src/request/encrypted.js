import http from '@/axios/index.js';

export function createEncryptedMail(data) {
    return http.post('/encrypted/create', data, {noMsg: true})
}

// 在浏览器里用密码加密标题+正文，服务器只收到密文，密码不上服务器。
export async function encryptMailPayload(password, subject, html) {
    const enc = new TextEncoder()
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const iterations = 210000
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
    const key = await crypto.subtle.deriveKey(
        {name: 'PBKDF2', salt, iterations, hash: 'SHA-256'},
        baseKey, {name: 'AES-GCM', length: 256}, false, ['encrypt'])
    const plain = enc.encode(JSON.stringify({subject, html}))
    const cipher = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, plain)
    const toB64 = (bytes) => {
        let bin = ''
        bytes.forEach(b => bin += String.fromCharCode(b))
        return btoa(bin)
    }
    return {
        ciphertext: toB64(new Uint8Array(cipher)),
        salt: toB64(salt),
        iv: toB64(iv),
        iterations
    }
}
