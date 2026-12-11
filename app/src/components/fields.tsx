// Form fields: labelled text input and a date field using the platform's native date picker.
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { longDate, type IsoDate } from '@crewjio/shared';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions, type StyleProp, type ViewStyle } from 'react-native';

import { colors, fonts, radius, space, type } from '@/theme';

export function Field({ label, error, children, style }: { label: string; error?: string | null; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.field, style]}>
      <Text style={type.small}>{label}</Text>
      {children}
      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  mono,
  keyboardType,
  autoCapitalize = 'none',
  maxLength,
  style,
  autoFocus,
  onFocus,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  error?: string | null;
  mono?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'characters' | 'words' | 'sentences';
  maxLength?: number;
  style?: StyleProp<ViewStyle>;
  autoFocus?: boolean;
  onFocus?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Field label={label} error={error} style={style}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.subtle}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        maxLength={maxLength}
        autoFocus={autoFocus}
        accessibilityLabel={label}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => setFocused(false)}
        keyboardAppearance="dark"
        style={[styles.input, mono && styles.mono, focused && styles.inputFocused, !!error && styles.inputError]}
      />
    </Field>
  );
}

/** "1500", "15:00" or "9:5" to "15:00" (or null when it is not a time). */
function cleanTime(v: string): string | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null;
}
const timeToDate = (v: string) => {
  const t = cleanTime(v) ?? '09:00';
  const d = new Date();
  d.setHours(Number(t.slice(0, 2)), Number(t.slice(3)), 0, 0);
  return d;
};
const dateToTime = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

const ROW_H = 44;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

function PickColumn({ items, selected, onPick, label }: { items: string[]; selected: string; onPick: (v: string) => void; label: string }) {
  return (
    <ScrollView
      style={{ height: ROW_H * 4 }}
      contentOffset={{ x: 0, y: Math.max(0, items.indexOf(selected) - 1) * ROW_H }}
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
      accessibilityLabel={label}>
      {items.map((it) => {
        const on = it === selected;
        return (
          <Pressable
            key={it}
            onPress={() => onPick(it)}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${it}`}
            accessibilityState={{ selected: on }}
            style={{ height: ROW_H, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: on ? colors.amber : 'transparent' }}>
            <Text style={[styles.mono, { fontSize: 20, color: on ? colors.onAmber : colors.cloud }]}>{it}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Two columns, hours 00 to 23 and minutes 00 to 59, tap to choose. Works the same on every phone. */
function HourMinuteColumns({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  const h = value.slice(0, 2);
  const m = value.slice(3);
  return (
    <View style={{ flexDirection: 'row', gap: 8, padding: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.mono, { color: colors.muted, textAlign: 'center', fontSize: 12, marginBottom: 4 }]}>HOUR</Text>
        <PickColumn items={HOURS} selected={h} label="Hour" onPick={(v) => onChange(`${v}:${m}`)} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.mono, { color: colors.muted, textAlign: 'center', fontSize: 12, marginBottom: 4 }]}>MIN</Text>
        <PickColumn items={MINUTES} selected={m} label="Minute" onPick={(v) => onChange(`${h}:${v}`)} />
      </View>
    </View>
  );
}

/** Time field: tap to pick from the phone's own time wheel (24-hour), no typing. Typed on the web preview. */
export function TimeField({
  label,
  value,
  onChange,
  error,
  style,
}: {
  label: string;
  value: string;
  onChange: (hhmm: string) => void;
  error?: string | null;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  if (Platform.OS === 'web') return <TextField label={label} value={value} onChangeText={onChange} placeholder="hh:mm" mono maxLength={5} error={error} style={style} />;

  const shown = cleanTime(value) ?? (value.trim() ? value : '');
  const picked = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (e.type === 'set' && d) onChange(dateToTime(d));
  };
  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: timeToDate(value), mode: 'time', is24Hour: true, onChange: picked });
      return;
    }
    if (!open && !cleanTime(value)) onChange('09:00');
    setOpen((o) => !o);
  };
  return (
    <Field label={label} error={error} style={style}>
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown || 'not set'}`}
        accessibilityHint="Opens a time picker"
        style={({ pressed }) => [styles.input, styles.dateInput, open && styles.inputFocused, !!error && styles.inputError, pressed && { opacity: 0.85 }]}>
        <Text style={[styles.dateText, styles.mono, !shown && { color: colors.muted }]}>{shown || 'Not set'}</Text>
      </Pressable>
      {open && Platform.OS === 'ios' ? (
        <View style={styles.pickerWrap}>
          <HourMinuteColumns value={cleanTime(value) ?? '09:00'} onChange={onChange} />
          <View style={styles.timeActions}>
            {shown ? (
              <Pressable onPress={() => { onChange(''); setOpen(false); }} accessibilityRole="button" accessibilityLabel={`Clear ${label}`} style={styles.timeBtn}>
                <Text style={styles.timeBtnText}>Clear</Text>
              </Pressable>
            ) : <View />}
            <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Done" style={styles.timeBtn}>
              <Text style={[styles.timeBtnText, { color: colors.amber }]}>Done</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {Platform.OS === 'android' && shown ? (
        <Pressable onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel={`Clear ${label}`} style={styles.timeBtn}>
          <Text style={styles.timeBtnText}>Clear</Text>
        </Pressable>
      ) : null}
    </Field>
  );
}

const toDate = (iso: IsoDate) => new Date(`${iso}T12:00:00`);
const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Date field. iOS shows the calendar inline under the field; Android opens the system dialog. */
export function DateField({
  label,
  value,
  onChange,
  error,
  minimumDate,
  style,
}: {
  label: string;
  value: IsoDate;
  onChange: (iso: IsoDate) => void;
  error?: string | null;
  minimumDate?: IsoDate;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);

  if (Platform.OS === 'web') {
    return (
      <TextField label={label} value={value} onChangeText={onChange} placeholder="2026-10-03" error={error} mono style={style} />
    );
  }

  const onPicked = (e: DateTimePickerEvent, d?: Date) => {
    if (Platform.OS === 'android') setOpen(false);
    if (e.type === 'set' && d) onChange(toIso(d));
  };

  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: toDate(value),
        mode: 'date',
        onChange: onPicked,
        minimumDate: minimumDate ? toDate(minimumDate) : undefined,
      });
    } else {
      setOpen((o) => !o);
    }
  };

  return (
    <Field label={label} error={error} style={style}>
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${longDate(value)}`}
        accessibilityHint="Opens a calendar"
        style={({ pressed }) => [styles.input, styles.dateInput, open && styles.inputFocused, !!error && styles.inputError, pressed && { opacity: 0.85 }]}>
        <Text style={styles.dateText}>{longDate(value)}</Text>
      </Pressable>
      {open && Platform.OS === 'ios' ? (
        <View style={styles.pickerWrap}>
          <DateTimePicker
            value={toDate(value)}
            mode="date"
            display="inline"
            themeVariant="dark"
            accentColor={colors.amber}
            minimumDate={minimumDate ? toDate(minimumDate) : undefined}
            onChange={(e, d) => {
              onPicked(e, d);
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </Field>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  input: {
    minHeight: 56,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    color: colors.cloud,
    fontFamily: fonts.medium,
    fontSize: 18,
  },
  mono: { fontFamily: fonts.mono, fontSize: 19, letterSpacing: 0.5 },
  inputFocused: { borderColor: colors.amber },
  inputError: { borderColor: '#F07A7A' },
  dateInput: { justifyContent: 'center' },
  dateText: { fontFamily: fonts.medium, fontSize: 18, color: colors.cloud },
  pickerWrap: { backgroundColor: colors.card, borderRadius: radius.md, overflow: 'hidden' },
  timeActions: { flexDirection: 'row', justifyContent: 'space-between' },
  timeBtn: { minHeight: 44, minWidth: 64, paddingHorizontal: space.md, justifyContent: 'center' },
  timeBtnText: { fontFamily: fonts.bold, fontSize: 16, color: colors.cloud },
  error: { fontFamily: fonts.medium, fontSize: 14, color: '#F07A7A' },
});
