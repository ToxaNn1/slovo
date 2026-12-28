import Foundation
import Testing

@testable import WidgetDay

/// The repository's root, from this file's place in it.
private let root = URL(fileURLWithPath: #filePath)
  .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
  .deletingLastPathComponent().deletingLastPathComponent()

/// The Edition's example snapshot, which carries the widget package's fields.
private let newExample = root.appendingPathComponent("editions/uk/widget-snapshot.example.json")
/// The example as widget 1.0.1 shipped with it, before the widget package.
private let oldExample = root.appendingPathComponent(
  "apps/widget-tests/Fixtures/widget-snapshot-1.0.1.json")

private func data(_ url: URL) throws -> Data { try Data(contentsOf: url) }

/// Widget 1.0.1's decoder, frozen as it shipped: the phones that keep it read
/// the snapshots the new app writes.
private struct Frozen101Snapshot: Decodable {
  let format: Int
  let editionId: String
  let onboardingFinished: Bool
  let entries: [Frozen101Entry]
  let allEntries: [String]
  let favorites: [String]
  let collections: [Frozen101Collection]
  let linkKey: String?
  let wordOfTheDaySeenOn: String?
  let streak: Frozen101Streak?
  let dailyGoal: Frozen101DailyGoal?
  let lockScreenWidget: Bool?
}

private struct Frozen101Entry: Decodable, Hashable {
  let id: String
  let headline: String
  let secondLine: String
  let voiceOver: String
  let example: String?
}

private struct Frozen101DailyGoal: Decodable, Hashable {
  let on: String
  let seen: Int
  let goal: Int
}

private struct Frozen101Collection: Decodable {
  let id: String
  let name: String
  let entryIds: [String]
}

private struct Frozen101Streak: Decodable, Hashable {
  let on: String
  let days: Int
  let tomorrow: Int
}

struct SnapshotTests {
  @Test("widget 1.0.1 reads a snapshot with the widget package's fields")
  func oldWidgetReadsNewSnapshot() throws {
    let snapshot = try JSONDecoder().decode(Frozen101Snapshot.self, from: data(newExample))
    #expect(snapshot.format == 1)
    #expect(snapshot.entries.map(\.id).contains("w_0pdu2p"))
    #expect(snapshot.streak?.days == 5)
  }

  @Test("the new widget reads a snapshot written before the widget package")
  func newWidgetReadsOldSnapshot() throws {
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: data(oldExample))
    #expect(snapshot.format == WidgetSnapshot.readableFormat)
    #expect(snapshot.buttons == nil)
    #expect(snapshot.categories == nil)
    #expect(snapshot.quiz == nil)
    #expect(snapshot.pinned == nil)
    #expect(snapshot.category("emotions-character") == nil)
    #expect(snapshot.pinnedEntry(at: Date(timeIntervalSince1970: 0)) == nil)
  }

  @Test("the new widget reads the buttons, the Word Categories, the quiz and the Pinned Word")
  func newWidgetReadsNewSnapshot() throws {
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: data(newExample))
    #expect(snapshot.buttons == true)
    #expect(snapshot.categories?.map(\.id) == ["emotions-character", "nature-weather", "history-antiquity"])
    #expect(snapshot.quiz?.first?.options.count == 4)
    #expect(snapshot.quiz?.first?.answer == 1)
    #expect(snapshot.quiz?.first?.voiceOver[1] == "зажура")
  }

  @Test("Category mode shows the chosen Word Category's Entries, and none for an unknown or unchosen one")
  func categoryEntries() throws {
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: data(newExample))
    let category = try #require(snapshot.category("emotions-character"))
    #expect(snapshot.entries(category.entryIds).map(\.id) == ["w_1chxjr", "w_1xfni6", "w_1zahnw"])
    #expect(category.name == "Емоції та характер")
    #expect(snapshot.category("gone") == nil)
    #expect(snapshot.category(nil) == nil)
  }

  @Test("the Pinned Word shows until its instant and not from it on")
  func pinnedUntil() throws {
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: data(newExample))
    let until = try #require(WidgetClock.instant("2026-10-17T06:04:00.000Z"))
    let pinned = try #require(snapshot.pinnedEntry(at: until.addingTimeInterval(-1)))
    #expect(pinned.entry.id == "w_0pdu2p")
    #expect(pinned.until == until)
    #expect(snapshot.pinnedEntry(at: until) == nil)
  }

  @Test("a Pinned Word whose Entry is not among the entries shows not")
  func pinnedUnknownEntry() throws {
    var json = try #require(
      JSONSerialization.jsonObject(with: data(newExample)) as? [String: Any])
    json["pinned"] = ["entryId": "w_missing", "until": "2099-01-01T00:00:00Z"]
    let snapshot = try JSONDecoder().decode(
      WidgetSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    #expect(snapshot.pinnedEntry(at: Date(timeIntervalSince1970: 0)) == nil)
  }

  @Test("the heart of a Pinned Word outside the Mix is filled when it is a Favorite")
  func pinnedFavorite() throws {
    var json = try #require(
      JSONSerialization.jsonObject(with: data(newExample)) as? [String: Any])
    json["favorites"] = ["w_1chxjr"]
    json["pinned"] = ["entryId": "w_0pdu2p", "until": "2099-01-01T00:00:00Z"]
    let plain = try JSONDecoder().decode(
      WidgetSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    #expect(plain.filledHearts == ["w_1chxjr"])
    json["pinned"] = ["entryId": "w_0pdu2p", "until": "2099-01-01T00:00:00Z", "favorite": true]
    let favorite = try JSONDecoder().decode(
      WidgetSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    #expect(favorite.filledHearts == ["w_1chxjr", "w_0pdu2p"])
    #expect(favorite.favorites == ["w_1chxjr"])
  }

  @Test("an Own Word is told from the Entries by its id")
  func ownWord() throws {
    var json = try #require(
      JSONSerialization.jsonObject(with: data(newExample)) as? [String: Any])
    let entry = ["kind": "ownWord", "id": "own-abc", "headline": "накастлик", "secondLine": "Тумбочка.", "voiceOver": "накастлик, Тумбочка."]
    json["entries"] = [entry]
    let own = try JSONDecoder().decode(
      WidgetSnapshot.self, from: JSONSerialization.data(withJSONObject: json))
    #expect(own.entries.map(\.isOwnWord) == [true])
    let snapshot = try JSONDecoder().decode(WidgetSnapshot.self, from: data(newExample))
    #expect(snapshot.entries.allSatisfy { !$0.isOwnWord })
  }

  @Test("an instant reads with or without fractions of a second and writes as the contracts read it")
  func instants() {
    #expect(WidgetClock.instant("2026-12-25T19:11:01Z") == Date(timeIntervalSince1970: 1_798_225_861))
    #expect(
      WidgetClock.instant("2026-12-25T19:11:01.500Z") == Date(timeIntervalSince1970: 1_798_225_861.5))
    #expect(WidgetClock.text(Date(timeIntervalSince1970: 1_798_225_861.5)) == "2026-12-25T19:11:01.500Z")
    #expect(WidgetClock.instant("yesterday") == nil)
  }
}
