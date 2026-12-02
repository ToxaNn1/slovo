import CoreSpotlight
import ExpoModulesCore

/// The notification React Native's `RCTLinkingManager` posts for every link it opens; the JS
/// `Linking` `url` event, which Expo Router follows while the app runs, comes from it. The name is
/// private to `RCTLinkingManager.mm`; expo-router and Expo's `SceneEventForwarder` spell it the same.
private let reactNativeOpenURL = Notification.Name("RCTOpenURLNotification")

/// Turns a tap on a search result into the link of its route, `<scheme>://<route>`,
/// and opens it as the app opens every link from outside. The scheme
/// is the Edition's, which the app config writes into Info.plist.
public class SpotlightAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    guard
      userActivity.activityType == CSSearchableItemActionType,
      let route = userActivity.userInfo?[CSSearchableItemActivityIdentifier] as? String,
      let scheme = Bundle.main.object(forInfoDictionaryKey: "SlovoLinkScheme") as? String,
      let link = URL(string: "\(scheme)://\(route)")
    else { return false }
    open(link, in: application)
    return true
  }

  /// Under the scene life cycle the app delegate's `application(_:open:options:)` reaches only the
  /// subscribers, never `RCTLinkingManager`. The subscribers still matter: expo-linking keeps the link
  /// as the initial URL Expo Router reads on a cold start. A running app hears of the link only from
  /// `RCTLinkingManager`'s notification, so post it unless the app delegate already did.
  private func open(_ link: URL, in application: UIApplication) {
    let url = link.absoluteString
    let announcement = Announcement(of: url)
    _ = application.delegate?.application?(application, open: link, options: [:])
    if !announcement.heard {
      NotificationCenter.default.post(name: reactNativeOpenURL, object: self, userInfo: ["url": url])
    }
  }
}

/// Hears whether `RCTLinkingManager` announced one link while it is alive.
private final class Announcement: NSObject {
  private let url: String
  private(set) var heard = false

  init(of url: String) {
    self.url = url
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(linkOpened(_:)),
      name: reactNativeOpenURL,
      object: nil
    )
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  @objc private func linkOpened(_ notification: Notification) {
    heard = heard || notification.userInfo?["url"] as? String == url
  }
}
