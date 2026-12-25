import ExpoModulesCore
import Photos

/// Adds the image of a Share Card to the photo library. It asks for the
/// add-only access alone, so the app can never read the reader's photos.
public class PhotosModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SlovoPhotos")

    /// Adds the image file at a `file://` URL and returns «saved», or «denied»
    /// when the reader gave no access; iOS asks them only the first time.
    /// Throws when the library refuses the file.
    AsyncFunction("addImage") { (file: URL) async throws -> String in
      let access = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
      guard access == .authorized || access == .limited else { return "denied" }
      try await PHPhotoLibrary.shared().performChanges {
        PHAssetCreationRequest.forAsset().addResource(with: .photo, fileURL: file, options: nil)
      }
      return "saved"
    }
  }
}
