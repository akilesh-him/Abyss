/*global Ultraviolet*/
const protocol = window.location.protocol === "https:" ? "wss://" : "ws://";

self.__uv$config = {
    prefix: '/uv/service/',
    bare: protocol + window.location.host + '/wisp/', // Directing UV traffic to your Wisp endpoint
    encodeUrl: Ultraviolet.codec.xor.encode,
    decodeUrl: Ultraviolet.codec.xor.decode,
    handler: '/uv/uv.handler.js',
    client: '/uv/uv.client.js',
    bundle: '/uv/uv.bundle.js',
    config: '/uv/uv.config.js',
    sw: '/uv/uv.sw.js',
};
