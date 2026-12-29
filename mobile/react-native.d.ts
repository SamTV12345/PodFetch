// React Native 0.87 dropped `NativeMethods` from its types. The types of
// @react-native-masked-view/masked-view 0.3.2 still extend it.
import 'react-native'

declare module 'react-native' {
    interface NativeMethods {}
}
