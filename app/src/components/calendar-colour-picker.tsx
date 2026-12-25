// "Colours" panel under the roster calendar: one row per kind of day (flights, training, AL...),
// each with a row of colours to pick from. Picks are saved on this phone only.
import { COLOUR_KEYS, tagKey, type ColourKey, type Role } from '@crewjio/shared';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { loadSavedTags } from '@/lib/busy-tags';
import { CALENDAR_PALETTE, COLOUR_LABELS, DEFAULT_CELL, cellStyle, useCalendarColours } from '@/lib/calendar-colours';
import { colors, fonts, radius, space, touch, type } from '@/theme';

/** Which kinds of day each role has: people who are not crew only have work, holiday and free days. */
export function coloursFor(role: Role): ColourKey[] {
  return role === 'partner' ? ['busy', 'holiday', 'off'] : COLOUR_KEYS;
}

/** One row of colours: a label, the standard look, and the palette. */
function SwatchGroup({ label, pickKey, standard, preview, standardLabel }: { label: string; pickKey: string; standard: { bg: string; border: string }; preview: { bg: string; border: string }; standardLabel?: string }) {
  const { picks, pick } = useCalendarColours();
  return (
    <View style={styles.group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <View style={styles.labelRow}>
        <View style={[styles.preview, { backgroundColor: preview.bg, borderColor: preview.border }]} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <View style={styles.swatches}>
        <Pressable
          onPress={() => pick(pickKey, null)}
          accessibilityRole="radio"
          accessibilityState={{ selected: !picks[pickKey] }}
          accessibilityLabel={`${label}: ${standardLabel ?? 'standard colour'}`}
          style={styles.hit}>
          <View style={[styles.swatch, { backgroundColor: standard.bg, borderColor: standard.border }, !picks[pickKey] && styles.on]}>
            <Text style={styles.std}>Std</Text>
          </View>
        </Pressable>
        {CALENDAR_PALETTE.map((c) => (
          <Pressable
            key={c.hex}
            onPress={() => pick(pickKey, c.hex)}
            accessibilityRole="radio"
            accessibilityState={{ selected: picks[pickKey] === c.hex }}
            accessibilityLabel={`${label}: ${c.name}`}
            style={styles.hit}>
            <View style={[styles.swatch, { backgroundColor: c.hex, borderColor: c.hex }, picks[pickKey] === c.hex && styles.on]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/**
 * `tags` are the work and busy tags found on the roster being shown. Working, Busy and the person's own
 * saved tags (Gym, Dinner...) are always offered, so a colour can be chosen before the first one is added.
 */
export function CalendarColourPicker({ role, tags = [] }: { role: Role; tags?: string[] }) {
  const { picks, reset } = useCalendarColours();
  const keys = coloursFor(role);
  const [saved, setSaved] = useState<string[]>([]);
  useEffect(() => {
    loadSavedTags().then(setSaved);
  }, []);
  const allTags = useMemo(() => {
    const out = new Map<string, string>();
    for (const t of ['Working', 'Busy', ...tags, ...saved]) if (!out.has(tagKey(t))) out.set(tagKey(t), t);
    return [...out.values()];
  }, [tags, saved]);
  const anyPicked = keys.some((k) => picks[k]) || allTags.some((t) => picks[tagKey(t)]);
  return (
    <View style={styles.box}>
      <Text style={type.small}>Pick a colour for each kind of day. It only changes your own calendar, on this phone.</Text>
      {keys.map((key) => {
        const current = cellStyle(key, picks);
        return (
          <View key={key}>
            <SwatchGroup label={COLOUR_LABELS[key]} pickKey={key} standard={DEFAULT_CELL[key]} preview={current} />
            {key === 'busy' ? (
              <View style={styles.tags}>
                <Text style={type.small}>Or give each tag its own colour, so work, the gym and dinner look different. A tag with no colour uses the one above.</Text>
                {allTags.map((t) => (
                  <SwatchGroup key={t} label={t} pickKey={tagKey(t)} standard={current} preview={cellStyle('busy', picks, t)} standardLabel="same as other busy days" />
                ))}
              </View>
            ) : null}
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
  tags: { marginLeft: space.md, paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: colors.border, gap: 2, marginTop: space.sm },
});
