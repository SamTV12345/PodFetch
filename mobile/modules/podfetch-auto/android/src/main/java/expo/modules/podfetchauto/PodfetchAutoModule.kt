package expo.modules.podfetchauto

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lets the app tell the car which server to use, and forget it on logout. */
class PodfetchAutoModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PodfetchAuto")

    Function("setConnection") { serverUrl: String, apiKey: String ->
      appContext.reactContext?.let { Connection.save(it, Connection(serverUrl, apiKey)) }
    }

    Function("clearConnection") { ->
      appContext.reactContext?.let { Connection.save(it, null) }
    }
  }
}
