import type { components } from '../../schema'

type ConfigModel = components['schemas']['ConfigModel']

export const getConfigFromHtmlFile = (): ConfigModel | undefined => {
    const config = document.getElementById('config')

    const dataJson = config?.getAttribute('data-config')

    let configObj: ConfigModel | undefined

    if (dataJson) {
        configObj = JSON.parse(dataJson)
    }
    return configObj
}

/** Keeps the config the page was loaded with up to date after a setting changed. */
export const updateConfigInHtmlFile = (patch: Partial<ConfigModel>) => {
    const config = getConfigFromHtmlFile()
    if (config) {
        document.getElementById('config')?.setAttribute('data-config', JSON.stringify({ ...config, ...patch }))
    }
}
