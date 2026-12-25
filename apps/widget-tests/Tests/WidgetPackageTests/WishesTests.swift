import Foundation
import Testing

@testable import WidgetDay

private func wish(_ id: String, _ favorite: Bool, _ at: String) -> WidgetWish {
  WidgetWish(entryId: id, favorite: favorite, at: at)
}

struct WishesTests {
  @Test("a missing, broken or non-list file reads as no wishes")
  func badFiles() {
    #expect(WidgetWishes.decode(nil) == [])
    #expect(WidgetWishes.decode(Data("not json".utf8)) == [])
    #expect(WidgetWishes.decode(Data(#"{"entryId":"w_1"}"#.utf8)) == [])
  }

  @Test("a broken wish is dropped and the rest are kept")
  func brokenWish() {
    let file = #"""
      [{"entryId":"w_1","favorite":true,"at":"2026-12-25T10:00:00.000Z"},
       {"entryId":"","favorite":true,"at":"2026-12-25T10:00:00.000Z"},
       {"entryId":"w_2","favorite":"yes","at":"2026-12-25T10:00:00.000Z"},
       {"entryId":"w_3","favorite":false,"at":"tomorrow"},
       {"entryId":"w_4","favorite":false,"at":"2026-12-25T10:00:00Z"}]
      """#
    #expect(
      WidgetWishes.decode(Data(file.utf8)).map(\.entryId) == ["w_1", "w_4"])
  }

  @Test("a wish is appended after those in the file, and a broken file starts over with it")
  func append() {
    let first = wish("w_1", true, "2026-12-25T10:00:00.000Z")
    let second = wish("w_1", false, "2026-12-25T10:01:00.000Z")
    let once = WidgetWishes.appending(first, to: nil)
    #expect(WidgetWishes.decode(WidgetWishes.appending(second, to: once)) == [first, second])
    #expect(WidgetWishes.decode(WidgetWishes.appending(first, to: Data("{".utf8))) == [first])
  }

  @Test("the latest wish for an Entry wins, and of two at one instant the later written")
  func latest() {
    let wishes = [
      wish("w_1", true, "2026-12-25T10:05:00.000Z"),
      wish("w_1", false, "2026-12-25T10:01:00.000Z"),
      wish("w_2", true, "2026-12-25T10:00:00.000Z"),
      wish("w_2", false, "2026-12-25T10:00:00Z"),
    ]
    #expect(WidgetWishes.latest(wishes) == ["w_1": true, "w_2": false])
  }

  @Test("the heart follows the latest wish, and the Favorites without one")
  func heart() {
    let favorites: Set = ["w_1", "w_2"]
    let wishes = ["w_2": false, "w_3": true]
    #expect(WidgetWishes.isFavorite("w_1", favorites: favorites, wishes: wishes))
    #expect(!WidgetWishes.isFavorite("w_2", favorites: favorites, wishes: wishes))
    #expect(WidgetWishes.isFavorite("w_3", favorites: favorites, wishes: wishes))
    #expect(!WidgetWishes.isFavorite("w_4", favorites: favorites, wishes: wishes))
  }

  @Test("the widget appends to its file and reads the taken file's wishes before it")
  func files() throws {
    let container = FileManager.default.temporaryDirectory
      .appendingPathComponent("widget-wishes-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: container, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: container) }
    let taken = wish("w_1", true, "2026-12-25T10:00:00.000Z")
    try WidgetWishes.appending(taken, to: nil)
      .write(to: container.appendingPathComponent(WidgetWishes.takenFileName))

    let new = wish("w_1", false, "2026-12-25T10:02:00.000Z")
    try WidgetWishes.append(new, in: container)
    try WidgetWishes.append(wish("w_2", true, "2026-12-25T10:03:00.000Z"), in: container)

    let read = WidgetWishes.read(in: container)
    #expect(read.map(\.entryId) == ["w_1", "w_1", "w_2"])
    #expect(WidgetWishes.latest(read) == ["w_1": false, "w_2": true])
  }
}
