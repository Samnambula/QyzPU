import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, Text, View } from 'react-native';
import { C, s } from '@/lib/ui';

export const formatDateTime = (d: Date) =>
  d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Exact date and time chosen by the user; future moments are not allowed. */
export function DateTimeField({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const max = new Date();

  if (Platform.OS === 'ios') {
    return (
      <View style={[s.row, { justifyContent: 'flex-start' }]}>
        <DateTimePicker value={value} mode="datetime" display="compact" maximumDate={max} locale="ru-RU" onChange={(_e, d) => d && onChange(d)} />
      </View>
    );
  }

  // Android has no combined picker: ask for the date, then for the time.
  const open = () => DateTimePickerAndroid.open({
    value, mode: 'date', maximumDate: max,
    onChange: (e, date) => {
      if (e.type !== 'set' || !date) return;
      DateTimePickerAndroid.open({
        value: date, mode: 'time', is24Hour: true,
        onChange: (e2, time) => {
          if (e2.type !== 'set' || !time) return;
          const d = new Date(date);
          d.setHours(time.getHours(), time.getMinutes(), 0, 0);
          onChange(d > new Date() ? new Date() : d);
        },
      });
    },
  });

  return (
    <Pressable style={[s.input, s.row]} onPress={open} accessibilityRole="button" accessibilityLabel="Выбрать дату и время">
      <Ionicons name="calendar" size={18} color={C.muted} />
      <Text style={[s.text, { flex: 1 }]}>{formatDateTime(value)}</Text>
      <Text style={{ color: C.primary, fontWeight: '600' }}>Изменить</Text>
    </Pressable>
  );
}
