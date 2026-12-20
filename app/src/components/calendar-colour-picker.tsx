// "Colours" panel under the roster calendar: one row per kind of day (flights, training, AL...),
// each with a row of colours to pick from. Picks are saved on this phone only.
import { COLOUR_KEYS, type ColourKey, type Role } from '@crewjio/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CALENDAR_PALETTE, COLOUR_LABELS, DEFAULT_CELL, cellStyle, useCalendarColours } from '@/lib/calendar-colours';
import { colors, fonts, radius, space, touch, type } from '@/theme';

/** Which kinds of day each role has: people who are not crew only have work, holiday and free days. */
export function coloursFor(role: Role): ColourKey[] {
  return role === 'partner' ? ['busy', 'holiday', 'off'] : COLOUR_KEYS;
}

export function CalendarColourPicker({ role }: { role: Role }) {
  const { picks, pick, reset } = useCalendarColours();
  const keys = coloursFor(role);
  const anyPicked = keys.some((k) => picks[k]);
  return (
    <View style={styles.box}>
      <Text style={type.small}>Pick a colour for each kind of day. It only changes your own calendar, on this phone.</Text>
      {keys.map((key) => {
        const current = cellStyle(key, picks);
        return (
          <View key={key} style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={COLOUR_LABELS[key]}>
            <View style={styles.labelRow}>
              <View style={[styles.preview, { backgroundColor: current.bg, borderColor: current.border }]} />
              <Text style={styles.label}>{COLOUR_LABELS[key]}</Text>
            </View>
            <View style={styles.swatches}>
              <Pressable
                onPress={() => pick(key, null)}
                accessibilityRole="radio"
                accessibilityState={{ selected: !picks[key] }}
                accessibilityLabel={`${COLOUR_LABELS[key]}: standard colour`}
                style={styles.hit}>
                <View style={[styles.swatch, { backgroundColor: DEFAULT_CELL[key].bg, borderColor: DEFAULT_CELL[key].border }, !picks[key] && styles.on]}>
                  <Text style={styles.std}>Std</Text>
                </View>
              </Pressable>
              {CALENDAR_PALETTE.map((c) => (
                <Pressable
                  key={c.hex}
                  onPress={() => pick(key, c.hex)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: picks[key] === c.hex }}
                  accessibilityLabel={`${COLOUR_LABELS[key]}: ${c.name}`}
                  style={styles.hit}>
                  <View style={[styles.swatch, { backgroundColor: c.hex, borderColor: c.hex }, picks[key] === c.hex && styles.on]} />
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
      {anyPicked ? (
        <Pressable onPress={reset} accessibilityRole="button" style={styles.reset}>
          <Text style={[type.small, { color: colors.amber }]}>Back to the standard colours</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: radius.md, padding: space.lg, gap: space.md },
  group: { gap: 2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5 },
  label: { fontFamily: fonts.semibold, fontSize: 15, color: colors.cloud },
  swatches: { flexDirection: 'row', flexWrap: 'wrap' },
  // 44px touch targets around a 28px swatch.
  hit: { width: touch, height: touch, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 30, height: 30, borderRadius: 9, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  on: { borderColor: colors.cloud, borderWidth: 3 },
  std: { fontFamily: fonts.medium, fontSize: 9, color: colors.muted },
  reset: { minHeight: touch, justifyContent: 'center' },
});
