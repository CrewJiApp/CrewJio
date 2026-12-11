// A full-screen list of cities with a search box, used by the world clock and the rest timer.
import { searchCities, type City } from '@crewjio/shared';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MagnifyingGlassIcon } from '@/components/icons';
import { colors, fonts, radius, space, touch, type } from '@/theme';

export function CityPicker({ visible, title, onPick, onClose, hide }: { visible: boolean; title: string; onPick: (c: City) => void; onClose: () => void; hide?: (c: City) => boolean }) {
  const [text, setText] = useState('');
  const list = useMemo(() => searchCities(text).filter((c) => !hide?.(c)), [text, hide]);
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.header}>
          <Text style={type.title} accessibilityRole="header">
            {title}
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>
        <View style={styles.search}>
          <MagnifyingGlassIcon size={20} color={colors.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="City, country or airport code"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Search cities"
            style={styles.input}
          />
        </View>
        <FlatList
          data={list}
          keyExtractor={(c) => `${c.tz}|${c.code}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={type.small}>No city matches that. Try the country or the airport code.</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                setText('');
                onPick(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={`${item.city}, ${item.country}`}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
              <View style={styles.flex}>
                <Text style={type.bodyStrong}>{item.city}</Text>
                <Text style={type.small}>{item.country}</Text>
              </View>
              <Text style={styles.code}>{item.code}</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night, paddingHorizontal: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.md },
  close: { minHeight: touch, minWidth: touch, justifyContent: 'center', alignItems: 'flex-end' },
  closeText: { fontFamily: fonts.medium, fontSize: 17, color: colors.amber },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: space.md, marginVertical: space.md },
  input: { flex: 1, color: colors.cloud, fontFamily: fonts.medium, fontSize: 17, minHeight: 48 },
  list: { paddingBottom: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: 1, borderBottomColor: colors.border, gap: space.md },
  flex: { flex: 1 },
  code: { fontFamily: fonts.mono, fontSize: 15, color: colors.muted },
});
