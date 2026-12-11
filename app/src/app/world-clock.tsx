// World clock: pick as many cities as you like (the phone's own clock app limits how many). Times follow each
// place's own daylight saving. The difference from Singapore is shown next to each one.
import { CITIES, DEFAULT_CLOCKS, HOME_ZONE, clockDate, clockTime, cityByKey, cityKey, dayShift, dayShiftWord, differenceLabel, offsetLabel, type City } from '@crewjio/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CityPicker } from '@/components/city-picker';
import { PlusIcon, XIcon } from '@/components/icons';
import { BackButton, Button } from '@/components/ui';
import { useNow } from '@/components/use-now';
import { colors, fonts, radius, space, touch, type } from '@/theme';

const KEY = 'crewjio.worldclocks.v1';
const MAX = 20;

export default function WorldClock() {
  const now = useNow();
  const [keys, setKeys] = useState<string[]>(DEFAULT_CLOCKS);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        const v = raw ? (JSON.parse(raw) as unknown) : null;
        if (Array.isArray(v)) setKeys(v.filter((k): k is string => typeof k === 'string' && !!cityByKey(k)).slice(0, MAX));
      })
      .catch(() => {});
  }, []);

  const save = useCallback((next: string[]) => {
    setKeys(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  const cities = keys.map(cityByKey).filter((c): c is City => !!c);
  const hide = useCallback((c: City) => keys.includes(cityKey(c)), [keys]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.body}>
        <BackButton />
        <Text style={type.title} accessibilityRole="header">
          World clock
        </Text>
        <Text style={type.body}>Add the cities you follow. Times use each place’s own daylight saving.</Text>

        {cities.map((c) => {
          const shift = dayShift(now, c.tz);
          return (
            <View key={cityKey(c)} style={styles.card} accessible accessibilityLabel={`${c.city}, ${clockTime(now, c.tz)}, ${clockDate(now, c.tz)}, ${differenceLabel(now, c.tz)} from Singapore`}>
              <View style={styles.flex}>
                <Text style={type.heading} numberOfLines={1}>
                  {c.city}
                </Text>
                <Text style={type.small} numberOfLines={1}>
                  {c.country} · {c.code}
                </Text>
                <Text style={type.small}>
                  {clockDate(now, c.tz)} · {c.tz === HOME_ZONE ? 'your home time' : `${differenceLabel(now, c.tz)} from SG`}
                  {shift !== 0 ? ` · ${dayShiftWord(shift)}` : ''}
                </Text>
              </View>
              <View style={styles.right}>
                <Text style={styles.time}>{clockTime(now, c.tz)}</Text>
                <Text style={styles.offset}>{offsetLabel(now, c.tz)}</Text>
              </View>
              <Pressable onPress={() => save(keys.filter((k) => k !== cityKey(c)))} accessibilityRole="button" accessibilityLabel={`Remove ${c.city}`} style={styles.remove}>
                <XIcon size={20} color={colors.muted} />
              </Pressable>
            </View>
          );
        })}

        {cities.length === 0 ? <Text style={type.small}>No cities yet. Tap Add a city.</Text> : null}
        {keys.length < MAX && keys.length < CITIES.length ? (
          <Button label="Add a city" variant="outline" icon={<PlusIcon size={20} color={colors.cloud} />} onPress={() => setPicking(true)} />
        ) : (
          <Text style={type.small}>That’s {MAX} cities. Remove one to add another.</Text>
        )}
      </ScrollView>
      <CityPicker
        visible={picking}
        title="Add a city"
        hide={hide}
        onClose={() => setPicking(false)}
        onPick={(c) => {
          setPicking(false);
          save([...keys, cityKey(c)]);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  body: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  flex: { flex: 1 },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  right: { alignItems: 'flex-end' },
  time: { fontFamily: fonts.monoBold, fontSize: 30, color: colors.cloud },
  offset: { fontFamily: fonts.mono, fontSize: 12, color: colors.muted },
  remove: { width: touch, height: touch, alignItems: 'center', justifyContent: 'center', marginRight: -space.sm },
});
