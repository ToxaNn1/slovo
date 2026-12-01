// The module object itself, not an import's copy, so the capped Text and TextInput reach every
// `import { Text } from 'react-native'` of the app.
import { capTextScaling } from '@slovo/ui/text-scale';

// eslint-disable-next-line @typescript-eslint/no-require-imports
capTextScaling(require('react-native') as typeof import('react-native'));
