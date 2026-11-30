/* bare-mux 2.x and epoxy-transport 3.x disagree about header shapes; see
   /browser/header-shapes.mjs for the conversion and why it is needed.
   Scramjet v2 keeps importing /epoxy/index.mjs directly and gets the native
   pair protocol. */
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
