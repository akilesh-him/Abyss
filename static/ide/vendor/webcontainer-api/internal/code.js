
export async function S256(input) {

    const ascii = new TextEncoder().encode(input);
    const sha256 = new Uint8Array(await crypto.subtle.digest('SHA-256', ascii));

    return btoa(sha256.reduce((binary, byte) => binary + String.fromCodePoint(byte), ''))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

export function newCodeVerifier() {
    const random = new Uint8Array(96);
    crypto.getRandomValues(random);
    let codeVerifier = '';
    for (let i = 0; i < 32; ++i) {
        codeVerifier += nextFourChars(random[3 * i + 0], random[3 * i + 1], random[3 * i + 2]);
    }
    return codeVerifier;
}
function nextFourChars(byte1, byte2, byte3) {
    const char1 = byte1 >> 2;
    const char2 = ((byte1 & 3) << 4) | (byte2 >> 4);
    const char3 = (byte2 & 15) | ((byte3 & 192) >> 2);
    const char4 = byte3 & 63;
    return [char1, char2, char3, char4].map(unreservedCharacters).join('');
}
function unreservedCharacters(code) {
    let offset;
    if (code < 26) {
        offset = code + 65;
    }
    else if (code < 52) {
        offset = code - 26 + 97;
    }
    else if (code < 62) {
        offset = code - 52 + 48;
    }
    else {
        offset = code === 62 ? 30   : 45  ;
    }
    return String.fromCharCode(offset);
}
