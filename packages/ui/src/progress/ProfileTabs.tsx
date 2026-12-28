import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useEdition } from '../providers/EditionProvider';
import { useTokens } from '../providers/TokensProvider';
import { profileScreen, profileTabs, roleTextSize, typeStyle } from '../tokens';

/** The Profile's tabs over a rule, the open one bold over its slanted accent bar (`Ufull`, `Userie`). */
export function ProfileTabs<Tab extends string>({
  tabs,
  open,
  onOpen,
}: {
  tabs: readonly { readonly id: Tab; readonly label: string }[];
  open: Tab;
  onOpen: (tab: Tab) => void;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  return (
    <View accessibilityRole="tablist" style={[styles.tabs, { borderBottomColor: colors.line }]}>
      {tabs.map(({ id, label }) => {
        const selected = id === open;
        const role = selected ? 'profileTabOpen' : 'profileTab';
        return (
          <Pressable
            key={id}
            testID={`profile-tab-${id}`}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            {...voice}
            onPress={() => {
              onOpen(id);
            }}
            style={styles.tab}
          >
            <Text
              {...roleTextSize(role)}
              numberOfLines={1}
              style={[typeStyle(role, tokens), { color: selected ? colors.ink : colors.muted }]}
            >
              {label}
            </Text>
            {selected && <View style={[styles.bar, { backgroundColor: colors.accent }]} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: profileScreen.rule },
  tab: { flex: 1, height: profileTabs.height, alignItems: 'center', justifyContent: 'center' },
  bar: {
    position: 'absolute',
    left: profileTabs.bar.inset,
    right: profileTabs.bar.inset,
    bottom: profileTabs.bar.bottom,
    height: profileTabs.bar.height,
    transform: [{ skewX: profileScreen.barSkew }],
  },
});
