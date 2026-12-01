import createClient, {type Middleware} from "openapi-fetch";
import createTanstackQueryClient from "openapi-react-query";
import type {paths} from "../../schema";
import {APIError} from "./ErrorDefinition";
import { enqueueSnackbar } from "@/utils/toast";
import i18n from "../language/i18n";
import {getConfigFromHtmlFile} from "./config";


const origin = window.location.protocol + "//" + window.location.hostname + ":" + window.location.port

/** The API's base URL: the origin, plus the sub directory PodFetch runs under (everything before `/ui/`). */
export const apiURL: string = window.location.pathname.startsWith("/ui")
    ? origin
    : origin + "/" + /\/([^/]+)\/ui\//.exec(window.location.href)![1]
export const uiURL = origin + "/ui"

export const client = createClient<paths>({ baseUrl: apiURL });


export const HEADER_TO_USE: Record<string, string> = {
    "Content-Type": "application/json"
}


const configObj = getConfigFromHtmlFile()

function isJsonString(str: string) {
    try {
        JSON.parse(str);
    } catch {
        return false;
    }
    return true;
}

const authMiddleware: Middleware = {
    async onRequest({ request}) {
        const auth = localStorage.getItem('auth') || sessionStorage.getItem('auth')
        Object.entries(HEADER_TO_USE).forEach(([key, value]) => {
            request.headers.set(key, value)
        })
        if (auth && configObj && configObj.basicAuth) {
            request.headers.set('Authorization', 'Basic '+ auth)
        } else if (auth && configObj && configObj.oidcConfigured) {
            request.headers.set('Authorization', 'Bearer '+ auth)
        }
        return request;
    },
    async onResponse({ response }) {
        if (!response.ok) {
            if (response.body != null) {
                const textData = await response.text()
                if (isJsonString(textData)) {
                    const e = JSON.parse(textData)
                    enqueueSnackbar(i18n.t(e.errorCode, e.arguments) as string, {variant: 'error'})
                    throw new APIError(e)
                } else {
                    throw new Error("Request failed: " + (textData || response.statusText));
                }
            }
        }
        return response;
    },
};

client.use(authMiddleware)

export const $api = createTanstackQueryClient(client);
