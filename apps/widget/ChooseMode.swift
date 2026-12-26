import AppIntents
import WidgetKit

/// The Widget Mode a widget shows, chosen when the reader edits the widget.
/// Each widget keeps its own; a new one starts in Усі слова.
enum ModeChoice: String, AppEnum {
  case favorites
  case collection
  case category
  case allEntries

  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "modeTitle")
  static let caseDisplayRepresentations: [ModeChoice: DisplayRepresentation] = [
    .favorites: DisplayRepresentation(title: "modeFavorites"),
    .collection: DisplayRepresentation(title: "modeCollection"),
    .category: DisplayRepresentation(title: "modeCategory"),
    .allEntries: DisplayRepresentation(title: "modeAllEntries"),
  ]
}

/// The widget's background, «Тло», chosen beside its Widget Mode.
/// Each widget keeps its own; a new one starts in Авто, which follows the
/// phone's light or dark appearance.
enum BackgroundChoice: String, AppEnum {
  case auto
  case light
  case dark
  case parchment
  case blue

  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "backgroundTitle")
  static let caseDisplayRepresentations: [BackgroundChoice: DisplayRepresentation] = [
    .auto: DisplayRepresentation(title: "backgroundAuto"),
    .light: DisplayRepresentation(title: "backgroundLight"),
    .dark: DisplayRepresentation(title: "backgroundDark"),
    .parchment: DisplayRepresentation(title: "backgroundParchment"),
    .blue: DisplayRepresentation(title: "backgroundBlue"),
  ]
}

/// «Нове слово»: how long each Entry stays on the home screen. A new widget,
/// and one set up before the choice existed, starts at five minutes. While the
/// snapshot has no Word Categories, Category mode is off and every widget
/// keeps five minutes.
enum FrequencyChoice: String, AppEnum {
  case fiveMinutes
  case fifteenMinutes
  case hour
  case day

  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "frequencyTitle")
  static let caseDisplayRepresentations: [FrequencyChoice: DisplayRepresentation] = [
    .fiveMinutes: DisplayRepresentation(title: "frequencyFiveMinutes"),
    .fifteenMinutes: DisplayRepresentation(title: "frequencyFifteenMinutes"),
    .hour: DisplayRepresentation(title: "frequencyHour"),
    .day: DisplayRepresentation(title: "frequencyDay"),
  ]

  var cadence: WidgetCadence {
    switch self {
    case .fiveMinutes: .fiveMinutes
    case .fifteenMinutes: .fifteenMinutes
    case .hour: .hour
    case .day: .day
    }
  }
}

/// A Word Category the widget's picker lists, keyed by its id.
struct CategoryChoice: AppEntity {
  let id: String
  /// Its name in the latest snapshot, or nil once the snapshot holds it no
  /// more: the widget shows Усі слова.
  let name: String?

  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "categoryTitle")
  static let defaultQuery = CategoryQuery()

  var displayRepresentation: DisplayRepresentation {
    guard let name else { return DisplayRepresentation(title: "modeAllEntries") }
    return DisplayRepresentation(title: "\(name)")
  }
}

/// The Word Categories of the latest snapshot, in the Edition's order; none while Category mode is off.
struct CategoryQuery: EntityQuery {
  func entities(for identifiers: [CategoryChoice.ID]) async throws -> [CategoryChoice] {
    let snapshot = SnapshotStore.latest()
    return identifiers.map { CategoryChoice(id: $0, name: snapshot?.category($0)?.name) }
  }

  func suggestedEntities() async throws -> [CategoryChoice] {
    (SnapshotStore.latest()?.categories ?? []).map { CategoryChoice(id: $0.id, name: $0.name) }
  }

  func defaultResult() async -> CategoryChoice? {
    try? await suggestedEntities().first
  }
}

/// A Collection the widget's picker lists, keyed by its id, so a renamed
/// Collection stays chosen and shows its new name.
struct CollectionChoice: AppEntity {
  let id: String
  /// Its name in the latest snapshot, or nil once the snapshot holds no
  /// Collection with this id: the Collection was deleted.
  let name: String?

  static let typeDisplayRepresentation = TypeDisplayRepresentation(name: "collectionTitle")
  static let defaultQuery = CollectionQuery()

  var displayRepresentation: DisplayRepresentation {
    guard let name else { return DisplayRepresentation(title: "deletedCollection") }
    return DisplayRepresentation(title: "\(name)")
  }
}

/// The Collections of the latest snapshot, in their own order, newest first.
struct CollectionQuery: EntityQuery {
  func entities(for identifiers: [CollectionChoice.ID]) async throws -> [CollectionChoice] {
    let snapshot = SnapshotStore.latest()
    // An id the snapshot no longer holds stays chosen, so the widget can say
    // its Collection was deleted instead of quietly forgetting the choice.
    return identifiers.map { CollectionChoice(id: $0, name: snapshot?.collection($0)?.name) }
  }

  func suggestedEntities() async throws -> [CollectionChoice] {
    (SnapshotStore.latest()?.collections ?? []).map { CollectionChoice(id: $0.id, name: $0.name) }
  }

  func defaultResult() async -> CollectionChoice? {
    try? await suggestedEntities().first
  }
}

/// The widget's configuration: its Widget Mode, for Колекція which
/// Collection, for Категорія which Word Category, its «Нове слово» and its
/// «Тло». The parameters added later have defaults, so a widget set up
/// before keeps its mode and «Тло».
struct ChooseMode: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "modeTitle"

  @Parameter(title: "modeTitle", default: .allEntries)
  var mode: ModeChoice

  @Parameter(title: "collectionTitle")
  var collection: CollectionChoice?

  @Parameter(title: "categoryTitle")
  var category: CategoryChoice?

  @Parameter(title: "frequencyTitle", default: .fiveMinutes)
  var frequency: FrequencyChoice

  @Parameter(title: "backgroundTitle", default: .auto)
  var background: BackgroundChoice

  static var parameterSummary: some ParameterSummary {
    Switch(\ChooseMode.$mode) {
      Case(ModeChoice.collection) {
        Summary {
          \.$mode
          \.$collection
          \.$frequency
          \.$background
        }
      }
      Case(ModeChoice.category) {
        Summary {
          \.$mode
          \.$category
          \.$frequency
          \.$background
        }
      }
      DefaultCase {
        Summary {
          \.$mode
          \.$frequency
          \.$background
        }
      }
    }
  }
}

/// The Widget Quiz's configuration: its «Тло» alone.
struct ChooseBackground: WidgetConfigurationIntent {
  static let title: LocalizedStringResource = "backgroundTitle"

  @Parameter(title: "backgroundTitle", default: .auto)
  var background: BackgroundChoice
}
