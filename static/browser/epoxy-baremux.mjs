
import EpoxyTransport from "/epoxy/index.mjs";
import { requestPairs, responseHeaders } from "./header-shapes.mjs";

export default class BareMuxEpoxyTransport extends EpoxyTransport {
  async request(remote, method, body, headers, signal) {
    var response = await super.request(remote, method, body, requestPairs(headers), signal);
    return {
      body: response.body,
      headers: responseHeaders(response.headers),
      status: response.status,
      statusText: response.statusText,
    };
  }
}
