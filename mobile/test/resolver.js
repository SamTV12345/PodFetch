// React Native's resolver from the preset, plus what react-native-worklets/jest/resolver
// does: load the web (non-native) build of worklets, which runs in Node.
const presetResolver = require(require('jest-expo/jest-preset').resolver)

module.exports = (request, options) => {
    if (options.basedir.includes('react-native-worklets') || request.includes('react-native-worklets')) {
        options = { ...options, extensions: options.extensions?.filter((extension) => !extension.includes('native')) }
    }
    return presetResolver(request, options)
}
