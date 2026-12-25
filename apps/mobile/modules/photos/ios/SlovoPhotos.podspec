# The app's own Photos module, linked by Expo's autolinking
# from apps/mobile/modules.
Pod::Spec.new do |s|
  s.name           = 'SlovoPhotos'
  s.version        = '1.0.0'
  s.summary        = 'Adds the image of a Share Card to the photo library.'
  s.author         = 'SLOVO'
  s.homepage       = 'https://github.com/ToxaNn1/slovo'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Photos'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.swift'
end
