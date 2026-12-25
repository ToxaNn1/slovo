import ExpoModulesCore
import UIKit

/// Reads and changes the app's icon on the home screen through iOS's own
/// alternate icons. The icons are the app's asset catalog's `AppIcon-<id>`
/// sets, which the prebuild writes (plugins/app-icons.ts); the default icon
/// is iOS's `nil`. The choice belongs to the device: iOS keeps it, nothing syncs it.
public class AppIconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SlovoAppIcon")

    /// The name of the alternate icon on the home screen, or nil for the default one.
    AsyncFunction("current") { () -> String? in
      UIApplication.shared.alternateIconName
    }.runOnQueue(.main)

    /// Puts the alternate icon `name` on the home screen, or the default one for nil.
    /// iOS shows its own short message about the change. Throws when iOS refuses it.
    AsyncFunction("choose") { (name: String?, promise: Promise) in
      guard UIApplication.shared.supportsAlternateIcons else {
        promise.reject("ERR_NO_ALTERNATE_ICONS", "This device has no alternate icons")
        return
      }
      UIApplication.shared.setAlternateIconName(name) { error in
        if let error {
          promise.reject(error)
        } else {
          promise.resolve(nil)
        }
      }
    }.runOnQueue(.main)
  }
}
