import { onRequest as __api_proxykit_proxy___path___js_onRequest } from "C:\\Users\\haris\\StudioProjects\\Tardigrade-FR3\\functions\\api\\proxykit\\proxy\\[[path]].js"
import { onRequest as __roblox_webport_engine___name___js_onRequest } from "C:\\Users\\haris\\StudioProjects\\Tardigrade-FR3\\functions\\roblox\\webport\\engine\\[[name]].js"
import { onRequest as __api_ai___path___js_onRequest } from "C:\\Users\\haris\\StudioProjects\\Tardigrade-FR3\\functions\\api\\ai\\[[path]].js"
import { onRequest as __api_app_proxy___path___js_onRequest } from "C:\\Users\\haris\\StudioProjects\\Tardigrade-FR3\\functions\\api\\app-proxy\\[[path]].js"
import { onRequest as __api_roblox___path___js_onRequest } from "C:\\Users\\haris\\StudioProjects\\Tardigrade-FR3\\functions\\api\\roblox\\[[path]].js"

export const routes = [
    {
      routePath: "/api/proxykit/proxy/:path*",
      mountPath: "/api/proxykit/proxy",
      method: "",
      middlewares: [],
      modules: [__api_proxykit_proxy___path___js_onRequest],
    },
  {
      routePath: "/roblox/webport/engine/:name*",
      mountPath: "/roblox/webport/engine",
      method: "",
      middlewares: [],
      modules: [__roblox_webport_engine___name___js_onRequest],
    },
  {
      routePath: "/api/ai/:path*",
      mountPath: "/api/ai",
      method: "",
      middlewares: [],
      modules: [__api_ai___path___js_onRequest],
    },
  {
      routePath: "/api/app-proxy/:path*",
      mountPath: "/api/app-proxy",
      method: "",
      middlewares: [],
      modules: [__api_app_proxy___path___js_onRequest],
    },
  {
      routePath: "/api/roblox/:path*",
      mountPath: "/api/roblox",
      method: "",
      middlewares: [],
      modules: [__api_roblox___path___js_onRequest],
    },
  ]