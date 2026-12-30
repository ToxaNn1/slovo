import Foundation
import Testing

@testable import DailyWallpaperDay

/// Kyiv, so a local day starts where the reader's phone puts it.
private let kyiv: Calendar = {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(identifier: "Europe/Kyiv")!
  return calendar
}()

private func at(_ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
  kyiv.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute))!
}

/// The file as the app writes it: today and the mornings ahead.
private let file = DailyWallpaperFile(days: [
  .init(date: "2026-12-25", picture: "daily-wallpaper-2026-12-25.jpg"),
  .init(date: "2026-12-26", picture: "daily-wallpaper-2026-12-26.jpg"),
])

/// A fresh App Group container holding `files`, each with a few bytes.
private func container(_ files: [String: String]) throws -> URL {
  let url = FileManager.default.temporaryDirectory
    .appendingPathComponent(UUID().uuidString, isDirectory: true)
  try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
  for (name, contents) in files {
    try Data(contents.utf8).write(to: url.appendingPathComponent(name))
  }
  return url
}

private let json = """
  {"days":[{"date":"2026-12-25","picture":"daily-wallpaper-2026-12-25.jpg"},\
  {"date":"2026-12-26","picture":"daily-wallpaper-2026-12-26.jpg"}]}
  """

struct DailyWallpaperDayTests {
  @Test("today's picture is the one of the local date")
  func today() {
    #expect(DailyWallpaperDay.picture(in: file, at: at(26, 7), in: kyiv) == "daily-wallpaper-2026-12-26.jpg")
  }

  @Test("just after a local midnight it is already the new day's picture")
  func afterMidnight() {
    #expect(DailyWallpaperDay.picture(in: file, at: at(26, 0, 1), in: kyiv) == "daily-wallpaper-2026-12-26.jpg")
    #expect(DailyWallpaperDay.picture(in: file, at: at(25, 23, 59), in: kyiv) == "daily-wallpaper-2026-12-25.jpg")
  }

  @Test("a phone set to the Buddhist or the Japanese calendar finds today's picture all the same")
  func otherCalendars() {
    for identifier in [Calendar.Identifier.buddhist, .japanese] {
      var calendar = Calendar(identifier: identifier)
      calendar.timeZone = kyiv.timeZone
      #expect(DailyWallpaperDay.localDate(at(26, 7), in: calendar) == "2026-12-26")
      #expect(DailyWallpaperDay.picture(in: file, at: at(26, 7), in: calendar) == "daily-wallpaper-2026-12-26.jpg")
    }
  }

  @Test("a day the file has no Word for has no picture, never an earlier day's")
  func noWordToday() {
    #expect(DailyWallpaperDay.picture(in: file, at: at(27, 7), in: kyiv) == nil)
  }

  @Test("a picture name that leaves the container is no picture")
  func notAFileName() {
    let bad = DailyWallpaperFile(days: [.init(date: "2026-12-25", picture: "../secret.jpg")])
    #expect(DailyWallpaperDay.picture(in: bad, at: at(25, 7), in: kyiv) == nil)
  }

  @Test("the container's file gives today's picture when it is there")
  func fromContainer() throws {
    let url = try container([
      DailyWallpaperDay.fileName: json, "daily-wallpaper-2026-12-25.jpg": "jpg",
    ])
    #expect(
      DailyWallpaperDay.pictureURL(in: url, at: at(25, 7), in: kyiv)
        == url.appendingPathComponent("daily-wallpaper-2026-12-25.jpg"))
  }

  @Test("a listed picture that is missing gives none")
  func missingPicture() throws {
    let url = try container([DailyWallpaperDay.fileName: json])
    #expect(DailyWallpaperDay.pictureURL(in: url, at: at(25, 7), in: kyiv) == nil)
  }

  @Test("while the app renames the staged file, the staged one is read")
  func stagedFile() throws {
    let url = try container([
      DailyWallpaperDay.stagedFileName: json, "daily-wallpaper-2026-12-26.jpg": "jpg",
    ])
    #expect(
      DailyWallpaperDay.pictureURL(in: url, at: at(26, 7), in: kyiv)
        == url.appendingPathComponent("daily-wallpaper-2026-12-26.jpg"))
  }

  @Test("a file written with the switch off says so, and gives no picture")
  func switchedOff() throws {
    let url = try container([DailyWallpaperDay.fileName: #"{"days":[],"switchedOff":true}"#])
    #expect(DailyWallpaperDay.switchedOff(in: url))
    #expect(DailyWallpaperDay.pictureURL(in: url, at: at(25, 7), in: kyiv) == nil)
  }

  @Test("a file an earlier app wrote, without the switch, is on")
  func olderFileIsOn() throws {
    let url = try container([
      DailyWallpaperDay.fileName: json, "daily-wallpaper-2026-12-25.jpg": "jpg",
    ])
    #expect(!DailyWallpaperDay.switchedOff(in: url))
    #expect(DailyWallpaperDay.switchedOff(in: try container([:])) == false)
    #expect(
      DailyWallpaperDay.pictureURL(in: url, at: at(25, 7), in: kyiv)
        == url.appendingPathComponent("daily-wallpaper-2026-12-25.jpg"))
  }

  @Test("no file, or one that does not parse, gives none")
  func noFile() throws {
    #expect(DailyWallpaperDay.pictureURL(in: try container([:]), at: at(25, 7), in: kyiv) == nil)
    let broken = try container([DailyWallpaperDay.fileName: "{"])
    #expect(DailyWallpaperDay.pictureURL(in: broken, at: at(25, 7), in: kyiv) == nil)
  }
}
