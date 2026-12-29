// React Native's resolver from the preset for everything, except that Reanimated and
// Worklets load the web (non-native) build of some files, which runs in Node.
const presetResolver = require(require('jest-expo/jest-preset').resolver)
const reanimatedResolver = require('react-native-reanimated/jest/resolver')

module.exports = (request, options) =>
    /react-native-(reanimated|worklets)/.test(options.basedir) || request.startsWith('react-native-worklets')
        ? reanimatedResolver(request, options)
        : presetResolver(request, options)
