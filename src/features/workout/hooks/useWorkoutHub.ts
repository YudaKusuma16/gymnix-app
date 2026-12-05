import { useCallback, useState } from 'react';
import { useRouter } from 'expo-router';
import * as Haptics from '@/utils/haptics';

export interface CalendarDayItem {
  day: string;
  date: string;
  isoDate: string;
  hasWorkout: boolean;
}

const DAYS_OF_WEEK = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export function toLocalDateKey(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildInitialWeekDays(): CalendarDayItem[] {
  const now = new Date();
  const currentDayOfWeek = (now.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
  const monday = new Date(now);
  monday.setDate(now.getDate() - currentDayOfWeek);

  return DAYS_OF_WEEK.map((day, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return {
      day,
      date: String(d.getDate()),
      isoDate: toLocalDateKey(d),
      hasWorkout: false,
    };
  });
}

export function useWorkoutHub() {
  const router = useRouter();
  const [calendarDays, setCalendarDays] = useState<CalendarDayItem[]>(() =>
    buildInitialWeekDays()
  );
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<number>(
    () => (new Date().getDay() + 6) % 7
  );

  const syncCalendarWithHistory = useCallback((history: any[]) => {
    const workoutDates = new Set(
      (history || [])
        .filter((h: any) => h?.started_at)
        .map((h: any) => toLocalDateKey(h.started_at))
    );

    setCalendarDays((prev) =>
      prev.map((item) => ({
        ...item,
        hasWorkout: workoutDates.has(item.isoDate),
      }))
    );
  }, []);

  const selectDay = (index: number) => {
    Haptics.selectionAsync();
    setSelectedCalendarDay(index);
  };

  const startNewWorkout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/exercise-list?mode=workout');
  };

  const browseExerciseList = () => {
    Haptics.selectionAsync();
    router.push('/exercise-list');
  };

  return {
    calendarDays,
    selectedCalendarDay,
    selectDay,
    syncCalendarWithHistory,
    startNewWorkout,
    browseExerciseList,
  };
}
