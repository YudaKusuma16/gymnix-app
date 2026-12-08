import { renderHook, act } from '@testing-library/react-native';
import * as Haptics from '@/utils/haptics';
import {
  toLocalDateKey,
  useWorkoutHub,
} from '@/features/workout/hooks/useWorkoutHub';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
  }),
}));

describe('useWorkoutHub ViewModel Hook', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('formats Date and ISO strings into YYYY-MM-DD local date keys', () => {
    const sample = new Date(2026, 11, 8, 10, 30, 0);
    expect(toLocalDateKey(sample)).toBe('2026-12-08');
    expect(toLocalDateKey('invalid-date')).toBe('');
  });

  it('initializes a 7-day Monday-to-Sunday week strip', async () => {
    const { result } = await renderHook(() => useWorkoutHub());

    expect(result.current.calendarDays).toHaveLength(7);
    expect(result.current.calendarDays[0].day).toBe('MON');
    expect(result.current.calendarDays[6].day).toBe('SUN');
  });

  it('updates selectedCalendarDay and triggers haptic feedback on selectDay', async () => {
    const hapticsSpy = jest.spyOn(Haptics, 'selectionAsync');
    const { result } = await renderHook(() => useWorkoutHub());

    await act(async () => {
      result.current.selectDay(3);
    });

    expect(result.current.selectedCalendarDay).toBe(3);
    expect(hapticsSpy).toHaveBeenCalledTimes(1);
  });

  it('marks matching calendar days as active when syncing workout history', async () => {
    const { result } = await renderHook(() => useWorkoutHub());
    const targetIso = result.current.calendarDays[0].isoDate;

    await act(async () => {
      result.current.syncCalendarWithHistory([
        { id: '1', started_at: `${targetIso}T09:00:00` },
      ]);
    });

    expect(result.current.calendarDays[0].hasWorkout).toBe(true);
    expect(result.current.calendarDays[1].hasWorkout).toBe(false);
  });

  it('navigates to workout selection mode and browse exercise library', async () => {
    const { result } = await renderHook(() => useWorkoutHub());

    await act(async () => {
      result.current.startNewWorkout();
    });
    expect(mockPush).toHaveBeenCalledWith('/exercise-list?mode=workout');

    await act(async () => {
      result.current.browseExerciseList();
    });
    expect(mockPush).toHaveBeenCalledWith('/exercise-list');
  });

  it('changes week page within bounds and switches week via selectDay', async () => {
    const { result } = await renderHook(() => useWorkoutHub());

    await act(async () => {
      result.current.changeWeekPage(0);
    });
    expect(result.current.currentWeekPage).toBe(0);

    await act(async () => {
      result.current.changeWeekPage(999);
    });
    expect(result.current.currentWeekPage).toBe(16);

    await act(async () => {
      result.current.selectDay(2, 5);
    });
    expect(result.current.currentWeekPage).toBe(5);
    expect(result.current.selectedCalendarDay).toBe(2);
  });
});
