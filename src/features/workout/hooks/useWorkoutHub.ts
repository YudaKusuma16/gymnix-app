import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import * as Haptics from '@/utils/haptics';

export interface CalendarDayItem {
  day: string;
  date: string;
  isoDate: string;
  hasWorkout: boolean;
}

const DAYS_OF_WEEK = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];

export const PAST_WEEKS = 12;
export const FUTURE_WEEKS = 4;
export const CURRENT_WEEK_INDEX = PAST_WEEKS;

export function toLocalDateKey(input: Date | string): string {
  const d = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildWeekDays(
  weekOffset: number,
  workoutDates: Set<string>
): CalendarDayItem[] {
  const now = new Date();
  const currentDayOfWeek = (now.getDay() + 6) % 7; // 0 = Mon, 6 = Sun
  const monday = new Date(now);
  monday.setDate(now.getDate() - currentDayOfWeek + weekOffset * 7);

  return DAYS_OF_WEEK.map((day, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const isoDate = toLocalDateKey(d);
    return {
      day,
      date: String(d.getDate()),
      isoDate,
      hasWorkout: workoutDates.has(isoDate),
    };
  });
}

export function useWorkoutHub() {
  const router = useRouter();
  const [workoutDates, setWorkoutDates] = useState<Set<string>>(() => new Set());
  const [currentWeekPage, setCurrentWeekPage] = useState<number>(CURRENT_WEEK_INDEX);
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<number>(
    () => (new Date().getDay() + 6) % 7
  );

  const weeks = useMemo(() => {
    const total = PAST_WEEKS + FUTURE_WEEKS + 1;
    return Array.from({ length: total }, (_, idx) => {
      const weekOffset = idx - CURRENT_WEEK_INDEX;
      return buildWeekDays(weekOffset, workoutDates);
    });
  }, [workoutDates]);

  const calendarDays = weeks[currentWeekPage] ?? weeks[CURRENT_WEEK_INDEX];
  const selectedCalendarItem = calendarDays[selectedCalendarDay];

  const syncCalendarWithHistory = useCallback((history: any[]) => {
    const dates = new Set(
      (history || [])
        .filter((h: any) => h?.started_at)
        .map((h: any) => toLocalDateKey(h.started_at))
    );
    setWorkoutDates(dates);
  }, []);

  const selectDay = (index: number, weekIndex?: number) => {
    Haptics.selectionAsync();
    if (typeof weekIndex === 'number' && weekIndex !== currentWeekPage) {
      setCurrentWeekPage(weekIndex);
    }
    setSelectedCalendarDay(index);
  };

  const changeWeekPage = useCallback((nextPageIndex: number) => {
    const maxIndex = PAST_WEEKS + FUTURE_WEEKS;
    const clamped = Math.max(0, Math.min(maxIndex, nextPageIndex));
    setCurrentWeekPage((prev) => {
      if (prev !== clamped) {
        Haptics.selectionAsync();
      }
      return clamped;
    });
  }, []);

  const startNewWorkout = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    router.push('/exercise-list?mode=workout');
  };

  const browseExerciseList = () => {
    Haptics.selectionAsync();
    router.push('/exercise-list');
  };

  return {
    weeks,
    calendarDays,
    currentWeekPage,
    selectedCalendarDay,
    selectedCalendarItem,
    selectDay,
    changeWeekPage,
    syncCalendarWithHistory,
    startNewWorkout,
    browseExerciseList,
  };
}
