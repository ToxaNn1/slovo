import AppIntents
import UIKit
import UniformTypeIdentifiers

// The App Intents open the app on a route, but the daily wallpaper intent,
// which hands a Shortcuts automation today's picture. The prebuild
// (plugins/app-intents.ts) copies this file and DailyWallpaperDay.swift into
// the app's target, beside the App Shortcuts it makes from the Edition's
// strings with each intent's `route`; the titles are keys of the app's
// Localizable.strings.

/// Opens the app's link `<scheme>://<route>` as the app opens every link from
/// outside. The scheme is the Edition's, which the app config writes into Info.plist.
@MainActor
private func openRoute(_ route: String) {
  guard
    let scheme = Bundle.main.object(forInfoDictionaryKey: "SlovoLinkScheme") as? String,
    let link = URL(string: "\(scheme)://\(route)")
  else { return }
  let application = UIApplication.shared
  // Through the app delegate, so expo-linking keeps it as the initial URL on a cold start.
  _ = application.delegate?.application?(application, open: link, options: [:])
}

/// Opens the app on the Word of the Day card.
struct WordOfTheDayIntent: AppIntent {
  static let title: LocalizedStringResource = "appIntents.wordOfTheDay"
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    openRoute(Self.route)
    return .result()
  }
}

/// Why the daily wallpaper intent has no picture, in the app's Localizable.strings.
enum DailyWallpaperError: Error, CustomLocalizedStringResourceConvertible {
  /// The daily wallpaper file has no picture for today.
  case noWordToday
  /// The app last wrote the file with the `dailyWallpaper` switch off.
  case switchedOff

  var localizedStringResource: LocalizedStringResource {
    switch self {
    case .noWordToday: "appIntents.dailyWallpaper.noWord"
    case .switchedOff: "appIntents.dailyWallpaper.switchedOff"
    }
  }
}

/// The daily wallpaper intent: today's picture (by the local date) from the
/// daily wallpaper file in the App Group (the Gregorian date at the phone's
/// time zone, whatever calendar it shows), as a file for the set-wallpaper
/// action of a Shortcuts automation. It runs in the background without
/// opening the app and reads only the App Group, so it works offline.
struct DailyWallpaperIntent: AppIntent {
  static let title: LocalizedStringResource = "appIntents.dailyWallpaper"
  static let openAppWhenRun = false

  func perform() async throws -> some IntentResult & ReturnsValue<IntentFile> {
    guard
      let group = Bundle.main.object(forInfoDictionaryKey: "SlovoAppGroup") as? String,
      let container = FileManager.default.containerURL(
        forSecurityApplicationGroupIdentifier: group)
    else { throw DailyWallpaperError.noWordToday }
    if DailyWallpaperDay.switchedOff(in: container) { throw DailyWallpaperError.switchedOff }
    guard
      let url = DailyWallpaperDay.pictureURL(in: container, at: .now, in: .current),
      let data = try? Data(contentsOf: url)
    else { throw DailyWallpaperError.noWordToday }
    return .result(value: IntentFile(data: data, filename: url.lastPathComponent, type: .jpeg))
  }
}

/// Opens the app on the Game.
struct OpenGameIntent: AppIntent {
  static let title: LocalizedStringResource = "appIntents.openGame"
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    openRoute(Self.route)
    return .result()
  }
}
