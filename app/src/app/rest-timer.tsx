// Crew rest timer. Rest is not always set in the same clock: some crew get it in Singapore time, some in the
// time of the station they are in. So both clocks are always shown, you key in how long the rest is, and the
// time it ends is shown in both, ready to set an alarm in the phone's Clock app. (CrewJio does not set alarms.)
import { CITIES, HOME_ZONE, addDays, cityByKey, cityKey, clockDate, clockTime, dayShift, dayShiftWord, nearestOccurrence, currentStation, offsetLabel, restPeriod, todayInSingapore, type City } from '@crewjio/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CityPicker } from '@/components/city-picker';
import { TextField, TimeField } from '@/components/fields';
import { CaretRightIcon } from '@/components/icons';
import { BackButton, Chip } from '@/components/ui';
import { useNow } from '@/components/use-now';
import { backend } from '@/lib/backend';
import { useAuth } from '@/state/auth';
import { colors, fonts, radius, space, touch, type } from '@/theme';

const KEY = 'crewjio.rest.station.v1';
type StartMode = 'now' | 'set';
type StartZone = 'sg' | 'stn';

const toInt = (s: string) => (s.trim() === '' ? 0 : /^\d{1,2}$/.test(s.trim()) ? Number(s.trim()) : NaN);

export default function RestTimer() {
  const now = useNow(5000);
  const [stationKey, setStationKey] = useState<string>('Europe/London|LHR');
  const [picking, setPicking] = useState(false);
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [startMode, setStartMode] = useState<StartMode>('now');
  const [startZone, setStartZone] = useState<StartZone>('stn');
  const [startTime, setStartTime] = useState('');

  const { user } = useAuth();
  // Set from the roster when today is a layover (or the flight landed away): "Set from your layover".
  const [fromRoster, setFromRoster] = useState<City | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (alive && raw && cityByKey(raw)) setStationKey(raw);
      } catch {
        // Nothing remembered yet.
      }
      // Today's layover wins over the last city picked, when we know the city.
      if (!user) return;
      try {
        const today = todayInSingapore();
        const { duties } = await backend.loadRoster(user.id, addDays(today, -1), today);
        const code = currentStation(today, duties);
        const city = code ? CITIES.find((c) => c.code === code) : undefined;
        if (alive && city) {
          setStationKey(cityKey(city));
          setFromRoster(city);
          // Remember it, so with no connection (in flight) the timer still opens on the last layover city.
          AsyncStorage.setItem(KEY, cityKey(city)).catch(() => {});
        }
      } catch {
        // The roster could not be read: keep the city picked last time.
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  const station = cityByKey(stationKey) ?? cityByKey('Europe/London|LHR')!;
  const h = toInt(hours);
  const m = toInt(minutes);
  const typed = hours.trim() !== '' || minutes.trim() !== '';
  const lengthOk = Number.isFinite(h) && Number.isFinite(m);

  const startMs = startMode === 'now' ? now : nearestOccurrence(now, startTime, startZone === 'sg' ? HOME_ZONE : station.tz);
  const rest = lengthOk && startMs != null ? restPeriod(startMs, h, m) : null;

  let problem: string | null = null;
  if (typed && !lengthOk) problem = 'Use whole numbers, like 6 hours and 30 minutes.';
  else if (typed && lengthOk && !rest) problem = m > 59 ? 'Minutes go up to 59.' : h * 60 + m > 24 * 60 ? 'Rest can be up to 24 hours.' : startMs == null ? 'Set the time the rest starts.' : 'Add the length of the rest.';
  else if (startMode === 'set' && startMs == null && startTime.trim() !== '') problem = 'Time looks wrong. Use 24-hour time like 09:30.';

  const pickStation = (c: City) => {
    setPicking(false);
    setFromRoster(null);
    setStationKey(cityKey(c));
    AsyncStorage.setItem(KEY, cityKey(c)).catch(() => {});
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <BackButton />
        <Text style={type.title} accessibilityRole="header">
          Rest timer
        </Text>

        <Text style={type.small}>Works without internet or Wi-Fi. Your phone’s own clock keeps the time.</Text>
        {fromRoster && fromRoster.code === station.code ? <Text style={type.small}>Set from your roster: {fromRoster.city}, {fromRoster.country}. Tap Change to pick another city.</Text> : null}
        <ClockCard label="SINGAPORE" sub="SG time" ms={now} tz={HOME_ZONE} />
        <ClockCard
          label={`${station.city.toUpperCase()} (STN)`}
          sub={`${station.country} · ${offsetLabel(now, station.tz)}`}
          ms={now}
          tz={station.tz}
          action={
            <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={`Change station, now ${station.city}`} style={styles.change}>
              <Text style={styles.changeText}>Change</Text>
              <CaretRightIcon size={16} color={colors.amber} />
            </Pressable>
          }
        />

        <Text style={type.overline}>REST PERIOD</Text>
        <View style={styles.pair}>
          <TextField label="Hours" value={hours} onChangeText={setHours} placeholder="0" keyboardType="number-pad" mono maxLength={2} style={styles.flex} />
          <TextField label="Minutes" value={minutes} onChangeText={setMinutes} placeholder="0" keyboardType="number-pad" mono maxLength={2} style={styles.flex} />
        </View>

        <Text style={type.overline}>REST STARTS</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          <Chip label="Now" selected={startMode === 'now'} onPress={() => setStartMode('now')} />
          <Chip label="At a set time" selected={startMode === 'set'} onPress={() => setStartMode('set')} />
        </View>
        {startMode === 'set' ? (
          <>
            <View style={styles.chips} accessibilityRole="radiogroup">
              <Chip label="Singapore time" selected={startZone === 'sg'} onPress={() => setStartZone('sg')} />
              <Chip label="Station time" selected={startZone === 'stn'} onPress={() => setStartZone('stn')} />
            </View>
            <TimeField label={startZone === 'sg' ? 'Start (Singapore time)' : `Start (${station.city} time)`} value={startTime} onChange={setStartTime} />
          </>
        ) : null}

        {problem ? <Text style={styles.problem}>{problem}</Text> : null}

        <Text style={type.overline}>REST ENDS</Text>
        {rest ? (
          <View style={styles.result} accessibilityLiveRegion="polite">
            <Text style={type.small}>
              {Math.floor(rest.totalMinutes / 60)} h {rest.totalMinutes % 60} min of rest
            </Text>
            <EndRow label="Singapore time" ms={rest.endMs} tz={HOME_ZONE} />
            <EndRow label={`${station.city} time`} ms={rest.endMs} tz={station.tz} baseTz={HOME_ZONE} />
            <Text style={type.small}>Set your alarm in the Clock app for the time your rest is counted in. CrewJio does not set alarms.</Text>
          </View>
        ) : (
          <View style={styles.result}>
            <Text style={type.body}>Key in how long your rest is, and the time it ends shows here in both clocks.</Text>
          </View>
        )}
      </ScrollView>
      <CityPicker visible={picking} title="Station" onClose={() => setPicking(false)} onPick={pickStation} />
    </SafeAreaView>
  );
}

function ClockCard({ label, sub, ms, tz, action }: { label: string; sub: string; ms: number; tz: string; action?: React.ReactNode }) {
  return (
    <View style={styles.clock} accessible accessibilityLabel={`${label}, ${clockTime(ms, tz)}, ${clockDate(ms, tz)}`}>
      <View style={styles.flex}>
        <Text style={type.overline}>{label}</Text>
        <Text style={type.small}>{sub}</Text>
        <Text style={type.small}>{clockDate(ms, tz)}</Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.bigTime}>{clockTime(ms, tz)}</Text>
        {action}
      </View>
    </View>
  );
}

function EndRow({ label, ms, tz, baseTz }: { label: string; ms: number; tz: string; baseTz?: string }) {
  const shift = baseTz ? dayShift(ms, tz, baseTz) : 0;
  return (
    <View style={styles.endRow} accessible accessibilityLabel={`${label}: ${clockTime(ms, tz)}, ${clockDate(ms, tz)}`}>
      <View style={styles.flex}>
        <Text style={type.bodyStrong}>{label}</Text>
        <Text style={type.small}>
          {clockDate(ms, tz)}
          {shift !== 0 ? ` · ${dayShiftWord(shift)} compared with Singapore` : ''}
        </Text>
      </View>
      <Text style={styles.endTime}>{clockTime(ms, tz)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  body: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  flex: { flex: 1, gap: 2 },
  pair: { flexDirection: 'row', gap: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  clock: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg },
  right: { alignItems: 'flex-end' },
  bigTime: { fontFamily: fonts.monoBold, fontSize: 40, color: colors.cloud },
  change: { minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: 2, justifyContent: 'flex-end' },
  changeText: { fontFamily: fonts.bold, fontSize: 15, color: colors.amber },
  problem: { fontFamily: fonts.medium, fontSize: 14, color: '#F07A7A' },
  result: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.md, borderWidth: 1.5, borderColor: colors.amber },
  endRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  endTime: { fontFamily: fonts.monoBold, fontSize: 38, color: colors.amber },
});
