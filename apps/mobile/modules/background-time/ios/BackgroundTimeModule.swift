import ExpoModulesCore
import UIKit

/// Asks iOS to keep the app running for a piece of work it finishes after the reader left it.
/// Without the ask iOS suspends the app within a second or two, in the middle of a file write.
public class BackgroundTimeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SlovoBackgroundTime")

    /// Starts the ask and returns its id, which `end` takes; 0 when iOS gives no time.
    Function("begin") { () -> Int in
      let application = UIApplication.shared
      var task = UIBackgroundTaskIdentifier.invalid
      task = application.beginBackgroundTask(withName: "SlovoBackgroundTime") {
        // iOS stops an app that keeps the ask past its time, so it ends here, whatever JavaScript does.
        application.endBackgroundTask(task)
      }
      return task.rawValue
    }

    Function("end") { (id: Int) in
      let task = UIBackgroundTaskIdentifier(rawValue: id)
      guard task != .invalid else { return }
      UIApplication.shared.endBackgroundTask(task)
    }
  }
}
