// Get ready planner. Short haul and long haul each have their own times (waking up, getting ready, the
// journey, how early to reach the airport), kept on this phone. Give the report time, or the time you
// want to be at the airport, and it works back to when to leave home, start getting ready and wake up.
// It only shows times. CrewJio does not set alarms: set them in the phone's Clock app.
import {
  GET_READY_DEFAULTS,
  HAUL_LABELS,
  LONG_HAUL_AIRPORTS,
  SETTING_LIMITS,
  addDays,
  displayTime,
  nextReport,
  parseMinutes,
  planGetReady,
  settingsProblem,
  shortDate,
  todayInSingapore,
  type GetReadySettings,
  type HaulKind,
} from '@crewjio/shared';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TextField, TimeField } from '@/components/fields';
import { BackButton, Chip } from '@/components/ui';
import { backend } from '@/lib/backend';
import { useAuth } from '@/state/auth';
import { colors, fonts, radius, space, type } from '@/theme';

const KEY = 'crewjio.getready.v1';
type Known = 'report' | 'airport';
type Typed = Record<keyof GetReadySettings, string>;
const FIELDS = ['wakeBuffer', 'getReady', 'journey', 'arriveBefore'] as const;

const asText = (s: GetReadySettings): Typed => ({ wakeBuffer: String(s.wakeBuffer), getReady: String(s.getReady), journey: String(s.journey), arriveBefore: String(s.arriveBefore) });

export default function GetReady() {
  const { user } = useAuth();
  const [haul, setHaul] = useState<HaulKind>('short');
  const [typed, setTyped] = useState<Record<HaulKind, Typed>>({ short: asText(GET_READY_DEFAULTS.short), long: asText(GET_READY_DEFAULTS.long) });
  const [known, setKnown] = useState<Known>('report');
  const [time, setTime] = useState('');
  const [fromRoster, setFromRoster] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        const saved = raw ? (JSON.parse(raw) as Partial<Record<HaulKind, Partial<Typed>>>) : null;
        if (alive && saved) {
          setTyped((t) => ({ short: { ...t.short, ...(saved.short ?? {}) }, long: { ...t.long, ...(saved.long ?? {}) } }));
        }
      } catch {
        // Nothing saved yet, or it could not be read: start from the usual times.
      }
      if (alive) setLoaded(true);
      // Fill in the report time of the next duty that has one.
      if (!user) return;
      try {
        const today = todayInSingapore();
        const { duties } = await backend.loadRoster(user.id, today, addDays(today, 14));
        const next = nextReport(today, duties, LONG_HAUL_AIRPORTS);
        if (alive && next) {
          setTime(next.time);
          setHaul(next.haul);
          setFromRoster(`${next.label}, ${shortDate(next.date)}, report ${displayTime(next.time)}`);
        }
      } catch {
        // The roster could not be read: the person types the time.
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  const settingsOf = (h: HaulKind): GetReadySettings | null => {
    const s = {} as GetReadySettings;
    for (const f of FIELDS) {
      const n = parseMinutes(typed[h][f], SETTING_LIMITS[f].max);
      if (n == null) return null;
      s[f] = n;
    }
    return s;
  };
  const settings = settingsOf(haul);
  const problem = settings ? settingsProblem(settings) : null;
  const steps = settings && !problem ? planGetReady(known === 'report' ? { report: time } : { airport: time }, settings) : null;

  const setField = (f: keyof GetReadySettings, value: string) => {
    const clean = value.replace(/[^0-9]/g, '').slice(0, 3);
    setTyped((t) => {
      const next = { ...t, [haul]: { ...t[haul], [f]: clean } };
      // Saved as typed: a half-typed value is kept too, so nothing is lost, but it is never used until it is valid.
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };
  const reset = () => {
    setTyped((t) => {
      const next = { ...t, [haul]: asText(GET_READY_DEFAULTS[haul]) };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const badField = FIELDS.find((f) => parseMinutes(typed[haul][f], SETTING_LIMITS[f].max) == null);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <BackButton />
        <Text style={type.title} accessibilityRole="header">
          Get ready planner
        </Text>
        <Text style={type.body}>Give your report time and it works back to when to wake up, start getting ready and leave home.</Text>

        <Text style={type.overline}>TYPE OF FLIGHT</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {(['short', 'long'] as const).map((h) => (
            <Chip key={h} label={HAUL_LABELS[h]} selected={haul === h} onPress={() => setHaul(h)} />
          ))}
        </View>

        <Text style={type.overline}>WHAT I KNOW</Text>
        <View style={styles.chips} accessibilityRole="radiogroup">
          <Chip label="My report time" selected={known === 'report'} onPress={() => setKnown('report')} />
          <Chip label="When I reach the airport" selected={known === 'airport'} onPress={() => setKnown('airport')} />
        </View>
        <TimeField label={known === 'report' ? 'Report time' : 'Time I want to be at the airport'} value={time} onChange={(v) => { setTime(v); setFromRoster(null); }} />
        {fromRoster ? <Text style={type.small}>Set from your next duty: {fromRoster}. Change it if you like.</Text> : null}

        <Text style={type.overline}>YOUR MORNING</Text>
        {steps ? (
          <View style={styles.result} accessibilityLiveRegion="polite">
            {steps.map((s) => (
              <View key={s.key} style={styles.row} accessible accessibilityLabel={`${s.label}: ${s.time}${s.dayOffset < 0 ? ', the day before' : s.dayOffset > 0 ? ', the next day' : ''}`}>
                <View style={styles.flex}>
                  <Text style={s.key === 'report' ? type.bodyStrong : type.body}>{s.label}</Text>
                  {s.dayOffset !== 0 ? <Text style={type.small}>{s.dayOffset < 0 ? 'The day before' : 'The next day'}</Text> : null}
                </View>
                <Text style={[styles.time, s.key === 'report' && styles.timeReport]}>{s.time}</Text>
              </View>
            ))}
            <Text style={type.small}>Set your alarm in the Clock app. CrewJio does not set alarms.</Text>
          </View>
        ) : (
          <View style={styles.result}>
            <Text style={type.body}>
              {badField ? 'Fix the times above (whole minutes) to see your plan.' : problem ?? (time.trim() === '' ? 'Pick your report time and the plan shows here.' : 'The time looks wrong. Use 24-hour time like 07:20.')}
            </Text>
          </View>
        )}
        <Text style={type.overline}>YOUR TIMES FOR {HAUL_LABELS[haul].toUpperCase()}, IN MINUTES</Text>
        <View style={styles.card}>
          {FIELDS.map((f) => (
            <TextField
              key={f}
              label={SETTING_LIMITS[f].label}
              value={typed[haul][f]}
              onChangeText={(v) => setField(f, v)}
              keyboardType="number-pad"
              mono
              maxLength={3}
              error={loaded && typed[haul][f] !== '' && parseMinutes(typed[haul][f], SETTING_LIMITS[f].max) == null ? `Whole minutes from 0 to ${SETTING_LIMITS[f].max}.` : null}
            />
          ))}
          <Text style={type.small}>Kept on this phone. Short haul and long haul each remember their own.</Text>
          <Text style={[type.small, styles.link]} accessibilityRole="button" onPress={reset}>
            Go back to the usual times
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  body: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  flex: { flex: 1, gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  link: { color: colors.amber, fontFamily: fonts.bold, paddingVertical: 12 },
  result: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: space.md, borderWidth: 1.5, borderColor: colors.amber },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44 },
  time: { fontFamily: fonts.monoBold, fontSize: 30, color: colors.cloud },
  timeReport: { color: colors.amber },
});
