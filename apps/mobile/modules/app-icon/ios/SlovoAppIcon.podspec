# The app's own app icon module, linked by Expo's autolinking
# from apps/mobile/modules.
Pod::Spec.new do |s|
  s.name           = 'SlovoAppIcon'
  s.version        = '1.0.0'
  s.summary        = 'Reads and changes the home screen icon of the app.'
  s.author         = 'SLOVO'
  s.homepage       = 'https://github.com/ToxaNn1/slovo'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'UIKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.swift'
end
