const path = require('node:path')

const appSources = ['app', 'components', 'hooks', 'store', 'utils', 'constants'].map(
    (dir) => path.join(__dirname, dir) + path.sep,
)
// Only the app's own code is compiled; tests and test helpers stay plain.
const isAppSource = (filename) =>
    appSources.some((dir) => filename.startsWith(dir)) && !/\.test\.[jt]sx?$/.test(filename)

module.exports = (api) => {
    // Metro adds the React Compiler itself (app.json experiments.reactCompiler); Jest
    // doesn't, so tests add it here to run the same compiled components as the app.
    const isTest = api.env('test')
    return {
        presets: [['babel-preset-expo', { unstable_transformImportMeta: true }]],
        plugins: [
            ...(isTest
                ? [['babel-plugin-react-compiler', { panicThreshold: 'all_errors', sources: isAppSource }]]
                : []),
            'react-native-reanimated/plugin',
        ],
    }
}
