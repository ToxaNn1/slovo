import Foundation
import Testing

@testable import WidgetDay

/// Kyiv, so a midnight falls where the reader's phone puts it.
private let kyiv: Calendar = {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(identifier: "Europe/Kyiv")!
  return calendar
}()

private func at(_ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
  kyiv.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute))!
}

/// A Streak of 7 days the Core wrote on 18.12, which 19.12 keeps as 7.
private let streak = WidgetStreak(on: "2026-12-18", days: 7, tomorrow: 7)

struct WidgetDayTests {
  @Test("an empty mode shows now and midnight and is built again at midnight")
  func emptyMode() {
    let schedule = WidgetDay.schedule(from: at(18, 21, 30), entries: 0, step: 300, in: kyiv)
    #expect(schedule.moments == [at(18, 21, 30), at(19, 0)])
    #expect(schedule.reload == at(19, 0))
  }

  @Test("a mode with Entries steps every five minutes to midnight and is built again then")
  func modeWithEntries() {
    let schedule = WidgetDay.schedule(from: at(18, 23, 50), entries: 3, step: 300, in: kyiv)
    #expect(schedule.moments == [at(18, 23, 50), at(18, 23, 55), at(19, 0)])
    #expect(schedule.reload == at(19, 0))
  }

  @Test("the Streak shows its days on its own day and what the next day keeps")
  func streakDays() {
    #expect(WidgetDay.streakDays(of: streak, at: at(18, 21), in: kyiv) == 7)
    #expect(WidgetDay.streakDays(of: streak, at: at(19, 0), in: kyiv) == 7)
    #expect(
      WidgetDay.streakDays(
        of: WidgetStreak(on: "2026-12-18", days: 7, tomorrow: 0), at: at(19, 0), in: kyiv) == 0)
  }

  /// The 1.0 bug: an empty Widget Mode held its midnight moment, the next
  /// day's Streak, until the app wrote again, so on the day after that the
  /// round lock-screen widget still showed a Streak already lost.
  @Test("an empty mode built again each midnight shows no Streak two days on")
  func emptyModeTwoDaysOn() {
    let first = WidgetDay.schedule(from: at(18, 21), entries: 0, step: 300, in: kyiv)
    let second = WidgetDay.schedule(from: first.reload, entries: 0, step: 300, in: kyiv)
    #expect(second.moments == [at(19, 0), at(20, 0)])
    #expect(second.moments.map { WidgetDay.streakDays(of: streak, at: $0, in: kyiv) } == [7, nil])
  }

  @Test("no Streak in the snapshot shows none")
  func noStreak() {
    #expect(WidgetDay.streakDays(of: nil, at: at(18, 12), in: kyiv) == nil)
  }

  @Test("the local date is the Kyiv day, not the UTC one")
  func localDate() {
    // 00:30 in Kyiv is still 17.12 in UTC.
    #expect(WidgetDay.localDate(at(18, 0, 30), in: kyiv) == "2026-12-18")
  }

  @Test("a timeline built mid-turn steps on the turns of the local day, not from its start")
  func alignedTurns() {
    let schedule = WidgetDay.schedule(from: at(18, 23, 47), entries: 3, step: 300, in: kyiv)
    #expect(schedule.moments == [at(18, 23, 47), at(18, 23, 50), at(18, 23, 55), at(19, 0)])
  }

  @Test("each cadence of «Нове слово» turns at its own step; once a day only at midnight")
  func cadences() {
    #expect(
      WidgetDay.schedule(from: at(18, 22, 10), entries: 3, step: WidgetCadence.hour.step, in: kyiv)
        .moments == [at(18, 22, 10), at(18, 23), at(19, 0)])
    #expect(
      WidgetDay.schedule(
        from: at(18, 23, 20), entries: 3, step: WidgetCadence.fifteenMinutes.step, in: kyiv
      ).moments == [at(18, 23, 20), at(18, 23, 30), at(18, 23, 45), at(19, 0)])
    #expect(
      WidgetDay.schedule(from: at(18, 9), entries: 3, step: WidgetCadence.day.step, in: kyiv)
        .moments == [at(18, 9), at(19, 0)])
    #expect(WidgetCadence.fiveMinutes.step == 300)
  }

  @Test("the Pinned Word's end within the day is a moment of the timeline")
  func pinnedEnd() {
    let pinned = WidgetDay.schedule(
      from: at(18, 9), entries: 3, step: WidgetCadence.day.step, until: at(18, 15, 2), in: kyiv)
    #expect(pinned.moments == [at(18, 9), at(18, 15, 2), at(19, 0)])
    let tomorrow = WidgetDay.schedule(
      from: at(18, 9), entries: 0, step: 300, until: at(19, 9), in: kyiv)
    #expect(tomorrow.moments == [at(18, 9), at(19, 0)])
  }

  private let ids = (0..<20).map { "w_\($0)" }

  @Test("a timeline built again within a turn shows the Entry it showed")
  func sameEntryOnReload() {
    let first = WidgetDay.picks(of: ids, at: [at(18, 21, 31)], step: 300, key: "allEntries", in: kyiv)
    let again = WidgetDay.picks(of: ids, at: [at(18, 21, 34)], step: 300, key: "allEntries", in: kyiv)
    #expect(first == again)
  }

  @Test("once a day keeps its Entry when the app writes the Entries in another order, or without another one")
  func sameEntryAfterWrite() throws {
    let step = WidgetCadence.day.step
    let shown = try #require(
      WidgetDay.picks(of: ids, at: [at(18, 9)], step: step, key: "allEntries", in: kyiv).first)
    let other = try #require(ids.first { $0 != shown })
    let written = ids.reversed().filter { $0 != other }
    #expect(
      WidgetDay.picks(of: written, at: [at(18, 15)], step: step, key: "allEntries", in: kyiv)
        == [shown])
  }

  @Test("in a day no Entry comes back before every one has shown")
  func everyEntryOnce() {
    let turns = (0..<20).map { at(18, 10, $0 * 5) }
    let picks = WidgetDay.picks(of: ids, at: turns, step: 300, key: "allEntries", in: kyiv)
    #expect(Set(picks) == Set(ids))
  }

  @Test("each day and each Widget Mode has its own shuffle")
  func shuffles() {
    #expect(WidgetDay.shuffle(ids, seed: "2026-12-18|a") == WidgetDay.shuffle(ids, seed: "2026-12-18|a"))
    #expect(WidgetDay.shuffle(ids, seed: "2026-12-18|a") != WidgetDay.shuffle(ids, seed: "2026-12-19|a"))
    #expect(WidgetDay.shuffle(ids, seed: "2026-12-18|a") != WidgetDay.shuffle(ids, seed: "2026-12-18|b"))
  }

  @Test("once a day shows one Entry all day")
  func oneADay() {
    let picks = WidgetDay.picks(
      of: ids, at: [at(18, 0), at(18, 12), at(18, 23, 59)], step: WidgetCadence.day.step,
      key: "x", in: kyiv)
    #expect(Set(picks).count == 1)
  }

  /// The picks both platforms keep to: Android's port of `WidgetDay` reads the
  /// same file (`apps/mobile/modules/widget`).
  @Test("the shared picks: the same day, key and ids give the same Entry on iOS and Android")
  func sharedPicks() throws {
    struct Shared: Decodable {
      struct Shuffle: Decodable { let seed: String, ids: [String] }
      struct Pick: Decodable { let at: String, step: TimeInterval, key: String, id: String }
      let timeZone: String, ids: [String], shuffle: Shuffle, picks: [Pick]
    }
    let file = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .appendingPathComponent("Fixtures/widget-day-picks.json")
    let shared = try JSONDecoder().decode(Shared.self, from: Data(contentsOf: file))
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = try #require(TimeZone(identifier: shared.timeZone))
    #expect(WidgetDay.shuffle(shared.ids, seed: shared.shuffle.seed) == shared.shuffle.ids)
    for pick in shared.picks {
      let at = try #require(WidgetClock.instant(pick.at))
      #expect(
        WidgetDay.picks(of: shared.ids, at: [at], step: pick.step, key: pick.key, in: calendar)
          == [pick.id], "at \(pick.at), every \(pick.step) s, \(pick.key)")
    }
  }
}
