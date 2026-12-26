import Foundation

/// The daily wallpaper file as the app writes it into the App Group
/// (`src/wallpaper/daily-wallpaper-file.ts`): each local date it drew a
/// wallpaper for and the name of that day's picture beside the file.
struct DailyWallpaperFile: Decodable, Hashable {
  struct Day: Decodable, Hashable {
    /// The local date, `yyyy-MM-dd`.
    let date: String
    /// The picture's file name in the same container.
    let picture: String
  }

  let days: [Day]
}

/// Which picture the daily wallpaper intent hands over on a local
/// day. Only Foundation, so its tests run without Xcode (`apps/widget-tests`).
enum DailyWallpaperDay {
  static let fileName = "daily-wallpaper.json"
  static let stagedFileName = "daily-wallpaper.staged.json"

  /// The local date of `date` as the app writes it: `yyyy-MM-dd` in the
  /// Gregorian calendar at the time zone of `calendar`, whatever calendar the
  /// reader chose (Buddhist, Japanese …), as the widget reads its day.
  static func localDate(_ date: Date, in calendar: Calendar) -> String {
    var gregorian = Calendar(identifier: .gregorian)
    gregorian.timeZone = calendar.timeZone
    let day = gregorian.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
  }

  /// The name of the picture for the local day of `date`, or nil when the
  /// file has none for it: never an earlier day's Word. A name that is not
  /// a plain file name is no picture.
  static func picture(in file: DailyWallpaperFile, at date: Date, in calendar: Calendar)
    -> String?
  {
    let today = localDate(date, in: calendar)
    guard let day = file.days.first(where: { $0.date == today }),
      !day.picture.isEmpty, !day.picture.contains("/"), day.picture != "..", day.picture != "."
    else { return nil }
    return day.picture
  }

  /// Today's picture in the App Group's `container`, or nil when there is
  /// none. The file is read again after the staged one, as the app's rename
  /// may finish between the first two reads.
  static func pictureURL(
    in container: URL, at date: Date, in calendar: Calendar,
    fileManager: FileManager = .default
  ) -> URL? {
    for name in [fileName, stagedFileName, fileName] {
      guard
        let data = try? Data(contentsOf: container.appendingPathComponent(name)),
        let file = try? JSONDecoder().decode(DailyWallpaperFile.self, from: data)
      else { continue }
      guard let picture = picture(in: file, at: date, in: calendar) else { return nil }
      let url = container.appendingPathComponent(picture)
      return fileManager.fileExists(atPath: url.path) ? url : nil
    }
    return nil
  }
}
