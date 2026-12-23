// Flight changed (delayed, AOG / stuck, cancelled, re-routed, swapped, other). The person says what
// their roster now shows; shared/flight-change.ts works out the days to rewrite and what to mark
// "to confirm". Nothing here claims the airline changed anything, and CrewJio never performs a
// change: it only records what the person tells it.
import {
  DutyInputError,
  FLIGHT_CHANGE_KINDS,
  FLIGHT_CHANGE_LABELS,
  addDays,
  changeMessage,
  displayTime,
  landsAfterMidnight,
  normaliseTime,
  planFlightChange,
  shortDate,
  todayInSingapore,
  type Duty,
  type FlightChangeKind,
  type FlightChangePlan,
  type IsoDate,
} from '@crewjio/shared';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DateField, TextField, TimeField } from '@/components/fields';
import { Button, Chip, InfoNote, ToggleRow } from '@/components/ui';
import { WarningCircleIcon } from '@/components/icons';
import { backend } from '@/lib/backend';
import { applyFlightChange } from '@/lib/flight-change';
import { alertPartner, notificationsSupported } from '@/lib/notifications';
import { useAuth } from '@/state/auth';
import { useGroups } from '@/state/social';
import { colors, fonts, radius, space, touch, type } from '@/theme';

const OFFSET_LABELS = ['Same day', 'Next day', '2 days later'];

const KIND_HELP: Record<FlightChangeKind, string> = {
  delayed: 'New times for the same flight.',
  aog: 'Aircraft on the ground: you are stuck, and the flight leaves on a later day. The nights in between become a layover where you are.',
  cancelled: 'The flight is gone. The day stays Busy to your friends until you add what you are doing, so nobody thinks you are free by mistake.',
  rerouted: 'The same flight now goes somewhere else.',
  swapped: 'You now have a different flight, day or route. Swaps happen in the airline system; this just records the result.',
  other: 'Anything else. Say what changed.',
};

export default function FlightChange() {
  const { user } = useAuth();
  const { partner } = useGroups();
  const [tellPartner, setTellPartner] = useState(true);
  const params = useLocalSearchParams<{ id?: string; date?: string }>();
  const [flight, setFlight] = useState<Duty | null>(null);
  const [around, setAround] = useState<Duty[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [kind, setKind] = useState<FlightChangeKind>('delayed');
  const [report, setReport] = useState('');
  const [depart, setDepart] = useState('');
  const [arrive, setArrive] = useState('');
  const [offset, setOffset] = useState(0);
  const [newDate, setNewDate] = useState<IsoDate>(todayInSingapore());
  const [stuckAt, setStuckAt] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<FlightChangePlan | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user || !params.id || !params.date) return;
    let cancelled = false;
    backend
      .loadRoster(user.id, addDays(params.date as IsoDate, -2), addDays(params.date as IsoDate, 30))
      .then(({ duties }) => {
        if (cancelled) return;
        const f = duties.find((d) => d.id === params.id && d.kind === 'flight');
        if (!f) return setLoadError('We could not find that flight. It may have been deleted.');
        setFlight(f);
        setAround(duties);
        setReport(f.reportTime ? displayTime(f.reportTime) : '');
        setDepart(f.departTime ? displayTime(f.departTime) : '');
        setArrive(f.arriveTime ? displayTime(f.arriveTime) : '');
        setOffset(f.arriveDate ? Math.min(2, Math.max(0, Math.round((Date.parse(f.arriveDate) - Date.parse(f.date)) / 86_400_000))) : 0);
        setNewDate(addDays(f.date, 1));
        const [a, b] = (f.sector ?? '').split('-');
        setStuckAt(a ?? '');
        setFrom(a ?? '');
        setTo(b ?? '');
        setFlightNumber(f.flightNumber ?? '');
      })
      .catch((e) => !cancelled && setLoadError(e instanceof Error ? e.message : 'Could not load the flight.'));
    return () => {
      cancelled = true;
    };
  }, [user, params.id, params.date]);

  if (loadError) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.body}>
          <Text style={type.body}>{loadError}</Text>
          <Button label="Close" variant="outline" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }
  if (!flight) return <SafeAreaView style={styles.screen} />;

  const showTimes = kind !== 'cancelled';
  // Landing in the early hours after leaving earlier in the day is the next day: tick it for them.
  const changeDepart = (v: string) => {
    setDepart(v);
    if (landsAfterMidnight(normaliseTime(v), normaliseTime(arrive))) setOffset((o) => Math.max(o, 1));
  };
  const changeArrive = (v: string) => {
    setArrive(v);
    if (landsAfterMidnight(normaliseTime(depart), normaliseTime(v))) setOffset((o) => Math.max(o, 1));
  };
  const route = (flight.sector ?? '').replace('-', ' → ');

  const review = () => {
    setErrors({});
    try {
      const p = planFlightChange(
        flight,
        around,
        {
          kind,
          today: todayInSingapore(),
          newDate: kind === 'aog' || kind === 'swapped' ? newDate : undefined,
          flightNumber: kind === 'swapped' || kind === 'rerouted' ? flightNumber : undefined,
          from: kind === 'rerouted' || kind === 'swapped' ? from : undefined,
          to: kind === 'rerouted' || kind === 'swapped' ? to : undefined,
          stuckAt: kind === 'aog' ? stuckAt : undefined,
          reportTime: showTimes ? report : undefined,
          departTime: showTimes ? depart : undefined,
          arriveTime: showTimes ? arrive : undefined,
          landsDayOffset: showTimes ? offset : undefined,
          note: kind === 'other' ? note : undefined,
        },
      );
      setPlan(p);
    } catch (e) {
      if (e instanceof DutyInputError) setErrors({ [e.field === 'kind' ? 'form' : e.field]: e.message });
      else Alert.alert('Could not check the change', e instanceof Error ? e.message : 'Please try again.');
    }
  };

  const save = async () => {
    if (!user || !plan) return;
    setSaving(true);
    try {
      await applyFlightChange(user.id, plan);
      // After the roster is saved, so a failed alert never undoes the change. Best effort.
      if (partner && notificationsSupported && tellPartner) void alertPartner('flight_changed', kind);
      setSaved(true);
    } catch (e) {
      Alert.alert('Could not save everything', `${e instanceof Error ? e.message : 'Please try again.'}\n\nSome of the change may have saved. Check the days on your roster, then try again if something is missing.`);
      setPlan(null);
    } finally {
      setSaving(false);
    }
  };

  const shareMessage = () => {
    const updated = plan?.updates.find((u) => u.id === flight.id)?.duty ?? null;
    const message = changeMessage(kind, flight, updated && kind !== 'cancelled' ? updated : null, kind === 'aog' ? stuckAt.toUpperCase() : undefined);
    void Share.share({ message });
  };

  if (saved) {
    return (
      <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={type.title} accessibilityRole="header">Saved</Text>
          <Text style={type.body}>
            Your roster now shows the change, and the old version is kept in this flight&apos;s private note.
            {' '}Your groups and partner see your updated days the next time they open CrewJio.
            {partner && notificationsSupported && tellPartner ? ' Your partner was sent a short alert if they have alerts on.' : ''} Groups are never alerted.
          </Text>
          <Text style={type.small}>If your airline changes it again, edit the flight once more. Importing your roster again replaces these changes, after asking you.</Text>
          <Button label="Tell my crew (share a message)" variant="outline" onPress={shareMessage} />
          <Button label="Done" onPress={() => router.back()} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => (plan ? setPlan(null) : router.back())} accessibilityRole="button" style={styles.headerBtn} hitSlop={8}>
          <Text style={styles.headerAction}>{plan ? 'Back' : 'Cancel'}</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">Flight changed</Text>
        <View style={styles.headerBtn} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <View style={styles.flightCard}>
            <Text style={styles.mono}>{flight.flightNumber ?? 'Flight'} · {route}</Text>
            <Text style={type.small}>{shortDate(flight.date)}</Text>
          </View>

          {plan ? (
            <>
              <Text style={type.heading}>This is what will change</Text>
              {plan.summary.map((l, i) => (
                <Text key={i} style={type.body}>{l}</Text>
              ))}
              {plan.warnings.length > 0 ? (
                <View style={styles.warnCard} accessibilityRole="alert">
                  <WarningCircleIcon size={22} color={colors.amber} />
                  <View style={styles.flex}>
                    <Text style={type.bodyStrong}>Please check these</Text>
                    {plan.warnings.map((w, i) => (
                      <Text key={i} style={type.small}>{w}</Text>
                    ))}
                  </View>
                </View>
              ) : null}
              <InfoNote icon={<WarningCircleIcon size={20} color={colors.muted} />}>CrewJio only records what you tell it. It cannot change your roster at the airline, and it does not know what crew control decides.</InfoNote>
              {partner && notificationsSupported ? (
                <ToggleRow title="Alert my partner" subtitle="A short notification, if they have alerts on. It says only that your roster changed, never the flight or the places." value={tellPartner} onChange={setTellPartner} />
              ) : null}
              <Button label={saving ? 'Saving' : 'Save the change'} onPress={save} disabled={saving} />
            </>
          ) : (
            <>
              <Text style={type.small}>What happened?</Text>
              <View style={styles.chips}>
                {FLIGHT_CHANGE_KINDS.map((k) => (
                  <Chip key={k} label={FLIGHT_CHANGE_LABELS[k]} selected={kind === k} onPress={() => { setKind(k); setErrors({}); }} />
                ))}
              </View>
              <Text style={type.small}>{KIND_HELP[kind]}</Text>
              {errors.form ? <Text style={styles.error}>{errors.form}</Text> : null}

              {kind === 'aog' ? (
                <>
                  <TextField label="Where are you stuck?" value={stuckAt} onChangeText={setStuckAt} autoCapitalize="characters" mono maxLength={3} placeholder="BKK" error={errors.stuckAt} />
                  <DateField label="New departure day" value={newDate} onChange={setNewDate} minimumDate={addDays(flight.date, 1)} error={errors.newDate} />
                </>
              ) : null}

              {kind === 'swapped' ? (
                <>
                  <TextField label="New flight number" value={flightNumber} onChangeText={setFlightNumber} autoCapitalize="characters" mono maxLength={8} placeholder="SQ 322" error={errors.flightNumber} />
                  <DateField label="Day it operates" value={newDate} onChange={setNewDate} error={errors.newDate} />
                </>
              ) : null}

              {kind === 'rerouted' ? <TextField label="Flight number (only if it changed)" value={flightNumber} onChangeText={setFlightNumber} autoCapitalize="characters" mono maxLength={8} error={errors.flightNumber} /> : null}

              {kind === 'rerouted' || kind === 'swapped' ? (
                <View style={styles.pair}>
                  <TextField label="From" value={from} onChangeText={setFrom} autoCapitalize="characters" mono maxLength={3} error={errors.from} style={styles.flex} />
                  <TextField label="To" value={to} onChangeText={setTo} autoCapitalize="characters" mono maxLength={3} error={errors.to} style={styles.flex} />
                </View>
              ) : null}

              {showTimes ? (
                <>
                  <View style={styles.pair}>
                    <TimeField label="Report" value={report} onChange={setReport} error={errors.reportTime} style={styles.flex} />
                    <TimeField label="Departs" value={depart} onChange={changeDepart} error={errors.departTime} style={styles.flex} />
                    <TimeField label="Lands" value={arrive} onChange={changeArrive} error={errors.arriveTime} style={styles.flex} />
                  </View>
                  <Text style={type.small}>Lands</Text>
                  <View style={styles.chips}>
                    {OFFSET_LABELS.map((label, i) => (
                      <Chip key={label} label={label} selected={offset === i} onPress={() => setOffset(i)} />
                    ))}
                  </View>
                  {errors.landsDayOffset ? <Text style={styles.error}>{errors.landsDayOffset}</Text> : null}
                </>
              ) : null}

              {kind === 'other' ? <TextField label="What changed? (only you see this)" value={note} onChangeText={setNote} autoCapitalize="sentences" maxLength={100} error={errors.note} /> : null}

              <Button label="Check the change" onPress={review} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.night },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm },
  headerBtn: { minWidth: 72, minHeight: touch, justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 19, color: colors.cloud },
  headerAction: { fontFamily: fonts.medium, fontSize: 18, color: colors.amber },
  body: { padding: space.xl, paddingTop: space.sm, gap: space.lg, paddingBottom: space.xxxl },
  flightCard: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space.lg, gap: 2 },
  mono: { fontFamily: fonts.monoBold, fontSize: 17, color: colors.cloud },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pair: { flexDirection: 'row', gap: space.md },
  error: { fontFamily: fonts.medium, fontSize: 14, color: '#F07A7A' },
  warnCard: { flexDirection: 'row', gap: space.md, borderWidth: 1, borderColor: colors.amber, borderRadius: radius.lg, padding: space.lg },
});
